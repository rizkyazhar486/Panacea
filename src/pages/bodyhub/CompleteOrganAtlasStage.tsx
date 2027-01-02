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
  { id: 'paru', focusKey: 'lungs', label: 'Lungs (Z-Anatomy archive)', bilingualLabel: 'Paru · Z-Anatomy (arsip)', scientificName: 'Pulmo', accent: '#fda4af', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 13, berkas: 'atlas/paru.glb', group: 'cardiopulmonary', defaultSystems: [] },
  { id: 'paru-hra-female', focusKey: null, label: 'Lungs & Airway Tree (HRA female reference)', bilingualLabel: 'Paru · HRA perempuan', scientificName: 'Systema respiratorium (VH_F)', accent: '#fb7185', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 75, berkas: 'atlas/paru-hra-female.glb', group: 'cardiopulmonary', defaultSystems: ['respiratory'], referenceLabel: 'HuBMAP HRA v1.4 · adult female reference · CC BY 4.0', referenceDetails: 'Visible Human Female respiratory system (VH_F_respiratory_system: lung lobes, bronchi & cartilages; 59,969 tris simplified from 297,097 tris with open boundary edges on simplified cartilage meshes; separate coordinate space from /tubuh).' },
  { id: 'trakea-hra-female', focusKey: null, label: 'Trachea (HRA female reference)', bilingualLabel: 'Trakea · HRA perempuan', scientificName: 'Trachea (VH_F)', accent: '#67e8f9', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 3, berkas: 'atlas/trakea-hra-female.glb', group: 'cardiopulmonary', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.1 · adult female reference · CC BY 4.0', referenceDetails: 'Trachea, tracheal cartilage & carina (27,720 tris; separate coordinate space).' },
  { id: 'laring-hra-female', focusKey: null, label: 'Larynx (HRA female reference)', bilingualLabel: 'Laring · HRA perempuan', scientificName: 'Larynx (VH_F)', accent: '#f9a8d4', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 11, berkas: 'atlas/laring-hra-female.glb', group: 'cardiopulmonary', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.1 · adult female reference · CC BY 4.0', referenceDetails: 'Laryngeal cartilages (17,491 tris; separate coordinate space).' },
  { id: 'respirasi', focusKey: 'respirasi', label: 'Trachea & Bronchi', bilingualLabel: 'Trakea & Bronkus (Airway)', scientificName: 'Trachea & Bronchi', accent: '#22d3ee', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/respirasi.glb', group: 'cardiopulmonary', defaultSystems: [] },
  { id: 'bilier', focusKey: 'liver', label: 'Liver & Biliary', bilingualLabel: 'Hati & Empedu (Liver/Biliary)', scientificName: 'Hepar & Vesica biliaris', accent: '#b45309', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 40, berkas: 'atlas/bilier.glb', group: 'digestive-renal', defaultSystems: [] },
  { id: 'gastro', focusKey: 'stomach', label: 'GI & Stomach', bilingualLabel: 'Lambung & Saluran Cerna (GI)', scientificName: 'Tractus digestorius', accent: '#f97316', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/gastro.glb', group: 'digestive-renal', defaultSystems: ['digestive'] },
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
  { id: 'urogenital', focusKey: 'urogenital', label: 'Urinary Tract', bilingualLabel: 'Saluran Kemih (Urinary)', scientificName: 'Systema urinarium', accent: '#c084fc', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/urogenital.glb', group: 'digestive-renal', defaultSystems: [] },
  { id: 'neurologi', focusKey: 'neurologi', label: 'Brain & Cranial Nerves', bilingualLabel: 'Otak & Saraf Kranial (Brain)', scientificName: 'Encephalon', accent: '#60a5fa', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/neurologi.glb', group: 'neuro-immune-endo', defaultSystems: ['nervous'] },
  { id: 'medula-spinalis', focusKey: 'spine', label: 'Spinal Cord', bilingualLabel: 'Medula Spinalis (Spine)', scientificName: 'Medulla spinalis', accent: '#38bdf8', illustrated: false, hotspots: [], sumber: 'hubmap', berkas: 'atlas/medula-spinalis.glb', group: 'neuro-immune-endo', defaultSystems: [] },
  { id: 'imunologi', focusKey: 'imunologi', label: 'Immune & Lymphoid', bilingualLabel: 'Sistem Imun, Limpa & Limfe', scientificName: 'Systema lymphoideum', accent: '#34d399', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/imunologi.glb', group: 'neuro-immune-endo', defaultSystems: ['lymphatic-immune'] },
  { id: 'lymph-node-male', focusKey: null, label: 'Lymph node (HRA male)', bilingualLabel: 'Kelenjar getah bening · HRA pria', scientificName: 'Nodus lymphaticus', accent: '#10b981', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 7, berkas: 'atlas/lymph-node-male.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.4 · lymph-node-male · CC BY 4.0', referenceDetails: '7 mesh compartments (+ 1 root group node Yao_lymph_node): capsule, afferent & efferent vessels, follicles, paracortex, medulla, and blood vasculature (3d-nih-m-lymph-node.glb, 18.3 × 10.7 × 13.0 mm; upstream HuBMAP metadata notes Yao_blood_vasculature labeled "Lymph vasculature" & 76 zero-length normals preserved unmodified; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'lymph-node-hra-female', focusKey: null, label: 'Lymph node (HRA female reference)', bilingualLabel: 'Kelenjar getah bening · HRA perempuan', scientificName: 'Nodus lymphaticus (Yao)', accent: '#10b981', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 8, berkas: 'atlas/lymph-node-hra-female.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.4 · adult female reference · CC BY 4.0', referenceDetails: 'HRA lymph node (39,995 tris simplified from 254,663 tris; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'thymus-hra-female', focusKey: null, label: 'Thymus (HRA female reference)', bilingualLabel: 'Timus · HRA perempuan', scientificName: 'Thymus (VH_F)', accent: '#2dd4bf', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 3, berkas: 'atlas/thymus-hra-female.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.3 · adult female reference · CC BY 4.0', referenceDetails: 'Visible Human Female thymus (3,864 tris; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'spleen-hra-female', focusKey: null, label: 'Spleen (HRA female reference)', bilingualLabel: 'Limpa · HRA perempuan', scientificName: 'Splen (VH_F)', accent: '#6ee7b7', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 6, berkas: 'atlas/spleen-hra-female.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.3 · adult female reference · CC BY 4.0', referenceDetails: 'Visible Human Female spleen (8,544 tris; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'tonsil-left-male', focusKey: null, label: 'Left palatine tonsil (HRA male)', bilingualLabel: 'Tonsil palatina kiri · HRA pria', scientificName: 'Tonsilla palatina sinistra', accent: '#2dd4bf', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 1, berkas: 'atlas/tonsil-left-male.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.2 · palatine-tonsil-male-left · CC BY 4.0', referenceDetails: 'Single reference surface mesh VH_M_palatine_tonsil_L (16.5 × 24.2 × 16.4 mm; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'sternum-female', focusKey: null, label: 'Sternum (HRA female)', bilingualLabel: 'Sternum · HRA perempuan', scientificName: 'Sternum', accent: '#94a3b8', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 1, berkas: 'atlas/sternum-female.glb', group: 'neuro-immune-endo', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.0 · sternum-female · CC BY 4.0', referenceDetails: 'Adult female bone-marrow hematopoiesis reference bone VH_F_sternum (36.7 × 105.7 × 25.2 mm; separate coordinate space from /tubuh). No patient-specific anatomy.' },
  { id: 'endokrin', focusKey: 'endokrin', label: 'Endocrine Glands', bilingualLabel: 'Kelenjar Endokrin (Endocrine)', scientificName: 'Glandulae endocrinae', accent: '#facc15', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/endokrin.glb', group: 'neuro-immune-endo', defaultSystems: [] },
  { id: 'kulit', focusKey: 'skin', label: 'Skin', bilingualLabel: 'Kulit (Skin · Integument)', scientificName: 'Integumentum', accent: '#fb923c', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 5, berkas: 'atlas/kulit.glb', group: 'skin-msk-repro', defaultSystems: ['integumentary-surface'] },
  { id: 'kulit-hra-vh-female', focusKey: null, label: 'Whole-body skin (HRA female reference)', bilingualLabel: 'Kulit utuh · HRA perempuan', scientificName: 'Integumentum commune', accent: '#f0b892', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 1, berkas: 'atlas/kulit-hra-vh-female.glb', group: 'skin-msk-repro', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.5 · adult female reference · UBERON:0002097 · CC BY 4.0', referenceDetails: 'Single anatomical surface shell VH_F_skin (DOI 10.48539/hbm453.mvpl.398; creators Kristen Browne & Heidi Schlehlein; 45,000 tris, 0 Blender template or mirrored midline nodes). No regional TA2 subdivisions or patient-specific anatomy.' },
  { id: 'ortopedi', focusKey: 'ortopedi', label: 'Skeleton & Joints', bilingualLabel: 'Rangka & Sendi (Orthopedics)', scientificName: 'Systema skeletale', accent: '#cbd5e1', illustrated: false, hotspots: [], sumber: 'bodyparts3d', berkas: 'atlas/ortopedi.glb', group: 'skin-msk-repro', defaultSystems: ['musculoskeletal'] },
  { id: 'lutut', focusKey: 'lutut', label: 'Knee Joint', bilingualLabel: 'Sendi Lutut (Knee)', scientificName: 'Articulatio genus', accent: '#94a3b8', illustrated: false, hotspots: [], sumber: 'hubmap', berkas: 'atlas/lutut.glb', group: 'skin-msk-repro', defaultSystems: [] },
  { id: 'obgin', focusKey: 'obgin', label: 'Female Pelvis', bilingualLabel: 'Reproduksi Wanita (OBGYN)', scientificName: 'Pelvis feminina', accent: '#f472b6', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 9, berkas: 'atlas/obgin.glb', group: 'skin-msk-repro', defaultSystems: ['reproductive'] },
  { id: 'uterus-hra-female', focusKey: null, label: 'Uterus (HRA female reference)', bilingualLabel: 'Uterus · HRA perempuan', scientificName: 'Uterus (VH_F)', accent: '#f472b6', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 12, berkas: 'atlas/uterus-hra-female.glb', group: 'skin-msk-repro', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.2 · adult female reference · CC BY 4.0', referenceDetails: 'Visible Human Female uterus (40,950 tris; separate coordinate space from visceral.glb).' },
  { id: 'ovary-hra-female-left', focusKey: null, label: 'Left Ovary (HRA female reference)', bilingualLabel: 'Ovarium kiri · HRA perempuan', scientificName: 'Ovarium sinistrum (VH_F)', accent: '#f472b6', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 1, berkas: 'atlas/ovary-hra-female-left.glb', group: 'skin-msk-repro', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.3 · ovary-female-left · CC BY 4.0', referenceDetails: 'Visible Human Female left ovary VH_F_left_ovary (UBERON:0002119, 12.28 × 23.95 × 10.53 mm, 214 verts / 424 tris, 9,256 B; anatomically patient-left +X; separate coordinate space from visceral.glb). No patient-specific anatomy.' },
  { id: 'ovary-hra-female-right', focusKey: null, label: 'Right Ovary (HRA female reference)', bilingualLabel: 'Ovarium kanan · HRA perempuan', scientificName: 'Ovarium dextrum (VH_F)', accent: '#f472b6', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 1, berkas: 'atlas/ovary-hra-female-right.glb', group: 'skin-msk-repro', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.3 · ovary-female-right · CC BY 4.0', referenceDetails: 'Visible Human Female right ovary VH_F_right_ovary (UBERON:0002118, 12.31 × 23.99 × 10.63 mm, 207 verts / 410 tris, 9,016 B; anatomically patient-right -X; separate coordinate space from visceral.glb). No patient-specific anatomy.' },
  { id: 'fallopian-tube-hra-female-left', focusKey: null, label: 'Left Fallopian Tube (HRA female reference)', bilingualLabel: 'Tuba fallopii kiri · HRA perempuan', scientificName: 'Tuba uterina sinistra (VH_F)', accent: '#f9a8d4', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 5, berkas: 'atlas/fallopian-tube-hra-female-left.glb', group: 'skin-msk-repro', defaultSystems: [], referenceLabel: 'HuBMAP HRA v1.2 · adult female reference · CC BY 4.0', referenceDetails: 'Visible Human Female left fallopian tube (18,281 tris; separate coordinate space).' },
  { id: 'prostat', focusKey: 'prostat', label: 'Male Prostate', bilingualLabel: 'Prostat & Reproduksi Pria', scientificName: 'Prostata', accent: '#2dd4bf', illustrated: false, hotspots: [], sumber: 'hubmap', berkas: 'atlas/prostat.glb', group: 'skin-msk-repro', defaultSystems: [] },
]

function defaultOrganForSystem(systemId: BodySystemId): AtlasOrganEntry {
  return COMPLETE_ATLAS_ORGANS.find((o) => o.defaultSystems.includes(systemId)) ?? COMPLETE_ATLAS_ORGANS[0]!
}

export default function CompleteOrganAtlasStage({ selectedSystemId }: { selectedSystemId: BodySystemId }) {
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string>(() => defaultOrganForSystem(selectedSystemId).id)

  useEffect(() => {
    setQuery('')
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
    () => {
      const term = query.trim().toLowerCase()
      return COMPLETE_ATLAS_ORGANS.filter(o => term
        ? [o.label, o.bilingualLabel, o.scientificName, o.id].join(' ').toLowerCase().includes(term)
        : o.group === activeGroup)
    },
    [activeGroup, query],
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
              setQuery('')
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

      <input type="search" aria-label="Cari organ atlas" placeholder="Cari organ · Search atlas"
        className="w-full min-h-[44px] rounded-xl border border-white/15 bg-slate-900/70 px-3 text-white"
        value={query} onChange={event => setQuery(event.target.value)} />
      {visibleOrgans.length === 0 && <p role="status">Tidak ada hasil. Model sebelumnya tetap ditampilkan.</p>}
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
          {activeOrgan.id.startsWith('renal-cortex-')
            ? 'Korteks adalah bagian luar ginjal; kolom ginjal merupakan bagian korteks yang memanjang di antara piramida. '
            : ''}
          {activeOrgan.referenceDetails}{' '}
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
