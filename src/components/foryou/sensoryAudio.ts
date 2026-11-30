import type { Direction } from './sensoryExperiment.ts'

const LOW_HZ = 540
const HIGH_HZ = 880

export const DIRECTION_CUES = {
  north: { label: 'Low, high', frequencies: [LOW_HZ, HIGH_HZ] },
  east: { label: 'High, high', frequencies: [HIGH_HZ, HIGH_HZ] },
  south: { label: 'High, low', frequencies: [HIGH_HZ, LOW_HZ] },
  west: { label: 'Low, low', frequencies: [LOW_HZ, LOW_HZ] },
} as const satisfies Record<Direction, { label: string; frequencies: readonly [number, number] }>

const MAX_GAIN = 0.06
const LEAD_SECONDS = 0.012
const ATTACK_SECONDS = 0.012
const RELEASE_START_SECONDS = 0.060
const NOTE_SECONDS = 0.080
const NOTE_SPACING_SECONDS = 0.120
const RESUME_TIMEOUT_MS = 800

type Cue = { oscillator: OscillatorNode; gain: GainNode }
type AudioWindow = Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }

export class SensoryAudio {
  private context: AudioContext | null = null
  private cue: Cue | null = null
  private cancelResume: (() => void) | null = null
  private request = 0

  /** Start from a user gesture. True means the cue was scheduled on the browser audio clock. */
  async play(direction: Direction): Promise<boolean> {
    this.stop()
    const request = this.request

    try {
      const context = this.getContext()
      if (!context) return false
      if (context.state !== 'running' && !await this.resume(context)) return false
      if (request !== this.request || context.state !== 'running') return false

      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const cue = { oscillator, gain }
      this.cue = cue
      oscillator.onended = () => {
        if (this.cue === cue) this.disconnect(cue)
      }
      oscillator.type = 'sine'
      gain.gain.value = 0
      oscillator.connect(gain)
      gain.connect(context.destination)

      const start = context.currentTime + LEAD_SECONDS
      for (const [index, frequency] of DIRECTION_CUES[direction].frequencies.entries()) {
        const note = start + index * NOTE_SPACING_SECONDS
        oscillator.frequency.setValueAtTime(frequency, note)
        gain.gain.setValueAtTime(0, note)
        gain.gain.linearRampToValueAtTime(MAX_GAIN, note + ATTACK_SECONDS)
        gain.gain.setValueAtTime(MAX_GAIN, note + RELEASE_START_SECONDS)
        gain.gain.linearRampToValueAtTime(0, note + NOTE_SECONDS)
      }

      oscillator.start(start)
      oscillator.stop(start + NOTE_SPACING_SECONDS + NOTE_SECONDS)
      return true
    } catch {
      if (request === this.request) this.stop()
      return false
    }
  }

  stop(): void {
    this.request += 1
    this.cancelResume?.()
    const cue = this.cue
    if (!cue) return
    this.disconnect(cue)
    try { cue.oscillator.stop() } catch { /* A failed schedule may leave it unstarted. */ }
  }

  close(): void {
    this.stop()
    const context = this.context
    this.context = null
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined)
    }
  }

  private getContext(): AudioContext | null {
    if (this.context && this.context.state !== 'closed') return this.context
    if (typeof window === 'undefined') return null
    const audioWindow = window as AudioWindow
    const Audio = audioWindow.AudioContext ?? audioWindow.webkitAudioContext
    if (!Audio) return null
    this.context = new Audio({ latencyHint: 'interactive' })
    return this.context
  }

  private resume(context: AudioContext): Promise<boolean> {
    return new Promise((resolve) => {
      const settle = (running: boolean) => {
        clearTimeout(timer)
        if (this.cancelResume === cancel) this.cancelResume = null
        resolve(running)
      }
      const cancel = () => settle(false)
      const timer = setTimeout(cancel, RESUME_TIMEOUT_MS)
      this.cancelResume = cancel
      try {
        void context.resume().then(() => settle(context.state === 'running'), cancel)
      } catch {
        cancel()
      }
    })
  }

  private disconnect(cue: Cue): void {
    this.cue = null
    cue.oscillator.onended = null
    cue.oscillator.disconnect()
    cue.gain.disconnect()
  }
}
