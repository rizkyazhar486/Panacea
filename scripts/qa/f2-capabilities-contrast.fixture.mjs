import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=process.env.QA_URL||'http://localhost:5191/', API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(x=>['127.0.0.1','localhost'].includes(new URL(x).hostname)),'synthetic loopback only')
assert.ok(process.env.QA_OUT,'QA_OUT required')
const res=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'capabilities-f2@example.test',name:'Synthetic QA',role:'pasien'})});assert.equal(res.status,200);const auth=await res.json();assert.ok(auth.token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
try{for(const width of [390,1440])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,t])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t)},[auth,theme])
 const page=await ctx.newPage();await openF2AuditRoute(page,APP,'#/clinical-hub',auth.user.email,auth.token,1000)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 const q=page.locator('summary .fold__word').filter({hasText:/^Capabilities$/});assert.equal(await q.count(),1);await q.scrollIntoViewIfNeeded()
 await page.waitForTimeout(350)
 const s=await q.evaluate(e=>{const st=getComputedStyle(e);const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);const ancestors=[];for(let n=e;n;n=n.parentElement){const a=getComputedStyle(n);ancestors.push({tag:n.tagName,opacity:a.opacity,filter:a.filter,blend:a.mixBlendMode,background:a.backgroundColor})}const cn=document.createElement('canvas');cn.width=cn.height=1;const c=cn.getContext('2d');c.fillStyle=st.color;c.fillRect(0,0,1,1);return{fg:[...c.getImageData(0,0,1,1).data],x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.floor(r.right)-Math.ceil(r.left),h:Math.floor(r.bottom)-Math.ceil(r.top),font:parseFloat(st.fontSize),weight:parseInt(st.fontWeight),hit:e.contains(hit),ancestors}})
 assert.ok(s.hit&&s.x>=0&&s.y>=0&&s.x+s.w<=width&&s.y+s.h<=(width===390?844:900))
 assert.ok(s.ancestors.every(a=>a.opacity==='1'&&a.filter==='none'&&a.blend==='normal'))
 const before=await page.screenshot({animations:'disabled'})
 const old=await q.evaluate(e=>{const v=e.style.getPropertyValue('color'),p=e.style.getPropertyPriority('color');e.style.setProperty('color','transparent','important');return[v,p]})
 const after=await page.screenshot({animations:'disabled'})
 await q.evaluate((e,[v,p])=>{if(v)e.style.setProperty('color',v,p);else e.style.removeProperty('color')},old)
 const restored=await page.screenshot({animations:'disabled'})
 const stats=await page.evaluate(async({b,a,c,s})=>{
   const decode=async str=>{const im=new Image();im.src='data:image/png;base64,'+str;await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const c=cv.getContext('2d');c.drawImage(im,0,0);return c.getImageData(s.x,s.y,s.w,s.h).data}
   const p=await decode(b),q=await decode(a),restoredPixels=await decode(c),lum=v=>v.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);let min=Infinity,max=0,mask=0,whole=Infinity,drift=0
   for(let i=0;i<q.length;i+=4){if(Math.max(...[0,1,2].map(k=>Math.abs(p[i+k]-restoredPixels[i+k])))>=8)drift++;const bg=[...q.slice(i,i+3)],fg=bg.map((v,j)=>v*(1-s.fg[3]/255)+s.fg[j]*(s.fg[3]/255)),z=(Math.max(lum(bg),lum(fg))+.05)/(Math.min(lum(bg),lum(fg))+.05);whole=Math.min(whole,z);if(Math.max(...bg.map((v,j)=>Math.abs(v-p[i+j])))>=8){mask++;min=Math.min(min,z);max=Math.max(max,z)}}return{whole,min:Number.isFinite(min)?min:null,max,mask,drift}
 },{b:before.toString('base64'),a:after.toString('base64'),c:restored.toString('base64'),s})
 const summary=q.locator('xpath=ancestor::summary');const fold=summary.locator('xpath=ancestor::details')
 const initial=await fold.evaluate(e=>e.open);assert.equal(initial,false)
 await summary.focus();await page.keyboard.press('Enter');assert.equal(await fold.evaluate(e=>e.open),true)
 const content=fold.locator('.fold__body')
 assert.ok(await content.locator('a[href]').count()>0,'actual capability links must be mounted')
 await summary.focus();await page.keyboard.press('Space');assert.equal(await fold.evaluate(e=>e.open),false)
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
 rows.push({width,theme,surface:'Capabilities',fg:s.fg,threshold:s.font>=24||(s.font>=18.66&&s.weight>=700)?3:4.5,...stats,keyboard:true,overflow})
 }catch(e){rows.push({width,theme,blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
console.log(JSON.stringify(rows))

assert.equal(rows.length,4)
assert.equal(new Set(rows.map(r=>r.width+'|'+r.theme)).size,4)
for(const r of rows){
 assert.equal(r.blocked,undefined,JSON.stringify(r))
 assert.ok(r.mask>=20&&typeof r.min==='number'&&r.min>=r.threshold&&r.whole>=r.threshold,JSON.stringify(r))
 assert.equal(r.drift,0,'restored screenshot must be stable');assert.equal(r.keyboard,true);assert.equal(r.overflow,0)
}
console.log('Capabilities: 4/4 rendered contrast and keyboard interactions')
