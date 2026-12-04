import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  TWENTY_FIVE_WEARABLE_CATALOG,
  buildVitalitySummary,
  computeLuhnCheckDigit,
  deriveTokenizedEmvPass,
  encodeCode128Pattern,
  encodeQrMatrix21,
  resolveWearableHubSnapshot,
  verifyLuhnCardNumber,
} from '../../src/domains/body-exposure/engine/localHubEngine.ts'

const gagal = (nama: string, fn: () => void) => {
  try { fn() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) }
}

// 1. 25-device catalog + zero invented metrics on empty input
gagal('katalog-25-perangkat-kosong-tetap-kosong', () => {
  assert.equal(TWENTY_FIVE_WEARABLE_CATALOG.length, 25)
  const snap = resolveWearableHubSnapshot({}, null)
  assert.equal(snap.totalCatalogDevices, 25)
  assert.equal(snap.devicesWithData, 0)
  assert.equal(snap.recordedSignalsCount, 0)
  assert.equal(snap.summaryVitals.hrBpm, null)
  assert.equal(snap.summaryVitals.hrvMs, null)
  assert.equal(snap.summaryVitals.spo2Pct, null)
  assert.equal(snap.summaryVitals.bpText, null)
})

// 2. Real positive vitals activate only matching devices
gagal('perangkat-aktif-hanya-untuk-sinyal-nyata', () => {
  const snap = resolveWearableHubSnapshot({ restingHr: 56, hrvMs: 68, spo2Pct: 98 }, null)
  assert.equal(snap.recordedSignalsCount, 3)
  const whoop = snap.devices.find((d) => d.device.id === 'W01_SHENZHEN_WHOOP_4')
  const bottle = snap.devices.find((d) => d.device.id === 'W24_SMART_BOTTLE')
  assert.equal(whoop?.hasRecordedSignal, true)
  assert.equal(bottle?.hasRecordedSignal, false)
  assert.equal(snap.summaryVitals.hrBpm, 56)
  assert.equal(snap.summaryVitals.hrvMs, 68)
})

// 3. EMV pass fails closed when unauthenticated
gagal('emv-pass-gagal-tertutup-tanpa-akun', () => {
  const res = deriveTokenizedEmvPass({ accountId: null, epochMs: 1_763_254_560_000 })
  assert.equal(res.ok, false)
  if (!res.ok) assert.equal(res.reason, 'unauthenticated')
})

// 4. EMV pass generates Luhn-valid dPAN and rotates every 15s bound to real account & allergies
gagal('emv-pass-luhn-valid-dan-rotasi-15-detik', () => {
  const base = {
    accountId: 'acc-real-123',
    accountName: 'Dr Rizky',
    mrn: 'MRN-2026-9981',
    role: 'dokter',
    allergies: ['Penicillin'],
    chronicConditions: [],
    epochMs: 1_763_254_560_000,
  }
  const a = deriveTokenizedEmvPass(base)
  const b = deriveTokenizedEmvPass({ ...base, epochMs: 1_763_254_576_000 })
  assert.equal(a.ok, true)
  assert.equal(b.ok, true)
  if (a.ok && b.ok) {
    assert.equal(verifyLuhnCardNumber(a.tokenizedDevicePanFull), true)
    assert.equal(computeLuhnCheckDigit(a.tokenizedDevicePanFull.slice(0, 15)), Number(a.tokenizedDevicePanFull[15]))
    assert.notEqual(a.arqcHex, b.arqcHex, 'token cryptogram must rotate across 15s windows')
    assert.equal(a.emergencyFacts.allergiesLabel, 'Penicillin')
    assert.equal(a.emergencyFacts.conditionsLabel, 'None recorded')
    assert.ok(!a.payloads.emergency.includes('O+'), 'never fabricate unrecorded blood group')
  }
})

// 5. QR 21x21 & Code-128 deterministic encoders
gagal('qr-21x21-dan-code128-deterministik', () => {
  const q1 = encodeQrMatrix21('PANACEA-A')
  const q2 = encodeQrMatrix21('PANACEA-B')
  assert.equal(q1.length, 21)
  assert.equal(q1[0].length, 21)
  assert.equal(q1[0][0], true, 'top-left finder corner present')
  assert.notDeepEqual(q1, q2)
  const c = encodeCode128Pattern('PM-1234-1000-888')
  assert.ok(c.bars.length > 20 && c.totalModules > 80)
})

// 6a. NEGATIF: tanpa sinyal terekam, panel tidak boleh menebak satu angka pun
gagal('panel-vitals-menolak-menebak-saat-kosong', () => {
  const ws = resolveWearableHubSnapshot({}, null)
  const v = buildVitalitySummary({ wearableSnapshot: ws, longitudinal: null })
  assert.equal(v.primary.value, '\u2014')
  assert.deepEqual(v.secondary.map((r) => r.value), ['\u2014', '\u2014', '\u2014'])
  assert.equal(v.availableCount, 0)
  assert.equal(v.totalCount, 4)
  assert.equal(v.statusTone, 'muted')
  assert.equal(v.actionLabel, 'Connect a wearable')
  assert.equal(v.depthLabel, 'Longitudinal trajectory needs recorded observations')
})

// 6b. POSITIF: sinyal nyata diformat persis, tanpa pembulatan diam-diam
gagal('panel-vitals-memformat-sinyal-nyata', () => {
  const ws = resolveWearableHubSnapshot({ restingHr: 58.4, hrvMs: 72.6, spo2Pct: 97.0, sleepH: 7.25 }, null)
  const v = buildVitalitySummary({ wearableSnapshot: ws, longitudinal: null })
  assert.equal(v.primary.value, '58')
  assert.equal(v.primary.unit, 'bpm')
  assert.deepEqual(v.secondary.map((r) => `${r.value}${r.unit ?? ''}`), ['73ms', '97%', '7.3h'])
  assert.equal(v.availableCount, 4)
  assert.equal(v.statusTone, 'live')
  assert.equal(v.actionLabel, 'Open Health Data Sync')
})

// 6c. BATAS: ambang HR 95 dan tidur 6 jam, beserta pasangan yang hanya beda di kondisi itu
gagal('panel-vitals-batas-hr-dan-tidur', () => {
  const tone = (vitals: Record<string, number>) =>
    buildVitalitySummary({ wearableSnapshot: resolveWearableHubSnapshot(vitals, null), longitudinal: null }).statusTone
  assert.equal(tone({ restingHr: 94.4, sleepH: 7 }), 'live', 'HR 94 masih normal')
  assert.equal(tone({ restingHr: 95, sleepH: 7 }), 'warn', 'HR tepat 95 sudah ditandai')
  assert.equal(tone({ restingHr: 70, sleepH: 6 }), 'live', 'tidur tepat 6 jam belum pendek')
  assert.equal(tone({ restingHr: 70, sleepH: 5.9 }), 'warn', 'tidur di bawah 6 jam ditandai')
})

// 6d. Satu panel, bukan tiga kartu bergulir; EMV pass tidak diduplikasi ke lane vitals
gagal('hub-vitals-satu-fokus-tanpa-carousel', () => {
  const hub = readFileSync('src/domains/body-exposure/ui/BodyExposureLocalHub.tsx', 'utf8')
  assert.ok(!hub.includes('vitality-bio-scroll-strip'), 'strip carousel vitals harus hilang')
  assert.ok(!hub.includes('Previous vitality card') && !hub.includes('Next vitality card'),
    'tombol Prev/Next carousel harus hilang')
  assert.ok(!hub.includes('onMouseEnter={() => setActiveCardIdx'), 'hover pointer-only tidak boleh mengubah state kartu')
  assert.ok(hub.includes('vitality-instrument-panel'), 'lane vitals harus memakai satu InstrumentPanel bersama')
  const engine = readFileSync('src/domains/body-exposure/engine/localHubEngine.ts', 'utf8')
  assert.ok(!engine.includes('buildVitalityBioScrollCards'), 'builder tiga-kartu harus dihapus, bukan disimpan ganda')
})

// 6e. Panel instrumen bersama dipakai Home dan Body Exposure (satu bahasa visual)
gagal('panel-instrumen-dipakai-bersama', () => {
  // Komentar menyebut larangannya, jadi yang diperiksa hanya kode di luar komentar.
  const shared = readFileSync('src/shared/ui/InstrumentPanel.tsx', 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  assert.ok(!/\bfetch\(|Date\.now\(|Math\.random\(/.test(shared),
    'InstrumentPanel harus murni presentasi tanpa I/O atau sumber non-deterministik')
  for (const caller of ['src/components/dashboard/HomeHealthBrief.tsx', 'src/domains/body-exposure/ui/BodyExposureLocalHub.tsx']) {
    assert.ok(readFileSync(caller, 'utf8').includes('InstrumentPanel'), `${caller} harus memakai panel bersama`)
  }
})

// 7. React route wiring + vite.config allowedHosts
gagal('keterhubungan-vite-dan-rute-nyata', () => {
  const viteCfg = readFileSync('vite.config.ts', 'utf8')
  assert.ok(viteCfg.includes('allowedHosts: true'), 'vite.config.ts must allow panaceamed.id host')
  const route = readFileSync('src/app/BodyExposureAtlasRoute.tsx', 'utf8')
  assert.ok(route.includes('BodyExposureLocalHub'), 'BodyExposureAtlasRoute must integrate BodyExposureLocalHub')
  const bos = readFileSync('src/pages/bodyhub/BodyExposureOS.tsx', 'utf8')
  assert.ok(bos.includes('BodyExposureLocalHub'), 'BodyExposureOS must integrate BodyExposureLocalHub')
  const hp = readFileSync('src/pages/bodyhub/HealthProfile.tsx', 'utf8')
  assert.ok(hp.includes('BodyExposureLocalHub'), 'HealthProfile Data tab must integrate BodyExposureLocalHub')
})

console.log('body-exposure-local-hub: 11/11 unit & wiring assertions PASS.')
