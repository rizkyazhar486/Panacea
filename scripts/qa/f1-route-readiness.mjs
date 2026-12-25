// A route that timed out and a browser evaluation that failed early are different evidence.
export async function waitForF1RouteReady(page, route, timeout) {
  const markers = {
    '#/harian': 'button[aria-label="Previous day"]',
    '#/health-data': '.pmd-health-profile-page button#hp-data-source[aria-label="Data Source"]',
    '#/clinical-hub': 'main[aria-label="Clinical command surface"] section[aria-label="Ask and record"]',
  }
  if (!Object.hasOwn(markers, route)) throw new Error('unknown F1 positive-control route')
  const start = Date.now()
  try {
    await page.waitForFunction(({ route, marker }) => {
      if (location.hash !== route || document.body.innerText.trim().length <= 200) return false
      if (document.querySelector('[data-route-error]')) return false
      try {
        const session = JSON.parse(localStorage.getItem('panaceamed.session.v1') || 'null')
        if (session?.account?.email !== 'pasien-f1@example.com' || session.account.role !== 'pasien' || !localStorage.getItem('pmd-token')) return false
      } catch { return false }
      const node = document.querySelector('main.pmd-page-stage ' + marker)
      if (!node || !node.getClientRects().length) return false
      for (let el = node; el; el = el.parentElement) {
        const style = getComputedStyle(el)
        if (el.hidden || el.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.visibility === 'hidden') return false
      }
      return true
    }, { route, marker: markers[route] }, { timeout })
  } catch (error) {
    // Avoid raw exception text/URLs/record content in the evidence. Preserve failure kind and
    // actual elapsed time instead of printing a fabricated full timeout after an early error.
    const kind = error?.name === 'TimeoutError' ? 'timeout'
      : /execution context (?:was )?destroyed|cannot find context with specified id/i.test(String(error?.message ?? '')) ? 'execution-context-lost'
      : 'evaluation-failed'
    throw new Error(`${route} readiness ${kind} after ${Date.now() - start}ms (budget ${timeout}ms)`)
  }
}
