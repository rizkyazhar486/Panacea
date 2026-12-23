// Mandatory build-time regression guard for coupled cross-system multiscale solvers & explorer UI wiring.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const rootDir = new URL('../..', import.meta.url).pathname
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('all 10 analytical solvers (including coupled cascade) and 9x12 multiscale verticals pass numerical & fail-closed checks', () => {
  const out = execFileSync(
    process.execPath,
    ['--import=./scripts/uji/typescript-resolver.mjs', 'scripts/uji/multiscale-reality-biophysics.mts'],
    { cwd: rootDir, encoding: 'utf8' },
  )
  assert.match(out, /10 analytical solvers.*9x12 multiscale verticals.*PASSED/)
})

test('MultiscaleRealityExplorer wires immunology to receptor-ligand binding and respiratory/renal to coupled cascade', () => {
  const ui = read('src/domains/body-exposure/ui/MultiscaleRealityExplorer.tsx')
  assert.match(ui, /computeReceptorLigandBinding/)
  const solver = read('src/domains/body-exposure/multiscale/biophysicsBiochemistrySolvers.ts')
  assert.match(solver, /const met = computeEndocrineMetabolicHomeostasis\(/)
  assert.match(ui, /fastingInsulinUuPerMl: fastingInsulin,/)
  assert.match(ui, /coupledOut\.ok \? coupledOut\.metabolic : coupledOut/)
  assert.doesNotMatch(ui, /computeEndocrineMetabolicHomeostasis|gfrMlPerMin:/)
  assert.match(ui, /Educational simulation unavailable/)
  assert.match(ui, /computeCoupledOrganCascade/)
  assert.match(ui, /data-immuno-binding-lab="v1"/)
  assert.match(ui, /data-endo-metabolic-lab="v1"/)
  assert.match(ui, /data-coupled-cascade-lab="v1"/)
  // Negative control: Immunology pathway must never fall back to Stomach Parietal PPI solver.
  assert.doesNotMatch(ui, /pathway\.solverDomain === 'gi_ppi' \|\| pathway\.solverDomain === 'immuno_binding'/)
})

test('biophysicsBiochemistrySolvers reuses canonical oxygenContentConventions without duplicating 1.34 / 0.003 arithmetic', () => {
  const src = read('src/domains/body-exposure/multiscale/biophysicsBiochemistrySolvers.ts')
  assert.match(src, /oxygenContentMlDl/)
  assert.match(src, /oxygenContentConventions/)
  assert.doesNotMatch(src, /(?<![\w.])1\.34\s*\*|\*\s*1\.34(?![\d.])/)
})
