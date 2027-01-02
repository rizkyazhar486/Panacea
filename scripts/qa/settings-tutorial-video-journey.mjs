// Real browser + real app + real API, synthetic account. Opens Settings on a phone and a desktop, checks that the video is
// not fetched before play, plays it, and checks the message shown when it cannot load. Needs a browser that can play H.264
// (Google Chrome; the plain Chromium build cannot).
import assert from 'node:assert/strict'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const EMAIL = 'video-check@example.com'
const login = await (await fetch(API + '/api/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, role: 'pasien', name: 'Video Check' }) })).json()
assert.ok(login.token, 'synthetic sign-in failed')
const session = JSON.stringify({ loginAt: Date.now(), account: { id: login.user.id, email: EMAIL, name: 'Video Check', role: 'pasien', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() } })
const browser = await chromium.launch({ channel: process.env.QA_CHANNEL || 'chrome', headless: true, args: ['--no-sandbox'] })

async function card(viewport, { blocked = false, dark = false } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([s, t, theme]) => {
    localStorage.setItem('panaceamed.session.v1', s); localStorage.setItem('pmd-token', t); localStorage.setItem('pmd-theme', theme)
    localStorage.setItem('panacea_onboarded_v1', '1'); localStorage.setItem('panacea_assessment_prompt_v1', '1')
  }, [session, login.token, dark ? 'dark' : 'light'])
  const page = await ctx.newPage()
  const fetched = []
  page.on('request', (r) => { if (r.url().endsWith('/media/tutorial-video.mp4')) fetched.push(r.url()) })
  if (blocked) await page.route('**/media/tutorial-video.mp4', (r) => r.abort())
  await page.goto(APP + '#/settings', { waitUntil: 'domcontentloaded', timeout: 60_000 })
  const section = page.locator('#settings-tutorial')
  await section.waitFor({ timeout: 45_000 })
  return { ctx, page, section, fetched, video: section.locator('video') }
}
// Pictures go to the job log because artifacts cannot be opened everywhere this check is reviewed.
async function picture(target, name) {
  const jpeg = await target.screenshot({ type: 'jpeg', quality: 45, scale: 'css', animations: 'disabled' })
  console.log(`PICTURE ${name} ${jpeg.toString('base64')}`)
}

try {
  for (const [name, viewport, dark] of [['phone', { width: 390, height: 844 }, false], ['desktop', { width: 1440, height: 900 }, true]]) {
    const { ctx, page, section, fetched, video } = await card(viewport, { dark })
    await section.scrollIntoViewIfNeeded()
    await page.waitForTimeout(1500)
    assert.deepEqual(fetched, [], `${name}: the video must not be fetched before play`)
    assert.equal(await video.count(), 0, `${name}: no video element before play`)
    await picture(section, `${name}-still`)
    await section.getByRole('button', { name: 'Play the tutorial video' }).focus()
    await page.keyboard.press('Enter')
    await video.waitFor()
    assert.ok(await video.evaluate((v) => v === document.activeElement), `${name}: the keyboard focus must move to the video`)
    const box = await video.boundingBox()
    assert.ok(box.width > 150 && box.width <= viewport.width && Math.abs(box.width / box.height - 9 / 16) < 0.02, `${name}: video box ${JSON.stringify(box)}`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: page is wider than the screen`)
    await page.waitForFunction(() => document.querySelector('#settings-tutorial video')?.currentTime > 3.5, null, { timeout: 30_000 })
    const seen = await video.evaluate((v) => ({ seconds: v.duration, width: v.videoWidth, height: v.videoHeight }))
    assert.ok(seen.seconds > 55 && seen.width === 1080 && seen.height === 1920, `${name}: ${JSON.stringify(seen)}`)
    await picture(page, `${name}-playing`)
    // Whatever lies on top of the lowest 40 px of the player would also lie on top of its controls.
    const covered = await video.evaluate((v) => {
      const b = v.getBoundingClientRect()
      const over = [20, 40].map((up) => document.elementFromPoint(b.x + b.width / 2, b.bottom - up)).filter((e) => e !== v)
      return over.length ? { player: [Math.round(b.top), Math.round(b.bottom)], screen: innerHeight, scrolled: Math.round(scrollY), by: over.map((e) => e ? `${e.tagName} ${e.getAttribute('aria-label') ?? ''} ${String(e.className).slice(0, 90)}` : 'outside the screen') } : null
    })
    assert.equal(covered, null, `${name}: the player's controls are covered ${JSON.stringify(covered)}`)
    console.log(`${name}: plays, ${seen.seconds.toFixed(1)} s, box ${Math.round(box.width)}x${Math.round(box.height)}`)
    await section.getByRole('link', { name: 'Open the written guide' }).click()
    await page.getByRole('heading', { name: 'How to Use', exact: true }).waitFor({ timeout: 30_000 })
    await ctx.close()
  }
  const { ctx, section, video } = await card({ width: 390, height: 844 }, { blocked: true })
  await section.getByRole('button', { name: 'Play the tutorial video' }).click()
  await section.getByRole('alert').getByText('The video could not be loaded').waitFor({ timeout: 15_000 })
  assert.equal(await video.count(), 0)
  await section.getByRole('button', { name: 'Play the tutorial video' }).waitFor()
  console.log('blocked video: the card says so and offers play again')
  await ctx.close()
} finally { await browser.close() }
