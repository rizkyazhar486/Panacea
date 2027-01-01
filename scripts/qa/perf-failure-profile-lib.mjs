// Diagnostic only: consume measured failures, never decide release acceptance.
import { ANGGARAN } from './perf-stats.mjs'

const ROUTES = Object.freeze({
  'landing-anonim': '#/',
  'beranda-pasien': '#/',
  harian: '#/harian',
  chatbot: '#/chatbot',
  'clinical-hub': '#/clinical-hub',
  'health-data': '#/health-data',
})
const VIEWPORTS = Object.freeze({
  'mobile-390x844': { width: 390, height: 844, cpu: 4 },
  'desktop-1440x900': { width: 1440, height: 900, cpu: 1 },
})
const MAX_CONTEXTS = 6

export function selectTimingFailures(report) {
  if (!report?.gerbangWaktu?.diterapkan || !Array.isArray(report?.hasil) ||
      !Array.isArray(report.gerbangWaktu.pelanggaran)) throw new Error('missing measured timing gate evidence')
  const byKey = new Map()
  for (const row of report.hasil) {
    const vp = VIEWPORTS[row?.viewport], route = ROUTES[row?.halaman]
    if (!vp || !route || row.rute !== route || row.cpuThrottle !== vp.cpu) throw new Error('invalid diagnostic route or viewport')
    const key = row.viewport + '/' + row.halaman
    if (byKey.has(key)) throw new Error('duplicate diagnostic context')
    byKey.set(key, { row, vp, route })
  }
  const candidates = new Map()
  for (const f of report.gerbangWaktu.pelanggaran) {
    if (f?.jenis !== 'melebihi' || !['lcpMs', 'tbtMs'].includes(f?.metrik)) continue
    const x = byKey.get(f.kunci), value = x?.row.agg?.[f.metrik]?.median, limit = ANGGARAN[f.metrik]
    if (!x || typeof value !== 'number' || !Number.isFinite(value) || f.terukur !== value || f.batas !== limit || value <= limit) {
      throw new Error('diagnostic failure does not match measured timing')
    }
    const prior = candidates.get(f.kunci) ?? { kunci:f.kunci, page:x.row.halaman, route:x.route, ...x.vp, signedIn:x.row.halaman!=='landing-anonim', failures:[], severity:0 }
    if (prior.failures.some(v => v.metric === f.metrik)) throw new Error('duplicate measured failure')
    prior.failures.push({ metric:f.metrik, median:value, limit })
    prior.severity=Math.max(prior.severity,value/limit)
    candidates.set(f.kunci,prior)
  }
  if (report.gerbangWaktu.ok && candidates.size) throw new Error('inconsistent timing gate evidence')
  const ordered=[...candidates.values()].sort((a,b)=>b.severity-a.severity||a.kunci.localeCompare(b.kunci))
  return { selected:ordered.slice(0,MAX_CONTEXTS), omitted:ordered.slice(MAX_CONTEXTS).map(x=>x.kunci) }
}

export function summarizeCpuProfile(profile, appOrigin) {
  const { nodes, samples, timeDeltas }=profile??{}
  if (!Array.isArray(nodes)||!Array.isArray(samples)||!Array.isArray(timeDeltas)||samples.length!==timeDeltas.length||!samples.length) throw new Error('invalid CPU profile')
  const byId=new Map(nodes.map(n=>[n.id,n.callFrame]))
  const groups=new Map()
  let totalSampleUs=0,applicationSampleUs=0
  for(let i=0;i<samples.length;i++){
    const us=timeDeltas[i], frame=byId.get(samples[i])
    if(typeof us!=='number'||!Number.isFinite(us)||us<0||!frame)throw new Error('invalid CPU sample')
    totalSampleUs+=us
    let u
    try{u=new URL(frame.url)}catch{continue}
    if(u.origin!==appOrigin||!/^\/(assets|ui-iterations)\/[A-Za-z0-9_.\/-]+\.js$/.test(u.pathname))continue
    const functionName=typeof frame.functionName==='string'&&/^[A-Za-z0-9_$<>.():-]{1,120}$/.test(frame.functionName)?frame.functionName:'(anonymous)'
    const line=Number.isSafeInteger(frame.lineNumber)&&frame.lineNumber>=0?frame.lineNumber:null
    const column=Number.isSafeInteger(frame.columnNumber)&&frame.columnNumber>=0?frame.columnNumber:null
    const key=JSON.stringify([u.pathname,functionName,line,column])
    const item=groups.get(key)??{script:u.pathname,functionName,line,column,samples:0,selfUs:0}
    item.samples++;item.selfUs+=us;applicationSampleUs+=us;groups.set(key,item)
  }
  return {samples:samples.length,totalSampleUs,applicationSampleUs,otherSampleUs:totalSampleUs-applicationSampleUs,
    topApplicationFrames:[...groups.values()].sort((a,b)=>b.selfUs-a.selfUs).slice(0,20)}
}
