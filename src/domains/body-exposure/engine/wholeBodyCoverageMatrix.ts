export type CoverageStatus = '3d_terverifikasi' | 'skema' | 'kosong' | 'izin_belum_jelas'
export type ScaleTargetId = 'body' | 'tissue' | 'cell' | 'organelle' | 'molecule' | 'atom'

export interface ScalePathStep {
  readonly id: string
  readonly label: string
  readonly typicalSize: string
  readonly status: CoverageStatus
  readonly scaleTarget: ScaleTargetId | null
  readonly routeHref?: string
  readonly primaryAssets: readonly string[]
  readonly license: string
  readonly truthNote: string
}

export interface SystemCoverageRecord {
  readonly id: string
  readonly label: string
  readonly gross: CoverageStatus
  readonly organ: CoverageStatus
  readonly suborgan: CoverageStatus
  readonly tissue: CoverageStatus
  readonly cell: CoverageStatus
  readonly molecular: CoverageStatus
  readonly assets: readonly string[]
  readonly closeUpIds: readonly string[]
  readonly hormoneOrImmuneLink: string
  readonly openGap: string
}

export interface CrossScaleBridge {
  readonly id: 'hormone' | 'immune'
  readonly label: string
  readonly path: readonly string[]
  readonly routeHref: string
  readonly truthNote: string
}

export interface DemographicCoverageRecord {
  readonly id: string
  readonly label: string
  readonly sex: 'male' | 'female' | 'both' | 'unverified'
  readonly ageGroup: 'fetus' | 'pediatric' | 'adult' | 'older_adult' | 'pregnancy' | 'local_audit'
  readonly status: CoverageStatus
  readonly source: string
  readonly openGap: string
}

export const WHOLE_BODY_SCALE_PATH: readonly ScalePathStep[] = [
  { id: 'tubuh', label: 'Tubuh', typicalSize: '≈1.7 m', status: '3d_terverifikasi', scaleTarget: 'body', primaryAssets: ['anatomy/*.glb', 'bodyexposure/adult_male.*'], license: 'CC BY-SA 4.0 / ICRP 145', truthNote: 'Model anatomi rujukan seluruh tubuh, bukan pindaian pasien.' },
  { id: 'sistem', label: 'Sistem', typicalSize: '0.2–1.5 m', status: '3d_terverifikasi', scaleTarget: 'body', primaryAssets: ['anatomy/skeletal.glb', 'anatomy/cardiovascular.glb', 'anatomy/nervous.glb'], license: 'CC BY-SA 4.0', truthNote: 'Setiap sistem memakai lapisan berkas terverifikasi.' },
  { id: 'organ', label: 'Organ', typicalSize: '3–30 cm', status: '3d_terverifikasi', scaleTarget: 'body', routeHref: '#/body-explorer', primaryAssets: ['atlas/*.glb', 'organs-atlas/*.glb'], license: 'CC BY-SA 2.1 JP / CC BY 4.0', truthNote: 'Potongan organ terverifikasi; model AI Tripo tidak masuk layar rujukan.' },
  { id: 'suborgan', label: 'Suborgan & pembuluh', typicalSize: '0.5–8 cm', status: '3d_terverifikasi', scaleTarget: 'body', routeHref: '#/body-explorer', primaryAssets: ['organs-atlas/renal-vascular.glb', 'organs-atlas/hepatobiliary-tree.glb', 'organs-atlas/cerebral-arteries.glb'], license: 'CC BY-SA 2.1 JP (BP3D 4.0)', truthNote: 'Cabang segmental ginjal, bilier-portal, dan sirkulus Willis berkode FMA/FJ.' },
  { id: 'jaringan', label: 'Jaringan', typicalSize: '≈100 µm', status: '3d_terverifikasi', scaleTarget: 'tissue', primaryAssets: ['scale/tissue-liver.glb', 'bodyexposure/module_tissue_lymph_node.*'], license: 'CC BY 4.0', truthNote: 'Sampel FIB-SEM nyata (OpenOrganelle mouse liver), ditautkan secara semantik.' },
  { id: 'sel', label: 'Sel', typicalSize: '≈20 µm', status: '3d_terverifikasi', scaleTarget: 'cell', primaryAssets: ['scale/cell-macrophage.glb'], license: 'CC BY 4.0', truthNote: 'Makrofag FIB-SEM nyata; beberapa jenis sel spesialisasi masih skema.' },
  { id: 'organel', label: 'Organel', typicalSize: '≈1 µm', status: '3d_terverifikasi', scaleTarget: 'organelle', primaryAssets: ['scale/mitochondrion.glb'], license: 'CC BY 4.0', truthNote: 'Jejaring mitokondria OpenOrganelle tersegmentasi ML.' },
  { id: 'dna_rna_molekul', label: 'DNA/RNA & molekul', typicalSize: '1–7 nm', status: '3d_terverifikasi', scaleTarget: 'molecule', primaryAssets: ['scale/dna-1bna.json', 'scale/insulin-3i40.json', 'scale/hemoglobin-4hhb.json', 'molecules/cortisol.sdf'], license: 'CC0 1.0 (wwPDB / PubChem)', truthNote: 'Koordinat kristalografi PDB & konformer 3D SDF deterministik.' },
  { id: 'unsur_ion', label: 'Unsur & ion', typicalSize: '≈0.1 nm', status: '3d_terverifikasi', scaleTarget: 'atom', routeHref: '#/fitness-hub?view=body-exposure&domain=quantum-element', primaryAssets: ['scale/elements.json'], license: 'CC0 / IUPAC reference', truthNote: 'Skala bola-dan-ikatan CPK serta 18 unsur biologis utama.' },
  { id: 'skema_kuantum', label: 'Skema kuantum', typicalSize: '<0.05 nm', status: 'skema', scaleTarget: null, routeHref: '#/fitness-hub?view=body-exposure&domain=quantum-element', primaryAssets: ['pages/bodyhub/QuantumElementStage.tsx'], license: 'Textbook orbital approximation', truthNote: 'Representasi ilmiah |ψ(r,θ,φ)|² hidrogenik (skema edukasi, BUKAN rekaman pasien).' },
]

export const WHOLE_BODY_SYSTEM_COVERAGE: readonly SystemCoverageRecord[] = [
  { id: 'skeletal', label: 'Rangka', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/skeletal.glb', 'atlas/ortopedi.glb', 'organs-atlas/dentition.glb'], closeUpIds: ['ortopedi', 'dentition'], hormoneOrImmuneLink: 'PTH & Ca²⁺/PO₄³⁻ homeostasis tulang; sumsum tulang hemopoietik', openGap: 'Tulangan tangan perempuan HF Belum terpisah (not_separable)' },
  { id: 'muscular', label: 'Otot', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/muscular.glb', 'scale/actin-1atn.json'], closeUpIds: ['lutut'], hormoneOrImmuneLink: 'Sinyal insulin GLUT4, kortisol, dan mikrokalsium Ca²⁺ aktin-miosin', openGap: 'Sarkomer 3D spesifik otot polos/jantung masih memakai aktin 1ATN & skema' },
  { id: 'nervous', label: 'Saraf', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/nervous.glb', 'atlas/neurologi.glb', 'organs-atlas/cerebral-arteries.glb', 'organs-atlas/orbital-nerves.glb'], closeUpIds: ['neurologi', 'medula-spinalis', 'cerebral-arteries', 'orbital-nerves'], hormoneOrImmuneLink: 'Poros hipotalamus-hipofisis + neurotransmiter dopamine/GABA/glutamat/epinephrine', openGap: 'Sinaps ultrastruktur & mikroglia spesifik manusia belum beraset FIB-SEM' },
  { id: 'cardiovascular', label: 'Kardiovaskular', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/cardiovascular.glb', 'cardio/cardio.glb', 'atlas/jantung-ruang.glb'], closeUpIds: ['jantung-ruang', 'cerebral-arteries'], hormoneOrImmuneLink: 'RAAS ginjal-adrenal, epinefrin, serta oksigenasi hemoglobin 4HHB', openGap: 'Gerak katup/miokard 4D tervalidasi cine-MRI tertahan verifikasi lisensi ACDC' },
  { id: 'respiratory', label: 'Pernapasan', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['atlas/paru.glb', 'atlas/respirasi.glb', 'organs-atlas/larynx.glb'], closeUpIds: ['paru', 'respirasi', 'larynx'], hormoneOrImmuneLink: 'Makrofag alveolar & jalur bronkodilasi adrenergik/histamin', openGap: 'Alveolus EM berresolusi sub-mikron & surfaktan molekuler 3D masih skema' },
  { id: 'digestive', label: 'Pencernaan & hepatobilier', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: '3d_terverifikasi', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/visceral.glb', 'atlas/bilier.glb', 'organs-atlas/hepatobiliary-tree.glb', 'scale/tissue-liver.glb'], closeUpIds: ['bilier', 'hepatobiliary-tree', 'stomach', 'gallbladder'], hormoneOrImmuneLink: 'Insulin-glukagon portal, jaringan limfoid mukosa usus (GALT)', openGap: 'Vilus usus 3D mikroanatomi belum punya GLB terkurasi khusus manusia' },
  { id: 'urinary', label: 'Kemih', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['atlas/nefrologi.glb', 'organs-atlas/renal-vascular.glb', 'organs-atlas/bladder.glb'], closeUpIds: ['renal-vascular', 'nefrologi', 'bladder'], hormoneOrImmuneLink: 'RAAS renin-aldosteron, ADH/vasopresin, dan eritropoietin ginjal', openGap: 'Nefron ultrastruktur GLB nyata masih direpresentasikan model nefron matematis' },
  { id: 'endocrine', label: 'Endokrin', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['atlas/endokrin.glb', 'atlas/tiroid.glb', 'organs-atlas/endocrine-axis.glb', 'scale/insulin-3i40.json', 'molecules/cortisol.sdf'], closeUpIds: ['endocrine-axis', 'tiroid', 'adrenal', 'pituitary'], hormoneOrImmuneLink: 'Poros HPA, tiroid, insulin-3I40 & steroid (kortisol/estradiol) lintas organ', openGap: 'Tiroid penuh laki-laki dewasa di master Z-Anatomy tidak memisahkan paratiroid mikro' },
  { id: 'blood', label: 'Darah', gross: '3d_terverifikasi', organ: 'skema', suborgan: 'skema', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/cardiovascular.glb', 'scale/hemoglobin-4hhb.json', 'pages/bodyhub/CellularImmunology3DViewport.tsx'], closeUpIds: ['jantung-ruang'], hormoneOrImmuneLink: 'Karier hormon plasma, eritrosit biconcave & leukosit imun sirkulasi', openGap: 'Sel darah belum punya GLB mikroskopi elektron OpenOrganelle khusus eritrosit' },
  { id: 'lymphatic-immune', label: 'Imun & limfe', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: '3d_terverifikasi', cell: '3d_terverifikasi', molecular: '3d_terverifikasi', assets: ['anatomy/lymphoid.glb', 'atlas/imunologi.glb', 'organs-atlas/thymus-spleen.glb', 'scale/cell-macrophage.glb'], closeUpIds: ['thymus-spleen', 'imunologi'], hormoneOrImmuneLink: 'Timus + limpa + kelenjar limfe → makrofag 3D → histamin/sitokin & DNA 1BNA', openGap: 'Duktus torasikus & pembuluh kapiler limfe mikro tidak ada di ekspor sumber' },
  { id: 'integumentary', label: 'Kulit', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: 'skema', tissue: 'skema', cell: 'skema', molecular: 'skema', assets: ['anatomy/surface.glb', 'atlas/kulit.glb'], closeUpIds: ['kulit', 'payudara'], hormoneOrImmuneLink: 'Sel Langerhans epidermis, fotolisis vitamin D, & termoregulasi kelenjar keringat', openGap: 'Lapisan epidermis/dermis rinci mengandalkan model visual edukasi + potongan kulit 5-bagian' },
  { id: 'reproductive', label: 'Reproduksi', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['atlas/obgin.glb', 'atlas/prostat.glb', 'organs-atlas/testis.glb', 'molecules/estradiol.sdf'], closeUpIds: ['obgin', 'prostat', 'testis'], hormoneOrImmuneLink: 'Poros HPG, estradiol.sdf, toleransi imun plasenta-maternal', openGap: 'Kehamilan maternal+janin belum punya dataset sumber terbuka (kosong)' },
  { id: 'sensory', label: 'Indera', gross: '3d_terverifikasi', organ: '3d_terverifikasi', suborgan: '3d_terverifikasi', tissue: 'skema', cell: 'skema', molecular: '3d_terverifikasi', assets: ['anatomy/sensory.glb', 'atlas/mata.glb', 'atlas/telinga.glb', 'organs-atlas/orbital-nerves.glb'], closeUpIds: ['eye', 'telinga', 'orbital-nerves', 'nasal-septum'], hormoneOrImmuneLink: 'Mikroglia retina, refleks saraf kranial II-V-VIII & lakrimal', openGap: 'Osikula telinga tengah & sel rambut koklea hanya tersedia di atlas sumber terpisah/skema' },
]

export const CROSS_SCALE_BRIDGES: readonly CrossScaleBridge[] = [
  { id: 'hormone', label: 'Hormon lintas skala', path: ['Poros endokrin (BP3D)', 'Hipofisis & Adrenal', 'Pankreas + Insulin 3I40 / Kortisol SDF', 'Reseptor & transduksi sel', 'Ikatan H/C/N/O/Zn²⁺', 'Orbital kuantum |ψ|² (skema)'], routeHref: '#/fitness-hub?view=body-exposure&domain=quantum-element', truthNote: 'Menghubungkan anatomi poros endokrin ke struktur kristal PDB/SDF nyata; simulasi kuantum bersifat edukatif.' },
  { id: 'immune', label: 'Imun lintas skala', path: ['Timus & Limpa (BP3D)', 'Kelenjar limfe (tissue)', 'Makrofag FIB-SEM (OpenOrganelle)', 'Mitokondria ATP & DNA 1BNA', 'Histamin SDF & Ca²⁺/Zn²⁺', 'Orbital kuantum |ψ|² (skema)'], routeHref: '#/body-exposure', truthNote: 'Aset mikroskopi elektron nyata berasal dari sel makrofag & hati rujukan, bukan jaringan pasien.' },
]

export const DEMOGRAPHIC_VARIATION_COVERAGE: readonly DemographicCoverageRecord[] = [
  { id: 'adult_male', label: 'Laki-laki dewasa', sex: 'male', ageGroup: 'adult', status: '3d_terverifikasi', source: 'Z-Anatomy & BodyParts3D 4.0 (3.877 struktur) + ICRP 145 (93)', openGap: 'Tidak mewakili variasi anatomi perempuan atau anak; tidak dipakai diam-diam sebagai pengganti.' },
  { id: 'adult_female', label: 'Perempuan dewasa', sex: 'female', ageGroup: 'adult', status: '3d_terverifikasi', source: 'HuBMAP VH_Female (841 struktur) + ICRP 145 (93) + Denver CT (190)', openGap: 'Parsial: tulang tangan belum terpisah & lengan bawah kanan proksimal terpotong di blok CT sumber.' },
  { id: 'fetus', label: 'Janin (25–28 minggu)', sex: 'both', ageGroup: 'fetus', status: '3d_terverifikasi', source: 'SVRTK Fetal MRI Atlas (14 organ, CC0 1.0)', openGap: 'Hanya 14 organ viseral; rangka, kulit, otak, jantung, dan usus belum tersedia (kosong).' },
  { id: 'pediatric_icrp156', label: 'Anak (0, 1, 5, 10, 15 thn L/P)', sex: 'both', ageGroup: 'pediatric', status: '3d_terverifikasi', source: 'ICRP Pub 156 mesh-type phantoms (neonatus–remaja L/P)', openGap: 'Fantom referensi CT dosimetri; detail otot/saraf halus lebih sedikit dibanding atlas dewasa.' },
  { id: 'toddler_2_3', label: 'Balita (2–3 tahun)', sex: 'both', ageGroup: 'pediatric', status: 'kosong', source: 'Belum ada sumber terbuka terkurasi', openGap: 'Skala paksa dari dewasa atau anak 5 tahun DILARANG agar anatomi saluran napas/tulang tidak palsu.' },
  { id: 'pregnancy', label: 'Kehamilan (maternal + janin)', sex: 'female', ageGroup: 'pregnancy', status: 'kosong', source: 'Menunggu rilis publik fantom ICRP ibu hamil', openGap: 'Belum ada model maternal+plasenta+janin berlisensi terbuka di repositori.' },
  { id: 'older_adult', label: 'Lansia (72 thn L & 73 thn P)', sex: 'both', ageGroup: 'older_adult', status: '3d_terverifikasi', source: 'Segmentasi CT dua donor (leher sampai paha atas)', openGap: 'Parsial: tanpa otak, ekstremitas distal, dan kulit.' },
  { id: 'local_unverified_ai', label: 'Folder lokal Downloads (Tripo / FBX)', sex: 'unverified', ageGroup: 'local_audit', status: 'izin_belum_jelas', source: 'Downloads/Panaceamed Resources/*.glb (tidak diunggah)', openGap: 'Lisensi komersial/AI belum terverifikasi dan geometri tidak berstandar FMA -> dikecualikan dari runtime.' },
]

export function summarizeCoverageMatrix() {
  const counts: Record<CoverageStatus, number> = { '3d_terverifikasi': 0, skema: 0, kosong: 0, izin_belum_jelas: 0 }
  for (const s of WHOLE_BODY_SCALE_PATH) counts[s.status] += 1
  for (const d of DEMOGRAPHIC_VARIATION_COVERAGE) counts[d.status] += 1
  return {
    totalSystems: WHOLE_BODY_SYSTEM_COVERAGE.length,
    totalScaleSteps: WHOLE_BODY_SCALE_PATH.length,
    totalDemographics: DEMOGRAPHIC_VARIATION_COVERAGE.length,
    verifiedSystems: WHOLE_BODY_SYSTEM_COVERAGE.filter((s) => s.gross === '3d_terverifikasi').length,
    counts,
  }
}
