import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { publicBodyAssets } from '../vite/publicBodyAssets.mjs'

test('public builds retain the age index and licensed assets but never copy pediatric GLBs', t => {
  const root = mkdtempSync(join(tmpdir(), 'panacea-build-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const source = join(root, 'public')
  const dir = join(root, 'dist')
  mkdirSync(join(source, 'bodyexposure'), { recursive: true })
  const held = 'bodyexposure/pediatric_child_5y_female.surface.LOD2.glb'
  const kept = ['bodyexposure/body_matrix.json', 'bodyexposure/adult_female.surface.LOD3.glb']
  for (const path of [held, ...kept]) writeFileSync(join(source, path), path)
  const plugin = publicBodyAssets()
  assert.equal(plugin.config().build.copyPublicDir, false)
  plugin.configResolved({ publicDir: source })
  plugin.generateBundle({ dir }, {})
  plugin.writeBundle({ dir })
  assert.ok(!existsSync(join(dir, held)))
  assert.equal(readFileSync(join(source, held), 'utf8'), held)
  for (const path of kept) assert.equal(readFileSync(join(dir, path), 'utf8'), path)
  assert.throws(() => plugin.generateBundle({ dir }, { [held.toUpperCase()]: {} }), /Restricted/)
  writeFileSync(join(dir, held), 'stale')
  assert.throws(() => plugin.writeBundle({ dir }), /Restricted/)
})
