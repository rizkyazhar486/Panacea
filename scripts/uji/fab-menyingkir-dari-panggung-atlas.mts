import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path: string) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8')
const fab = await read('src/components/layout/FabNavigasi.tsx')
const stage = await read('src/domains/body-exposure/ui/atlas-stage/StageFrame.tsx')
const store = await read('src/lib/interaction/atlasStageInView.ts')

// The button steps aside on phones only while a stage is visible, not for the whole route: /tubuh has the numbers below.
assert.match(fab, /const atlasTerlihat = useAtlasStageInView\(\)/)
assert.match(fab, /if \(atlasTerlihat && window\.innerWidth < 1024\) return null/)

// Both projections of the stage report themselves.
assert.equal(stage.match(/useReportAtlasStageInView\(/g)?.length, 2, 'wide and phone stage must both report visibility')

// The report is viewport intersection, and unmounting releases it so the button comes back.
assert.match(store, /new IntersectionObserver/)
assert.match(store, /observer\.disconnect\(\)\s*\n\s*set\(false\)/)

console.log('Assistive Touch steps aside on phones while an atlas stage is on screen, and returns below it.')
