// Public Body UX regressions on Wave-1 (#3340):
// 1. StageFrame/stageTokens keep WebGL fallback text clear of the left DEPTH rail on wide and phone-more
//    and prevent the phone top-right scale/more/reset strip from covering the top-left search button.
// 2. StructureFinder provides an accessible return control + Escape dismissal that preserves search/filter
//    state and restores keyboard focus, while AnatomyExplanationCard keeps a >=44px focusable Sources toggle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('StageFrame and stageTokens inset viewer fallback overlays past the left DEPTH rail', () => {
  const frame = read('src/domains/body-exposure/ui/atlas-stage/StageFrame.tsx')
  const tokens = read('src/domains/body-exposure/ui/atlas-stage/stageTokens.ts')
  assert.match(frame, /data-atlas-viewer-slot="wide"/)
  assert.match(frame, /data-atlas-viewer-slot=\{more \? 'phone-more' : 'phone'\}/)
  assert.match(frame, /data-atlas-phone-top-actions=\{more \? 'more' : 'simple'\}/)
  const wideInset = tokens.match(/\[data-atlas-viewer-slot="wide"\][^{]*\{[^}]*left:\s*(\d+)px/)
  assert.ok(wideInset && Number(wideInset[1]) >= 170, 'wide viewer fallback must clear the 148px DEPTH rail + 14px inset')
  const phoneInset = tokens.match(/\[data-atlas-viewer-slot="phone-more"\][^{]*\{[^}]*left:\s*(\d+)px/)
  assert.ok(phoneInset && Number(phoneInset[1]) >= 70, 'phone-more viewer fallback must clear the 52px DEPTH rail + 10px inset')
  assert.match(tokens, /\[data-atlas-phone-top-actions="more"\]/)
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

test('AnatomyExplanationCard keeps a 44px focus-visible Sources toggle with zero network calls', () => {
  const card = read('src/domains/body-exposure/ui/AnatomyExplanationCard.tsx')
  assert.match(card, /<summary[^>]*min-h-11[^>]*focus-visible:outline/)
  assert.doesNotMatch(card, /fetch\(|import\(/)
})
