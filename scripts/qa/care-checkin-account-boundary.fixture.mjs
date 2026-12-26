// Actual StoreProvider and CekHarian rendered in anonymous local Chromium with
// synthetic server identities. No production endpoints, patient records, or credentials.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { build } from 'esbuild'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const plans = []
const sent = []
let delayA = false, releaseA = null, bundle = '', authUnavailable = true
const json = (res, value, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)) }
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const account = req.headers.authorization?.replace('Bearer synthetic-', '')
  const user = id => ({ id, email: `${id}@example.test`, name: 'Synthetic', role: 'pasien' })
  if (path === '/') { res.setHeader('content-type','text/html'); res.end('<!doctype html><div id="root"></div><script type="module" src="/app.js"></script>'); return }
  if (path === '/app.js') { res.setHeader('content-type','text/javascript'); res.end(bundle); return }
  if (path === '/api/auth/me') return authUnavailable && account === 'scope-a' ? json(res, {}, 503) : account ? json(res, { user: user(account === 'scope-c' ? 'scope-b' : account) }) : json(res, {}, 401)
  if (path === '/api/settings') return json(res, { settings: {} })
  if (path === '/api/care/plans') {
    plans.push(account)
    if (account === 'scope-a' && delayA) await new Promise(resolve => { releaseA = resolve })
    const question = account === 'scope-a' ? 'Synthetic A question' : 'Synthetic B question'
    return json(res, { plans: [{ plan: { id: `synthetic-plan-${account}`, questions: [{ id: 'q1', prompt: question, kind: 'text', required: true }] }, dokterEmail: 'clinician@example.test', reports: [] }] })
  }
  if (path === '/api/care/reports' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk
    const body = JSON.parse(raw); sent.push({ account, body }); return json(res, { ok: true })
  }
  return json(res, { ok: true, settings: {}, profile: {}, items: [], plans: [] })
})
await new Promise((resolve,reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve) })
const origin = `http://127.0.0.1:${server.address().port}`
const entry = `import React from 'react'; import { createRoot } from 'react-dom/client'; import { StoreProvider, useStore } from './src/lib/store'; import { setAuthToken } from './src/lib/api'; import { CekHarian } from './src/components/clinical/CekHarian';
function Harness(){const {login, logout}=useStore();const select=(id)=>{setAuthToken('synthetic-'+id);login({id,email:id+'@example.test',name:'Synthetic',role:'pasien',isSubscriber:false,loggedAt:new Date().toISOString()})};return <><button onClick={()=>select('scope-a')}>Synthetic A</button><button onClick={()=>select('scope-b')}>Synthetic B</button><button onClick={()=>select('scope-c')}>Synthetic mismatch</button><CekHarian/></>};createRoot(document.getElementById('root')).render(<StoreProvider><Harness/></StoreProvider>);`
let browser
try {
  const out = await build({ stdin:{ contents:entry, loader:'tsx', resolveDir:process.cwd() }, bundle:true, write:false, format:'esm', platform:'browser', define:{'import.meta.env':JSON.stringify({ VITE_API_URL:origin })}, loader:{'.css':'empty','.svg':'empty','.png':'empty','.webp':'empty'}, jsx:'automatic', logLevel:'silent' })
  bundle = out.outputFiles[0].text
  browser = await chromium.launch({ executablePath:process.env.CHROME || undefined, headless:true, args:['--no-sandbox'] })
  const context = await browser.newContext({ viewport:{width:390,height:844}, serviceWorkers:'block' })
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  const page = await context.newPage()
  await page.goto(origin)
  await page.getByRole('button',{name:'Synthetic A',exact:true}).click()
  await page.getByRole('button',{name:'Retry verification'}).waitFor()
  assert.equal(plans.includes('scope-a'),false)
  authUnavailable = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  const aInput = page.getByRole('textbox',{name:'Synthetic A question'})
  await aInput.waitFor()
  const beforeRenewal = plans.filter(x=>x==='scope-a').length
  await page.getByRole('button',{name:'Synthetic A',exact:true}).click()
  for(let i=0;i<100 && plans.filter(x=>x==='scope-a').length<=beforeRenewal;i++) await new Promise(r=>setTimeout(r,20))
  assert.ok(plans.filter(x=>x==='scope-a').length>beforeRenewal, 'same-account renewal requires fresh server identity')
  await aInput.fill('synthetic A draft')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(150)
  assert.equal(await aInput.inputValue(),'synthetic A draft', 'normal reconnect does not discard verified draft')
  await page.getByRole('button',{name:'Synthetic B',exact:true}).click()
  const bInput = page.getByRole('textbox',{name:'Synthetic B question'})
  await bInput.waitFor()
  assert.equal(await bInput.inputValue(),'')
  assert.equal(await page.getByRole('textbox',{name:'Synthetic A question'}).count(),0)
  await bInput.fill('synthetic B answer'); await page.getByRole('button',{name:'Send to my doctor'}).evaluate(button => { button.click(); button.click() })
  await page.getByText('Sent to your doctor for review.').waitFor()
  assert.deepEqual(sent.map(x=>[x.account,x.body.answers[0]?.value]), [['scope-b','synthetic B answer']])
  delayA = true
  await page.getByRole('button',{name:'Synthetic A',exact:true}).click()
  for (let i=0; i<100 && !releaseA; i++) await new Promise(r=>setTimeout(r,20))
  assert.ok(releaseA, 'synthetic A response must be pending')
  await page.getByRole('button',{name:'Synthetic B',exact:true}).click()
  await bInput.waitFor(); releaseA(); await page.waitForTimeout(300)
  assert.equal(await page.getByRole('textbox',{name:'Synthetic A question'}).count(),0)
  await page.getByRole('button',{name:'Synthetic mismatch',exact:true}).click()
  await page.waitForTimeout(500)
  assert.equal(await page.getByRole('region',{name:'Daily check-in'}).count(),0)
  assert.equal(plans.includes('scope-c'),false)
  assert.equal(sent.length,1)
  await context.close()
  console.log('care check-in boundary: 6/6 synthetic browser scenarios pass (reconnect, same-account renewal, draft, double-submit, delayed response, mismatch); one owned send only')
} finally {
  releaseA?.(); if(browser) await browser.close(); await new Promise(resolve=>server.close(resolve))
}
