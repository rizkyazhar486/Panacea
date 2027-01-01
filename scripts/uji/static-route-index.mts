// Jalan pintas rute statis harus memilih rute yang sama dengan React Router, untuk SETIAP rute di src/main.tsx.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matchRoutes } from 'react-router-dom'
import { findStaticRoute, hashIsAhead, indexStaticRoutes, isStaticPath } from '../../src/shared/kernel/staticRouteIndex.ts'

const paths = [...readFileSync('src/main.tsx', 'utf8').matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]!)
assert.ok(paths.length > 200, `rute main.tsx tidak terbaca (${paths.length})`)
const table = paths.map((path, id) => ({ path, id: String(id) }))
const index = indexStaticRoutes(table.map((route) => ({ path: route.path, route: route.id })))
const router = (pathname: string) => matchRoutes(table, pathname)?.at(-1)?.route.id

// Positif: tiap alamat statis, juga dengan garis miring di akhir dan huruf besar, sama dengan pilihan router.
for (const path of paths.filter(isStaticPath)) for (const pathname of [path, `${path}/`, path.toUpperCase()]) {
  assert.equal(findStaticRoute(index, pathname), router(pathname), pathname)
}
// Negatif: parameter, splat, alamat tak dikenal, awalan rute, dan alamat ter-encode diserahkan ke router.
for (const pathname of ['/review/abc', '/konsultasi-visual/t0k3n', '/tidak-ada', '/harian/x', '/hari', '/%68arian']) {
  assert.equal(findStaticRoute(index, pathname), undefined, pathname)
}
for (const path of ['*', '/a/*', '/a/:id', '/a?', 'relatif']) assert.equal(isStaticPath(path), false, path)
// Statis mengalahkan parameter dan splat, dan yang pertama menang bila ganda: sama seperti router.
const tie = [{ path: '/x/:id', id: 'param' }, { path: '/x/*', id: 'splat' }, { path: '/x/y', id: 'first' }, { path: '/x/y', id: 'second' }]
assert.equal(matchRoutes(tie, '/x/y')?.at(-1)?.route.id, 'first')
assert.equal(findStaticRoute(indexStaticRoutes(tie.map((r) => ({ path: r.path, route: r.id }))), '/x/y'), 'first')
// Perpindahan alamat selama gambar pertama: dikenali bila berbeda, diam bila sama.
const read = { pathname: '/harian', search: '?d=1', hash: '' }
assert.equal(hashIsAhead('#/harian?d=1', read), false)
assert.equal(hashIsAhead('#/harian?d=2', read), true)
assert.equal(hashIsAhead('#/dive-log', read), true)
for (const empty of ['', '#', '#/']) assert.equal(hashIsAhead(empty, { pathname: '/', search: '', hash: '' }), false, `"${empty}"`)
assert.equal(hashIsAhead('', read), true)
// main.tsx memang memakai jalan pintas ini.
assert.match(readFileSync('src/main.tsx', 'utf8'), /AppRoutes as Routes/)
console.log(`static-route-index: ${paths.length} rute cocok dengan React Router`)
