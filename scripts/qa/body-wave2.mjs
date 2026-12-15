// Compare a9ff18656 and candidate on the same local Vite server, one run at a time.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader'] })
const before = process.env.BASELINE === '1'
const sha = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const out = process.env.WAVE_OUT
if (out) await mkdir(out,{recursive:true})
const url = process.env.WAVE_URL || 'http://127.0.0.1:4211/#/body-explorer'
console.log(sha, browser.version(), process.platform, process.arch)
try {
  for (const width of [390,1280]) for (const [name,id,part,tab,heading] of [
    ['Kidney & urinary tract','nefrologi','Left renal artery','Nefron',/Renal & Nephron/i],
    ['Lungs','paru','Superior lobe of left lung','Alveolus',/alveolar gas equation/i],
  ]) for (let trial=1;trial<=(process.env.REVIEW ? 1 : 3);trial++) {
    const page = await browser.newPage({viewport:{width,height:844},hasTouch:width===390,reducedMotion:'reduce',serviceWorkers:'block'})
    let clinicalRequests=0
    page.on('request', request=>{
      if (/\/api\/(clinical|emr|patients|encounters|soap)/i.test(request.url())) clinicalRequests++
    })
    page.setDefaultTimeout(45000)
    const prefix = out && trial===1 && out+'/'+sha.slice(0,9)+'-'+id+'-'+width
    await page.addInitScript(()=>{
      performance.setResourceTimingBufferSize(10000)
      const gl = WebGL2RenderingContext.prototype
      window.draws = []
      window.indices = []
      window.setupCanvases = new Set()
      const views = new WeakSet()
      const location = gl.getUniformLocation
      gl.getUniformLocation = function(program,name) {
        const field = location.call(this,program,name)
        if (field && name==='viewMatrix') views.add(field)
        return field
      }
      const matrix = gl.uniformMatrix4fv
      gl.uniformMatrix4fv = function(...args) {
        if (this.canvas.dataset?.organMesh && views.has(args[0])) window.view = Array.from(args[2])
        return matrix.apply(this,args)
      }
      for (const key of ['drawArrays','drawElements']) {
        const original = gl[key]
        gl[key] = function(...args) {
          if (this.canvas.dataset?.organModel3d && !this.canvas.dataset.organMesh) {
            window.setupCanvases.add(this.canvas)
          }
          const result = original.apply(this,args)
          if (this.canvas.dataset?.organMesh && !window.inFrame) {
            window.indices.push(0)
            window.draws.push(performance.now())
            window.inFrame = true
            requestAnimationFrame(()=>{window.inFrame=false})
          }
          if (this.canvas.dataset?.organMesh && key==='drawElements') window.indices[window.indices.length-1]+=args[1]
          return result
        }
      }
    })
    await page.goto(url,{waitUntil:'domcontentloaded'})
    const row = page.locator('#organ-dekat')
    const organ = row.getByRole('button',{name,exact:true})
    const stage = page.locator('#panggung-anatomi')
    const canvas = stage.locator('canvas[data-organ-model3d]')
    const picker = stage.locator('select')
    console.log('open', id, width, trial)
    await organ.focus()
    await organ.evaluate(el=>el.addEventListener('click',()=>performance.mark('start'),{once:true}))
    await organ.press('Enter')
    await stage.evaluate(el=>el.scrollIntoView({block:'center'}))
    await picker.waitFor()
    await page.waitForFunction(()=>window.draws.length>0)
    const metrics = await page.evaluate(id=>{
      const entries = performance.getEntriesByType('resource')
      return {
        readyMs: Math.round(performance.now()-performance.getEntriesByName('start')[0].startTime),
        bytes: entries.find(r=>r.name.endsWith('/atlas/'+id+'.glb'))?.encodedBodySize,
        transfer: [...entries,...performance.getEntriesByType('navigation')].reduce((n,r)=>n+r.transferSize,0)
      }
    },id)
    await page.waitForTimeout(350)
    const frameCount = ()=>page.evaluate(()=>window.draws.length)
    const count = await frameCount()
    await page.waitForTimeout(500)
    const idle = await frameCount()-count
    if (prefix) {
      await stage.screenshot({path:prefix+'.png'})
      await canvas.evaluate(el=>{
        const stream=el.captureStream(30)
        const recorder=new MediaRecorder(stream,{mimeType:'video/webm'})
        window.video=new Promise(resolve=>{recorder.ondataavailable=async e=>resolve([...new Uint8Array(await e.data.arrayBuffer())])})
        window.finish=()=>{recorder.stop();stream.getTracks().forEach(t=>t.stop())}
        recorder.start()
      })
    }
    const b=await canvas.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    const start=await frameCount()
    await page.mouse.move(x+80,y+30,{steps:40})
    await page.mouse.up()
    const frames=await page.evaluate(i=>window.draws.slice(i),start)
    const times=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b)
    assert.ok(times.length>=10)
    console.log(JSON.stringify({id,width,trial,...metrics,idle,samples:times.length,p95:+times[Math.ceil(.95*times.length)-1].toFixed(2)}))
    if (prefix) await writeFile(prefix+'.webm',Buffer.from(await page.evaluate(()=>{window.finish();return window.video})))
    if (!before) {
      assert.equal(idle,0)
      const stale = await canvas.evaluate(el=>[...window.setupCanvases].some(c=>c!==el))
      assert.equal(stale,false,'discarded viewer submitted setup draws')
    }
    if (prefix) await canvas.screenshot({path:prefix+'-orbit.png'})
    if (!before && id==='paru') {
      const toggle=stage.getByRole('checkbox',{name:'Pleura'})
      assert.ok(await toggle.isChecked())
      const full=await page.evaluate(()=>window.indices.at(-1))
      await stage.getByRole('button',{name:'Reset View'}).click()
      await toggle.uncheck()
      await page.waitForFunction(n=>window.indices.at(-1)<n,full)
      const light=await page.evaluate(()=>window.indices.at(-1))
      if (prefix) await stage.screenshot({path:prefix+'-lobes.png'})
      await page.mouse.move(x,y)
      await page.mouse.down()
      const from=await frameCount()
      await page.mouse.move(x+80,y+30,{steps:40})
      await page.mouse.up()
      const orbit=await page.evaluate(i=>window.draws.slice(i),from)
      const intervals=orbit.slice(1).map((t,i)=>t-orbit[i]).sort((a,b)=>a-b)
      assert.ok(intervals.length>=10)
      console.log('lobes',width,trial,full,light,intervals.length,intervals[Math.ceil(.95*intervals.length)-1])
      const pose=await page.evaluate(()=>window.view)
      await toggle.check()
      await page.waitForFunction(n=>window.indices.at(-1)===n,full)
      assert.deepEqual(await page.evaluate(()=>window.view),pose,'pleura toggle moved camera')
    }
    if (trial===1 && !process.env.PERF_ONLY) {
      console.log('interact',part)
      const view = ()=>page.evaluate(()=>window.view)
      const original = await view()
      assert.equal(original?.length,16)
      const action = name=>stage.getByRole('button',{name,exact:true}).click()
      const changed = async fn=>{
        const prev=await frameCount()
        await fn()
        await page.waitForFunction(n=>window.draws.length>n,prev,{timeout:5000})
        await page.waitForTimeout(250)
      }
      await changed(()=>action('Reset View'))
      const initial=await view()
      assert.notDeepEqual(initial,original,'orbit')
      assert.ok(Math.abs(Math.hypot(...initial.slice(12,15))-Math.hypot(4.6,0.4))<1e-5)
      await changed(()=>action('Zoom In'))
      assert.notDeepEqual(await view(),initial,'zoom')
      await changed(()=>action('Reset View'))
      assert.deepEqual(await view(),initial,'reset did not restore view')
      await changed(()=>picker.selectOption({label:part}))
      await changed(()=>action('Isolasi'))
      if (!before) {
        await changed(()=>action('Pandangan Depan (Anterior)'))
        const front=await view()
        await changed(()=>action('Pandangan Belakang (Posterior)'))
        const back=await view()
        await changed(()=>action('Pandangan Depan (Anterior)'))
        const again=await view()
        assert.ok(front[0]>0.9999 && back[0]<-0.9999,'align to the selected target')
        assert.ok(Math.abs(front[12]+back[12])<1e-5 && Math.abs(front[13]-back[13])<1e-5)
        assert.ok(front.every((v,i)=>Math.abs(v-again[i])<1e-5),'front/back drifted from target')
        if (prefix) await stage.screenshot({path:prefix+'-front.png'})
      }
      const slider=stage.getByLabel('Potongan melintang')
      if (prefix) await stage.screenshot({path:prefix+'-isolated.png'})
      const whole=await canvas.screenshot()
      await changed(()=>slider.fill('70'))
      assert.ok(!(await canvas.screenshot()).equals(whole),'slice must change image')
      if (prefix) await stage.screenshot({path:prefix+'-slice.png'})
      await changed(()=>slider.fill('0'))
      if (!before) {
        const selectedView=await view()
        await row.getByRole('button',{name:tab,exact:true}).click()
        await page.getByRole('heading',{name:heading}).first().waitFor()
        await page.getByRole('button',{name:'Kembali ke struktur'}).click()
        assert.equal(await page.evaluate(()=>document.activeElement?.id),'panggung-anatomi')
        assert.equal(await picker.inputValue(),part)
        assert.deepEqual(await view(),selectedView)
        if (prefix) await row.screenshot({path:prefix+'-facts.png'})
        assert.equal(await stage.getByRole('button',{name:'Tampilkan semua'}).getAttribute('aria-pressed'),'true')
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
        const clear = {position:{x:6,y:6}}
        await changed(()=>width===390 ? canvas.tap(clear) : canvas.click(clear))
        assert.equal(await picker.inputValue(),'')
        if (id==='paru') await stage.getByRole('checkbox',{name:'Pleura'}).waitFor()
        await changed(()=>picker.selectOption({label:part}))
        assert.equal(await stage.getByRole('button',{name:'Isolasi'}).getAttribute('aria-pressed'),'false')
      }
      console.log('offline test')
      await page.route('**/atlas/'+id+'.glb',r=>r.abort())
      await page.reload({waitUntil:'domcontentloaded'})
      await organ.press('Enter')
      await stage.getByRole('alert').waitFor()
      const refs = await row.getByRole('link',{name:'Rujukan fungsi'}).count()
      console.log('fallback',id,width,refs)
      if (!before) {
        assert.equal(refs,1)
        assert.equal(await page.evaluate(()=>window.setupCanvases.size),0,'failed GLB submitted setup draws')
      }
    }
    assert.equal(clinicalRequests,0)
    await page.close()
  }
} finally {await browser.close()}
