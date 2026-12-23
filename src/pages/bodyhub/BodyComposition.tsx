import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Fold } from '../../shared/ui/Fold'
import { Prosa } from '../../components/Prosa'
import { KolomAngka } from '../../components/KolomAngka'
import { Card, SectionTitle, Field, inputClass, Badge, Button, SearchableSelect } from '../../components/ui'
import { useVitals } from '../../lib/useVitals'
import { useOptionalStore } from '../../lib/store'
import { deretMetrik } from '../../lib/riwayatVitals'
import { IconHeart, IconActivity, IconChartUp, IconMoon } from '../../components/icons'
import { getHealthCache, pushBiometrics, mergeHealthCache, mergeDemoStored } from '../../lib/profile'
import { getVitals, mergeVitals } from '../../lib/healthVitals'
import { BatasKlaimKesehatan } from '../../components/BatasKlaimKesehatan'
import {
  DEF, PERLU_UBIN, bacaTersimpan, biometrikUntukDibagikan, kurangKomposisi, serialisasi, terapkan, yangKurang,
  type Body, type KeadaanMasukan, type KunciBody,
} from './bodyCompositionInputs'

// ─────────────────────────────────────────────────────────────────────────────
// Komposisi Tubuh — InBody-style visual page. Nilai yang diketahui perangkat
// terisi sendiri; sisanya diketik (dari timbangan pintar / cetakan InBody) lalu
// divisualkan dengan
// Under–Normal–Over bars, a 9-cell body-type grid and longevity indicators.
// Persists locally so it works offline.
// ─────────────────────────────────────────────────────────────────────────────

const AntropometriPostur3D = lazy(() => import('../../components/digital-twin/AntropometriPostur3D'))
const KEY = 'pm_bodycomp_v1'
// Keadaan awal: isian tersimpan, lalu (hanya bila belum pernah tersimpan) profil bersama. Kolom yang tidak
// diisi siapa pun tetap kosong; angka bawaan hanya menjaga rumus terdefinisi.
const load = (): KeadaanMasukan => {
  let mentah: unknown = null
  try { mentah = JSON.parse(localStorage.getItem(KEY) || 'null') } catch { /* ignore */ }
  let keadaan = bacaTersimpan(mentah)
  if (localStorage.getItem(KEY)) return keadaan
  try {
    const p = JSON.parse(localStorage.getItem('pmd_profile') || '{}')
    keadaan = terapkan(keadaan, { age: p.age, g: p.sex, w: p.weightKg, h: p.heightCm })
  } catch { /* ignore */ }
  return keadaan
}

// US Navy body-fat % (needs waist/neck/hip in cm, height in cm).
function navyBf(b: Body): number {
  const log10 = Math.log10
  // Persamaan lingkar U.S. Navy (Hodgdon & Beckett, 1984, Naval Health
  // Research Center) — sekitar +-3-4% terhadap densitometri.
  if (b.g === 'M') return 495 / (1.0324 - 0.19077 * log10(Math.max(1, b.waist - b.neck)) + 0.15456 * log10(b.h)) - 450
  return 495 / (1.29579 - 0.35004 * log10(Math.max(1, b.waist + b.hip - b.neck)) + 0.221 * log10(b.h)) - 450
}
// Mifflin-St Jeor BMR.
// Mifflin-St Jeor (1990), Am J Clin Nutr 51(2):241-7.
function bmr(b: Body) { return Math.round(10 * b.w + 6.25 * b.h - 5 * b.age + (b.g === 'M' ? 5 : -161)) }

// InBody-style horizontal bar: value plotted on an Under|Normal|Over strip.
function RangeBar({ label, value, unit, lo, hi, max, danger }: {
  label: string; value: number; unit: string; lo: number; hi: number; max: number; danger?: boolean
}) {
  const pct = Math.min(100, Math.max(2, (value / max) * 100))
  const loP = (lo / max) * 100, hiP = (hi / max) * 100
  const inRange = value >= lo && value <= hi
  return (
    <div className="rounded-xl border border-neutral-100 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-bold text-neutral-500">{label}</span>
        <span className={'text-lg font-extrabold ' + (inRange ? 'text-ink' : danger ? 'text-rose-500' : 'text-amber-600')}>
          {Number.isFinite(value) ? value.toFixed(1) : '—'}<span className="ml-0.5 text-[10px] font-medium text-neutral-500">{unit}</span>
        </span>
      </div>
      <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-neutral-100">
        <div className="absolute inset-y-0 bg-emerald-100" style={{ left: `${loP}%`, width: `${hiP - loP}%` }} />
        <div className={'absolute inset-y-0 left-0 rounded-full ' + (inRange ? 'bg-brand' : 'bg-rose-400')} style={{ width: `${pct}%` }} />
        <div className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-neutral-300" style={{ left: `${loP}%` }} />
        <div className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-neutral-300" style={{ left: `${hiP}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-500"><span>Under</span><span>Normal</span><span>Over</span></div>
    </div>
  )
}

// WHO adult BMI bands, with the lower Asia-Pacific cut-offs (WHO WPRO 2000) that the body-type grid below also uses.
function bmiKategori(bmi: number): string {
  if (bmi < 18.5) return 'Underweight (WHO)'
  if (bmi < 23) return 'Normal (WHO and Asia-Pacific)'
  if (bmi < 25) return 'Normal by WHO · overweight by Asia-Pacific cut-off'
  if (bmi < 30) return 'Overweight (WHO) · obese by Asia-Pacific cut-off'
  return 'Obese (WHO)'
}

// 9-cell body-type grid (BMI × PBF) like InBody's Comprehensive Analysis.
function BodyTypeGrid({ bmi, pbf, g }: { bmi: number; pbf: number; g: 'M' | 'F' }) {
  const pbfLo = g === 'M' ? 10 : 18, pbfHi = g === 'M' ? 20 : 28
  const col = pbf < pbfLo ? 0 : pbf <= pbfHi ? 1 : 2
  const row = bmi >= 23 ? 0 : bmi >= 18.5 ? 1 : 2
  const CELLS = [
    ['Athletic', 'Overweight', 'Obesity'],
    ['Muscular', 'Average', 'High fat, normal BMI'],
    ['Thin', 'Slightly Thin', 'Sarcopenic'],
  ]
  const label = CELLS[row][col]
  return (
    <div>
      <div className="text-xs font-bold text-neutral-500">Body Type</div>
      <div className="text-2xl font-extrabold text-ink">{label}</div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {CELLS.flatMap((r, ri) => r.map((c, ci) => {
          const active = ri === row && ci === col
          return (
            <div key={`${ri}${ci}`}
              className={'flex min-h-[40px] items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold leading-tight ' + (active ? 'bg-amber-100 text-amber-800 ring-2 ring-amber-400' : 'bg-neutral-50 text-neutral-500')}>
              <span className="min-w-0 break-words">{c}</span>
              {active && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
            </div>
          )
        }))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-neutral-500"><span>Low PBF</span><span>Normal</span><span>High</span></div>
      <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">Rows: BMI ≥ 23, 18.5–22.9, &lt; 18.5 (Asia-Pacific). Columns: body fat below, within or above {pbfLo}–{pbfHi}%. A normal BMI with high body fat is still a fat-related risk, which is why the two are read together.</p>
    </div>
  )
}

// Pull whatever the Health Profile has synced from Apple Health / WHOOP / etc.
// and map it onto this page's fields, so the two don't silently disagree.
function syncFromHealthProfile(
  cur: KeadaanMasukan,
  extra?: { readonly heightCm?: unknown; readonly weightKg?: unknown; readonly sex?: unknown; readonly dob?: string },
): { next: KeadaanMasukan; changed: string[] } {
  const hc = getHealthCache() as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined)
  const patch: Partial<Record<KunciBody, number | string>> = {}
  const changed: string[] = []
  const setIfDiff = (key: KunciBody, label: string, nextVal: number | undefined) => {
    if (nextVal == null) return
    const prevVal = Number(cur.b[key])
    if (!cur.diisi.has(key) || !Number.isFinite(prevVal) || Math.abs(prevVal - nextVal) > 1e-4) {
      patch[key] = nextVal
      changed.push(label)
    }
  }
  const wKg = num(hc.weightKg) ?? num(extra?.weightKg); setIfDiff('w', 'Weight', wKg)
  const hCm = num(hc.heightCm) ?? num(extra?.heightCm); setIfDiff('h', 'Height', hCm)
  if (!cur.diisi.has('age') && extra?.dob) {
    const dobMs = Date.parse(extra.dob)
    if (Number.isFinite(dobMs)) {
      const yrs = Math.floor((Date.now() - dobMs) / (365.2425 * 86400_000))
      if (yrs >= 5 && yrs <= 120) { patch.age = yrs; changed.push('Age') }
    }
  }
  if (!cur.diisi.has('g')) {
    const sx = hc.sex ?? extra?.sex
    if (sx === 'M' || sx === 'L') { patch.g = 'M'; changed.push('Sex') }
    else if (sx === 'F' || sx === 'P') { patch.g = 'F'; changed.push('Sex') }
  }
  const bf = num(hc.bodyFatPct)
  // Massa lemak dari persen lemak perangkat butuh berat yang nyata; tanpa berat, persen itu tidak dihitung.
  const beratNyata = wKg ?? (cur.diisi.has('w') ? cur.b.w : undefined)
  if (bf && beratNyata) setIfDiff('bfm', 'Body Fat', +((beratNyata * bf) / 100).toFixed(1))
  setIfDiff('smm', 'Muscle Mass', num(hc.muscleMassKg))
  setIfDiff('vo2', 'VO₂max', num(hc.vo2max))
  setIfDiff('rhr', 'Resting HR', num(hc.restingHr))
  setIfDiff('hrv', 'HRV', num(hc.hrvMs))
  setIfDiff('sleepH', 'Sleep', num(hc.sleepH))
  return { next: changed.length ? terapkan(cur, patch) : cur, changed }
}

export function BodyComposition() {
  const store = useOptionalStore()
  const vital = useVitals()
  const activePatient = store?.activePatient ?? null
  const [masukan, setMasukan] = useState<KeadaanMasukan>(() => {
    const initial = load()
    if (localStorage.getItem(KEY) == null) {
      const fresh = getVitals(store?.account ?? null)
      return syncFromHealthProfile(initial, {
        heightCm: fresh.heightCm ?? activePatient?.heightCm,
        weightKg: fresh.weightKg ?? activePatient?.weightKg,
        sex: activePatient?.sex,
        dob: activePatient?.dob,
      }).next
    }
    return initial
  })
  const { b, diisi } = masukan
  const lastSharedRef = useRef<string>('')
  const [syncNote, setSyncNote] = useState('')
  const [baruDisimpan, setBaruDisimpan] = useState<string | null>(null)
  const [useInBodyBfm, setUseInBodyBfm] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [studio3dOpen, setStudio3dOpen] = useState(false)
  // Hanya isian nyata yang disimpan; sebelum ada satu pun isian, tidak ada yang ditulis (halaman lain membaca kunci ini).
  useEffect(() => {
    try { if (masukan.diisi.size > 0 || localStorage.getItem(KEY) != null) localStorage.setItem(KEY, JSON.stringify(serialisasi(masukan))) } catch { /* ignore */ }
  }, [masukan])
  // Keep the shared Health Profile cache in sync with manual edits made here too,
  // so calculators elsewhere in the app don't drift from what's shown on this page.
  // Hanya yang benar-benar diisi yang dibagikan: angka bawaan tidak boleh sampai ke profil bersama.
  useEffect(() => {
    const sig = JSON.stringify(biometrikUntukDibagikan(masukan))
    if (sig === lastSharedRef.current) return
    lastSharedRef.current = sig
    pushBiometrics(biometrikUntukDibagikan(masukan))
  }, [masukan])
  const u = (p: Partial<Record<KunciBody, unknown>>) => {
    const patchVitals: Record<string, unknown> = {}
    if (typeof p.w === 'number' && Number.isFinite(p.w) && p.w > 0) patchVitals.weightKg = p.w
    if (typeof p.h === 'number' && Number.isFinite(p.h) && p.h > 0) patchVitals.heightCm = p.h
    if (typeof p.rhr === 'number' && Number.isFinite(p.rhr) && p.rhr > 0) patchVitals.restingHr = p.rhr
    if (typeof p.hrv === 'number' && Number.isFinite(p.hrv) && p.hrv > 0) patchVitals.hrvMs = p.hrv
    if (typeof p.sleepH === 'number' && Number.isFinite(p.sleepH) && p.sleepH > 0) patchVitals.sleepH = p.sleepH
    if (typeof p.smm === 'number' && Number.isFinite(p.smm) && p.smm > 0) patchVitals.skeletalMuscleKg = p.smm
    if (Object.keys(patchVitals).length) mergeVitals({ ...patchVitals, source: 'Manual', measuredAt: new Date().toISOString() })
    const demoPatch: { weightKg?: number; heightCm?: number; age?: number; sex?: 'M' | 'F' } = {}
    if (typeof p.w === 'number' && Number.isFinite(p.w) && p.w > 0) demoPatch.weightKg = p.w
    if (typeof p.h === 'number' && Number.isFinite(p.h) && p.h > 0) demoPatch.heightCm = p.h
    if (typeof p.age === 'number' && Number.isFinite(p.age) && p.age > 0) demoPatch.age = p.age
    if (p.g === 'M' || p.g === 'F') demoPatch.sex = p.g
    if (Object.keys(demoPatch).length) mergeDemoStored(demoPatch, 'body-composition')
    setMasukan((x) => terapkan(x, p))
    try { window.dispatchEvent(new Event('panacea:body-character-updated')) } catch { /* SSR/test */ }
  }

  function syncNow(silent = false) {
    const freshVital = getVitals(store?.account ?? null)
    const freshPatient = store?.activePatient ?? activePatient
    setMasukan((cur) => {
      const { next, changed } = syncFromHealthProfile(cur, {
        heightCm: freshVital.heightCm ?? freshPatient?.heightCm,
        weightKg: freshVital.weightKg ?? freshPatient?.weightKg,
        sex: freshPatient?.sex,
        dob: freshPatient?.dob,
      })
      if (!silent) setSyncNote(changed.length ? `Synced from wearable & profile: ${changed.join(', ')}.` : 'No new device or profile fields found yet.')
      return changed.length ? next : cur
    })
  }

  // Re-sync whenever the tab regains focus, mirroring the same focus-resync
  // pattern Health Profile uses for data pushed in from a phone.
  useEffect(() => {
    const onFocus = () => syncNow(true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('panacea:health-updated', onFocus)
    return () => { window.removeEventListener('focus', onFocus); window.removeEventListener('panacea:health-updated', onFocus) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Hasil hanya tampil bila semua masukannya nyata; selebihnya ditulis apa yang masih kurang, bukan angka dari bawaan.
  const kurangSkor = kurangKomposisi(masukan)
  const kurangUbin = (id: string, tambahan: string[] = []) => [...new Set([...yangKurang(diisi, PERLU_UBIN[id] ?? []), ...tambahan])]
  const d = useMemo(() => {
    const bmi = b.w / Math.pow(b.h / 100, 2)
    const pbf = b.bfm > 0 ? (b.bfm / b.w) * 100 : navyBf(b)
    const fatMass = b.bfm > 0 ? b.bfm : (pbf / 100) * b.w
    const lean = b.w - fatMass
    // Skeletal muscle and visceral fat are shown only when a scale or InBody measured them; neither is guessed.
    const smm: number | null = b.smm > 0 ? b.smm : null
    const whr = b.waist / b.hip
    const basal = bmr(b)
    const visceralRaw = vital.visceralFatLevel ?? vital.visceralFatIndex
    const visceral: number | null = typeof visceralRaw === 'number' && visceralRaw > 0 ? visceralRaw : null
    // Cardio fitness ≈ VO2max tier + life-expectancy delta heuristic (Mandsager 2018 direction).
    const vo2Tier = b.vo2 >= 52 ? 'Elite' : b.vo2 >= 45 ? 'Excellent' : b.vo2 >= 38 ? 'Fair' : 'Low'
    const lifeBase = b.g === 'M' ? 72 : 76 // Indonesia approx
    // PERINGATAN: koefisien pada lifeAdj, readiness dan aging di bawah ini
    // adalah pilihan penulis, bukan hasil penelitian. Angkanya berguna untuk
    // melihat ARAH perubahan pada diri sendiri, bukan untuk dibandingkan
    // dengan orang lain atau dibaca sebagai tahun hidup.
    const lifeAdj = (b.vo2 - 38) * 0.25 + (smm !== null && smm / b.w > 0.4 ? 2 : 0) - (whr > (b.g === 'M' ? 0.9 : 0.85) ? 2 : 0) - b.stress * 0.2 + (b.sleepH >= 7 ? 1 : -1)
    const lifeExp = Math.round(lifeBase + lifeAdj)
    // Restorative sleep = (REM + deep) / total.
    const restorative = b.sleepH > 0 ? ((b.remH + b.deepH) / b.sleepH) * 100 : 0
    // Body battery 0-100: sleep + HRV − stress − RHR penalty.
    const battery = Math.max(5, Math.min(100, Math.round(b.sleepH / 8 * 50 + (b.hrv > 0 ? Math.min(25, b.hrv / 4) : 15) + (10 - b.stress) * 2.5 - Math.max(0, b.rhr - 60) * 0.5)))
    // Readiness: battery + restorative blend.
    const readiness = Math.round(battery * 0.6 + Math.min(100, restorative * 2) * 0.4)
    // Pace of aging heuristic: 1.0 = normal.
    const aging = Math.max(0.6, Math.min(1.6, 1 + (38 - b.vo2) * 0.01 + b.stress * 0.02 - (b.sleepH - 7) * 0.05))
    return { bmi, pbf, fatMass, lean, smm, whr, basal, visceral, vo2Tier, lifeExp, restorative, battery, readiness, aging }
  }, [b, vital])

  // Kolom yang sudah diisi perangkat diberi penanda ⌚ supaya angka yang
  // terisi sendiri tidak pernah disangka ketikan sendiri, dan koreksi manual
  // punya tombol ↵ (atau Enter) yang menyiarkannya ke seluruh aplikasi.
  const KE_VITAL: Partial<Record<keyof Body, string>> = {
    w: 'weightKg', vo2: 'vo2max', rhr: 'restingHr', hrv: 'hrvMs',
    sleepH: 'sleepH', smm: 'muscleMassKg',
  }
  const num = (label: string, key: keyof Body, step = 1) => {
    const kv = KE_VITAL[key]
    const nilai = diisi.has(key) ? (b[key] as number) : undefined
    const perangkat = kv ? vital[kv] : undefined
    const dariPerangkat = typeof nilai === 'number' && typeof perangkat === 'number'
      && Math.abs(nilai - perangkat) < 0.05
    const kirim = () => {
      if (!kv || typeof nilai !== 'number' || !(nilai > 0) || dariPerangkat) return
      mergeVitals({ [kv]: nilai, source: 'Manual', measuredAt: new Date().toISOString() })
      mergeHealthCache({ [kv]: nilai })
      setBaruDisimpan(String(key))
      setTimeout(() => setBaruDisimpan(null), 1800)
    }
    const perluSimpan = !!kv && typeof nilai === 'number' && nilai > 0 && !dariPerangkat
    return (
      <Field label={
        <span className="flex items-center gap-1">
          <span>{label}</span>
          {dariPerangkat && <span className="rounded bg-brand-50 px-1 text-[10px] font-bold text-brand-dark" title="Filled automatically from your device">⌚</span>}
        </span>
      }>
        <div className="flex items-center gap-1"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); kirim() } }}>
          <KolomAngka
            nilai={nilai}
            onNilai={(n) => u({ [key]: n })}
            step={step}
            ariaLabel={label} />
          {perluSimpan && baruDisimpan !== String(key) && (
            <button type="button" onClick={kirim} aria-label={`Save ${label}`}
              title="Save this value app-wide (or press Enter)"
              className="shrink-0 rounded-lg bg-brand px-2 py-1.5 text-[12px] font-black text-ink">↵</button>
          )}
          {baruDisimpan === String(key) && <span className="shrink-0 text-[10px] font-bold text-emerald-600" role="status">✓</span>}
        </div>
      </Field>
    )
  }

  return (
    <div className="w-full space-y-4 pb-8" data-pmd-unclamped="true" data-pmd-liquid="off">
      {/* Full-width 5+7 Apple Bento: Left 5 cols (Composition Score) | Right 7 cols (Quick Baseline Setup) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {/* Nothing to score yet: crisp Apple hairline surface card */}
          <Card className="pmd-surface-card rounded-[20px] !p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Body Composition</div>
              {kurangSkor.length === 0 && (
                <button
                  type="button"
                  data-pmd-native="true"
                  onClick={() => setQuickOpen((x) => !x)}
                  className="min-h-[34px] cursor-pointer rounded-full border border-emerald-500/35 px-3 text-[11px] font-semibold text-[#065f46] dark:text-emerald-400 hover:bg-emerald-500/10"
                >
                  {quickOpen ? 'Done' : 'Quick edit'}
                </button>
              )}
            </div>
            {kurangSkor.length === 0 ? (
              <>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs text-slate-500">BMI</div>
                    <div className="text-3xl font-extrabold text-ink">{d.bmi.toFixed(1)}</div>
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{bmiKategori(d.bmi)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Body fat</div>
                    <div className="text-3xl font-extrabold text-ink">{d.pbf.toFixed(1)}%</div>
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {b.bfm > 0 ? 'From your InBody fat mass' : 'US Navy tape estimate'} · reference {b.g === 'M' ? '10–20' : '18–28'}%
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">BMR {d.basal} kcal/day (Mifflin-St Jeor). BMI alone cannot tell muscle from fat, so read it together with body fat.</p>
              </>
            ) : (
              <div className="mt-3 flex items-center gap-3">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-dashed border-slate-300 text-lg font-extrabold text-slate-400 dark:border-white/25" aria-label="No score yet">—</div>
                <p className="text-xs leading-snug text-slate-500 dark:text-slate-400" role="status">Enter your {kurangSkor.join(', ')} to see your BMI and body fat.</p>
              </div>
            )}
            <div className="mt-3">
              <BatasKlaimKesehatan permukaan="longevity.body-composition" />
            </div>
          </Card>
          {kurangSkor.length === 0 ? <Card className="pmd-surface-card rounded-[20px] !p-5"><BodyTypeGrid bmi={d.bmi} pbf={d.pbf} g={b.g} /></Card> : null}
        </div>

        {/* Quick Baseline 1-Click Setup right beside Score in 7 cols */}
        {(kurangSkor.length > 0 || quickOpen) && (
          <div className="min-w-0 lg:col-span-7">
            <Card className="pmd-surface-card rounded-[20px] !p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">Quick Baseline Setup</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Fill what you know; results update live.</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => syncNow(false)}
                    className="min-h-[40px] cursor-pointer rounded-full bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-95 active:scale-95"
                  >
                    Sync Wearable
                  </button>
                  <button
                    type="button"
                    data-pmd-native="true"
                    onClick={() => setUseInBodyBfm((v) => !v)}
                    className="min-h-[40px] cursor-pointer rounded-full border border-black/10 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/15 dark:text-slate-200"
                  >
                    {useInBodyBfm ? 'Use tape cm' : 'Have InBody Fat?'}
                  </button>
                </div>
              </div>
              {syncNote && <p className="mt-2.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">{syncNote}</p>}
              <div className="mt-3.5 flex flex-wrap items-center gap-2" role="group" aria-label="Quick sex selection">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Sex:</span>
                {(['M', 'F'] as const).map((sexVal) => {
                  const active = diisi.has('g') && b.g === sexVal
                  return (
                    <button
                      key={sexVal}
                      type="button"
                      data-pmd-native="true"
                      aria-pressed={active}
                      onClick={() => u({ g: sexVal })}
                      className={`min-h-[38px] cursor-pointer rounded-full px-4 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-700 text-white'
                          : 'border border-black/10 text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300'
                      }`}
                    >
                      {sexVal === 'M' ? 'Male' : 'Female'}
                    </button>
                  )
                })}
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {num('Weight (kg)', 'w', 0.1)}
                {num('Height (cm)', 'h')}
                {num('Age', 'age')}
                {useInBodyBfm ? (
                  <>
                    {num('Fat Mass InBody (kg)', 'bfm', 0.1)}
                    {num('SMM InBody (kg, opt.)', 'smm', 0.1)}
                  </>
                ) : (
                  <>
                    {num('Waist (cm)', 'waist')}
                    {num('Neck (cm)', 'neck')}
                    {(!diisi.has('g') || b.g === 'F') && num('Hip (cm)', 'hip')}
                  </>
                )}
              </div>
            </Card>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-500/30 bg-neutral-950 px-4 py-3 text-white">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              Visbody-Class Parametric 3D Scanner · Static Spinal Load
            </div>
            <div className="text-sm font-bold">3D Anthropometric Morph &amp; Posture Biomechanics Studio</div>
          </div>
          <button
            type="button"
            data-body-3d-anthropometry-toggle="true"
            aria-expanded={studio3dOpen}
            onClick={() => setStudio3dOpen((v) => !v)}
            className="min-h-11 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 text-xs font-extrabold text-cyan-200 hover:bg-cyan-500/25"
          >
            {studio3dOpen ? 'Hide 3D Morph Studio' : 'Open 3D Morph & Posture Lab'}
          </button>
        </div>
        {studio3dOpen && (
          <Suspense fallback={<div className="rounded-2xl border border-cyan-500/20 bg-neutral-950 p-6 text-center font-mono text-xs text-cyan-200">Loading 3D Anthropometric Morph Studio…</div>}>
            <AntropometriPostur3D
              sex={b.g}
              heightCm={b.h}
              weightKg={b.w}
              ageYears={b.age}
              waistCm={b.waist}
              hipCm={b.hip}
              neckCm={b.neck}
              bodyFatPct={b.bfm > 0 ? d.pbf : null}
              skeletalMuscleKg={d.smm}
            />
          </Suspense>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
      <Fold label="Measurements">
      {/* Inputs */}
      <Card className="!p-5">
        <SectionTitle
          icon={<IconActivity size={20} />}
          title="Body Composition & Longevity"
          subtitle="Filled in automatically from your Health Profile (Apple Health / WHOOP / etc.) — you can override any value by hand from a smart scale or an InBody printout"
          right={<Button variant="outline" onClick={() => syncNow(false)}>Sync from Health Profile</Button>}
        />
        {syncNote && <p className="mt-2 rounded-xl bg-brand-50 px-3 py-2 text-[11px] font-semibold text-brand-dark">{syncNote}</p>}
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {num('Weight (kg)', 'w', 0.1)}
          {num('Height (cm)', 'h')}
          {num('Age', 'age')}
          <Field label="Sex">
            <SearchableSelect className={inputClass} value={diisi.has('g') ? b.g : ''} onChange={(e) => u({ g: e.target.value })}>
              <option value="" disabled>Select</option>
              <option value="M">Male</option><option value="F">Female</option>
            </SearchableSelect>
          </Field>
          {num('Waist (cm)', 'waist')}
          {num('Hip (cm)', 'hip')}
          {num('Neck (cm)', 'neck')}
          {num('VO₂max', 'vo2', 0.1)}
          {num('SMM InBody (kg, opt.)', 'smm', 0.1)}
          {num('Fat Mass InBody (kg, opt.)', 'bfm', 0.1)}
          {num('Resting HR', 'rhr')}
          {num('HRV (ms)', 'hrv')}
        </div>
      </Card>

      <ScaleMeasurements />
      </Fold>

      <Fold label="Analysis">
      {/* Muscle-Fat analysis bars */}
      <Card className="!p-5">
        <SectionTitle icon={<IconChartUp size={20} />} title="Muscle-Fat Analysis" subtitle="InBody style: Under · Normal · Over" />
        {kurangSkor.length > 0 && <p className="mt-3 rounded-xl bg-neutral-50 p-3 text-[11px] text-neutral-500" role="status">Enter your {kurangSkor.join(', ')} to see this analysis.</p>}
        {kurangSkor.length === 0 && <div className="mt-3 space-y-2.5">
          <RangeBar label="Body Weight" value={b.w} unit="kg" lo={18.5 * Math.pow(b.h / 100, 2)} hi={24.9 * Math.pow(b.h / 100, 2)} max={35 * Math.pow(b.h / 100, 2)} />
          {d.smm !== null && <RangeBar label="Skeletal Muscle Mass" value={d.smm} unit="kg" lo={b.w * 0.37} hi={b.w * 0.5} max={b.w * 0.6} />}
          <RangeBar label="Body Fat Mass" value={d.fatMass} unit="kg" lo={b.w * (b.g === 'M' ? 0.08 : 0.15)} hi={b.w * (b.g === 'M' ? 0.2 : 0.28)} max={b.w * 0.45} danger />
          <RangeBar label="BMI" value={d.bmi} unit="kg/m²" lo={18.5} hi={24.9} max={40} />
          <RangeBar label="Percent Body Fat" value={d.pbf} unit="%" lo={b.g === 'M' ? 10 : 18} hi={b.g === 'M' ? 20 : 28} max={50} danger />
          <RangeBar label="Waist-Hip Ratio" value={d.whr} unit="" lo={0.7} hi={b.g === 'M' ? 0.9 : 0.85} max={1.2} danger />
          {d.visceral !== null && <RangeBar label="Visceral Fat Level" value={d.visceral} unit="Lv" lo={1} hi={9} max={20} danger />}
          <RangeBar label="Lean Body Mass" value={d.lean} unit="kg" lo={b.w * 0.7} hi={b.w * 0.92} max={b.w} />
        </div>}
        <div className="mt-3 rounded-xl bg-neutral-50 p-3 text-[11px] leading-relaxed text-neutral-500">
          {yangKurang(diisi, ['w', 'h', 'age', 'g']).length === 0
            ? <b className="text-ink">BMR: {d.basal} kcal</b>
            : <b className="text-ink">BMR: — (enter {yangKurang(diisi, ['w', 'h', 'age', 'g']).join(', ')})</b>} (Mifflin-St Jeor) — baseline requirement before activity.
          Body fat is calculated using the US Navy method from body circumference measurements when InBody data is not provided.
        </div>
        <BodyAnalysisTrendAndAction
          ready={kurangSkor.length === 0}
          bmi={d.bmi}
          visceral={d.visceral}
          smmRatio={d.smm !== null && b.w > 0 ? d.smm / b.w : null}
          whr={d.whr}
          sex={b.g}
          basal={d.basal}
        />
      </Card>
      </Fold>

      <Fold label="Screening">
      {/* Lab & Pemeriksaan Lanjutan */}
      <Card className="!p-5">
        <SectionTitle icon={<IconActivity size={20} />} title="Lab & Advanced Screening" subtitle="Bone mineral density (DEXA) — fill this in if you have a scan result" />
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {num('T-score BMD (DEXA)', 'bmd', 0.1)}
        </div>
        {b.bmd !== 0 && (
          <div className="mt-3 rounded-xl bg-neutral-50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500">WHO Classification</span>
              <Badge tone={b.bmd >= -1 ? 'brand' : b.bmd >= -2.5 ? 'low' : 'critical'}>
                {b.bmd >= -1 ? 'Normal' : b.bmd >= -2.5 ? 'Osteopenia' : 'Osteoporosis'}
              </Badge>
            </div>
            <Prosa kelas="mt-1.5 text-[11px] leading-relaxed text-neutral-500">T-score ≥ −1: normal · −1 to −2.5: osteopenia (low bone mass) · ≤ −2.5: osteoporosis (WHO criteria). Bone density declines naturally with age — resistance training plus adequate calcium, vitamin D and protein help preserve it.</Prosa>
          </div>
        )}
        {b.bmd === 0 && <p className="mt-2 text-[11px] text-neutral-500">No data yet. BMD is measured via a DEXA scan at a health facility/radiology lab.</p>}
      </Card>
      </Fold>

      <Fold label="Markers">
      {/* Longevity indicator bento */}
      <Card className="!p-5">
        <SectionTitle icon={<IconHeart size={20} />} title="Daily Markers" subtitle="The direction of change in yourself, not absolute numbers" />
        <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] leading-snug text-amber-800 dark:text-amber-300">
          Readiness, pace of aging and life expectancy below are computed with <b>weights chosen by the author</b>, not
          research findings. Read them as change over time — do not compare them with other people or read them as years of
          life. Body-fat percentage and BMR on this page use published equations (Navy tape; Mifflin-St Jeor).
        </p>
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {num('Total sleep (hrs)', 'sleepH', 0.1)}
          {num('REM (hrs)', 'remH', 0.1)}
          {num('Deep/N3 (hrs)', 'deepH', 0.1)}
          {num('Stress (0-10)', 'stress')}
          {num('Anxiety (0-10)', 'anxiety')}
          {num('Mood (0-10)', 'mood')}
          {num('Exercise METs', 'mets', 0.5)}
          {num('Noise (dB)', 'noiseDb')}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            { id: 'readiness', t: 'Training Readiness', v: `${d.readiness}`, u: '/100', tone: d.readiness >= 70 ? 'text-brand-dark' : d.readiness >= 45 ? 'text-amber-600' : 'text-rose-500', note: d.readiness >= 70 ? 'Ready for a hard session' : d.readiness >= 45 ? 'Light-moderate session' : 'Prioritize recovery' },
            { id: 'battery', t: 'Body Battery', v: `${d.battery}`, u: '/100', tone: d.battery >= 60 ? 'text-brand-dark' : 'text-amber-600', note: 'Sleep + HRV − stress' },
            { id: 'cardio', t: 'Cardio Fitness', v: b.vo2.toFixed(0), u: 'VO₂max', tone: 'text-brand-dark', note: d.vo2Tier },
            { id: 'restingHr', t: 'Resting HR', v: `${b.rhr}`, u: 'bpm', tone: b.rhr <= 60 ? 'text-brand-dark' : b.rhr <= 72 ? 'text-amber-600' : 'text-rose-500', note: b.rhr <= 60 ? 'Healthy' : 'Can be lowered with Zone 2' },
            { id: 'restorative', t: 'Restorative Sleep', v: d.restorative.toFixed(0), u: '%', tone: d.restorative >= 35 ? 'text-brand-dark' : 'text-amber-600', note: 'REM + Deep out of total' },
            { id: 'aging', t: 'Pace of Aging', v: d.aging.toFixed(2), u: '×', tone: d.aging <= 1 ? 'text-brand-dark' : 'text-amber-600', note: d.aging <= 1 ? 'Aging more slowly 🎉' : 'Improve sleep & VO₂max' },
            { id: 'lifeExpectancy', t: 'Estimated Life Expectancy', v: `${d.lifeExp}`, u: 'yrs', tone: 'text-ink', note: 'Heuristic — check Longevity Illustrator for actuarial figures' },
            { id: 'effort', t: 'Physical Effort', v: b.mets.toFixed(1), u: 'METs', tone: b.mets >= 6 ? 'text-brand-dark' : 'text-amber-600', note: '≥6 METs = vigorous' },
            { id: 'noise', t: 'Noise Environment', v: `${b.noiseDb}`, u: 'dB', tone: b.noiseDb <= 55 ? 'text-brand-dark' : 'text-rose-500', note: b.noiseDb <= 55 ? 'Safe' : '>55 dB chronic = stress/CVD risk' },
          ].map((x) => {
            // Ubin tanpa semua masukannya nyata tidak menampilkan angka dari bawaan.
            const kurang = kurangUbin(x.id, x.id === 'lifeExpectancy' ? kurangSkor : [])
            return (
              <div key={x.t} className="liquid-glass rounded-xl p-3" data-marker={x.id} data-needs-input={kurang.length > 0 ? 'true' : undefined}>
                <div className="text-[10px] font-bold uppercase tracking-wide text-neutral-500">{x.t}</div>
                <div className={'text-xl font-extrabold ' + (kurang.length ? 'text-neutral-400' : x.tone)}>{kurang.length ? '—' : x.v}{!kurang.length && <span className="text-[10px] font-medium text-neutral-500"> {x.u}</span>}</div>
                <div className="text-[10px] text-neutral-500">{kurang.length ? `Enter ${kurang.join(', ')}` : x.note}</div>
              </div>
            )
          })}
        </div>

        {/* Caffeine + sleep hygiene */}
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-neutral-50 p-3">
          <div className="text-xs font-bold">☕ Caffeine window</div>
          <input type="time" className={inputClass + ' !w-auto'} value={b.caffeineCutoff} onChange={(e) => u({ caffeineCutoff: e.target.value })} />
          <p className="flex-1 text-[11px] text-neutral-500">Stop caffeine ≥8-10 hours before bed (half-life ±5 hours) so deep sleep isn't cut short.</p>
        </div>

        {/* Mental quick screen */}
        {(() => {
          const kurang = kurangUbin('mental')
          if (kurang.length > 0) {
            return (
              <div className="mt-3 rounded-xl bg-neutral-50 p-3" data-needs-input="true">
                <div className="text-xs font-bold">🧠 Mental Health</div>
                <p className="mt-1 text-[11px] leading-relaxed text-neutral-600" role="status">Enter your {kurang.join(', ')} to see this quick screen. Nothing is assumed for you.</p>
              </div>
            )
          }
          return null
        })()}
        {kurangUbin('mental').length === 0 && (
          <div className={'mt-3 rounded-xl p-3 ' + ((b.anxiety >= 7 || b.stress >= 8 || b.mood <= 3) ? 'bg-rose-50 border border-rose-200' : 'bg-brand-50')}>
            <div className="text-xs font-bold">🧠 Mental Health</div>
            <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
              {b.anxiety >= 7 || b.stress >= 8 || b.mood <= 3
                ? 'High anxiety/stress score or low mood over the past few days. Try a 10-minute meditation and talk to the AI counselor — if it continues, consult a professional.'
                : 'Mental condition looks good. Keep up meditation, regular sleep & a gratitude journal.'}
            </p>
            <div className="mt-2 flex gap-2">
              <a href="#/chatbot" className="rounded-full bg-brand px-4 py-2 text-[11px] font-bold text-ink active:scale-95">💬 AI Consultation</a>
              <a href="#/recovery" className="rounded-full bg-neutral-200 px-4 py-2 text-[11px] font-bold text-neutral-600 active:scale-95">🧘 Meditation & Recovery</a>
            </div>
          </div>
        )}
      </Card>
      </Fold>
      </div>

      <div className="pmd-surface-card rounded-2xl p-3 text-center text-[11px] text-slate-500 dark:text-slate-400">
        <IconMoon size={12} className="mr-1 inline" /> Estimates based on validated formulas (US Navy, Mifflin-St Jeor, Cooper) —
        not a substitute for clinical measurement. Data is stored on your device (offline-ready).
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Angka yang HANYA diberikan alat komposisi tubuh (InBody, timbangan BIA), dan
// tidak dimiliki jam tangan maupun perhitungan dari lingkar badan. Ditampilkan
// terpisah supaya jelas asalnya dari pengukuran, bukan dari rumus.
// ─────────────────────────────────────────────────────────────────────────────
function ScaleMeasurements() {
  const v = useVitals()
  const rows: { label: string; nilai?: number; satuan: string; rujukan: string; arti: string }[] = [
    {
      label: 'Body water', nilai: v.bodyWaterPct, satuan: '%',
      rujukan: 'Typically 50–65% in men and 45–60% in women',
      arti: 'Most of the body is water, and most of that water sits INSIDE muscle. So a low water percentage usually signals low muscle mass rather than simply not drinking enough — and the number swings by a few percent through the day with drinking, sweating and salty food.',
    },
    {
      label: 'Protein', nilai: v.proteinPct, satuan: '%',
      rujukan: 'Typically around 16–20% of body weight',
      arti: 'An estimate of the share of the body made of structural protein, almost all of it muscle and organs. A low value usually travels together with low muscle mass.',
    },
    {
      label: 'Muscle mass', nilai: v.musclePct, satuan: '%',
      rujukan: 'Depends on age and sex; judge it alongside body weight, not on its own',
      arti: 'A percentage, not kilograms — so it can RISE purely because fat fell, even if no muscle was gained at all. To judge training progress, muscle mass in kilograms is more honest than the percentage.',
    },
    {
      label: 'Bone mass', nilai: v.boneMassKg, satuan: 'kg',
      rujukan: 'Typically 2–4 kg; changes very slowly',
      arti: 'Estimated from electrical impedance, NOT a measurement of bone density. This number cannot be used to assess osteoporosis — that needs a DEXA scan. Week-to-week changes on these devices are almost always measurement noise.',
    },
    {
      label: 'Subcutaneous fat', nilai: v.subcutaneousFatKg, satuan: 'kg',
      rujukan: 'No standard value — useful compared against yourself',
      arti: 'The fat sitting just under the skin. Unlike visceral fat, this kind is far less strongly linked to cardiovascular and metabolic risk.',
    },
    {
      label: 'Visceral fat', nilai: v.visceralFatIndex ?? v.visceralFatLevel, satuan: '',
      rujukan: 'Generally considered good below 10 on this device scale',
      arti: 'The fat wrapped around the organs in the abdomen. THIS is the kind most strongly linked to type 2 diabetes, hypertension and heart disease — and it can be high even when body weight looks normal. What lowers it most is regular aerobic activity and cutting simple sugars, not abdominal exercises.',
    },
    {
      label: 'Basal metabolic rate', nilai: v.bmrKcal, satuan: 'kcal/day',
      rujukan: 'What the body needs at complete rest',
      arti: 'The energy the body uses simply to stay alive without moving. It is the basis of daily calorie needs, and it falls when muscle mass is lost — one reason repeated crash diets get harder each time round.',
    },
    {
      label: 'Total daily energy', nilai: v.amrKcal, satuan: 'kcal/day',
      rujukan: 'Basal plus activity',
      arti: 'An estimate of daily calorie needs including activity. The device figure is a rough estimate; more trustworthy is adjusting it against your actual weight change over two to three weeks.',
    },
    {
      label: 'Body age', nilai: v.bodyAge, satuan: 'years',
      rujukan: 'Compared against your actual age',
      arti: 'Not a medical quantity. Devices compute it from body composition using closed formulas that differ between brands, so it cannot be compared across devices and means nothing clinically. Useful as encouragement, no more.',
    },
  ]

  const ada = rows.filter((r) => r.nilai != null && Number.isFinite(r.nilai))
  if (!ada.length) return null

  return (
    <Card className="!p-5">
      <SectionTitle
        icon={<IconActivity size={20} />}
        title="From a body-composition device"
        subtitle="Values only an InBody or BIA scale can give — not estimated from a formula"
      />
      <div className="mt-3 space-y-2">
        {ada.map((r) => (
          <div key={r.label} className="rounded-xl border border-neutral-100 p-3 dark:border-white/10">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-bold text-ink dark:text-ink">{r.label}</span>
              <span className="text-lg font-extrabold tabular-nums text-brand-dark">
                {r.nilai}{r.satuan ? ` ${r.satuan}` : ''}
              </span>
            </div>
            <div className="text-[11px] text-neutral-500">{r.rujukan}</div>
            <p className="mt-1 text-[12px] leading-relaxed text-neutral-600 dark:text-neutral-300">{r.arti}</p>
          </div>
        ))}
      </div>
      <Prosa kelas="mt-3 text-[11px] leading-relaxed text-neutral-500">BIA devices measure electrical resistance and then ESTIMATE composition from it, so the result is affected by hydration, food, exercise and time of day. To make readings comparable, measure under the same conditions: in the morning, after urinating, before eating or drinking, and before exercise.</Prosa>
    </Card>
  )
}

function BodyAnalysisTrendAndAction({
  ready, bmi, visceral, smmRatio, whr, sex, basal,
}: {
  readonly ready: boolean
  readonly bmi: number
  readonly visceral: number | null
  readonly smmRatio: number | null
  readonly whr: number
  readonly sex: 'M' | 'F'
  readonly basal: number
}) {
  const weightSeries = useMemo(() => deretMetrik('weightKg', 90).slice(-14), [])
  const fatSeries = useMemo(() => deretMetrik('bodyFatPct', 90).slice(-14), [])

  const polyline = (rows: readonly { nilai: number }[]) => {
    if (rows.length < 2) return ''
    const vals = rows.map((r) => r.nilai)
    const min = Math.min(...vals), max = Math.max(...vals)
    const span = max - min || 1
    return rows.map((r, i) => `${((i / (rows.length - 1)) * 180).toFixed(1)},${(34 - ((r.nilai - min) / span) * 26).toFixed(1)}`).join(' ')
  }

  const actions: string[] = []
  if (ready) {
    if (visceral !== null && visceral >= 10) actions.push('Visceral fat >= 10: prioritize 150–210 min/week Zone-2 aerobic movement & cut refined sugars.')
    if (smmRatio !== null && smmRatio < (sex === 'M' ? 0.42 : 0.36)) actions.push('Muscle mass below optimal band: add 2–3x progressive resistance sessions/week & distribute protein across meals.')
    if (whr > (sex === 'M' ? 0.9 : 0.85)) actions.push(`Waist-hip ratio (${whr.toFixed(2)}) elevated: track waist weekly under fasting morning conditions.`)
    if (bmi < 18.5) actions.push(`BMI (${bmi.toFixed(1)}) underweight range: evaluate caloric surplus around BMR (${basal} kcal) with clinician/dietitian guidance.`)
    if (!actions.length) actions.push('Body composition within healthy reference bounds — keep resistance + aerobic consistency and weekly morning measurements.')
  }

  return (
    <div className="mt-3 space-y-2 rounded-xl border border-neutral-100 p-3 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">Trend &amp; Action Plan</span>
        <span className="text-neutral-500">Target BMI 18.5–24.9 · Visceral &lt;10 · {sex === 'M' ? 'WHR ≤0.90' : 'WHR ≤0.85'}</span>
      </div>
      {weightSeries.length >= 2 ? (
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="text-[10px] font-bold text-neutral-500">Weight Trend ({weightSeries.length} logs)</div>
            <svg viewBox="0 0 180 40" style={{ width: 180, height: 40 }} aria-label="Weight longitudinal trend">
              <polyline fill="none" stroke="#00bf63" strokeWidth="2" points={polyline(weightSeries)} />
            </svg>
          </div>
          {fatSeries.length >= 2 && (
            <div>
              <div className="text-[10px] font-bold text-neutral-500">Body Fat Trend ({fatSeries.length} logs)</div>
              <svg viewBox="0 0 180 40" style={{ width: 180, height: 40 }} aria-label="Body fat longitudinal trend">
                <polyline fill="none" stroke="#f59e0b" strokeWidth="2" points={polyline(fatSeries)} />
              </svg>
            </div>
          )}
        </div>
      ) : (
        <p className="text-neutral-500">Record or sync at least 2 measurements to plot your personal weight &amp; body-fat trend.</p>
      )}
      {ready && actions.length > 0 && (
        <ul className="list-disc pl-4 space-y-1 text-neutral-600 dark:text-neutral-300">
          {actions.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}
    </div>
  )
}

export default BodyComposition
