// Original paraphrased educational facts for multi-system reference organs and selectable
// substructures. Every PMID is verified in governance/LITERATURE_CITATION_LEDGER.json.

export interface OrganCitationRef { readonly label: string; readonly pmid: string; readonly url: string }
export interface ReferenceOrganFact {
  readonly organId: string; readonly nama: string; readonly sistem: string
  readonly lokasi: string; readonly fungsi: string; readonly caraKerja: string
  readonly skalaAtas: string; readonly skalaBawah: string; readonly batasModel: string
  readonly sourceUrl?: string
  readonly scaleDrillTarget: { readonly label: string; readonly route: '/body-exposure' | '/body-explorer'; readonly tab?: 'nefron' | 'gas-alveolar' | 'sel' | 'molekul' | 'genomik' | 'vertikal-molekuler' }
  readonly sitasi: readonly OrganCitationRef[]
}
export interface StructurePartFact {
  readonly organId?: string; readonly pattern: RegExp; readonly lokasi: string; readonly fungsi: string; readonly caraKerja: string
  readonly skalaAtas: string; readonly skalaBawah: string
}

const pm = (label: string, pmid: string): OrganCitationRef => ({ label, pmid, url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/` })

export const REFERENCE_ORGAN_FACTS: Readonly<Record<string, ReferenceOrganFact>> = {
  nefrologi: {
    organId: 'nefrologi', nama: 'Ginjal dan saluran kemih', sistem: 'Kemih',
    lokasi: 'Ginjal berada di belakang rongga perut, di kedua sisi tulang belakang.',
    fungsi: 'Membuang sisa metabolisme dan menjaga keseimbangan air serta garam.',
    caraKerja: 'Di tiap nefron, glomerulus menyaring darah. Tubulus mengambil kembali air dan zat yang masih dibutuhkan. Cairan yang tersisa menjadi urine.',
    skalaAtas: 'Sistem kemih', skalaBawah: 'Nefron dan glomerulus (penjelasan fungsi)',
    batasModel: 'Model referensi laki-laki dewasa, bukan hasil pemeriksaan pasien. Nefron tidak terlihat pada model ini.',
    scaleDrillTarget: { label: 'Nefron', route: '/body-explorer', tab: 'nefron' },
    sourceUrl: 'https://www.niddk.nih.gov/health-information/kidney-disease/kidneys-how-they-work',
    sitasi: [pm('Singh & Thomson · Renal homeostasis', '19864948')],
  },
  paru: {
    organId: 'paru', nama: 'Paru-paru', sistem: 'Pernapasan',
    lokasi: 'Di dalam dada, di kedua sisi jantung dan di atas diafragma.',
    fungsi: 'Memasukkan oksigen ke darah dan mengeluarkan karbon dioksida.',
    caraKerja: 'Udara melewati saluran yang bercabang hingga kantong kecil bernama alveolus. Oksigen menyeberang ke kapiler dan karbon dioksida bergerak ke arah sebaliknya.',
    skalaAtas: 'Sistem pernapasan', skalaBawah: 'Alveolus dan kapiler (penjelasan fungsi)',
    batasModel: 'Model referensi, bukan hasil pemeriksaan pasien. Usia dan jenis kelamin belum terverifikasi. Alveolus tidak terlihat pada model ini.',
    scaleDrillTarget: { label: 'Alveolus', route: '/body-explorer', tab: 'gas-alveolar' },
    sourceUrl: 'https://www.nhlbi.nih.gov/health/lungs/respiratory-system',
    sitasi: [pm('Hsia, Hyde & Weibel · Lung Structure', '27065169')],
  },
  'pancreas-ducts': {
    organId: 'pancreas-ducts', nama: 'Pankreas, Duktus Pankreatikus & Muara Bilier–Duodenum', sistem: 'Endokrin & Pencernaan–Hepatobilier',
    lokasi: 'Retroperitoneal abdomen atas di belakang lambung, melintang dari lengkung duodenum hingga hilus limpa.',
    fungsi: 'Menjalankan fungsi eksokrin (enzim pencernaan & bikarbonat ke duodenum) sekaligus endokrin (hormon insulin dan glukagon untuk homeostasis glukosa darah).',
    caraKerja: 'Sel asinar menyalurkan enzim melalui jejaring duktus pankreatikus menuju duodenum bersama saluran empedu, sementara pulau Langerhans melepaskan insulin langsung ke kapiler sebagai respons kenaikan glukosa.',
    skalaAtas: 'Sistem Endokrin & Pencernaan (rongga abdomen)', skalaBawah: 'Jaringan pulau Langerhans/asinus (skema) → Sel beta → Molekul insulin (PDB 3I40) → Ikatan disulfida hormon (skema kuantum)',
    batasModel: 'Model referensi laki-laki dewasa (BodyParts3D 4.0, CC BY-SA 2.1 JP, 8 struktur). Bukan anatomi pasien ini.',
    scaleDrillTarget: { label: 'Buka skala Molekul & Insulin', route: '/body-explorer', tab: 'molekul' },
    sitasi: [pm('Wilschanski & Novak — Exocrine pancreas', '23637307'), pm('Kalra et al. — Physiology, Liver & Biliary', '30571059')],
  },
  'brainstem-limbic': {
    organId: 'brainstem-limbic', nama: 'Batang Otak, Serebelum, Sistem Limbik & Poros Neuroendokrin', sistem: 'Saraf Pusat & Poros Neuroendokrin',
    lokasi: 'Fosa kranii posterior dan diensefalon sentral di dasar otak, menghubungkan hemisfer serebri dengan medula spinalis.',
    fungsi: 'Mengatur fungsi vital otomatis (napas, denyut jantung, kesadaran), koordinasi gerak (serebelum), memori dan emosi (hipokampus–amigdala), serta komando hormon pusat (hipotalamus–hipofisis–pineal).',
    caraKerja: 'Sinyal sensorik naik melalui batang otak dan talamus menuju korteks, sedangkan hipotalamus mengintegrasikan umpan balik sirkadian dan metabolik untuk mengatur sekresi hormon hipofisis (poros HPT/HPA/HPG).',
    skalaAtas: 'Sistem Saraf Pusat & Sistem Endokrin (kepala/kranium)', skalaBawah: 'Nukleus & traktus saraf (skema) → Neuron & sinapsis → Kanal ion & reseptor hormon',
    batasModel: 'Model referensi laki-laki dewasa (BodyParts3D 4.0, CC BY-SA 2.1 JP, 18 struktur). Hemisfer korteks serebri tidak dimuat; sisi belahan garis tengah diinferensi dari tanda koordinat X.',
    scaleDrillTarget: { label: 'Buka tangga skala Sel & Organel', route: '/body-explorer', tab: 'sel' },
    sitasi: [pm('Ortiga-Carvalho et al. — Hypothalamus-Pituitary-Thyroid Axis', '27347897'), pm('Gjerstad et al. — HPA Axis Feedback', '29764284'), pm('Acevedo-Rodriguez et al. — HPG Axis', '29524268')],
  },
  'intestinal-tract': {
    organId: 'intestinal-tract', nama: 'Saluran Cerna Kontinu (Esofagus, Lambung, Usus Halus & Kolon–Rektum)', sistem: 'Pencernaan',
    lokasi: 'Memanjang dari mediastinum posterior (esofagus) ke rongga abdomen dan pelvis (lambung, duodenum, jejunum, ileum, kolon, rektum).',
    fungsi: 'Menyalurkan dan mencerna makanan di lambung–duodenum, menyerap nutrien di usus halus, serta menyerap air-elektrolit dan membentuk feses di kolon dengan mempertahankan barier mukosa.',
    caraKerja: 'Gelombang peristaltik yang dikoordinasikan sistem saraf enterik mendorong kimus dari esofagus dan lambung menuju usus halus untuk absorpsi vili, lalu mukosa kolon menyeimbangkan cairan dan mikrobiota sebelum eliminasi melalui rektum.',
    skalaAtas: 'Sistem Pencernaan (toraks–abdomen–pelvis)', skalaBawah: 'Epitel barier mukosa usus (skema) → Enterosit & mitokondria EM → Transpor nutrien & ion',
    batasModel: 'Model referensi laki-laki dewasa (BodyParts3D 4.0, CC BY-SA 2.1 JP, 62 segmen). Sekum dan kolon sigmoid terpisah tidak tersedia pada paket is_a sumber.',
    scaleDrillTarget: { label: 'Buka jaringan → gen (Tissue → Gene)', route: '/body-explorer', tab: 'vertikal-molekuler' },
    sitasi: [pm('Spencer & Hu — Enteric nervous system & motility', '32152479'), pm('Neurath et al. — The intestinal barrier', '40086468')],
  },
  thymus: {
    organId: 'thymus', nama: 'Kelenjar Timus (Lobus Kiri & Kanan)', sistem: 'Imun & Limfatik Primer',
    lokasi: 'Mediastinum anterior–superior, tepat di belakang manubrium sternum dan di depan pembuluh besar jantung.',
    fungsi: 'Organ limfoid primer tempat pematangan dan seleksi limfosit T agar mampu mengenali patogen tanpa menyerang jaringan tubuh sendiri.',
    caraKerja: 'Progenitor dari sumsum tulang bermigrasi ke korteks lalu medula timus untuk menjalani seleksi positif dan negatif sebelum diedarkan melalui pembuluh limfe dan darah menuju limpa serta kelenjar getah bening.',
    skalaAtas: 'Sistem Imun & Limfatik (mediastinum)', skalaBawah: 'Lobulus timus (skema) → Makrofag & sel imun (cell-macrophage.glb, FIB-SEM) → Organel → DNA (PDB 1BNA)',
    batasModel: 'Model referensi laki-laki dewasa (BodyParts3D 4.0, CC BY-SA 2.1 JP, 2 lobus). Ukuran timus berubah drastis antara neonatus, anak, dewasa, dan lansia (involusi usia).',
    scaleDrillTarget: { label: 'Buka sel imun Makrofag FIB-SEM', route: '/body-explorer', tab: 'sel' },
    sitasi: [pm('Oliver et al. — Lymphatic vasculature in homeostasis', '32707093'), pm('Padera et al. — Lymphatic system in disease', '26863922')],
  },
  'male-reproductive': {
    organId: 'male-reproductive', nama: 'Traktus Reproduksi Internal Laki-laki', sistem: 'Reproduksi (Laki-laki)',
    lokasi: 'Rongga pelvis inferior di bawah kandung kemih (prostat & vesikula seminalis) serta skrotum (testis & epididimis).',
    fungsi: 'Menghasilkan spermatozoa dan testosteron (testis), mematangkan serta menyimpan sperma (epididimis), dan menyekresikan cairan semen (vesikula seminalis dan prostat).',
    caraKerja: 'Diatur oleh poros hipotalamus–hipofisis–gonad (GnRH → LH/FSH); sperma matang dari testis melewati epididimis lalu bercampur sekret vesikula seminalis dan prostat saat ejakulasi.',
    skalaAtas: 'Sistem Reproduksi Laki-laki (pelvis & perineum; lihat Pelvis Perempuan / obgin untuk anatomi perempuan)', skalaBawah: 'Tubulus seminiferus (skema) → Gamet & sel Leydig/Sertoli → DNA (PDB 1BNA)',
    batasModel: 'Model referensi laki-laki dewasa (BodyParts3D 4.0, CC BY-SA 2.1 JP, 8 struktur termasuk uretra). Tidak menggantikan anatomi reproduksi perempuan (tersedia terpisah pada potongan Female pelvis / HuBMAP).',
    scaleDrillTarget: { label: 'Buka Genomik & DNA', route: '/body-explorer', tab: 'genomik' },
    sitasi: [pm('Acevedo-Rodriguez et al. — HPG Axis regulation', '29524268')],
  },
  obgin: {
    organId: 'obgin', nama: 'Pelvis & Organ Reproduksi Perempuan', sistem: 'Reproduksi (Perempuan)',
    lokasi: 'Rongga pelvis minor perempuan di antara kandung kemih (anterior) dan rektum (posterior).',
    fungsi: 'Menyokong perkembangan ovum dan sekresi estrogen–progesteron (ovarium), transpor ovum/fertilisasi (tuba uterina), serta implantasi dan gestasi (uterus).',
    caraKerja: 'Siklus ovarium dan endometrium dikoordinasikan oleh umpan balik hormon GnRH, FSH, LH, estrogen, dan progesteron pada poros HPG.',
    skalaAtas: 'Sistem Reproduksi Perempuan (pelvis; model khusus Visible Human Female)', skalaBawah: 'Endometrium & folikel ovarium (skema) → Oosit → DNA (PDB 1BNA)',
    batasModel: 'Model referensi perempuan dewasa non-hamil (HuBMAP VH_Female, CC BY 4.0). Bukan anatomi kehamilan (model kehamilan masih kosong).',
    scaleDrillTarget: { label: 'Buka tangga skala Sel & DNA', route: '/body-explorer', tab: 'genomik' },
    sitasi: [pm('Acevedo-Rodriguez et al. — HPG Axis regulation', '29524268')],
  },
}

const STRUCTURE_PART_RULES: readonly StructurePartFact[] = [
  { organId: 'nefrologi', pattern: /^(left|right) renal artery$/i, lokasi: 'Arteri ginjal bercabang dari aorta di perut menuju ginjal.', fungsi: 'Membawa darah ke ginjal.', caraKerja: 'Cabang arteri yang semakin kecil mengalirkan darah ke glomerulus untuk disaring.', skalaAtas: 'Sirkulasi ginjal', skalaBawah: 'Pembuluh kecil menuju glomerulus' },
  { organId: 'paru', pattern: /^(superior|middle|inferior) lobe of (left|right) lung$/i, lokasi: 'Lobus merupakan bagian paru di rongga dada.', fungsi: 'Menampung jaringan tempat pertukaran gas.', caraKerja: 'Cabang bronkus membawa udara ke saluran yang lebih kecil hingga alveolus, tempat oksigen berpindah ke darah.', skalaAtas: 'Paru-paru', skalaBawah: 'Bronkiolus dan alveolus' },
  { pattern: /pancreatic duct/i, lokasi: 'Membentang aksial di dalam parenkim pankreas menuju ampula duodenum.', fungsi: 'Menyalurkan cairan kaya bikarbonat dan zimogen pencernaan ke duodenum.', caraKerja: 'Duktus cabang bergabung ke duktus utama sebelum bermuara bersama duktus koledokus.', skalaAtas: 'Pankreas (Endokrin & Pencernaan)', skalaBawah: 'Epitel duktus & kanal CFTR/Cl⁻–HCO₃⁻' },
  { pattern: /parenchyma of pancreas|pancreas/i, lokasi: 'Retroperitoneal abdomen atas di posterior gaster.', fungsi: 'Kompartemen eksokrin (asinus) dan endokrin (pulau Langerhans).', caraKerja: 'Mengatur sekresi enzim pencernaan serta keseimbangan insulin–glukagon.', skalaAtas: 'Sistem Endokrin & Pencernaan', skalaBawah: 'Pulau Langerhans → Sel beta → Insulin (PDB 3I40)' },
  { pattern: /gallbladder|hepatic duct|cystic duct/i, lokasi: 'Fosa kandung empedu di permukaan inferior hati dan porta hepatis.', fungsi: 'Menyimpan, memekatkan, dan menyalurkan empedu untuk emulsifikasi lemak.', caraKerja: 'Kontraksi dipicu kolesistokinin (CCK) sehingga empedu mengalir melalui duktus sistikus dan hepatikus ke duodenum.', skalaAtas: 'Sistem Hepatobilier', skalaBawah: 'Jaringan hati FIB-SEM (tissue-liver.glb)' },
  { pattern: /hypothalamus|pituitary|pineal/i, lokasi: 'Diensefalon sentral dan sela tursika di dasar tengkorak.', fungsi: 'Pusat kendali neuroendokrin, homeostasis suhu/cairan, dan ritme sirkadian.', caraKerja: 'Menghubungkan sinyal saraf menjadi sinyal hormon yang mengatur tiroid, adrenal, gonad, dan siklus tidur.', skalaAtas: 'Sistem Saraf Pusat & Endokrin', skalaBawah: 'Sel neurosekretorik → Hormon peptida/steroid' },
  { pattern: /hippocampus|amygdala/i, lokasi: 'Lobus temporalis medial (sistem limbik bilateral).', fungsi: 'Konsolidasi memori deklaratif (hipokampus) dan pemrosesan respons emosi/ancaman (amigdala).', caraKerja: 'Sirkuit trisynaptik dan plastisitas sinaptik memperkuat jejaring ingatan serta modulasi otonom.', skalaAtas: 'Sistem Saraf Pusat (Limbik)', skalaBawah: 'Neuron piramidal → Sinapsis & reseptor glutamat' },
  { pattern: /midbrain|pons|medulla oblongata|cerebellum|thalamus/i, lokasi: 'Fosa kranii posterior & diensefalon sentral.', fungsi: 'Stasiun relai sensorimotor (talamus), kendali kardiorespirasi (batang otak), dan presisi gerak (serebelum).', caraKerja: 'Mengintegrasikan jaras naik–turun saraf kranial dan serebelar dalam hitungan milidetik.', skalaAtas: 'Sistem Saraf Pusat', skalaBawah: 'Traktus mielin & sinapsis neuron' },
  { pattern: /stomach|duodenum|jejunum|ileum|colon|rectum|esophagus|appendix/i, lokasi: 'Segmen berurutan saluran gastrointestinal torako-abdomino-pelvis.', fungsi: 'Propulsi bolus, pencernaan enzimatik, penyerapan nutrien/air, dan pertahanan mukosa.', caraKerja: 'Kontraksi otot polos terkoordinasi pleksus enterik bersama vili dan barier epitel mukosa.', skalaAtas: 'Sistem Pencernaan', skalaBawah: 'Vili/mukosa usus → Enterosit → Transpor nutrien & ion' },
  { pattern: /thymus/i, lokasi: 'Mediastinum anterior–superior di belakang sternum.', fungsi: 'Pematangan dan seleksi toleransi diri limfosit T.', caraKerja: 'Sel epitel timus menyajikan antigen diri untuk menyaring timosit sebelum dilepas ke sirkulasi imun.', skalaAtas: 'Sistem Imun & Limfatik', skalaBawah: 'Lobulus timus → Makrofag FIB-SEM (cell-macrophage.glb) → DNA' },
  { pattern: /prostate|seminal vesicle|epididymis|testis|urethra/i, lokasi: 'Pelvis inferior dan skrotum (traktus reproduksi laki-laki).', fungsi: 'Spermatogenesis, steroidogenesis testosteron, maturasi sperma, dan sekresi cairan semen.', caraKerja: 'Dipacu hormon LH/FSH poros HPG untuk mendukung viabilitas dan transpor spermatozoa.', skalaAtas: 'Sistem Reproduksi Laki-laki', skalaBawah: 'Tubulus seminiferus → Gamet → DNA (PDB 1BNA)' },
]

export const factForReferenceOrgan = (organId?: string | null): ReferenceOrganFact | null => (organId ? REFERENCE_ORGAN_FACTS[organId] ?? null : null)

export function factForSelectedPart(partName: string, organId?: string | null) {
  const clean = partName.trim()
  const guided = organId === 'nefrologi' || organId === 'paru'
  const hit = clean ? STRUCTURE_PART_RULES.find((r) =>
    r.organId === (guided ? organId : undefined) && r.pattern.test(clean),
  ) : undefined
  if (guided) return hit ?? null
  const src = hit ?? factForReferenceOrgan(organId)
  return src ? { lokasi: src.lokasi, fungsi: src.fungsi, caraKerja: src.caraKerja, skalaAtas: src.skalaAtas, skalaBawah: src.skalaBawah } : null
}
