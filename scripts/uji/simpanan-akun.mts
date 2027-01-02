// Data pribadi di peramban tidak boleh terbaca akun berikutnya, dan tidak boleh hilang bagi pemiliknya.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { claimUnattributed, isPersonalKey, LEGACY_RETAINED, switchVaultOwner, unattributedCount, VAULT_OWNER_KEY, type VaultStorage } from '../../src/domains/identity/accountVault.ts'

const A = 'ayu@example.test', B = 'budi@example.test'
function toko(isi: Record<string, string> = {}, batas = Infinity): VaultStorage & { isi: Map<string, string>; matiSetelah: (n: number) => void } {
  const m = new Map(Object.entries(isi)); let sisa = Infinity
  const ukuran = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0)
  const langkah = () => { if (sisa-- <= 0) throw new Error('tab mati') }
  return {
    isi: m, matiSetelah: (n) => { sisa = n }, get length() { return m.size }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => { langkah(); m.delete(k) },
    setItem: (k, v) => { langkah(); const lama = m.get(k); m.set(k, v); if (ukuran() > batas) { if (lama === undefined) m.delete(k); else m.set(k, lama); throw new Error('QuotaExceededError') } },
  }
}
const terlihat = (s: { isi: Map<string, string> }) => Object.fromEntries([...s.isi].filter(([k]) => isPersonalKey(k)).sort())
const milikA = { pmd_health_profile: '{"weightKg":91}', pm_bodycomp_v1: '{"vo2":33}', pmd_finance_tx_v1: '[1]' }

// A -> B -> A: B tidak melihat apa pun milik A; A mendapatkan semuanya kembali; milik B juga tetap terpisah.
{ const s = toko({ ...milikA, 'pmd-theme': 'dark' })
  switchVaultOwner(s, A, [A]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()), 'satu akun: data lama tetap di tempat')
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {}, 'akun B melihat data akun A')
  assert.equal(s.getItem('pmd-theme'), 'dark', 'tampilan perangkat ikut hilang')
  s.setItem('pmd_health_profile', '{"weightKg":60}')
  switchVaultOwner(s, A, [A, B]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()))
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), { pmd_health_profile: '{"weightKg":60}' }) }

// Keluar: data tidak tertinggal untuk orang berikutnya; masuk lagi mengembalikannya. Huruf besar email bukan akun lain.
{ const s = toko(milikA); switchVaultOwner(s, A, [A]); switchVaultOwner(s, '', [A]); assert.deepEqual(terlihat(s), {})
  switchVaultOwner(s, ' AYU@example.test', [A]); assert.equal(s.getItem('pm_bodycomp_v1'), milikA.pm_bodycomp_v1) }

// Yang ditulis saat tidak ada akun masuk tidak menjadi milik akun yang masuk berikutnya.
{ const s = toko(); switchVaultOwner(s, '', []); s.setItem('pmd_gratitude_v1', 'tamu'); switchVaultOwner(s, A, []); assert.deepEqual(terlihat(s), {}) }

// Peningkatan dari versi lama. Satu akun yang diketahui: miliknya. Lebih dari satu, atau tidak ada: tidak ditebak.
{ const keluar = toko(milikA); switchVaultOwner(keluar, '', [A]); assert.deepEqual(terlihat(keluar), {})
  switchVaultOwner(keluar, A, [A]); assert.equal(keluar.getItem('pmd_health_profile'), milikA.pmd_health_profile)
  for (const dikenal of [[A, B], []]) {
    const s = toko(milikA); switchVaultOwner(s, dikenal.length ? B : '', dikenal)
    assert.deepEqual(terlihat(s), {}, 'data ambigu diberikan ke akun yang sedang masuk'); assert.equal(unattributedCount(s), 3)
  }
  const s = toko(milikA); switchVaultOwner(s, B, [A, B]); s.setItem('pmd_health_profile', 'baru')
  claimUnattributed(s)
  assert.deepEqual([s.getItem('pmd_health_profile'), s.getItem('pm_bodycomp_v1')], ['baru', milikA.pm_bodycomp_v1], 'klaim menimpa data yang lebih baru')
  assert.equal(unattributedCount(s), 1, 'salinan yang bertabrakan harus tetap disimpan, bukan dibuang')
  // Tanpa akun yang masuk, tidak ada yang bisa mengklaim.
  const t = toko(milikA); switchVaultOwner(t, '', [A, B]); claimUnattributed(t); assert.deepEqual(terlihat(t), {}) }

// Tab mati di titik mana pun: pergantian berikutnya selesai, tidak ada yang hilang, dan B tidak pernah melihat milik A.
for (let n = 0; n < 12; n++) {
  const s = toko(milikA); switchVaultOwner(s, A, [A])
  s.matiSetelah(n); try { switchVaultOwner(s, B, [A, B]) } catch { /* tab mati */ } s.matiSetelah(Infinity)
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {}, `mati setelah ${n} langkah: bocor ke B`)
  s.matiSetelah(n); try { switchVaultOwner(s, A, [A, B]) } catch { /* tab mati */ } s.matiSetelah(Infinity)
  switchVaultOwner(s, A, [A, B]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()), `mati setelah ${n} langkah: data A hilang`)
}

// Penyimpanan hampir penuh: hanya ada ruang untuk satu salinan.
{ const besar = 'x'.repeat(4000); const s = toko({ pmd_health_profile: besar   , 'pmd-kitab-v1': 'y'.repeat(100) }, 4240); switchVaultOwner(s, A, [A])
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {}); switchVaultOwner(s, A, [A, B]); assert.equal(s.getItem('pmd_health_profile'), besar) }
// Benar-benar tidak muat: gagal dengan galat, tanpa membuang data dan tanpa mencatat pemilik baru.
{ const besar = 'x'.repeat(4000); const s = toko({ pmd_health_profile: besar }, 4080); switchVaultOwner(s, A, [A])
  assert.throws(() => switchVaultOwner(s, B, [A, B]), /Quota/); assert.equal(s.getItem('pmd_health_profile'), besar); assert.equal(s.getItem(VAULT_OWNER_KEY), encodeURIComponent(A)) }

// Tolak secara bawaan: kunci baru dianggap pribadi. Kunci yang namanya memuat pemilik tetap di tempat, kecuali "anonymous".
for (const k of ['pmd_fitur_baru_v9', 'apa_saja', 'pmd_lab_scope_v1:anonymous', 'pmd_vitals_v1', 'pm_athlete_profile', 'panacea:mental-safety-plan:v1', 'pmd_owner_customers_v1']) assert.equal(isPersonalKey(k), true, k)
for (const k of [...LEGACY_RETAINED, 'pmd-cache-maintenance-version', 'pmd-home-widgets', 'pmd-token', 'pmd-lang', 'panaceamed.state.v3', 'pmd_lab_scope_v1:%5B%22u%22%5D', 'pmd_workouts_v1:scope_v1:x', VAULT_OWNER_KEY]) assert.equal(isPersonalKey(k), false, k)

// Terpasang di semua pintu pergantian akun.
const store = readFileSync('src/lib/store.tsx', 'utf8')
assert.equal([...store.matchAll(/pindahPemilikData\(/g)].length, 4, 'load, login dan logout harus memindahkan pemilik data')
assert.match(store, /if \(!pindahPemilikData\(account\)\) \{\n\s+setAuthToken\(null\)[\s\S]{0,120}return\n/, 'akun baru tetap masuk walau data pemilik lama tidak bisa dipisahkan')
// Kunci lama yang dibiarkan di tempat hanya aman bila tidak ada yang membacanya sebagai data akun yang sedang masuk.
for (const f of readdirSync(new URL('../../src/', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x))) {
  const isi = readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8')
  for (const k of LEGACY_RETAINED) assert.ok(!new RegExp(`localStorage\\.\\w+\\(\\s*['"\`]${k}['"\`]`).test(isi), `${f} mengakses ${k} langsung`)
}
console.log('simpanan-akun: data pribadi peramban ikut pemiliknya; A tidak terbaca B, dan tidak hilang bagi A')
process.exit(0)
