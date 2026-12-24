// Synthetic local atlas only. Test keyboard return focus on actual search actions.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
const origin=process.env.QA_ORIGIN
assert.match(origin,/^http:\/\/127\.0\.0\.1:[0-9]+$/)
assert.ok(process.env.QA_OUT)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),out=[]
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript(th=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{id:'synthetic-atlas-search',email:'atlas-search-qa@example.test',name:'Synthetic QA',role:'pasien',isOwner:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',th)},theme)
  const page=await ctx.newPage();const response=await page.goto(origin+'/#/body-exposure',{waitUntil:'domcontentloaded'})
  assert.equal(response?.status(),200)
  assert.equal(new URL(page.url()).hash,'#/body-exposure')
  const trigger=page.getByRole('button',{name:'Search a structure',exact:true}),input=page.getByRole('searchbox',{name:'Search a structure by name'}),results=page.getByRole('group',{name:'Matching structures'})
  const focused=async()=>{await page.waitForTimeout(150);return page.evaluate(()=>({tag:document.activeElement?.tagName,aria:document.activeElement?.getAttribute('aria-label'),role:document.activeElement?.getAttribute('role'),visible:document.activeElement?.matches(':focus-visible')}))}
  const open=async()=>{await trigger.focus();await page.keyboard.press('Enter');await input.waitFor({state:'visible'});return await focused()}
  const query=async()=>{await input.fill('kidney');await results.getByRole('button').first().waitFor({state:'visible'});}
  if(width===390){
    const more=page.locator('[data-atlas-more]');await more.waitFor({state:'visible'})
    if(!await trigger.isVisible()){await more.focus();await page.keyboard.press('Enter')}
    await trigger.waitFor({state:'visible'})
    const initial=await open()
    await page.keyboard.press('Escape');await trigger.waitFor({state:'visible'});const escape=await focused()
    await open();await page.getByRole('button',{name:'Close search'}).focus();await page.keyboard.press('Enter');await trigger.waitFor({state:'visible'});const close=await focused()
    await open();await query();await input.focus();await page.keyboard.press('Enter');await trigger.waitFor({state:'visible'});const choose=await focused()
    assert.equal(await results.count(),0,'search results closed')
    out.push({width,theme,initial,escape,close,choose})
  }else{
    await input.waitFor({state:'visible'})
    await page.keyboard.press('Tab');await input.focus();await query()
    await results.getByRole('button').first().focus();await page.keyboard.press('Enter')
    await results.waitFor({state:'hidden'});const choose=await focused()
    assert.equal(await input.inputValue(),'')
    await input.focus();await input.fill('kidney');await page.keyboard.press('Escape');await results.waitFor({state:'hidden'});const escape=await focused()
    assert.equal(await input.inputValue(),'')
    out.push({width,theme,choose,escape})
  }
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(out,null,2))}
assert.deepEqual(out.map(r=>[r.width,r.theme].join('|')).sort(),[390,1440].flatMap(w=>['light','dark'].map(t=>[w,t].join('|'))).sort())
for(const r of out){
 const target=r.width===390?'Search a structure':'Search a structure by name'
 if(r.width===390){assert.equal(r.initial.aria,'Search a structure by name');assert.ok(r.initial.visible);assert.equal(r.close.aria,target);assert.ok(r.close.visible)}
 assert.equal(r.escape.aria,target,JSON.stringify(r));assert.ok(r.escape.visible)
 assert.equal(r.choose.aria,target,JSON.stringify(r));assert.ok(r.choose.visible)
}
console.log('Atlas search focus return: all 4 viewport/theme arrangements')
