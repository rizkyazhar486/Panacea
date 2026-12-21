import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const css = readFileSync('src/index.css', 'utf8')

const REQUIRED_RESTORATIONS = [
  '.text-slate-400',
  '.text-emerald-400',
  '.text-sky-400',
  '.text-rose-400',
  '.text-cyan-400',
  '.text-cyan-300',
  '.text-cyan-300\\/90',
  '.text-cyan-300\\/80',
  '.text-cyan-300\\/95',
  '.text-cyan-300\\/70',
]

test('dark islands inside light-mode documents restore remapped light text tints', () => {
  for (const selector of REQUIRED_RESTORATIONS) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`:root:not\\(\\.dark\\)\\s+:is\\(\\.gelap-tetap,\\s*\\.dark,\\s*\\.astro-surface\\)\\s+${escaped}\\s*\\{[^}]*color:\\s*([^;]+);`)
    assert.match(css, re, `missing dark-island tint restoration for ${selector}`)
  }
})
