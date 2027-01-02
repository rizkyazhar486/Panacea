import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const APP=process.env.QA_URL||'http://localhost:5191/',API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(x=>['127.0.0.1','localhost'].includes(new URL(x).hostname)),'synthetic loopback only')
assert.ok(process.env.QA_OUT,'QA_OUT required')
const res=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'atlas-provenance-f2@example.test',name:'Synthetic QA',role:'pasien'})});assert.equal(res.status,200);const auth=await res.json();assert.ok(auth.token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),rows=[]
const warning='Rendered counts require both exact source-name resolution and successful bundle loading. They do not claim full anatomical completeness or patient-specific validity.'
try{for(const [route,width] of [['#/clinical-hub',1440],['#/fitness-hub?view=body-exposure',390],['#/fitness-hub?view=body-exposure',1440]])for(const theme of ['light','dark']){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,t])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t)},[auth,theme])
 const page=await ctx.newPage()
 if(route==='#/clinical-hub')await openF2AuditRoute(page,APP,route,auth.user.email,auth.token,1000)
 else{
  const reply=await page.goto(new URL(route,APP).href,{waitUntil:'domcontentloaded'});assert.ok(reply.ok())
  await page.locator('[data-body-exposure-mode-rail="v1"]').waitFor({state:'visible',timeout:30000})
 }
 const atlas=page.locator('section[aria-label="Eleven body systems source-backed 3D atlas"]');await atlas.waitFor({state:'visible',timeout:30000})
 const loc=atlas.getByText(warning,{exact:true});assert.equal(await loc.count(),1);await loc.scrollIntoViewIfNeeded();await page.waitForTimeout(350)
 assert.equal(new URL(page.url()).hash,route);assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 assert.equal(await page.evaluate(([e,t])=>JSON.parse(localStorage.getItem('panaceamed.session.v1')).account.email===e&&localStorage.getItem('pmd-token')===t,[auth.user.email,auth.token]),true)
 assert.equal(await page.locator('main.pmd-page-stage').count(),1);assert.equal(await page.locator('[data-route-error]').count(),0)
 const s=await loc.evaluate(e=>{
  const st=getComputedStyle(e),cn=document.createElement('canvas');cn.width=cn.height=1;const c=cn.getContext('2d');c.fillStyle=st.color;c.fillRect(0,0,1,1)
  const n=[...e.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim());if(!n)return null
  const range=document.createRange();range.selectNodeContents(n)
  const rects=[...range.getClientRects()].map(r=>({x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.floor(r.right)-Math.ceil(r.left),h:Math.floor(r.bottom)-Math.ceil(r.top)}))
  const hit=rects.map(r=>r.w>0&&r.h>0&&r.x>=0&&r.y>=0&&r.x+r.w<=innerWidth&&r.y+r.h<=innerHeight&&e.contains(document.elementFromPoint(r.x+r.w/2,r.y+r.h/2)))
  let composite=true;for(let a=e;a;a=a.parentElement){const t=getComputedStyle(a);if(Number(t.opacity)!==1||t.filter!=='none'||t.mixBlendMode!=='normal'){composite=false;break}}
  return{rects,hit,composite,fg:[...c.getImageData(0,0,1,1).data],font:parseFloat(st.fontSize),weight:parseInt(st.fontWeight,10),clamp:st.webkitLineClamp,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,role:e.getAttribute('role')}
 })
 assert.ok(s&&s.rects.length&&s.composite);assert.ok(s.hit.every(Boolean),JSON.stringify(s));assert.equal(s.clamp,'none');assert.ok(s.scrollHeight<=s.clientHeight+1);assert.notEqual(s.role,'button')
 const b=await page.screenshot({animations:'disabled'})
 const prior=await loc.evaluate(e=>{const v=e.style.getPropertyValue('-webkit-text-fill-color'),p=e.style.getPropertyPriority('-webkit-text-fill-color');e.style.setProperty('-webkit-text-fill-color','transparent','important');return[v,p]})
 const a=await page.screenshot({animations:'disabled'})
 await loc.evaluate((e,[v,p])=>{if(v)e.style.setProperty('-webkit-text-fill-color',v,p);else e.style.removeProperty('-webkit-text-fill-color')},prior)
 const c=await page.screenshot({animations:'disabled'})
 const stats=await page.evaluate(async({a,b,c,s})=>{
  const decode=async str=>{const im=new Image();im.src='data:image/png;base64,'+str;await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d');g.drawImage(im,0,0);return g}
  const [bg,first,last]=await Promise.all([decode(a),decode(b),decode(c)])
  const lum=v=>v.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)
  let min=Infinity,mask=0,drift=0,whole=Infinity,total=0;const lineMasks=[]
  for(const r of s.rects){
   let lineMask=0;const p=first.getImageData(r.x,r.y,r.w,r.h).data,q=bg.getImageData(r.x,r.y,r.w,r.h).data,z=last.getImageData(r.x,r.y,r.w,r.h).data
   for(let i=0;i<q.length;i+=4){total++;if(Math.max(...[0,1,2].map(k=>Math.abs(p[i+k]-z[i+k])))>=8)drift++
    const v=[...q.slice(i,i+3)],f=v.map((x,k)=>x*(1-s.fg[3]/255)+s.fg[k]*(s.fg[3]/255));const ratio=(Math.max(lum(v),lum(f))+.05)/(Math.min(lum(v),lum(f))+.05)
    whole=Math.min(whole,ratio);if(Math.max(...v.map((x,k)=>Math.abs(x-p[i+k])))>=8){min=Math.min(min,ratio);mask++;lineMask++}
   }
   lineMasks.push(lineMask)
  }
  return{min:Number.isFinite(min)?min:null,whole,mask,drift,total,lineMasks}
 },{a:a.toString('base64'),b:b.toString('base64'),c:c.toString('base64'),s})
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
 rows.push({route,width,theme,lines:s.rects.length,fg:s.fg,threshold:s.font>=24||(s.font>=18.66&&s.weight>=700)?3:4.5,...stats,overflow})
 }catch(e){rows.push({route,width,theme,blocked:String(e.message).split('\n')[0]})}finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(rows,null,2))}
console.log(JSON.stringify(rows))
assert.equal(rows.length,6)
for(const r of rows){assert.equal(r.blocked,undefined,JSON.stringify(r));assert.ok(r.lines>0&&r.mask>=20&&r.min>=r.threshold&&r.whole>=r.threshold,JSON.stringify(r));assert.equal(r.lineMasks.length,r.lines);assert.ok(r.lineMasks.every(n=>n>=1),'each rendered line must produce a glyph mask');assert.equal(r.drift,0);assert.equal(r.overflow,0)}
