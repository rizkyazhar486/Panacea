import { lazy, Suspense } from 'react'
import type { BodySystemId } from '../../lib/bodySystemSourceWave'
import type { BodySemanticScale } from '../../lib/bodySemanticZoom'
import { ownRequirementsForSystem } from '../../lib/anatomy/universalAtlasStandard'

const CellLab = lazy(() => import('./CellLab').then((module) => ({ default: module.CellLab })))
const AlphaGenomeAtlas = lazy(() => import('./AlphaGenomeAtlas'))
const VertikalMolekulerPanel = lazy(() => import('./VertikalMolekulerPanel'))
const MolecularChemistryStage = lazy(() => import('./MolecularChemistryStage'))
const VirtualHistologyMicroscope = lazy(() => import('./VirtualHistologyMicroscope'))
const CompleteOrganAtlasStage = lazy(() => import('./CompleteOrganAtlasStage'))
const SkinLayersVisual = lazy(() => import('../../domains/body-exposure/ui/SkinLayersVisual'))
const InvertedNippleVisual = lazy(() => import('../../domains/body-exposure/ui/InvertedNippleVisual'))

interface SemanticMicroscopeStageProps {
  scale: BodySemanticScale
  selectedSystemId: BodySystemId
  onOpenGenome?: () => void
}

const SYSTEM_LABEL: Partial<Record<BodySystemId, string>> = {
  cardiovascular: 'Cardiovascular',
  nervous: 'Nervous',
  respiratory: 'Respiratory',
  digestive: 'Digestive',
  urinary: 'Urinary',
  endocrine: 'Endocrine',
  reproductive: 'Reproductive',
  'lymphatic-immune': 'Lymphatic / immune',
  musculoskeletal: 'Musculoskeletal',
  'sensory-ent': 'Sensory / ENT',
  'integumentary-surface': 'Integumentary',
}

function Loader({ label }: { label: string }) {
  return <div className="grid min-h-44 place-items-center rounded-2xl border border-white/[.08] bg-black/30 text-[10px] font-bold text-white/35" role="status">Loading {label}…</div>
}

function SourceGap({ title, children, targets }: { title: string; children: string; targets?: readonly string[] }) {
  return (
    <div className="rounded-2xl border border-amber-300/15 bg-amber-300/[.045] p-4">
      <div className="text-[9px] font-black uppercase tracking-[.16em] text-amber-200/70">Source resolution boundary</div>
      <div className="mt-1 text-sm font-black text-white/90">{title}</div>
      <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-white/45">{children}</p>
      {targets && targets.length > 0 && <NamedTargets targets={targets} />}
    </div>
  )
}

/**
 * Names the specific structures this boundary is ABOUT, pulled from
 * `UNIVERSAL_ATLAS_REQUIREMENTS` — real, already-reviewed entries, not
 * generated for display. A boundary that only says "tissue microanatomy"
 * reads the same for every system; naming "endothelium, tunica media,
 * vasa vasorum" for cardiovascular is what makes it a stated target rather
 * than a shrug.
 */
function NamedTargets({ targets }: { targets: readonly string[] }) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Named structures targeted at this depth">
      {targets.map((name) => (
        <span
          key={name}
          className="rounded-full border border-amber-200/15 bg-amber-200/[.06] px-2 py-1 text-[8px] font-bold text-amber-100/60"
        >
          {name}
        </span>
      ))}
    </div>
  )
}

export default function SemanticMicroscopeStage({ scale, selectedSystemId, onOpenGenome }: SemanticMicroscopeStageProps) {
  const systemLabel = SYSTEM_LABEL[selectedSystemId] ?? selectedSystemId
  // A system may own more than one requirement record (reproductive splits
  // male/female, sensory-ent splits eye/ear, integumentary-surface splits
  // skin/breast) — all of their named structures belong at this boundary,
  // not just the first record found.
  const namedTargets = ownRequirementsForSystem(selectedSystemId).flatMap((item) => item.examples)

  if (scale === 'organ') {
    return (
      <section className="space-y-3">
        <Suspense fallback={<Loader label="20-Organ 3D Atlas Gallery" />}>
          <CompleteOrganAtlasStage selectedSystemId={selectedSystemId} />
        </Suspense>
        {selectedSystemId === 'integumentary-surface' && (
          <Suspense fallback={<Loader label="nipple and areola education" />}>
            <InvertedNippleVisual />
          </Suspense>
        )}
      </section>
    )
  }

  if (scale === 'tissue') {
    return (
      <section className="space-y-3">
        {selectedSystemId === 'integumentary-surface' && (
          <Suspense fallback={<Loader label="layered skin model" />}>
            <SkinLayersVisual />
          </Suspense>
        )}
        <SourceGap title={systemLabel + ' tissue microanatomy'} targets={namedTargets}>
          Panacea has reached the resolution boundary of the gross atlas. A tissue view should load only when a source-backed histology or microanatomy asset is registered for this system; the engine must not manufacture a microscopic layer by enlarging the organ mesh.
        </SourceGap>
        <Suspense fallback={<Loader label="Virtual Histology Microscope" />}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/25 bg-cyan-500/10 p-3 text-xs">
        <div>
          <div className="font-bold text-cyan-200">Real 3D WebGL Histology &amp; Cellular Specimens Available</div>
          <div className="text-slate-300">Inspect 360° PBR 3D Striated Muscle Fascicles, Columnar Epithelium with waving cilia, Neural Networks, Evans-Fung RBCs, Multipolar Neurons &amp; Mitochondria.</div>
        </div>
        <a
          href="#/fitness-hub?view=life-continuum"
          data-real-3d-histology-link="true"
          className="inline-flex min-h-11 items-center rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3.5 text-xs font-bold text-white hover:bg-cyan-500/30"
        >
          Open Real 3D Tissue &amp; Cell Stage ↗
        </a>
      </div>
      <VirtualHistologyMicroscope selectedSystemId={selectedSystemId} />
        </Suspense>
      </section>
    )
  }

  if (scale === 'cell' || scale === 'organelle') {
    return (
      <section className="space-y-3">
        <div className="rounded-2xl border border-cyan-300/15 bg-cyan-300/[.04] p-3 text-[10px] leading-relaxed text-white/48">
          <b className="text-cyan-100">Reference cellular scale · {systemLabel} context.</b> The current Cell Lab is a general reference cell and metabolic compartment model; it is not yet asserted to be the exact dominant cell type of the selected organ.
          {namedTargets.length > 0 && <NamedTargets targets={namedTargets} />}
        </div>
        <Suspense fallback={<Loader label="cellular 3D reference" />}><CellLab /></Suspense>
      </section>
    )
  }

  if (scale === 'molecule') {
    return (
      <section className="space-y-3">
        <Suspense fallback={<Loader label="molecular chemistry reference" />}>
          <MolecularChemistryStage selectedSystemId={selectedSystemId} onOpenGenome={onOpenGenome} />
        </Suspense>
        {selectedSystemId === 'respiratory' ? (
          <Suspense fallback={<Loader label="respiratory molecular vertical" />}>
            <VertikalMolekulerPanel />
          </Suspense>
        ) : null}
      </section>
    )
  }

  if (scale === 'genome') {
    return (
      <section className="space-y-3">
        <div className="rounded-2xl border border-violet-300/15 bg-violet-300/[.04] p-3 text-[10px] leading-relaxed text-white/48">
          <b className="text-violet-100">Genome reference · {systemLabel} context.</b> Atlas position never implies a person's genotype, gene expression or disease state.
        </div>
        <Suspense fallback={<Loader label="genome 3D reference" />}><AlphaGenomeAtlas /></Suspense>
      </section>
    )
  }

  return null
}
