/**
 * Indeks rute statis. React Router membangun ulang satu RegExp per rute setiap kali mencocokkan alamat; dengan 244 rute itu
 * puluhan milidetik di ponsel lambat, dan "/" (peringkat terendah) selalu membayar penuh. Alamat yang persis sama dengan rute
 * statis dapat dicari langsung: rute statis selalu mengalahkan rute berparameter dan splat, jadi hasilnya sama.
 */
export const isStaticPath = (path: string): boolean => path.startsWith('/') && !/[:*?]/.test(path)

const key = (path: string): string => path.toLowerCase().replace(/\/+$/, '') || '/'

/** Rute pertama menang bila alamat ganda, sama seperti router. */
export function indexStaticRoutes<T>(routes: readonly { readonly path: string; readonly route: T }[]): ReadonlyMap<string, T> {
  const index = new Map<string, T>()
  for (const { path, route } of routes) if (isStaticPath(path) && !index.has(key(path))) index.set(key(path), route)
  return index
}

/** `undefined` = serahkan ke pencocokan penuh router (parameter, splat, alamat ter-encode, alamat tak dikenal). */
export function findStaticRoute<T>(index: ReadonlyMap<string, T>, pathname: string): T | undefined {
  return pathname.includes('%') ? undefined : index.get(key(pathname))
}

/** Benar bila alamat peramban sudah berbeda dari lokasi yang dibaca router saat mulai menggambar. */
export function hashIsAhead(hash: string, read: { readonly pathname: string; readonly search: string; readonly hash: string }): boolean {
  const now = hash.replace(/^#/, '') || '/'
  return (now.startsWith('/') ? now : `/${now}`) !== `${read.pathname}${read.search}${read.hash}`
}
