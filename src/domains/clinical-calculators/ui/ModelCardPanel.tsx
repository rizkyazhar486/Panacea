import { useState } from 'react'
import { modelCardFor } from '../data/modelCards'

type Lang = 'id' | 'en'

const LABEL = {
  title: { id: 'Dari mana angka ini berasal', en: 'Where this number comes from' },
  population: { id: 'Populasi asal', en: 'Derived in' },
  people: { id: 'orang', en: 'people' },
  women: { id: 'perempuan', en: 'women' },
  meanAge: { id: 'rerata umur', en: 'mean age' },
  years: { id: 'tahun', en: 'years' },
  ages: { id: 'umur', en: 'ages' },
  outcome: { id: 'Yang diperkirakan', en: 'What it estimates' },
  followUp: { id: 'Lama pengamatan', en: 'Follow-up' },
  events: { id: 'kejadian', en: 'events' },
  variables: { id: 'Variabel yang dipakai', en: 'Variables used' },
  discrimination: { id: 'Daya beda (statistik C)', en: 'Discrimination (C statistic)' },
  limits: { id: 'Batasan', en: 'Limits' },
  ranges: { id: 'Masukan yang diterima kalkulator ini', en: 'Inputs this calculator accepts' },
  checked: { id: 'Dibaca dari abstrak PubMed pada', en: 'Read from the PubMed abstract on' },
  toggle: { id: 'English', en: 'Bahasa Indonesia' },
} as const

/** Shows the derivation population, variables, performance and limits of a published risk equation. */
export interface InputRange { min: number; max: number; label: string; unit: string }

export function ModelCardPanel({ registryId, ranges }: { registryId: string; ranges?: Record<string, InputRange> }) {
  const [lang, setLang] = useState<Lang>('id')
  const card = modelCardFor(registryId)
  if (!card) return null
  const t = (x: { id: string; en: string }) => x[lang]
  const p = card.population
  const nf = new Intl.NumberFormat(lang === 'id' ? 'id-ID' : 'en-US')
  return (
    <details className="rounded-2xl border border-neutral-200 bg-white p-4 text-[12px] leading-relaxed text-neutral-700 dark:border-white/10 dark:bg-white/5 dark:text-neutral-300" data-model-card={card.registryId} lang={lang}>
      <summary className="min-h-[44px] cursor-pointer select-none py-2 font-semibold text-neutral-900 dark:text-white">
        {t(LABEL.title)}: {t(card.name)}
      </summary>
      <div className="mt-2 space-y-2">
        <button type="button" onClick={() => setLang(lang === 'id' ? 'en' : 'id')} className="min-h-[44px] rounded-full border border-neutral-300 px-3 text-[11px] dark:border-white/15">
          {t(LABEL.toggle)}
        </button>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div data-model-field="population">
            <dt className="font-medium">{t(LABEL.population)}</dt>
            <dd>
              {t(p.setting)}. {nf.format(p.participants)} {t(LABEL.people)}
              {p.women !== null && <> ({nf.format(p.women)} {t(LABEL.women)})</>}
              {p.meanAgeYears !== null && <>, {t(LABEL.meanAge)} {p.meanAgeYears} {t(LABEL.years)}</>}, {t(LABEL.ages)} {p.ageRangeYears[0]}–{p.ageRangeYears[1]}. {t(p.entryCondition)}.
            </dd>
          </div>
          <div data-model-field="outcome">
            <dt className="font-medium">{t(LABEL.outcome)}</dt>
            <dd>
              {t(card.outcome)}. {t(LABEL.followUp)} {card.followUpYears} {t(LABEL.years)}
              {card.events !== null && <>, {nf.format(card.events)} {t(LABEL.events)}</>}.
            </dd>
          </div>
          <div data-model-field="variables">
            <dt className="font-medium">{t(LABEL.variables)}</dt>
            <dd>{card.variables.map(t).join(', ')}.</dd>
          </div>
          <div data-model-field="discrimination">
            <dt className="font-medium">{t(LABEL.discrimination)}</dt>
            <dd>{card.discrimination.map((d) => `${t(d.label)} ${d.cStatistic.toFixed(3)}`).join(' · ')}</dd>
          </div>
        </dl>
        {ranges && (
          <div data-model-field="ranges">
            <p className="font-medium">{t(LABEL.ranges)}</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {Object.entries(ranges).map(([k, r]) => <li key={k}>{r.label}: {r.min}–{r.max} {r.unit}</li>)}
            </ul>
          </div>
        )}
        <div data-model-field="limits">
          <p className="font-medium">{t(LABEL.limits)}</p>
          <ul className="list-disc space-y-1 pl-5">
            {card.limits.map((l) => <li key={l.en}>{t(l)}</li>)}
          </ul>
        </div>
        <p className="text-[11px] text-neutral-500">
          {card.citation}{' '}
          <a className="underline" href={`https://pubmed.ncbi.nlm.nih.gov/${card.pmid}/`} target="_blank" rel="noopener noreferrer">PubMed {card.pmid}</a>{' '}
          <a className="underline" href={`https://doi.org/${card.doi}`} target="_blank" rel="noopener noreferrer">DOI</a>. {t(LABEL.checked)} {card.checkedOn}.
        </p>
      </div>
    </details>
  )
}
