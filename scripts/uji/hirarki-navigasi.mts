import assert from 'node:assert/strict'
import {
  SUPER_PAGES,
  activeSuperPageForLocation,
  categoryPageContextForRoute,
  navigationHierarchyForRoute,
  superPageForRoute,
} from '../../src/lib/superPages.ts'

const kasus = [
  {
    nama: 'Training berada di superpage For You',
    aktual: navigationHierarchyForRoute('/latihan', 'Fitness', 'Training'),
    harapan: ['For You', 'Move', 'Training'],
  },
  {
    nama: 'ponsel tetap memakai superpage yang sama',
    aktual: navigationHierarchyForRoute('/latihan', 'Fitness', 'Training', { compactSuperPage: true }),
    harapan: ['For You', 'Move', 'Training'],
  },
  {
    nama: 'Clinical hub tidak mengulang judul Clinical',
    aktual: navigationHierarchyForRoute('/clinical-hub', 'Clinical & AI', 'Clinical'),
    harapan: ['Clinical', 'Care'],
  },
  {
    nama: 'Body Explorer berada di Body tanpa label ganda',
    aktual: navigationHierarchyForRoute('/body-explorer', 'Health', 'Body Explorer'),
    harapan: ['Body', 'Body Explorer'],
  },
  {
    nama: 'Rekam medis berada di Clinical > Care',
    aktual: navigationHierarchyForRoute('/emr', 'Clinical & AI', 'Medical Records'),
    harapan: ['Clinical', 'Care', 'Medical Records'],
  },
  {
    nama: 'Health simulator berada di Body > Discover',
    aktual: navigationHierarchyForRoute('/health-simulator', 'Longevity', 'Health Simulator'),
    harapan: ['Body', 'Discover', 'Health Simulator'],
  },
  {
    nama: 'Medical study berada di Clinical > Learn',
    aktual: navigationHierarchyForRoute('/med-study', 'Learn & Look Up', 'Medical Library'),
    harapan: ['Clinical', 'Learn', 'Medical Library'],
  },
  {
    nama: 'Settings berada di Home > System',
    aktual: navigationHierarchyForRoute('/settings', 'Account', 'Settings'),
    harapan: ['Home', 'System', 'Settings'],
  },
  {
    // A route moved to another superpage never shows its old space (no "Body > Today").
    nama: '/tubuh hanya menyebut Body',
    aktual: navigationHierarchyForRoute('/tubuh', '', 'Your Body'),
    harapan: ['Body', 'Your Body'],
  },
]

for (const k of kasus) {
  assert.deepEqual(k.aktual, k.harapan, k.nama)
  console.log('ok    ', k.nama)
}

console.log(`\n${kasus.length} hierarchy cases lulus, 0 gagal`)

const activeCases = [
  ['/latihan', '', 'Fitness', 'for-you'],
  ['/body-explorer', '', 'Health', 'body'],
  ['/tubuh', '', '', 'body'],
  ['/fitness-hub', '', 'Fitness', 'body'],
  ['/fitness-hub', '?view=body-exposure', '', 'body'],
  ['/clinical-hub', '', 'Clinical & AI', 'clinical'],
  ['/emr', '', '', 'clinical'],
  ['/med-study', '', 'Learn & Look Up', 'clinical'],
  ['/health-simulator', '', 'Longevity', 'body'],
  ['/health-data', '', 'Health', 'body'],
  ['/sync', '', '', 'for-you'],
  ['/settings', '', 'Account', 'home'],
  ['/', '', 'Home', 'home'],
  ['/', '?t=for-you', 'Home', 'for-you'],
] as const

for (const [pathname, search, group, expected] of activeCases) {
  assert.equal(
    activeSuperPageForLocation(pathname, search, group),
    expected,
    `active superpage salah untuk ${pathname}${search}`,
  )
}

console.log(`${activeCases.length} active-state cases lulus, 0 gagal`)

assert.deepEqual(
  SUPER_PAGES.map((page) => page.id),
  ['home', 'body', 'clinical', 'for-you'],
  'top-level product surface harus tepat empat superpage',
)
assert.equal(new Set(SUPER_PAGES.map((page) => page.to)).size, SUPER_PAGES.length)
assert.equal(SUPER_PAGES.every((page) => page.stateSource === 'canonical-human-state'), true)

const representativeRoutes = [
  ['/tubuh', 'body'],
  ['/body-explorer', 'body'],
  ['/fitness-hub', 'body'],
  ['/latihan', 'for-you'],
  ['/clinical-hub', 'clinical'],
  ['/med-study', 'clinical'],
  ['/emr', 'clinical'],
  ['/settings', 'home'],
] as const

for (const [route, expectedCategory] of representativeRoutes) {
  assert.equal(superPageForRoute(route), expectedCategory)
  const context = categoryPageContextForRoute(route)
  assert.equal(context.category.id, expectedCategory)
  assert.equal(context.canonicalStateSource, 'canonical-human-state')
  assert.equal(context.projectionModel, 'shared-state-category-lens')
  assert.equal(context.connectedCategories.includes(expectedCategory), false)
  assert.equal(context.connectedCategories.length, SUPER_PAGES.length - 1)
}

// For You firewall: records, EMR and clinical tools never resolve to For You.
for (const route of ['/emr', '/clinical-hub', '/clinical-calculators', '/med-study', '/hospitals']) {
  assert.notEqual(superPageForRoute(route), 'for-you', `${route} leaked into For You`)
}

console.log('superpage integration contract lulus: one human state, four connected lenses')
