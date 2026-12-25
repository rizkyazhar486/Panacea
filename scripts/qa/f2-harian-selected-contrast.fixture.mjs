// F2 directed resting-state rendered contrast and keyboard/target check on Harian.
// Synthetic loopback app only. Hover/press filter states are not measured here.
// Focus is a computed indicator check (not focus-ring contrast). Uses a synthetic self-rated wellness entry; no medical data or device access.
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {writeFileSync} from 'node:fs'
import {openF2AuditRoute} from './f2-audit-route.mjs'
const origin='http://localhost:5190',api='http://127.0.0.1:18790',email='synthetic-harian-contrast@example.test'
const login=await fetch(api+'/api/auth/dev-login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,role:'pasien',name:'Synthetic QA'})})
assert.ok(login.ok);const {token}=await login.json()
assert.ok(process.env.QA_OUT)
const routes=[['#/harian',[{tag:'button[aria-pressed=true]',prefix:'Normal'},{tag:'button[aria-pressed=false]',prefix:'Low'}]]]
const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),out=[]
try{for(const width of [390,1440])for(const theme of ['light','dark'])for(const [route,targets] of routes){
 const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'})
 try{
  await ctx.route('**/*',r=>{const u=new URL(r.request().url());return [origin,api].includes(u.origin)||['data:','blob:'].includes(u.protocol)?r.continue():r.abort()})
  await ctx.addInitScript(([email,token,theme])=>{localStorage.setItem('panaceamed.session.v1',JSON.stringify({loginAt:Date.now(),account:{email,role:'pasien',name:'Synthetic QA',loggedAt:new Date().toISOString()}}));localStorage.setItem('pmd-token',token);localStorage.setItem('panacea_onboarded_v1','1');localStorage.setItem('panacea_assessment_prompt_v1','1');localStorage.setItem('pmd-theme',theme)},[email,token,theme])
  const page=await ctx.newPage();await openF2AuditRoute(page,origin+'/',route,email,token,1000)
  const energy=page.getByRole('button',{name:'Normal',exact:true});assert.equal(await energy.count(),1)
  const low=page.getByRole('button',{name:'Low',exact:true});await low.click();assert.equal(await low.getAttribute('aria-pressed'),'true');assert.equal(await energy.getAttribute('aria-pressed'),'false');await low.focus()
  await page.keyboard.press('Tab')
  assert.ok(await energy.evaluate(el=>document.activeElement===el),'keyboard order must reach Normal')
  await page.keyboard.press('Space');await page.mouse.move(0,0);await page.waitForTimeout(500)
  assert.equal(await energy.getAttribute('aria-pressed'),'true')
  const geometry=[]
  for(const name of ['Empty','Low','Normal','Fresh','Full']){
    const q=page.getByRole('button',{name,exact:true});assert.equal(await q.count(),1)
    assert.equal(await q.getAttribute('aria-pressed'),name==='Normal'?'true':'false')
    await q.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}))
    geometry.push(await q.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {w:r.width,h:r.height,hit:!!hit&&el.contains(hit)}}))
  }
  const focus=await energy.evaluate(el=>{const s=getComputedStyle(el);return {visible:el.matches(':focus-visible'),width:parseFloat(s.outlineWidth),style:s.outlineStyle,shadow:s.boxShadow}})
  console.log(width,theme,'target geometry',JSON.stringify(geometry),'focus',JSON.stringify(focus))

  for(const [i,target] of targets.entries()){
   const row={width,theme,route,label:target.prefix,geometry,focus};let q,saved
   try{
    const count=await page.evaluate(({target,i})=>{
     const hits=[...document.querySelectorAll(target.tag)].filter(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();if(r.width<1||r.height<1||s.visibility==='hidden'||s.display==='none'||el.closest('[aria-hidden="true"],.sr-only'))return false;const closed=el.closest('details:not([open])');if(closed&&!closed.querySelector('summary')?.contains(el))return false
      return [...el.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim().startsWith(target.prefix))
     });if(hits.length===1)hits[0].setAttribute('data-f2-deep-contrast',String(i));return hits.length
    },{target,i})
    assert.equal(count,1,'unique visible label '+target.prefix)
    q=page.locator('[data-f2-deep-contrast="'+i+'"]');
    await q.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));await page.waitForTimeout(150)
    const v=await q.evaluate((el,prefix)=>{
     const s=getComputedStyle(el);if(s.textShadow!=='none'||s.webkitBackgroundClip==='text'||s.webkitTextStrokeWidth!=='0px')return {error:'complex text paint'}
     for(let a=el;a;a=a.parentElement){const st=getComputedStyle(a);if(Number(st.opacity)!==1||st.mixBlendMode!=='normal'||st.filter!=='none')return {error:'complex compositing '+a.tagName+'.'+String(a.className).slice(0,120)+' opacity='+st.opacity+' blend='+st.mixBlendMode+' filter='+st.filter}}
     const n=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim().startsWith(prefix));if(!n)return {error:'text missing'}
     const range=document.createRange();range.selectNodeContents(n);const box=el.getBoundingClientRect()
     const rects=[...range.getClientRects()].filter(r=>r.width>=4&&r.height>=4)
     if(!rects.length||rects.some(r=>r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth))return {error:'text not entirely visible'}
     for(const r of rects){const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!el.contains(hit))return {error:'text occluded by '+(hit?.tagName??'none')+'.'+(typeof hit?.className==='string'?hit.className.trim().split(/\s+/).slice(0,3).join('.'):'')}}
     const can=document.createElement('canvas');can.width=can.height=1;const g=can.getContext('2d');g.fillStyle=s.webkitTextFillColor;g.fillRect(0,0,1,1)
     const font=parseFloat(s.fontSize),weight=parseInt(s.fontWeight,10)
     return {fg:[...g.getImageData(0,0,1,1).data],width:innerWidth,height:innerHeight,threshold:font>=24||(font>=18.66&&weight>=700)?3:4.5,rects:rects.map(r=>({x:r.left,y:r.top,w:r.width,h:r.height}))}
    },target.prefix)
    assert.ok(!v.error,v.error)
    saved=await q.evaluate(el=>{const s=getComputedStyle(el),b=el.getBoundingClientRect();const p={value:el.style.getPropertyValue('-webkit-text-fill-color'),priority:el.style.getPropertyPriority('-webkit-text-fill-color'),bg:s.backgroundImage,bc:s.backgroundColor,color:s.color,box:[b.width,b.height]};el.style.setProperty('-webkit-text-fill-color','transparent','important');return p})
    const invariant=await q.evaluate((el,p)=>{const s=getComputedStyle(el),b=el.getBoundingClientRect();return s.backgroundImage===p.bg&&s.backgroundColor===p.bc&&s.color===p.color&&b.width===p.box[0]&&b.height===p.box[1]&&s.webkitTextFillColor==='rgba(0, 0, 0, 0)'},saved)
    assert.ok(invariant,'paint/layout invariant')
    const png=await page.screenshot({animations:'disabled',timeout:30000})
    const sameRects=await q.evaluate((el,{v,prefix})=>{const n=[...el.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.nodeValue.trim().startsWith(prefix));const r=document.createRange();r.selectNodeContents(n);const rs=[...r.getClientRects()].filter(x=>x.width>=4&&x.height>=4);return rs.length===v.rects.length&&rs.every((x,i)=>Math.abs(x.left-v.rects[i].x)<.5&&Math.abs(x.top-v.rects[i].y)<.5&&Math.abs(x.width-v.rects[i].w)<.5&&Math.abs(x.height-v.rects[i].h)<.5)}, {v,prefix:target.prefix})
    assert.ok(sameRects,'text geometry must remain stable during pixel capture')
    const min=await page.evaluate(async({data,v})=>{
     const im=new Image();im.src='data:image/png;base64,'+data;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data
     const l=a=>a.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0)
     let min=Infinity,count=0;for(const r of v.rects){const x0=Math.max(0,Math.ceil(r.x*c.width/v.width)),x1=Math.min(c.width,Math.floor((r.x+r.w)*c.width/v.width)),y0=Math.max(0,Math.ceil(r.y*c.height/v.height)),y1=Math.min(c.height,Math.floor((r.y+r.h)*c.height/v.height));for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=4*(y*c.width+x),bg=[d[i],d[i+1],d[i+2]],fg=bg.map((b,j)=>v.fg[j]*(v.fg[3]/255)+b*(1-v.fg[3]/255)),a=l(bg),b=l(fg);min=Math.min(min,(Math.max(a,b)+.05)/(Math.min(a,b)+.05));count++}}
     return count?min:null
    },{data:png.toString('base64'),v})
    assert.ok(Number.isFinite(min),'actual pixels required');out.push({...row,min,threshold:v.threshold,fg:v.fg.slice(0,3)});console.log(width,theme,route,target.prefix,min.toFixed(2))
   }catch(e){out.push({...row,unknown:String(e.message).split('\n')[0]});console.log(width,theme,route,target.prefix,'UNKNOWN',out.at(-1).unknown)}
   finally{if(saved&&q)await q.evaluate((el,p)=>p.value?el.style.setProperty('-webkit-text-fill-color',p.value,p.priority):el.style.removeProperty('-webkit-text-fill-color'),saved).catch(()=>{})}
  }
 }finally{await ctx.close()}
}}finally{await browser.close();writeFileSync(process.env.QA_OUT,JSON.stringify(out,null,2))}
const expected=[390,1440].flatMap(w=>['light','dark'].flatMap(t=>routes.flatMap(([route,targets])=>targets.map(x=>[w,t,route,x.prefix].join('|'))))).sort()
assert.deepEqual(out.map(r=>[r.width,r.theme,r.route,r.label].join('|')).sort(),expected)
for(const r of out){assert.equal(r.unknown,undefined,JSON.stringify(r));assert.ok(r.min>=r.threshold,JSON.stringify(r));assert.ok(r.geometry.every(g=>g.h>=44&&g.w>=44&&g.hit),JSON.stringify(r));assert.ok(r.focus.visible&&r.focus.width>=1&&r.focus.style!=='none'&&r.focus.shadow!=='none',JSON.stringify(r))}
console.log('Harian selected and inactive energy labels: 8/8 visible contrast measurements pass')
