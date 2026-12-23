import { useMemo, useState } from 'react'
import { cardiovascularVerticalGraph } from '../../../../lib/biology/cardiovascularVerticalLineage'
import { traceVerticalLineage, type TracedStep } from '../../engine/scale/lineageTrace'
import { lineageOrganStep } from '../../engine/scale/lineageOrganStep'
import type { VerticalBiologicalRelation } from '../../../../lib/biology/verticalBiologyGraph'

// Jalan dari tubuh utuh sampai DNA untuk satu mekanisme jantung, satu skala per langkah.
// Data, bukti, dan celah berasal dari cardiovascularVerticalLineage (PMID terverifikasi); halaman ini hanya
// menampilkan. Skala yang belum dimodelkan tetap tampil sebagai celah dengan alasannya — tidak diisi.

const LINEAGES = [
  { id: 'cardio.ryr2-calcium-handling', short: 'Calcium release', gene: 'RYR2' },
  { id: 'cardio.troponin-sarcomere', short: 'Contraction switch', gene: 'TNNC1' },
] as const

const RELASI: Record<VerticalBiologicalRelation['kind'], [maju: string, mundur: string]> = {
  contains: ['contains', 'is part of'],
  'part-of': ['is part of', 'contains'],
  mechanistic: ['drives', 'is driven by'],
  'encoded-by': ['is encoded by', 'encodes'],
  'transcribed-from': ['is transcribed from', 'is transcribed into'],
  'located-in': ['is located in', 'holds'],
  expresses: ['expresses', 'is expressed by'],
  regulates: ['regulates', 'is regulated by'],
  couples: ['couples to', 'couples to'],
}

const labelSkala = (s: string) =>
  s === 'microarchitecture' ? 'Micro-architecture' : s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, ' ')
const labelSumber = (id: string) =>
  id.startsWith('PMID:') ? `PubMed ${id.slice(5)}` : id.startsWith('NCBI-GENE:') ? `NCBI Gene ${id.slice(10)}` : id.replace(/^repo:/, 'Repository · ')

const graf = cardiovascularVerticalGraph()

/** Kembali ke organ di penampil 3D. Pemanggil memutuskan organ mana yang ada di 3D; null = tanpa tombol. */
export type LineageOrgan3d = (organNodeId: string) => { readonly label: string; readonly open: () => void } | null

export function VerticalLineageTraversal({ organ3d }: { organ3d?: LineageOrgan3d } = {}) {
  const [lineageId, setLineageId] = useState<string>(LINEAGES[0].id)
  const [pilih, setPilih] = useState(0)
  const jejak = useMemo(() => traceVerticalLineage(graf, lineageId), [lineageId])

  if (!jejak.ok) {
    return (
      <section className="rounded-2xl border border-red-500/30 bg-red-500/[.06] p-3.5" data-vertical-lineage="error">
        <p role="alert" className="text-[12px] font-semibold text-red-700 dark:text-red-300">
          This heart-to-DNA path cannot be shown: {jejak.reason}
        </p>
      </section>
    )
  }

  const langkah = jejak.steps
  const aktif = langkah[Math.min(pilih, langkah.length - 1)]
  const { implemented, gaps, notApplicable, total } = jejak.assessment
  const berlaku = total - notApplicable
  const namaNode = new Map(langkah.filter((s) => s.node).map((s) => [s.node!.id, s.node!.label]))
  const simpulOrgan = lineageOrganStep(langkah)
  const kembali = simpulOrgan && organ3d ? organ3d(simpulOrgan.nodeId) : null
  const detail = (
    <LangkahDetail langkah={aktif} namaNode={namaNode}
      sebelum={aktif.index > 0 ? () => setPilih(aktif.index - 1) : undefined}
      sesudah={aktif.index < langkah.length - 1 ? () => setPilih(aktif.index + 1) : undefined} />
  )

  return (
    <section aria-labelledby="vertikal-jantung" className="rounded-2xl border border-rose-500/25 bg-rose-500/[.05] p-3 sm:p-3.5" data-vertical-lineage={jejak.lineageId}>
      <div className="text-[10px] font-black uppercase tracking-[.14em] text-rose-600 dark:text-rose-300">Heart → DNA</div>
      <h3 id="vertikal-jantung" className="mt-1 text-sm font-black text-ink dark:text-white">Walk one heartbeat mechanism down to the gene</h3>
      <p className="mt-0.5 text-[11.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">
        <span data-lineage-coverage>{implemented} of {berlaku} scales modeled</span>
        {gaps > 0 ? ` · ${gaps} shown as gaps, not filled in` : ''}. Reference biology, not a reading of your heart.
      </p>
      {kembali && (
        <button type="button" onClick={kembali.open} data-lineage-back-to-3d={simpulOrgan?.nodeId}
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-rose-500/40 bg-white px-3 text-[12px] font-black text-rose-800 hover:bg-rose-50 dark:bg-white/[.06] dark:text-rose-100 dark:hover:bg-white/[.1]">
          <span aria-hidden>↑</span> Show the {kembali.label.toLowerCase()} in 3D
          {aktif.node && aktif.scale !== 'organ' ? <span className="font-semibold opacity-70">· you stay on {labelSkala(aktif.scale).toLowerCase()}</span> : null}
        </button>
      )}

      <div className="mt-2.5 grid grid-cols-2 gap-1.5" role="group" aria-label="Mechanism">
        {LINEAGES.map((l) => (
          <button key={l.id} type="button" aria-pressed={lineageId === l.id}
            onClick={() => { setLineageId(l.id); setPilih(0) }}
            className={`min-h-11 rounded-xl border px-2 py-1 text-[11.5px] font-black leading-tight ${lineageId === l.id ? 'border-rose-500/50 bg-rose-500/15 text-rose-800 dark:text-rose-100' : 'border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300'}`}>
            <span className="block">{l.short}</span>
            <span className="block font-mono text-[10px] opacity-75">{l.gene}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <ol className="space-y-1" aria-label="Scales from whole body to DNA">
          {langkah.map((s) => (
            <li key={s.index}>
              <button type="button" onClick={() => setPilih(s.index)} aria-current={s.index === aktif.index ? 'step' : undefined}
                className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left ${s.index === aktif.index ? 'border-rose-500/50 bg-white dark:bg-white/[.08]' : 'border-transparent hover:bg-white/60 dark:hover:bg-white/[.04]'}`}>
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.status === 'implemented' ? 'bg-rose-500' : s.status === 'gap' ? 'border-2 border-amber-500' : 'border border-neutral-400'}`} />
                <span className="w-28 shrink-0 text-[10px] font-bold uppercase text-neutral-500 dark:text-neutral-400">{labelSkala(s.scale)}</span>
                <span className={`min-w-0 truncate text-[12px] ${s.node ? 'font-bold text-ink dark:text-white' : 'italic text-neutral-500 dark:text-neutral-400'}`}>
                  {s.node ? s.node.label : s.status === 'gap' ? 'Not yet modeled' : 'Not applicable here'}
                </span>
              </button>
              {/* Ponsel: rincian terbuka tepat di bawah langkah yang diketuk, bukan 18 baris di bawahnya. */}
              {s.index === aktif.index && <div className="mt-1 lg:hidden">{detail}</div>}
            </li>
          ))}
        </ol>

        <div className="hidden lg:block">{detail}</div>
      </div>
    </section>
  )
}

function LangkahDetail({ langkah, namaNode, sebelum, sesudah }: {
  langkah: TracedStep
  namaNode: Map<string, string>
  sebelum?: () => void
  sesudah?: () => void
}) {
  const link = langkah.linkFromPrevious
  return (
    <div className="rounded-xl border border-neutral-200 bg-white/80 p-3 dark:border-white/10 dark:bg-white/[.04] lg:sticky lg:top-4 lg:self-start" aria-live="polite" data-lineage-detail={langkah.node?.id ?? langkah.status}>
      <div className="text-[10px] font-black uppercase tracking-[.14em] text-neutral-500 dark:text-neutral-400">
        Step {langkah.index + 1} · {labelSkala(langkah.scale)}
      </div>
      {langkah.node ? (
        <>
          <div className="mt-1 text-[15px] font-black text-ink dark:text-white">{langkah.node.label}</div>
          {link ? (
            <p className="mt-1 text-[11.5px] text-neutral-600 dark:text-neutral-300">
              {namaNode.get(link.fromNodeId) ?? link.fromNodeId}{' '}
              <strong className="text-rose-700 dark:text-rose-300">{RELASI[link.kind][link.reversed ? 1 : 0]}</strong> this.
            </p>
          ) : langkah.index > 0 ? (
            <p className="mt-1 text-[11.5px] text-neutral-500 dark:text-neutral-400">No direct link to the step above is recorded.</p>
          ) : null}
          <div className="mt-2.5 text-[10px] font-black uppercase tracking-wide text-neutral-500 dark:text-neutral-400">Evidence</div>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {langkah.evidence.map((e) => (
              <li key={e.sourceId}>
                {e.href ? (
                  <a href={e.href} target="_blank" rel="noreferrer noopener"
                    className="inline-flex min-h-9 items-center rounded-full border border-rose-500/30 px-2.5 text-[11px] font-bold text-rose-700 underline-offset-2 hover:underline dark:text-rose-200">
                    {labelSumber(e.sourceId)} <span className="ml-1 font-normal opacity-70">· {e.role}</span>
                  </a>
                ) : (
                  <span className="inline-flex min-h-9 items-center rounded-full border border-neutral-300 px-2.5 text-[11px] font-bold text-neutral-600 dark:border-white/15 dark:text-neutral-300">
                    {labelSumber(e.sourceId)} <span className="ml-1 font-normal opacity-70">· {e.role}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className={`mt-1 text-[15px] font-black ${langkah.status === 'gap' ? 'text-amber-700 dark:text-amber-300' : 'text-neutral-600 dark:text-neutral-300'}`}>
            {langkah.status === 'gap' ? 'Gap — not yet modeled' : 'Not applicable on this path'}
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-neutral-600 dark:text-neutral-300">{langkah.reason}</p>
        </>
      )}
      <div className="mt-3 grid grid-cols-2 gap-1.5">
        <button type="button" onClick={sebelum} disabled={!sebelum}
          className="min-h-11 rounded-xl border border-neutral-200 text-[11.5px] font-black text-neutral-700 disabled:opacity-40 dark:border-white/10 dark:text-neutral-200">↑ Larger</button>
        <button type="button" onClick={sesudah} disabled={!sesudah}
          className="min-h-11 rounded-xl border border-neutral-200 text-[11.5px] font-black text-neutral-700 disabled:opacity-40 dark:border-white/10 dark:text-neutral-200">Smaller ↓</button>
      </div>
    </div>
  )
}
