import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
const shell=readFileSync(new URL('../../src/components/layout/Shell.tsx',import.meta.url),'utf8')
const quote=readFileSync(new URL('../../src/components/dashboard/DailyQuoteBanner.tsx',import.meta.url),'utf8')
const styles=['../../public/ui-iterations/panacea-liquid-infinite-v44.css','../../src/styles/home-mobile-shell-repair-v45.css'].map(f=>readFileSync(new URL(f,import.meta.url),'utf8'))
test('retire obsolete sticky-height producer and consumers after daily quote leaves fixed overlay',()=>{
  assert.doesNotMatch(shell,/--tinggi-bilah-atas|setBilahEl|pasangBilah/)
  for(const css of styles)assert.doesNotMatch(css,/--tinggi-bilah-atas/)
  assert.match(shell,/useCommandBar\(bilahAtas\)/)
  assert.match(shell,/ref=\{bilahAtas\}/)
  assert.match(quote,/data-daily-reminder="v1"[\s\S]{0,180}className="relative/)
})
