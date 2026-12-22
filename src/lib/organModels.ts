// ─────────────────────────────────────────────────────────────────────────────
// Tampilan ORGAN TUNGGAL beresolusi tinggi, terpisah dari figur tubuh utuh.
//
// ASAL DAN SIFATNYA, dan ini harus dibaca sebelum memakainya.
//
// Berkas .glb di /public/organs/ berasal dari repositori anatomy milik pemilik
// aplikasi ini (thebuggeddev/anatomy), dipakai atas izinnya. Modelnya DIBUAT
// DENGAN AI (pembangkit 3D Tripo — tiap berkas berisi satu mesh bernama
// "tripo_node_<uuid>"), BUKAN diturunkan dari data tubuh manusia nyata seperti
// BodyParts3D yang dipakai figur utuh.
//
// Akibatnya ada dua, dan keduanya dinyatakan di layar, bukan disembunyikan:
//   1. Bentuknya adalah PENDEKATAN yang menyerupai organ, bukan geometri yang
//      terverifikasi. Ia bagus untuk mengenali rupa dan letak umum; ia bukan
//      rujukan untuk hal yang bergantung pada bentuk persisnya.
//   2. Tiap berkas hanya SATU mesh tanpa sub-struktur bernama, jadi menyentuh
//      permukaannya tidak bisa mengenali bagian tertentu seperti pada figur
//      utuh. Karena itu bagiannya ditandai dengan TITIK BERKOORDINAT (hotspot)
//      yang diletakkan manual, dan tiap titik membawa istilah Terminologia
//      Anatomica-nya sebagai identitas baku lintas bahasa.
//
// Figur tubuh utuh TETAP memakai BodyParts3D. Yang ini pelengkap untuk melihat
// satu organ dari dekat, bukan penggantinya.
// ─────────────────────────────────────────────────────────────────────────────

export interface OrganHotspot {
  id: string
  /** Istilah Terminologia Anatomica — identitas baku, tidak diterjemahkan. */
  ta: string
  position: [number, number, number]
  color: string
}

export interface OrganModel {
  /** id di repo sumber, sekaligus nama berkas .glb dan folder gambarnya. */
  id: string
  /** key ORGAN_FOCUS yang sepadan, kalau ada — penghubung ke berkas organ. */
  focusKey: string | null
  label: string
  /** Nama Latin, sengaja sama di semua bahasa. */
  scientificName: string
  accent: string
  hotspots: OrganHotspot[]
  /** Punya ilustrasi /organs/<id>/*.webp (organ, location, microscopic, compare). */
  illustrated: boolean
  /**
   * Dari mana geometrinya datang. 'ai' = model bangkitan Tripo di /organs/;
   * 'bodyparts3d' = potongan BodyParts3D; 'z-anatomy' dan 'hubmap' adalah
   * modul atlas yang sudah dikemas di /atlas/. Bedanya dinyatakan di layar.
   */
  sumber?: 'ai' | 'bodyparts3d' | 'z-anatomy' | 'hubmap'
  /** Jumlah mesh bernama di dalam berkas. */
  jumlahBagian?: number
  /** Jalur di bawah public/, bila berkasnya bukan organs-atlas/<id>.glb. */
  berkas?: string
  /** Optional exact source-node allowlist for a standalone regional view. */
  visibleSourceNodes?: readonly string[]
  referenceLabel?: string
  referenceDetails?: string
}

/** Folder publik tempat berkas .glb organ ini berada. */
export function folderModel(m: OrganModel): string {
  return m.sumber === 'bodyparts3d' && !m.berkas ? 'organs-atlas' : 'organs'
}

/** Jalur berkas yang benar-benar dimuat. Modul atlas tidak boleh jatuh ke folder AI. */
export function jalurModel(m: OrganModel): string {
  return m.berkas ?? `${folderModel(m)}/${m.id}.glb`
}

import { ORGAN_ATLAS } from './organAtlas.gen'

export const ORGAN_MODELS: OrganModel[] = [
  {
    id: 'heart',
    focusKey: 'heart',
    label: 'Heart',
    scientificName: 'Cor',
    accent: '#ee7c6a',
    illustrated: true,
    hotspots: [
      { id: 'aorta', ta: 'Aorta', position: [-0.35, 1.65, 0.55], color: '#ee7c6a' },
      { id: 'left-atrium', ta: 'Atrium sinistrum', position: [0.82, 0.65, 0.5], color: '#f2a33b' },
      { id: 'right-atrium', ta: 'Atrium dextrum', position: [-0.9, 0.35, 0.55], color: '#6393d8' },
      { id: 'left-ventricle', ta: 'Ventriculus sinister', position: [0.7, -0.75, 0.65], color: '#f2a33b' },
      { id: 'right-ventricle', ta: 'Ventriculus dexter', position: [-0.65, -0.68, 0.66], color: '#ee7c6a' },
      { id: 'mitral', ta: 'Valva atrioventricularis sinistra', position: [0.18, -1.35, 0.48], color: '#d89bc4' },
    ],
  },
  {
    id: 'brain',
    focusKey: 'brain',
    label: 'Brain',
    scientificName: 'Encephalon',
    accent: '#c58696',
    illustrated: true,
    hotspots: [
      { id: 'frontal', ta: 'Lobus frontalis', position: [-0.7, 0.65, 0.8], color: '#ee7c6a' },
      { id: 'parietal', ta: 'Lobus parietalis', position: [0.15, 1.1, 0.65], color: '#f2a33b' },
      { id: 'temporal', ta: 'Lobus temporalis', position: [0.75, -0.1, 0.82], color: '#6393d8' },
      { id: 'cerebellum', ta: 'Cerebellum', position: [0.72, -0.9, 0.55], color: '#d89bc4' },
    ],
  },
  {
    id: 'lungs',
    focusKey: 'lungs',
    label: 'Lungs',
    scientificName: 'Pulmones',
    accent: '#dd8f8b',
    illustrated: true,
    hotspots: [
      { id: 'trachea', ta: 'Trachea', position: [0.0, 1.6, 0.2], color: '#6393d8' },
      { id: 'right-lung', ta: 'Pulmo dexter', position: [-1.2, 0.1, 0.7], color: '#ee7c6a' },
      { id: 'left-lung', ta: 'Pulmo sinister', position: [1.2, 0.1, 0.7], color: '#f2a33b' },
      { id: 'bronchus', ta: 'Bronchus principalis', position: [-0.03, 0.3, 0.35], color: '#d89bc4' },
      { id: 'base', ta: 'Basis pulmonis', position: [-1.14, -1.2, 1.0], color: '#7fa88a' },
    ],
  },
  {
    id: 'liver',
    focusKey: 'liver',
    label: 'Liver',
    scientificName: 'Hepar',
    accent: '#b86858',
    illustrated: true,
    hotspots: [
      { id: 'right-lobe', ta: 'Lobus hepatis dexter', position: [-0.75, 0.35, 0.75], color: '#ee7c6a' },
      { id: 'left-lobe', ta: 'Lobus hepatis sinister', position: [0.85, 0.25, 0.75], color: '#f2a33b' },
      { id: 'portal', ta: 'Vena portae hepatis', position: [0.1, -0.3, 0.82], color: '#6393d8' },
    ],
  },
  {
    id: 'kidneys',
    focusKey: 'kidneys',
    label: 'Kidneys',
    scientificName: 'Renes',
    accent: '#c96963',
    illustrated: true,
    hotspots: [
      { id: 'cortex', ta: 'Cortex renalis', position: [-0.9, 0.55, 0.7], color: '#ee7c6a' },
      { id: 'medulla', ta: 'Medulla renalis', position: [0.85, 0.2, 0.7], color: '#f2a33b' },
      { id: 'ureter', ta: 'Ureter', position: [0.4, -1.1, 0.5], color: '#6393d8' },
    ],
  },
  {
    id: 'eyeball',
    focusKey: 'eye',
    label: 'Eyeball',
    scientificName: 'Oculus',
    accent: '#7294b9',
    illustrated: true,
    hotspots: [
      { id: 'cornea', ta: 'Cornea', position: [-0.94, 0.05, 1.47], color: '#6393d8' },
      { id: 'iris', ta: 'Iris', position: [-1.22, -0.53, 1.15], color: '#f2a33b' },
      { id: 'optic', ta: 'Nervus opticus', position: [1.61, -0.18, 0.54], color: '#d89bc4' },
    ],
  },
  {
    id: 'intestine',
    focusKey: 'small-intestine',
    label: 'Intestine',
    scientificName: 'Intestinum',
    accent: '#d78b77',
    illustrated: true,
    hotspots: [
      { id: 'duodenum', ta: 'Duodenum', position: [0.6, 0.8, 0.75], color: '#f2a33b' },
      { id: 'jejunum', ta: 'Jejunum', position: [-0.45, 0.1, 0.82], color: '#ee7c6a' },
      { id: 'colon', ta: 'Colon', position: [0.75, -0.55, 0.72], color: '#6393d8' },
    ],
  },
  {
    id: 'pancreas',
    focusKey: 'pancreas',
    label: 'Pancreas',
    scientificName: 'Pancreas',
    accent: '#c69a5e',
    illustrated: true,
    hotspots: [
      { id: 'head', ta: 'Caput pancreatis', position: [-1.32, -0.36, 0.55], color: '#ee7c6a' },
      { id: 'body', ta: 'Corpus pancreatis', position: [0.05, 0.25, 0.45], color: '#f2a33b' },
      { id: 'tail', ta: 'Cauda pancreatis', position: [1.55, 0.3, 0.35], color: '#6393d8' },
      { id: 'duct', ta: 'Ductus pancreaticus', position: [-0.61, 0.39, 0.5], color: '#d89bc4' },
    ],
  },
  {
    id: 'skin',
    // Ditautkan belakangan: saat pemetaan ini dibuat, sasaran organ "skin"
    // belum ada, sehingga berkas skin.glb (5,8 MB) sudah tersalin tapi tidak
    // pernah bisa dijangkau siapa pun. Sasarannya ditambahkan bersama kelainan
    // bawaan kulit, dan tautannya sempat tertinggal.
    focusKey: 'skin',
    label: 'Skin',
    scientificName: 'Integumentum',
    accent: '#c99277',
    illustrated: true,
    hotspots: [
      { id: 'epidermis', ta: 'Epidermis', position: [-0.05, 0.88, 1.4], color: '#ee7c6a' },
      { id: 'dermis', ta: 'Dermis', position: [0.29, 0.05, 1.4], color: '#f2a33b' },
      { id: 'hypodermis', ta: 'Tela subcutanea', position: [-0.39, -1.15, 1.4], color: '#6393d8' },
      { id: 'follicle', ta: 'Folliculus pili', position: [0.89, -0.44, 1.4], color: '#d89bc4' },
    ],
  },
]

/**
 * Potongan rujukan saja. Model bangkitan AI tidak masuk layar pertama.
 * `kunci` boleh id berkas atau focusKey organ.
 */
export function modelRujukan(kunci: string): OrganModel | undefined {
  if (!kunci.trim()) return undefined
  return daftarModelRujukan().find((m) => m.focusKey === kunci || m.id === kunci)
}

const UTAMA: OrganModel[] = [
  { id: 'jantung-ruang', focusKey: 'heart', label: 'Heart', scientificName: 'Cor', accent: '#ee7c6a', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 14, berkas: 'atlas/jantung-ruang.glb' },
  { id: 'paru', focusKey: 'lungs', label: 'Lungs', scientificName: 'Pulmo', accent: '#d98a8a', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 13, berkas: 'atlas/paru.glb' },
  { id: 'bilier', focusKey: 'liver', label: 'Liver & biliary', scientificName: 'Hepar', accent: '#8d4a3a', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 40, berkas: 'atlas/bilier.glb' },
  { id: 'nefrologi', focusKey: 'kidneys', label: 'Kidney & urinary tract', scientificName: 'Ren', accent: '#b08fbf', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 14, berkas: 'atlas/nefrologi.glb' },
  { id: 'tiroid', focusKey: 'thyroid', label: 'Thyroid', scientificName: 'Glandula thyroidea', accent: '#d9a441', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 10, berkas: 'atlas/tiroid.glb' },
  { id: 'telinga', focusKey: 'ear', label: 'Ear', scientificName: 'Auris', accent: '#c99277', illustrated: false, hotspots: [], sumber: 'z-anatomy', jumlahBagian: 21, berkas: 'atlas/telinga.glb' },
  { id: 'kulit', focusKey: 'skin', label: 'Skin', scientificName: 'Integumentum', accent: '#c99277', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 5, berkas: 'atlas/kulit.glb' },
  { id: 'payudara', focusKey: 'breast', label: 'Breast', scientificName: 'Mamma', accent: '#c58f9a', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 16, berkas: 'atlas/payudara.glb' },
  { id: 'obgin', focusKey: 'obgin', label: 'Female pelvis', scientificName: 'Pelvis feminina', accent: '#c58f9a', illustrated: false, hotspots: [], sumber: 'hubmap', jumlahBagian: 9, berkas: 'atlas/obgin.glb' },
]

export const BP3D_DIRECT_SA_IDS = new Set([
  'dentition',
  'orbital-nerves',
  'pancreas-ducts',
  'brainstem-limbic',
  'intestinal-tract',
  'thymus',
  'male-reproductive',
])

const DAFTAR_MODEL_RUJUKAN: OrganModel[] = (() => {
  const sudah = new Set(UTAMA.map((m) => m.focusKey))
  return [
    ...UTAMA,
    {
      id: 'pancreas-ducts', focusKey: 'pancreas', label: 'Pankreas', scientificName: 'Pancreas · Ductus pancreaticus',
      accent: '#d8b46e', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 8,
    },
    {
      id: 'brainstem-limbic', focusKey: null, label: 'Batang otak', scientificName: 'Truncus encephali · Cerebellum · Diencephalon',
      accent: '#9a78c2', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 18,
    },
    {
      id: 'intestinal-tract', focusKey: 'small-intestine', label: 'Usus', scientificName: 'Tractus gastrointestinalis',
      accent: '#d78b77', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 62,
    },
    {
      id: 'thymus', focusKey: null, label: 'Timus', scientificName: 'Thymus',
      accent: '#d8b58a', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 2,
    },
    {
      id: 'male-reproductive', focusKey: null, label: 'Prostat–testis', scientificName: 'Organa genitalia masculina interna',
      accent: '#c58f9a', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 8,
    },
    {
      id: 'dentition', focusKey: null, label: 'Gigi & gusi', scientificName: 'Dentes et gingiva',
      accent: '#da9086', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 30,
    },
    {
      id: 'orbital-nerves', focusKey: null, label: 'Saraf orbita', scientificName: 'Nervus ophthalmicus · Ganglion ciliare',
      accent: '#54dbdf', illustrated: false, hotspots: [], sumber: 'bodyparts3d', jumlahBagian: 28,
    },
    ...ORGAN_ATLAS.filter((m) => m.sumber === 'bodyparts3d' && !sudah.has(m.focusKey)),
  ]
})()

/** Setiap potongan rujukan yang boleh ditampilkan sebagai organ dari dekat. */
export function daftarModelRujukan(): OrganModel[] {
  return DAFTAR_MODEL_RUJUKAN
}

export function modelForFocus(focusKey: string): OrganModel | undefined {
  return modelRujukan(focusKey) ?? ORGAN_MODELS.find((m) => m.focusKey === focusKey)
}

/** Satu baris di layar pertama. Lisensi lengkap ada di catatanModel dan di bagian sumber. */
export function barisAsal(m: OrganModel): string {
  if (BP3D_DIRECT_SA_IDS.has(m.id)) return 'Model referensi · laki-laki dewasa · BodyParts3D 4.0 · CC BY-SA 2.1 JP'
  const n = m.jumlahBagian
  const hitung = n == null ? '' : `${n} structures · `
  if (m.referenceLabel) return hitung + m.referenceLabel
  if (m.sumber === 'z-anatomy') return `${hitung}Z-Anatomy · not this person · revision unpinned`
  if (m.sumber === 'hubmap') return `${hitung}Visible Human female · not this person · revision unpinned`
  if (m.sumber === 'bodyparts3d') return `${hitung}BodyParts3D · not this person · revision unpinned`
  return 'Shape approximation · not verified anatomy'
}

/** Satu kalimat asal, sesuai berkas yang benar-benar dimuat. */
export function catatanModel(m: OrganModel): string {
  if (BP3D_DIRECT_SA_IDS.has(m.id)) return 'Model referensi · laki-laki dewasa · BodyParts3D 4.0 · CC BY-SA 2.1 JP'
  const n = m.jumlahBagian
  const hitung = n == null ? '' : n === 1 ? 'One named structure. ' : `${n} named structures. `
  if (m.referenceDetails) return hitung + m.referenceDetails
  const batas = 'It is not this person’s anatomy, and the source revision of the cut is not pinned.'
  if (m.sumber === 'z-anatomy') {
    return `${hitung}Reference cut from Z-Anatomy (CC BY-SA 4.0), the same family as the full-body figure. ${batas}`
  }
  if (m.sumber === 'hubmap') {
    const organ = m.id === 'obgin'
      ? 'female pelvis'
      : m.id === 'payudara'
        ? 'female breast'
        : m.id === 'jantung-ruang'
          ? 'female heart'
          : m.id === 'bilier'
            ? 'female liver, biliary tree and pancreas'
            : 'female reference'
    const tambahan = m.id === 'obgin'
      ? ' The male BodyParts3D figure does not include these organs.'
      : m.id === 'payudara'
        ? ' The male BodyParts3D figure does not include this organ.'
        : ''
    return `${hitung}Reference cut from the HuBMAP Visible Human ${organ} (CC BY 4.0). ${batas}${tambahan}`
  }
  if (m.sumber === 'bodyparts3d') {
    return `${hitung}Reference cut from BodyParts3D 4.0 (CC BY 4.0). ${batas}`
  }
  return 'AI-generated shape approximation (Tripo). It is not verified anatomy. The full-body figure uses reference anatomy.'
}

/** Model bangkitan AI saja — dipakai untuk mencari ilustrasi /organs/<id>/. */
export function modelIlustrasi(focusKey: string): OrganModel | undefined {
  return ORGAN_MODELS.find((m) => m.focusKey === focusKey && m.illustrated)
}

/** Empat ilustrasi yang tersedia per organ, sesuai isi foldernya. */
export const ILUSTRASI = [
  { key: 'organ', label: 'The organ' },
  { key: 'location', label: 'Where it sits' },
  { key: 'microscopic', label: 'Under the microscope' },
  { key: 'compare', label: 'Size comparison' },
] as const
