// Real synthetic static Body Analyzer screen; no file chosen or camera accessed.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
const origin=process.env.QA_ORIGIN
assert.match(origin,/^http:\/\/127\.0\.0\.1:[0-9]+$/)
assert.ok(process.env.QA_OUT)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
const results=[]
const pixels=async(page,png)=>page.evaluate(async data=>{
 const im=new Image();im.src='data:image/png;base64,'+data;await im.decode()
 const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0)
 const a=g.getImageData(0,0,c.width,c.height).data;let n=0
 for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-165)<=4&&Math.abs(a[i+1]-243)<=4&&Math.abs(a[i+2]-252)<=4)n++
 return n
},png.toString('base64'))
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===origin||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript(th=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{id:'synthetic-body-focus',email:'body-focus@example.test',name:'Synthetic QA',role:'pasien',isOwner:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',th)},theme)
  const page=await ctx.newPage();await page.goto(origin+'/#/tubuh?system=urinary')
  await page.getByRole('heading',{name:'Your Body: body analyzer'}).waitFor({state:'attached'})
  for(const labelName of ['Front photo','Profile photo']){
   const q=page.getByLabel(labelName,{exact:true});await q.waitFor({state:'attached'})
   assert.equal(await q.count(),1,'unique native input label')
   await q.evaluate(e=>{e.blur();e.labels[0].scrollIntoView({block:'center'})})
   const read=()=>q.evaluate(e=>{const l=e.labels[0],s=getComputedStyle(l),r=l.getBoundingClientRect();return {type:e.type,active:document.activeElement===e,focusVisible:e.matches(':focus-visible'),focusWithin:l.matches(':focus-within'),clip:[Math.max(0,Math.floor(r.x)-6),Math.max(0,Math.floor(r.y)-6),Math.min(innerWidth-Math.max(0,Math.floor(r.x)-6),Math.ceil(r.width)+12),Math.min(innerHeight-Math.max(0,Math.floor(r.y)-6),Math.ceil(r.height)+12)],size:[r.width,r.height],shadow:s.boxShadow,value:e.value}})
   const before=await read(),clip={x:before.clip[0],y:before.clip[1],width:before.clip[2],height:before.clip[3]}
   const beforePixels=await pixels(page,await page.screenshot({clip}))
   await page.keyboard.press('Tab');await q.focus()
   const after=await read()
   const afterPixels=await pixels(page,await page.screenshot({clip}))
   results.push({width,theme,label:labelName,before,after,beforePixels,afterPixels})
   console.log(width,theme,labelName,before.shadow,after.shadow,beforePixels,afterPixels)
   await q.evaluate(e=>e.blur())
  }
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(results,null,2))}
const expected=[390,1440].flatMap(w=>['light','dark'].flatMap(t=>['Front photo','Profile photo'].map(l=>[w,t,l].join('|')))).sort()
assert.deepEqual(results.map(r=>[r.width,r.theme,r.label].join('|')).sort(),expected)
for(const r of results){
 assert.equal(r.before.type,'file');assert.equal(r.after.value,'');assert.ok(r.after.active&&r.after.focusVisible&&r.after.focusWithin)
 assert.ok(r.after.size.every(v=>v>=44),'visible label touch target')
 assert.notEqual(r.after.shadow,r.before.shadow,JSON.stringify(r))
 assert.ok(r.afterPixels-r.beforePixels>100,'visible pale cyan focus ring must be rendered: '+JSON.stringify(r))
}
console.log('Native file input focus indication: 8/8')
