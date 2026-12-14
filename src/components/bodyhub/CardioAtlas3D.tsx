import { useMemo, useRef, useState } from 'react'
import AtlasViewer3D, { type PartMeta } from '../AtlasViewer3D'
import CardiacCycle3D from '../CardiacCycle3D'
import { CARDIO_PARTS } from '../../lib/cardioAtlas.gen'
import type { FlowPath } from '../../lib/cardioFlow'

// Ruang kardiovaskular punya dua render yang memakai sumber anatomi yang sama:
// atlas sirkulasi untuk memilih pembuluh/patologi, dan cardiac-cycle render yang
// mempertahankan geometri GLB sumber sambil menambahkan gerak aliran serta fase
// katup/ruang jantung. Keduanya adalah visualisasi WebGL, bukan pengganti review
// anatomi atau model haemodinamik pasien.

export interface CardioProps {
  lesi?: string[]
  hilir?: string[]
  jalur?: FlowPath | null
  hr?: number
  wilayah?: string | null
  onPilih?: (nama: string | null) => void
  dipilih?: string | null
}

type CardioMode = 'atlas' | 'cycle'

const MODES: CardioMode[] = ['atlas', 'cycle']

export function CardioAtlas3D(props: CardioProps) {
  const [mode, setMode] = useState<CardioMode>('atlas')
  const tabRefs = useRef<Record<CardioMode, HTMLButtonElement | null>>({ atlas: null, cycle: null })
  const bagian = useMemo<PartMeta[]>(
    () => CARDIO_PARTS.map((p) => ({ name: p.name, kind: p.kind, group: p.region })),
    [],
  )

  function pilihMode(next: CardioMode, focus = false) {
    setMode(next)
    if (focus) requestAnimationFrame(() => tabRefs.current[next]?.focus())
  }

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const index = MODES.indexOf(mode)
    if (index < 0) return
    let next: CardioMode | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = MODES[(index + 1) % MODES.length]
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = MODES[(index - 1 + MODES.length) % MODES.length]
    if (event.key === 'Home') next = MODES[0]
    if (event.key === 'End') next = MODES[MODES.length - 1]
    if (!next) return
    event.preventDefault()
    pilihMode(next, true)
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Cardiovascular 3D render mode">
        <button
          ref={(node) => { tabRefs.current.atlas = node }}
          id="cardio-tab-atlas"
          type="button"
          role="tab"
          aria-selected={mode === 'atlas'}
          aria-controls="cardio-panel-atlas"
          tabIndex={mode === 'atlas' ? 0 : -1}
          onKeyDown={onTabKeyDown}
          onClick={() => pilihMode('atlas')}
          className={`min-h-11 shrink-0 rounded-full border px-3 text-[11px] font-bold ${
            mode === 'atlas' ? 'border-brand bg-brand text-white' : 'border-neutral-200 text-neutral-500 dark:border-white/10'
          }`}
        >
          Circulation atlas
        </button>
        <button
          ref={(node) => { tabRefs.current.cycle = node }}
          id="cardio-tab-cycle"
          type="button"
          role="tab"
          aria-selected={mode === 'cycle'}
          aria-controls="cardio-panel-cycle"
          tabIndex={mode === 'cycle' ? 0 : -1}
          onKeyDown={onTabKeyDown}
          onClick={() => pilihMode('cycle')}
          className={`min-h-11 shrink-0 rounded-full border px-3 text-[11px] font-bold ${
            mode === 'cycle' ? 'border-brand bg-brand text-white' : 'border-neutral-200 text-neutral-500 dark:border-white/10'
          }`}
        >
          Cardiac cycle 3D
        </button>
      </div>

      <div
        id={mode === 'atlas' ? 'cardio-panel-atlas' : 'cardio-panel-cycle'}
        role="tabpanel"
        aria-labelledby={mode === 'atlas' ? 'cardio-tab-atlas' : 'cardio-tab-cycle'}
        tabIndex={0}
        className="outline-none focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-neutral-950"
      >
        {mode === 'atlas' ? (
          <AtlasViewer3D berkas="cardio/cardio.glb" bagian={bagian} {...props} />
        ) : (
          <CardiacCycle3D hr={props.hr ?? 72} />
        )}
      </div>

      <details lang="id" className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
        <summary className="cursor-pointer text-sm font-semibold">Dari dinding jantung ke sarkomer</summary>
        <dl className="mt-3 space-y-2 text-sm leading-relaxed">
          <div><dt className="font-semibold">Organ · Jantung</dt><dd>Dinding ruang jantung mengandung miokardium. Saat miokardium berkontraksi, tekanan di dalam ruang naik dan mendorong darah melewati katup yang terbuka.</dd></div>
          <div><dt className="font-semibold">Jaringan · Miokardium</dt><dd>Sel otot yang bercabang saling terhubung di diskus interkalaris. Sambungan mekanis membantu meneruskan tarikan, sedangkan gap junction membantu sinyal listrik menyebar ke sel tetangga.</dd></div>
          <div><dt className="font-semibold">Sel · Kardiomiosit kontraktil</dt><dd>Sel ini berisi miofibril yang tersusun dari unit-unit berulang bernama sarkomer. Mitokondria membantu memasok ATP untuk kerja kontraksi dan pemulihan sel.</dd></div>
          <div><dt className="font-semibold">Struktur · Sarkomer</dt><dd>Sarkomer membentang antara dua garis Z. Saat filamen tipis bergeser melewati filamen tebal, kedua garis Z mendekat tanpa filamennya sendiri memendek.</dd></div>
          <div><dt className="font-semibold">Protein · Aktin dan miosin</dt><dd>Ketika kalsium membuka akses ke tempat ikat pada aktin, kepala miosin dapat menggunakan siklus berbasis ATP untuk menarik filamen tipis. Tarikan dari banyak sarkomer ikut menghasilkan kontraksi jaringan.</dd></div>
        </dl>
        <p className="mt-3 text-xs">Peta konsep edukasi: model 3D di atas tidak menampilkan jaringan, sel, atau sarkomer sebagai aset terpisah dan bukan rekonstruksi pasien.</p>
        <p className="mt-2 text-xs">Bacaan: MedStudentNotes, <cite>Cellular and Molecular Biology Notes</cite>, edisi 2, bagian “Structure of a Typical Cell” dan “Muscle and Nervous Tissue”.</p>
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <li><a className="underline" href="https://openstax.org/books/anatomy-and-physiology-2e/pages/19-2-cardiac-muscle-and-electrical-activity" target="_blank" rel="noreferrer">OpenStax §19.2 · Otot jantung</a></li>
          <li><a className="underline" href="https://openstax.org/books/anatomy-and-physiology-2e/pages/10-3-muscle-fiber-contraction-and-relaxation" target="_blank" rel="noreferrer">OpenStax §10.3 · Mekanisme kontraksi</a></li>
        </ul>
      </details>

      <p className="sr-only" aria-live="polite">
        {mode === 'atlas' ? 'Circulation atlas 3D active.' : 'Cardiac cycle 3D active.'}
      </p>
    </div>
  )
}

export default CardioAtlas3D
