// /api/health memberi tahu frontend profil deployment-nya, supaya mode RS berhenti
// menyimpan dan mengekspor transkrip klinis dari peramban (lihat
// src/lib/governance/transkripKlinisBrowser.ts). Server NYATA, tanpa data pasien.
// Nilai selain 'public' dilaporkan 'hospital', sama dengan kebijakan egress.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { startIsolatedServer } from './support/isolatedServer.js'

const DATA_KEY = randomBytes(32).toString('hex')
const kasus: Array<[string, Record<string, string>, string]> = [
  ['tanpa-profil', {}, 'public'],
  ['public', { PANACEA_DEPLOYMENT_PROFILE: 'public' }, 'public'],
  ['hospital', { PANACEA_DEPLOYMENT_PROFILE: 'hospital', PANACEA_DATA_KEY: DATA_KEY }, 'hospital'],
  ['nilai-lain', { PANACEA_DEPLOYMENT_PROFILE: 'rs-sintetis', PANACEA_DATA_KEY: DATA_KEY }, 'hospital'],
]
for (const [label, env, harap] of kasus) {
  const s = await startIsolatedServer(`profil-${label}`, `profil-${label}-owner@localhost.test`, { env })
  try {
    const h = await s.call('GET', '/api/health')
    assert.equal(h.status, 200)
    assert.equal(h.body.deploymentProfile, harap, `${label}: deploymentProfile`)
    // Mode RS: jawaban API tidak boleh masuk cache disk peramban, termasuk jawaban yang ditolak.
    for (const path of ['/api/health', '/api/clinical']) {
      const cc = (await fetch(s.origin + path)).headers.get('cache-control') ?? ''
      assert.equal(cc.includes('no-store'), harap === 'hospital', `${label}: ${path} cache-control ${cc}`)
    }
    console.log(`profilPenerapanHealth ${label}: ${h.body.deploymentProfile}`)
  } finally { await s.stop() }
}
console.log('profilPenerapanHealth: lulus')
