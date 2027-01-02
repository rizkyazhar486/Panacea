import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui'
import { useBahasa } from '../../lib/useBahasa'
import { MAX_TRANSCRIPT_CHARS } from '../../domains/voice/engine/consultTranscript.ts'
import { BodyListens } from './BodyListens'
import { speechLanguage, speechMessage, startSpeech, type SpeechSession, type SpeechState } from '../../domains/voice/engine/speech.ts'

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

/**
 * Turns a consultation into text on this device, for the doctor to read while writing the note. The transcript is never
 * sent, summarized or saved: it lives in this component and goes with it, or at once when consent is withdrawn.
 * Render it with a key of account, patient and note, so one person's words cannot appear under another.
 */
export function ConsultRecorder() {
  const id = useBahasa() === 'id'
  const lang = id ? 'id' : 'en'
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState<SpeechState>('stopped')
  const [transcript, setTranscript] = useState('')
  const [interim, setInterim] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [message, setMessage] = useState('')
  const session = useRef<SpeechSession | null>(null)

  const recording = state !== 'stopped'
  const full = transcript.length >= MAX_TRANSCRIPT_CHARS

  useEffect(() => () => session.current?.abort(), [])
  useEffect(() => {
    if (state !== 'listening') return
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    let lock: { release(): Promise<void> } | undefined
    void (navigator as { wakeLock?: { request(type: 'screen'): Promise<typeof lock> } }).wakeLock?.request('screen')
      .then((held) => { lock = held }).catch(() => { /* the screen may sleep; recording still works */ })
    return () => { clearInterval(timer); void lock?.release().catch(() => {}) }
  }, [state])
  useEffect(() => { if (full) session.current?.stop() }, [full])

  function record(): void {
    setMessage('')
    session.current = startSpeech({ lang: speechLanguage(lang) }, {
      onText: (text) => setTranscript((t) => (t ? `${t}\n${text}` : text).slice(0, MAX_TRANSCRIPT_CHARS)),
      onInterim: setInterim,
      onState: setState,
      onProblem: (problem) => setMessage(speechMessage(problem, lang)),
    })
  }

  function forget(): void {
    session.current?.abort()
    setTranscript(''); setInterim(''); setSeconds(0); setMessage('')
  }

  function changeConsent(agreed: boolean): void {
    setConsent(agreed)
    if (agreed) return
    forget()
    setMessage(id ? 'Persetujuan dicabut. Rekaman berhenti dan transkrip dihapus.' : 'Consent withdrawn. Recording stopped and the transcript was deleted.')
  }

  return (
    <section data-consult-recorder data-pmd-unclamped="true" aria-label={id ? 'Rekam konsultasi' : 'Record consultation'} className="mb-4 rounded-2xl border border-neutral-200 p-4 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-bold">{id ? 'Rekam konsultasi' : 'Record consultation'}</h3>
        {(recording || seconds > 0) && <span role="timer" className="text-sm font-semibold">{recording ? '● ' : ''}{clock(seconds)}</span>}
      </div>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
        {id ? 'Suara menjadi teks di perangkat ini. Tidak disimpan dan tidak dikirim ke mana pun. Baca, lalu tulis catatannya di bawah.' : 'Speech becomes text on this device. It is not saved and not sent anywhere. Read it, then write the note below.'}
      </p>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => changeConsent(e.target.checked)} className="h-5 w-5" />
        {id ? 'Pasien setuju percakapan ini direkam' : 'The patient agrees to this recording'}
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {recording
          ? <Button variant="outline" onClick={() => session.current?.stop()}>{id ? 'Jeda' : 'Pause'}</Button>
          : <Button onClick={record} disabled={!consent || full}>{transcript ? (id ? 'Lanjut rekam' : 'Resume') : (id ? 'Mulai rekam' : 'Start recording')}</Button>}
      </div>
      {state === 'preparing' && <p role="status" className="mt-3 text-sm">{id ? 'Menyiapkan pengenal suara. Pertama kali perlu mengunduh paket bahasa.' : 'Preparing speech recognition. The first time downloads a language pack.'}</p>}
      {full && <p role="status" className="mt-3 text-sm">{id ? 'Batas panjang rekaman tercapai. Tulis catatannya, hapus transkrip, lalu lanjut.' : 'The recording limit was reached. Write the note, delete the transcript, then continue.'}</p>}
      {message && <p role="status" className="mt-3 text-sm font-semibold">{message}</p>}
      {(recording || transcript) && <BodyListens transcript={interim ? `${transcript}\n${interim}` : transcript} lang={lang} />}
      {(recording || transcript) && (
        <div className="mt-3">
          <label className="text-sm font-semibold" htmlFor="consult-transcript">{id ? 'Transkrip (bisa diperbaiki)' : 'Transcript (editable)'}</label>
          <textarea id="consult-transcript" data-no-dictation rows={6} value={transcript} maxLength={MAX_TRANSCRIPT_CHARS} readOnly={recording} onChange={(e) => setTranscript(e.target.value)} className="mt-1 w-full resize-y rounded-xl border border-neutral-200 px-3 py-2 text-sm dark:border-white/10" />
          {interim && <p aria-hidden="true" className="text-sm text-neutral-500">{interim}</p>}
          {!recording && transcript && <Button variant="outline" onClick={forget}>{id ? 'Hapus transkrip' : 'Delete transcript'}</Button>}
        </div>
      )}
    </section>
  )
}
