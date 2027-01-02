import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const page = readFileSync(new URL('src/pages/dashboard/Settings.tsx', root), 'utf8')

function problems(source) {
  const out = []
  const card = source.split('function TutorialVideoCard()')[1]?.split('\nexport function Settings()')[0] ?? ''
  const tag = card.match(/<video[\s\S]*?\/>/)?.[0] ?? ''
  if (!tag.includes('media/tutorial-video.mp4') || !card.includes('media/tutorial-video-poster.webp')) out.push('wrong or missing file')
  if (!/useState<[^>]*>\('still'\)/.test(card) || !/view === 'video' && \(\s*<video/.test(card)) out.push('the 4 MB file would load without being asked for')
  if (!/<button[\s\S]*?aria-label="Play the tutorial video"[\s\S]*?setView\('video'\)/.test(card)) out.push('no named play button')
  if (!/\bcontrols\b/.test(tag)) out.push('no controls')
  if (!tag.includes('aria-label=') || !tag.includes("onError={() => setView('failed')}") || !card.includes('role="alert"')) out.push('no name or no answer when loading fails')
  if (!card.includes('video.current?.focus(')) out.push('keyboard focus is lost when the video opens')
  if (!tag.includes("style={{ height: '55vh' }}")) out.push('the player would have no height when the page scrolls to it')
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
    ["('still')", "('video')"], ["view === 'video' && (", 'true && ('], ['          controls\n', ''], ['media/tutorial-video.mp4', 'media/other.mp4'],
    ['aria-label="Play the tutorial video"', ''], ['onError=', 'onEnded='], ['video.current?.focus(', ''], ['to="/tutorial"', 'to="/"'], ["style={{ height: '55vh' }}", ''],
    ['<TutorialVideoCard />', ''], ['The sign-in part is a demonstration', ''],
  ]) {
    assert.ok(page.includes(from), from)
    assert.ok(problems(page.replace(from, to)).length > 0, `not noticed: ${from}`)
  }
})
