// Speech to text through the browser's own recognizer.
//
// The default recognizer in Chrome sends the microphone audio to its maker's
// servers. That is the user's own choice for their own notes, but a clinician's
// microphone carries a patient's voice, so `deviceOnly` sessions run only when
// recognition happens on this device and otherwise refuse to start.
// No audio is ever stored: the recognizer returns text and nothing else is kept.

export type SpeechProblem = 'unsupported' | 'not-on-device' | 'download-failed' | 'denied' | 'no-microphone' | 'silent' | 'network' | 'failed'
export type SpeechState = 'preparing' | 'listening' | 'stopped'

interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  processLocally?: boolean
  onaudiostart: (() => void) | null
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
interface RecognitionOptions { langs: string[]; processLocally: boolean }
export interface RecognitionClass {
  new (): Recognition
  available?(options: RecognitionOptions): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>
  install?(options: RecognitionOptions): Promise<boolean>
}

export interface SpeechHandlers {
  onText(text: string): void
  onInterim?(text: string): void
  onState(state: SpeechState): void
  onProblem(problem: SpeechProblem): void
}
export interface SpeechSession { stop(): void }

export function recognitionClass(scope: unknown = globalThis): RecognitionClass | undefined {
  const w = scope as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const speechLanguage = (lang: string): string => (lang === 'id' ? 'id-ID' : 'en-US')

const FATAL: Record<string, SpeechProblem> = {
  'not-allowed': 'denied', 'service-not-allowed': 'denied', 'audio-capture': 'no-microphone',
  'language-not-supported': 'not-on-device', network: 'network',
}
/** A recognizer that keeps ending at once would otherwise restart forever. */
const MAX_QUICK_ENDS = 5
const QUICK_END_MS = 1000
/** A microphone that is blocked or stuck reports nothing at all, so silence here is treated as a failure. */
const MICROPHONE_WAIT_MS = 8000

/** Make sure this language runs on the device, downloading its pack once if needed. Returns the reason if it cannot. */
async function prepareOnDevice(Recognizer: RecognitionClass, lang: string): Promise<SpeechProblem | null> {
  if (!Recognizer.available || !Recognizer.install || !('processLocally' in Recognizer.prototype)) return 'not-on-device'
  const options = { langs: [lang], processLocally: true }
  try {
    const status = await Recognizer.available(options)
    if (status === 'available') return null
    if (status === 'unavailable') return 'not-on-device'
    return (await Recognizer.install(options)) ? null : 'download-failed'
  } catch {
    return 'download-failed'
  }
}

export function startSpeech(
  options: { lang: string; deviceOnly: boolean; Recognizer?: RecognitionClass; now?: () => number; microphoneWaitMs?: number },
  handlers: SpeechHandlers,
): SpeechSession {
  const { lang, deviceOnly, Recognizer = recognitionClass(), now = Date.now, microphoneWaitMs = MICROPHONE_WAIT_MS } = options
  let recognizer: Recognition | null = null
  let active = true
  let finished = false
  let startedAt = 0
  let quickEnds = 0
  let heardMicrophone = false
  let waiting: ReturnType<typeof setTimeout> | undefined

  function finish(problem?: SpeechProblem): void {
    if (!active) return
    active = false
    clearTimeout(waiting)
    finished = true
    if (problem) handlers.onProblem(problem)
    handlers.onState('stopped')
    recognizer?.abort()
  }

  function listen(): void {
    if (!active || !Recognizer) return
    const current = new Recognizer()
    recognizer = current
    current.lang = lang
    current.continuous = true
    current.interimResults = true
    if (deviceOnly) current.processLocally = true
    // Only now is anything being heard; saying so earlier could hide a dead microphone.
    current.onaudiostart = () => {
      clearTimeout(waiting)
      if (!active || heardMicrophone) return
      heardMicrophone = true
      handlers.onState('listening')
    }
    current.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]!
        const text = result[0]?.transcript.trim() ?? ''
        if (result.isFinal) { if (text) handlers.onText(text) } else interim += ` ${text}`
      }
      handlers.onInterim?.(interim.trim())
    }
    // Silence and aborts are normal: `onend` follows and listening resumes.
    current.onerror = (event) => {
      const problem = FATAL[event.error ?? '']
      if (problem) finish(problem)
    }
    current.onend = () => {
      handlers.onInterim?.('')
      if (!active) { if (!finished) { finished = true; handlers.onState('stopped') } return }
      quickEnds = now() - startedAt < QUICK_END_MS ? quickEnds + 1 : 0
      if (quickEnds >= MAX_QUICK_ENDS) finish('failed')
      else listen()
    }
    startedAt = now()
    try { current.start() } catch { finish('failed') }
  }

  void (async () => {
    if (!Recognizer) return finish('unsupported')
    handlers.onState('preparing')
    const problem = deviceOnly ? await prepareOnDevice(Recognizer, lang) : null
    if (problem) return finish(problem)
    if (!active) return
    waiting = setTimeout(() => finish('silent'), microphoneWaitMs)
    listen()
  })()

  return {
    stop() {
      if (!active) return
      active = false
      clearTimeout(waiting)
      // `stop` still delivers the last words, then `onend` reports the stop.
      if (recognizer) recognizer.stop()
      else handlers.onState('stopped')
    },
  }
}

const MESSAGES: Record<SpeechProblem, { id: string; en: string }> = {
  unsupported: { id: 'Peramban ini belum mendukung suara ke teks. Gunakan mikrofon di papan ketik ponsel, atau Chrome di komputer.', en: 'This browser cannot turn speech into text. Use the microphone on your phone keyboard, or Chrome on a computer.' },
  'not-on-device': { id: 'Suara pasien hanya boleh diproses di perangkat ini, dan peramban ini belum bisa. Gunakan Chrome versi baru di komputer.', en: 'Patient speech may only be processed on this device, and this browser cannot do that. Use a recent Chrome on a computer.' },
  'download-failed': { id: 'Paket bahasa belum berhasil diunduh. Periksa internet, lalu coba lagi.', en: 'The language pack could not be downloaded. Check your connection, then try again.' },
  denied: { id: 'Izin mikrofon ditolak. Izinkan di pengaturan peramban, lalu coba lagi.', en: 'Microphone access was denied. Allow it in the browser settings, then try again.' },
  'no-microphone': { id: 'Mikrofon tidak ditemukan di perangkat ini.', en: 'No microphone was found on this device.' },
  silent: { id: 'Mikrofon tidak memberi suara, jadi tidak ada yang terekam. Periksa izin mikrofon untuk peramban di pengaturan perangkat, lalu coba lagi.', en: 'The microphone gave no sound, so nothing was recorded. Check microphone access for the browser in the device settings, then try again.' },
  network: { id: 'Koneksi terputus saat mengenali suara. Coba lagi.', en: 'The connection dropped while recognizing speech. Try again.' },
  failed: { id: 'Suara tidak dapat dikenali saat ini. Coba lagi.', en: 'Speech could not be recognized right now. Try again.' },
}
export const speechMessage = (problem: SpeechProblem, lang: string): string => MESSAGES[problem][lang === 'id' ? 'id' : 'en']
