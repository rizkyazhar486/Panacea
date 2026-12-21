import { galatHttp } from './deploy-equivalence.mjs'
// Validate public build markers without logging bodies, redirect targets or cookies.
export const origins = ['https://panaceamed.id', 'https://www.panaceamed.id']
const marker = '/build.json'
export async function readMarker(origin, request = fetch) {
  const chain = []
  const seen = new Set()
  const signal = AbortSignal.timeout(20000)
  let current = origin
  const fail = galat => ({ chain, galat })
  try {
    while (origins.includes(current) && !seen.has(current)) {
      seen.add(current)
      const response = await request(current + marker, { redirect:'manual', cache:'no-store', credentials:'omit', signal })
      const code = response.status
      const edge = response.headers.get('cf-mitigated') === 'challenge' ? 'challenge' :
        response.headers.has('cf-ray') ? 'cloudflare' : response.headers.has('x-vercel-id') ? 'vercel' : 'unknown'
      chain.push({origin:current,code,edge})
      if ([301,302,303,307,308].includes(code)) {
        const location = response.headers.get('location')
        if (!location) return fail('missing redirect location')
        const url = new URL(location, current + marker)
        if (url.href !== url.origin + marker || !origins.includes(url.origin)) return fail('unexpected marker redirect')
        current = url.origin
        continue
      }
      if (code !== 200) return fail('HTTP ' + code)
      const body = await response.json()
      if (typeof body?.commit !== 'string' || !/^[a-f0-9]{40}$/.test(body.commit)) return fail('invalid marker')
      return {chain,commit:body.commit}
    }
    return fail('redirect loop or unapproved origin')
  } catch (e) {
    return fail(signal.aborted ? 'timeout' : e?.cause?.code === 'ENOTFOUND' ? 'DNS lookup failed' : 'network or JSON failure')
  }
}

// Never attribute another service's revision to a redirected health endpoint.
export async function readHealth(origin, request = fetch) {
  const started = performance.now()
  const signal = AbortSignal.timeout(60000)
  const elapsed = () => Math.round(performance.now() - started)
  let code = null
  const fail = galat => ({ code, elapsedMs:elapsed(), galat })
  try {
    const response = await request(origin.replace(/\/$/, '') + '/api/health', {
      redirect:'manual', credentials:'omit', cache:'no-store', signal,
    })
    code = response.status
    if (code !== 200) return fail(galatHttp(code, response.headers.get('x-render-routing')))
    const body = await response.json()
    if (body?.ok !== true) return fail('service health unconfirmed')
    const commit = body.build?.commit
    if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) return fail('invalid backend marker')
    const flag = value => typeof value === 'boolean' ? value : undefined
    const failures = body.simpan?.gagalBeruntun
    return {
      code, elapsedMs:elapsed(), ok:true, build:{commit},
      penyimpanan:['mongo','berkas'].includes(body.penyimpanan) ? body.penyimpanan : undefined,
      penyimpananSehat:flag(body.penyimpananSehat),
      simpan:{
        gagalBeruntun:Number.isSafeInteger(failures) ? failures : undefined,
        mendekatiBatas:flag(body.simpan?.mendekatiBatas),
      },
    }
  } catch {
    return fail(signal.aborted ? 'timeout' : 'network or JSON failure')
  }
}

// Pembeda penyebab: tepi produksi menantang runner CI (403 + cf-mitigated: challenge) bukan revisi yang berbeda.
// Penanda rilis tidak terbaca, jadi pemeriksaan tetap gagal; pesannya menyebut sebab yang sebenarnya.
export function edgeChallenged(hasil) {
  if (!hasil || hasil.galat !== 'HTTP 403') return false
  return Array.isArray(hasil.chain) && hasil.chain.some(langkah => langkah?.edge === 'challenge')
}
