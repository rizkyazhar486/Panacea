export const DIRECTIONS = ['north', 'east', 'south', 'west'] as const
export type Direction = typeof DIRECTIONS[number]
export type CueMode = 'audio' | 'visual'
export const TRIALS = DIRECTIONS.length * 2
export const PROTOCOL = 'direction-v1' as const
export const HISTORY_LIMIT = 24

export interface TrialResponse {
  target: Direction
  response: Direction
  elapsedMs: number
}

export interface DirectionSession {
  id: string
  protocol: typeof PROTOCOL
  mode: CueMode
  completedAt: number
  trials: TrialResponse[]
}

export function shuffleDirections(input: readonly Direction[], random: () => number = Math.random): Direction[] {
  const order = [...input]
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const previous = order[i]
    order[i] = order[j]
    order[j] = previous
  }
  return order
}

export function directionTrials(random: () => number = Math.random): Direction[] {
  return shuffleDirections([...DIRECTIONS, ...DIRECTIONS], random)
}

export function trialResponse(target: Direction, response: Direction, startMs: number, endMs: number): TrialResponse | null {
  const elapsedMs = endMs - startMs
  if (!Number.isFinite(startMs) || !Number.isFinite(elapsedMs) || elapsedMs < 0) return null
  return { target, response, elapsedMs }
}

export function summarizeTrials(trials: readonly TrialResponse[]) {
  const correct = trials.filter(trial => trial.target === trial.response)
  const delays = correct.map(trial => trial.elapsedMs).sort((a, b) => a - b)
  const middle = Math.floor(delays.length / 2)
  const medianCorrectMs = !delays.length ? null
    : delays.length % 2 ? delays[middle] : (delays[middle - 1] + delays[middle]) / 2
  return { correct: correct.length, total: trials.length, medianCorrectMs }
}

function validTrial(value: unknown): value is TrialResponse {
  if (!value || typeof value !== 'object') return false
  const t = value as Partial<TrialResponse>
  return DIRECTIONS.some(d => d === t.target) && DIRECTIONS.some(d => d === t.response)
    && typeof t.elapsedMs === 'number' && Number.isFinite(t.elapsedMs) && t.elapsedMs >= 0
}

function validSession(value: unknown): value is DirectionSession {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<DirectionSession>
  return typeof s.id === 'string' && s.id.length > 0 && s.id.length <= 80 && s.protocol === PROTOCOL
    && (s.mode === 'audio' || s.mode === 'visual')
    && typeof s.completedAt === 'number' && Number.isFinite(s.completedAt) && s.completedAt > 0
    && Array.isArray(s.trials) && s.trials.length === TRIALS && s.trials.every(validTrial)
    && DIRECTIONS.every(d => s.trials?.filter(t => t.target === d).length === 2)
}

export function decodeSessions(raw: string | null): DirectionSession[] {
  if (!raw || raw.length > 120_000) return []
  try {
    const data: unknown = JSON.parse(raw)
    return Array.isArray(data) ? data.slice(0, HISTORY_LIMIT).filter(validSession) : []
  } catch {
    return []
  }
}
