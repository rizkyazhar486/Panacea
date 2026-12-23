// Feature tiles on Home, Clinical and For You carry a logo and an ornament drawn from a hash of the route.
// The hash used to be printed as "72%" beside features such as AI-EMR, which reads as a measurement nobody made.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ALL_FEATURE_WIDGETS, inferFeatureVisual } from '../../src/lib/navigation/featureMap.ts'

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const TILES = {
  'src/components/ui/SuperPageCapabilityRail.tsx': 'RailMiniChart',
  'src/components/dashboard/HomeCommandDeck.tsx': 'DeckMiniSpark',
  'src/components/ui/FeatureMapOrbit.tsx': 'FeatureMiniChart',
} as const

/** Source of one top-level component, up to its closing brace at column 0. */
function componentSource(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`)
  assert.ok(start >= 0, `${name} is gone; point this gate at the component that draws the tile ornament`)
  return source.slice(start, source.indexOf('\n}\n', start))
}
const printsNumber = (body: string) => /<text\b/.test(body) || /\bpct\b|gaugePct/.test(body)

for (const [file, name] of Object.entries(TILES)) {
  assert.ok(!printsNumber(componentSource(read(file), name)), `${file}: ${name} prints a number that nobody measured`)
}
assert.ok(!('gaugePct' in inferFeatureVisual('/emr', 'AI-EMR')), 'featureMap offers an invented percentage again')
assert.ok(ALL_FEATURE_WIDGETS.every((w) => !('gaugePct' in w)), 'a feature widget carries an invented percentage')

// Negative control: the old ring with its percentage must be caught.
assert.ok(printsNumber('<circle r={8} /><text x="23" y="13">{pct}%</text>'), 'the detector misses the old percentage')

// The orbit map's chart panel fills missing vitals from a model, so it may never claim to be fully observed.
const astral = read('src/components/ui/AstralChartMatrix.tsx')
assert.doesNotMatch(astral, /`OBSERVED ·/, 'the chart panel labels modelled values as observed')
assert.match(astral, /PARTLY OBSERVED · REST SIMULATED/)

console.log(`feature-tiles-no-invented-numbers: ${Object.keys(TILES).length} tile ornaments and ${ALL_FEATURE_WIDGETS.length} widgets print no invented number.`)
