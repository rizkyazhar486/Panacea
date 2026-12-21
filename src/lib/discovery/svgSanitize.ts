// Menyaring SVG yang DIBUAT RDKit sebelum masuk ke DOM.
//
// Gambar strukturnya datang dari WASM RDKit di perangkat, bukan dari jaringan,
// tetapi SMILES-nya datang dari orang yang mengetik. Menempelkan markup apa pun
// lewat dangerouslySetInnerHTML berarti satu jalur masuk skrip yang tidak perlu
// ada, dan gerbang keamanan repositori ini (scripts/qa/security-baseline-
// enforcement.mjs, aturan zeroUnreviewedSinks) memang melarangnya.
//
// Jadi markupnya diurai, lalu dibangun ULANG simpul demi simpul dengan daftar
// izin: hanya bentuk geometri dan teks, hanya atribut gambar. Apa pun di luar
// daftar -- script, foreignObject, event handler, href, style ber-url() --
// dibuang, bukan diperbaiki. Memperbaiki berarti menebak maksud penyerang.

/** Elemen SVG yang dipakai RDKit untuk menggambar, dan tidak lebih. */
export const ELEMEN_AMAN: ReadonlySet<string> = new Set([
  'svg', 'g', 'defs', 'path', 'rect', 'circle', 'ellipse', 'line',
  'polyline', 'polygon', 'text', 'tspan', 'title', 'desc',
])

/** Atribut gambar. Tidak ada href, tidak ada on*, tidak ada xlink. */
export const ATRIBUT_AMAN: ReadonlySet<string> = new Set([
  'd', 'x', 'y', 'dx', 'dy', 'width', 'height', 'viewBox', 'class',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity',
  'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity',
  'transform', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2',
  'font-size', 'font-family', 'font-style', 'font-weight', 'text-anchor',
  'dominant-baseline', 'preserveAspectRatio', 'style',
])

export function bolehElemen(nama: string): boolean {
  return ELEMEN_AMAN.has(nama.toLowerCase())
}

export function bolehAtribut(nama: string): boolean {
  const n = nama.toLowerCase()
  if (n.startsWith('on')) return false
  if (n.includes(':')) return false // xlink:href dan sejenisnya
  return ATRIBUT_AMAN.has(nama) || ATRIBUT_AMAN.has(n)
}

/** style boleh lewat hanya bila tidak memuat pemanggilan sumber luar. */
export function nilaiGayaAman(nilai: string): boolean {
  return !/url\s*\(|expression\s*\(|javascript:|@import/i.test(nilai)
}

export interface SimpulDom {
  readonly nodeType: number
  readonly nodeName: string
  readonly textContent: string | null
  readonly childNodes: ArrayLike<SimpulDom>
  readonly attributes?: ArrayLike<{ name: string; value: string }>
}

const NS_SVG = 'http://www.w3.org/2000/svg'
const ELEMENT_NODE = 1
const TEXT_NODE = 3

/**
 * Bangun ulang satu simpul ke dokumen tujuan. Mengembalikan null bila simpulnya
 * tidak ada di daftar izin, sehingga seluruh cabangnya ikut hilang.
 */
export function bangunUlang(simpul: SimpulDom, doc: Document): Node | null {
  if (simpul.nodeType === TEXT_NODE) return doc.createTextNode(simpul.textContent ?? '')
  if (simpul.nodeType !== ELEMENT_NODE) return null
  const nama = simpul.nodeName.toLowerCase()
  if (!bolehElemen(nama)) return null
  const el = doc.createElementNS(NS_SVG, nama)
  const atribut = simpul.attributes ?? []
  for (let i = 0; i < atribut.length; i += 1) {
    const { name, value } = atribut[i]
    if (!bolehAtribut(name)) continue
    if (name.toLowerCase() === 'style' && !nilaiGayaAman(value)) continue
    el.setAttribute(name, value)
  }
  const anak = simpul.childNodes
  for (let i = 0; i < anak.length; i += 1) {
    const dibangun = bangunUlang(anak[i], doc)
    if (dibangun) el.appendChild(dibangun)
  }
  return el
}

/**
 * Markup SVG -> elemen yang aman ditempel, atau null bila tidak bisa diurai.
 * `urai` disuntikkan supaya modul ini bisa diuji tanpa DOM.
 */
export function bersihkanSvg(markup: string, doc: Document, urai: (s: string) => SimpulDom | null): Node | null {
  const akar = urai(markup)
  if (!akar) return null
  return bangunUlang(akar, doc)
}
