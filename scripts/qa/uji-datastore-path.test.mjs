import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

// Rantai `uji` menyetel PANACEA_DATA_FILE lewat satu baris shell di dalam JSON, jadi tanda kutipnya
// melewati dua lapis escape. Sebuah penggabungan pernah menulis ulang baris itu dengan kutip yang
// ter-escape dua kali, sehingga shell menerima \" harfiah: jalur datastore-nya jadi mengandung
// karakter kutip, dan kutip yang seharusnya melindungi spasi berubah menjadi teks biasa. Uji JSON
// tetap lolos waktu itu karena berkasnya masih sah sebagai JSON dan jumlah langkahnya tidak berubah.

const scripts = JSON.parse(readFileSync(new URL('../../server/package.json', import.meta.url), 'utf8')).scripts

/** Jalur efektif dari satu penyetelan, dijalankan terpisah: tanpa suite, tanpa datastore, tanpa jaringan. */
function jalurEfektif(penyetelan, tmpdir) {
  return execFileSync('bash', ['-c', `${penyetelan}; printf '%s' "$PANACEA_DATA_FILE"`], {
    encoding: 'utf8', env: { ...process.env, TMPDIR: tmpdir },
  })
}

test('no server script smuggles a literal backslash-quote into the shell', () => {
  const rusak = Object.entries(scripts).filter(([, v]) => v.includes('\\"'))
  assert.deepEqual(rusak, [], `penyetelan ini sampai ke shell dengan kutip harfiah: ${rusak.map(([k]) => k).join(', ')}`)
})

test('uji datastore path is a clean path, with a plain TMPDIR and with one that has a space', () => {
  const penyetelan = scripts.uji.split('; ')[0]
  assert.match(penyetelan, /^export PANACEA_DATA_FILE=/, 'penyetelan datastore harus tetap yang pertama')
  for (const tmpdir of ['/tmp', '/tmp/ada spasi']) {
    const jalur = jalurEfektif(penyetelan, tmpdir)
    assert.ok(!jalur.includes('"'), `jalur mengandung karakter kutip dengan TMPDIR ${tmpdir}: ${jalur}`)
    assert.ok(!jalur.includes('\\'), `jalur mengandung garis miring terbalik dengan TMPDIR ${tmpdir}: ${jalur}`)
    assert.ok(jalur.startsWith(`${tmpdir}/`), `jalur harus berada di dalam TMPDIR: ${jalur}`)
    assert.match(jalur, /\/panacea-uji-\d+\.json$/, `nama berkasnya harus utuh: ${jalur}`)
  }
})

test('the three HTTP suites and the suites main added are all still in the chain', () => {
  for (const suite of ['followUpAccessAndAiOffHttp', 'paperClinisHttp', 'preConsultationHttp', 'institutionBillingHttp', 'retention.uji.ts']) {
    assert.ok(scripts.uji.includes(suite), `${suite} hilang dari rantai uji`)
  }
})
