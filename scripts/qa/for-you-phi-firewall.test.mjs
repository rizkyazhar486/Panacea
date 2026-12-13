// For You is the isolated personal space behind the hard PHI firewall: records,
// EMR and clinical views stay in Clinical. This gate checks the firewall at the
// three places it can break: routes, the personal body surface, and every For
// You page that mounts that surface.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { superPageForRoute } from '../../src/lib/superPages.ts'
import { productSpaceForRoute } from '../../src/lib/productSpaces.ts'
import {
  PERSONAL_BODY_CLINICAL_ROUTE,
  PERSONAL_BODY_FOCUS,
  personalBodyFocusOptions,
  personalBodyProjectorDomain,
  resolvePersonalBodyFocus,
} from '../../src/components/digital-twin/personalBodyFocus.ts'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const ROUTES = [...new Set(
  [...read('src/main.tsx').matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]).filter((r) => r !== '*'),
)]

// Route -> page module, from the generated prefetch map, following one-line
// `export * from './x'` re-export files to the module that holds the page.
function routeModules() {
  const map = new Map()
  for (const m of read('src/app/petaPrefetchRute.gen.ts').matchAll(/"([^"]+)": \(\) => import\("\.\.\/([^"]+)"\)/g)) {
    map.set(m[1], resolveModule(`src/${m[2]}`))
  }
  return map
}

function resolveModule(base) {
  const file = ['.tsx', '.ts'].map((ext) => base + ext).find((p) => existsSync(new URL(`../../${p}`, import.meta.url)))
  if (!file) return null
  const reexport = read(file).trim().match(/^export \* from '(\.[^']+)'$/m)
  if (!reexport || read(file).trim().split('\n').length > 2) return file
  const dir = file.slice(0, file.lastIndexOf('/'))
  return resolveModule(new URL(reexport[1], `file:///${dir}/`).pathname.slice(1))
}

test('records, EMR and clinical routes never resolve to For You', () => {
  assert.ok(ROUTES.length >= 200, `router inventory too small: ${ROUTES.length}`)
  const careRoutes = ROUTES.filter((route) => productSpaceForRoute(route, '') === 'care')
  assert.ok(careRoutes.length > 0, 'no care-space routes found; the check would pass vacuously')
  for (const route of [...careRoutes, '/emr', '/clinical-hub', '/care-episode', '/my-materials', '/chatbot']) {
    assert.notEqual(superPageForRoute(route), 'for-you', `${route} leaked into For You`)
  }
})

test('a firewalled personal body surface never opens the Clinical view', () => {
  for (const mode of ['full', 'overview']) {
    for (const { id } of PERSONAL_BODY_FOCUS) {
      assert.notEqual(resolvePersonalBodyFocus(id, mode, 'firewalled'), 'clinical', `${mode}/${id}`)
      assert.notEqual(personalBodyProjectorDomain(id, mode, 'firewalled'), 'pathophysiology', `${mode}/${id}`)
    }
  }
  assert.deepEqual(personalBodyFocusOptions('firewalled').map((item) => item.id), ['identity', 'anatomy'])
  assert.equal(PERSONAL_BODY_CLINICAL_ROUTE, '/clinical-hub')
  assert.equal(superPageForRoute(PERSONAL_BODY_CLINICAL_ROUTE), 'clinical', 'the link out must land on the Clinical superpage')
})

test('the same surface keeps its Clinical view where clinical access is inline', () => {
  assert.equal(resolvePersonalBodyFocus('clinical', 'full', 'inline'), 'clinical')
  assert.equal(personalBodyProjectorDomain('clinical', 'full', 'inline'), 'pathophysiology')
  assert.deepEqual(personalBodyFocusOptions('inline').map((item) => item.id), ['identity', 'anatomy', 'clinical'])
  // Overview mode only ever shows the person, whatever access is.
  assert.equal(personalBodyProjectorDomain('clinical', 'overview', 'inline'), 'personal-avatar')
})

test('the Clinical view really reaches EMR records, so the firewall guards something', () => {
  const projector = read('src/pages/bodyhub/UnifiedHumanSimulationProjector.tsx')
  assert.match(projector, /case 'pathophysiology':[\s\S]*?<PathophysiologyNetworkPanel/)
  assert.match(read('src/pages/bodyhub/PathophysiologyNetworkPanel.tsx'), /<UniversalDiseaseTwinBridgePanel/)
  assert.match(read('src/pages/bodyhub/UniversalDiseaseTwinBridgePanel.tsx'), /state\.records\[/)
})

test('the surface takes its views and projector domain from the firewall helpers', () => {
  const surface = read('src/components/digital-twin/PersonalBodyUnifiedSurface.tsx')
  assert.match(surface, /personalBodyFocusOptions\(clinicalAccess\)/)
  assert.match(surface, /const domain = personalBodyProjectorDomain\(focus, mode, clinicalAccess\)/)
  assert.match(surface, /setFocus\(resolvePersonalBodyFocus\(item\.id, mode, clinicalAccess\)\)/)
  assert.doesNotMatch(surface, /requestedDomain=\{['"]pathophysiology['"]\}/)
  assert.doesNotMatch(surface, /const FOCUS\b/, 'a local focus list would bypass the firewall helpers')
})

test('every For You page that mounts the personal body surface firewalls it', () => {
  const modules = routeModules()
  const forYouFiles = new Set(
    ROUTES.filter((route) => superPageForRoute(route) === 'for-you').map((route) => modules.get(route)).filter(Boolean),
  )
  assert.ok(forYouFiles.has('src/pages/dashboard/Profile.tsx'), 'Profile no longer maps to For You; recheck the firewall scope')

  let mounts = 0
  for (const file of forYouFiles) {
    for (const tag of read(file).match(/<PersonalBodyUnifiedSurface\b[\s\S]*?\/>/g) ?? []) {
      mounts += 1
      assert.match(tag, /clinicalAccess="firewalled"/, `${file} mounts the personal body surface without the firewall: ${tag}`)
      assert.doesNotMatch(tag, /defaultFocus="clinical"/, `${file} asks For You for the Clinical view: ${tag}`)
    }
  }
  assert.ok(mounts >= 2, `expected the For You profile mounts, found ${mounts}`)
})

test('the mount check catches an unfirewalled For You mount', () => {
  const bad = '<PersonalBodyUnifiedSurface defaultFocus="clinical" shareable cameraCapture />'
  assert.doesNotMatch(bad, /clinicalAccess="firewalled"/)
  assert.match(bad, /defaultFocus="clinical"/)
})
