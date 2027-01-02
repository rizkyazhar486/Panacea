// Standalone pages in public/ are not checked by the app's route tests, so a page
// can be deleted while another one still links to it or loads its script.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

function brokenRefs(page, html, exists) {
  return [...html.matchAll(/(?:href|src)="([^"]+\.(?:html|js|css)(?:[?#][^"]*)?)"/g)]
    .map(([, ref]) => ref)
    .filter((ref) => !/^(?:[a-z]+:|\/\/)/i.test(ref))
    .filter((ref) => {
      const path = ref.split(/[?#]/)[0]
      return !exists(path.startsWith('/') ? join('public', path) : join(dirname(page), path))
    })
}

test('every page, script and style sheet a public page points to exists', () => {
  const pages = readdirSync('public', { recursive: true }).filter((file) => file.endsWith('.html')).map((file) => join('public', file))
  assert.ok(pages.length > 0)
  const broken = pages.flatMap((page) => brokenRefs(page, readFileSync(page, 'utf8'), existsSync).map((ref) => `${page} -> ${ref}`))
  assert.deepEqual(broken, [])
})

test('the check reports a missing file and ignores outside links', () => {
  const html = '<a href="/gone.html">a</a><script src="./here.js"></script><a href="https://example.com/x.html">b</a>'
  assert.deepEqual(brokenRefs('public/lab/a.html', html, (path) => path === 'public/lab/here.js'), ['/gone.html'])
})
