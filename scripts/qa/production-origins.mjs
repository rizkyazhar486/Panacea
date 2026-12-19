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
