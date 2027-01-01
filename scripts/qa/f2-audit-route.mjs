// F2 audit observations are valid only for the intended authenticated page.
// Shell controls alone are not evidence: a redirected, loading, or error page
// can still display them. Keep the explicit legacy alias in the inventory.
const MARKERS = {
  '#/': 'nav[aria-label="Home sections"]',
  '#/harian': 'button[aria-label="Previous day"]',
  '#/chatbot': 'textarea[placeholder="Describe your symptoms or medical question…"]',
  '#/settings': '[aria-label="Settings section"],nav[aria-label="Settings sections"]',
  '#/profile': '[role="tablist"][aria-label="Profile views"]',
  '#/clinical-hub': 'main[aria-label="Clinical command surface"] section[aria-label="Ask and record"]',
  '#/fitness-hub': '[role="tablist"][aria-label="Your Body workspace"]',
  '#/health-data': '.pmd-health-profile-page button#hp-data-source[aria-label="Data Source"]',
  '#/all-features': 'input[placeholder="Search Panacea"]',
  '#/semua-fitur': 'input[placeholder="Search Panacea"]',
}
export function f2AuditExpectation(app, route, email, token) {
  if (!Object.hasOwn(MARKERS, route)) throw new Error('F2 route has no readiness contract')
  if (!email || typeof token !== 'string' || !token) throw new Error('F2 synthetic login unavailable')
  const url = new URL(app)
  url.hash = route === '#/all-features' ? '#/semua-fitur' : route
  return { url: url.href, marker: MARKERS[route], email, token }
}
// Serialized into Playwright. Return only a fixed diagnostic, not account data.
export function f2AuditRouteProblem(expected, win = window) {
  if (win.location.href !== expected.url) return 'unexpected route'
  const doc = win.document
  const visible = node => {
    const r = node.getBoundingClientRect()
    if (r.width <= 0 || r.height <= 0) return false
    for (let el = node; el; el = el.parentElement) {
      const s = win.getComputedStyle(el)
      if (el.hidden || el.getAttribute('aria-hidden') === 'true' || s.display === 'none' || s.visibility === 'hidden' || (s.opacity !== '' && Number(s.opacity) === 0)) return false
    }
    return true
  }
  const has = (selector, root = doc) => Array.from(root.querySelectorAll(selector)).some(visible)
  if (has('[data-route-error]') || has('input[type="email"][placeholder="nama@email.com"]')) return 'error or login screen'
  try {
    const account = JSON.parse(win.localStorage.getItem('panaceamed.session.v1') || 'null')?.account
    if (account?.email !== expected.email || account.role !== 'pasien' || win.localStorage.getItem('pmd-token') !== expected.token) return 'synthetic account mismatch'
  } catch { return 'synthetic account unavailable' }
  if (!has('button[aria-label="Menu akun dan keluar"]')) return 'account control missing'
  const stage = Array.from(doc.querySelectorAll('main.pmd-page-stage')).find(visible)
  if (!stage) return 'page stage missing'
  if (Array.from(stage.querySelectorAll('[role="status"][aria-busy="true"]')).some(node => visible(node) && node.querySelector('.sr-only')?.textContent.trim() === 'Loading page')) return 'route still loading'
  return has(expected.marker, stage) ? null : 'intended route marker missing'
}

export async function openF2AuditRoute(page, app, route, email, token, settleMs) {
  const expected = f2AuditExpectation(app, route, email, token)
  const started = Date.now()
  const target = new URL(route, app)
  const previous = new URL(page.url())
  const reply = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 120000 })
  // HashRouter navigation within the loaded document has no HTTP response.
  const sameDocument = previous.origin === target.origin && previous.pathname === target.pathname && previous.search === target.search
  if (reply ? !reply.ok() : !sameDocument) throw new Error(`F2 ${route}: document navigation failed`)
  // Use a bounded browser-side polling function. It is self-contained to avoid
  // evaluating imported functions inside the browser's JS context.
  const deadline = Date.now() + 60000
  let problem
  do {
    problem = await page.evaluate(f2AuditRouteProblem, expected)
    if (!problem) break
    await page.waitForTimeout(200)
  } while (Date.now() < deadline)
  if (problem) throw new Error(`F2 ${route}: readiness failed (${problem})`)
  const readyMs = Date.now() - started
  await page.waitForTimeout(settleMs)
  problem = await page.evaluate(f2AuditRouteProblem, expected)
  if (problem) throw new Error(`F2 ${route}: readiness lost before measurement (${problem})`)
  return readyMs
}
