import { useCallback, useEffect, useRef, useState } from 'react'
import { Portal } from '../Portal'
import { useBahasa } from '../../lib/useBahasa'
import { recognitionClass, speechLanguage, speechMessage, startSpeech, type SpeechSession, type SpeechState } from '../../domains/voice/engine/speech.ts'
import { acceptsDictation, typeInto, type TextField } from '../../domains/voice/engine/textField.ts'

const SIZE = 36
const NOTICE_KEY = 'pmd_dictation_notice_v1'

interface Place { top: number; left: number }

function placeIn(field: TextField): Place | null {
  const box = field.getBoundingClientRect()
  if (box.width < 120 || box.bottom < 0 || box.top > window.innerHeight) return null
  const top = field.tagName === 'TEXTAREA' ? box.bottom - SIZE - 6 : box.top + (box.height - SIZE) / 2
  return { top, left: box.right - SIZE - 6 }
}

/**
 * One microphone for every text field in the app: it appears in the field being typed in.
 * Clinicians' speech can carry patient data, so for them recognition must run on the device.
 */
export function DictationButton({ deviceOnly }: { deviceOnly: boolean }) {
  const lang = useBahasa()
  const [field, setField] = useState<TextField | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [state, setState] = useState<SpeechState>('stopped')
  const [message, setMessage] = useState('')
  const session = useRef<SpeechSession | null>(null)

  const stop = useCallback(() => { session.current?.stop(); session.current = null }, [])

  useEffect(() => {
    if (!recognitionClass()) return
    const follow = () => {
      const el = document.activeElement as HTMLElement | null
      const next = acceptsDictation(el as never) ? el as TextField : null
      setField((previous) => {
        if (previous !== next) { stop(); setMessage('') }
        return next
      })
    }
    const left = () => setTimeout(follow, 0)
    follow()
    document.addEventListener('focusin', follow)
    document.addEventListener('focusout', left)
    return () => {
      document.removeEventListener('focusin', follow)
      document.removeEventListener('focusout', left)
      stop()
    }
  }, [stop])

  useEffect(() => {
    if (!field) { setPlace(null); return }
    const update = () => setPlace(field.isConnected ? placeIn(field) : null)
    update()
    const resized = new ResizeObserver(update)
    resized.observe(field)
    window.addEventListener('scroll', update, { capture: true, passive: true })
    window.addEventListener('resize', update)
    return () => {
      resized.disconnect()
      window.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
    }
  }, [field])

  function toggle(): void {
    if (!field) return
    if (state !== 'stopped') return stop()
    setMessage('')
    if (!deviceOnly) {
      try {
        if (!localStorage.getItem(NOTICE_KEY)) {
          localStorage.setItem(NOTICE_KEY, '1')
          setMessage(lang === 'id'
            ? 'Suara diubah menjadi teks oleh layanan peramban Anda. Panaceamed tidak menyimpan rekamannya.'
            : 'Your browser’s own service turns speech into text. Panaceamed keeps no recording.')
        }
      } catch { /* storage blocked: dictation still works */ }
    }
    const target = field
    session.current = startSpeech({ lang: speechLanguage(lang), deviceOnly }, {
      onText: (text) => { if (target.isConnected) typeInto(target, text); else stop() },
      onState: setState,
      onProblem: (problem) => setMessage(speechMessage(problem, lang)),
    })
  }

  if (!field || !place) return null
  const on = state !== 'stopped'
  const label = on ? (lang === 'id' ? 'Hentikan dikte' : 'Stop dictation') : (lang === 'id' ? 'Dikte dengan suara' : 'Dictate')
  const status = state === 'preparing' ? (lang === 'id' ? 'Menyiapkan…' : 'Preparing…') : message
  return (
    <Portal>
      <div data-dictation className="fixed z-[70]" style={place}>
        <button
          type="button"
          tabIndex={-1}
          aria-label={label}
          title={label}
          // Keep the field focused, so the caret and the phone keyboard stay where they are.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggle}
          className="grid place-items-center"
          style={{ width: SIZE, height: SIZE, borderRadius: 9999, border: 0, background: on ? '#b91c1c' : 'rgba(15,118,110,.12)', color: on ? '#fff' : '#0f766e' }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {on ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /> : <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>}
          </svg>
        </button>
        {status && (
          <p role="status" style={{ position: 'absolute', right: 0, top: SIZE + 6, width: 240, background: '#111827', color: '#fff', borderRadius: 10, padding: '8px 10px', fontSize: 12, lineHeight: 1.4 }}>{status}</p>
        )}
      </div>
    </Portal>
  )
}
