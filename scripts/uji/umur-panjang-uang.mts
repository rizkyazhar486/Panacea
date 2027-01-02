// LW-301, LW-304, LW-305, LW-311: uang sepanjang umur. Angka harapan dihitung tangan.
import assert from 'node:assert/strict'
import { LAST_AGE, careBreakCost, longLife, planProblems, steadyPath, type LongLifePlan } from '../../src/domains/wallet/engine/longLife.ts'

const flat: LongLifePlan = { age: 60, stopAge: 60, savings: 1200, savingPerMonth: 0, spendPerMonth: 10, medicalPerMonth: 0, incomePerMonth: 0, growthPct: 0, swingPct: 0, medicalExtraPct: 0 }
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`)

// LW-301: 1.200 dibelanjakan 120 per tahun = tepat 10 tahun (60–69); usia 70 tidak terbayar.
assert.equal(steadyPath(flat).runsOutAt, 70)
assert.deepEqual(steadyPath(flat).money.slice(0, 3), [1200, 1080, 960])
assert.equal(steadyPath({ ...flat, incomePerMonth: 10 }).runsOutAt, null, 'pensiun menutup seluruh biaya')
assert.equal(steadyPath({ ...flat, savings: 120 * 51 }).runsOutAt, null, 'cukup sampai dan termasuk usia 110')
assert.equal(steadyPath({ ...flat, savings: 120 * 51 - 1 }).runsOutAt, LAST_AGE)
// Menabung: 2 tahun × 120 dengan tumbuh 10%: (0×1,1+120)×1,1+120 = 252.
near(steadyPath({ ...flat, age: 58, savings: 0, savingPerMonth: 10, growthPct: 10 }).money[2], 252)
// Mengeluarkan lalu tumbuh: (1200−120)×1,1 = 1188.
near(steadyPath({ ...flat, growthPct: 10 }).money[1], 1188)

// LW-304: biaya medis naik 10% lebih cepat: 120, 132, 145,2 → sisa 1080, 948, 802,8.
const medical = { ...flat, spendPerMonth: 0, medicalPerMonth: 10, medicalExtraPct: 10 }
near(steadyPath(medical).money[3], 1200 - 120 - 132 - 145.2)
assert.ok(steadyPath(medical).runsOutAt! < steadyPath(flat).runsOutAt!)
// Kenaikan dihitung sejak sekarang, bukan sejak berhenti kerja.
near(steadyPath({ ...medical, age: 58 }).money[3], 1200 - 120 * 1.1 ** 2)

// LW-305: 10 tahun × 120 = 1200; jeda 5 tahun = hilang 600, yaitu 50%.
const saver = { ...flat, age: 50, savings: 0, savingPerMonth: 10, careBreak: { fromAge: 52, years: 5 } }
assert.deepEqual(careBreakCost(saver), { amount: 600, sharePct: 50 })
// Dengan pertumbuhan, jeda lebih awal lebih mahal.
const grow = { ...saver, growthPct: 5 }
assert.ok(careBreakCost({ ...grow, careBreak: { fromAge: 50, years: 3 } })!.amount > careBreakCost({ ...grow, careBreak: { fromAge: 57, years: 3 } })!.amount)
assert.equal(careBreakCost({ ...saver, careBreak: undefined }), null)
assert.equal(careBreakCost({ ...saver, savingPerMonth: 0 })!.sharePct, 0, 'tanpa tabungan: nol, bukan NaN')

// LW-311: turun 50% lalu tagihan 120 pada usia 60: 1200→480 = 4 tahun.
assert.equal(steadyPath({ ...flat, shock: { atAge: 60, fallPct: 50, bill: 120 } }).runsOutAt, 64)
assert.equal(steadyPath({ ...flat, shock: { atAge: 60, fallPct: 0, bill: 5000 } }).runsOutAt, 60, 'tagihan melebihi uang')
// Urutan tahun buruk berpengaruh: lebih awal lebih cepat habis.
const early = steadyPath({ ...flat, shock: { atAge: 60, fallPct: 30, bill: 0 } }).runsOutAt!, late = steadyPath({ ...flat, shock: { atAge: 68, fallPct: 30, bill: 0 } }).runsOutAt!
assert.ok(early < late, `${early} < ${late}`)

// Simulasi: tanpa ayunan sama dengan jalur tetap; hasil berulang; ayunan menyebar.
const calm = longLife(flat)!
assert.equal(calm.roughRunsOutAt, 70); assert.equal(calm.typicalRunsOutAt, 70); assert.equal(calm.lastsPast(69), 100); assert.equal(calm.lastsPast(70), 0)
assert.deepEqual(calm.band.map((b) => b.middle), calm.steady.money)
const wild = { ...flat, savings: 2400, growthPct: 3, swingPct: 15 }, a = longLife(wild)!, b = longLife(wild)!
assert.deepEqual(a.band, b.band)
assert.ok(a.roughRunsOutAt! < a.typicalRunsOutAt!)
assert.ok(a.band.every((p) => p.low <= p.middle && p.middle <= p.high))
assert.ok(a.lastsPast(75) >= a.lastsPast(90))
// Sebaran satu tahun cocok dengan asumsi: persentil 90 ≈ median × e^(1,2816 × 0,15).
const year1 = longLife({ ...wild, stopAge: 110 })!.band[1]
assert.ok(Math.abs(Math.log(year1.high / year1.middle) - 1.2816 * 0.15) < 0.03)

// Masukan kosong atau mustahil ditolak, tidak diisi diam-diam.
assert.equal(longLife({ ...flat, savings: NaN }), null)
assert.deepEqual(planProblems({ ...flat, age: 12 }), ['Your age must be between 18 and 100'])
for (const bad of [{ stopAge: 50 }, { spendPerMonth: 0 }, { growthPct: 99 }, { savings: -1 }, { careBreak: { fromAge: 40, years: 2 } }, { shock: { atAge: 70, fallPct: 120, bill: 0 } }]) assert.equal(planProblems({ ...flat, ...bad }).length, 1, JSON.stringify(bad))
assert.deepEqual(planProblems(flat), [])
console.log('umur-panjang-uang: hitungan tangan, biaya medis, jeda merawat, tahun buruk, simulasi berulang')
