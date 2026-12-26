import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const SECONDARY_COMPONENTS = [
  'HomeCommandDeck',
  'HomeLiveWidgetRail',
  'HomeRecoveryVisuals',
  'RelWidgetRumah',
  'PanaceaImageSlider',
]

const SOURCE = readFileSync(new URL('../../src/pages/HomeSocialWorkspace.tsx', import.meta.url), 'utf8')

function findViolations(src) {
  const issues = []
  for (const name of SECONDARY_COMPONENTS) {
    const staticRe = new RegExp(`^import\\s+(?:type\\s+)?(?:\\{[^}]*\\b${name}\\b[^}]*\\}|${name})\\s+from\\s+['"]`, 'm')
    if (staticRe.test(src)) issues.push(`static-import:${name}`)
    const lazyRe = new RegExp(`const\\s+${name}\\s*=\\s*lazy\\(`)
    if (!lazyRe.test(src)) issues.push(`missing-lazy:${name}`)
    const suspenseRe = new RegExp(`<Suspense[^>]*>[\\s\\S]{0,160}?<${name}\\s*/>[\\s\\S]{0,80}?</Suspense>`)
    if (!suspenseRe.test(src)) issues.push(`missing-suspense:${name}`)
  }
  if (!/\(activeTab === 'tools' \|\| toolsVisited\)\s*&&\s*\(\s*<Suspense[^>]*>\s*<HomeRecoveryVisuals\s*\/>\s*<\/Suspense>\s*\)/.test(src)) {
    issues.push('unconditional-mount:HomeRecoveryVisuals')
  }
  return issues
}

test('HomeSocialWorkspace lazy-loads all secondary tab components and defers HomeRecoveryVisuals mount', () => {
  assert.deepEqual(findViolations(SOURCE), [])
})

test('negative control: static import of HomeCommandDeck fails', () => {
  const mutated = `import { HomeCommandDeck } from '../components/HomeCommandDeck'\n${SOURCE}`
  assert.ok(findViolations(mutated).includes('static-import:HomeCommandDeck'))
})

test('negative control: unconditional HomeRecoveryVisuals mount fails', () => {
  const mutated = SOURCE.replace(
    "(activeTab === 'tools' || toolsVisited) && (",
    'true && (',
  )
  assert.ok(findViolations(mutated).includes('unconditional-mount:HomeRecoveryVisuals'))
})
