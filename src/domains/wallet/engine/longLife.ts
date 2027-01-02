/**
 * Will the money last as long as the person does? (LW-301, LW-304, LW-305, LW-311)
 *
 * Yearly arithmetic in today's money, so general inflation is already taken out.
 * Rough and good years come from a fixed-seed simulation: the same answers always
 * give the same result. Nothing here names a product or says what to buy; growth,
 * swings and medical cost growth are assumptions the person can change.
 */
export const LAST_AGE = 110
const RUNS = 1000
const SEED = 20270102

export type LongLifePlan = Readonly<{
  age: number
  stopAge: number
  savings: number
  savingPerMonth: number
  /** Living costs after work stops, without medical costs. */
  spendPerMonth: number
  medicalPerMonth: number
  /** Pension or other income after work stops. */
  incomePerMonth: number
  /** Growth above inflation, percent a year. */
  growthPct: number
  swingPct: number
  /** How much faster medical costs rise than other prices, percent a year. */
  medicalExtraPct: number
  /** Years without saving while caring for someone. */
  careBreak?: Readonly<{ fromAge: number; years: number }>
  /** A market fall and a large bill in the same year. */
  shock?: Readonly<{ atAge: number; fallPct: number; bill: number }>
}>

type NumberField = Exclude<keyof LongLifePlan, 'careBreak' | 'shock'>
const MONEY_MAX = 1e13
const RANGES: Readonly<Record<NumberField, readonly [min: number, max: number, name: string]>> = {
  age: [18, 100, 'Your age'],
  stopAge: [18, LAST_AGE, 'The age you stop working'],
  savings: [0, MONEY_MAX, 'Savings now'],
  savingPerMonth: [0, MONEY_MAX, 'Saving per month'],
  spendPerMonth: [0, MONEY_MAX, 'Living costs'],
  medicalPerMonth: [0, MONEY_MAX, 'Medical costs'],
  incomePerMonth: [0, MONEY_MAX, 'Income after work'],
  growthPct: [-5, 15, 'Growth'],
  swingPct: [0, 40, 'Yearly swings'],
  medicalExtraPct: [0, 15, 'Extra medical cost growth'],
}

/** What is wrong with the plan, in words; empty when it can be calculated. */
export function planProblems(plan: LongLifePlan): string[] {
  const problems: string[] = []
  for (const [field, [min, max, name]] of Object.entries(RANGES) as [NumberField, readonly [number, number, string]][]) {
    const value = plan[field]
    if (!Number.isFinite(value) || value < min || value > max) problems.push(`${name} must be between ${min} and ${max}`)
  }
  if (problems.length) return problems
  if (plan.stopAge < plan.age) problems.push('The age you stop working cannot be before your age now')
  if (plan.spendPerMonth + plan.medicalPerMonth === 0) problems.push('Enter what you expect to spend each month')
  const { careBreak, shock } = plan
  if (careBreak && !(careBreak.fromAge >= plan.age && careBreak.years >= 0 && careBreak.years <= 40)) problems.push('The care break must start from now on and last up to 40 years')
  if (shock && !(shock.atAge >= plan.age && shock.atAge <= LAST_AGE && shock.fallPct >= 0 && shock.fallPct <= 100 && shock.bill >= 0)) problems.push('The bad year must be from now on, with a fall of 0 to 100%')
  return problems
}

export type MoneyPath = Readonly<{
  /** Money at the start of each year of age, from now to LAST_AGE. */
  money: readonly number[]
  /** First age whose costs cannot be paid in full; null when it lasts to LAST_AGE. */
  runsOutAt: number | null
}>

function walk(plan: LongLifePlan, growth: (year: number) => number): MoneyPath {
  const money: number[] = []
  let held = plan.savings
  let runsOutAt: number | null = null
  for (let age = plan.age; age <= LAST_AGE; age++) {
    const year = age - plan.age
    if (plan.shock?.atAge === age) held = held * (1 - plan.shock.fallPct / 100) - plan.shock.bill
    if (held < 0) { runsOutAt ??= age; held = 0 }
    money.push(held)
    if (age < plan.stopAge) {
      const { careBreak } = plan
      const caring = careBreak !== undefined && age >= careBreak.fromAge && age < careBreak.fromAge + careBreak.years
      held = held * growth(year) + (caring ? 0 : plan.savingPerMonth * 12)
      continue
    }
    const medical = plan.medicalPerMonth * (1 + plan.medicalExtraPct / 100) ** year
    const need = Math.max(0, plan.spendPerMonth + medical - plan.incomePerMonth) * 12
    if (held < need) { runsOutAt ??= age; held = 0 } else held = (held - need) * growth(year)
  }
  return { money, runsOutAt }
}

/** The same growth every year. */
export const steadyPath = (plan: LongLifePlan): MoneyPath => walk(plan, () => 1 + plan.growthPct / 100)

function randomSource(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type LongLifeResult = Readonly<{
  steady: MoneyPath
  /** Money at each age: 1 in 10 runs is below `low`, half below `middle`, 9 in 10 below `high`. */
  band: readonly Readonly<{ age: number; low: number; middle: number; high: number }>[]
  /** Half of the runs have run out by this age; null when fewer do. */
  typicalRunsOutAt: number | null
  /** 1 in 10 runs has run out by this age; null when fewer do. */
  roughRunsOutAt: number | null
  /** Runs out of 100 in which every cost up to and including this age is paid. */
  lastsPast: (age: number) => number
}>

export function longLife(plan: LongLifePlan): LongLifeResult | null {
  if (planProblems(plan).length) return null
  const random = randomSource(SEED)
  const swing = plan.swingPct / 100
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
  const runs = Array.from({ length: RUNS }, () => walk(plan, () => (1 + plan.growthPct / 100) * Math.exp(swing * normal())))
  const ends = runs.map((run) => run.runsOutAt ?? Infinity).sort((a, b) => a - b)
  const at = (sorted: readonly number[], share: number) => sorted[Math.floor(share * (RUNS - 1))]
  const ranOut = (share: number) => (Number.isFinite(at(ends, share)) ? at(ends, share) : null)
  return {
    steady: steadyPath(plan),
    band: runs[0].money.map((_, year) => {
      const sorted = runs.map((run) => run.money[year]).sort((a, b) => a - b)
      return { age: plan.age + year, low: at(sorted, 0.1), middle: at(sorted, 0.5), high: at(sorted, 0.9) }
    }),
    typicalRunsOutAt: ranOut(0.5),
    roughRunsOutAt: ranOut(0.1),
    lastsPast: (age) => Math.round((ends.filter((end) => end > age).length / RUNS) * 100),
  }
}

/** Money missing on the day work stops because saving paused for care. */
export function careBreakCost(plan: LongLifePlan): { amount: number; sharePct: number } | null {
  if (!plan.careBreak || planProblems(plan).length) return null
  const atStop = (p: LongLifePlan) => steadyPath(p).money[plan.stopAge - plan.age]
  const without = atStop({ ...plan, careBreak: undefined })
  const amount = without - atStop(plan)
  return { amount, sharePct: without > 0 ? (amount / without) * 100 : 0 }
}
