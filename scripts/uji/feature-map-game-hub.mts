import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  ALL_FEATURE_WIDGETS,
  FEATURE_MAP,
  FEATURE_MAP_BLOCKED_ROUTES,
  FEATURE_MAP_LIMIT,
  allFeatureWidgetsForCategory,
  auditFeatureMap,
  featureMapNodes,
  featureMapWorlds,
  featureOrbitPage,
  featureOrbitPageCount,
  minimumOrbitGapPx,
  orbitLayout,
  routesFromRouterSource,
  type FeatureMapNode,
} from '../../src/lib/navigation/featureMap.ts'
import { SUPER_PAGES, type SuperPageId } from '../../src/lib/superPages.ts'

const mainSource = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')
const launcherSource = readFileSync(new URL('../../src/components/ui/SuperPageLauncher.tsx', import.meta.url), 'utf8')
const orbitSource = readFileSync(new URL('../../src/components/ui/FeatureMapOrbit.tsx', import.meta.url), 'utf8')
const orbitCss = readFileSync(new URL('../../src/styles/feature-map-orbit.css', import.meta.url), 'utf8')

const FORBIDDEN_UI_COPY = /\b(lokal|compliant|compliance|certified|tersertifikasi|kepatuhan|hipaa|fda|terverifikasi)\b/i

export function auditFeatureMapUiSources({
  launcher,
  orbit,
  css,
}: {
  launcher: string
  orbit: string
  css: string
}): string[] {
  const problems: string[] = []
  if (!/lazy\(\(\)\s*=>\s*import\(['"]\.\/FeatureMapOrbit['"]\)\)/.test(launcher)) {
    problems.push('SuperPageLauncher does not lazy-load FeatureMapOrbit')
  }
  if (!/<Suspense\b/.test(launcher)) {
    problems.push('SuperPageLauncher missing Suspense fallback for lazy FeatureMapOrbit')
  }
  const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  const orbitCode = stripComments(orbit)
  const launcherCode = stripComments(launcher)
  if (/from\s+['"]three['"]|webgl|WebGLRenderingContext/i.test(orbitCode)) {
    problems.push('FeatureMapOrbit requires WebGL instead of pure DOM/SVG fallback')
  }
  if (!/className="dark pmd-feature-map"/.test(orbitCode)) {
    problems.push('FeatureMapOrbit dark surface missing explicit dark marker')
  }
  if (!/event\.key === 'Escape'/.test(orbitCode)) {
    problems.push('FeatureMapOrbit missing keyboard Escape return to orbit')
  }
  if (!/min-height:\s*44px/.test(css) || !/min-h-\[44px\]/.test(launcherCode)) {
    problems.push('touch target >=44px floor missing from feature map controls')
  }
  if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css)) {
    problems.push('FeatureMapOrbit CSS missing reduced-motion fallback')
  }
  const visibleCopyOnly = `${launcherCode}\n${orbitCode}`
  if (FORBIDDEN_UI_COPY.test(visibleCopyOnly)) {
    problems.push('feature map UI contains forbidden local/unverified compliance wording')
  }
  return problems
}

// ── 1. POSITIVE: canonical map, full-catalog visual widgets & real router inventory pass completely.
const realRoutes = routesFromRouterSource(mainSource)
const realRouteSet = new Set(realRoutes)
assert.ok(realRoutes.length >= 200, `router inventory unexpectedly small (${realRoutes.length})`)
assert.deepEqual(auditFeatureMap(FEATURE_MAP, { routes: realRoutes }), [])

const worlds = featureMapWorlds()
assert.deepEqual(worlds.map((world) => world.id), ['body', 'clinical', 'for-you'], 'orbit on Home offers the other three superpages')
assert.equal(Object.keys(FEATURE_MAP).length, SUPER_PAGES.length, 'every canonical super-page must be mapped')
for (const page of SUPER_PAGES) {
  const nodes = featureMapNodes(page.id)
  assert.ok(nodes.length >= 1 && nodes.length <= FEATURE_MAP_LIMIT, `${page.id} has ${nodes.length} nodes`)
  const allWidgets = allFeatureWidgetsForCategory(page.id)
  assert.ok(allWidgets.length >= nodes.length, `${page.id} widget catalog smaller than orbit nodes`)
  const pages = featureOrbitPageCount(page.id)
  for (let p = 0; p < pages; p += 1) {
    const slice = featureOrbitPage(page.id, p)
    assert.ok(slice.length >= 1 && slice.length <= FEATURE_MAP_LIMIT, `${page.id} page ${p} exceeds ${FEATURE_MAP_LIMIT}`)
  }
}

assert.ok(ALL_FEATURE_WIDGETS.length >= 150, `expected >= 150 visual feature widgets, got ${ALL_FEATURE_WIDGETS.length}`)
// Former orbit features that no longer fit a six-choice orbit stay reachable through the catalog.
const catalogRoutes = new Set(ALL_FEATURE_WIDGETS.map((widget) => widget.to.split('?')[0]))
for (const route of ['/body-explorer', '/electrophysiology', '/frontier-health', '/med-reminders', '/pharmacy', '/clinical-scores', '/osce-ukmppd', '/knowledge-bridge', '/wellness-hub', '/messages', '/clubs', '/logs']) {
  assert.ok(catalogRoutes.has(route), `${route} dropped out of the feature catalog`)
}
for (const widget of ALL_FEATURE_WIDGETS) {
  const path = widget.to.split('?')[0]
  assert.ok(realRouteSet.has(path), `widget route ${path} missing from main.tsx`)
  assert.ok(!FEATURE_MAP_BLOCKED_ROUTES.has(path), `blocked route ${path} leaked into widget catalog`)
  assert.equal(widget.chartValues.length, 6, `widget ${widget.id} must carry 6 chart points`)
  assert.ok(!FORBIDDEN_UI_COPY.test(widget.label) && !FORBIDDEN_UI_COPY.test(widget.cue), `widget ${widget.id} has forbidden copy`)
}

assert.deepEqual(
  auditFeatureMapUiSources({ launcher: launcherSource, orbit: orbitSource, css: orbitCss }),
  [],
  'real feature-map UI sources failed structural audit',
)

// ── 2. BOUNDARY: radial geometry, touch clearance, and exact limits.
assert.deepEqual(orbitLayout(0), [])
assert.deepEqual(orbitLayout(-2), [])
assert.deepEqual(orbitLayout(1.5), [])
assert.deepEqual(orbitLayout(1), [{ x: 50, y: 13 }])
assert.equal(minimumOrbitGapPx(1, 340), Number.POSITIVE_INFINITY)

const sixPoints = orbitLayout(6, 37)
assert.equal(sixPoints.length, 6)
for (const pt of sixPoints) {
  assert.ok(pt.x >= 10 && pt.x <= 90 && pt.y >= 10 && pt.y <= 90, `orbit point clipped: ${JSON.stringify(pt)}`)
}
const mobileGap = minimumOrbitGapPx(6, 340, 37)
assert.ok(mobileGap >= 110, `mobile orbit gap too tight (${mobileGap.toFixed(1)}px) for >=44px targets`)

const cloneMap = (): Record<SuperPageId, FeatureMapNode[]> =>
  Object.fromEntries(
    Object.entries(FEATURE_MAP).map(([k, v]) => [k, v.map((n) => ({ ...n }))]),
  ) as Record<SuperPageId, FeatureMapNode[]>

// Exact word-count boundaries: 3-word label + 6-word cue pass; 4-word label + 7-word cue fail.
{
  const atLimit = cloneMap()
  atLimit.body[0] = { id: 'health-data', label: 'One Two Three', cue: 'One two three four five six', to: '/health-data' }
  assert.deepEqual(auditFeatureMap(atLimit, { routes: realRoutes }), [])

  const overLabel = cloneMap()
  overLabel.body[0] = { id: 'health-data', label: 'One Two Three Four', cue: 'Short cue', to: '/health-data' }
  assert.ok(auditFeatureMap(overLabel, { routes: realRoutes }).some((p) => p.includes('label over 3 words')))

  const overCue = cloneMap()
  overCue.body[0] = { id: 'health-data', label: 'Data', cue: 'One two three four five six seven', to: '/health-data' }
  assert.ok(auditFeatureMap(overCue, { routes: realRoutes }).some((p) => p.includes('cue over 6 words')))
}

// ── 3. NEGATIVE (PAIRED): every rule must reject its exact violation by name.
{
  const sevenNodes = cloneMap()
  sevenNodes.body.push({ id: 'extra', label: 'Extra', cue: 'Too many', to: '/gene-info' })
  assert.ok(auditFeatureMap(sevenNodes, { routes: realRoutes }).some((p) => p.includes('7 choices > 6')))

  for (const blocked of ['/visit-os', '/poli', '/owner', '/doctor-review']) {
    assert.ok(FEATURE_MAP_BLOCKED_ROUTES.has(blocked))
    const withBlocked = cloneMap()
    withBlocked.body[0] = { id: 'blocked-test', label: 'Blocked', cue: 'Should fail', to: blocked }
    assert.ok(
      auditFeatureMap(withBlocked, { routes: [...realRoutes, blocked] }).some((p) => p.includes('blocked')),
      `blocked route ${blocked} slipped through`,
    )
  }

  const invented = cloneMap()
  invented.clinical[0] = { id: 'ghost', label: 'Ghost', cue: 'Missing route', to: '/new-top-page' }
  assert.ok(auditFeatureMap(invented, { routes: realRoutes }).some((p) => p.includes('does not exist in the router')))

  // The For You firewall: a medical record never sits under For You.
  const wrongCat = cloneMap()
  wrongCat['for-you'][0] = { id: 'misplaced', label: 'Record', cue: 'Wrong group', to: '/emr' }
  assert.ok(auditFeatureMap(wrongCat, { routes: realRoutes }).some((p) => p.includes('resolves to clinical')))

  const duplicate = cloneMap()
  duplicate.clinical.push({ id: 'dup', label: 'Atlas', cue: 'Dup route', to: '/body-exposure' })
  assert.ok(auditFeatureMap(duplicate, { routes: realRoutes }).some((p) => p.includes('already mapped')))

  for (const word of ['Mode lokal', 'HIPAA ready', 'Certified medical']) {
    const badCopy = cloneMap()
    badCopy.body[0] = { id: 'health-data', label: 'Data', cue: word, to: '/health-data' }
    assert.ok(
      auditFeatureMap(badCopy, { routes: realRoutes }).some((p) => p.includes('forbidden copy')),
      `forbidden copy "${word}" slipped through`,
    )
  }

  const unknownCat = { ...cloneMap(), magic: [{ id: 'x', label: 'X', cue: 'Y', to: '/emr' }] }
  assert.ok(auditFeatureMap(unknownCat, { routes: realRoutes }).some((p) => p.includes('not a canonical category')))
  assert.ok(auditFeatureMap(FEATURE_MAP, { routes: [] }).includes('router inventory is empty'))
}

// ── 4. SABOTAGED GATE VERIFICATION: break UI sources and assert gate catches each one.
{
  const noLazy = launcherSource.replace("lazy(() => import('./FeatureMapOrbit'))", 'FeatureMapOrbit')
  assert.notEqual(noLazy, launcherSource)
  assert.ok(
    auditFeatureMapUiSources({ launcher: noLazy, orbit: orbitSource, css: orbitCss }).some((p) => p.includes('lazy-load')),
    'sabotage removing lazy() was not caught',
  )

  const withWebgl = `${orbitSource}\n// test\nconst ctx = canvas.getContext('webgl2')`
  assert.ok(
    auditFeatureMapUiSources({ launcher: launcherSource, orbit: withWebgl, css: orbitCss }).some((p) => p.includes('WebGL')),
    'sabotage injecting WebGL was not caught',
  )

  const noDark = orbitSource.replace('className="dark pmd-feature-map"', 'className="pmd-feature-map"')
  assert.notEqual(noDark, orbitSource)
  assert.ok(
    auditFeatureMapUiSources({ launcher: launcherSource, orbit: noDark, css: orbitCss }).some((p) => p.includes('dark marker')),
    'sabotage stripping dark marker was not caught',
  )

  const withLokal = orbitSource.replace('Panacea worlds', 'Mode lokal')
  assert.notEqual(withLokal, orbitSource)
  assert.ok(
    auditFeatureMapUiSources({ launcher: launcherSource, orbit: withLokal, css: orbitCss }).some((p) => p.includes('forbidden')),
    'sabotage injecting "lokal" was not caught',
  )
}


const astralSource = readFileSync(new URL('../../src/components/ui/AstralChartMatrix.tsx', import.meta.url), 'utf8')
for (const chartType of ['donut', 'gauge', 'waterfall', 'comparison', 'vein', 'heatmap', 'stacked', 'bubble', 'area', 'radar', 'diverging']) {
  assert.ok(astralSource.includes(`data-chart-type="${chartType}"`), `AstralChartMatrix missing ${chartType} chart`)
}
for (const bridgeRoute of ['/fitness-hub', '/clinical-hub', '/?t=for-you', '/body-exposure', '/body-explorer']) {
  assert.ok(astralSource.includes(`to: '${bridgeRoute}'`), `AstralChartMatrix missing BodyExposure bridge ${bridgeRoute}`)
}
assert.ok(orbitSource.includes('radialWedgePath('), 'FeatureMapOrbit missing concentric segmented radial action wheel wedges')

console.log(`feature-map-game-hub: 4 superpages, ${ALL_FEATURE_WIDGETS.length} visual widgets, ${realRoutes.length} real routes verified, mobile gap ${mobileGap.toFixed(1)}px, positive+negative+boundary+sabotage PASS`)
