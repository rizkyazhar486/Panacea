import { readFileSync } from 'node:fs'
import { chk } from './check.mjs'
// Visual Consultation screens: the pure helpers, and the wiring that keeps the
// patient link open without sign-in while the doctor screen stays doctor-only.

const ui = await import('../../src/lib/clinical/visualConsultUi.ts')

// Share link: the same hash path the server hands back on approve.
chk('share url joins origin, hash route and token', ui.visualConsultShareUrl('https://panaceamed.id/', 'abc_DEF-1') === 'https://panaceamed.id/#/konsultasi-visual/abc_DEF-1')
chk('share path is recognised', ui.isVisualConsultSharePath('/konsultasi-visual/abc'))
chk('bare prefix is not a share path', !ui.isVisualConsultSharePath('/konsultasi-visual/'))
chk('other routes are not share paths', !ui.isVisualConsultSharePath('/clinical-hub') && !ui.isVisualConsultSharePath('/konsultasi-visualx/abc'))

// Medicines: "Name — use", one per line; refuses instead of trimming.
{
  const r = ui.parseMedicationLines('Furosemide — membuang kelebihan cairan\n\n Bisoprolol - memperlambat denyut jantung \nRamipril: melindungi jantung')
  chk('three medicine lines parse', r.ok && r.items.length === 3)
  chk('em dash separator', r.ok && r.items[0].name === 'Furosemide' && r.items[0].mechanism === 'membuang kelebihan cairan')
  chk('spaced hyphen separator, trimmed', r.ok && r.items[1].name === 'Bisoprolol' && r.items[1].mechanism === 'memperlambat denyut jantung')
  chk('colon separator', r.ok && r.items[2].name === 'Ramipril')
}
{
  const r = ui.parseMedicationLines('Furosemide')
  chk('a medicine without its use is refused with its line', !r.ok && r.line === 1 && r.reason === 'missing_use')
}
{
  const r = ui.parseMedicationLines(Array.from({ length: 13 }, (_, i) => `Obat${i} — guna`).join('\n'))
  chk('more than 12 medicines is refused', !r.ok && r.reason === 'too_many')
}
{
  const r = ui.parseMedicationLines(`Obat — ${'x'.repeat(301)}`)
  chk('a use longer than 300 characters is refused', !r.ok && r.reason === 'too_long')
}
chk('empty medicines is an empty list', (() => { const r = ui.parseMedicationLines('  \n '); return r.ok && r.items.length === 0 })())

// Procedures: one per line.
{
  const r = ui.parseProcedureLines('Ekokardiografi\nTimbang berat badan tiap pagi')
  chk('two procedure lines parse', r.ok && r.items.length === 2)
  const long = ui.parseProcedureLines(`ok\n${'y'.repeat(301)}`)
  chk('long procedure line names its line', !long.ok && long.line === 2 && long.reason === 'too_long')
}

// Organ picker groups by system in catalog order.
{
  const g = ui.groupOrgansBySystem([
    { organKey: 'heart', labelId: 'Jantung', system: 'Kardiovaskular' },
    { organKey: 'lungs', labelId: 'Paru', system: 'Respirasi' },
    { organKey: 'larynx', labelId: 'Laring', system: 'Respirasi' },
  ])
  chk('two systems, in order', g.length === 2 && g[0].system === 'Kardiovaskular' && g[1].organs.map((o) => o.organKey).join() === 'lungs,larynx')
}

// Server codes become plain Indonesian; only bare HTTP statuses may pass through.
chk('identifier refusal is explained', ui.visualConsultErrorText(new Error('identifier_in_text')).includes('rekam medis'))
chk('expired link is explained', ui.visualConsultErrorText(new Error('not_found_or_expired')).includes('30 hari'))
chk('bare HTTP status remains readable', ui.visualConsultErrorText(new Error('HTTP 418')) === 'HTTP 418')
chk('bare 404 reads as an expired or unknown link', ui.visualConsultErrorText(new Error('HTTP 404')).includes('30 hari'))
chk('server down is explained, not shown raw', ui.visualConsultErrorText(new Error('HTTP 502')).includes('tidak bisa dihubungi'))
chk('network failure is explained', ui.visualConsultErrorText(new TypeError('Failed to fetch')).includes('tidak bisa dihubungi'))
chk('HTTP 4040 is not taken for 404', !ui.visualConsultErrorText(new Error('HTTP 4040')).includes('30 hari'))

// QR path: one unit square per dark module, nothing for light ones.
{
  const d = ui.qrPath((r, c) => r === c, 3)
  chk('qr path draws only dark modules', d === 'M0 0h1v1h-1zM1 1h1v1h-1zM2 2h1v1h-1z')
}

// Real QR encoder round trip: the library builds a code for a share URL.
{
  const { default: qrcode } = await import('qrcode-generator')
  const qr = qrcode(0, 'M')
  qr.addData(ui.visualConsultShareUrl('https://panaceamed.id', 'a'.repeat(32)))
  qr.make()
  const n = qr.getModuleCount()
  chk('qr for a share url has a valid size', n >= 21 && (n - 17) % 4 === 0)
}

// 3D model per body part: twin organs keep their own model; new parts reuse atlas modules that contain them.
{
  const { visualConsultModel } = await import('../../src/lib/clinical/visualConsultModel.ts')
  const { existsSync } = await import('node:fs')
  const { jalurModel } = await import('../../src/lib/organModels.ts')
  chk('heart keeps its own model', visualConsultModel('heart')?.focusKey === 'heart')
  chk('skin has a model', visualConsultModel('skin')?.focusKey === 'skin')
  for (const k of ['skeleton', 'joints', 'muscles']) chk(`${k} uses the musculoskeletal module`, visualConsultModel(k)?.berkas === 'atlas/ortopedi.glb')
  for (const k of ['uterus', 'ovary']) chk(`${k} uses the female pelvis module`, visualConsultModel(k)?.id === 'obgin')
  chk('blood vessels have no close-up model (text only)', visualConsultModel('blood-vessels') === undefined)
  chk('unknown key has no model', visualConsultModel('not-an-organ') === undefined)
  for (const k of ['skin', 'skeleton', 'uterus', 'heart']) {
    const m = visualConsultModel(k)
    chk(`${k} model file exists in public/`, !!m && existsSync(`public/${jalurModel(m)}`))
  }
}

// Wiring.
const main = readFileSync('src/main.tsx', 'utf8')
chk('patient route is registered', main.includes('path="/konsultasi-visual/:token"'))
const shell = readFileSync('src/components/layout/Shell.tsx', 'utf8')
chk('patient link uses the minimal shell for both account states', shell.includes("if ((!account && loc.pathname === '/legal') || isSignedOutPatientLinkPath(loc.pathname))"))
chk('share paths are excluded from visits and navigation history', shell.split('if (isSignedOutPatientLinkPath(loc.pathname)) return').length === 3)
const route = await import('../../src/lib/clinical/visualConsultRoute.ts')
chk('signed-out patient links cover visual consult share and pre-consultation intake only',
  route.isSignedOutPatientLinkPath('/konsultasi-visual/abc') &&
  route.isSignedOutPatientLinkPath('/intake-prakonsultasi/abc') &&
  !route.isSignedOutPatientLinkPath('/konsultasi-visual/') &&
  !route.isSignedOutPatientLinkPath('/intake-prakonsultasi/') &&
  !route.isSignedOutPatientLinkPath('/clinical-hub'))
chk('server details are never displayed', !ui.visualConsultErrorText(new Error('test@example.org')).includes('@'))
const hub = readFileSync('src/pages/clinical/ClinicalHub.tsx', 'utf8')
chk('doctor screen renders only for a verified doctor', /account\?\.role === 'dokter' && \(\s*<Fold label="Visual Consultation"/.test(hub))
const shared = readFileSync('src/pages/clinical/VisualConsultShared.tsx', 'utf8')
chk('patient page says the 3D model is not their body', shared.includes('bukan gambar tubuh Anda'))

chk('changing a consultation clears the entire form', shared.includes('<Consultation key={token} token={token} />'))
