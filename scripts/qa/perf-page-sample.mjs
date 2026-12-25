// Test-only collector. It is serialized into page.evaluate, so every dependency lives inside
// the function. Capture performance metrics before probing DOM; both occur in one synchronous
// evaluation at the existing settle deadline, not after an extra readiness wait.
export function collectPerfPageSample(expected, win = window) {
  const p = win.performance
  const nav = p.getEntriesByType('navigation')[0]
  const fcp = p.getEntriesByName('first-contentful-paint')[0]
  const rs = p.getEntriesByType('resource')
  const bytes = (xs) => xs.reduce((a, r) => a + (r.encodedBodySize || 0), 0)
  const metrics = {
    nav: nav ? { ttfb: nav.responseStart, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd, doc: nav.encodedBodySize || 0 } : null,
    fcp: fcp ? fcp.startTime : null, perf: win.__perf, requests: rs.length + 1,
    bytesTotal: bytes(rs) + (nav?.encodedBodySize || 0), bytesJs: bytes(rs.filter((r) => /\.m?js(\?|$)/.test(r.name))),
  }
  const reject = (galat) => ({ galat })
  // Verify the full intended URL, not just a successful shell-document HTTP response.
  if (win.location.href !== expected.url) return reject('unexpected performance route')
  const doc = win.document
  const visible = (node) => {
    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    for (let el = node; el; el = el.parentElement) {
      const style = win.getComputedStyle(el)
      if (el.hidden || el.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.visibility === 'hidden' || (style.opacity !== '' && Number(style.opacity) === 0)) return false
    }
    return true
  }
  const has = (selector, root = doc) => Array.from(root.querySelectorAll(selector)).some(visible)
  const textHas = (selector, text, root = doc) => Array.from(root.querySelectorAll(selector)).some((node) => visible(node) && node.textContent.trim() === text)
  if (has('[data-route-error]') || textHas('[role="alert"] h1', 'Something went wrong')) return reject('performance error boundary')
  if (has('input[type="email"][placeholder="nama@email.com"]')) return reject('unexpected performance login screen')
  // F1 uses the shell notification/account controls for signed-in navigation. Check same
  // synthetic session as well, reading only comparison values; no account/token is emitted.
  let session, token
  try {
    session = JSON.parse(win.localStorage.getItem('panaceamed.session.v1') || 'null')
    token = win.localStorage.getItem('pmd-token')
  } catch {
    return reject('unreadable performance session')
  }
  const accountControl = has('button[aria-label="Menu akun dan keluar"]')
  if (!expected.signedIn) {
    if (session?.account || token || accountControl) return reject('unexpected authenticated performance session')
    const hero = Array.from(doc.querySelectorAll('main[data-pmd-unclamped="true"][data-pmd-liquid="off"] h1')).some((heading) =>
      visible(heading) && heading.textContent.includes('One body.') && heading.textContent.includes('All your health data.'))
    return hero ? metrics : reject('public performance landing not ready')
  }
  if (!accountControl || session?.account?.email !== expected.email || session?.account?.role !== 'pasien' || token !== expected.token || !token) {
    return reject('synthetic performance account mismatch')
  }
  const stage = Array.from(doc.querySelectorAll('main.pmd-page-stage')).find(visible)
  if (!stage) return reject('performance page stage missing')
  // RangkaHalaman's accessible loading message is specific to the route-level fallback;
  // other independent lazy cards may legitimately load in an otherwise ready page.
  if (Array.from(stage.querySelectorAll('[role="status"][aria-busy="true"]')).some((node) =>
    visible(node) && node.querySelector('.sr-only')?.textContent.trim() === 'Loading page')) return reject('performance route still loading')
  // Stable, route-specific primary controls from the existing page implementations, not shell
  // titles or arbitrary text length. Require them inside the authenticated page stage.
  const markers = {
    'beranda-pasien': 'nav[aria-label="Home sections"]',
    harian: 'button[aria-label="Previous day"]',
    chatbot: 'textarea[placeholder="Describe your symptoms or medical question…"]',
    'clinical-hub': 'main[aria-label="Clinical command surface"] section[aria-label="Ask and record"]',
    'health-data': '.pmd-health-profile-page button#hp-data-source[aria-label="Data Source"]',
  }
  return Object.hasOwn(markers, expected.name) && has(markers[expected.name], stage)
    ? metrics
    : reject('intended performance page not ready')
}
