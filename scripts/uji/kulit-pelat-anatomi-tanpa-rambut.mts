import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const b3d = await readFile(new URL('../../src/components/bodyhub/Body3D.tsx', import.meta.url), 'utf8')
const glb = await readFile(new URL('../../public/anatomy/surface.glb', import.meta.url))
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'))
const names: string[] = json.nodes.map((n: { name?: string }) => n.name ?? '')

// The skin layer is a surface-anatomy plate: every cosmetic node in the source file is matched and hidden.
const dressing = /^(Hairs of head|Pubic hairs|Eyelashes|Hairs of eyebrow|Take a picture)/
assert.match(b3d, /const SKIN_DRESSING = \/\^\(Hairs of head\|Pubic hairs\|Eyelashes\|Hairs of eyebrow\|Take a picture\)\//)
for (const cosmetic of ['Hairs of head', 'Pubic hairs', 'Eyelashes.l', 'Hairs of eyebrow.r']) {
  assert.ok(names.includes(cosmetic), `${cosmetic} is still in surface.glb, so the rule must still hide it`)
  assert.ok(dressing.test(cosmetic))
}
// Regions stay: hiding must not catch the skin regions themselves.
for (const region of ['Pectoral region.l', 'Eyebrow.l', 'Pubic region', 'Scalp']) assert.ok(!dressing.test(region))
assert.match(b3d, /def\.key === 'surface' && SKIN_DRESSING\.test\(name\)/)

// One neutral tone over every skin mesh, with no warm sheen that would tint it back to a cartoon peach.
assert.match(b3d, /if \(def\.key === 'surface'\) clone\.traverse\(\(obj\) => \{ if \(obj instanceof THREE\.Mesh\) plateSkin\(obj\) \}\)/)
assert.match(b3d, /material\.sheen = 0/)

console.log('Skin renders as a neutral surface-anatomy plate: no hair, lashes or brows, no warm sheen.')
