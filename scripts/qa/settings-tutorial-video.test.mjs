import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const page = readFileSync(new URL('src/pages/dashboard/Settings.tsx', root), 'utf8')

function problems(source) {
  const out = []
  const card = source.split('function TutorialVideoCard()')[1]?.split('\nexport function Settings()')[0] ?? ''
  const tag = card.match(/<video[\s\S]*?\/>/)?.[0] ?? ''
  for (const path of ['media/tutorial-video.mp4', 'media/tutorial-video-poster.webp']) if (!tag.includes(path)) out.push(`missing ${path}`)
  if (!tag.includes('preload="none"')) out.push('the 4 MB file would load without being asked for')
  if (!/\bcontrols\b/.test(tag)) out.push('no controls')
  if (/\bautoPlay\b/.test(tag)) out.push('plays by itself')
  if (!tag.includes('aria-label=') || !tag.includes('onError=')) out.push('no name or no answer when loading fails')
  if (!card.includes('to="/tutorial"')) out.push('no written guide beside a silent video')
  if (!card.includes('The sign-in part is a demonstration')) out.push('the sign-in chapter is not labelled')
  if (!/id="settings-tutorial"[\s\S]{0,80}<TutorialVideoCard \/>/.test(source) || !source.includes("{ id: 'tutorial', label:")) out.push('not reachable in Settings')
  return out
}

test('Settings shows the tutorial video, loads it only on request and has a fallback', () => {
  assert.deepEqual(problems(page), [])
  for (const path of ['media/tutorial-video.mp4', 'media/tutorial-video-poster.webp']) assert.ok(existsSync(new URL(`public/${path}`, root)), path)
})

test('each rule is noticed when it is broken', () => {
  for (const [from, to] of [
    ['preload="none"', 'preload="auto"'], ['          controls\n', ''], ['          controls\n', '          controls\n          autoPlay\n'],
    ['media/tutorial-video.mp4', 'media/other.mp4'], ['onError=', 'onEnded='], ['to="/tutorial"', 'to="/"'],
    ['<TutorialVideoCard />', ''], ['The sign-in part is a demonstration', ''],
  ]) {
    assert.ok(page.includes(from), from)
    assert.ok(problems(page.replace(from, to)).length > 0, `not noticed: ${from}`)
  }
})
