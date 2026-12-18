// Cell Lab: the organelle tab opens on the real electron-microscopy cell, not only
// the primitive teaching diagram, and picking an organelle isolates its segmentation.
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { SPECIMENS } from '../../src/domains/body-exposure/engine/scale/scaleLadder.ts'
import { REAL_CELL_CLASS, realCellHidden } from '../../src/domains/body-exposure/engine/scale/realCellView.ts'

const page = readFileSync('src/pages/bodyhub/CellLab.tsx', 'utf8')
const cell = SPECIMENS['cell-macrophage']!
assert.equal(cell.licence, 'CC BY 4.0')
assert.ok(existsSync(`public${cell.url}`), 'the real cell file ships with the app')
assert.match(readFileSync('public/scale/CREDITS.txt', 'utf8'), /cell-macrophage\.glb[\s\S]{0,400}licence: CC BY 4\.0/)

assert.match(page, /useState<'nyata' \| 'diagram'>\('nyata'\)/, 'the real cell is the default view')
assert.match(page, /<ScaleViewer specimen=\{SPECIMENS\['cell-macrophage'\]!\} atomStyle="element" hiddenClasses=\{hiddenReal\} \/>/)
assert.match(page, /useMemo\(\(\) => realCellHidden\(organel\), \[organel\]\)/, 'stable set, so the viewer does not redraw every render')
assert.match(page, /const ScaleViewer = lazy\(/, 'the 3D viewer loads only when the tab opens')
assert.match(page, /OpenOrganelle, Janelia COSEM, dataset jrc_macrophage-2 \(CC BY 4\.0\)/, 'source and licence shown next to the cell')
assert.match(page, /not taken from you/)

for (const c of realCellHidden(null)) assert.equal(c, 'er_seg', 'overview hides only the dense ER')
const mito = realCellHidden('mitokondria')
assert.equal(mito.has('mito_seg'), false)
assert.deepEqual([...mito].sort(), ['er_seg', 'golgi_seg', 'nucleus_seg', 'pm_seg'], 'picking mitochondria shows only mitochondria')
assert.equal(realCellHidden('ribosom').has('mito_seg'), false, 'an organelle the dataset does not segment falls back to the overview')
for (const cls of Object.values(REAL_CELL_CLASS) as string[]) assert.ok(cell.classes?.includes(cls), `${cls} is a class in the file`)

console.log('cell-lab-real-cell: real FIB-SEM macrophage is the default, licence shown, organelle pick isolates its segmentation')
