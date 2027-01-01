// F1/F2 browser regression for the actual shared command-bar hook and CSS.
// This synthetic fixture has no backend or external resources.
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const css = fileURLToPath(new URL('../../src/styles/command-bar.css', import.meta.url))
const entry = `
import React, {useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {useCommandBar} from './src/components/useCommandBar'
function Fixture() {
  const ref=useRef(null), [open,setOpen]=useState(false)
  const state=useCommandBar(ref)
  return <><header ref={ref} className="panacea-command-bar" data-panacea-command-bar={state} style={{position:'sticky',top:0,height:64,background:'#fff'}}>
    <button style={{width:180,height:44}} onClick={()=>setOpen(v=>!v)} aria-label="Menu akun dan keluar">Account</button>
    {open && <button aria-label="Log out">Log out</button>}
  </header><main style={{height:2400}}>Synthetic long page</main></>
}
createRoot(document.getElementById('root')).render(<Fixture/>)
`
export async function desktopCommandBarAudit(browser) {
  const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'tsx'},bundle:true,format:'iife',platform:'browser',write:false,define:{'process.env.NODE_ENV':'"production"'}})
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce',serviceWorkers:'block'})
  try {
    await page.setContent('<style>html,body{margin:0;scroll-behavior:auto}</style><div id="root"></div>')
    await page.addStyleTag({path:css})
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const header=page.locator('header[data-panacea-command-bar]')
    await header.waitFor()
    const scroll=async y=>{await page.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),y);await page.waitForFunction(y=>Math.abs(window.scrollY-y)<2,y);await page.waitForTimeout(400)}
    await scroll(800)
    assert.equal(await header.getAttribute('data-panacea-command-bar'),'shown','desktop scroll must keep the sole account menu visible')
    const account=header.getByRole('button',{name:'Menu akun dan keluar'})
    assert.equal(await account.isVisible(),true)
    await account.click()
    assert.equal(await header.getByRole('button',{name:'Log out',exact:true}).isVisible(),true)
    await account.click()
    await page.evaluate(()=>document.activeElement?.blur())
    await page.setViewportSize({width:390,height:844})
    await page.mouse.move(100,500)
    await scroll(1200)
    assert.equal(await header.getAttribute('data-panacea-command-bar'),'hidden','mobile reading mode still hides header')
    await scroll(800)
    assert.equal(await header.getAttribute('data-panacea-command-bar'),'shown','mobile scroll-up still reveals')
    await scroll(1200)
    assert.equal(await header.getAttribute('data-panacea-command-bar'),'hidden')
    await page.setViewportSize({width:1440,height:900})
    await page.waitForFunction(()=>document.querySelector('header').dataset.panaceaCommandBar==='shown')
    assert.equal(await account.isVisible(),true,'desktop resize restores primary account menu')
    console.log('Command bar desktop account/Log out and mobile hide/reveal/resize PASS')
  } finally { await page.close() }
}
