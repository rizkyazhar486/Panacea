// P1 shell walk: opens Home, For You and Clinical in a REAL browser (real app + real API, synthetic accounts) at 390x844 and
// 1440x900 and checks what the static gates cannot see:
//   1. every internal link on those surfaces lands on a rendered page (no 404, no error boundary, not blank, no sideways overflow);
//   2. every button does something when pressed (DOM, URL, focus, storage, download, dialog or network), otherwise it is a dead button;
//   3. a question typed into "Ask Panacea" on Clinical and For You arrives in the chat, by button and by Enter;
//   4. the surface shows exactly one active superpage and never scrolls sideways.
// With QA_PART=outage it instead opens every page those links lead to on a phone screen while the API answers 500, cannot be
// reached, or is slow: no crash, no blank page, no leaked text, no sideways overflow, no unhandled script error.
// Run: fresh server + `vite preview`, then
//   QA_URL=http://localhost:5190/ QA_OUT=<json> QA_SHOTS=<dir> node scripts/qa/superpage-walk.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { judgeWalkPress } from './superpage-walk-observation.mjs'

const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const chromium = pw.chromium ?? pw.default.chromium
const API = process.env.QA_API || 'http://127.0.0.1:18790'
const APP = process.env.QA_URL || 'http://localhost:5190/'
const OWNER = process.env.QA_OWNER || 'owner-walk@example.com'
const SHOTS = process.env.QA_SHOTS || ''
const OUTAGE = process.env.QA_PART === 'outage'
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const VIEWPORTS = { mobile: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } }
const SURFACES = [
  { id: 'home', hash: '#/', page: 'home' },
  { id: 'home-tools', hash: '#/?tab=tools', page: 'home' },
  { id: 'home-explore', hash: '#/?tab=explore', page: 'home' },
  { id: 'for-you', hash: '#/?t=for-you', page: 'for-you' },
  { id: 'clinical', hash: '#/clinical-hub', page: 'clinical' },
]
// Leaving the session is a real effect of these controls; pressing them would only end the walk.
const SKIP_BUTTON = /log ?out|sign ?out|keluar|reset saved|delete account|hapus akun/i

const call = async (method, path, token, body) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, json: await r.json().catch(() => null) }
}
const devLogin = async (email, role) => (await call('POST', '/api/auth/dev-login', null, { email, role, name: email.split('@')[0] })).json

const owner = await devLogin(OWNER, 'owner')
assert.ok(owner?.token, 'dev owner sign-in failed')
const doctor = await devLogin('dokter-walk@example.com', 'dokter')
assert.equal((await call('POST', `/api/doctors/${doctor.user.id}/verify`, owner.token, { status: 'verified' })).status, 200, 'owner verifies the synthetic doctor')
const patient = await devLogin('pasien-walk@example.com', 'pasien')
const ROLES = [
  { role: 'pasien', token: patient.token, account: { id: patient.user.id, email: 'pasien-walk@example.com', name: 'Pasien Walk', role: 'pasien' } },
  { role: 'dokter', token: doctor.token, account: { id: doctor.user.id, email: 'dokter-walk@example.com', name: 'Dokter Walk', role: 'dokter' } },
]

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
const report = { surfaces: [], links: [], buttons: [], ask: [], outage: [], failures: [] }
const fail = (kind, where, detail) => report.failures.push({ kind, where, detail })

async function context(role, viewport, options = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[viewport], acceptDownloads: true, ...options })
  await ctx.addInitScript(([session, token]) => {
    if (location.origin === 'null') return // about:blank between pages has no storage; the app is not loaded there
    localStorage.setItem('panacea.simpleStart.v1', '0')
    localStorage.setItem('panaceamed.session.v1', session)
    localStorage.setItem('pmd-token', token)
    localStorage.setItem('panacea_onboarded_v1', '1')
    localStorage.setItem('panacea_assessment_prompt_v1', '1')
  }, [JSON.stringify({ loginAt: Date.now(), account: { isOwner: false, isSubscriber: false, ...role.account, loggedAt: new Date().toISOString() } }), role.token])
  return ctx
}

async function settle(page, ms = 900) {
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(ms)
}
const slowStarts = []
async function open(page, hash) {
  // Four browsers share one runner, so a page can miss the limit once. It gets one more try, and the slow start is printed;
  // a page that fails twice is a finding.
  for (let attempt = 1; ; attempt++) {
    try {
      await page.goto('about:blank')
      await page.goto(APP + hash, { waitUntil: 'domcontentloaded', timeout: 60000 })
      await page.getByRole('button', { name: 'Notifications' }).first().waitFor({ timeout: 45000 })
      break
    } catch (e) {
      if (attempt === 2) throw e
      slowStarts.push(hash)
    }
  }
  await settle(page)
}
const unfold = (page) => page.evaluate(() => { document.querySelectorAll('main details, [class*="home"] details').forEach((d) => {
  d.removeAttribute('name'); d.open = true
  // An information bubble floats over its neighbours when open; leave those closed, a person would not open them all at once.
  if ([...d.children].some((c) => c.tagName !== 'SUMMARY' && ['absolute', 'fixed'].includes(getComputedStyle(c).position))) d.open = false
}) })
const facts = (page) => page.evaluate(() => {
  const root = document.documentElement
  const text = document.body.innerText
  const main = document.querySelector('main') ?? document.body
  return {
    overflow: root.scrollWidth - root.clientWidth,
    notFound: /Page not found/.test(text),
    crashed: !!document.querySelector('[data-route-error]') || /Something went wrong/.test(text),
    chars: main.innerText.trim().length,
    visual: !!main.querySelector('canvas, iframe, svg, img, input, textarea'),
    leaked: ['[object Object]', 'undefined', 'NaN'].filter((t) => text.includes(t)),
    active: [...new Set([...document.querySelectorAll('[data-superpage-active="true"]')].map((n) => n.textContent.trim()))],
    hash: location.hash,
    title: (document.querySelector('header h1')?.textContent ?? '').trim().slice(0, 80),
  }
})
const short = (e) => String(e?.message ?? e).split('\n')[0].slice(0, 200)

// ---- 1. surfaces: state, screenshots, links -------------------------------------------------------------------------------
const found = new Map() // href -> { role, from }
async function walkSurface(role, viewport, surface) {
  const where = `${role.role}/${viewport}/${surface.id}`
  const ctx = await context(role, viewport)
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(short(e)))
  try {
    await open(page, surface.hash)
    const first = await facts(page)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${role.role}-${viewport}-${surface.id}.jpg`, type: 'jpeg', quality: 60 })
    await unfold(page)
    await settle(page, 2500)
    const f = await facts(page)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${role.role}-${viewport}-${surface.id}-open.jpg`, type: 'jpeg', quality: 45, fullPage: true })
    const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].filter((a) => a.getClientRects().length > 0).map((a) => ({ href: a.getAttribute('href'), text: (a.getAttribute('aria-label') || a.innerText || '').trim().slice(0, 60) })))
    for (const l of links) if (l.href.startsWith('#/') && !found.has(l.href)) found.set(l.href, { role, from: where, text: l.text })
    const small = viewport === 'mobile' ? await page.evaluate(() => [...document.querySelectorAll('main a[href], main button')].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 24 }).map((n) => `${(n.getAttribute('aria-label') || n.innerText || n.tagName).trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().height)}px`)) : []
    report.surfaces.push({ where, ...f, overflowClosed: first.overflow, links: links.length, errors, small: small.slice(0, 40) })
    if (first.overflow > 1 || f.overflow > 1) fail('overflow', where, `${first.overflow}px closed, ${f.overflow}px with every fold open`)
    if (f.crashed) fail('crash', where, 'an error boundary is showing')
    if (f.leaked.length) fail('leaked-text', where, f.leaked.join(', '))
    if (errors.length) fail('page-error', where, errors.slice(0, 3).join(' | '))
    if (viewport === 'desktop' && f.active.length !== 1) fail('superpage', where, `active: ${JSON.stringify(f.active)}`)
  } catch (e) { fail('open', where, short(e)) } finally { await ctx.close() }
}

// ---- 2. buttons -----------------------------------------------------------------------------------------------------------
const OBSERVE = () => {
  if (window.__walk) return
  const w = window.__walk = { noisy: new WeakSet(), learning: true, hits: 0 }
  const mark = (list) => { for (const m of list) { if (m.attributeName === 'data-walk') continue; const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!el) continue; if (w.learning) w.noisy.add(el); else if (!w.noisy.has(el)) w.hits += 1 } }
  new MutationObserver(mark).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true })
  // Effects that leave the DOM alone: a carousel that scrolls, the print dialog, the clipboard.
  document.addEventListener('scroll', (e) => { if (!w.learning && e.target !== document) w.hits += 1 }, true)
  window.print = () => { w.hits += 1 }
  for (const store of [Storage.prototype]) { const set = store.setItem; store.setItem = function (...a) { if (!w.learning) w.hits += 1; return set.apply(this, a) } }
}
const listButtons = (page) => page.evaluate(() => {
  const seen = new Map()
  return [...document.querySelectorAll('main button, main [role="button"], main [role="tab"], main summary')].filter((b) => b.getClientRects().length > 0 && !b.closest('[aria-hidden="true"], [inert]') && !b.disabled && b.getAttribute('aria-disabled') !== 'true').map((b) => {
    const base = `${b.tagName}|${(b.getAttribute('aria-label') || b.innerText || b.title || '').trim().replace(/\s+/g, ' ').slice(0, 60)}`
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n)
    b.setAttribute('data-walk', `${base}|${n}`)
    return { key: `${base}|${n}`, selected: b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true' || (b.hasAttribute('aria-current') && b.getAttribute('aria-current') !== 'false') }
  })
})
const REACH = async (el) => {
  const describe = (n) => n ? `${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}.${String(n.getAttribute('class') ?? '').split(/\s+/).slice(0, 3).join('.')}` : 'nothing'
  let why = ''
  for (const block of ['center', 'nearest', 'start', 'end']) {
    el.scrollIntoView({ block, inline: 'center', behavior: 'instant' })
    await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); setTimeout(done, 400) })
    const r = el.getBoundingClientRect()
    const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth), top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight)
    if (right - left < 4 || bottom - top < 4) { why = 'outside the screen after scrolling to it'; continue }
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5]]) {
      const x = left + (right - left) * fx, y = top + (bottom - top) * fy
      const hit = document.elementFromPoint(x, y)
      if (hit && (el === hit || el.contains(hit) || hit.closest('button, a, summary, [role="button"], [role="tab"]') === el)) return { x, y }
      why = `covered by ${describe(hit)}`
    }
  }
  return { why }
}
async function pressButtons(role, viewport, surface, part = 0, parts = 1) {
  const where = `${role.role}/${viewport}/${surface.id}`
  // Reduced motion: decorative loops must not decide whether a control counts as pressable.
  const ctx = await context(role, viewport, { reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  let network = 0, side = 0
  page.on('request', () => { network += 1 })
  page.on('download', () => { side += 1 })
  page.on('dialog', (d) => { side += 1; d.dismiss().catch(() => {}) })
  page.on('filechooser', () => { side += 1 })
  ctx.on('page', (p) => { if (p !== page) { side += 1; p.close().catch(() => {}) } })
  const ready = async () => { await open(page, surface.hash); await unfold(page); await settle(page, 1200); await page.evaluate(OBSERVE); await page.waitForTimeout(1500); return listButtons(page) }
  try {
    const all = (await ready()).filter((_, i) => i % parts === part)
    const started = Date.now()
    let dirty = false
    for (const b of all) {
      if (SKIP_BUTTON.test(b.key)) continue
      if (Date.now() - started > Number(process.env.QA_BUTTON_BUDGET_MS || 480000)) { report.buttons.push({ where, key: b.key, result: 'not reached (time budget)' }); continue }
      if (dirty) { await ready(); dirty = false }
      const now = await listButtons(page)
      let target = page.locator(`[data-walk=${JSON.stringify(b.key)}]`).first()
      if (!(await target.count()) || !(await target.isVisible())) { await ready(); target = page.locator(`[data-walk=${JSON.stringify(b.key)}]`).first() }
      if (!(await target.count())) { report.buttons.push({ where, key: b.key, result: 'gone' }); continue }
      let result = ''
      // Bring the control into view and ask the browser what a finger would hit there, before anything is counted.
      let spot = await target.evaluate(REACH).catch((e) => ({ why: short(e) }))
      if (spot.x === undefined) {
        // A sheet or popover opened by an earlier press may still be in front: start from a fresh page before judging this control.
        await ready()
        target = page.locator(`[data-walk=${JSON.stringify(b.key)}]`).first()
        spot = (await target.count()) ? await target.evaluate(REACH).catch((e) => ({ why: short(e) })) : { why: 'gone after reload' }
      }
      if (spot.x === undefined) result = `not pressable: ${spot.why}`
      const before = await page.evaluate(() => {
        const w = window.__walk
        if (w) { w.learning = false; w.hits = 0 }
        return { hash: location.hash, y: window.scrollY, dialogs: document.querySelectorAll('[role="dialog"], dialog[open]').length, focusInput: ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName), observed: !!w }
      })
      const n0 = network, s0 = side
      if (!result) await page.mouse.click(spot.x, spot.y)
      await page.waitForTimeout(450)
      const after = await page.evaluate(() => ({ hash: location.hash, hits: window.__walk?.hits ?? null, dialogs: document.querySelectorAll('[role="dialog"], dialog[open]').length, focusInput: ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) })).catch(() => null)
      if (!result) result = judgeWalkPress(before, after, {
        networkDelta: network - n0, sideDelta: side - s0,
        selected: (now.find((x) => x.key === b.key) ?? b).selected, key: b.key
      })
      if (!after || after.hash !== before.hash || after.dialogs !== before.dialogs || typeof after.hits !== 'number') dirty = true
      report.buttons.push({ where, key: b.key, result })
      if (result === 'DEAD') fail('dead-button', where, b.key)
    }
  } catch (e) { fail('buttons', where, short(e)) } finally { await ctx.close() }
}

// ---- 3. Ask Panacea --------------------------------------------------------------------------------------------------------
async function ask(role, surface, how) {
  const where = `${role.role}/${surface.id}/ask-by-${how}`
  // Actual login creates the self patient context, unlike a fabricated preloaded session.
  const ctx = await browser.newContext({ viewport: VIEWPORTS.mobile, acceptDownloads: true })
  // Flags only: onboarding is already tested by the F1 patient journey. No session or account injection.
  await ctx.addInitScript(() => {
    if (location.origin === 'null') return
    localStorage.setItem('panacea_onboarded_v1', '1')
    localStorage.setItem('panacea_assessment_prompt_v1', '1')
  })
  const page = await ctx.newPage()
  try {
    await page.goto(APP + '#/', { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /^Masuk( \/ Daftar Gratis)?$/ }).first().click({ timeout: 60000 })
    await page.getByPlaceholder('nama@email.com').fill(role.account.email)
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: /Masuk|Lanjut/ }).last().click()
    await page.getByRole('button', { name: 'Notifications' }).first().waitFor({ timeout: 60000 })
    // Keep the actual logged-in React store and its self-patient context alive.
    await page.evaluate(hash => { location.hash = hash }, surface.hash)
    const question = `Walk question ${surface.id} ${how}`
    const form = page.getByRole('region', { name: surface.id === 'clinical' ? 'Ask and record' : 'Ask Panacea', exact: true })
    const input = form.getByRole('textbox', { name: 'Ask Panacea' })
    await input.fill(question)
    if (how === 'enter') await input.press('Enter')
    else await form.getByRole('button', { name: /Ask/ }).click()
    await page.waitForFunction(() => location.hash.split('?')[0] === '#/chatbot', null, { timeout: 30000 })
    await page.waitForFunction(q => document.querySelector('textarea[placeholder="Describe your symptoms or medical question…"]')?.value === q, question, { timeout: 60000 })
    const stored = await page.evaluate((q) => [localStorage, sessionStorage].some((s) => Object.keys(s).some((k) => (s.getItem(k) ?? '').includes(q))), question)
    assert.equal(stored, false, 'an unsent question must not be left in browser storage')
    report.ask.push({ where, ok: true })
  } catch (e) { report.ask.push({ where, ok: false }); fail('ask', where, short(e)) } finally { await ctx.close() }
}

// ---- 4. outage ------------------------------------------------------------------------------------------------------------
// Only calls to the API server are touched, never the app's own files.
const isApi = (u) => u.origin === new URL(API).origin && u.pathname.startsWith('/api/')
const CONDITIONS = {
  'API 500': (r) => r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': new URL(APP).origin, 'access-control-allow-credentials': 'true' }, body: JSON.stringify({ error: 'synthetic outage' }) }),
  'API unreachable': (r) => r.abort('connectionrefused'),
  'API slow': async (r) => { await new Promise((done) => setTimeout(done, 3000)); await r.continue().catch(() => {}) },
}
async function outage(href, meta, condition, inject = '') {
  const ctx = await context(meta.role, 'mobile')
  if (inject) await ctx.addInitScript({ content: inject })
  const page = await ctx.newPage()
  const errors = [], calls = new Set()
  page.on('pageerror', (e) => errors.push(short(e)))
  const where = `${condition}: ${meta.role.role} ${href}`
  const problems = []
  let text = ''
  try {
    await page.route(isApi, (r) => { if (r.request().method() === 'OPTIONS') return r.continue(); calls.add(`${r.request().method()} ${new URL(r.request().url()).pathname}`); return CONDITIONS[condition](r) })
    await open(page, href)
    await page.waitForFunction(() => { const m = document.querySelector('main') ?? document.body; return m.innerText.trim().length >= 40 || !!m.querySelector('canvas, iframe, svg, img, input, textarea') }, null, { timeout: 30000 }).catch(() => {})
    const f = await facts(page)
    text = await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText)
    if (f.notFound) problems.push(['dead-link', 'page not found'])
    if (f.crashed) problems.push(['crash', 'an error boundary is showing'])
    if (f.chars < 40 && !f.visual) problems.push(['blank', `${f.chars} characters`])
    if (f.overflow > 1) problems.push(['overflow', `${f.overflow}px`])
    if (f.leaked.length) problems.push(['leaked-text', f.leaked.join(', ')])
    if (errors.length) problems.push(['page-error', [...new Set(errors)].slice(0, 3).join(' | ')])
  } catch (e) { problems.push(['open', short(e)]) } finally { await ctx.close() }
  return { where, href, condition, calls: [...calls], problems, tells: /could ?n[o'\u2019]t|cannot|can['\u2019]t|unavailable|not available|failed|offline|try again|unreachable|gagal|tidak (dapat|tersedia)/i.test(text) }
}
// Search still finds features during an outage, so it has to say that people and hashtags are missing from the list.
async function searchDuringOutage() {
  const where = 'API 500: search'
  const ctx = await context(ROLES[0], 'mobile')
  const page = await ctx.newPage()
  try {
    await page.route(isApi, (r) => (r.request().method() === 'OPTIONS' ? r.continue() : CONDITIONS['API 500'](r)))
    await open(page, '#/harian')
    await page.getByRole('button', { name: 'Search features, people, or hashtags' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Search', exact: true })
    await dialog.locator('input').first().fill('sleep')
    await dialog.getByText('People and hashtags could not be loaded').waitFor({ timeout: 15000 })
  } catch (e) { fail('quiet-failure', where, short(e)) } finally { await ctx.close() }
}
// Saving the health form while the account copy cannot be read must leave that copy alone; once it can be read, only the edit goes over it.
async function saveDuringOutage() {
  const where = 'account copy unreadable: save on #/health-data'
  const ctx = await context(ROLES[0], 'mobile')
  const page = await ctx.newPage()
  const saved = []
  let readable = false
  const cors = { 'access-control-allow-origin': new URL(APP).origin, 'access-control-allow-credentials': 'true' }
  const account = { source: 'Manual', heightCm: 171, restingHr: 58, history: [{ date: '2026-01-02', restingHr: 61 }, { date: '2026-01-03', restingHr: 58, steps: 4000 }] }
  try {
    await page.route((u) => isApi(u) && u.pathname === '/api/health-profile', (r) => {
      const method = r.request().method()
      if (method === 'OPTIONS') return r.continue()
      if (method === 'PUT') { saved.push(r.request().postDataJSON().profile); return r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ ok: true, profile: {} }) }) }
      return r.fulfill({ status: readable ? 200 : 500, contentType: 'application/json', headers: cors, body: JSON.stringify(readable ? { profile: account } : { error: 'synthetic outage' }) })
    })
    await open(page, '#/health-data')
    await page.getByText('Your account data could not be loaded').waitFor({ timeout: 15000 })
    await page.locator('details.fold > summary').filter({ hasText: /^Metrics/ }).first().click()
    const weight = page.locator('input[aria-label="Weight (kg)"]').first()
    await weight.fill('64')
    await weight.blur()
    const save = page.getByRole('button', { name: 'Save', exact: true }).last()
    await save.click()
    await page.getByText('so it was not changed').waitFor({ timeout: 15000 })
    if (saved.length) fail('overwrite', where, 'the account copy was replaced without being read')
    readable = true
    await save.click()
    for (let i = 0; i < 50 && !saved.length; i++) await page.waitForTimeout(200)
    const sent = saved.at(-1)
    if (sent?.weightKg !== 64) fail('overwrite', where, `the edit was not saved: ${sent?.weightKg}`)
    if (sent?.heightCm !== 171 || sent?.restingHr !== 58) fail('overwrite', where, `account numbers were replaced: height ${sent?.heightCm}, resting ${sent?.restingHr}`)
    if (!['2026-01-02', '2026-01-03'].every((d) => sent?.history?.some((h) => h.date === d))) fail('overwrite', where, 'the trend history was cut')
    if (!report.failures.some((f) => f.kind === 'overwrite')) console.log('health form: a save during an outage left the account copy alone, and the next save added only the edit')
  } catch (e) { fail('overwrite', where, short(e)) } finally { await ctx.close() }
}
async function walkOutage() {
  // Proof that the detectors work here: the same visit with two defects planted has to report both.
  const planted = await outage('#/settings', { role: ROLES[0] }, 'API 500', "document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.textContent = 'NaN'; d.style.width = '4000px'; document.body.appendChild(d) })")
  for (const kind of ['overflow', 'leaked-text']) if (!planted.problems.some(([k]) => k === kind)) fail('control', planted.where, `a planted ${kind} was not noticed`)
  const jobs = [...found].flatMap(([href, meta]) => Object.keys(CONDITIONS).map((condition) => async () => {
    const seen = await outage(href, meta, condition)
    report.outage.push(seen)
    for (const [kind, detail] of seen.problems) fail(kind, seen.where, detail)
  }))
  await pool([...jobs, searchDuringOutage, saveDuringOutage], 4)
}

async function pool(jobs, size) {
  const queue = [...jobs]
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await queue.shift()() }))
}

try {
  const surfaceJobs = []
  for (const role of ROLES) for (const viewport of Object.keys(VIEWPORTS)) for (const surface of SURFACES) surfaceJobs.push(() => walkSurface(role, viewport, surface))
  await pool(surfaceJobs, 3)

  if (OUTAGE) await walkOutage()
  else {
  const linkJobs = [...found].flatMap(([href, meta]) => Object.keys(VIEWPORTS).map((viewport) => async () => {
    const ctx = await context(meta.role, viewport)
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(short(e)))
    const where = `${meta.role.role}/${viewport} ${href}`
    try {
      await open(page, href)
      // Heavy 3D pages arrive late on a busy runner; blank means still blank after a real wait.
      await page.waitForFunction(() => { const m = document.querySelector('main') ?? document.body; return m.innerText.trim().length >= 40 || !!m.querySelector('canvas, iframe, svg, img, input, textarea') }, null, { timeout: 30000 }).catch(() => {})
      const f = await facts(page)
      report.links.push({ where, from: meta.from, text: meta.text, ...f, errors })
      if (f.notFound) fail('dead-link', where, `from ${meta.from} "${meta.text}"`)
      if (f.crashed) fail('crash', where, `from ${meta.from}`)
      if (f.chars < 40 && !f.visual) fail('blank', where, `${f.chars} characters`)
      if (f.overflow > 1) fail('overflow', where, `${f.overflow}px`)
      if (f.leaked.length) fail('leaked-text', where, f.leaked.join(', '))
    } catch (e) { fail('open', where, short(e)) } finally { await ctx.close() }
  }))
  await pool(linkJobs, 4)

  // Clinical and the widget board hold most of the controls, so they are shared out over several browser contexts.
  const PARTS = { clinical: 4, 'home-tools': 2 }
  const shared = (role, viewport) => SURFACES.flatMap((s) => Array.from({ length: PARTS[s.id] ?? 1 }, (_, i) => () => pressButtons(role, viewport, s, i, PARTS[s.id] ?? 1)))
  await pool([...shared(ROLES[1], 'desktop'), ...shared(ROLES[0], 'mobile')], 4)

  await pool(['clinical', 'for-you'].flatMap((id) => ['button', 'enter'].map((how) => () => ask(ROLES[0], SURFACES.find((s) => s.id === id), how))), 2)
  }
} finally {
  await browser.close()
  if (process.env.QA_OUT) writeFileSync(process.env.QA_OUT, JSON.stringify(report, null, 2))
}
if (OUTAGE) {
  if (report.outage.length < 100) fail('walk-incomplete', 'outage', `only ${report.outage.length} visits`)
  console.log(`superpage-walk outage: ${found.size} pages, ${report.outage.length} visits, ${report.failures.length} problems`)
  for (const f of report.failures) console.log(`- [${f.kind}] ${f.where}: ${f.detail}`)
  // For the reader, not a verdict: pages that asked the API for something of their own, got nothing, and show no word about it.
  const common = new Map()
  for (const v of report.outage) for (const c of v.calls) common.set(c, (common.get(c) ?? 0) + 1)
  const quiet = report.outage.filter((v) => v.condition === 'API 500' && !v.tells).map((v) => ({ ...v, own: v.calls.filter((c) => common.get(c) < report.outage.length / 2) })).filter((v) => v.own.length)
  console.log(`pages that lost their own data and do not say so: ${quiet.length}`)
  for (const v of quiet) console.log(`  ${v.href}: ${v.own.slice(0, 6).join(', ')}`)
  console.log(`pages that needed a second try to open: ${slowStarts.length}`)
  process.exit(report.failures.length ? 1 : 0)
}
// A walk that reached few controls proves little, so the share it really pressed is part of the verdict.
const pressed = report.buttons.filter((b) => b.result.startsWith('ok') || b.result === 'DEAD').length
if (pressed < report.buttons.length * 0.9) fail('walk-incomplete', 'buttons', `${pressed} of ${report.buttons.length} were pressed`)
console.log(`superpage-walk: ${report.surfaces.length} surfaces, ${report.links.length} link visits, ${pressed} of ${report.buttons.length} buttons pressed, ${report.ask.length} questions, ${report.failures.length} problems`)
for (const f of report.failures) console.log(`- [${f.kind}] ${f.where}: ${f.detail}`)
// Not failures, but part of the evidence: what the walk could not press, errors on linked pages, and very small targets.
const note = (label, rows) => { console.log(`${label}: ${rows.length}`); for (const r of rows.slice(0, 60)) console.log(`  ${r}`) }
const reasons = {}
for (const b of report.buttons) if (!b.result.startsWith('ok')) reasons[b.result.replace(/\d+/g, 'n')] = (reasons[b.result.replace(/\d+/g, 'n')] ?? 0) + 1
note('why not pressed (count)', Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([why, n]) => `${n} x ${why}`))
note('buttons not pressed', report.buttons.filter((b) => !b.result.startsWith('ok') && b.result !== 'DEAD').map((b) => `${b.where} ${b.key}: ${b.result}`))
note('script errors on linked pages', report.links.filter((l) => l.errors.length).map((l) => `${l.where}: ${l.errors[0]}`))
note('pages that needed a second try to open', slowStarts)
note('targets under 24px on mobile', [...new Set(report.surfaces.flatMap((x) => x.small.map((t) => `${x.where.split('/')[2]}: ${t}`)))])
process.exitCode = report.failures.length ? 1 : 0
