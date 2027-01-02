// Which fields accept dictation, and how spoken text is placed in them.

const TEXT_INPUTS = new Set(['text', 'search', ''])
const SECRET = /password|one-time-code|^cc-/

export type TextField = HTMLInputElement | HTMLTextAreaElement

export function acceptsDictation(el: {
  tagName?: string; type?: string; readOnly?: boolean; disabled?: boolean; inputMode?: string
  getAttribute?(name: string): string | null; closest?(selector: string): unknown
} | null): boolean {
  if (!el || el.readOnly || el.disabled) return false
  if (el.closest?.('[data-no-dictation]')) return false
  if (SECRET.test(el.getAttribute?.('autocomplete') ?? '')) return false
  if (['numeric', 'decimal', 'tel', 'email', 'url'].includes(el.inputMode ?? '')) return false
  if (el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && TEXT_INPUTS.has(el.type ?? '')
}

/** Put `spoken` at the selection, with one space between words. */
export function insertSpoken(value: string, start: number, end: number, spoken: string): { value: string; caret: number } {
  const before = value.slice(0, start), after = value.slice(end)
  const lead = before && !/\s$/.test(before) ? ' ' : ''
  const trail = after && !/^[\s.,;:!?)]/.test(after) ? ' ' : ''
  const head = before + lead + spoken.trim()
  return { value: head + trail + after, caret: head.length }
}

/** Write through the native setter and fire `input`, so React state follows as if the text were typed. */
export function typeInto(field: TextField, spoken: string): void {
  const end = field.selectionEnd ?? field.value.length
  const next = insertSpoken(field.value, field.selectionStart ?? end, end, spoken)
  const limit = field.maxLength
  const text = limit >= 0 ? next.value.slice(0, limit) : next.value
  const proto = field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, text)
  field.dispatchEvent(new Event('input', { bubbles: true }))
  const caret = Math.min(next.caret, text.length)
  field.setSelectionRange(caret, caret)
}
