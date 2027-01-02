import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui'
import { aiAvailable, draftEMRFromConsult, type AISettings, type EMRDraft, type PatientContext } from '../../lib/ai'
import { useBahasa } from '../../lib/useBahasa'
import { MAX_TRANSCRIPT_CHARS, redactTranscript } from '../../domains/voice/engine/consultTranscript.ts'
import { BodyListens } from './BodyListens'
import { speechLanguage, speechMessage, startSpeech, type SpeechSession, type SpeechState } from '../../domains/voice/engine/speech.ts'

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

interface ConsultRecorderProps {
  settings: AISettings
  context: PatientContext
  onDraft(draft: EMRDraft): { filled: number; kept: number }
}

/**
 * Records a consultation as text and drafts the note from it. Speech is recognized on this device and no audio is
 * saved; the transcript lives only in this component and goes away with it.
 */
export function ConsultRecorder({ settings, context, onDraft }: ConsultRecorderProps) {
  const id = useBahasa() === 'id'
  const lang = id ? 'id' : 'en'
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState<SpeechState>('stopped')
  const [transcript, setTranscript] = useState('')
  const [interim, setInterim] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [drafting, setDrafting] = useState(false)
  const [message, setMessage] = useState('')
  const session = useRef<SpeechSession | null>(null)
  const draftWhenStopped = useRef(false)
  const mounted = useRef(true)

  const recording = state !== 'stopped'
  const full = transcript.length >= MAX_TRANSCRIPT_CHARS

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; draftWhenStopped.current = false; session.current?.stop() }
  }, [])
  useEffect(() => {
    if (state !== 'listening') return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    let lock: { release(): Promise<void> } | undefined
    void (navigator as { wakeLock?: { request(type: 'screen'): Promise<typeof lock> } }).wakeLock?.request('screen')
      .then((held) => { lock = held }).catch(() => { /* the screen may sleep; recording still works */ })
    return () => { clearInterval(timer); void lock?.release().catch(() => {}) }
  }, [state])
  useEffect(() => { if (full) session.current?.stop() }, [full])
  // The last words arrive after Stop, so the summary starts only once the recognizer has finished.
  useEffect(() => {
    if (state !== 'stopped' || !draftWhenStopped.current) return
    draftWhenStopped.current = false
    void summarize()
  }, [state]) // eslint-disable-line react-hooks/exhaustive-deps

  function record(): void {
    setMessage('')
    session.current = startSpeech({ lang: speechLanguage(lang), deviceOnly: true }, {
      onText: (text) => setTranscript((t) => (t ? `${t}\n${text}` : text)),
      onInterim: setInterim,
      onState: setState,
      onProblem: (problem) => setMessage(speechMessage(problem, lang)),
    })
  }

  function finish(): void {
    if (!recording) { void summarize(); return }
    draftWhenStopped.current = true
    session.current?.stop()
  }

  async function summarize(): Promise<void> {
    const said = transcript.trim()
    if (!said) { setMessage(id ? 'Belum ada ucapan yang terekam.' : 'Nothing was recorded yet.'); return }
    setDrafting(true)
    setMessage('')
    try {
      const draft = await draftEMRFromConsult(settings, redactTranscript(said, context.patient.name), context)
      // Another patient's note may be open by now: a late answer must not land there.
      if (!mounted.current) return
      const { filled, kept } = onDraft(draft)
      const keptNote = kept ? (id ? ` ${kept} kolom yang sudah Anda isi tidak diubah.` : ` ${kept} fields you had filled were left alone.`) : ''
      setMessage((id ? `Draf siap: ${filled} kolom riwayat terisi.` : `Draft ready: ${filled} history fields filled.`) + keptNote + (id ? ' Periksa, lalu simpan.' : ' Review it, then save.'))
    } catch {
      setMessage(id ? 'Ringkasan belum berhasil. Transkrip masih ada; coba lagi.' : 'The summary failed. The transcript is still here; try again.')
    } finally {
      setDrafting(false)
    }
  }

  return (
    <section data-consult-recorder data-pmd-unclamped="true" aria-label={id ? 'Rekam konsultasi' : 'Record consultation'} className="mb-4 rounded-2xl border border-neutral-200 p-4 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold">{id ? 'Rekam konsultasi' : 'Record consultation'}</h3>
        {(recording || seconds > 0) && <span role="timer" className="text-sm font-semibold">{recording ? '● ' : ''}{clock(seconds)}</span>}
      </div>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
        {id ? 'Suara diubah menjadi teks di perangkat ini dan tidak disimpan. Saat diringkas, hanya teksnya dikirim ke AI; nama pasien dan nomor disamarkan. Jangan sebut nama orang lain.' : 'Speech becomes text on this device and no audio is saved. Only the text goes to the AI for the summary, with the patient’s name and numbers hidden. Avoid naming other people.'}
      </p>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={consent} disabled={recording} onChange={(e) => setConsent(e.target.checked)} className="h-5 w-5" />
        {id ? 'Pasien setuju percakapan ini direkam' : 'The patient agrees to this recording'}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {recording
          ? <Button variant="outline" onClick={() => session.current?.stop()}>{id ? 'Jeda' : 'Pause'}</Button>
          : <Button onClick={record} disabled={!consent || drafting || full}>{transcript ? (id ? 'Lanjut rekam' : 'Resume') : (id ? 'Mulai rekam' : 'Start recording')}</Button>}
        {(recording || transcript) && aiAvailable() && (
          <Button onClick={finish} disabled={drafting || !consent}>{drafting ? (id ? 'Meringkas…' : 'Summarizing…') : (id ? 'Selesai & ringkas' : 'Finish & summarize')}</Button>
        )}
      </div>
      {state === 'preparing' && <p role="status" className="mt-3 text-sm">{id ? 'Menyiapkan pengenal suara. Pertama kali perlu mengunduh paket bahasa.' : 'Preparing speech recognition. The first time downloads a language pack.'}</p>}
      {full && <p role="status" className="mt-3 text-sm">{id ? 'Batas panjang rekaman tercapai. Ringkas bagian ini dulu.' : 'The recording limit was reached. Summarize this part first.'}</p>}
      {message && <p role="status" className="mt-3 text-sm font-semibold">{message}</p>}
      {(recording || transcript) && <BodyListens transcript={interim ? `${transcript}\n${interim}` : transcript} lang={lang} />}
      {(recording || transcript) && (
        <div className="mt-3">
          <label className="text-sm font-semibold" htmlFor="consult-transcript">{id ? 'Transkrip (bisa diperbaiki)' : 'Transcript (editable)'}</label>
          <textarea id="consult-transcript" data-no-dictation rows={6} value={transcript} readOnly={recording || drafting} onChange={(e) => setTranscript(e.target.value)} className="mt-1 w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm dark:border-white/10" />
          {interim && <p aria-hidden="true" className="text-sm text-neutral-500">{interim}</p>}
          {!recording && transcript && <Button variant="outline" disabled={drafting} onClick={() => { setTranscript(''); setSeconds(0); setMessage('') }}>{id ? 'Hapus transkrip' : 'Delete transcript'}</Button>}
        </div>
      )}
    </section>
  )
}
