/**
 * Clinical must show its text and tools without waiting for the 3D library.
 *
 * F1 on main (4840ff9) failed because `#/clinical-hub` stayed at 82 characters while the three.js chunk was loading: the page
 * imported the 3D body directly, so the route could not render before three.js and its model loaders had arrived.
 * This walks the static import graph of the page; a lazy `import()` does not count, a plain `import` does.
 *
 *   node --experimental-transform-types --no-warnings --import=file://$PWD/scripts/uji/typescript-resolver.mjs scripts/uji/clinical-hub-text-before-3d.mts
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'

const resolve = (from: string, spec: string): string | null => {
  const base = normalize(join(dirname(from), spec))
  for (const end of ['', '.tsx', '.ts', '/index.ts', '/index.tsx', '.js', '.mjs']) if (existsSync(base + end) && statSync(base + end).isFile()) return base + end
  return null
}

function staticPathTo(start: string, wanted: RegExp): string[] | null {
  const parent = new Map<string, string | null>([[start, null]])
  const queue = [start]
  while (queue.length) {
    const file = queue.shift()!
    if (!/\.(tsx?|m?js)$/.test(file)) continue
    for (const m of readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\s*from\s*)?['"]([^'"]+)['"]/gm)) {
      if (m[1]) continue
      if (wanted.test(m[2])) {
        const path = [m[2]]
        for (let at: string | null | undefined = file; at; at = parent.get(at)) path.push(at)
        return path
      }
      const next = m[2].startsWith('.') ? resolve(file, m[2]) : null
      if (next && !parent.has(next)) { parent.set(next, file); queue.push(next) }
    }
  }
  return null
}

const THREE = /^(three($|\/)|@react-three\/)/
// Positive control: the detector must see three.js where it really is imported.
assert.ok(staticPathTo('src/components/PersonalBodyUnifiedSurface.tsx', THREE), 'the detector no longer finds three.js behind the 3D body')
assert.equal(staticPathTo('src/pages/clinical/ClinicalHub.tsx', THREE)?.join(' <- ') ?? null, null, 'Clinical waits for three.js again')
console.log('clinical-hub-text-before-3d: PASS')
