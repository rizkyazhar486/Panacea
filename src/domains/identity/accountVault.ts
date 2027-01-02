/**
 * Data pribadi di peramban ikut pemiliknya, bukan ikut peramban.
 *
 * Lebih dari seratus kunci localStorage (profil kesehatan, komposisi tubuh, keuangan, jurnal) tidak mencatat milik siapa.
 * Saat akun berganti di peramban yang sama, akun berikutnya membacanya sebagai miliknya, lalu mengirimnya ke server.
 * Di sini, tiap pergantian akun memindahkan kunci itu ke simpanan pemilik lama dan mengembalikan milik pemilik baru.
 *
 * Tolak secara bawaan: kunci yang tidak ada di daftar bawah dianggap pribadi, jadi kunci baru otomatis terlindungi.
 * Ini pemisahan antar akun, BUKAN enkripsi: orang yang memegang perangkat tetap bisa membaca penyimpanannya.
 */

export type VaultStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const VAULT_PREFIX = 'panacea.vault.v1:'
/** Dikirim saat akun baru ditahan karena data pemilik lama tidak muat disimpan terpisah. */
export const VAULT_FULL_EVENT = 'panacea:vault-full'
export const VAULT_OWNER_KEY = 'panacea.vault_owner.v1'
/** Data lama yang pemiliknya tidak dapat dipastikan. Tidak pernah diberikan ke akun mana pun tanpa pernyataan pengguna. */
const UNATTRIBUTED = '_unattributed'

/** Salinan data publik; bisa diunduh lagi, jadi dilepas lebih dulu bila penyimpanan penuh. */
const PUBLIC_CACHES = ['pmd_medical_news_last_good_v1', 'pmd-kitab-v1', 'pmd-hadis-v1', 'pmd-adzan-v1']

/**
 * Kunci dasar yang datanya sudah dipisah per akun di `<kunci>:scope_v1:<akun>`. Isinya hanya catatan lama tanpa pemilik, yang
 * sengaja dibiarkan di tempat; memindahkannya ke simpanan akun sama dengan menetapkan pemiliknya. Syarat masuk daftar ini:
 * tidak ada kode yang membaca kunci dasarnya langsung (dijaga di scripts/uji/simpanan-akun.mts).
 */
export const LEGACY_RETAINED = ['pmd_beban_v1', 'pmd_jetlag_v1'] as const

const DEVICE_KEYS: ReadonlySet<string> = new Set([
  // Identitas dan sesi (punya aturan sendiri).
  'panaceamed.session.v1', 'pmd-token', 'panacea.explicit_logout.v1', 'panacea.remembered_accounts.v1', 'panacea.passkeys.v1',
  'panacea.totp.v1', 'pmd_google_client_id_v1', 'pmd_device_guest_v1', 'panacea.deployment_profile.v1', VAULT_OWNER_KEY,
  // Basis data lokal bersama dan antrean yang tiap butirnya sudah mencatat penulisnya.
  'panaceamed.state.v3', 'pmd_antrean_klinis_v1', 'pmd_galat_klinis_v1', 'pmd_cek_harian_antre_v1',
  ...LEGACY_RETAINED,
  // Tampilan perangkat.
  'pmd-lang', 'pmd-theme', 'pmd-text-scale', 'pmd-reduced-motion', 'pmd-simple-mode', 'panacea.simpleStart.v1', 'pmd-assistive-v2',
  'pmd_fab_posisi_v1', 'pmd-aksi-fab-v1', 'pmd-home-widgets', 'pmd_baca_laju_v1', 'panacea_contact_btn_pos_v2', 'panacea_contact_btn_minimized_v1',
  'pmd-cache-maintenance-version', // stempel build di index.html, bukan data akun
  'pmd-install-dismissed', 'panacea_onboarded_v1', 'panacea_assessment_prompt_v1', 'pmd.folds', 'pmd_offline_ready_v1',
  'pmd_peringatan_penyimpanan_v1', 'panacea.render.backend', 'panacea:lightweight-mode', 'pmd-quote-seen-date',
  ...PUBLIC_CACHES,
])
/** Kunci yang namanya sudah memuat akun pemiliknya. */
const OWNED_BY_NAME = [/scope_v1:(?!anonymous$)/, /^panacea\.recovery_ledger\.v1:/, /^panacea:pnc:intent:/, /^panacea\.athletica\.pace4\.v1:/]

export function isPersonalKey(key: string): boolean {
  return !DEVICE_KEYS.has(key) && !key.startsWith(VAULT_PREFIX) && !OWNED_BY_NAME.some((pattern) => pattern.test(key))
}

const token = (owner: string) => encodeURIComponent(owner.trim().toLowerCase())
const vaultPrefix = (owner: string) => `${VAULT_PREFIX}${owner === UNATTRIBUTED ? UNATTRIBUTED : token(owner)}:`

function keys(s: VaultStorage): string[] {
  return Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => k !== null)
}

/** Pindah satu kunci. Saat penyimpanan penuh tidak ada ruang untuk dua salinan, jadi yang lama dilepas dulu lalu ditulis. */
function move(s: VaultStorage, from: string, to: string): void {
  const value = s.getItem(from)
  if (value === null) return
  try { s.setItem(to, value) } catch {
    for (const cache of PUBLIC_CACHES) s.removeItem(cache)
    s.removeItem(from)
    try { s.setItem(to, value) } catch (error) { s.setItem(from, value); throw error }
    return
  }
  s.removeItem(from)
}

function stash(s: VaultStorage, owner: string): void {
  for (const key of keys(s)) if (isPersonalKey(key)) move(s, key, vaultPrefix(owner) + key)
}

/** Kunci yang sudah terisi tidak ditimpa: isinya lebih baru daripada salinan di simpanan. */
function restore(s: VaultStorage, owner: string): void {
  const prefix = vaultPrefix(owner)
  for (const key of keys(s)) if (key.startsWith(prefix)) {
    const live = key.slice(prefix.length)
    if (s.getItem(live) === null) move(s, key, live)
    else if (owner !== UNATTRIBUTED) s.removeItem(key)
  }
}

/**
 * Jadikan `next` pemilik data pribadi di peramban ini ('' = tidak ada yang masuk).
 * Urutannya aman bila tab mati di tengah: simpan milik lama, catat pemilik baru, baru kembalikan miliknya. Pemanggilan
 * berikutnya melanjutkan dari titik mana pun. `knownEmails` hanya dipakai sekali, untuk data dari sebelum fitur ini.
 * Melempar bila milik lama tidak muat disimpan: pemanggil TIDAK boleh memasukkan akun baru. Mengembalikan true bila pemilik berganti.
 */
export function switchVaultOwner(s: VaultStorage, next: string, knownEmails: readonly string[]): boolean {
  const target = token(next)
  const recorded = s.getItem(VAULT_OWNER_KEY)
  if (recorded !== target) {
    let previous = recorded === null ? '' : decodeURIComponent(recorded)
    if (recorded === null) {
      const known = [...new Set([next, ...knownEmails].map((e) => e.trim().toLowerCase()).filter(Boolean))]
      previous = known.length === 1 ? known[0] : UNATTRIBUTED
    }
    if (previous !== UNATTRIBUTED && token(previous) === target) { s.setItem(VAULT_OWNER_KEY, target); return false }
    stash(s, previous)
    s.setItem(VAULT_OWNER_KEY, target)
  }
  restore(s, next)
  return recorded !== null && recorded !== target
}

/** Jumlah data lama tanpa pemilik yang masih disimpan terpisah. */
export function unattributedCount(s: VaultStorage): number {
  return keys(s).filter((key) => key.startsWith(vaultPrefix(UNATTRIBUTED))).length
}

/** Pengguna yang sedang masuk menyatakan data lama itu miliknya. Data yang sudah ia miliki tidak ditimpa. */
export function claimUnattributed(s: VaultStorage): void {
  if (!s.getItem(VAULT_OWNER_KEY)) return
  restore(s, UNATTRIBUTED)
}
