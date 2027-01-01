// Root error screens must not expose arbitrary exception messages or route IDs.
const SAFE_ROUTES = new Set(['/', '/home', '/for-you', '/body', '/clinical', '/emr', '/owner', '/chatbot', '/harian', '/health-data'])
// The real superpage URLs use these static aliases; the remainder of the path
// is never included, preserving a useful diagnosis category without identifiers.
const ROUTE_ALIASES = new Map([['/body-exposure', '/body'], ['/clinical-hub', '/clinical'], ['/social', '/for-you'], ['/community', '/for-you'], ['/feed', '/for-you']])
export const routeCategory = (route: unknown) => {
  const path = typeof route === 'string' ? route.replace(/^#/, '') : ''
  const top = '/' + (path.replace(/^\/?/, '').split(/[/?#]/)[0] ?? '')
  return ROUTE_ALIASES.get(top) ?? (SAFE_ROUTES.has(top) ? top : '/other')
}
export function errorCategory(error: unknown): string {
  try {
    return error instanceof TypeError ? 'TypeError'
      : error instanceof RangeError ? 'RangeError' : error instanceof ReferenceError ? 'ReferenceError'
      : error instanceof SyntaxError ? 'SyntaxError' : error instanceof Error ? 'Error' : 'Unknown'
  } catch { return 'Unknown' }
}

export const MAKS_PESAN_GALAT = 200
export const MAKS_RUTE_GALAT = 120
export interface RingkasGalat { pesan: string; rute: string }

export function ringkasGalat(galat: unknown, rute: unknown): RingkasGalat {
  return { pesan: errorCategory(galat), rute: routeCategory(rute) }
}
