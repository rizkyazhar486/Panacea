import type { Citation } from '../data/anatomyExplanations'
import { educationSource, type EducationPoint, type Lang } from '../data/skinAndNippleEducation'

// Shared legend for the numbered education visuals: the numbers match the
// drawing, the language switch changes only the words, and each paragraph
// carries its sources. Reference knowledge, not patient data.

export function LangSwitch({ lang, onLang }: { lang: Lang; onLang: (l: Lang) => void }) {
  return (
    <div role="group" aria-label="Language / Bahasa" className="flex gap-1 text-[11px] font-bold">
      {(['id', 'en'] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => onLang(l)}
          className={`min-h-[32px] rounded-full border px-2.5 ${lang === l ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300' : 'border-neutral-300 text-neutral-600 dark:border-white/15 dark:text-slate-300'}`}>
          {l === 'id' ? 'Bahasa Indonesia' : 'English'}
        </button>
      ))}
    </div>
  )
}

export function Sources({ cites, lang }: { cites: readonly Citation[]; lang: Lang }) {
  return (
    <details className="text-[11px] text-neutral-500">
      <summary className="cursor-pointer font-semibold">
        {lang === 'id' ? 'Sumber · pengetahuan rujukan, bukan data pasien' : 'Sources · reference knowledge, not patient data'}
      </summary>
      <ol className="mt-1 list-decimal space-y-1 pl-4">
        {cites.map((c, i) => {
          const s = educationSource(c)
          return (
            <li key={i}>
              {s.authors}. <a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a>
              {s.edition ? ` ${s.edition} ed.` : ''} {s.year}.{s.pmid ? ` PMID ${s.pmid}.` : ''}{c.section ? ` ${c.section}.` : ''}
              {s.kind === 'textbook' ? (lang === 'id' ? ' Halaman: menunggu cek dokter.' : ' Page: awaiting doctor check.') : ''}
            </li>
          )
        })}
      </ol>
    </details>
  )
}

export function PointList({ points, selected, onSelect, lang }: {
  points: readonly EducationPoint[]; selected: string | null; onSelect: (k: string | null) => void; lang: Lang
}) {
  return (
    <ol className="grid grid-cols-1 gap-1 sm:grid-cols-2">
      {points.map((pt) => (
        <li key={pt.key}>
          <button type="button" aria-pressed={selected === pt.key} onClick={() => onSelect(selected === pt.key ? null : pt.key)}
            className={`flex min-h-[40px] w-full items-center gap-2 rounded-lg border px-2 text-left text-[12px] ${selected === pt.key ? 'border-cyan-500 bg-cyan-500/10' : 'border-neutral-200 dark:border-white/10'}`}>
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-900 text-[11px] font-black text-white">{pt.n}</span>
            <span className="font-semibold text-ink dark:text-white">{pt.label[lang]}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function PointDetail({ point, lang }: { point: EducationPoint | undefined; lang: Lang }) {
  if (!point) return null
  return (
    <div className="space-y-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/[.05] p-3" data-education-point={point.key}>
      <p className="text-sm font-black text-ink dark:text-white">{point.n}. {point.label[lang]}</p>
      <p className="text-[13px] leading-relaxed text-ink dark:text-white">{point.text[lang]}</p>
      <Sources cites={point.cites} lang={lang} />
    </div>
  )
}
