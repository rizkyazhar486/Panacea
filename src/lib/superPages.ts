import { getProductSpace, productSpaceForRoute, routePathOnly, type ProductSpaceId } from './productSpaces.ts'

/**
 * The four superpages of Panacea: HOME, BODY, CLINICAL, FOR YOU.
 *
 * A superpage is a lens over the same canonical human state, never a
 * feature-owned state store. Every route stays alive beneath exactly one
 * superpage and stays searchable; nothing else is a top-level destination.
 *
 * FOR YOU is firewalled from CLINICAL: records, EMR and clinical tools always
 * resolve to CLINICAL, never to FOR YOU.
 */
export type SuperPageId = 'home' | 'body' | 'clinical' | 'for-you'

export type SuperPageDefinition = {
  id: SuperPageId
  label: string
  shortLabel: string
  to: string
  cue: string
  stateSource: 'canonical-human-state'
}

export const SUPER_PAGES: readonly SuperPageDefinition[] = [
  {
    id: 'home',
    label: 'Home',
    shortLabel: 'Home',
    to: '/',
    cue: 'Today · search · alerts',
    stateSource: 'canonical-human-state',
  },
  {
    id: 'body',
    label: 'Body',
    shortLabel: 'Body',
    to: '/tubuh',
    cue: 'Anatomy · physiology · simulation',
    stateSource: 'canonical-human-state',
  },
  {
    id: 'clinical',
    label: 'Clinical',
    shortLabel: 'Clinical',
    to: '/clinical-hub',
    cue: 'Care · records · learning',
    stateSource: 'canonical-human-state',
  },
  {
    id: 'for-you',
    label: 'For You',
    shortLabel: 'For You',
    to: '/?t=for-you',
    cue: 'Training · devices · community',
    stateSource: 'canonical-human-state',
  },
] as const

const SPACE_TO_SUPERPAGE: Readonly<Record<ProductSpaceId, SuperPageId>> = {
  today: 'home',
  body: 'body',
  move: 'for-you',
  learn: 'clinical',
  care: 'clinical',
  discover: 'body',
  community: 'for-you',
  system: 'home',
}

/**
 * Routes whose superpage differs from their legacy product space. Each one
 * names where the route actually lives under the four-superpage law.
 */
const ROUTE_OVERRIDES: ReadonlyMap<string, SuperPageId> = new Map([
  // The body itself and the person's own body data.
  ['/tubuh', 'body'],
  // The body workspace: atlas, twin and the movement tabs that act on the same body.
  ['/fitness-hub', 'body'],
  ['/scan', 'body'],
  ['/body-exposure', 'body'],
  ['/health-data', 'body'],
  // Records, CDSS and the contributor -> verifier loop are clinical.
  ['/emr', 'clinical'],
  // The mandatory MD gate (draft -> reviewed -> signed) and the review queues.
  ['/review', 'clinical'],
  ['/doctor-review', 'clinical'],
  ['/doctor-review/lab-results', 'clinical'],
  ['/doctor-review/body', 'clinical'],
  ['/verification', 'clinical'],
  ['/editor', 'clinical'],
  // Visit and hospital service orchestration (Hospital OS).
  ['/visit-os', 'clinical'],
  ['/service-os', 'clinical'],
  ['/poli', 'clinical'],
  ['/architecture', 'clinical'],
  ['/marketplace', 'clinical'],
  ['/my-materials', 'clinical'],
  // Wearables, lifestyle, longevity and people are For You.
  ['/sync', 'for-you'],
  ['/profile', 'for-you'],
  ['/reality-check', 'for-you'],
  ['/wellness-hub', 'for-you'],
  ['/longevity', 'for-you'],
  ['/longevity-science', 'for-you'],
  ['/longevity-curriculum', 'for-you'],
  ['/longevity-game-center', 'for-you'],
  ['/biological-age', 'for-you'],
  ['/aesthetic', 'for-you'],
  ['/store', 'for-you'],
  ['/vault', 'for-you'],
  ['/dek-connect', 'for-you'],
  ['/verifikasi-connect', 'for-you'],
  ['/tinjau-connect', 'for-you'],
  // Faith, purpose, nutrition and money are personal, not clinical or anatomy.
  ['/scripture', 'for-you'],
  ['/hadith', 'for-you'],
  ['/prayer-times', 'for-you'],
  ['/prophet-stories', 'for-you'],
  ['/harada', 'for-you'],
  ['/gizi', 'for-you'],
  ['/keuangan', 'for-you'],
  ['/jelajah', 'for-you'],
  // Daily notes and the index of every feature are part of today.
  ['/semua-fitur', 'home'],
  ['/logs', 'home'],
])

/** Parameterised routes (`/review/:taskId`) resolve by their fixed prefix. */
const ROUTE_PREFIX_OVERRIDES: readonly (readonly [string, SuperPageId])[] = [
  ['/review/', 'clinical'],
  ['/doctor-review/', 'clinical'],
]

export function superPageForRoute(to: string, group = ''): SuperPageId {
  const path = routePathOnly(to)
  return ROUTE_OVERRIDES.get(path)
    ?? ROUTE_PREFIX_OVERRIDES.find(([prefix]) => path.startsWith(prefix))?.[1]
    ?? SPACE_TO_SUPERPAGE[productSpaceForRoute(to, group)]
}

export function getSuperPage(id: SuperPageId): SuperPageDefinition {
  return SUPER_PAGES.find((space) => space.id === id) ?? SUPER_PAGES[0]
}

export function superPageEntryForRoute(to: string, group = ''): string {
  return getSuperPage(superPageForRoute(to, group)).to
}

/**
 * Full-screen 3D surfaces give the body the whole phone screen, so the shell hides its bottom bar there.
 * Everywhere else the shell already shows the four superpages (header on wide screens, bottom bar on phones).
 */
export function isSpatialSurface(pathname: string, search: string): boolean {
  if (pathname.startsWith('/body-explorer')) return true
  return pathname === '/fitness-hub' && new URLSearchParams(search).get('view') === 'body-exposure'
}

export type CategoryPageContext = {
  category: SuperPageDefinition
  productSpace: ReturnType<typeof getProductSpace>
  canonicalStateSource: 'canonical-human-state'
  projectionModel: 'shared-state-category-lens'
  connectedCategories: readonly SuperPageId[]
}

/**
 * Integration contract for every superpage.
 *
 * All superpages project the same canonical human state. Changing superpage
 * changes the lens and task context, not the person/state being represented.
 */
export function categoryPageContextForRoute(to: string, group = ''): CategoryPageContext {
  const category = getSuperPage(superPageForRoute(to, group))
  return {
    category,
    productSpace: getProductSpace(productSpaceForRoute(to, group)),
    canonicalStateSource: 'canonical-human-state',
    projectionModel: 'shared-state-category-lens',
    connectedCategories: SUPER_PAGES
      .filter((candidate) => candidate.id !== category.id)
      .map((candidate) => candidate.id),
  }
}

/**
 * The superpage marked active in the primary navigation. Every location has
 * exactly one; '/' is Home unless the For You tab (?t=for-you) is open.
 */
export function activeSuperPageForLocation(pathname: string, search = '', group = ''): SuperPageId {
  if (routePathOnly(pathname) === '/') {
    return new URLSearchParams(search).get('t') === 'for-you' ? 'for-you' : 'home'
  }
  return superPageForRoute(pathname, group)
}

/**
 * One compact location line: superpage -> product space -> feature view,
 * e.g. For You -> Move -> Training.
 *
 * The product space is shown only when it belongs to the same superpage, so
 * an overridden route never reads as living in two places (Body -> Today).
 */
export function navigationHierarchyForRoute(
  to: string,
  group = '',
  pageTitle = '',
  options: { compactSuperPage?: boolean } = {},
): string[] {
  const context = categoryPageContextForRoute(to, group)
  const spaceBelongsHere = SPACE_TO_SUPERPAGE[context.productSpace.id] === context.category.id
  const labels = [
    options.compactSuperPage ? context.category.shortLabel : context.category.label,
    spaceBelongsHere ? context.productSpace.shortLabel : '',
    pageTitle.trim(),
  ]
  const seen = new Set<string>()

  return labels.filter((label) => {
    if (!label) return false
    const key = label.toLocaleLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
