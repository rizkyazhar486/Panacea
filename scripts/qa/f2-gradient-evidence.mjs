// F2 directed contrast evidence on the actual production preview, synthetic loopback only.
// QA_GRADIENT_MODE=batch (default), passive, or ink; QA_ROUTES/QA_WIDTHS/QA_THEMES limit batch scope.
// This is manual diagnostic evidence, NOT full WCAG certification or a substitute for the existing ratchet.
// Unknown, occluded, unstable and complex compositing never count as passing.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute,f2AuditExpectation,f2AuditRouteProblem} from './f2-audit-route.mjs'
import {ukur} from './kontras-ukur.mjs'
const APP=process.env.QA_URL||'http://localhost:5191/',API=process.env.QA_API||'http://127.0.0.1:18790'
assert.ok([APP,API].every(x=>['127.0.0.1','localhost'].includes(new URL(x).hostname)))
assert.ok(process.env.QA_OUT)
const mode=process.env.QA_GRADIENT_MODE||'batch';assert.ok(['batch','passive','ink'].includes(mode),'invalid diagnostic mode')
const normalRoutes=['#/','#/harian','#/chatbot','#/settings','#/profile','#/clinical-hub','#/fitness-hub','#/health-data','#/all-features']
const widths=(process.env.QA_WIDTHS||'390,1440').split(',').map(Number),themes=(process.env.QA_THEMES||'light,dark').split(',');assert.ok(widths.every(w=>[390,1440].includes(w))&&themes.every(t=>['light','dark'].includes(t)))
const plans=mode==='batch'?(process.env.QA_ROUTES||normalRoutes.join(',')).split(',').flatMap(route=>widths.flatMap(width=>themes.map(theme=>[route,width,theme]))):mode==='passive'?['light','dark'].map(theme=>['#/clinical-hub',1440,theme]):[['#/chatbot',390,'light'],['#/chatbot',390,'dark'],...normalRoutes.map(route=>[route,1440,'dark'])]
assert.ok(plans.every(([r])=>normalRoutes.includes(r)),'unsupported F2 route')
assert.equal(new Set(plans.map(p=>p.join('|'))).size,plans.length,'duplicate diagnostic contexts')
const res=await fetch(API+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'gradient-f2@example.test',name:'Synthetic QA',role:'pasien'})});assert.equal(res.status,200);const auth=await res.json();assert.ok(auth.token)
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),out=[]
// The initial route contract remains strict. During a diagnostic scroll only,
// its account control and Assistive Touch may intentionally hide together.
// Re-verify the actual hidden header, present navigation/reveal affordance, same session,
// and actual route marker instead of treating normal hide-on-scroll as logout.
async function checkScrolledContext(page, expected) {
 const problem = await page.evaluate(f2AuditRouteProblem, expected)
 if (!problem) return null
 if (problem !== 'account control missing') return problem
 const hiddenCommandBar = await page.evaluate(expected => {
   const visible = e => {if(!e)return false;const r=e.getBoundingClientRect();if(r.width<=0||r.height<=0)return false
     for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(n.hidden||n.getAttribute('aria-hidden')==='true'||s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0)return false}return true}
   const account=JSON.parse(localStorage.getItem('panaceamed.session.v1')||'null')?.account
   if(location.href!==expected.url||account?.email!==expected.email||account.role!=='pasien'||localStorage.getItem('pmd-token')!==expected.token||innerWidth>=1024)return false
   const header=document.querySelector('header[data-panacea-command-bar="hidden"]')
   const fab=document.querySelector('button[aria-label="Panacea Assistive Touch"]')
   const stage=[...document.querySelectorAll('main.pmd-page-stage')].find(visible)
   // Shell passes tersembunyi when the command bar hides; FabNavigasi
   // intentionally sets these exact inline values until a reveal gesture.
   const fabReadingState = !!fab && fab.style.opacity === '0' && fab.style.pointerEvents === 'none' &&
     fab.getAttribute('aria-expanded') === 'false' && fab.getBoundingClientRect().width > 0 &&
     getComputedStyle(fab).visibility !== 'hidden'
   const reveal = document.querySelector('.panacea-command-bar-reveal-zone')
   // FabNavigasi deliberately unmounts on mobile while an atlas stage is
   // intersecting the viewport. Verify that exact spatial state, not a
   // general missing-FAB exception.
   const atlasInViewport = !fab && new URL(expected.url).hash === '#/fitness-hub' && !!stage &&
     [...stage.querySelectorAll('[data-atlas-stage]')].some(e => {const r=e.getBoundingClientRect();return visible(e)&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth})
   return !!header?.querySelector('button[aria-label="Menu akun dan keluar"]')&&!!reveal&&(visible(fab)||fabReadingState||atlasInViewport)&&!!stage&&[...stage.querySelectorAll(expected.marker)].some(visible)&&
    ![...document.querySelectorAll('[data-route-error],input[type="email"][placeholder="nama@email.com"]')].some(visible)&&
    ![...stage.querySelectorAll('[role="status"][aria-busy="true"]')].some(e=>visible(e)&&e.querySelector('.sr-only')?.textContent.trim()==='Loading page')
 },expected).catch(()=>false)
 return hiddenCommandBar ? null : problem
}

const inspect=({items,mode})=>items.map(it=>{
 const el=document.querySelector('[data-f2-pixel-audit="'+it.id+'"]'),n=el?.childNodes[it.nodeIndex]
 if(!el||!n||n.nodeType!==Node.TEXT_NODE||n.nodeValue.trim().slice(0,55)!==it.text)return{id:it.id,blocked:'node-changed'}
 let ownOpacity=1
 for(let a=el;a;a=a.parentElement){const s=getComputedStyle(a);if(a.hidden||a.getAttribute('aria-hidden')==='true'||s.display==='none'||s.visibility==='hidden')return{id:it.id,blocked:'hidden'}
  if(s.filter!=='none'||s.mixBlendMode!=='normal')return{id:it.id,blocked:'complex-composite'}
  if(Number(s.opacity)!==1){if(mode!=='passive'||a!==el||s.backgroundImage!=='none'||s.backgroundColor!=='rgba(0, 0, 0, 0)'||el.children.length!==0)return{id:it.id,blocked:'complex-opacity-group'};ownOpacity=Number(s.opacity)}}
 const d=el.closest('details:not([open])');if(d&&!d.querySelector(':scope>summary')?.contains(el))return{id:it.id,blocked:'closed-fold'}
 const st=getComputedStyle(el);if(st.textShadow!=='none'||st.webkitBackgroundClip==='text'||st.webkitTextStrokeWidth!=='0px')return{id:it.id,blocked:'complex-text-paint'}
 const range=document.createRange();range.selectNodeContents(n);const rs=[...range.getClientRects()].map(r=>({x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.floor(r.right)-Math.ceil(r.left),h:Math.floor(r.bottom)-Math.ceil(r.top)})).filter(r=>r.w>0&&r.h>0)
 if(!rs.length)return{id:it.id,blocked:'no-text-rect'}
 if(rs.some(r=>r.x<0||r.y<0||r.x+r.w>innerWidth||r.y+r.h>innerHeight))return{id:it.id,blocked:'outside-viewport'}
 // Noninteractive labels in the intentional pointer-events-none viewport overlay
 // are not hit targets; prove visibility by line glyph masks after render instead.
 const passive=mode==='passive'&&st.pointerEvents==='none'&&!!el.closest('.pointer-events-none')
 if(!passive&&rs.some(r=>!el.contains(document.elementFromPoint(r.x+r.w/2,r.y+r.h/2))))return{id:it.id,blocked:'occluded-or-clipped'}
 if(passive){const boundary=el.closest('.pointer-events-none')?.parentElement?.getBoundingClientRect();if(!boundary||rs.some(r=>r.x<boundary.left||r.y<boundary.top||r.x+r.w>boundary.right||r.y+r.h>boundary.bottom))return{id:it.id,blocked:'overlay-outside-viewport'}}
 const cv=document.createElement('canvas');cv.width=cv.height=1;const c=cv.getContext('2d');c.fillStyle=st.webkitTextFillColor;c.fillRect(0,0,1,1)
 const fg=[...c.getImageData(0,0,1,1).data];fg[3]*=ownOpacity;const font=parseFloat(st.fontSize),weight=parseInt(st.fontWeight,10)
 if(font<=0||fg[3]===0)return{id:it.id,blocked:'no-visible-foreground'}
 const parents=[];for(let a=el.parentElement;a;a=a.parentElement){const id=a.getAttribute('data-f2-pixel-audit');if(id!==null)parents.push(id)}
 return{id:it.id,parents,rs,fg,threshold:font>=24||(font>=18.66&&weight>=700)?3:4.5,color:st.color,bg:st.backgroundColor,image:st.backgroundImage}
})
const summarize=async({base,hidden,white,black,restored,group,mode})=>{
 const decode=async str=>{const im=new Image();im.src='data:image/png;base64,'+str;await im.decode();const cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;const g=cv.getContext('2d');g.drawImage(im,0,0);return g}
 const [b,h,r]=await Promise.all([decode(base),decode(hidden),decode(restored)]);const [w,k]=mode==='ink'?await Promise.all([decode(white),decode(black)]):[null,null]
 const lum=v=>v.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0)
 return group.map(t=>{let min=Infinity,whole=Infinity,mask=0,drift=0,maskInvalid=0;const lineMasks=[]
  for(const rect of t.rs){const p=b.getImageData(rect.x,rect.y,rect.w,rect.h).data,q=h.getImageData(rect.x,rect.y,rect.w,rect.h).data,z=r.getImageData(rect.x,rect.y,rect.w,rect.h).data,wp=w?.getImageData(rect.x,rect.y,rect.w,rect.h).data,bp=k?.getImageData(rect.x,rect.y,rect.w,rect.h).data;let lineMask=0
   for(let i=0;i<q.length;i+=4){if(Math.max(...[0,1,2].map(k=>Math.abs(p[i+k]-z[i+k])))>=8)drift++;const bg=[...q.slice(i,i+3)],fg=bg.map((v,k)=>v*(1-t.fg[3]/255)+t.fg[k]*t.fg[3]/255);const ratio=(Math.max(lum(bg),lum(fg))+.05)/(Math.min(lum(bg),lum(fg))+.05);whole=Math.min(whole,ratio);if(mode==='ink'){const delta=[0,1,2].map(c=>wp[i+c]-bp[i+c]);if(Math.max(...delta.map(Math.abs))>=2){if(Math.min(...delta)<-1||Math.max(...delta)-Math.min(...delta)>4){maskInvalid++;continue}mask++;lineMask++;min=Math.min(min,ratio)}}else if(Math.max(...bg.map((v,k)=>Math.abs(v-p[i+k])))>=8){mask++;lineMask++;min=Math.min(min,ratio)}}lineMasks.push(lineMask)
  }return{id:t.id,min:Number.isFinite(min)?min:null,whole,mask,drift,maskInvalid,lineMasks,threshold:t.threshold}
 })
}
const overlap=(a,b)=>a.parents.includes(b.id)||b.parents.includes(a.id)||a.rs.some(x=>b.rs.some(y=>x.x<y.x+y.w&&x.x+x.w>y.x&&x.y<y.y+y.h&&x.y+x.h>y.y))
try{for(const [route,width,theme] of plans){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 const rows=[],modelRequests=[],pageErrors=[];let inv,contextBlock=null
 try{
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(API).origin&&u.pathname.startsWith('/api/ai/')){modelRequests.push('unexpected model request');return r.abort()}return [new URL(APP).origin,new URL(API).origin].includes(u.origin)||['blob:','data:'].includes(u.protocol)?r.continue():r.abort()})
 await ctx.addInitScript(([a,t])=>{localStorage.setItem('panacea.simpleStart.v1', '0'); localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{...a.user,isOwner:false,isSubscriber:false,loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',a.token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',t)},[auth,theme])
 const page=await ctx.newPage();page.on('pageerror',()=>pageErrors.push('pageerror'));await openF2AuditRoute(page,APP,route,auth.user.email,auth.token,mode==='ink'?1800:700)
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark')
 inv=await page.evaluate(ukur,{detailUnknown:true})
 if(mode==='passive')inv.unknown=inv.unknown.filter(t=>(t.text==='Cardiovascular'||t.text==='surface context · tap · zoom')&&t.selector.includes('bg-black/60')||t.selector.includes('opacity-60'))
 if(mode==='ink')inv.unknown=inv.unknown.filter(t=>width===390?t.text==='Welcome,'||t.text.startsWith('Start the anamnesis'):t.text==='Customer/Patient')
 const expectedTargets=mode==='passive'?7:mode==='ink'?(width===390?2:1):inv.unknown.length
 assert.equal(inv.unknown.length,expectedTargets,'directed label inventory changed; inspect before altering scope')
 const pending=new Map(inv.unknown.map(t=>[t.id,t]))
 let batches=0
 while(pending.size&&batches<inv.unknown.length+2){batches++;const t=pending.values().next().value;const loc=page.locator('[data-f2-pixel-audit="'+t.id+'"]')
 const finish=(id,info)=>{const item=pending.get(id);if(!item)return;rows.push({id,text:item.text,selector:item.selector,...info});pending.delete(id)}
 if(await loc.count()!==1){finish(t.id,{status:'UNKNOWN',reason:'node-not-unique'});continue}
 // Open only an existing disclosure containing the target; never click a data/workflow action.
 for(let i=0;i<3;i++){const fold=loc.locator('xpath=ancestor::details[not(@open)]').first();if(!await fold.count())break
  const summary=fold.locator(':scope > summary').first();if(!await summary.isVisible())break;try{await summary.click({timeout:2000});await page.waitForTimeout(100)}catch{break}}
 const beforeScroll=(await page.evaluate(inspect,{items:[t],mode}))[0]
 if(!beforeScroll||beforeScroll.blocked){
   try{await loc.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));await page.waitForTimeout(mode==='ink'?400:80)}catch{finish(t.id,{status:'UNKNOWN',reason:'scroll-failed'});continue}
 }
 const routeProblem=await checkScrolledContext(page,f2AuditExpectation(APP,route,auth.user.email,auth.token));if(routeProblem)throw Error('route changed during disclosure inspection: '+routeProblem)
 const inspected=await page.evaluate(inspect,{items:[...pending.values()],mode}),first=inspected.find(x=>x.id===t.id)
 if(!first||first.blocked){finish(t.id,{status:'UNKNOWN',reason:first?.blocked||'not-inspected'});continue}
 const group=[first];for(const x of inspected){if(group.length>=(mode==='ink'?1:18))break;if(x.id===first.id||x.blocked||group.some(g=>overlap(g,x)))continue;group.push(x)}
 const base=await page.screenshot({animations:'disabled',timeout:30000})
 const old=await page.evaluate(ids=>ids.map(id=>{const e=document.querySelector('[data-f2-pixel-audit="'+id+'"]');if(!e)return{id,missing:true};const v=e.style.getPropertyValue('-webkit-text-fill-color'),p=e.style.getPropertyPriority('-webkit-text-fill-color');e.style.setProperty('-webkit-text-fill-color','transparent','important');return{id,v,p}}),group.map(x=>x.id))
 const invariant=await page.evaluate(group=>group.every(t=>{const e=document.querySelector('[data-f2-pixel-audit="'+t.id+'"]'),n=e?.childNodes[t.nodeIndex];if(!e||!n||n.nodeType!==Node.TEXT_NODE||n.nodeValue.trim().slice(0,55)!==t.text)return false;const range=document.createRange();range.selectNodeContents(n);const rs=[...range.getClientRects()].map(r=>({x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.floor(r.right)-Math.ceil(r.left),h:Math.floor(r.bottom)-Math.ceil(r.top)})).filter(r=>r.w>0&&r.h>0);const s=getComputedStyle(e);return JSON.stringify(rs)===JSON.stringify(t.rs)&&s.color===t.color&&s.backgroundColor===t.bg&&s.backgroundImage===t.image&&s.webkitTextFillColor==='rgba(0, 0, 0, 0)'}),group.map(g=>({...g,nodeIndex:pending.get(g.id).nodeIndex,text:pending.get(g.id).text})))
 const hidden=await page.screenshot({animations:'disabled',timeout:30000})
 let white,black
 if(mode==='ink'){
 const paintMask=async color=>page.evaluate(([t,color])=>{const e=document.querySelector('[data-f2-pixel-audit="'+t.id+'"]'),n=e?.childNodes[t.nodeIndex];if(!n||n.nodeValue.trim().slice(0,55)!==t.text)return null;e.style.setProperty('-webkit-text-fill-color',color,'important');const st=getComputedStyle(e),range=document.createRange();range.selectNodeContents(n);const rs=[...range.getClientRects()].map(r=>({x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.floor(r.right)-Math.ceil(r.left),h:Math.floor(r.bottom)-Math.ceil(r.top)})).filter(r=>r.w>0&&r.h>0);if(st.color!==t.color||st.backgroundColor!==t.bg||st.backgroundImage!==t.image||JSON.stringify(rs)!==JSON.stringify(t.rs))return null;return st.webkitTextFillColor},[{...group[0],nodeIndex:t.nodeIndex,text:t.text},color])
 const whiteColor=await paintMask('white');assert.equal(whiteColor,'rgb(255, 255, 255)')
 white=await page.screenshot({animations:'disabled',timeout:30000})
 const blackColor=await paintMask('black');assert.equal(blackColor,'rgb(0, 0, 0)')
 black=await page.screenshot({animations:'disabled',timeout:30000})
 }
 await page.evaluate(old=>old.forEach(({id,v,p,missing})=>{if(missing)return;const e=document.querySelector('[data-f2-pixel-audit="'+id+'"]');if(e){if(v)e.style.setProperty('-webkit-text-fill-color',v,p);else e.style.removeProperty('-webkit-text-fill-color')}}),old)
 const restored=await page.screenshot({animations:'disabled',timeout:30000})
 const after=await page.evaluate(inspect,{items:group.map(g=>pending.get(g.id)),mode}),stable=group.every(g=>{const x=after.find(a=>a.id===g.id);return x&&!x.blocked&&JSON.stringify(x.rs)===JSON.stringify(g.rs)&&JSON.stringify(x.fg)===JSON.stringify(g.fg)})
 if(!invariant||!stable){for(const g of group)finish(g.id,{status:'UNKNOWN',reason:'paint-or-geometry-changed'});continue}
 const stats=await page.evaluate(summarize,{base:base.toString('base64'),hidden:hidden.toString('base64'),restored:restored.toString('base64'),white:white?.toString('base64'),black:black?.toString('base64'),group,mode})
 for(const a of stats){let status='UNKNOWN',reason='';if(a.drift>0||a.maskInvalid>0)reason='unstable-pixels-or-mask';else if(a.mask===0||a.lineMasks.some(n=>n<1))reason='missing-glyph-mask';else if(a.min<a.threshold){status='FAIL';reason='rendered-glyph-background-contrast'}else if(mode!=='ink'&&a.whole<a.threshold)reason='gradient-nearby-low-contrast';else status=mode==='ink'?'PASS_GLYPH_MASK':'PASS';finish(a.id,{status,reason,...a})}
 }
 for(const id of [...pending.keys()]){const t=pending.get(id);rows.push({id,text:t.text,selector:t.selector,status:'UNKNOWN',reason:'bounded-run'});pending.delete(id)}
 assert.equal(await checkScrolledContext(page,f2AuditExpectation(APP,route,auth.user.email,auth.token)),null,'route changed during diagnostic')
 assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('dark')),theme==='dark','theme changed during diagnostic')
 assert.equal(modelRequests.length,0,'model requests must not occur')
 assert.equal(pageErrors.length,0,'unexpected page error')
 }catch(e){contextBlock=String(e.message).split('\n')[0];if(inv){const seen=new Set(rows.map(r=>r.id));for(const t of inv.unknown)if(!seen.has(t.id))rows.push({id:t.id,text:t.text,selector:t.selector,status:'BLOCKED',reason:contextBlock})}else rows.push({status:'BLOCKED',reason:contextBlock})}finally{await ctx.close()}
 const counts=Object.fromEntries(['PASS','PASS_GLYPH_MASK','FAIL','UNKNOWN','BLOCKED'].map(s=>[s,rows.filter(r=>r.status===s).length]));out.push({mode,route,width,theme,inventory:inv?.unknown.length,contextBlock,contextValid:!contextBlock&&rows.length===inv?.unknown.length,counts,rows});console.log(route,width,theme,inv?.unknown.length,JSON.stringify(counts));writeFileSync(process.env.QA_OUT,JSON.stringify(out,null,2))
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(out,null,2))}
if(out.length!==plans.length||out.some(r=>r.contextBlock||r.counts.FAIL||r.counts.BLOCKED||r.rows.length!==r.inventory))process.exitCode=1
