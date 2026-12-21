// Blueprint P1 "Shell Lock": strictly four superpages, one door each. Typing a
// superpage's own name in the address bar must open that superpage, not an
// older page that happens to own the word. Every alias is a redirect to the
// superpage entry in src/lib/superPages.ts, so there is one canonical door.
//
// /body is the Body lane's call (it still opens Body Composition) and is left
// out here on purpose until that lane routes it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SUPER_PAGES, superPageForRoute } from '../../src/lib/superPages.ts'

const main = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8')

function routeElement(path) {
  const m = main.match(new RegExp(`<Route\\s+path="${path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"\\s+element=\\{(.+?)\\}\\s*/>`))
  return m?.[1] ?? null
}

function redirectTarget(path) {
  return routeElement(path)?.match(/^<Navigate\s+to="([^"]+)"\s+replace\s*\/>$/)?.[1] ?? null
}

const entry = (id) => SUPER_PAGES.find((page) => page.id === id).to

test('each superpage entry path is a real page, not a redirect', () => {
  for (const page of SUPER_PAGES) {
    const path = page.to.split('?')[0]
    const element = routeElement(path)
    assert.ok(element, `${page.label} entry ${path} has no route`)
    assert.ok(!element.startsWith('<Navigate'), `${page.label} entry ${path} must render the superpage itself`)
  }
})

test('the superpage names are doors to their superpage', () => {
  assert.equal(redirectTarget('/home'), entry('home'))
  assert.equal(redirectTarget('/clinical'), entry('clinical'))
  assert.equal(redirectTarget('/for-you'), entry('for-you'))
})

test('the doctor patient panel kept its page under Clinical', () => {
  assert.match(routeElement('/clinical/patients') ?? '', /^<Dashboard\s*\/>$/)
  assert.equal(superPageForRoute('/clinical/patients'), 'clinical')
})
