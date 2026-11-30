import { useEffect, useRef, useState } from 'react'
import { readPersonalHealthStorageScope } from '../../domains/personal-health/adapters/storageScope'
import { usePersonalHealthCacheScope } from '../../domains/personal-health/ui/usePersonalHealthCacheScope'
import { allowsPersonalHealthStorageScope } from '../../shared/kernel/personalHealthStorageScope'
import { SensoryDirectionScene } from './SensoryDirectionScene'
import { SensoryAudio } from './sensoryAudio'
import { decodeSessions, DIRECTIONS, directionTrials, HISTORY_LIMIT, PROTOCOL, shuffleDirections, summarizeTrials, TRIALS, trialResponse,
  type CueMode, type Direction, type DirectionSession, type TrialResponse } from './sensoryExperiment'

const labels = { north: 'Utara', east: 'Timur', south: 'Selatan', west: 'Barat' } as const
const control = 'min-h-11 rounded-xl border border-white/20 px-3 text-sm font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-200 disabled:opacity-40'
type Phase = 'idle' | 'ready' | 'cueing' | 'answer' | 'paused' | 'done'

function historyKey(owner: string | null): string | null {
  if (!owner) return null
  const scope = readPersonalHealthStorageScope()
  return scope.kind === 'account' && scope.token === owner && allowsPersonalHealthStorageScope(scope)
    ? `panacea.sensory.direction.v1.${owner}` : null
}

function readHistory(owner: string | null): DirectionSession[] {
  try {
    const key = historyKey(owner)
    return key ? decodeSessions(localStorage.getItem(key)) : []
  } catch { return [] }
}

export default function SensoryDirectionLab() {
  const { scope, allowed, identity } = usePersonalHealthCacheScope()
  return <DirectionSessionPanel key={`${identity}:${allowed}`} owner={allowed && scope.kind === 'account' ? scope.token : null} />
}

function DirectionSessionPanel({ owner }: { owner: string | null }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [mode, setMode] = useState<CueMode>('audio')
  const [queue, setQueue] = useState<Direction[]>([])
  const [trials, setTrials] = useState<TrialResponse[]>([])
  const [history, setHistory] = useState(() => readHistory(owner))
  const [preview, setPreview] = useState<Direction | null>(null)
  const [completed, setCompleted] = useState<DirectionSession | null>(null)
  const [message, setMessage] = useState('')
  const audio = useRef<SensoryAudio | null>(null)
  const generation = useRef(0)
  const startedAt = useRef<number | null>(null)
  const cueTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const primary = useRef<HTMLButtonElement | null>(null)
  const target = queue[trials.length]
  const active = phase !== 'idle' && phase !== 'done'
  const last = trials[trials.length - 1]
  const visualCue = phase === 'idle' ? preview : phase === 'answer' && mode === 'visual' ? target : null
  const comparison = history.filter(s => s.mode === mode && s.id !== completed?.id)
  const baseline = comparison[comparison.length - 1]
  const baselineSummary = baseline ? summarizeTrials(baseline.trials) : null
  const summary = completed ? summarizeTrials(completed.trials) : null

  function cancelCue() {
    generation.current++
    startedAt.current = null
    if (cueTimer.current !== null) clearTimeout(cueTimer.current)
    cueTimer.current = null
    audio.current?.stop()
  }

  useEffect(() => () => {
    cancelCue()
    audio.current?.close()
    audio.current = null
  }, [])

  useEffect(() => {
    if (!active) return
    function onVisibility() {
      if (!document.hidden) return
      cancelCue()
      setPhase('paused')
      setMessage('Sesi dijeda saat halaman tersembunyi.')
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [active])

  function start() {
    cancelCue()
    setQueue(directionTrials())
    setTrials([])
    setCompleted(null)
    setMessage('')
    setPhase('ready')
  }

  async function play(direction: Direction) {
    audio.current ??= new SensoryAudio()
    return audio.current.play(direction)
  }

  async function demo(direction: Direction) {
    cancelCue()
    const request = generation.current
    setPreview(direction)
    const ok = mode === 'visual' || await play(direction)
    if (request === generation.current) setMessage(ok ? '' : 'Audio tidak tersedia. Pilih mode Visual.')
  }

  async function showCue() {
    if (!target || phase !== 'ready') return
    const request = ++generation.current
    setPhase('cueing')
    setMessage('')
    const ok = mode === 'visual' || await play(target)
    if (request !== generation.current) return
    if (!ok) {
      setPhase('ready')
      setMessage('Audio tidak tersedia. Akhiri sesi untuk memilih mode Visual.')
      return
    }
    if (mode === 'visual') {
      setPhase('answer')
    } else {
      cueTimer.current = setTimeout(() => {
        cueTimer.current = null
        setPhase('answer')
      }, 260)
    }
  }

  useEffect(() => {
    if (phase !== 'idle') primary.current?.focus({ preventScroll: true })
    if (phase !== 'answer') return
    // Use the next browser paint boundary. This is app response timing, not measured sound onset.
    const frame = requestAnimationFrame(time => { startedAt.current = time })
    return () => cancelAnimationFrame(frame)
  }, [phase])

  function answer(response: Direction) {
    if (phase !== 'answer' || !target || startedAt.current === null) return
    const trial = trialResponse(target, response, startedAt.current, performance.now())
    if (!trial) return
    cancelCue()
    const next = [...trials, trial]
    setTrials(next)
    setMessage(`${trial.target === response ? 'Tepat' : 'Arah isyarat'} · ${labels[trial.target]}`)
    if (next.length < TRIALS) {
      setPhase('ready')
      return
    }
    setCompleted({ id: crypto.randomUUID(), protocol: PROTOCOL, mode, completedAt: Date.now(), trials: next })
    setPhase('done')
  }

  function pause() {
    cancelCue()
    setPhase('paused')
    setMessage('Sesi dijeda.')
  }

  function resume() {
    setQueue(prev => [...prev.slice(0, trials.length), ...shuffleDirections(prev.slice(trials.length))])
    setPhase('ready')
    setMessage('')
  }

  function end() {
    cancelCue()
    setTrials([])
    setCompleted(null)
    setPreview(null)
    setPhase('idle')
    setMessage('')
  }

  function save() {
    if (!completed) return
    try {
      const key = historyKey(owner)
      if (!key) throw new Error('No active account')
      const previous = decodeSessions(localStorage.getItem(key))
      const next = [completed, ...previous.filter(s => s.id !== completed.id)].slice(0, HISTORY_LIMIT)
      localStorage.setItem(key, JSON.stringify(next))
      setHistory(next)
      setMessage('Sesi tersimpan di perangkat ini.')
    } catch { setMessage('Sesi belum tersimpan. Periksa akun atau penyimpanan browser.') }
  }

  function clearHistory() {
    try {
      const key = historyKey(owner)
      if (!key) throw new Error('No active account')
      localStorage.removeItem(key)
      setHistory([])
      setMessage('Riwayat perangkat dihapus.')
    } catch { setMessage('Riwayat belum dapat dihapus.') }
  }

  return (
    <div className="grid gap-3" lang="id" data-sensory-lab>
      <p className="text-sm text-white/75">Latihan duduk · 8 percobaan</p>
      {phase === 'idle' && (
        <>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 text-sm">Jenis isyarat</legend>
            {(['audio', 'visual'] as const).map(value => (
              <label key={value} className="flex min-h-11 items-center gap-2">
                <input type="radio" name="sensory-cue-mode" checked={mode === value} onChange={() => {
                  cancelCue()
                  setMode(value)
                  setPreview(null)
                  setMessage('')
                }} />
                {value === 'audio' ? 'Audio' : 'Visual'}
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Kenali isyarat">
            {DIRECTIONS.map(direction => <button type="button" className={control} key={direction} onClick={() => void demo(direction)}>
              Contoh {labels[direction]}
            </button>)}
          </div>
        </>
      )}
      <SensoryDirectionScene direction={visualCue ?? null} reducedMotion />
      <div aria-label="Susunan haptik simulasi" className="grid grid-cols-4 gap-2 text-center text-xs">
        {DIRECTIONS.map(direction => (
          <span key={direction} className={`rounded-lg border px-1 py-2 ${(preview === direction && phase === 'idle') || (last?.target === direction && (phase === 'ready' || phase === 'done')) ? 'border-cyan-300 text-cyan-200' : 'border-white/10 text-white/60'}`}>
            {labels[direction]}
          </span>
        ))}
        <span className="col-span-4 text-white/60">Haptik · SIMULASI</span>
      </div>
      {active && <p className="text-sm tabular-nums" data-sensory-progress>Percobaan {trials.length + 1}/{TRIALS}</p>}
      <div className="flex flex-wrap gap-2">
        {phase === 'idle' && <button type="button" className={control} onClick={start}>Mulai</button>}
        {phase === 'ready' && <button type="button" className={control} ref={primary} onClick={() => void showCue()}>{mode === 'audio' ? 'Putar isyarat' : 'Tampilkan isyarat'}</button>}
        {phase === 'paused' && <button type="button" className={control} ref={primary} onClick={resume}>Lanjut</button>}
        {active && phase !== 'paused' && <button type="button" className={control} onClick={pause}>Jeda</button>}
        {active && <button type="button" className={control} onClick={end}>Akhiri</button>}
      </div>
      {phase === 'answer' && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Pilih arah">
          {DIRECTIONS.map(direction => <button type="button" className={control} key={direction} ref={direction === 'north' ? primary : undefined} onClick={() => answer(direction)}>{labels[direction]}</button>)}
        </div>
      )}
      {summary && completed && (
        <div data-sensory-result className="space-y-2">
          <p className="text-lg font-semibold tabular-nums">{summary.correct}/{summary.total} tepat · {summary.medianCorrectMs === null ? '—' : `${Math.round(summary.medianCorrectMs)} ms`}</p>
          {baselineSummary && <p className="text-sm text-white/75">Sesi awal · {baselineSummary.correct}/{baselineSummary.total} tepat · {baselineSummary.medianCorrectMs === null ? '—' : `${Math.round(baselineSummary.medianCorrectMs)} ms`}</p>}
          <div className="flex flex-wrap gap-2">
            {owner && <button type="button" className={control} disabled={history.some(s => s.id === completed.id)} onClick={save}>Simpan di perangkat</button>}
            <button type="button" className={control} ref={primary} onClick={end}>Latihan lagi</button>
          </div>
        </div>
      )}
      <p role="status" className="min-h-5 text-sm text-cyan-100">{message}</p>
      {history.length > 0 && <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center">Riwayat · {history.length}</summary>
        <ul className="space-y-1">
          {history.map(s => <li key={s.id}>{new Date(s.completedAt).toLocaleDateString('id-ID')} · {s.mode === 'audio' ? 'Audio' : 'Visual'} · {summarizeTrials(s.trials).correct}/{TRIALS}</li>)}
        </ul>
        <button type="button" className={`${control} mt-2`} onClick={clearHistory}>Hapus riwayat perangkat</button>
      </details>}
      <details className="text-sm text-white/75">
        <summary className="flex min-h-11 cursor-pointer items-center">ⓘ Cara ukur</summary>
        <dl className="grid gap-2">
          <div><dt className="font-semibold">Akurasi</dt><dd>Jawaban tepat ÷ percobaan.</dd></div>
          <div><dt className="font-semibold">Waktu respons</dt><dd>Median jawaban tepat sejak pilihan tampil. Latensi perangkat belum dikalibrasi.</dd></div>
          <div><dt className="font-semibold">Perbandingan</dt><dd>Gunakan jenis isyarat dan perangkat yang sama.</dd></div>
          <div><dt className="font-semibold">Pola nada</dt><dd>Utara rendah–tinggi, Timur tinggi–tinggi, Selatan tinggi–rendah, Barat rendah–rendah.</dd></div>
          <div><dt className="font-semibold">Privasi</dt><dd>Simpan opsional di browser akun ini. Tanpa kamera atau mikrofon.</dd></div>
        </dl>
        <p className="mt-2">Berhenti jika pusing atau tidak nyaman.</p>
        <a className="mt-2 inline-block text-cyan-200 underline" href="https://doi.org/10.1038/221963a0" target="_blank" rel="noreferrer">Riset dasar substitusi sensorik</a>
      </details>
    </div>
  )
}
