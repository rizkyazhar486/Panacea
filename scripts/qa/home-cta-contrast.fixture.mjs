// F2: targeted rendered-pixel contrast for actual Home CSS. No network or app
// data. Hiding only each label preserves its original background and layout;
// sample all pixels in the interior of the label box, not glyph antialiasing.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const stylePath = name => fileURLToPath(new URL('../../src/styles/' + name, import.meta.url))

async function sampleText(page, label) {
  const color=await label.evaluate(el=>{
    const raw=getComputedStyle(el).color
    const m=raw.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([.\d]+))?\)$/)
    if(!m)throw Error('unexpected foreground colour')
    for(let e=el;e;e=e.parentElement){
      const s=getComputedStyle(e)
      if(Number(s.opacity)!==1||s.mixBlendMode!=='normal'||s.filter!=='none')throw Error('unsupported compositing')
    }
    return {fg:m.slice(1,4).map(Number),alpha:m[4]===undefined?1:Number(m[4])}
  })
  const box=await label.boundingBox()
  assert.ok(box && box.width>1 && box.height>1,'label geometry')
  await label.evaluate(el=>{el.style.visibility='hidden'})
  const after=await label.boundingBox()
  assert.deepEqual(after,box,'hiding text must preserve background geometry')
  const png=await page.screenshot({clip:{x:Math.ceil(box.x),y:Math.ceil(box.y),width:Math.floor(box.width)-1,height:Math.floor(box.height)-1}})
  await label.evaluate(el=>{el.style.visibility=''})
  const min=await page.evaluate(async ({png,color})=>{
    const im=new Image();im.src='data:image/png;base64,'+png;await im.decode()
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height
    const g=c.getContext('2d');g.drawImage(im,0,0);const data=g.getImageData(0,0,c.width,c.height).data
    const lum=a=>a.map(v=>{v/=255;return v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0)
    let minimum=Infinity
    for(let i=0;i<data.length;i+=4){
      const bg=Array.from(data.slice(i,i+3)),fg=bg.map((v,j)=>color.fg[j]*color.alpha+v*(1-color.alpha))
      const a=lum(fg),b=lum(bg);minimum=Math.min(minimum,(Math.max(a,b)+.05)/(Math.min(a,b)+.05))
    }
    return minimum
  },{png:png.toString('base64'),color})
  assert.ok(Number.isFinite(min),'pixel contrast was not measured')
  return min
}

const primaryHtml = '<main class="panacea-liquid-home"><a href="#demo" class="panacea-intent-action panacea-intent-action--primary" style="width:260px"><span class="panacea-intent-action__icon">+</span><span class="panacea-intent-action__label" style="display:block;width:110px;height:20px">Ask Panacea</span></a></main>'
const instrumentHtml = '<main class="panacea-liquid-home" style="max-width:340px"><section class="panacea-instrument-strip" style="width:320px"><span class="panacea-instrument-date" style="display:inline-block;width:100px;height:14px">Today</span><button class="panacea-signal-ring" style="width:150px;height:150px"><span class="panacea-signal-ring-copy"><span class="panacea-signal-ring-kicker" style="display:inline-block;width:70px;height:14px">Steps</span></span></button><button class="panacea-instrument-mini" style="width:140px;height:52px"><span class="panacea-instrument-mini-label" style="display:inline-block;width:90px;height:14px">Heart rate</span></button></section></main>'
export async function homeCtaContrastAudit(browser) {
  const results=[]
  for (const width of [390,1440]) for (const dark of [false,true]) {
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'})
    try {
      await page.route('**/*',r=>r.abort())
      await page.setContent(primaryHtml)
      if(dark) await page.evaluate(()=>document.documentElement.classList.add('dark'))
      await page.addStyleTag({path:stylePath('home-intent-motion.css')})
      await page.addStyleTag({path:stylePath('home-liquid-control-layer.css')})
      const link=page.locator('a.panacea-intent-action--primary')
      const label=link.locator('.panacea-intent-action__label')
      for (const state of ['normal','hover','focus']) {
        if(state==='hover') await link.hover()
        if(state==='focus') {
          await page.mouse.move(width-5,700)
          await page.evaluate(()=>document.activeElement?.blur())
          await page.keyboard.press('Tab')
          assert.equal(await link.evaluate(el=>el.matches(':focus-visible')),true,'keyboard focus-visible must be exercised')
        }
        await page.waitForTimeout(250)
        const min=await sampleText(page,label)
        results.push({width,theme:dark?'dark':'light',state,min})
        console.log('Home primary CTA contrast',width,dark?'dark':'light',state,min.toFixed(2))
      }
    } finally {await page.close()}
  }
  assert.ok(results.every(r=>r.min>=4.5),'Home primary CTA below WCAG AA normal-text ratio in sampled label background')

  const instrument=[]
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'})
    try{
      await page.route('**/*',r=>r.abort())
      await page.setContent(instrumentHtml)
      await page.evaluate(()=>{document.documentElement.classList.add('dark');document.body.style.background='#171a18'})
      await page.addStyleTag({path:stylePath('home-human-interface.css')})
      await page.addStyleTag({path:stylePath('home-compact-responsive.css')})
      for(const selector of ['.panacea-instrument-date','.panacea-signal-ring-kicker','.panacea-instrument-mini-label']){
        const min=await sampleText(page,page.locator(selector))
        console.log('Home instrument dark label contrast',width,selector,min.toFixed(2))
        instrument.push({width,selector,min})
      }
    }finally{await page.close()}
  }
  assert.ok(instrument.every(r=>r.min>=4.5),'Home instrument label below WCAG AA normal-text ratio in sampled dark background')
  return {primary:results,instrument}
}
