import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
// Run against a static, synthetic-data-only local build. Never target a live site.
const origin=process.env.QA_ORIGIN || 'http://127.0.0.1:5194'
assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/)
assert.ok(process.env.QA_OUT, 'QA_OUT is required for reproducible measurements')
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const rows=[]
try{for(const width of [390,1440])for(const theme of ['light','dark'])for(const route of ['#/clinical-hub','#/harian']){
 const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(theme=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{id:'synthetic-offline',email:'gradient-qa@example.test',name:'Synthetic QA',role:'pasien',isOwner:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},theme)
 const page=await ctx.newPage();await page.goto(origin+'/'+route);await page.getByRole('button',{name:'Menu akun dan keluar'}).waitFor();await page.waitForTimeout(1200)
 const candidates=await page.evaluate(()=>{
  const result=[],seen=new Set(),walk=document.createTreeWalker(document.querySelector('main.pmd-page-stage')||document.body,NodeFilter.SHOW_TEXT)
  const cn=document.createElement('canvas');cn.width=cn.height=1;const c=cn.getContext('2d',{willReadFrequently:true})
  const parse=x=>{c.clearRect(0,0,1,1);c.fillStyle='rgba(1,2,3,0.123)';c.fillStyle=x;c.fillRect(0,0,1,1);return Array.from(c.getImageData(0,0,1,1).data)}
  for(let n;(n=walk.nextNode());){
   if(!n.nodeValue.trim())continue
   const el=n.parentElement,s=getComputedStyle(el)
   if(el.closest('[aria-hidden="true"],script,style,canvas,svg,.sr-only,button[disabled]')||el.hasAttribute('data-qa-contrast-probe-id'))continue
   if(s.display==='none'||s.visibility==='hidden'||s.textShadow!=='none'||s.backgroundImage!=='none'||parse(s.backgroundColor)[3]>0||!el.getClientRects().length)continue
   let gradient=null,blocked=false
   for(let a=el;a;a=a.parentElement){const st=getComputedStyle(a)
    if(st.display==='none'||st.visibility==='hidden'||Number(st.opacity)!==1||st.mixBlendMode!=='normal'||st.filter!=='none'){blocked=true;break}
    if(!gradient&&st.backgroundImage!=='none')gradient=a
    if(!gradient&&parse(st.backgroundColor)[3]===255)break
   }
   if(blocked||!gradient)continue
   const label=el.tagName.toLowerCase()+'.'+(typeof el.className==='string'?el.className.trim().split(/\s+/).slice(0,4).join('.'):'')
   const bg=getComputedStyle(gradient).backgroundImage.replace(/url\([^)]*\)/g,'url(asset)').slice(0,200)
   if(!(label==='div.text-[9px].font-black.uppercase.tracking-[.16em]'&&el.closest('section[aria-label="Eleven body systems source-backed 3D atlas"]') || label==='div.text-[9px].font-black.uppercase.tracking-[.22em]'&&el.closest('[data-body-pathophysiology-network]') || label==='span.text-[17px].font-black.leading-none.tabular-nums'&&n.nodeValue.trim()==='—'))continue;
   const key=[label,s.color,bg].join('|');if(seen.has(key))continue;seen.add(key)
   const id='q'+result.length;el.setAttribute('data-qa-contrast-probe-id',id)
   result.push({id,label,fg:s.color,rgba:parse(s.color),bg,font:Number.parseFloat(s.fontSize),weight:Number.parseInt(s.fontWeight,10)})
   if(result.length>=25)break
  }
  return result
 })
 for(const c of candidates){
  const q=page.locator('[data-qa-contrast-probe-id="'+c.id+'"]')
  try{
   await q.scrollIntoViewIfNeeded({timeout:1800})
   const rect=await q.evaluate(el=>{const node=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim());if(!node)return null;const rr=document.createRange();rr.selectNodeContents(node);const r=[...rr.getClientRects()].find(r=>r.width>=4&&r.height>=4&&r.top>=0&&r.bottom<=innerHeight);if(!r)return null;const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!el.contains(hit))return null;return {x:r.left,y:r.top,width:r.width,height:r.height}})
   if(!rect){rows.push({width,theme,route,label:c.label,fg:c.fg,unmeasured:true});continue}
   await q.evaluate(el=>{el.style.visibility='hidden'})
   const png=await page.screenshot({clip:{x:Math.ceil(rect.x),y:Math.ceil(rect.y),width:Math.floor(rect.width)-1,height:Math.floor(rect.height)-1}})
   await q.evaluate(el=>{el.style.visibility=''})
   const min=await page.evaluate(async({png,rgba})=>{
      const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();const can=document.createElement('canvas');can.width=im.width;can.height=im.height;const g=can.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,can.width,can.height).data
      const l=a=>a.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);let min=Infinity;for(let i=0;i<d.length;i+=4){const bg=Array.from(d.slice(i,i+3)),fg=bg.map((x,j)=>rgba[j]*(rgba[3]/255)+x*(1-rgba[3]/255)),a=l(bg),b=l(fg);min=Math.min(min,(Math.max(a,b)+.05)/(Math.min(a,b)+.05))}return min
   },{png:png.toString('base64'),rgba:c.rgba})
   const threshold=c.font>=24||(c.font>=18.66&&c.weight>=700)?3:4.5
   rows.push({width,theme,route,label:c.label,fg:c.fg,bg:c.bg,min,threshold})
  }catch{await q.evaluate(el=>el.style.visibility='').catch(()=>{});rows.push({width,theme,route,label:c.label,fg:c.fg,unmeasured:true})}
 }
 console.log(width,theme,route,'candidates',candidates.length)
 await ctx.close()
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}

const expected = ['light', 'dark'].flatMap(theme => [
  ...[390,1440].map(width => [width,theme,'#/harian','span.text-[17px].font-black.leading-none.tabular-nums'].join('|')),
  ...['.16em','.22em'].map(tracking => [1440,theme,'#/clinical-hub','div.text-[9px].font-black.uppercase.tracking-['+tracking+']'].join('|')),
])
assert.deepEqual(rows.map(r=>[r.width,r.theme,r.route,r.label].join('|')).sort(), expected.sort(), 'Expected exact clinical desktop and Harian mobile/desktop targets in both themes')
for(const r of rows) {
  assert.equal(r.unmeasured, undefined, JSON.stringify(r))
  assert.ok(r.min >= r.threshold, JSON.stringify(r))
}
console.log('Gradient label contrast: 8/8 measurements within AA thresholds')
