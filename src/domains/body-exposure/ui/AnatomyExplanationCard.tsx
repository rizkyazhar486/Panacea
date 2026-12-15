import { explanationFor, sourceOf } from '../data/anatomyExplanations'

// One paragraph on what the selected structure does and how it works, with its
// sources. Reference knowledge for learning, not a statement about any patient.
// Shows nothing rather than a stand-in when a structure has no entry yet.
export function AnatomyExplanationCard({ name }: { name: string }) {
  const x = explanationFor(name)
  if (!x) {
    return (
      <p className="mt-2 text-[11px] text-neutral-500" data-anatomy-explanation="missing">
        No function explanation written for this structure yet.
      </p>
    )
  }
  return (
    <div className="mt-2 space-y-1.5" data-anatomy-explanation={x.id}>
      <p className="text-[13px] leading-relaxed text-ink dark:text-white">{x.paragraph}</p>
      {x.sections && Object.keys(x.sections).length > 0 && (
        <details className="text-[12px] text-ink dark:text-white" data-anatomy-sections>
          <summary className="cursor-pointer font-semibold">More: structure, function, clinical</summary>
          <dl className="mt-1 space-y-1">
            {(['structure', 'function', 'clinical'] as const).map((k) => x.sections?.[k] && (
              <div key={k}>
                <dt className="font-bold capitalize">{k === 'clinical' ? 'Clinical relevance' : k}</dt>
                <dd className="leading-relaxed">{x.sections[k]}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      <details className="text-[11px] text-neutral-500">
        <summary className="cursor-pointer font-semibold">Sources · reference knowledge, not patient data</summary>
        <ol className="mt-1 list-decimal space-y-1 pl-4">
          {x.cites.map((c, i) => {
            const s = sourceOf(c)
            return (
              <li key={i}>
                {s.authors}. <a href={s.url} target="_blank" rel="noreferrer" className="underline">{s.title}</a>
                {s.edition ? ` ${s.edition} ed.` : ''} {s.publisher}; {s.year}.{s.pmid ? ` PMID ${s.pmid}.` : ''}
                {c.section ? ` ${c.section}.` : ''} Page: awaiting doctor check.
              </li>
            )
          })}
        </ol>
        <p className="mt-1">Written in our own words from these sources. Citations are marked for verification until a doctor confirms the pages.</p>
      </details>
    </div>
  )
}
