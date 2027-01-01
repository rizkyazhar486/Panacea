// A slow or blocked third-party font host must not delay first paint: every external
// stylesheet in index.html has to load without blocking rendering, with a noscript fallback.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '')
const NOSCRIPT_BLOCKS = /<noscript>[\s\S]*?<\/noscript>/g
const NOSCRIPT = (HTML.match(NOSCRIPT_BLOCKS) ?? []).join('')
const SCRIPTED = HTML.replace(NOSCRIPT_BLOCKS, '').replace(/<script>[\s\S]*?<\/script>/g, '')

const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
const externalStylesheets = (html) => (html.match(/<link\b[^>]*>/g) ?? [])
  .filter((tag) => attribute(tag, 'rel') === 'stylesheet' && /^https?:/.test(attribute(tag, 'href') ?? ''))

test('external stylesheets never block the first paint', () => {
  const links = externalStylesheets(SCRIPTED)
  assert.ok(links.length > 0, 'the Home typography link should still exist')
  for (const link of links) {
    assert.equal(attribute(link, 'media'), 'print', link)
    assert.match(attribute(link, 'onload') ?? '', /this\.media='all'/, link)
  }
})

test('the same typography stays available without JavaScript', () => {
  const fallback = externalStylesheets(NOSCRIPT).map((tag) => attribute(tag, 'href'))
  for (const link of externalStylesheets(SCRIPTED)) assert.ok(fallback.includes(attribute(link, 'href')), link)
})
