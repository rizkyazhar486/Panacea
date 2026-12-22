// PaperClinis end to end against the REAL app and the REAL server: an author submits a
// manuscript from the Clinical hub, an independent reviewer records a review from the same
// hub, and the author reads the state and the review back.
//
// What this proves that a unit test cannot: the panel is reachable from the Clinical
// superpage, the browser's own requests reach the manuscript endpoints, and the author is
// not offered controls the server would refuse. Synthetic accounts and synthetic text only.
//
// Run:  QA_URL=http://localhost:5190/ QA_API=http://127.0.0.1:18790 node scripts/qa/paperclinis-journey.mjs
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const appUrl = (process.env.QA_URL || 'http://localhost:5190/').replace(/\/$/, '')
const api = (process.env.QA_API || 'http://127.0.0.1:18790').replace(/\/$/, '')
const ownerEmail = process.env.OWNER_EMAIL || 'owner-f1@example.com'
const out = process.env.QA_OUT || 'artifacts/paperclinis-evidence.json'
const TOKEN_KEY = 'pmd-token'
const SESSION_KEY = 'panaceamed.session.v1'
await mkdir('artifacts', { recursive: true })

const evidence = { ok: false, appUrl, steps: [] }
const step = (name, detail) => { evidence.steps.push({ name, detail }) }

async function call(method, path, token, body) {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: res.status, body: await res.json().catch(() => ({})) }
}

const title = `Laporan kasus QA ${Date.now()}`
const reviewNote = 'Metode jelas; tambahkan jumlah kasus pembanding.'
const browser = await chromium.launch({ headless: true })

async function openHubAs(user, email, name, role) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const errors = []
  await ctx.addInitScript(([sessionJson, token, sessionKey, tokenKey]) => {
    localStorage.setItem(sessionKey, sessionJson)
    localStorage.setItem(tokenKey, token)
    localStorage.setItem('panacea_onboarded_v1', '1')
    localStorage.setItem('panacea_assessment_prompt_v1', '1')
  }, [
    JSON.stringify({
      loginAt: Date.now(),
      account: { id: user.user.id, email, name, role, strStatus: 'verified', isOwner: false, isSubscriber: false, loggedAt: new Date().toISOString() },
    }),
    user.token, SESSION_KEY, TOKEN_KEY,
  ])
  const page = await ctx.newPage()
  page.setDefaultTimeout(45_000)
  page.on('pageerror', (e) => errors.push(String(e?.message || e)))
  await page.goto(`${appUrl}/#/clinical?folds=open`, { waitUntil: 'domcontentloaded', timeout: 90_000 })
  const panel = page.locator('[data-paperclinis="v1"]')
  await panel.waitFor({ state: 'visible', timeout: 90_000 })
  await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  return { ctx, page, panel, errors }
}

try {
  const owner = await call('POST', '/api/auth/dev-login', undefined, { email: ownerEmail, role: 'pasien', name: 'Owner QA' })
  if (owner.status !== 200) throw new Error(`owner login ${owner.status}`)
  const author = await call('POST', '/api/auth/dev-login', undefined, { email: 'pcl-author@localhost.test', role: 'dokter', name: 'dr. Penulis QA' })
  const reviewer = await call('POST', '/api/auth/dev-login', undefined, { email: 'pcl-reviewer@localhost.test', role: 'verifikator', name: 'Penelaah QA' })
  for (const u of [author, reviewer]) {
    if (u.status !== 200) throw new Error(`login ${u.status}`)
    const v = await call('POST', `/api/doctors/${u.body.user.id}/verify`, owner.body.token, { status: 'verified' })
    if (v.status !== 200) throw new Error(`verify ${v.status}`)
  }

  // 1. The author reaches PaperClinis from the Clinical superpage and submits a manuscript.
  const a = await openHubAs(author.body, 'pcl-author@localhost.test', 'dr. Penulis QA', 'dokter')
  step('author reaches PaperClinis from Clinical', 'panel visible at 390x844')
  await a.page.locator('#pc-title').fill(title)
  await a.page.locator('#pc-licence').selectOption('CC-BY-4.0')
  await a.panel.getByRole('checkbox').first().check()
  await a.panel.getByRole('button', { name: 'Kirim naskah', exact: true }).click()
  const row = a.panel.locator('li[data-manuscript]').filter({ hasText: title }).first()
  await row.waitFor({ state: 'visible', timeout: 60_000 })
  step('author submits a manuscript', await row.locator('[data-manuscript-state]').innerText())

  // The author must not be offered a review they cannot make: the server forbids self-review.
  if (await row.getByRole('button', { name: 'Telaah naskah ini', exact: true }).count() > 0) {
    throw new Error('the author is offered a review control the server would refuse')
  }
  const manuscriptId = await row.getAttribute('data-manuscript')
  step('no self-review control for the author', manuscriptId)

  // 2. An independent reviewer records a review from the same hub.
  const r = await openHubAs(reviewer.body, 'pcl-reviewer@localhost.test', 'Penelaah QA', 'verifikator')
  const target = r.panel.locator(`li[data-manuscript="${manuscriptId}"]`)
  await target.waitFor({ state: 'visible', timeout: 60_000 })
  await target.getByRole('button', { name: 'Telaah naskah ini', exact: true }).click()
  await r.page.locator(`#pc-role-${manuscriptId}`).selectOption('methodological_reviewer')
  await r.page.locator(`#pc-rec-${manuscriptId}`).selectOption('minor_revision')
  await r.page.locator(`#pc-notes-${manuscriptId}`).fill(reviewNote)
  // The server refuses a review with no conflict-of-interest declaration, so the reviewer must tick it.
  await r.page.locator(`#pc-coi-${manuscriptId}`).check()
  await target.getByRole('button', { name: 'Simpan telaah', exact: true }).click()
  const savedReview = target.locator('[data-review]').first()
  await savedReview.waitFor({ state: 'visible', timeout: 60_000 })
  const reviewText = await savedReview.innerText()
  if (!reviewText.includes(reviewNote)) throw new Error(`the review notes did not come back: ${reviewText.slice(0, 120)}`)
  if (!/STR\/SIP terverifikasi server/.test(reviewText)) throw new Error(`the server-derived STR state is not shown: ${reviewText.slice(0, 160)}`)
  step('reviewer records a review', reviewText.split('\n')[0])

  // 3. The author reads the review and the new state back, unchanged.
  const back = await call('GET', '/api/orchestration/manuscripts', author.body.token)
  if (back.status !== 200) throw new Error(`author list ${back.status}`)
  const mine = (back.body.manuscripts || []).find((m) => m.manuscriptId === manuscriptId)
  if (!mine) throw new Error('the author cannot see their own manuscript')
  if (mine.reviews.length !== 1) throw new Error(`expected one review, got ${mine.reviews.length}`)
  if (mine.reviews[0].notes !== reviewNote) throw new Error(`the reviewer wording changed: ${mine.reviews[0].notes}`)
  if (mine.reviews[0].authoredBy !== 'human_reviewer') throw new Error('the review is not recorded as human-written')
  step('author reads the review back', `${mine.state} · ${mine.reviews[0].recommendation}`)

  const fatal = [...a.errors, ...r.errors].filter((m) => !/ResizeObserver loop/.test(m))
  if (fatal.length) throw new Error(`Browser page errors: ${fatal.join(' | ')}`)
  const overflow = await r.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (overflow > 2) throw new Error(`horizontal overflow ${overflow}px`)

  await r.page.screenshot({ path: 'artifacts/paperclinis.png' })
  evidence.ok = true
  console.log('paperclinis-journey OK', JSON.stringify(evidence.steps))
} catch (e) {
  evidence.error = e instanceof Error ? e.message : String(e)
  console.error('paperclinis-journey FAILED:', evidence.error)
  process.exitCode = 1
} finally {
  await writeFile(out, JSON.stringify(evidence, null, 2))
  await browser.close()
}
