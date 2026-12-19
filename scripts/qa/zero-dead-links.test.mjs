// UI/UX law "Zero Dead Buttons", link half: every in-app link, navigate() call
// and nav entry written as a literal path must land on a route that exists in
// src/main.tsx. A link to a missing route looks like a feature and opens the
// NotFound page instead. The zero-dead-buttons gate covers <button>; this one
// covers where links and buttons send the person.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('../../', import.meta.url).pathname

// Literal internal targets: JSX `to="/x"`, object `to: '/x'`, `route: '/x'`,
// `href="#/x"` (HashRouter), `href: '#/x'` and `navigate('/x')`.
const TARGET_PATTERNS = [
  /\bto=["'`](\/[^"'`{}$]*)["'`]/g,
  /\bto:\s*["'`](\/[^"'`{}$]*)["'`]/g,
  /\broute:\s*["'`](\/[^"'`{}$]*)["'`]/g,
  /\bhref=["'`]#(\/[^"'`{}$]*)["'`]/g,
  /\bhref:\s*["'`]#(\/[^"'`{}$]*)["'`]/g,
  /navigate\(\s*["'`](\/[^"'`{}$]*)["'`]/g,
]

// `onClick={() => {}}` looks pressable and does nothing.
const EMPTY_HANDLER = /onClick=\{\s*\(\)\s*=>\s*(\{\s*\}|undefined|null)\s*\}/g

// Known empty handlers owned by another lane, with the count they must keep.
const EMPTY_HANDLER_EXEMPT = {
  // Eden chat suggestions; Chatbot.tsx is being reworked into the floating Eden panel.
  'src/pages/clinical/Chatbot.tsx': 1,
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(tsx|ts)$/.test(name) && !name.endsWith('.d.ts') ? [path] : []
  })
}

export function declaredRoutes(mainSource) {
  return [...mainSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1])
}

export function routeExists(routes, target) {
  const path = target.split(/[?#]/)[0].replace(/(.)\/$/, '$1') || '/'
  if (path.startsWith('/api/') || path.startsWith('//') || /\.[a-z0-9]{2,5}$/i.test(path)) return true
  return routes.some((route) => {
    if (route === '*') return false
    if (!route.includes(':')) return route === path
    return new RegExp(`^${route.replace(/:[^/]+/g, '[^/]+')}$`).test(path)
  })
}

export function linkTargets(source) {
  const found = []
  for (const pattern of TARGET_PATTERNS) {
    for (const m of source.matchAll(pattern)) {
      found.push({ target: m[1], line: source.slice(0, m.index).split('\n').length })
    }
  }
  return found
}

const routes = declaredRoutes(readFileSync(join(ROOT, 'src/main.tsx'), 'utf8'))
const files = sourceFiles(join(ROOT, 'src'))

test('the route table and the app sources were read', () => {
  assert.ok(routes.length > 150, `expected the route table, found ${routes.length} routes`)
  assert.ok(files.length > 1000, `expected the app sources, found ${files.length}`)
})

test('every literal in-app link lands on a declared route', () => {
  const dead = []
  let checked = 0
  for (const file of files) {
    const rel = file.slice(ROOT.length)
    for (const { target, line } of linkTargets(readFileSync(file, 'utf8'))) {
      checked += 1
      if (!routeExists(routes, target)) dead.push(`${rel}:${line} -> ${target}`)
    }
  }
  assert.ok(checked > 500, `expected hundreds of links, checked ${checked}`)
  assert.deepEqual(dead, [])
})

test('no button has an empty press handler', () => {
  const offenders = []
  for (const file of files) {
    const rel = file.slice(ROOT.length)
    const count = [...readFileSync(file, 'utf8').matchAll(EMPTY_HANDLER)].length
    if (count === 0 || EMPTY_HANDLER_EXEMPT[rel] === count) continue
    offenders.push(`${rel}: ${count}`)
  }
  assert.deepEqual(offenders, [])
})

test('the matcher catches the mistakes it exists for', () => {
  const sample = `<Link to="/lab-results">x</Link> <a href="#/health-sync">y</a> navigate('/profil') { to: '/emr?x=1' }`
  const targets = linkTargets(sample).map((t) => t.target)
  assert.deepEqual(targets.sort(), ['/emr?x=1', '/health-sync', '/lab-results', '/profil'].sort())
  assert.equal(routeExists(routes, '/emr?x=1'), true)
  assert.equal(routeExists(routes, '/review/abc'), true)
  assert.equal(routeExists(routes, '/lab-results'), false)
  assert.equal(routeExists(routes, '/profil'), false)
})
