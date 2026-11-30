import assert from 'node:assert/strict'
import test from 'node:test'
import { DIRECTION_CUES, SensoryAudio } from '../../src/components/foryou/sensoryAudio.ts'

function createAudioContextMock(t, { state = 'running', resume } = {}) {
  const contexts = []
  class AudioContextStub {
    constructor() {
      this.state = state
      this.currentTime = 10
      this.destination = {}
      this.oscillators = []
      this.gains = []
      this.resumeCalls = 0
      contexts.push(this)
    }
    resume() {
      this.resumeCalls += 1
      return resume?.(this)
    }
    createOscillator() {
      const frequencies = []
      const oscillator = {
        frequencies,
        frequency: { setValueAtTime: (...event) => frequencies.push(event) },
        start(time) { this.startTime = time },
        stop(time) { this.stopTime = time },
        connect(gain) { this.output = gain },
        disconnect() { this.output = null },
      }
      this.oscillators.push(oscillator)
      return oscillator
    }
    createGain() {
      const envelope = []
      const gain = {
        envelope,
        gain: {
          setValueAtTime: (...event) => envelope.push(event),
          linearRampToValueAtTime: (...event) => envelope.push(event),
        },
        connect(destination) { this.output = destination },
        disconnect() { this.output = null },
      }
      this.gains.push(gain)
      return gain
    }
    async close() {
      this.state = 'closed'
    }
  }
  const prior = globalThis.window
  globalThis.window = { AudioContext: AudioContextStub }
  t.after(() => {
    if (prior === undefined) delete globalThis.window
    else globalThis.window = prior
  })
  return contexts
}

test('uses one monaural sine oscillator per cue, four distinct patterns and bounded gain', async (t) => {
  const contexts = createAudioContextMock(t)
  const audio = new SensoryAudio()
  t.after(() => audio.close())
  const patterns = new Set()

  for (const direction of Object.keys(DIRECTION_CUES)) {
    assert.equal(await audio.play(direction), true)
    const { oscillators, gains, destination } = contexts[0]
    const oscillator = oscillators.at(-1)
    const gain = gains.at(-1)
    assert.equal(oscillator.type, 'sine')
    assert.equal(oscillator.output, gain)
    assert.equal(gain.output, destination)
    assert.equal(oscillator.frequencies.length, 2)
    patterns.add(oscillator.frequencies.map(([frequency]) => frequency).join(','))
    assert.ok(oscillator.stopTime > oscillator.startTime)
    assert.ok(oscillator.stopTime - oscillator.startTime <= 0.21)
    assert.ok(gain.envelope.every(([value]) => value >= 0 && value <= 0.06))

    if (oscillators.length > 1) {
      const previous = oscillators.at(-2)
      assert.equal(previous.stopTime, undefined)
      assert.equal(previous.onended, null)
      assert.equal(previous.output, null)
      assert.equal(gains.at(-2).output, null)
    }
  }

  assert.equal(patterns.size, 4)
  assert.equal(contexts.length, 1)
  const { oscillators, gains } = contexts[0]
  oscillators.at(-1).onended()
  assert.equal(oscillators.at(-1).output, null)
  assert.equal(gains.at(-1).output, null)
})

test('resume runs synchronously before await and close prevents a pending cue from leaking', async (t) => {
  let finishResume
  const contexts = createAudioContextMock(t, {
    state: 'suspended',
    resume(context) {
      return new Promise((resolve) => {
        finishResume = () => {
          context.state = 'running'
          resolve()
        }
      })
    },
  })
  const audio = new SensoryAudio()
  t.after(() => audio.close())
  const pending = audio.play('north')
  assert.equal(contexts[0].resumeCalls, 1)
  const finishOld = finishResume

  audio.close()
  assert.equal(contexts[0].state, 'closed')
  assert.equal(await pending, false)
  finishOld()
  assert.equal(contexts[0].oscillators.length, 0)

  const next = audio.play('south')
  finishResume()
  assert.equal(await next, true)
  assert.equal(contexts[1].oscillators.length, 1)
  audio.stop()
  assert.equal(contexts[1].oscillators[0].output, null)
})

test('a blocked AudioContext reports unavailable without creating a waveform', async (t) => {
  const contexts = createAudioContextMock(t, {
    state: 'suspended',
    resume: () => Promise.reject(new Error('browser blocked audio')),
  })
  const audio = new SensoryAudio()
  t.after(() => audio.close())
  assert.equal(await audio.play('east'), false)
  assert.equal(contexts[0].oscillators.length, 0)
})

test('resume timeout prevents stale audio after the request expires', async (t) => {
  let lateResolve
  const contexts = createAudioContextMock(t, {
    state: 'suspended',
    resume(context) {
      return new Promise((resolve) => {
        lateResolve = () => {
          context.state = 'running'
          resolve()
        }
      })
    },
  })
  const audio = new SensoryAudio()
  t.after(() => audio.close())
  assert.equal(await audio.play('west'), false)
  lateResolve()
  assert.equal(contexts[0].oscillators.length, 0)
})
