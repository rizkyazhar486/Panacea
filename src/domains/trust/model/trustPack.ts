// What we may truthfully tell a patient or a hospital about safety. Statuses are never typed here:
// they come from governance/SECURITY_CONTROL_REGISTER.json, where "enforced" needs a test or code as proof.

export interface Say { id: string; en: string }
export type ControlStatus = 'enforced' | 'partial' | 'missing'
export interface Control { id: string; name: string; status: string; tests?: string[]; evidence?: string[] }

const say = (id: string, en: string): Say => ({ id, en })

const PLAIN: Record<string, Say> = {
  'SEC-AUTH-01': say('Keluar berarti benar-benar keluar', 'Signing out really ends the session'),
  'SEC-AUTH-02': say('Kunci masuk tidak bisa dipalsukan dengan cara lama', 'Sign-in keys cannot be forged with another algorithm'),
  'SEC-AUTH-03': say('Server menolak hidup tanpa kunci rahasia', 'The server refuses to start without its secret key'),
  'SEC-AC-01': say('Setiap pintu data punya aturan siapa boleh masuk', 'Every data route has an access rule'),
  'SEC-AC-02': say('Pasien hanya bisa membuka datanya sendiri', 'Patients open only their own records'),
  'SEC-AC-03': say('Dokter hanya bisa membuka pasien yang ditanganinya', 'Doctors open only patients in their care'),
  'SEC-AC-04': say('Akses darurat wajib beralasan, terbatas waktu, dan tercatat', 'Emergency access needs a reason, expires and is logged'),
  'SEC-AC-05': say('Data satu rumah sakit terpisah dari rumah sakit lain', 'One hospital’s data is separated from another’s'),
  'SEC-AC-06': say('Pemilik platform tidak bisa membuka data pasien', 'The platform owner cannot open patient data'),
  'SEC-WEB-01': say('Situs lain tidak bisa menyamar sebagai Anda', 'Other sites cannot act in your name'),
  'SEC-WEB-02': say('Aplikasi menolak kode asing', 'The app blocks foreign code'),
  'SEC-WEB-03': say('Percobaan masuk beruntun dibatasi', 'Repeated attempts are limited'),
  'SEC-AUD-01': say('Setiap pembukaan rekam medis tercatat dan catatannya sulit diubah diam-diam', 'Every record access is logged, and edits to the log are detectable'),
  'SEC-PRIV-01': say('Data pasien tidak ikut tertulis di catatan teknis', 'Patient data stays out of technical logs'),
  'SEC-AI-01': say('Identitas disaring sebelum teks dikirim ke AI', 'Identifiers are screened before text goes to AI'),
  'SEC-AI-02': say('Nama dan nomor rekam medis tidak disertakan dalam ringkasan pasien untuk AI', 'Name and record number are left out of the patient summary for AI'),
  'SEC-DATA-01': say('Data tersimpan dalam keadaan terkunci (enkripsi)', 'Stored data is encrypted'),
  'SEC-DATA-02': say('Data punya cadangan yang sudah diuji bisa dipulihkan', 'Backups exist and restoring them is tested'),
  'SEC-DATA-03': say('Ada batas waktu berapa lama data disimpan', 'There is a limit on how long data is kept'),
  'SEC-SC-01': say('Komponen dari luar diperiksa celahnya', 'Third-party components are checked for holes'),
  'SEC-ASSURE-01': say('Diuji penyerang profesional yang independen', 'Tested by independent professional attackers'),
}

export const plainControl = (control: Control): Say => PLAIN[control.id] ?? say(control.name, control.name)

/** A status outside the three known ones counts as missing: an unknown must never look safe. */
export function controlsByStatus(controls: readonly Control[]): Record<ControlStatus, Control[]> {
  const groups: Record<ControlStatus, Control[]> = { enforced: [], partial: [], missing: [] }
  for (const control of controls) {
    const proven = (control.tests?.length ?? 0) + (control.evidence?.length ?? 0) > 0
    if (control.status === 'enforced' && proven) groups.enforced.push(control)
    else if (control.status === 'partial' || control.status === 'enforced') groups.partial.push(control)
    else groups.missing.push(control)
  }
  return groups
}

export const DATA_PATH = [
  { icon: 'person', name: say('Anda', 'You'), host: say('HP atau laptop', 'Phone or laptop'), text: say('Sebagian catatan tersimpan di perangkat Anda sendiri.', 'Some notes stay on your own device.') },
  { icon: 'phone', name: say('Aplikasi', 'App'), host: say('Cloudflare', 'Cloudflare'), text: say('Hanya tampilan. Cloudflare mengirim halaman aplikasi, bukan menyimpan rekam medis.', 'Screens only. Cloudflare delivers the app, it does not store medical records.') },
  { icon: 'shield', name: say('Penjaga', 'Gatekeeper'), host: say('Server di Render', 'Server on Render'), text: say('Memeriksa siapa Anda dan data mana yang boleh dibuka, lalu mencatat pembukaan rekam medis.', 'Checks who you are and what you may open, then logs access to medical records.') },
  { icon: 'store', name: say('Lemari data', 'Data store'), host: say('MongoDB atau berkas server', 'MongoDB or server file'), text: say('Tempat rekam medis disimpan. Hanya server yang membukanya.', 'Where records are kept. Only the server opens it.') },
  { icon: 'spark', name: say('AI', 'AI'), host: say('Anthropic atau OpenRouter', 'Anthropic or OpenRouter'), text: say('Menerima teks pertanyaan setelah disaring. Nama di kalimat bebas bisa lolos dari saringan, jadi jangan menulis nama. Di mode rumah sakit, AI luar dimatikan.', 'Gets the question after screening. Names in free text can slip through, so leave them out. Hospital mode turns outside AI off.') },
] as const

/** Work that stands between today and real patient data in a hospital, in order. */
export const NEXT_STEPS: readonly { title: Say; who: Say }[] = [
  { title: say('Pisahkan data antar rumah sakit', 'Separate data between hospitals'), who: say('Kode', 'Code') },
  { title: say('Tutup akses pemilik ke rekam medis', 'Close the owner’s access to medical records'), who: say('Kode', 'Code') },
  { title: say('Pindah dari server gratis ke server dengan jaminan layanan', 'Move from free hosting to hosting with a service guarantee'), who: say('Anda, biaya bulanan', 'You, monthly cost') },
  { title: say('Tetapkan berapa lama data disimpan dan cara menghapusnya', 'Set how long data is kept and how it is deleted'), who: say('Anda dan pengacara', 'You and a lawyer') },
  { title: say('Siapkan perjanjian pemrosesan data dengan rumah sakit', 'Prepare a data processing agreement with the hospital'), who: say('Pengacara', 'Lawyer') },
  { title: say('Tentukan fitur mana yang termasuk alat kesehatan', 'Decide which features count as a medical device'), who: say('Ahli regulasi', 'Regulatory expert') },
  { title: say('Uji serangan oleh pihak independen', 'Independent attack test'), who: say('Penguji luar, berbayar', 'Outside tester, paid') },
]

export const LAWS: readonly { name: string; text: Say; url: string }[] = [
  { name: 'UU 27/2022', text: say('Pelindungan data pribadi. Data kesehatan termasuk data yang dijaga lebih ketat.', 'Personal data protection. Health data is in the stricter class.'), url: 'https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022' },
  { name: 'Permenkes 24/2022', text: say('Rekam medis elektronik dan sambungan ke SATUSEHAT.', 'Electronic medical records and the SATUSEHAT link.'), url: 'https://peraturan.bpk.go.id/Details/245544' },
  { name: 'Kepmenkes 951/2026', text: say('Izin edar untuk software dan AI yang bertujuan medis. Fitur yang termasuk golongan ini perlu izin sebelum dijual.', 'Marketing authorization for software and AI with a medical purpose. Features in this class need it before sale.'), url: 'https://siplawfirm.id/id/publikasi/alat-kesehatan-berbasis-software-kepmenkes-951-2026' },
]

export const SOURCES: readonly { name: string; text: Say; licence: string; url: string }[] = [
  { name: 'Z-Anatomy / BodyParts3D', text: say('Tubuh 3D', '3D body'), licence: 'CC BY-SA 4.0', url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy' },
  { name: 'HuBMAP Human Reference Atlas', text: say('Atlas organ', 'Organ atlas'), licence: 'CC BY 4.0', url: 'https://humanatlas.io' },
  { name: 'OpenOrganelle', text: say('Bagian dalam sel', 'Inside the cell'), licence: 'CC BY 4.0', url: 'https://registry.opendata.aws/janelia-cosem' },
  { name: 'RCSB PDB', text: say('Bentuk molekul', 'Molecule shapes'), licence: 'CC0', url: 'https://www.rcsb.org' },
]
