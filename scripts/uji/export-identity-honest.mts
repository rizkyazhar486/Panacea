// E4: berkas ekspor tidak pernah memakai identitas pengganti. Pengguna tanpa nomor rekam medis dulu menerima nomor dan nama pemilik platform.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildFhirR4BundleExport } from '../../src/lib/export/autoExportEngine.ts'

const masukan = (mrn: string) => ({
  exportedAtIso: '2026-12-26T00:00:00.000Z',
  owner: { profileKey: 'sintetis', fullName: 'Pengguna Sintetis', username: '@sintetis', mrn },
  vitals: { heightCm: null, weightKg: null, bodyFatPct: null, restingHrBpm: null, hrvMs: null, vo2max: null, sleepHours: null, steps: null, spo2Pct: null },
  longitudinalRows: [], conditions: [],
}) as unknown as Parameters<typeof buildFhirR4BundleExport>[0]
const pasien = (mrn: string) => JSON.parse(buildFhirR4BundleExport(masukan(mrn)).content).entry[0].resource

assert.equal(pasien('UNASSIGNED').identifier, undefined, 'nomor yang tidak ada tidak boleh menjadi pengenal')
assert.equal(pasien('').identifier, undefined)
assert.deepEqual(pasien('RM-123').identifier, [{ system: 'https://panaceamed.id/mrn', value: 'RM-123' }], 'nomor asli tetap dipakai')
assert.equal(pasien('RM-123').name[0].text, 'Pengguna Sintetis')

const pelanggar = (isi: string) => /PMD-000486|'rizkyazhar486'|dr\. Rizky Muhammad Azrissal/.test(isi)
assert.equal(pelanggar("mrn: x || 'PMD-000486'"), true, 'kontrol negatif')
for (const f of ['src/pages/dashboard/Settings.tsx', 'src/lib/export/autoExportEngine.ts', 'src/components/GtaCharacterPersonaCard.tsx', 'src/domains/character/gtaCharacterPersonificationEngine.ts']) {
  assert.equal(pelanggar(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')), false, `${f} masih memakai identitas pemilik sebagai pengganti`)
}
console.log('export-identity-honest: lulus')
