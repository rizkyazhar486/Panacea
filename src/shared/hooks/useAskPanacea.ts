import { useLayoutEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ASK_SESSION_KEY, askDraftBuffer, currentAskDraftSession, removeLegacyAskDraft } from './askPanaceaDraft'

/** Draft-only navigation. No automatic inference or record mutation. */
export function useAskPanacea(scope: string | null) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState({ scope, value: '' })
  const [error, setError] = useState(false)
  const value = draft.scope === scope ? draft.value : ''
  useLayoutEffect(() => {
    setDraft(previous => previous.scope === scope ? previous : { scope, value: '' })
    setError(false)
    askDraftBuffer.discardForScope(scope)
    removeLegacyAskDraft()
    const onSessionChange = (event: StorageEvent) => {
      if (event.key !== ASK_SESSION_KEY && event.key !== null) return
      if (!currentAskDraftSession(scope)) { askDraftBuffer.clear(); setDraft({ scope: null, value: '' }); setError(true) }
    }
    window.addEventListener('storage', onSessionChange)
    return () => window.removeEventListener('storage', onSessionChange)
  }, [scope])
  const change = (value: string) => { setDraft({ scope, value }); setError(false) }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!scope || !currentAskDraftSession(scope)) { askDraftBuffer.clear(); setDraft({ scope: null, value: '' }); setError(true); return }
    if (!value.trim()) { askDraftBuffer.clear(); navigate('/chatbot'); return }
    const id = askDraftBuffer.begin(scope, value)
    if (!id) { setError(true); return }
    setDraft({ scope, value: '' })
    navigate('/chatbot', { state: { askDraftId: id } })
  }
  return { value, change, submit, canTransfer: !!scope, error }
}
