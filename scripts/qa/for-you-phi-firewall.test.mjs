// Guard for the blueprint's "HARD PHI FIREWALL": For You must never reach clinical-record code or data.
// scripts/uji/hirarki-navigasi.mts already pins the ROUTE side (records/EMR never resolve to For You). This pins the
// CODE side at the point of USE, because the shared modules (lib/store, lib/useLongitudinalState, lib/api) legitimately
// hold clinical data for other surfaces and importing them is not itself a leak. For You files may not:
//   1. (transitively) import a clinical-record module (except an allowlisted, data-free one);
//   2. call an `api.<method>()` that is not on the non-clinical allowlist;
//   3. read a clinical key of the shared app state (patients, records, vitals, ...);
//   4. read properties of the canonical longitudinal snapshot (it may only be used as a refresh dependency).
// Fail-closed: anything new needs a conscious allowlist entry with a reason, not a silent import.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, relative } from 'node:path'

const EXTS = ['.ts', '.tsx', '/index.ts', '/index.tsx', '.mts', '']
const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g
const API_CALL_RE = /\bapi\.([A-Za-z0-9_]+)\s*\(/g

/** Clinical-record code: folders whose purpose is patient records, EMR or the care workspace. */
export const BANNED_MODULES = /(?:^|\/)src\/(?:domains\/(?:clinical-operations|clinical-review|emr)|pages\/clinical|components\/clinical)\//

/** Reachable clinical-folder modules that read no patient data, each with its reason. */
export const ALLOWED_MODULES = new Map([
  ['src/components/clinical/ConsultChat.tsx', 'generic realtime consult room (WebSocket + WebRTC): takes only a room id and reads no clinical record; patient-initiated'],
])

/** `api.<method>()` calls For You may make. Anything else is a conscious decision, added here with a reason. */
export const ALLOWED_API_METHODS = new Map([
  ['getSportsScores', 'public sports scores; no personal or clinical data'],
])

/** Shared modules that hold clinical data for other surfaces; their internals are not scanned, their USE by For You is. */
export const GATEWAY_MODULES = new Set(['src/lib/store.tsx', 'src/lib/useLongitudinalState.ts', 'src/lib/api.ts'])

/** Clinical keys of AppState (src/lib/types.ts). `selfVitals` (self-entered, personal) is a different key from `vitals` (clinical). */
export const CLINICAL_STATE_KEYS = ['patients', 'activePatientId', 'vitals', 'supportive', 'records', 'education', 'consults']
const STATE_KEY_RE = new RegExp(`\\b(?:state|store\\??\\.state)\\??\\.(${CLINICAL_STATE_KEYS.join('|')})\\b`, 'g')
const STATE_DESTRUCTURE_RE = /\{([^}]*)\}\s*=\s*(?:state|store\??\.state)\b/g
const SNAPSHOT_HOOK_RE = /(?:const|let)\s+(\w+)\s*=\s*(?:useOptionalLongitudinalState|useLongitudinalState)\(\)/g

function resolveImport(from, spec) {
  const base = resolve(dirname(from), spec.replace(/\.(js|ts|tsx)$/, ''))
  for (const e of EXTS) { const p = base + e; if (existsSync(p) && /\.(tsx?|mts)$/.test(p)) return p }
  return null
}

/** Breadth-first closure over relative imports (static and dynamic). Returns Map(file -> parent). */
export function reachable(entries) {
  const seen = new Map(entries.map((e) => [e, null])); const queue = [...entries]
  while (queue.length) {
    const file = queue.shift(); let src
    try { src = readFileSync(file, 'utf8') } catch { continue }
    for (const m of src.matchAll(IMPORT_RE)) {
      const target = resolveImport(file, m[1] || m[2])
      if (target && !seen.has(target)) { seen.set(target, file); queue.push(target) }
    }
  }
  return seen
}

export function firewallViolations({ root, entries, banned = BANNED_MODULES, allowedModules = ALLOWED_MODULES, allowedApi = ALLOWED_API_METHODS, gateways = GATEWAY_MODULES }) {
  const seen = reachable(entries.map((e) => resolve(root, e))); const out = []
  const chain = (f) => { const c = []; for (let x = f; x; x = seen.get(x)) c.unshift(relative(root, x)); return c.join(' -> ') }
  for (const file of seen.keys()) {
    const rel = relative(root, file)
    if (banned.test('/' + rel) && !allowedModules.has(rel)) out.push(`clinical module reachable from For You: ${chain(file)}`)
    if (gateways.has(rel)) continue
    const src = readFileSync(file, 'utf8')
    for (const m of src.matchAll(API_CALL_RE)) {
      if (!allowedApi.has(m[1])) out.push(`For You calls api.${m[1]}() which is not on the non-clinical allowlist: ${rel}`)
    }
    for (const m of src.matchAll(STATE_KEY_RE)) out.push(`For You reads clinical state key "${m[1]}": ${rel}`)
    for (const m of src.matchAll(STATE_DESTRUCTURE_RE)) {
      for (const part of m[1].split(',')) {
        const key = part.trim().split(/[:=\s]/)[0]
        if (CLINICAL_STATE_KEYS.includes(key)) out.push(`For You destructures clinical state key "${key}": ${rel}`)
      }
    }
    for (const m of src.matchAll(SNAPSHOT_HOOK_RE)) {
      if (new RegExp(`\\b${m[1]}\\??\\.`).test(src)) out.push(`For You reads properties of the canonical longitudinal snapshot "${m[1]}" (use it only as a refresh dependency): ${rel}`)
    }
  }
  return out
}

function forYouEntries(root) {
  const dir = join(root, 'src/components/foryou')
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/components/foryou/${f}`) : []
  return ['src/pages/social/ForYouHub.tsx', 'src/components/ForYouOmniFeed.tsx', ...files].filter((f) => existsSync(join(root, f)))
}

test('For You reaches no clinical-record module and calls only allowlisted non-clinical APIs', () => {
  const entries = forYouEntries(process.cwd())
  assert.ok(entries.length >= 3, 'For You entry files not found: the guard would pass vacuously')
  assert.deepEqual(firewallViolations({ root: process.cwd(), entries }), [])
})

test('every allowlisted module and the entry set still exist (no stale or vacuous allowlist)', () => {
  for (const f of ALLOWED_MODULES.keys()) assert.ok(existsSync(f), `allowlisted module missing, remove it: ${f}`)
  for (const [k, why] of [...ALLOWED_MODULES, ...ALLOWED_API_METHODS]) assert.ok(why.length > 20, `allowlist entry needs a real reason: ${k}`)
})

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'fyfw-'))
  for (const [p, body] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), body) }
  return root
}

test('negative control: a transitive import of a clinical module is reported with its chain', () => {
  const root = fixture({
    'src/pages/social/ForYouHub.tsx': "import { Feed } from '../../components/Feed'\n",
    'src/components/Feed.tsx': "import { Hub } from './foryou/Hub'\n",
    'src/components/foryou/Hub.tsx': "import { Soap } from '../clinical/SoapNote'\n",
    'src/components/clinical/SoapNote.tsx': 'export const Soap = 1\n',
  })
  const v = firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'] })
  assert.equal(v.length, 1)
  assert.match(v[0], /ForYouHub\.tsx -> src\/components\/Feed\.tsx -> src\/components\/foryou\/Hub\.tsx -> src\/components\/clinical\/SoapNote\.tsx/)
})

test('negative control: lazy imports and EMR/domain modules are caught too, an allowlisted module is not', () => {
  const root = fixture({
    'src/pages/social/ForYouHub.tsx': "const A = () => import('../../domains/emr/encounter')\nimport { C } from '../../components/clinical/ConsultChat'\n",
    'src/domains/emr/encounter.ts': 'export const e = 1\n',
    'src/components/clinical/ConsultChat.tsx': 'export const C = 1\n',
  })
  const v = firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'] })
  assert.equal(v.length, 1); assert.match(v[0], /domains\/emr\/encounter\.ts/)
  assert.equal(firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'], allowedModules: new Map() }).length, 2, 'without the allowlist the same module is a violation')
})

test('negative control: a non-allowlisted api method is reported, the allowlisted one is not (paired)', () => {
  const root = fixture({
    'src/pages/social/ForYouHub.tsx': "api.getSportsScores('x')\n",
    'src/pages/social/Leaky.tsx': "api.getPatientRecord('p')\n",
  })
  assert.deepEqual(firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'] }), [])
  const v = firewallViolations({ root, entries: ['src/pages/social/Leaky.tsx'] })
  assert.equal(v.length, 1); assert.match(v[0], /api\.getPatientRecord\(\).*Leaky\.tsx/)
})

test('negative control: clinical state keys (access and destructuring) are reported, personal keys are not', () => {
  const root = fixture({
    'src/pages/social/A.tsx': "const { state } = useStore()\nconst n = state.posts.length + state.selfVitals.length\n",
    'src/pages/social/B.tsx': "const { state } = useStore()\nconst r = state.records.length\n",
    'src/pages/social/C.tsx': "const { patients, posts } = state\n",
    'src/pages/social/D.tsx': "const x = store?.state.vitals\n",
  })
  assert.deepEqual(firewallViolations({ root, entries: ['src/pages/social/A.tsx'] }), [], 'personal keys (posts, selfVitals) must not be flagged')
  assert.match(firewallViolations({ root, entries: ['src/pages/social/B.tsx'] })[0], /clinical state key "records".*B\.tsx/)
  assert.match(firewallViolations({ root, entries: ['src/pages/social/C.tsx'] })[0], /destructures clinical state key "patients"/)
  assert.match(firewallViolations({ root, entries: ['src/pages/social/D.tsx'] })[0], /clinical state key "vitals"/)
})

test('negative control: the longitudinal snapshot may be a dependency but not read', () => {
  const root = fixture({
    'src/pages/social/Ok.tsx': "const longitudinal = useOptionalLongitudinalState()\nconst v = useMemo(() => 1, [longitudinal])\n",
    'src/pages/social/Bad.tsx': "const snap = useLongitudinalState()\nconst d = snap.encounters\n",
  })
  assert.deepEqual(firewallViolations({ root, entries: ['src/pages/social/Ok.tsx'] }), [])
  assert.match(firewallViolations({ root, entries: ['src/pages/social/Bad.tsx'] })[0], /longitudinal snapshot "snap"/)
})

test('gateway modules are not scanned for what they contain, only how For You uses them', () => {
  const root = fixture({
    'src/pages/social/ForYouHub.tsx': "import { useStore } from '../../lib/store'\n",
    'src/lib/store.tsx': "api.saveRecordRemote(1)\nconst a = state.records\n",
  })
  assert.deepEqual(firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'] }), [])
  assert.equal(firewallViolations({ root, entries: ['src/pages/social/ForYouHub.tsx'], gateways: new Set() }).length, 2, 'without the gateway rule the same file is flagged')
})
