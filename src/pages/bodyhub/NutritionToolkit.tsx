import { useEffect, useMemo, useState, type SetStateAction } from 'react'
import { useStore } from '../../lib/store'
import {
  readPersonalHealthStorageScope,
  readToolkitStorage,
  writeToolkitStorage,
  sanitizeDailyChecklist,
  sanitizeSugarStreakStart,
  sanitizeWeeklyPlants,
  coffeeFluidMl,
  fastingElectrolytes,
} from '../../domains/personal-health'
import { matchesPersonalHealthAccount, type PersonalHealthStorageScope } from '../../shared/kernel/personalHealthStorageScope'
import { Prosa } from '../../components/Prosa'
import { kunciHari, hariIni } from '../../lib/tanggal'
import { Card, SectionTitle, Field, inputClass, Badge } from '../../components/ui'
import { IconFood } from '../../components/icons'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import { parseNumberField } from '../../domains/clinical-calculators'

// ─────────────────────────────────────────────────────────────────────────────
// Nutrition Longevity Toolkit — six small real nutrition habit-trackers in
// one page: a Mediterranean-diet daily checklist, a sugar-free streak
// counter, an antioxidant color tracker, a weekly plant-diversity counter,
// a coffee-hydration adjuster, and an electrolyte estimate for longer fasts.
// Account-scoped via personal-health toolkitStorage adapter; guests keep
// changes in memory only.
// ─────────────────────────────────────────────────────────────────────────────

type Tab = 'mediterranean' | 'sugar' | 'antioxidant' | 'plants' | 'coffee' | 'electrolyte'
type ToolkitScope = Extract<PersonalHealthStorageScope, { kind: 'account' }> | null

function useScopedValue<T>(
  key: string,
  scope: ToolkitScope,
  sanitize: (value: unknown) => T,
  serialize: (value: T) => unknown = (v) => v
) {
  const [value, setValue] = useState<T>(() => readToolkitStorage(key, scope, sanitize))
  const [storageProblem, setStorageProblem] = useState<string | null>(null)
  const update = (action: SetStateAction<T>) => {
    const next = sanitize(serialize(typeof action === 'function' ? (action as (prev: T) => T)(value) : action))
    if (scope && !writeToolkitStorage(key, scope, serialize(next))) {
      setStorageProblem('Unable to save. Check your session and browser storage, then retry.')
      return
    }
    setStorageProblem(null)
    setValue(next)
  }
  return [value, update, storageProblem] as const
}

const MED_FOODS = ['Olive oil', 'Leafy greens', 'Whole grains', 'Legumes/beans', 'Nuts & seeds', 'Fatty fish', 'Fresh fruit', 'Tomatoes/vegetables', 'Herbs & garlic', 'Fermented dairy (yogurt/kefir)']
const MED_KEY = 'pmd_med_checklist_v1'
function MediterraneanChecklist({ scope }: { scope: ToolkitScope }) {
  const today = hariIni()
  const [done, setDone, storageProblem] = useScopedValue<Record<string, boolean>>(
    MED_KEY,
    scope,
    (raw) => sanitizeDailyChecklist(raw, today, MED_FOODS),
    (items) => ({ day: today, items })
  )
  const count = Object.values(done).filter(Boolean).length
  return (
    <Card className="!p-5">
      {storageProblem && <p role="alert" className="mb-2 text-xs text-red-600">{storageProblem}</p>}
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-neutral-500">Check off what you ate today.</p>
        <Badge tone={count >= 6 ? 'brand' : 'low'}>{count}/{MED_FOODS.length}</Badge>
      </div>
      <div className="mt-3 space-y-1.5">
        {MED_FOODS.map((f) => (
          <label key={f} className="flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-2 dark:bg-white/5">
            <input type="checkbox" checked={!!done[f]} onChange={(e) => setDone((d) => ({ ...d, [f]: e.target.checked }))} className="h-4 w-4 accent-brand" />
            <span className={`text-[13px] font-semibold ${done[f] ? 'text-neutral-500 line-through' : 'text-ink dark:text-ink'}`}>{f}</span>
          </label>
        ))}
      </div>
    </Card>
  )
}

const SUGAR_KEY = 'pmd_sugar_streak_v1'
function SugarStreak({ scope }: { scope: ToolkitScope }) {
  const [start, setStart, storageProblem] = useScopedValue<number | null>(
    SUGAR_KEY,
    scope,
    (raw) => sanitizeSugarStreakStart(raw, Date.now())
  )
  const days = start ? Math.max(0, Math.floor((Date.now() - start) / 86400000)) : 0
  return (
    <Card className="!p-6 text-center">
      {storageProblem && <p role="alert" className="mb-2 text-xs text-red-600">{storageProblem}</p>}
      <p className="text-[13px] text-neutral-500">Days without refined/added sugar.</p>
      <div className="mt-3 text-5xl font-black text-brand-dark">{days}</div>
      <div className="text-[12px] text-neutral-500">day streak</div>
      <div className="mt-4 flex gap-2">
        {!start
          ? <button onClick={() => setStart(Date.now())} className="flex-1 rounded-xl bg-brand py-2.5 text-sm font-bold text-white">Start streak</button>
          : <button onClick={() => setStart(null)} className="flex-1 rounded-xl bg-red-50 py-2.5 text-sm font-bold text-red-600 dark:bg-red-500/10 dark:text-red-300">Had sugar — reset</button>}
      </div>
    </Card>
  )
}

const COLORS = [
  { name: 'Red', emoji: '🔴', ex: 'tomato, strawberry, red pepper' },
  { name: 'Green', emoji: '🟢', ex: 'spinach, broccoli, kiwi' },
  { name: 'Purple/Blue', emoji: '🟣', ex: 'blueberry, eggplant, purple cabbage' },
  { name: 'Orange/Yellow', emoji: '🟠', ex: 'carrot, mango, sweet potato' },
]
const COLOR_NAMES = COLORS.map((c) => c.name)
const ANTIOX_KEY = 'pmd_antioxidant_v1'
function AntioxidantTracker({ scope }: { scope: ToolkitScope }) {
  const today = hariIni()
  const [done, setDone, storageProblem] = useScopedValue<Record<string, boolean>>(
    ANTIOX_KEY,
    scope,
    (raw) => sanitizeDailyChecklist(raw, today, COLOR_NAMES),
    (items) => ({ day: today, items })
  )
  return (
    <Card className="!p-5">
      {storageProblem && <p role="alert" className="mb-2 text-xs text-red-600">{storageProblem}</p>}
      <p className="text-[13px] text-neutral-500">Different pigment colors mean different antioxidant compounds — aim for all four today.</p>
      <div className="mt-3 space-y-1.5">
        {COLORS.map((c) => (
          <label key={c.name} className="flex items-center gap-3 rounded-xl bg-neutral-50 px-3 py-2 dark:bg-white/5">
            <input type="checkbox" checked={!!done[c.name]} onChange={(e) => setDone((d) => ({ ...d, [c.name]: e.target.checked }))} className="h-4 w-4 accent-brand" />
            <span className="text-lg">{c.emoji}</span>
            <div>
              <div className={`text-[13px] font-bold ${done[c.name] ? 'text-neutral-500 line-through' : 'text-ink dark:text-ink'}`}>{c.name}</div>
              <div className="text-[11px] text-neutral-500">{c.ex}</div>
            </div>
          </label>
        ))}
      </div>
    </Card>
  )
}

const PLANTS_KEY = 'pmd_plant_diversity_v1'
function PlantDiversity({ scope }: { scope: ToolkitScope }) {
  const weekKey = useMemo(() => { const d = new Date(); const day = d.getDay(); d.setDate(d.getDate() - day); return kunciHari(d) }, [])
  const [plants, setPlants, storageProblem] = useScopedValue<string[]>(
    PLANTS_KEY,
    scope,
    (raw) => sanitizeWeeklyPlants(raw, weekKey),
    (list) => ({ week: weekKey, list })
  )
  const [text, setText] = useState('')
  const add = () => {
    const clean = text.trim().toLowerCase()
    if (!clean || plants.includes(clean)) { setText(''); return }
    setPlants((p) => [...p, clean])
    setText('')
  }
  return (
    <Card className="!p-5">
      {storageProblem && <p role="alert" className="mb-2 text-xs text-red-600">{storageProblem}</p>}
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-neutral-500">"Eat 30 different plants a week" — vegetables, fruit, whole grains, legumes, nuts, seeds, herbs and spices all count.</p>
        <Badge tone={plants.length >= 30 ? 'brand' : 'low'}>{plants.length}/30</Badge>
      </div>
      <div className="mt-3 flex gap-2">
        <input className="flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand dark:border-white/10 dark:bg-white/5 dark:text-white" placeholder="e.g. lentils" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button onClick={add} className="rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white">Add</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {plants.map((p) => <Badge key={p} tone="neutral">{p}</Badge>)}
        {plants.length === 0 && <p className="text-[12px] text-neutral-500">Nothing logged this week yet.</p>}
      </div>
    </Card>
  )
}

function CoffeeHydration() {
  const [cups, setCups] = useState('')
  // Angka "tambah air 1,5x volume kopi" dihapus: tidak ada terbitan yang
  // mendukungnya. Killer, Blannin & Jeukendrup (2014), PLoS ONE 9(1):e84154 —
  // pada peminum kopi biasa, 4 cangkir/hari TIDAK menyebabkan kekurangan
  // cairan; kopi ikut dihitung sebagai asupan cairan.
  const est = coffeeFluidMl(parseNumberField(cups))
  return (
    <Card className="!p-5">
      <Field label="Cups of coffee today">
        <input className={inputClass} type="number" min={0} max={15} value={cups} onChange={(e) => setCups(e.target.value)} placeholder="e.g. 2" />
      </Field>
      <div className="mt-3 rounded-xl bg-brand/10 p-4 text-center">
        {est.ok ? (
          <>
            <div className="text-2xl font-black text-brand-dark">{est.value.ml} mL</div>
            <div className="text-[11px] text-neutral-500">counts toward fluid intake, not against it</div>
          </>
        ) : (
          <>
            <div className="text-lg font-black text-neutral-500">No estimate yet</div>
            <div role="alert" className="text-[11px] text-neutral-500">{cups.trim() === '' ? 'Enter the number of cups to see the estimate.' : est.problem}</div>
          </>
        )}
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-neutral-500">
        For regular coffee drinkers, up to 4 cups a day does not dehydrate the body — coffee counts toward
        daily fluid intake. <span className="opacity-75">Killer, Blannin &amp; Jeukendrup (2014), PLoS ONE 9(1):e84154.</span>
      </p>
    </Card>
  )
}

function ElectrolyteCalc() {
  const [hours, setHours] = useState('')
  const est = fastingElectrolytes(parseNumberField(hours))
  return (
    <Card className="!p-5">
      <Field label="How many hours have you been fasting">
        <input className={inputClass} type="number" min={0} max={72} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="e.g. 16" />
      </Field>
      {est.ok ? (
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-brand/10 p-2"><div className="text-lg font-black text-brand-dark">{est.value.sodiumMg}mg</div><div className="text-[10px] text-neutral-500">Sodium</div></div>
          <div className="rounded-xl bg-brand/10 p-2"><div className="text-lg font-black text-brand-dark">{est.value.potassiumMg}mg</div><div className="text-[10px] text-neutral-500">Potassium</div></div>
          <div className="rounded-xl bg-brand/10 p-2"><div className="text-lg font-black text-brand-dark">{est.value.magnesiumMg}mg</div><div className="text-[10px] text-neutral-500">Magnesium</div></div>
        </div>
      ) : (
        <div className="mt-3 rounded-xl bg-brand/10 p-4 text-center">
          <div className="text-lg font-black text-neutral-500">No estimate yet</div>
          <div role="alert" className="text-[11px] text-neutral-500">{hours.trim() === '' ? 'Enter your fasting hours to see rough targets.' : est.problem}</div>
        </div>
      )}
      <Prosa kelas="mt-3 text-[12px] leading-relaxed text-neutral-500">Illustrative values from the existing formula, not intake targets or supplement doses. The coefficients and input range have not been clinically reviewed. These numbers do not establish your electrolyte losses or requirements. Ask a qualified clinician before fasting or supplementing, especially with kidney, heart, or blood pressure conditions.</Prosa>
    </Card>
  )
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'mediterranean', label: 'Mediterranean' },
  { id: 'sugar', label: 'Sugar Streak' },
  { id: 'antioxidant', label: 'Antioxidant Colors' },
  { id: 'plants', label: 'Plant Diversity' },
  { id: 'coffee', label: 'Coffee Hydration' },
  { id: 'electrolyte', label: 'Electrolytes' },
]

export function NutritionToolkit() {
  const { account } = useStore()
  const [, refresh] = useState(0)
  useEffect(() => {
    const changed = () => refresh((v) => v + 1)
    window.addEventListener('storage', changed)
    window.addEventListener('focus', changed)
    const timer = window.setInterval(changed, 1000)
    return () => { window.removeEventListener('storage', changed); window.removeEventListener('focus', changed); window.clearInterval(timer) }
  }, [])
  const remembered = readPersonalHealthStorageScope()
  const scope = remembered.kind === 'account' && matchesPersonalHealthAccount(remembered, account) ? remembered : null
  const blocked = remembered.kind === 'invalid' || (account !== null && !scope) || (account === null && remembered.kind === 'account')
  const identityKey = scope?.token || 'anonymous'
  const [tab, setTab] = useState<Tab>('mediterranean')
  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-24">
      <Card className="!p-5">
        <SectionTitle icon={<IconFood size={20} />} title="Nutrition Longevity Toolkit" subtitle="Six small daily nutrition habit-trackers in one place" />
        <BatasKlaimKesehatan permukaan="longevity.nutrition-toolkit" />
        <div className="mt-3 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1.5 text-[12px] font-bold transition ${tab === t.id ? 'bg-brand text-white' : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300'}`}>{t.label}</button>
          ))}
        </div>
      </Card>

      {blocked ? (
        <Card><p role="alert">Session changed. Reopen this page after signing in.</p></Card>
      ) : (
        <div key={identityKey}>
          {!scope && <p className="mb-3 text-xs text-neutral-500">Sign in to save your logs. Guest changes remain only on this page.</p>}
          {tab === 'mediterranean' && <MediterraneanChecklist scope={scope} />}
          {tab === 'sugar' && <SugarStreak scope={scope} />}
          {tab === 'antioxidant' && <AntioxidantTracker scope={scope} />}
          {tab === 'plants' && <PlantDiversity scope={scope} />}
          {tab === 'coffee' && <CoffeeHydration />}
          {tab === 'electrolyte' && <ElectrolyteCalc />}
        </div>
      )}

      <div className="rounded-2xl border border-neutral-100 bg-white p-4 text-center text-[11px] leading-relaxed text-neutral-500 dark:border-white/10 dark:bg-white/5">
        Habit-tracking based on general nutrition-science patterns (Mediterranean diet, dietary
        diversity, polyphenol variety) — not personalized medical or dietetic advice.
      </div>
    </div>
  )
}

export default NutritionToolkit
