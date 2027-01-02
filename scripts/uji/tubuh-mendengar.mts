// Tubuh yang mendengar: tempat keluhan dikenali dari ucapan, sangkalan dan pertanyaan tidak dianggap keluhan.
import assert from 'node:assert/strict'
import { BODY_REGIONS, bodyNow, hearBody } from '../../src/domains/voice/engine/heardBody.ts'

const now = (text: string) => bodyNow(hearBody(text)).map((h) => `${h.region}${h.side ? `/${h.side}` : ''}:${h.state}`)
const cases: [string, string[]][] = [
  ['nyeri dada kiri sejak pagi', ['chest/left:said']],
  ['perut kanan bawah saya sakit', ['lower-abdomen/right:said']],
  ['sakit perut sebelah kiri atas', ['upper-abdomen/left:said']],
  ['ulu hati perih dan mual', ['epigastrium:said']],
  ['lutut kanan bengkak', ['knee/right:said']],
  ['my left knee hurts', ['knee/left:said']],
  ['I have chest pain and a cough', ['airway:said', 'chest:said']],
  // Tempat tanpa keluhan, atau kata yang mirip, tidak menyala.
  ['saya angkat tangan', []], ['rumahnya sakit-sakitan nggak tahu', []], ['matahari panas sekali', []],
  // Sangkalan.
  ['tidak batuk', ['airway:denied']], ['nggak ada nyeri dada', ['chest:denied']], ['tidak batuk atau sesak', ['airway:denied']],
  ['batuk tidak ada', ['airway:denied']], ['tidak pernah merasa pusing', ['head:denied']], ['no chest pain', ['chest:denied']], ['I don\'t have a headache', ['head:denied']],
  // Bukan sangkalan.
  ['batuk tidak berhenti', ['airway:said']], ['tidak bisa tidur karena batuk', ['airway:said']], ['tidak batuk tapi sesak', ['airway:said']], ['tidak mual tapi nyeri dada', ['epigastrium:denied', 'chest:said']],
  // Pertanyaan dokter, lalu jawaban pasien.
  ['apakah ada batuk', ['airway:asked']], ['ada nyeri dada?', ['chest:asked']],
  ['apakah ada batuk\niya sudah seminggu', ['airway:said']], ['apakah ada batuk\ntidak', ['airway:denied']], ['do you have any chest pain\nno', ['chest:denied']],
  ['batuk tiga hari\napakah ada batuk', ['airway:said']],
  // Penyakit keluarga bukan keluhan pasien.
  ['ibu saya sakit kepala', []], ['my father had chest pain', []], ['ibu merasa nyeri dada', ['chest:said']],
  // Pernyataan terakhir yang berlaku.
  ['pusing\nsekarang tidak pusing', ['head:denied']],
  ['demam tiga hari', ['whole:said']], ['', []],
]
const salah = cases.filter(([t, e]) => JSON.stringify(now(t).sort()) !== JSON.stringify([...e].sort())).map(([t, e]) => ({ ucapan: t, harap: e, dapat: now(t) }))
assert.deepEqual(salah, [])
assert.equal(hearBody('apakah ada batuk\niya seminggu')[0]!.quote, 'apakah ada batuk — iya seminggu', 'bukti memuat tanya dan jawab')

// Kanan pasien tampil di kiri layar; semua titik berada pada gambar.
for (const region of BODY_REGIONS) for (const s of region.spots) {
  assert.ok(s.x > 0 && s.x < 100 && s.y > 0 && s.y < 100, region.id)
  if (s.side) assert.equal(s.side === 'right', s.x < 50, `${region.id}: sisi tertukar`)
}
const mulai = performance.now(); hearBody('perut kanan bawah saya sakit dan tidak batuk\n'.repeat(900)); assert.ok(performance.now() - mulai < 1500, 'rekaman panjang harus tetap ringan')
console.log(`tubuh-mendengar: ${cases.length} ucapan, sisi pasien benar`)
