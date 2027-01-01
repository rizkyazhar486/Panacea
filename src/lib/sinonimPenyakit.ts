// ─────────────────────────────────────────────────────────────────────────────
// Kata yang DIKETIK ORANG berbanding nama resmi pada daftar SKDI.
//
// CACAT YANG MELAHIRKAN BERKAS INI. Pemakai mengetik "Gout" pada Daftar
// Penyakit dan memperoleh "Tidak ada hasil". Dua sebab yang berbeda:
//
//   1. GOUT MEMANG TIDAK ADA di daftar — itu kekurangan data, dan sudah
//      ditambahkan ke skdiDiseaseList.ts.
//
//   2. Sebagian besar sisanya ADA tetapi dengan ejaan atau istilah lain.
//      Daftar SKDI memakai 'Migren', 'Pterigium', 'Lepra', 'Apendisitis',
//      'Infark serebral', 'Fibrilasi atrial'; yang diketik orang — dan yang
//      dipakai di rekap ujian serta di catatan stasiun — adalah 'Migrain',
//      'Pterygium', 'Kusta', 'Appendisitis', 'Stroke', 'Atrial fibrilasi'.
//      Pencariannya hanya mencocokkan huruf, sehingga tidak satu pun ketemu.
//
// Bagi yang mencari, keduanya terasa sama: penyakitnya seolah tidak ada di
// aplikasi ini. Dan justru pada penyakit yang PALING SERING dicari — stroke,
// appendisitis, gout — kegagalan itu paling merusak kepercayaan.
//
// MENGAPA TABEL, BUKAN PENCOCOKAN LONGGAR. Pencocokan longgar pernah
// menautkan 'Transient Ischemic Attack' ke 'Transient tics disorder'. Pada
// halaman pencarian, kekeliruan semacam itu berarti seseorang membuka penyakit
// yang salah tanpa menyadarinya. Tabel ini kecil dan tiap barisnya dapat
// diperiksa dengan mata.
//
// ARAHNYA: kata yang diketik  ->  kata yang harus ikut dicocokkan.
// ─────────────────────────────────────────────────────────────────────────────

export const SINONIM_PENYAKIT: Record<string, string[]> = {
  // Ejaan Indonesia berbanding ejaan Inggris
  migrain: ['migren'],
  migraine: ['migren'],
  pterygium: ['pterigium'],
  appendisitis: ['apendisitis'],
  apendisitis: ['apendisitis'],
  'usus buntu': ['apendisitis'],
  kolesistitis: ['kolesistitis'],
  hemoroid: ['hemoroid', 'wasir'],
  wasir: ['hemoroid'],

  // Nama umum berbanding nama resmi
  kusta: ['lepra'],
  'morbus hansen': ['lepra'],
  lepra: ['lepra'],
  stroke: ['infark serebral', 'hematom intraserebral', 'perdarahan subarakhnoid'],
  'stroke iskemik': ['infark serebral'],
  'stroke hemoragik': ['hematom intraserebral', 'perdarahan subarakhnoid'],
  'atrial fibrilasi': ['fibrilasi atrial'],
  'fibrilasi atrium': ['fibrilasi atrial'],
  af: ['fibrilasi atrial'],
  'fibrilasi ventrikel': ['fibrilasi ventrikular'],
  vf: ['fibrilasi ventrikular'],
  ves: ['ekstrasistol', 'ventrikular'],
  ppok: ['emfisema paru', 'bronkitis'],
  copd: ['emfisema paru'],
  hnp: ['hernia nukleus pulposus'],
  'low back pain': ['hernia nukleus pulposus', 'nyeri punggung'],
  lbp: ['hernia nukleus pulposus'],
  tbc: ['tuberkulosis'],
  tb: ['tuberkulosis'],
  'kencing manis': ['diabetes'],
  'darah tinggi': ['hipertensi'],
  'sakit kuning': ['hepatitis'],
  cacar: ['varisela'],
  campak: ['morbili', 'campak'],
  gondongan: ['parotitis'],
  'demam berdarah': ['dengue'],
  dbd: ['dengue'],
  tipes: ['tifoid'],
  tifus: ['tifoid'],
  ispa: ['infeksi saluran napas'],
  isk: ['infeksi saluran kemih'],

  // Yang dipakai rekap ujian
  gout: ['gout', 'pirai'],
  pirai: ['gout'],
  'asam urat': ['gout'],
  kandidiasis: ['kandidiasis', 'kandidosis'],
  kandidosis: ['kandidiasis'],
  candidiasis: ['kandidiasis'],
  scabies: ['skabies'],
  skabies: ['skabies'],
  'creeping eruption': ['larva migrans'],
  clm: ['larva migrans'],

  /*
   * Nama SKDI yang berupa DAFTAR DALAM KURUNG. Beberapa entri resmi menyebut
   * beberapa penyakit sekaligus — 'Hernia (inguinalis, femoralis, skrotalis)
   * reponibilis, irreponibilis', 'Kelainan jantung kongenital (Ventricular
   * Septal Defect, ...)'. Yang diketik orang adalah salah satu isi kurungnya,
   * 'hernia inguinalis' atau 'VSD', dan itu BUKAN potongan huruf yang berurutan
   * dari nama resminya, sehingga pencariannya gagal walaupun entrinya ada.
   */
  'hernia inguinalis': ['hernia (inguinalis'],
  'hernia femoralis': ['hernia (inguinalis'],
  'hernia skrotalis': ['hernia (inguinalis'],
  'hernia inkarserata': ['strangulata, inkarserata'],
  'hernia strangulata': ['strangulata, inkarserata'],
  vsd: ['kelainan jantung kongenital'],
  asd: ['kelainan jantung kongenital'],
  pda: ['kelainan jantung kongenital'],
  tof: ['kelainan jantung kongenital'],
  'tetralogy of fallot': ['kelainan jantung kongenital'],
  'tetralogi fallot': ['kelainan jantung kongenital'],
  'penyakit jantung bawaan': ['kelainan jantung kongenital'],
  pjb: ['kelainan jantung kongenital'],
  endokarditis: ['radang pada dinding jantung'],
  miokarditis: ['radang pada dinding jantung'],
  perikarditis: ['radang pada dinding jantung'],
  'mitral stenosis': ['penyakit katup jantung'],
  'mitral regurgitasi': ['penyakit katup jantung'],
  'aortic stenosis': ['penyakit katup jantung'],
  'stenosis mitral': ['penyakit katup jantung'],
  'penyakit katup': ['penyakit katup jantung'],
  gonore: ['sindrom duh'],
  'gonorrhea': ['sindrom duh'],
  'duh tubuh': ['sindrom duh'],
  keputihan: ['sindrom duh', 'vaginitis', 'vulvitis'],
  uretritis: ['sindrom duh', 'uretritis'],
  skoliosis: ['kelainan bentuk tulang belakang'],
  kifosis: ['kelainan bentuk tulang belakang'],
  lordosis: ['kelainan bentuk tulang belakang'],
  'club foot': ['malformasi kongenital (genovarum'],
  'pes planus': ['malformasi kongenital (genovarum'],
  'flat foot': ['malformasi kongenital (genovarum'],
  'kaki datar': ['malformasi kongenital (genovarum'],
  genuvalgum: ['malformasi kongenital (genovarum'],
  genuvarum: ['malformasi kongenital (genovarum'],
  hemofilia: ['gangguan pembekuan darah'],
  'von willebrand': ['gangguan pembekuan darah'],
  mioma: ['adenomiosis, mioma'],
  'mioma uteri': ['adenomiosis, mioma'],
  adenomiosis: ['adenomiosis, mioma'],
  dispareunia: ['sexual pain disorder'],
  vaginismus: ['sexual pain disorder'],
  'henti jantung': ['cardiorespiratory arrest'],
  'cardiac arrest': ['cardiorespiratory arrest'],
  rjp: ['cardiorespiratory arrest'],

  /*
   * EJAAN YANG DIPAKAI KATALOG RESEP DAN KLINIK SEHARI-HARI.
   *
   * Diambil dari memeriksa satu katalog resep klinik berisi 259 kondisi
   * terhadap isi aplikasi: 229 di antaranya SUDAH ADA, dan hampir seluruh
   * sisanya ternyata ada juga — hanya ditulis dengan ejaan lain. Yang
   * mengetik 'gonorhea', 'pyelonefritis', 'dry eyes', atau 'dementia' —
   * dan itu cara orang klinik menuliskannya — memperoleh 'Tidak ada hasil'
   * padahal entrinya ada. Ini cacat yang sama persis dengan yang dulu
   * membuat pencarian 'Gout' gagal.
   */
  gonorhea: ['gonore'],
  gonorrhoea: ['gonore'],
  'kencing nanah': ['gonore', 'sindrom duh'],
  pyelonefritis: ['pielonefritis'],
  pyelonephritis: ['pielonefritis'],
  prostattitis: ['prostatitis'],
  urethritis: ['uretritis'],
  urolithiasis: ['batu saluran kemih'],
  urethrolithiasis: ['batu saluran kemih', 'ureterolitiasis'],
  ureterolithiasis: ['ureterolitiasis'],
  vesikulolitiasis: ['vesikolitiasis'],
  vesicolithiasis: ['vesikolitiasis'],
  nefrolitiasis: ['batu saluran kemih'],
  hematothorax: ['haematothorax'],
  hemothorax: ['haematothorax'],
  /*
   * SASARANNYA HARUS ADA DI skdiDiseaseList.ts, bukan sekadar ada di catatan.
   * Halaman Daftar Penyakit dibangun dari daftar itu; menunjuk kata yang hanya
   * muncul di dalam catatan membuat padanannya benar secara medis tetapi tetap
   * mengembalikan 'Tidak ada hasil'. Dua baris di bawah ini semula keliru
   * begitu, dan ketahuan hanya karena diperiksa di peramban.
   */
  rhinosinusitis: ['sinusitis'],
  rinosinusitis: ['sinusitis'],
  rhinitis: ['rinitis'],
  dementia: ['demensia'],
  alzheimier: ['alzheimer'],
  'dry eyes': ['mata kering', 'kerato-konjungtivitis sicca'],
  'dry eye': ['mata kering'],
  'mata kering': ['kerato-konjungtivitis sicca'],
  dakrioadenitis: ['dakrioadenitis'],
  'meniskus tears': ['lesi meniskus'],
  'meniscus tear': ['lesi meniskus'],
  'trauma genu': ['trauma sendi', 'lesi meniskus'],
  vulvoganitis: ['vulvovaginitis', 'vulvitis'],
  vulvovaginitis: ['vulvitis', 'vaginitis'],
  disentriform: ['disentri'],
  /*
   * Neuralgia pascaherpes TIDAK berdiri sendiri di daftar SKDI — ia penyulit
   * herpes zoster, dan di situlah pembahasannya. SENGAJA TIDAK dipetakan ke
   * 'neuralgia' begitu saja: satu-satunya neuralgia di daftar adalah neuralgia
   * TRIGEMINAL, penyakit yang sama sekali lain. Pencocokan longgar semacam itu
   * pernah menautkan 'Transient Ischemic Attack' ke 'Transient tics disorder'.
   */
  'neuralgia pascaherpetika': ['herpes zoster'],
  'neuralgia pascaherpes': ['herpes zoster'],
  'post herpetic neuralgia': ['herpes zoster'],
  'vulnus laceratum': ['luka', 'vulnus'],
  'ankle sprain': ['sprain', 'trauma sendi'],

  /*
   * EJAAN YANG DIPAKAI REKAP UJIAN OSCE.
   *
   * Tabel ini kini dipakai DUA halaman: Daftar Penyakit dan Stasiun OSCE.
   * Keduanya dahulu hanya mencocokkan huruf, dan keduanya gagal dengan cara
   * yang sama — 'SLE' tidak menemukan 'Systemic Lupus Erythematosus',
   * 'Pneumotoraks' tidak menemukan 'Spontaneous pneumothorax'. Rekap ditulis
   * oleh peserta ujian yang berganti tiap periode selama sepuluh tahun, dengan
   * ejaan campur Indonesia dan Inggris, sehingga di halaman itulah kegagalan
   * ini paling sering terjadi.
   *
   * SASARANNYA SENGAJA DIPILIH YANG BERLAKU DI KEDUA TEMPAT bila mungkin.
   * 'sle' menunjuk 'lupus eritematosus sistemik' (nama di daftar SKDI) DAN
   * 'systemic lupus' (nama di rekap), supaya satu baris menolong keduanya.
   */
  sle: ['lupus eritematosus sistemik', 'systemic lupus'],
  lupus: ['lupus eritematosus sistemik', 'systemic lupus'],
  pneumotoraks: ['pneumothorax'],
  hematotoraks: ['haematothorax', 'hemothorax'],
  'ketoasidosis diabetik': ['kad'],
  ketoasidosis: ['kad'],
  bppv: ['bppv', 'vertigo posisi'],
  'vertigo posisi': ['bppv'],
  tth: ['tension type headache', 'nyeri kepala tegang'],
  'nyeri kepala tegang': ['tension type headache'],
  'sakit kepala tegang': ['tension type headache'],
  ptsd: ['post traumatic stress', 'stres pascatrauma'],
  'stres pascatrauma': ['post traumatic stress'],
  kds: ['kejang demam'],
  oma: ['otitis media akut'],
  'otitis media akut': ['oma'],
  omsk: ['otitis media supuratif kronik'],
  ome: ['otitis media efusi'],
  svt: ['supraventricular', 'supraventrikular takikardia'],
  'takikardia supraventrikular': ['supraventricular', 'svt'],
  'blok av': ['av block', 'atrioventricular block'],
  'av block': ['blok av'],
  bradikardia: ['bradiaritmia', 'av block'],
  'batuk rejan': ['pertusis'],
  'batuk seratus hari': ['pertusis'],
  'kaki gajah': ['filariasis'],
  elefantiasis: ['filariasis'],
  'sindrom metabolik': ['sindroma metabolik'],
  'sindroma metabolik': ['sindrom metabolik'],
  dislipidemi: ['dislipidemia'],
  'kolesterol tinggi': ['dislipidemia', 'hiperkolesterolemia'],
  'batu empedu': ['kolelitiasis', 'kolelithiasis'],
  cholelithiasis: ['kolelitiasis'],
  cholecystitis: ['kolesistitis'],
  bv: ['bakterial vaginosis', 'vaginosis'],
  'vaginosis bakterialis': ['bakterial vaginosis', 'bv'],
  'puting lecet': ['cracked nipple'],
  'radang payudara': ['mastitis'],
  'kurap': ['tinea'],
  'kadas': ['tinea'],
  'panu': ['pitiriasis versikolor', 'versicolor'],
  'tinea korporis': ['tinea corporis'],
  'tinea corporis': ['tinea korporis'],
  'eksim': ['dermatitis'],
  'ketombe': ['dermatitis seboroik'],
  'cacar ular': ['herpes zoster'],
  'dompo': ['herpes zoster'],
  'sinusitis maksilaris': ['sinusitis maxilaris', 'rhinosinusitis'],
  'sinusitis maxilaris': ['sinusitis maksilaris'],
  'radang amandel': ['tonsilitis'],
  amandel: ['tonsilitis'],
  'mimisan': ['epistaksis'],
  'kotoran telinga': ['serumen'],
  'congek': ['otitis media'],
  cts: ['carpal tunnel'],
  'terowongan karpal': ['carpal tunnel'],
  gnaps: ['glomerulonefritis'],
  pid: ['pelvic inflammatory'],
  'radang panggul': ['pelvic inflammatory', 'pid'],

  // English names: the app is in English, the disease list in Indonesian.
  hypertension: ['hipertensi'],
  'high blood pressure': ['hipertensi'],
  'heart failure': ['gagal jantung'],
  'heart attack': ['infark miokard'],
  'myocardial infarction': ['infark miokard'],
  'atrial fibrillation': ['fibrilasi atrial'],
  'ventricular fibrillation': ['fibrilasi ventrikular'],
  cardiomyopathy: ['kardiomiopati'],
  'deep vein thrombosis': ['trombosis vena dalam'],
  'pulmonary embolism': ['emboli paru'],
  'pulmonary edema': ['edema paru'],
  'pleural effusion': ['efusi pleura'],
  asthma: ['asma'],
  tuberculosis: ['tuberkulosis'],
  emphysema: ['emfisema'],
  bronchitis: ['bronkitis'],
  'lung cancer': ['karsinoma paru'],
  epilepsy: ['epilepsi'],
  schizophrenia: ['skizofrenia'],
  depression: ['depresi'],
  'multiple sclerosis': ['sklerosis multipel'],
  'myasthenia gravis': ['miastenia gravis'],
  'subarachnoid hemorrhage': ['perdarahan subarakhnoid'],
  appendicitis: ['apendisitis'],
  gallstones: ['litiasis'],
  pancreatitis: ['pankreatitis'],
  cirrhosis: ['sirosis'],
  'liver failure': ['gagal hepar'],
  hemorrhoids: ['hemoroid'],
  'food poisoning': ['keracunan makanan'],
  'colon cancer': ['karsinoma kolon'],
  'peptic ulcer': ['ulkus (gaster'],
  'urinary tract infection': ['infeksi saluran kemih'],
  'chronic kidney disease': ['penyakit ginjal kronik'],
  glomerulonephritis: ['glomerulonefritis'],
  'prostate cancer': ['karsinoma prostat'],
  'type 1 diabetes': ['diabetes melitus tipe 1'],
  'type 2 diabetes': ['diabetes melitus tipe 2'],
  'diabetic ketoacidosis': ['ketoasidosis diabetikum'],
  hypoglycemia: ['hipoglikemia'],
  hyperthyroidism: ['hipertiroid', 'tirotoksikosis'],
  hypothyroidism: ['hipotiroid'],
  obesity: ['obesitas'],
  'metabolic syndrome': ['sindrom metabolik'],
  'rheumatoid arthritis': ['artritis reumatoid'],
  osteomyelitis: ['osteomielitis'],
  leprosy: ['lepra'],
  chickenpox: ['varisela'],
  measles: ['morbili'],
  syphilis: ['sifilis'],
  lice: ['pedikulosis'],
  ringworm: ['tinea'],
  toxoplasmosis: ['toksoplasmosis'],
  polio: ['poliomielitis'],
  anaphylaxis: ['anafilaktik'],
  malnutrition: ['malnutrisi'],
  preeclampsia: ['preeklampsia', 'preeklamsia'],
  'ectopic pregnancy': ['kehamilan ektopik'],
  typhoid: ['tifoid'],
  'kidney stone': ['kolik renal', 'urolitiasis', 'nefrolitiasis', 'batu ginjal', 'batu saluran kemih'],
  'kidney stones': ['kolik renal', 'urolitiasis', 'nefrolitiasis', 'batu ginjal', 'batu saluran kemih'],
  // End of English names

  'inverted nipple': ['kelainan puting'],
  'cracked nipple': ['kelainan puting'],
}

/**
 * Kata tambahan yang harus ikut dicocokkan untuk sebuah ketikan.
 *
 * Mengembalikan larik KOSONG bila tidak ada padanan — dan itu benar; pencarian
 * lalu berjalan seperti biasa, bukan melebar ke penyakit lain.
 */
export function sinonimUntuk(ketikan: string): string[] {
  const q = ketikan.toLowerCase().trim()
  if (!q) return []
  const keluar = new Set<string>()
  for (const [kata, padanan] of Object.entries(SINONIM_PENYAKIT)) {
    if (q === kata || mengandungKata(q, kata)) padanan.forEach((p) => keluar.add(p))
  }
  return [...keluar]
}

/**
 * Names that the person is still typing: "hypert" already leads where "hypertension" leads. Only from the start of a name,
 * from four letters, and never once the typed text is itself a full name.
 */
export function sinonimSedangDiketik(ketikan: string): string[] {
  const q = ketikan.toLowerCase().trimStart()
  if (q.trim().length < 4 || q.trim() in SINONIM_PENYAKIT) return []
  return [...new Set(Object.entries(SINONIM_PENYAKIT).flatMap(([kata, padanan]) => (kata.startsWith(q) ? padanan : [])))]
}

/**
 * Apakah `q` mengandung `kata` SEBAGAI KATA UTUH, bukan sekadar potongan huruf.
 *
 * CACAT YANG MELAHIRKAN FUNGSI INI. Pencocokannya semula `q.includes(kata)` —
 * potongan huruf di mana saja. Padanan berupa singkatan pendek membuatnya
 * meledak: 'oma' terkandung di dalam glaukOMA, lipOMA, melanOMA, kondilOMA,
 * trakOMA, dan sindrOMA nefrotik; 'ome' di dalam glOMErulonefritis; 'pid' di
 * dalam ePIDidimitis; dan 'af' — yang sudah ada di tabel ini sejak awal — di
 * dalam AFasia. Akibatnya yang mencari 'glaukoma akut' ikut memperoleh otitis
 * media akut, dan yang mencari 'afasia' memperoleh fibrilasi atrial.
 *
 * Ini persis kesalahan yang sudah berkali-kali terjadi di sini: pencocokan
 * longgar yang menautkan penyakit yang keliru. Batas kata menyelesaikannya
 * tanpa mengorbankan satu pun padanan yang sah — 'AF', 'SVT', dan 'OMA' tetap
 * ketemu bila memang itu yang diketik.
 */
function mengandungKata(q: string, kata: string): boolean {
  let dari = 0
  for (;;) {
    const i = q.indexOf(kata, dari)
    if (i < 0) return false
    const sebelum = i === 0 ? '' : q[i - 1]
    const sesudah = q[i + kata.length] ?? ''
    if (!/[a-z0-9]/.test(sebelum) && !/[a-z0-9]/.test(sesudah)) return true
    dari = i + 1
  }
}

export default SINONIM_PENYAKIT
