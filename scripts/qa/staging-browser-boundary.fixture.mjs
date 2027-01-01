// Real anonymous Chromium + three isolated loopback HTTP servers. No external
// network, credentials, or patient fixtures. The CLI staging contract remains HTTPS.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { runStagingBrowser } from './staging-browser-check.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const servers = []
const listen = async handler => {
  const server = createServer(handler)
  servers.push(server)
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  return `http://127.0.0.1:${server.address().port}`
}
let outsideRequests = 0
let backendRequests = 0
let mode = 'positive'
const outside = await listen((req,res) => { outsideRequests++; res.end('unexpected') })
const backend = await listen((req,res) => { backendRequests++; res.setHeader('access-control-allow-origin','*'); res.end('{"ok":true}') })
const frontend = await listen((req,res) => {
  if (req.url === '/assets/main.css') { res.setHeader('content-type','text/css'); res.end('body { margin: 0; }'); return }
  if (mode === 'body-error' && req.url === '/body-exposure/canonical') { res.setHeader('content-type','text/html'); res.end('<title>Staging</title><div role="alert">Something went wrong</div>'); return }
  if (mode === 'redirect' && req.url === '/') { res.writeHead(302,{ location: outside + '/' }); res.end(); return }
  res.setHeader('content-type','text/html; charset=utf-8')
  const script = mode === 'external' ? `fetch('${outside}/never').catch(()=>{})` : `fetch('${backend}/api/health').catch(()=>{})`
  res.end(`<!doctype html><html><head><title>Staging synthetic</title><link rel="stylesheet" href="/assets/main.css"></head><body><main>Anonymous staging fixture</main><script>${script}</script></body></html>`)
})
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--no-sandbox'] })
try {
  const positive = await runStagingBrowser(browser, { frontend, backend })
  assert.equal(positive.ok, true, JSON.stringify(positive))
  assert.equal(positive.viewports.length, 2)
  assert.equal(positive.viewports.every(v => v.bodyClinicalAccessVerified === false), true)
  assert.ok(backendRequests >= 2, 'allowed backend actually contacted')
  for (const variant of ['redirect','external']) {
    mode = variant
    const negative = await runStagingBrowser(browser, { frontend, backend })
    assert.equal(negative.ok, false, variant)
    assert.equal(negative.viewports.every(v => v.boundary.blocking > 0), true, variant)
  }
  mode = 'body-error'
  const bodyError = await runStagingBrowser(browser, { frontend, backend })
  assert.equal(bodyError.ok, false)
  assert.equal(bodyError.viewports.every(v => v.bodyFailures > 0), true)
  assert.equal(outsideRequests, 0, 'non-allowed destination must never receive a request')
  console.log('staging browser boundary: 2/2 positive viewports, 6/6 negative viewports, 0 outside contacts; anonymous synthetic only')
} finally {
  await browser.close()
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))))
}
