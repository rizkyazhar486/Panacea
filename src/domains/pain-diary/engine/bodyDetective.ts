// Looks for a pattern in one person's own days: what was different on, or one or two days before, the days that hurt.
// It compares the real order of days with the same pain series slid along the calendar, so slow ups and downs that
// happen anyway do not count as a finding, and testing many causes at once is paid for. It shows what came together,
// never a cause or a diagnosis.

import type { PainEntry } from './painDiary'

export const DAY_TAGS = ['short-sleep', 'long-sitting', 'heavy-lifting', 'stress', 'cold', 'oily-food'] as const
export type DayTag = (typeof DAY_TAGS)[number]

/** One calendar day. `pain` is 0 (none) to 3 (bad), null when the person noted nothing. */
export interface DetectiveDay { day: string; pain: number | null; tags: readonly DayTag[] | null }

/** Six weeks. Measured on random people, fewer days accuse the wrong thing more often than one time in twenty. */
export const MIN_DAYS = 42
const MIN_GROUP = 4
const LAGS = [0, 1, 2] as const
const MAX_CHANCE = 0.04

export interface Count { hurt: number; total: number }
export interface Pattern { tag: DayTag; lag: 0 | 1 | 2; more: boolean; withTag: Count; withoutTag: Count; chance: number; oddDay: string | null }
export type Finding = { kind: 'need-days'; have: number; need: number } | { kind: 'chance' } | ({ kind: 'pattern' } & Pattern)

interface Split { on: number[]; off: number[] }

function split(pain: readonly (number | null)[], tags: DetectiveDay['tags'][], tag: DayTag, lag: number): Split {
  const groups: Split = { on: [], off: [] }
  for (let i = lag; i < pain.length; i++) {
    const level = pain[i], before = tags[i - lag]
    if (level !== null && before) (before.includes(tag) ? groups.on : groups.off).push(level)
  }
  return groups
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const spread = (xs: readonly number[]) => { const m = mean(xs); return xs.reduce((a, x) => a + (x - m) ** 2, 0) }

/** Difference in mean pain in units of its own noise; 0 when either group is too small to say anything. */
function strength({ on, off }: Split): number {
  if (on.length < MIN_GROUP || off.length < MIN_GROUP) return 0
  const variance = (spread(on) + spread(off)) / (on.length + off.length - 2)
  // A floor keeps a perfect split finite and stops a tiny wobble from looking huge.
  return (mean(on) - mean(off)) / Math.sqrt(Math.max(variance, 0.1) * (1 / on.length + 1 / off.length))
}

const nextDay = (day: string) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

/** Every calendar day between the first and the last, so "the day before" is really the day before. */
function calendar(days: readonly DetectiveDay[]): DetectiveDay[] {
  const known = new Map(days.map((d) => [d.day, d]))
  const sorted = [...known.keys()].sort()
  const all: DetectiveDay[] = []
  for (let day = sorted[0]; day && day <= sorted[sorted.length - 1]; day = nextDay(day)) all.push(known.get(day) ?? { day, pain: null, tags: null })
  return all
}

const count = (levels: readonly number[]): Count => ({ hurt: levels.filter((x) => x >= 2).length, total: levels.length })

export function investigate(days: readonly DetectiveDay[]): Finding {
  const noted = days.filter((d) => d.pain !== null).length
  if (noted < MIN_DAYS) return { kind: 'need-days', have: noted, need: MIN_DAYS }
  const all = calendar(days)
  const pain = all.map((d) => d.pain), tags = all.map((d) => d.tags)
  const suspects = DAY_TAGS.flatMap((tag) => LAGS.map((lag) => ({ tag, lag })))

  let best = { ...suspects[0], score: 0 }
  for (const suspect of suspects) {
    const score = strength(split(pain, tags, suspect.tag, suspect.lag))
    if (Math.abs(score) > Math.abs(best.score)) best = { ...suspect, score }
  }
  if (best.score === 0) return { kind: 'chance' }

  // Slide the pain series to every other position and keep the strongest suspect each time. Slides no longer than the
  // longest delay are left out: they only show the real pattern again at a different delay.
  const nearest = Math.max(...LAGS) + 1
  let asStrong = 1, slides = 1
  for (let shift = nearest; shift <= pain.length - nearest; shift++) {
    slides++
    const slid = pain.map((_, i) => pain[(i + shift) % pain.length])
    if (suspects.some(({ tag, lag }) => Math.abs(strength(split(slid, tags, tag, lag))) >= Math.abs(best.score))) asStrong++
  }
  const chance = asStrong / slides
  if (chance > MAX_CHANCE) return { kind: 'chance' }

  const { on, off } = split(pain, tags, best.tag, best.lag)
  // The day that breaks the pattern is often the best question to ask: it hurt badly although the usual suspect was absent.
  const odd = best.score > 0 ? [...all].reverse().find((d, i, back) => { const at = back.length - 1 - i; return d.pain === 3 && at >= best.lag && tags[at - best.lag]?.includes(best.tag) === false }) : undefined
  return { kind: 'pattern', tag: best.tag, lag: best.lag, more: best.score > 0, withTag: count(on), withoutTag: count(off), chance, oddDay: odd?.day ?? null }
}

export interface Forecast { low: number; middle: number; high: number; month: number[] }

const DAYS_AHEAD = 30
const RUNS = 400

/** A small repeatable random source, so the same answers always draw the same month. */
function dice(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** How often the tag happened, in days a week. */
export function usualDaysAWeek(days: readonly DetectiveDay[], tag: DayTag): number {
  const noted = days.filter((d) => d.tags !== null)
  return noted.length ? Math.round((noted.filter((d) => d.tags!.includes(tag)).length / noted.length) * 7) : 0
}

/**
 * The next 30 days if the tag happens `perWeek` days a week, drawn only from this person's own past days with and
 * without it. True only if the tag really is a cause, which the pattern alone cannot show. Counts days of medium or bad pain.
 */
export function playAhead(days: readonly DetectiveDay[], { tag, lag }: Pick<Pattern, 'tag' | 'lag'>, perWeek: number): Forecast | null {
  const all = calendar(days)
  const { on, off } = split(all.map((d) => d.pain), all.map((d) => d.tags), tag, lag)
  if (on.length < MIN_GROUP || off.length < MIN_GROUP) return null
  const roll = dice(20270102)
  const runs = Array.from({ length: RUNS }, () => Array.from({ length: DAYS_AHEAD }, () => {
    const from = roll() < Math.min(7, Math.max(0, perWeek)) / 7 ? on : off
    return from[Math.floor(roll() * from.length)]
  })).map((month) => ({ month, hurt: count(month).hurt })).sort((a, b) => a.hurt - b.hurt)
  const at = (share: number) => runs[Math.round((RUNS - 1) * share)]
  return { low: at(0.1).hurt, middle: at(0.5).hurt, high: at(0.9).hurt, month: at(0.5).month }
}

const LEVEL: Record<PainEntry['pain'], number> = { none: 0, mild: 1, medium: 2, bad: 3 }

/** The diary and the day notes as one row per day; the worst place counts for the day. */
export function detectiveDays(diary: readonly PainEntry[], notes: Readonly<Record<string, readonly DayTag[]>>): DetectiveDay[] {
  const pain = new Map<string, number>()
  for (const e of diary) pain.set(e.day, Math.max(pain.get(e.day) ?? 0, LEVEL[e.pain]))
  return [...new Set([...pain.keys(), ...Object.keys(notes)])].sort().map((day) => ({
    day,
    pain: pain.get(day) ?? null,
    // Someone who noted the day but ticked nothing says that nothing was different.
    tags: notes[day] ?? [],
  }))
}

/** A made-up person, for showing what the detective does before there are six weeks of days. */
export function exampleDays(today: string): DetectiveDay[] {
  const roll = dice(41)
  const first = new Date(`${today}T00:00:00Z`).getTime() - 55 * 86_400_000
  const tags = Array.from({ length: 56 }, () => DAY_TAGS.filter((tag) => roll() < (tag === 'long-sitting' ? 0.55 : 0.2)))
  return tags.map((day, i) => ({
    day: new Date(first + i * 86_400_000).toISOString().slice(0, 10),
    tags: day,
    pain: i > 0 && tags[i - 1].includes('long-sitting') ? (roll() < 0.8 ? 3 : 1) : roll() < 0.85 ? 0 : 3,
  }))
}
