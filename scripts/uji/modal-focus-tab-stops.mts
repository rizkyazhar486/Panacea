// A disabled fieldset excludes descendants from native keyboard navigation; its first legend remains enabled.
// The DOM-backed check was independently reproduced in jsdom with layout rects injected.
import assert from 'node:assert/strict'
import { tabStops } from '../../src/shared/hooks/useModalFocus.ts'

const originalStyle = globalThis.getComputedStyle
const originalInput = globalThis.HTMLInputElement
try {
  class Input {}
  Object.defineProperty(globalThis, 'HTMLInputElement', { value: Input, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'getComputedStyle', { value: () => ({ visibility: 'visible' }), configurable: true, writable: true })
  const stop = (id: string, disabled = false) => ({
    id, tabIndex: 0,
    getClientRects: () => [{}],
    closest: () => null,
    // The platform's CSS selector encodes fieldset inheritance and the first-legend exception.
    matches: (selector: string) => selector === ':disabled' && disabled,
  })
  const first = stop('first')
  const last = stop('last')
  const inherited = stop('fieldset-descendant', true)
  const firstLegend = stop('fieldset-first-legend')
  const root = { querySelectorAll: () => [first, last, firstLegend, inherited] } as unknown as HTMLElement
  assert.deepEqual(tabStops(root), [first, last, firstLegend], 'native disabled descendants must not mask the true last tab stop')
  console.log('modal-focus-tab-stops: inherited disabled control excluded; first legend remains tabbable')
} finally {
  if (originalStyle === undefined) Reflect.deleteProperty(globalThis, 'getComputedStyle')
  else Object.defineProperty(globalThis, 'getComputedStyle', { value: originalStyle, configurable: true, writable: true })
  if (originalInput === undefined) Reflect.deleteProperty(globalThis, 'HTMLInputElement')
  else Object.defineProperty(globalThis, 'HTMLInputElement', { value: originalInput, configurable: true, writable: true })
}
