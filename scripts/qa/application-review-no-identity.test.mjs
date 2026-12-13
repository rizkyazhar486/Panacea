// The AI credential reviewer gets the credentials, not the applicant's
// identity: no name, no email, no uploaded file name (which often carries the
// person's name).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApplicationReviewText } from '../../server/src/domains/security/applicationReviewText.ts'

const body = {
  name: 'dr. Sari Lestari',
  email: 'sari.lestari@example.com',
  str: '3321100223143567',
  gelar: 'dr.',
  keahlian: 'Penyakit Dalam',
  universitas: 'Universitas Andalas',
  tahunLulus: '2019',
  spesialis: 'Sp.PD',
  subspesialis: '',
  pdfName: 'STR_Sari_Lestari.pdf',
}

test('the review text carries the credentials and no identity', () => {
  const text = buildApplicationReviewText({ ...body, role: 'dokter' })
  for (const id of ['Sari', 'Lestari', 'sari.lestari', '@example.com', 'STR_Sari']) {
    assert.ok(!text.includes(id), `identity left in the review text: ${id}`)
  }
  for (const fact of ['Peran: dokter', 'STR: 3321100223143567', 'Keahlian: Penyakit Dalam', 'Universitas: Universitas Andalas (lulus 2019)', 'Spesialis: Sp.PD', 'Subspesialis: -', 'Dokumen: terlampir']) {
    assert.ok(text.includes(fact), `credential missing: ${fact}`)
  }
})

test('missing and non-string fields read as "-", and a missing document as absent', () => {
  const text = buildApplicationReviewText({ role: 'penulis', str: 42, gelar: '   ' })
  assert.match(text, /STR: -/)
  assert.match(text, /Gelar: -/)
  assert.match(text, /Dokumen: tidak ada/)
})

test('the onboarding route sends the minimised text, with the role from the session', () => {
  const server = readFileSync(new URL('../../server/src/index.ts', import.meta.url), 'utf8')
  const start = server.indexOf("app.post('/api/applications'")
  const route = server.slice(start, server.indexOf('\n})', start))
  assert.match(route, /const summary = buildApplicationReviewText\(\{ \.\.\.b, role: u\.role \}\)/)
  assert.match(route, /reviewApplicationText\(summary\)/)
  assert.doesNotMatch(route, /`Pendaftar: \$\{u\.name\}/, 'the name and email are back in the AI review text')
})
