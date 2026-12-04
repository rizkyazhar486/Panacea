import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = async (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8')

test('ruthless simplicity is the final global presentation layer', async () => {
  const html = await source('index.html')
  const v49 = html.indexOf('/panacea-shell-mobile-compact-v49.css')
  const v50 = html.indexOf('/panacea-ruthless-simple-v50.css')
  assert.ok(v49 >= 0, 'v49 shell layer missing')
  assert.ok(v50 > v49, 'v50 must load after prior presentation layers')
})

test('v50 removes ambient gradients, glow and blur from the shared shell', async () => {
  const css = await source('public/ui-iterations/panacea-ruthless-simple-v50.css')
  assert.match(css, /body[\s\S]*background-image:\s*none\s*!important/)
  assert.match(css, /header\.kaca[\s\S]*backdrop-filter:\s*none\s*!important/)
  assert.match(css, /box-shadow:\s*none\s*!important/)
  assert.match(css, /button\[data-pmd-assistive='true'\]::before/)
})

test('simplicity contract preserves safety and progressive disclosure', async () => {
  const doc = await source('DOCS/product/RUTHLESS-SIMPLICITY.md')
  for (const phrase of [
    'One viewport, one focal purpose',
    'Two-step access',
    'No decoration without meaning',
    'One canonical source per concern',
    'Preserve capability, reduce exposure',
    'safety-critical information',
  ]) assert.ok(doc.includes(phrase), `missing simplicity rule: ${phrase}`)
})


test('Body Exposure spatial mode removes the floating assistive control', async () => {
  const shell = await source('src/components/layout/Shell.tsx')
  const superPages = await source('src/lib/superPages.ts')
  const fab = await source('src/components/layout/FabNavigasi.tsx')

  assert.match(
    shell,
    /const spatialSurface = isSpatialSurface\(loc\.pathname, loc\.search\)/,
    'Shell must classify spatial surfaces through the shared rule',
  )
  assert.match(
    superPages,
    /pathname === '\/fitness-hub' && new URLSearchParams\(search\)\.get\('view'\) === 'body-exposure'/,
    'the shared rule must classify the Body Exposure query view as spatial',
  )
  assert.match(
    fab,
    /lokasi\.pathname === '\/fitness-hub'\s*&&\s*new URLSearchParams\(lokasi\.search\)\.get\('view'\) === 'body-exposure'/,
    'assistive navigation must not float over the Body Exposure spatial canvas',
  )
})


test('mobile command bar stays below the PWA safe area', async () => {
  const html = await source('index.html')
  const css = await source('public/ui-iterations/panacea-shell-mobile-compact-v49.css')

  assert.match(html, /viewport-fit=cover/, 'the app opts into edge-to-edge viewport rendering')
  assert.match(
    html,
    /apple-mobile-web-app-status-bar-style[^>]*black-translucent/,
    'standalone iOS intentionally renders beneath the translucent status bar',
  )
  assert.match(
    css,
    /header\.kaca\.panacea-command-bar\s*\{[\s\S]*?top:\s*max\([^;]*env\(safe-area-inset-top\)[^;]*\)\s*!important/,
    'the sticky mobile command bar must offset itself below the device safe-area inset',
  )
})
