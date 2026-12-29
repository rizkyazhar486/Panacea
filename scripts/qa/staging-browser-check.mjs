// E7 staging-only anonymous browser boundary. The public production runner is
// intentionally unchanged. Reuse its pure verdicts, not its redirect behavior.
// No patient identities, session injection, screenshots, or raw URLs in evidence.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { assessPublicPage, productionAssetFailure } from './production-browser-verdict.mjs'
import { PRODUCTION_HOSTS, stagingOriginProblem } from './staging-credentials.mjs'

export const newBoundaryCounts = () => ({ blocked: 0, blocking: 0, external: 0, redirects: 0, transport: 0, methods: 0, sockets: 0 })
export function stagingBrowserOrigins(env) {
  if (stagingOriginProblem(env?.PROD_URL) || stagingOriginProblem(env?.PROD_API_URL)) return null
  return { frontend: new URL(env.PROD_URL.trim()).origin, backend: new URL(env.PROD_API_URL.trim()).origin }
}

// Routing must not follow redirects internally or forward a redirect to Chromium:
// Playwright does not necessarily invoke the route handler for each redirect hop.
export async function guardStagingRoute(route, origins, counts) {
  const request = route.request()
  const type = request.resourceType()
  const navigation = request.isNavigationRequest()
  const block = async (category, blocking = true) => {
    counts.blocked++
    if (blocking) counts.blocking++
    if (category) counts[category]++
    await route.abort()
  }
  let url
  try { url = new URL(request.url()) } catch { return block('external') }
  if (![origins.frontend, origins.backend].includes(url.origin) || (navigation && url.origin !== origins.frontend)) {
    const production = PRODUCTION_HOSTS.includes(url.hostname.toLowerCase().replace(/\.+$/, ''))
    return block('external', production || navigation || ['document', 'script', 'xhr', 'fetch', 'eventsource', 'websocket'].includes(type))
  }
  const safeMethod = ['GET', 'HEAD'].includes(request.method()) || (request.method() === 'OPTIONS' && !navigation && url.origin === origins.backend)
  if (!safeMethod) return block('methods')
  let response
  try { response = await route.fetch({ maxRedirects: 0, timeout: 20000 }) } catch { return block('transport') }
  if (response.status() >= 300 && response.status() < 400) return block('redirects')
  // No raw response is persisted. The opaque response is delivered only to this
  // fresh staging browser, within the explicitly configured origin boundary.
  try { await route.fulfill({ response }) } catch { return block('transport') }
}

const sameOrigin = (url, origin) => { try { return new URL(url).origin === origin } catch { return false } }
export async function runStagingBrowser(browser, origins) {
  const report = { scope: 'anonymous-staging-browser-only', ok: false, viewports: [] }
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const counts = newBoundaryCounts()
    const v = { width, height, boundary: counts, rootStatus: null, frontendOriginMatched: false, rootFailures: 0,
      assetFailures: 0, pageErrors: 0, rootOverflow: false, webgl2: false, bodyOriginMatched: false, bodyNavigationSucceeded: false,
      bodyCanvasPresent: false, bodyClinicalAccessVerified: false, bodyOverflow: false, bodyFailures: 0 }
    report.viewports.push(v)
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
    try {
      await context.route('**/*', route => guardStagingRoute(route, origins, counts))
      await context.routeWebSocket('**/*', socket => { counts.sockets++; counts.blocked++; counts.blocking++; socket.close() })
      const page = await context.newPage()
      const assets = []
      page.on('pageerror', () => { v.pageErrors++ })
      page.on('requestfailed', request => {
        const failure = productionAssetFailure({ url: request.url(), requestFailure: 'request failed' }, origins.frontend)
        if (failure) assets.push(failure)
      })
      page.on('response', response => {
        const failure = productionAssetFailure({ url: response.url(), status: response.status(), contentType: response.headers()['content-type'] || '' }, origins.frontend)
        if (failure) assets.push(failure)
      })
      const root = await page.goto(origins.frontend + '/', { waitUntil: 'load', timeout: 60000 }).catch(() => null)
      v.rootStatus = root?.status() ?? null
      v.frontendOriginMatched = sameOrigin(page.url(), origins.frontend)
      if (root && v.frontendOriginMatched) {
        await page.waitForTimeout(3000)
        const observed = await page.evaluate(() => ({ title: document.title, bodyTextChars: (document.body.innerText || '').length,
          rootErrorText: Array.from(document.querySelectorAll('[role="alert"]')).map(e => e.textContent || '').find(s => /something went wrong/i.test(s)) || '',
          overflowX: document.documentElement.scrollWidth > innerWidth, webgl2: !!document.createElement('canvas').getContext('webgl2') }))
        v.rootOverflow = observed.overflowX
        v.webgl2 = observed.webgl2
        v.rootFailures = assessPublicPage({ status: v.rootStatus, ...observed, assetFailures: assets }).length
        v.frontendOriginMatched = sameOrigin(page.url(), origins.frontend)
      } else v.rootFailures = 1
      // An anonymous Body path may show login; it never counts as a verified
      // anatomical or clinical workflow. Keep the navigation and origin check.
      const body = await page.goto(origins.frontend + '/body-exposure/canonical', { waitUntil: 'load', timeout: 60000 }).catch(() => null)
      if (body?.status() === 200) {
        await page.waitForTimeout(1000)
        v.bodyOriginMatched = sameOrigin(page.url(), origins.frontend)
        if (v.bodyOriginMatched) {
          v.bodyNavigationSucceeded = true
          v.bodyCanvasPresent = (await page.getByTestId('canonical-body-canvas').count()) > 0
          const observed = await page.evaluate(() => ({ title: document.title, bodyTextChars: (document.body.innerText || '').length,
            rootErrorText: Array.from(document.querySelectorAll('[role="alert"]')).map(e => e.textContent || '').find(s => /something went wrong/i.test(s)) || '',
            overflowX: document.documentElement.scrollWidth > innerWidth }))
          v.bodyOverflow = observed.overflowX
          v.bodyFailures = assessPublicPage({ status: body.status(), ...observed }).length
        }
      }
      v.assetFailures = assets.length
    } catch { v.pageErrors++ } finally { await context.close() }
  }
  report.ok = report.viewports.length === 2 && report.viewports.every(v => v.frontendOriginMatched && v.bodyOriginMatched &&
    v.rootStatus === 200 && v.bodyNavigationSucceeded && !v.rootOverflow && !v.bodyOverflow && !v.rootFailures &&
    !v.bodyFailures && !v.assetFailures && !v.pageErrors && !v.boundary.blocking)
  return report
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origins = stagingBrowserOrigins(process.env)
  let report = { scope: 'anonymous-staging-browser-only', ok: false, viewports: [], reason: 'configuration_invalid' }
  let browser
  try {
    if (origins) {
      const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
      browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox', '--enable-webgl', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
      report = await runStagingBrowser(browser, origins)
    }
  } catch { report = { scope: 'anonymous-staging-browser-only', ok: false, viewports: [], reason: 'browser_unavailable' } }
  finally { if (browser) await browser.close() }
  const out = process.env.OUT || 'staging-check'
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report))
  process.exitCode = report.ok ? 0 : 1
}
