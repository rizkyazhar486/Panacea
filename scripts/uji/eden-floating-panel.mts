// Eden is a floating panel over the superpages (blueprint: no separate chat
// destination), but it carries the clinical chat, so the hard PHI firewall
// keeps it off For You. This checks the rule against every routed page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { activeSuperPageForLocation } from '../../src/lib/superPages.ts'
import { edenAvailableOn } from '../../src/domains/one-os/engine/edenAvailability.ts'

const main = readFileSync('src/main.tsx', 'utf8')
const routes = [...main.matchAll(/<Route path="(\/[^"]*)" element=\{<(\w+)/g)].filter((m) => m[2] !== 'Navigate').map((m) => m[1])
assert.ok(routes.length > 50, 'routes were read from main.tsx')

let forYou = 0
let offered = 0
for (const r of routes) {
  const sp = activeSuperPageForLocation(r)
  if (sp === 'for-you') { forYou++; assert.equal(edenAvailableOn(sp), false, `${r}: For You must not offer Eden`) }
  else { offered++; assert.equal(edenAvailableOn(sp), true, `${r}: ${sp} offers Eden`) }
}
assert.equal(edenAvailableOn(activeSuperPageForLocation('/', '?t=for-you')), false, 'For You tab on Home')
assert.equal(edenAvailableOn(activeSuperPageForLocation('/', '')), true, 'Home')

// The Shell only mounts the panel behind the rule, and closes it on entering For You.
const shell = readFileSync('src/components/layout/Shell.tsx', 'utf8')
assert.match(shell, /const edenBoleh = Boolean\(edenChat\) && edenAvailableOn\(superPageAktif\)/)
assert.match(shell, /\{edenBuka && edenBoleh && \(/)
assert.match(shell, /if \(!edenBoleh\) setEdenBuka\(false\)/)
// The panel reuses the existing chat, handed in by the composition root; it does not open a new AI path.
const panel = readFileSync('src/components/EdenPanel.tsx', 'utf8')
assert.doesNotMatch(panel, /pages\//, 'a component may not import a page')
assert.doesNotMatch(panel, /fetch\(|aiConsult|sendChat|api\./)
const root = readFileSync('src/main.tsx', 'utf8')
assert.match(root, /const EdenChat = lazy\(\(\) => import\('\.\/pages\/clinical\/Chatbot'\)/)
assert.match(root, /<m\.Chatbot embedded \/>/)
assert.match(root, /<Shell edenChat=\{EdenChat\}>/)

// Negative control: a rule that allowed everything must fail the For You check.
assert.throws(() => { for (const r of routes) { const sp = activeSuperPageForLocation(r); if (sp === 'for-you') assert.equal(true, false) } })

console.log(`eden-floating-panel: offered on ${offered} pages (Home, Body, Clinical), withheld on ${forYou} For You pages, reuses the existing chat`)
