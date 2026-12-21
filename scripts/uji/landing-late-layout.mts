import assert from 'node:assert/strict'
import test from 'node:test'
import { alignWhenScrollStops } from '../../src/pages/landing/components/alignWhenScrollStops.ts'

function fixture() {
  const events = new EventTarget()
  let tick: (() => void) | undefined
  let top = -900
  let calls = 0
  const win = Object.assign(events, {
    scrollY: 0,
    setInterval(fn: () => void) { tick = fn; return 1 },
    clearInterval() { tick = undefined },
  })
  const target = {
    isConnected: true,
    getBoundingClientRect: () => ({ top }),
    scrollIntoView() {
      calls++
      top = 68
      events.dispatchEvent(new Event('scrollend'))
    },
  }
  const cancel = alignWhenScrollStops(target as unknown as Element, win as unknown as Window)
  const advance = (ms: number) => { for (let i = 0; i < ms; i += 50) tick?.() }
  return { win, target, advance, cancel, drift() { top = -897 }, calls: () => calls, active: () => !!tick }
}

test('late layout shift after scrollend gets one bounded correction', () => {
  const f = fixture()
  f.win.scrollY = 1500
  f.win.dispatchEvent(new Event('scrollend'))
  f.advance(100)
  assert.equal(f.calls(), 1)
  f.drift()
  f.advance(400)
  assert.equal(f.calls(), 2)
  f.drift()
  f.advance(1000)
  assert.equal(f.calls(), 2)
  assert.equal(f.active(), false)
})

test('no scrollend required, stable layout causes no extra jump', () => {
  const f = fixture()
  f.win.scrollY = 2000
  f.advance(1500)
  assert.equal(f.calls(), 1)
  assert.equal(f.active(), false)
})

test('reader control, explicit cancellation and navigation end the watch', () => {
  for (const event of ['wheel','touchstart','pointerdown','keydown','cancel','detach']) {
    const f = fixture()
    f.win.scrollY = 1500
    f.advance(250)
    if (event === 'cancel') f.cancel()
    else if (event === 'detach') f.target.isConnected = false
    else f.win.dispatchEvent(new Event(event))
    f.drift()
    f.advance(1000)
    assert.equal(f.calls(), 1, event)
    assert.equal(f.active(), false)
  }
})

test('idle watch expires without scrolling', () => {
  const f = fixture()
  f.advance(650)
  f.win.dispatchEvent(new Event('scrollend'))
  assert.equal(f.calls(), 0)
  assert.equal(f.active(), false)
})
