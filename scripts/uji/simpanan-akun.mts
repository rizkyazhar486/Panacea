// Data pribadi di peramban tidak boleh terbaca akun berikutnya, dan tidak boleh hilang bagi pemiliknya.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { isPersonalKey, LEGACY_RETAINED, switchVaultOwner, unattributedCount, VAULT_OWNER_KEY, type VaultStorage } from '../../src/domains/identity/accountVault.ts'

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

// An absent owner marker never proves attribution, even with one remembered account.
{ const s = toko(milikA); switchVaultOwner(s, A, [A]);
  assert.deepEqual(terlihat(s), {}, 'unattributed legacy data must remain hidden');
  assert.equal(unattributedCount(s), 3, 'preserve every unattributed value');
}
// Existing scoped adapters already keep these raw legacy bytes unowned and unread.
{ const legacy = ['pmd_symptom_map_v1', 'pmd_skincare_routine_v1', 'pmd_neat_tracker_v1', 'pmd_carbon_diet_v1', 'pm_for_you_budget_note', 'pm_for_you_score']
  const s = toko(Object.fromEntries(legacy.map(key => [key, 'synthetic legacy value'])))
  switchVaultOwner(s, A, [A]); switchVaultOwner(s, B, [A, B])
  for (const key of legacy) assert.equal(s.getItem(key), 'synthetic legacy value')
  assert.equal(unattributedCount(s), 0)
  assert.deepEqual(terlihat(s), {})
}
// A -> B -> A: B tidak melihat apa pun milik A; A mendapatkan semuanya kembali; milik B juga tetap terpisah.
{ const s = toko({ ...milikA, [VAULT_OWNER_KEY]: encodeURIComponent(A), 'pmd-theme': 'dark' })
  switchVaultOwner(s, A, [A]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()), 'data dengan penanda pemilik tetap di tempat')
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {}, 'akun B melihat data akun A')
  assert.equal(s.getItem('pmd-theme'), 'dark', 'tampilan perangkat ikut hilang')
  s.setItem('pmd_health_profile', '{"weightKg":60}')
  switchVaultOwner(s, A, [A, B]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()))
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), { pmd_health_profile: '{"weightKg":60}' }) }

// Keluar: data tidak tertinggal untuk orang berikutnya; masuk lagi mengembalikannya. Huruf besar email bukan akun lain.
{ const s = toko({ ...milikA, [VAULT_OWNER_KEY]: encodeURIComponent(A) }); switchVaultOwner(s, A, [A]); switchVaultOwner(s, '', [A]); assert.deepEqual(terlihat(s), {})
  switchVaultOwner(s, ' AYU@example.test', [A]); assert.equal(s.getItem('pm_bodycomp_v1'), milikA.pm_bodycomp_v1) }

// Yang ditulis saat tidak ada akun masuk tidak menjadi milik akun yang masuk berikutnya.
{ const s = toko(); switchVaultOwner(s, '', []); s.setItem('pmd_gratitude_v1', 'tamu'); switchVaultOwner(s, A, []); assert.deepEqual(terlihat(s), {}) }

// Unattributed values stay quarantined across all sign-ins, even with one remembered account.
for (const dikenal of [[A], [A, B], []]) {
  const s = toko(milikA); switchVaultOwner(s, dikenal.length ? B : '', dikenal)
  assert.deepEqual(terlihat(s), {}); assert.equal(unattributedCount(s), 3)
  switchVaultOwner(s, A, [A]); assert.deepEqual(terlihat(s), {})
  assert.equal(unattributedCount(s), 3)
  s.setItem('pmd_health_profile', 'baru')
  switchVaultOwner(s, B, [A, B]); switchVaultOwner(s, A, [A, B])
  assert.equal(s.getItem('pmd_health_profile'), 'baru')
  assert.equal(unattributedCount(s), 3)
}
const source = readFileSync(new URL('../../src/domains/identity/accountVault.ts', import.meta.url), 'utf8')
const notice = readFileSync(new URL('../../src/components/layout/VaultNotice.tsx', import.meta.url), 'utf8')
assert.doesNotMatch(source + notice, /claimUnattributed|It is mine, show it/, 'no unverified claim path')

// A conflicting archived and live value are both retained on restore and blocked on switching.
{ const vaultKey = 'panacea.vault.v1:' + encodeURIComponent(A) + ':pmd_health_profile'
  const s = toko({ [VAULT_OWNER_KEY]: encodeURIComponent(A), pmd_health_profile: 'live', [vaultKey]: 'archived' })
  switchVaultOwner(s, A, [A]); assert.equal(s.getItem(vaultKey), 'archived')
  assert.throws(() => switchVaultOwner(s, B, [A, B]), /reconciliation/)
  assert.equal(s.getItem(vaultKey), 'archived')
  assert.equal(s.getItem('pmd_health_profile'), 'live')
  assert.equal(s.getItem(VAULT_OWNER_KEY), encodeURIComponent(A))
}

// Tab mati di titik mana pun: pergantian berikutnya selesai, tidak ada yang hilang, dan B tidak pernah melihat milik A.
for (let n = 0; n < 12; n++) {
  const s = toko({ ...milikA, [VAULT_OWNER_KEY]: encodeURIComponent(A) }); switchVaultOwner(s, A, [A])
  s.matiSetelah(n); try { switchVaultOwner(s, B, [A, B]) } catch { /* tab mati */ } s.matiSetelah(Infinity)
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {}, `mati setelah ${n} langkah: bocor ke B`)
  s.matiSetelah(n); try { switchVaultOwner(s, A, [A, B]) } catch { /* tab mati */ } s.matiSetelah(Infinity)
  switchVaultOwner(s, A, [A, B]); assert.deepEqual(terlihat(s), Object.fromEntries(Object.entries(milikA).sort()), `mati setelah ${n} langkah: data A hilang`)
}

// A storage limit that prevents a safe duplicate blocks account change, never discards the source.
for (const limit of [4240, 4080]) {
  const besar = 'x'.repeat(4000)
  const s = toko({ pmd_health_profile: besar, [VAULT_OWNER_KEY]: encodeURIComponent(A) }, limit)
  assert.throws(() => switchVaultOwner(s, B, [A, B]), /Quota/)
  assert.equal(s.getItem('pmd_health_profile'), besar)
  assert.equal(s.getItem(VAULT_OWNER_KEY), encodeURIComponent(A))
}
// A successful copy can free recoverable public cache space without losing any personal data.
{ const besar = 'x'.repeat(100); const s = toko({ pmd_health_profile: besar, [VAULT_OWNER_KEY]: encodeURIComponent(A), 'pmd-kitab-v1': 'y'.repeat(180) }, 400)
  switchVaultOwner(s, B, [A, B]); assert.deepEqual(terlihat(s), {})
  switchVaultOwner(s, A, [A, B]); assert.equal(s.getItem('pmd_health_profile'), besar)
}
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
