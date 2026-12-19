// Public Body UX regressions on Wave-1 (#3340):
// 1. StageFrame/stageTokens keep WebGL fallback text clear of the left DEPTH rail on wide and phone-more
//    and prevent the phone top-right scale/more/reset strip from covering the top-left search button.
// 2. StructureFinder provides an accessible return control + Escape dismissal that preserves search/filter
//    state and restores keyboard focus, while AnatomyExplanationCard keeps a >=44px focusable Sources toggle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const rootDir = new URL('../..', import.meta.url).pathname
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('StageFrame and stageTokens inset viewer fallback overlays past the left DEPTH rail', () => {
  const frame = read('src/domains/body-exposure/ui/atlas-stage/StageFrame.tsx')
  const tokens = read('src/domains/body-exposure/ui/atlas-stage/stageTokens.ts')
  assert.match(frame, /data-atlas-viewer-slot="wide"/)
  assert.match(frame, /data-atlas-viewer-slot=\{more \? 'phone-more' : 'phone'\}/)
  assert.match(frame, /data-atlas-phone-top-actions=\{more \? 'more' : 'simple'\}/)
  assert.match(frame, /data-atlas-phone-search="true"/)
  const wideInset = tokens.match(/\[data-atlas-viewer-slot="wide"\][^{]*\{[^}]*left:\s*(\d+)px/)
  assert.ok(wideInset && Number(wideInset[1]) >= 170, 'wide viewer fallback must clear the 148px DEPTH rail + 14px inset')
  const phoneInset = tokens.match(/\[data-atlas-viewer-slot="phone-more"\][^{]*\{[^}]*left:\s*(\d+)px/)
  assert.ok(phoneInset && Number(phoneInset[1]) >= 70, 'phone-more viewer fallback must clear the 52px DEPTH rail + 10px inset')
  assert.match(tokens, /\[data-atlas-phone-top-actions="more"\]/)
  // Closed phone search stays bounded to the 48px icon slot below top actions (so it never intercepts Scale/Reset at 320px),
  // and expands above top actions only when StageSearch ([data-atlas-search="v1"]) is actually opened.
  assert.match(tokens, /\[data-atlas-phone-search\]\s*\{[^}]*right:\s*calc\(100%\s*-\s*58px\)[^}]*z-index:\s*4/)
  assert.match(tokens, /\[data-atlas-phone-search\]:has\(\[data-atlas-search="v1"\]\)\s*\{[^}]*right:\s*10px[^}]*z-index:\s*6/)
  assert.match(tokens, /\[data-atlas-phone-search\]\s*>\s*div:has\(\[data-atlas-search="v1"\]\)/)
})

test('StructureFinder supports returning to results without losing search context or keyboard focus', () => {
  const finder = read('src/pages/bodyhub/StructureFinder.tsx')
  assert.match(finder, /function kembaliKeDaftar\(\)/)
  assert.match(finder, /data-structure-finder-return="true"/)
  assert.match(finder, /e\.key === 'Escape'/)
  assert.match(finder, /lastTriggerRef\.current\?\.isConnected[\s\S]*lastTriggerRef\.current\.focus\(\)/)
  // Negative control: returning to results must NOT clear the user's search query or active filters.
  const returnBlock = finder.match(/function kembaliKeDaftar\(\)\s*\{[\s\S]*?\n\s*\}/)?.[0] ?? ''
  assert.ok(returnBlock.length > 0)
  assert.doesNotMatch(returnBlock, /setKueri\(|setSaring\(/, 'kembaliKeDaftar must preserve search query and filters')
})

test('AnatomyExplanationCard keeps a 44px focus-visible Sources toggle, wraps citation links, and makes zero network calls', () => {
  const card = read('src/domains/body-exposure/ui/AnatomyExplanationCard.tsx')
  assert.match(card, /<summary[^>]*min-h-11[^>]*focus-visible:outline/)
  // Unlayered main :where(button, a, ...) sets white-space: nowrap + overflow: hidden and outranks @layer utilities;
  // citation links must override wrapping via inline style so 320-430px viewports never clip source titles.
  assert.match(card, /whiteSpace:\s*'normal'/)
  assert.match(card, /overflow:\s*'visible'/)
  assert.doesNotMatch(card, /fetch\(|import\(/)
})

test('Bahasa Indonesia anatomical search resolves exact geometry names and rejects nonexistent terms', () => {
  const out = execFileSync(
    process.execPath,
    ['--import=./scripts/uji/typescript-resolver.mjs', 'scripts/uji/cari-struktur-cepat.mts'],
    { cwd: rootDir, encoding: 'utf8' },
  )
  assert.match(out, /cari-struktur-cepat: ok/)
})
