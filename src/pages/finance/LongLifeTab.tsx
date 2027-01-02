import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { Prosa } from '../../components/Prosa'
import { Card, Field, SectionTitle, inputClass } from '../../components/ui'
import { IconToken } from '../../components/icons'
import { formatIdr, parseMoney, parseRatePct } from '../../lib/finance'
import { LAST_AGE, careBreakCost, longLife, planProblems, type LongLifePlan, type LongLifeResult } from '../../domains/wallet/engine/longLife'

const KEY = 'pmd_finance_longlife_v1'

const EMPTY = {
  age: '', stopAge: '', savings: '', saving: '', spend: '', medical: '', income: '',
  growth: '2', swing: '10', medicalExtra: '3', bill: '', care: false, shock: false,
}
type Answers = typeof EMPTY
type TextAnswer = Exclude<keyof Answers, 'care' | 'shock'>

const CARE_YEARS = 5
const FALL_PCT = 30

function load(): Answers {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return EMPTY }
}

/** The plan as typed, or null while something the answer depends on is still empty. */
function readPlan(a: Answers): LongLifePlan | null {
  const age = parseMoney(a.age), stopAge = parseMoney(a.stopAge), savings = parseMoney(a.savings), spendPerMonth = parseMoney(a.spend)
  const growthPct = parseRatePct(a.growth), swingPct = parseRatePct(a.swing), medicalExtraPct = parseRatePct(a.medicalExtra)
  if (age === null || stopAge === null || savings === null || spendPerMonth === null || growthPct === null || swingPct === null || medicalExtraPct === null) return null
  return {
    age, stopAge, savings, spendPerMonth, growthPct, swingPct, medicalExtraPct,
    savingPerMonth: parseMoney(a.saving) ?? 0, medicalPerMonth: parseMoney(a.medical) ?? 0, incomePerMonth: parseMoney(a.income) ?? 0,
  }
}

const lastsTo = (runsOutAt: number | null) => (runsOutAt === null ? `past ${LAST_AGE}` : `to age ${runsOutAt - 1}`)
const short = (n: number) => `Rp ${new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`

export function LongLifeTab() {
  const [a, setA] = useState(load)
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(a)) } catch { /* storage full or blocked: the answer still shows */ } }, [a])

  const base = useMemo(() => readPlan(a), [a])
  const plan = useMemo<LongLifePlan | null>(() => base && {
    ...base,
    careBreak: a.care ? { fromAge: base.age, years: CARE_YEARS } : undefined,
    shock: a.shock ? { atAge: base.stopAge, fallPct: FALL_PCT, bill: parseMoney(a.bill) ?? 0 } : undefined,
  }, [base, a.care, a.shock, a.bill])
  const problems = plan ? planProblems(plan) : []
  const result = useMemo(() => plan && longLife(plan), [plan])
  const before = useMemo(() => (base && (a.care || a.shock) ? longLife(base) : null), [base, a.care, a.shock])
  const care = plan && careBreakCost(plan)

  const text = (key: TextAnswer, label: string, placeholder = '') => (
    <Field label={label}>
      <input className={inputClass} inputMode="decimal" placeholder={placeholder} value={a[key]} onChange={(e) => setA({ ...a, [key]: e.target.value })} />
    </Field>
  )
  const whatIf = (key: 'care' | 'shock', label: string) => (
    <label className="flex items-center gap-2 rounded-xl bg-neutral-50 px-3 py-2.5 dark:bg-white/5">
      <input type="checkbox" checked={a[key]} onChange={(e) => setA({ ...a, [key]: e.target.checked })} />
      <span className="text-[12px] font-semibold text-neutral-700 dark:text-neutral-200">{label}</span>
    </label>
  )

  return (
    <>
      <Card className="!p-4">
        <SectionTitle icon={<IconToken size={18} />} title="Will my money last?" subtitle="In today's prices, up to age 110" />
        {result && plan ? <Answer result={result} before={before} stopAge={plan.stopAge} />
          : <p className="mt-3 text-[12px] leading-relaxed text-neutral-500">{problems.length ? problems.join('. ') : 'Fill in your age, when you stop working, your savings and your living costs.'}</p>}
      </Card>

      <Card className="!p-4">
        <div className="grid grid-cols-2 gap-3" style={{ alignItems: 'end' }}>
          {text('age', 'Age now', '35')}
          {text('stopAge', 'Stop working at', '60')}
          {text('savings', 'Savings now (Rp)', '100000000')}
          {text('saving', 'Saving per month (Rp)', '2000000')}
          {text('spend', 'Living costs later, per month (Rp)', '5000000')}
          {text('medical', 'Medical costs now, per month (Rp)', '500000')}
          {text('income', 'Pension per month (Rp)', '0')}
        </div>
        <div className="mt-3 text-[12px] font-bold text-ink dark:text-ink">What if</div>
        <div className="mt-2 grid gap-2">
          {whatIf('care', `I stop saving for ${CARE_YEARS} years to care for someone`)}
          {a.care && care && care.amount > 0 && <p className="px-3 text-[12px] text-neutral-500">{formatIdr(care.amount)} less on the day you stop working ({Math.round(care.sharePct)}%).</p>}
          {whatIf('shock', `Investments fall ${FALL_PCT}% and a hospital bill arrives the year I stop working`)}
          {a.shock && text('bill', 'Hospital bill (Rp)', '150000000')}
        </div>
      </Card>

      <Card className="!p-4">
        <details>
          <summary className="cursor-pointer text-[12px] font-bold text-ink dark:text-ink">Assumptions you can change</summary>
          <div className="mt-3 grid gap-3">
            {text('growth', 'Growth above inflation (% a year)')}
            {text('swing', 'How much growth swings (% a year)')}
            {text('medicalExtra', 'Medical costs rise faster than other prices by (% a year)')}
          </div>
          <Prosa kelas="mt-3 text-[11px] leading-relaxed text-neutral-500">The starting values are examples, not forecasts. Taxes, fees and insurance are not included. This is arithmetic on your own numbers, not financial advice.</Prosa>
        </details>
      </Card>
    </>
  )
}

function Answer({ result, before, stopAge }: { result: LongLifeResult; before: LongLifeResult | null; stopAge: number }) {
  return (
    <div className="mt-3" data-long-life>
      <div className="text-2xl font-black text-ink dark:text-ink" aria-live="polite">It typically lasts {lastsTo(result.typicalRunsOutAt)}</div>
      <p className="mt-1 text-[12px] leading-relaxed text-neutral-600 dark:text-neutral-300">
        In a rough 1 in 10 case, {lastsTo(result.roughRunsOutAt)}.
        {before && ` Without your what-ifs: typically ${lastsTo(before.typicalRunsOutAt)}.`}
      </p>
      <MoneyChart band={result.band} stopAge={stopAge} />
      <details className="mt-3">
        <summary className="cursor-pointer text-[12px] font-bold text-neutral-500">Chance of lasting, by age</summary>
        <table className="mt-2 w-full text-[12px] text-ink dark:text-ink">
          <thead><tr className="text-left text-neutral-500"><th>Through age</th><th>Lasts, in 100 tries</th><th>Typical money then</th></tr></thead>
          <tbody>
            {[75, 85, 95, 105, LAST_AGE].map((age) => {
              const row = result.band.find((point) => point.age === age)
              return row && <tr key={age}><td>{age}</td><td>{result.lastsPast(age)}</td><td>{short(row.middle)}</td></tr>
            })}
          </tbody>
        </table>
      </details>
    </div>
  )
}

const W = 340, H = 170, LEFT = 4, RIGHT = 4, TOP = 18, BOTTOM = 20

function MoneyChart({ band, stopAge }: { band: LongLifeResult['band']; stopAge: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const first = band[0].age
  const top = Math.max(1, ...band.map((point) => point.middle))
  const x = (age: number) => LEFT + ((age - first) / (LAST_AGE - first)) * (W - LEFT - RIGHT)
  const y = (money: number) => H - BOTTOM - (money / top) * (H - TOP - BOTTOM)
  const line = (key: 'low' | 'middle') => band.map((point) => `${x(point.age).toFixed(1)},${y(point[key]).toFixed(1)}`)
  const ticks = [first, 60, 80, 100].filter((age, i) => i === 0 || age - first > 8)
  const point = hover === null ? null : band[hover]

  function track(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const age = first + (((event.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT) * (LAST_AGE - first)
    setHover(Math.min(band.length - 1, Math.max(0, Math.round(age - first))))
  }

  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full text-brand-dark" role="img" aria-label="Money left at each age, typical and rough case. The table below has the numbers." onPointerMove={track} onPointerDown={track} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
        <g className="text-ink dark:text-ink" fill="currentColor" stroke="none" fontSize="10">
          <rect x={LEFT} y={H - BOTTOM} width={W - LEFT - RIGHT} height="1" opacity="0.2" />
          {ticks.map((age) => <text key={age} x={x(age)} y={H - 6} textAnchor={age === first ? 'start' : 'middle'} opacity="0.7">{age}</text>)}
          <rect x={x(stopAge)} y={TOP} width="1" height={H - TOP - BOTTOM} opacity="0.2" />
          <text x={Math.min(x(stopAge), W - 70)} y="11" textAnchor={x(stopAge) < 50 ? 'start' : 'middle'} opacity="0.7">stop working</text>
        </g>
        <polygon points={[...line('middle'), ...line('low').reverse()].join(' ')} fill="currentColor" opacity="0.14" />
        <polyline points={line('low').join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" opacity="0.45" />
        <polyline points={line('middle').join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {point && <g fill="currentColor"><rect x={x(point.age) - 0.5} y={TOP} width="1" height={H - TOP - BOTTOM} opacity="0.5" /><circle cx={x(point.age)} cy={y(point.middle)} r="4" /><circle cx={x(point.age)} cy={y(point.low)} r="4" opacity="0.6" /></g>}
      </svg>
      <figcaption className="text-[11px] text-neutral-500">
        {point ? `Age ${point.age}: typical ${short(point.middle)}, rough ${short(point.low)}` : `Top line: typical. Lower line: rough 1 in 10. Highest point ${short(top)}.`}
      </figcaption>
    </figure>
  )
}
