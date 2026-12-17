import { useState } from 'react'
import { VARIANT_NOTES } from '../data/bodyVariantNotes'

// "Whose body?" — every reference body the app ships, one tap away from the
// main Body page: adult woman and man, newborn, infant, children, adolescents
// and older adults. Silhouettes differ by age and build so the choice reads
// without words; labels switch between Indonesian and English. Each opens the
// 3D canonical body with that variant loaded. The silhouettes are neutral
// outlines for choosing, not anatomy.

export type VariantSex = 'female' | 'male'

export interface BodyVariantChoice {
  entry: string
  variant: string
  sex: VariantSex
  /** Age in years for the silhouette's proportions; 0 for a newborn. */
  age: number
  label: { id: string; en: string }
  /** Source covers only part of the body (stated in body_matrix.json). */
  partial?: { id: string; en: string }
}

const OLDER_PARTIAL = { id: 'sebagian tubuh: leher sampai paha', en: 'partial body: neck to thighs' }

export const BODY_VARIANT_CHOICES: readonly BodyVariantChoice[] = [
  { entry: 'HUMAN.ADULT.FEMALE', variant: 'HUMAN.ADULT.FEMALE', sex: 'female', age: 35, label: { id: 'Perempuan dewasa', en: 'Adult woman' } },
  { entry: 'HUMAN.ADULT.MALE', variant: 'HUMAN.ADULT.MALE', sex: 'male', age: 35, label: { id: 'Laki-laki dewasa', en: 'Adult man' } },
  { entry: 'HUMAN.OLDER_ADULT', variant: 'TSD_S0196.OLDER_ADULT.FEMALE', sex: 'female', age: 73, label: { id: 'Perempuan lansia', en: 'Older woman' }, partial: OLDER_PARTIAL },
  { entry: 'HUMAN.OLDER_ADULT', variant: 'TSD_S0327.OLDER_ADULT.MALE', sex: 'male', age: 72, label: { id: 'Laki-laki lansia', en: 'Older man' }, partial: OLDER_PARTIAL },
  { entry: 'PEDIATRIC.ADOLESCENT', variant: 'PEDIATRIC.ADOLESCENT.FEMALE', sex: 'female', age: 15, label: { id: 'Remaja perempuan', en: 'Teenage girl' } },
  { entry: 'PEDIATRIC.ADOLESCENT', variant: 'PEDIATRIC.ADOLESCENT.MALE', sex: 'male', age: 15, label: { id: 'Remaja laki-laki', en: 'Teenage boy' } },
  { entry: 'PEDIATRIC.CHILD', variant: 'PEDIATRIC.CHILD_10Y.FEMALE', sex: 'female', age: 10, label: { id: 'Anak perempuan 10 th', en: 'Girl, 10 y' } },
  { entry: 'PEDIATRIC.CHILD', variant: 'PEDIATRIC.CHILD_10Y.MALE', sex: 'male', age: 10, label: { id: 'Anak laki-laki 10 th', en: 'Boy, 10 y' } },
  { entry: 'PEDIATRIC.CHILD', variant: 'PEDIATRIC.CHILD_5Y.FEMALE', sex: 'female', age: 5, label: { id: 'Anak perempuan 5 th', en: 'Girl, 5 y' } },
  { entry: 'PEDIATRIC.CHILD', variant: 'PEDIATRIC.CHILD_5Y.MALE', sex: 'male', age: 5, label: { id: 'Anak laki-laki 5 th', en: 'Boy, 5 y' } },
  { entry: 'PEDIATRIC.INFANT', variant: 'PEDIATRIC.INFANT.FEMALE', sex: 'female', age: 1, label: { id: 'Bayi perempuan 1 th', en: 'Baby girl, 1 y' } },
  { entry: 'PEDIATRIC.INFANT', variant: 'PEDIATRIC.INFANT.MALE', sex: 'male', age: 1, label: { id: 'Bayi laki-laki 1 th', en: 'Baby boy, 1 y' } },
  { entry: 'PEDIATRIC.NEONATE', variant: 'PEDIATRIC.NEONATE.FEMALE', sex: 'female', age: 0, label: { id: 'Bayi baru lahir (P)', en: 'Newborn girl' } },
  { entry: 'PEDIATRIC.NEONATE', variant: 'PEDIATRIC.NEONATE.MALE', sex: 'male', age: 0, label: { id: 'Bayi baru lahir (L)', en: 'Newborn boy' } },
]

export function canonicalHref(c: BodyVariantChoice) {
  return `#/body-exposure/canonical?body=${encodeURIComponent(c.entry)}&variant=${encodeURIComponent(c.variant)}`
}

/** Neutral outline: head-to-height ratio and build change with age; shoulders and hips differ slightly by sex. */
function Silhouette({ age, sex }: { age: number; sex: VariantSex }) {
  const heightFrac = age === 0 ? 0.42 : age <= 1 ? 0.5 : age <= 5 ? 0.62 : age <= 10 ? 0.76 : age <= 15 ? 0.93 : 1
  const heads = age === 0 ? 4 : age <= 1 ? 4.3 : age <= 5 ? 5.2 : age <= 10 ? 6 : age <= 15 ? 7 : 7.5
  const H = 76 * heightFrac
  const head = H / heads
  const top = 80 - H
  const cx = 30
  const sh = (sex === 'male' ? 0.2 : 0.17) * H * (age >= 15 ? 1 : 0.85)
  const hip = (sex === 'female' && age >= 15 ? 0.17 : 0.14) * H
  const stoop = age >= 70 ? 4 : 0
  const neckY = top + head * 2
  const hipY = top + H * 0.53
  const body = `M ${cx - sh + stoop} ${neckY + 2} L ${cx + sh + stoop} ${neckY + 2} L ${cx + hip} ${hipY} L ${cx + hip * 0.7} 80 L ${cx + 2} 80 L ${cx} ${hipY + 6} L ${cx - 2} 80 L ${cx - hip * 0.7} 80 L ${cx - hip} ${hipY} Z`
  return (
    <svg viewBox="0 0 60 84" width="48" height="68" aria-hidden="true">
      <circle cx={cx + stoop * 1.4} cy={top + head} r={head * 0.95} fill="currentColor" />
      <path d={body} fill="currentColor" />
      <path d={`M ${cx - sh + stoop} ${neckY + 4} L ${cx - sh - 3} ${hipY + 2} M ${cx + sh + stoop} ${neckY + 4} L ${cx + sh + 3} ${hipY + 2}`} stroke="currentColor" strokeWidth={Math.max(2, H / 22)} strokeLinecap="round" />
    </svg>
  )
}

export function BodyVariantPicker() {
  const [lang, setLang] = useState<'id' | 'en'>('id')
  return (
    <section aria-label={lang === 'id' ? 'Pilih tubuh' : 'Choose a body'} data-body-variant-picker className="mb-3 rounded-2xl border border-neutral-200 p-3 dark:border-white/10">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-black text-ink dark:text-white">{lang === 'id' ? 'Tubuh siapa yang ingin dilihat?' : 'Whose body do you want to see?'}</h2>
        <div role="group" aria-label="Language / Bahasa" className="flex gap-1 text-[11px] font-bold">
          {(['id', 'en'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}
              className={`min-h-[32px] rounded-full border px-2.5 ${lang === l ? 'border-emerald-500 bg-emerald-500/15' : 'border-neutral-300 dark:border-white/15'}`}>
              {l === 'id' ? 'ID' : 'EN'}
            </button>
          ))}
        </div>
      </div>
      <ul className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {BODY_VARIANT_CHOICES.map((c) => (
          <li key={c.variant} className="shrink-0">
            <a href={canonicalHref(c)} data-variant={c.variant}
              className={`flex w-[92px] flex-col items-center rounded-xl border px-1.5 py-2 text-center ${c.sex === 'female' ? 'border-rose-300/60 text-rose-500 dark:text-rose-300' : 'border-sky-300/60 text-sky-600 dark:text-sky-300'}`}>
              <Silhouette age={c.age} sex={c.sex} />
              <span className="mt-1 text-[11px] font-bold leading-tight text-ink dark:text-white">{c.label[lang]}</span>
              {c.partial && <span className="mt-0.5 text-[10px] leading-tight text-neutral-500">{c.partial[lang]}</span>}
            </a>
          </li>
        ))}
      </ul>
      <details data-variant-notes className="mt-2 rounded-xl border border-neutral-200 p-2 text-[12px] dark:border-white/10">
        <summary className="cursor-pointer font-bold text-ink dark:text-white">
          {lang === 'id' ? 'Apa yang berbeda menurut jenis kelamin dan umur?' : 'What differs by sex and age?'}
        </summary>
        <ul className="mt-2 space-y-2">
          {VARIANT_NOTES.map((n) => (
            <li key={n.group} data-variant-group={n.group}>
              <p className="font-bold text-ink dark:text-white">{n.heading[lang]}</p>
              <p className="text-neutral-700 dark:text-neutral-300">{n.text[lang]}</p>
              <p className="mt-0.5 text-[10px] text-neutral-500">
                {n.cites.map((c) => `${c.title}, PMID ${c.pmid}`).join('; ')}
                {' · '}
                {lang === 'id' ? 'halaman: menunggu cek dokter' : 'page: awaiting doctor check'}
              </p>
            </li>
          ))}
        </ul>
      </details>
      <p className="mt-1 text-[11px] text-neutral-500">
        {lang === 'id'
          ? 'Model rujukan pendidikan dari data sumber terbuka, bukan tubuh Anda. Bayi dan anak dari fantom rujukan ICRP; lansia dari satu CT nyata dan hanya sebagian tubuh.'
          : 'Educational reference models from source data, not your body. Babies and children are ICRP reference phantoms; older adults come from one real CT each and cover only part of the body.'}
        {' '}
        {lang === 'id'
          ? 'Izin redistribusi dari ICRP untuk model bayi dan anak belum terkonfirmasi (baru persetujuan internal pemilik).'
          : "ICRP's permission to redistribute the baby and child models is not yet confirmed (internal owner approval only)."}
      </p>
    </section>
  )
}

export default BodyVariantPicker
