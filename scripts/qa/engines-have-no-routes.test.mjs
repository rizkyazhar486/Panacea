// Blueprint: "9 internal intelligence engines (backend only - no UI pages)". The nine engines are capabilities of one
// Reality Digital Twin, not products or destinations. This pins the route side: no route path may be named after an
// engine. (Panels INSIDE a superpage, e.g. a causal explorer in Body, are allowed; only top-level routes are guarded.)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export const ENGINE_NAMES = ['aesculapius', 'genesis', 'neurogenesis', 'ai-synthesis', 'aisynthesis', 'prometheus', 'omnivita', 'omnicausalis', 'omniversal', 'aureum']
const ENGINE_RE = new RegExp(`(?:^|[/-])(?:${ENGINE_NAMES.join('|')})(?:$|[/?#-])`, 'i')

export const engineRoutes = (paths) => paths.filter((p) => ENGINE_RE.test(p))

const prefetchKeys = () => [...readFileSync('src/app/petaPrefetchRute.gen.ts', 'utf8').matchAll(/^\s+"(\/[^"]*)":\s*\(\)/gm)].map((m) => m[1])
const mainPaths = () => [...readFileSync('src/main.tsx', 'utf8').matchAll(/\bpath="([^"]*)"/g)].map((m) => m[1])

test('no route in the prefetch map or in main.tsx is named after an intelligence engine', () => {
  const a = prefetchKeys(), b = mainPaths()
  assert.ok(a.length >= 100, `route map looks empty (${a.length}); the guard would pass vacuously`)
  assert.ok(b.length >= 50, `main.tsx routes not found (${b.length}); the guard would pass vacuously`)
  assert.deepEqual(engineRoutes(a), [])
  assert.deepEqual(engineRoutes(b), [])
})

test('negative control: engine-named routes are caught, look-alike words are not (paired)', () => {
  assert.deepEqual(engineRoutes(['/omnicausalis', '/body/prometheus-lab', '/ai-synthesis?x=1', '/genesis/start', '/aureum-century']).length, 5)
  assert.deepEqual(engineRoutes(['/oncogenesis', '/pathogenesis-atlas', '/neurogenesis'.replace('neuro', 'x')]), [], 'words that merely contain an engine name are not engine routes')
  assert.deepEqual(engineRoutes(['/tubuh', '/clinical-hub', '/chatbot', '/obat-genetik', '/paper-clinis']), [])
})
