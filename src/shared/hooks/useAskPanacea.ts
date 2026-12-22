import { useCallback, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

// Held in memory only: a health question typed on a shared computer must not stay behind in browser storage.
let pendingQuestion = ''

/** Hands over the question typed on a superpage, once. The chat calls this when it opens. */
export function takePendingQuestion(): string {
  const question = pendingQuestion
  pendingQuestion = ''
  return question
}

/** Submit handler for an "Ask Panacea" box: opens the chat with the question ready to send. */
export function useAskPanacea(question: string) {
  const navigate = useNavigate()
  return useCallback((event: FormEvent) => {
    event.preventDefault()
    pendingQuestion = question.trim()
    navigate('/chatbot')
  }, [navigate, question])
}
