import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as compatibility from '../../src/lib/navigation/featureMap.ts'

// A glyph consumer must not evaluate the complete orbit catalog to render one
// ornament. Keep the compatibility exports and deterministic visual function.
const helper = '../../src/lib/navigation/featureVisual.ts'
const source = readFileSync(new URL(helper, import.meta.url), 'utf8')
assert.doesNotMatch(source, /(?:from\s+['"]|import\s*\(\s*['"])/, 'pure feature visual helper must not import the catalog or page state')
const visual = await import(helper)
assert.equal(visual.FEATURE_GLYPH_SVG_PATHS, compatibility.FEATURE_GLYPH_SVG_PATHS)
assert.equal(visual.inferFeatureVisual, compatibility.inferFeatureVisual)
for (const name of ['dashboard/HomeCommandDeck.tsx', 'ui/SuperPageCapabilityRail.tsx']) {
  const consumer = readFileSync(new URL('../../src/components/' + name, import.meta.url), 'utf8')
  assert.match(consumer, /from ['"][^'"]+\/navigation\/featureVisual['"]/, name + ': import only the lightweight visual helper')
  assert.doesNotMatch(consumer, /from ['"][^'"]+\/navigation\/featureMap['"]/, name + ': do not import the entire feature map')
}
assert.equal(visual.inferFeatureVisual('/ecg', 'Heart').glyph, 'heart')
assert.equal(visual.inferFeatureVisual('/sleep', 'Sleep').glyph, 'clock')
assert.deepEqual(visual.inferFeatureVisual('/sleep', 'Sleep'), visual.inferFeatureVisual('/sleep', 'Sleep'))
assert.ok(compatibility.ALL_FEATURE_WIDGETS.length >= 150)
console.log('feature-visual-boundary: no eager catalog from ornament consumers; compatible deterministic exports')
