import { useEffect, useMemo, useState } from 'react'
import OrganModel3D from '../../components/OrganModel3D'
import type { BodySystemId } from '../../lib/bodySystemSourceWave'
import { barisAsal, type OrganModel } from '../../lib/organModels'

export type OrganAtlasGroupId = 'head-ent-thyroid' | 'cardiopulmonary' | 'digestive-renal' | 'neuro-immune-endo' | 'skin-msk-repro'

export interface AtlasOrganEntry extends OrganModel {
  readonly group: OrganAtlasGroupId
  readonly bilingualLabel: string
  readonly defaultSystems: readonly BodySystemId[]
}

const GROUPS: readonly { readonly id: OrganAtlasGroupId; readonly label: string }[] = [
  { id: 'head-ent-thyroid', label: 'Head · Eye · Ear · ENT · Thyroid' },
  { id: 'cardiopulmonary', label: 'Heart · Lungs · Airway' },
  { id: 'digestive-renal', label: 'Liver · GI · Kidney · Urinary' },
  { id: 'neuro-immune-endo', label: 'Brain · Spine · Immune · Endocrine' },
  { id: 'skin-msk-repro', label: 'Skin · Ortho · Reproductive' },
]

export const COMPLETE_ATLAS_ORGANS: readonly AtlasOrganEntry[] = [
  { id: 'mata', focusKey: 'eye', label: 'Eye', bilingualLabel: 'Mata (Eye · Oculus)', scientificName: 'Oculus', accent: '#38bdf8', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/mata.glb', group: 'head-ent-thyroid', defaultSystems: ['sensory-ent'] },
  { id: 'telinga', focusKey: 'ear', label: 'Ear', bilingualLabel: 'Telinga (Ear · Auris)', scientificName: 'Auris', accent: '#f59e0b', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 21, berkas: 'atlas/telinga.glb', group: 'head-ent-thyroid', defaultSystems: [] },
  { id: 'tht', focusKey: 'tht', label: 'Nose & Throat (ENT)', bilingualLabel: 'Hidung & Tenggorok (ENT)', scientificName: 'Nasus, Pharynx & Larynx', accent: '#fb7185', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/tht.glb', group: 'head-ent-thyroid', defaultSystems: [] },
  { id: 'tiroid', focusKey: 'thyroid', label: 'Thyroid', bilingualLabel: 'Kelenjar Tiroid (Thyroid)', scientificName: 'Glandula thyroidea', accent: '#eab308', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 10, berkas: 'atlas/tiroid.glb', group: 'head-ent-thyroid', defaultSystems: ['endocrine'] },
  { id: 'jantung-ruang', focusKey: 'heart', label: 'Heart Chambers', bilingualLabel: 'Jantung (Heart · Cor)', scientificName: 'Cor', accent: '#f43f5e', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 14, berkas: 'atlas/jantung-ruang.glb', group: 'cardiopulmonary', defaultSystems: ['cardiovascular'] },
  { id: 'paru', focusKey: 'lungs', label: 'Lungs', bilingualLabel: 'Paru-paru (Lungs · Pulmo)', scientificName: 'Pulmo', accent: '#fda4af', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 13, berkas: 'atlas/paru.glb', group: 'cardiopulmonary', defaultSystems: ['respiratory'] },
  { id: 'respirasi', focusKey: 'respirasi', label: 'Trachea & Bronchi', bilingualLabel: 'Trakea & Bronkus (Airway)', scientificName: 'Trachea & Bronchi', accent: '#22d3ee', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/respirasi.glb', group: 'cardiopulmonary', defaultSystems: [] },
  { id: 'bilier', focusKey: 'liver', label: 'Liver & Biliary', bilingualLabel: 'Hati & Empedu (Liver/Biliary)', scientificName: 'Hepar & Vesica biliaris', accent: '#b45309', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 40, berkas: 'atlas/bilier.glb', group: 'digestive-renal', defaultSystems: [] },
  { id: 'gastro', focusKey: 'stomach', label: 'GI & Stomach', bilingualLabel: 'Lambung & Saluran Cerna (GI)', scientificName: 'Tractus digestorius', accent: '#f97316', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/gastro.glb', group: 'digestive-renal', defaultSystems: ['digestive'] },
  { id: 'nefrologi', focusKey: 'kidneys', label: 'Kidney', bilingualLabel: 'Ginjal (Kidney · Ren)', scientificName: 'Ren', accent: '#a855f7', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 14, berkas: 'atlas/nefrologi.glb', group: 'digestive-renal', defaultSystems: ['urinary'] },
  ...(['female', 'male'] as const).map((sex): AtlasOrganEntry => {
    const prefix = sex === 'female' ? 'VH_F' : 'VH_M'
    return {
      id: `renal-cortex-left-${sex}`, focusKey: null,
      label: `Left renal cortex (${sex} reference)`,
      bilingualLabel: sex === 'female' ? 'Korteks kiri · perempuan' : 'Korteks kiri · laki-laki',
      scientificName: 'Cortex renalis sinister', accent: '#a855f7',
      illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 2,
      berkas: `atlas/renal-cortex-left-${sex}.glb`,
      group: 'digestive-renal', defaultSystems: [],
      visibleSourceNodes: [`${prefix}_outer_cortex_of_kidney_L`, `${prefix}_renal_column_L`],
      referenceLabel: `HuBMAP HRA v1.2 · adult ${sex} reference · CC BY 4.0`,
      referenceDetails: 'Source meshes: outer renal cortex and renal column. Displayed separately from the whole-body model. No nephron geometry, no patient-specific anatomy, no clinical measurements.',
    }
  }),
  { id: 'urogenital', focusKey: 'urogenital', label: 'Urinary Tract', bilingualLabel: 'Saluran Kemih (Urinary)', scientificName: 'Systema urinarium', accent: '#c084fc', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/urogenital.glb', group: 'digestive-renal', defaultSystems: [] },
  { id: 'neurologi', focusKey: 'neurologi', label: 'Brain & Cranial Nerves', bilingualLabel: 'Otak & Saraf Kranial (Brain)', scientificName: 'Encephalon', accent: '#60a5fa', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/neurologi.glb', group: 'neuro-immune-endo', defaultSystems: ['nervous'] },
  { id: 'medula-spinalis', focusKey: 'spine', label: 'Spinal Cord', bilingualLabel: 'Medula Spinalis (Spine)', scientificName: 'Medulla spinalis', accent: '#38bdf8', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/medula-spinalis.glb', group: 'neuro-immune-endo', defaultSystems: [] },
  { id: 'imunologi', focusKey: 'imunologi', label: 'Immune & Lymphoid', bilingualLabel: 'Sistem Imun, Limpa & Limfe', scientificName: 'Systema lymphoideum', accent: '#34d399', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/imunologi.glb', group: 'neuro-immune-endo', defaultSystems: ['lymphatic-immune'] },
  { id: 'endokrin', focusKey: 'endokrin', label: 'Endocrine Glands', bilingualLabel: 'Kelenjar Endokrin (Endocrine)', scientificName: 'Glandulae endocrinae', accent: '#facc15', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/endokrin.glb', group: 'neuro-immune-endo', defaultSystems: [] },
  { id: 'kulit', focusKey: 'skin', label: 'Skin', bilingualLabel: 'Kulit (Skin · Integument)', scientificName: 'Integumentum', accent: '#fb923c', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 5, berkas: 'atlas/kulit.glb', group: 'skin-msk-repro', defaultSystems: ['integumentary-surface'] },
  { id: 'ortopedi', focusKey: 'ortopedi', label: 'Skeleton & Joints', bilingualLabel: 'Rangka & Sendi (Orthopedics)', scientificName: 'Systema skeletale', accent: '#cbd5e1', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/ortopedi.glb', group: 'skin-msk-repro', defaultSystems: ['musculoskeletal'] },
  { id: 'lutut', focusKey: 'lutut', label: 'Knee Joint', bilingualLabel: 'Sendi Lutut (Knee)', scientificName: 'Articulatio genus', accent: '#94a3b8', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/lutut.glb', group: 'skin-msk-repro', defaultSystems: [] },
  { id: 'obgin', focusKey: 'obgin', label: 'Female Pelvis', bilingualLabel: 'Reproduksi Wanita (OBGYN)', scientificName: 'Pelvis feminina', accent: '#f472b6', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 9, berkas: 'atlas/obgin.glb', group: 'skin-msk-repro', defaultSystems: ['reproductive'] },
  { id: 'prostat', focusKey: 'prostat', label: 'Male Prostate', bilingualLabel: 'Prostat & Reproduksi Pria', scientificName: 'Prostata', accent: '#2dd4bf', illustrated: false, hotspots: [], sumber: 'z-anatomy', berkas: 'atlas/prostat.glb', group: 'skin-msk-repro', defaultSystems: [] },
]

function defaultOrganForSystem(systemId: BodySystemId): AtlasOrganEntry {
  return COMPLETE_ATLAS_ORGANS.find((o) => o.defaultSystems.includes(systemId)) ?? COMPLETE_ATLAS_ORGANS[0]!
}

export default function CompleteOrganAtlasStage({ selectedSystemId }: { selectedSystemId: BodySystemId }) {
  const [selectedId, setSelectedId] = useState<string>(() => defaultOrganForSystem(selectedSystemId).id)

  useEffect(() => {
    setSelectedId(defaultOrganForSystem(selectedSystemId).id)
  }, [selectedSystemId])

  const activeOrgan = useMemo(
    () => COMPLETE_ATLAS_ORGANS.find((o) => o.id === selectedId) ?? COMPLETE_ATLAS_ORGANS[0]!,
    [selectedId],
  )
  const [activeGroup, setActiveGroup] = useState<OrganAtlasGroupId>(activeOrgan.group)

  useEffect(() => {
    setActiveGroup(activeOrgan.group)
  }, [activeOrgan.group])

  const visibleOrgans = useMemo(
    () => COMPLETE_ATLAS_ORGANS.filter((o) => o.group === activeGroup),
    [activeGroup],
  )

  return (
    <section
      data-complete-organ-atlas="v1"
      aria-label="3D anatomical reference atlas"
      className="space-y-3 rounded-2xl border border-cyan-400/25 p-3 text-white"
      style={{ backgroundColor: '#040a12' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div>
          <div className="font-mono text-xs font-black uppercase tracking-wider text-cyan-200">
            3D Anatomy Atlas · source reference models
          </div>
          <p className="mt-0.5 text-xs text-slate-300">
            {activeOrgan.bilingualLabel} · <i>{activeOrgan.scientificName}</i>
          </p>
        </div>
        <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-slate-200">
          {barisAsal(activeOrgan)}
        </span>
      </div>

      {/* Category tabs */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap" role="tablist" aria-label="Organ system groups">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="tab"
            aria-selected={activeGroup === g.id}
            onClick={() => {
              setActiveGroup(g.id)
              const first = COMPLETE_ATLAS_ORGANS.find((o) => o.group === g.id)
              if (first) setSelectedId(first.id)
            }}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3 font-mono text-xs font-bold transition ${
              activeGroup === g.id
                ? 'border-cyan-300 bg-cyan-500/20 text-white'
                : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {/* Organs within selected group */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">
        {visibleOrgans.map((organ) => (
          <button
            key={organ.id}
            type="button"
            aria-pressed={organ.id === activeOrgan.id}
            onClick={() => setSelectedId(organ.id)}
            className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-3 font-mono text-xs font-bold transition ${
              organ.id === activeOrgan.id
                ? 'border-emerald-300 bg-emerald-500/20 text-white'
                : 'border-white/15 bg-slate-900/70 text-slate-300 hover:border-cyan-400/50 hover:text-white'
            }`}
          >
            {organ.bilingualLabel}
          </button>
        ))}
      </div>

      {activeOrgan.referenceDetails && (
        <p className="text-sm text-slate-300">
          Korteks adalah bagian luar ginjal; kolom ginjal merupakan bagian korteks yang memanjang di antara piramida.
          {' '}{activeOrgan.referenceDetails}{' '}
          <a className="underline" href={`${import.meta.env.BASE_URL}atlas/CREDITS.txt`}>Sumber dan lisensi</a>
        </p>
      )}

      {/* Live 3D GLB Viewer */}
      <div className="overflow-hidden rounded-xl border border-white/10" style={{ backgroundColor: '#02060c' }}>
        <OrganModel3D organ={activeOrgan} tinggiClass="h-80" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-400">
        <span>Drag to orbit 360° · Scroll/pinch to inspect {activeOrgan.berkas}</span>
        <span>clinically_reviewed=false · educational atlas reference</span>
      </div>
    </section>
  )
}
