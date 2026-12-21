import assert from 'node:assert/strict'
import { bangunUlang, bersihkanSvg, bolehAtribut, bolehElemen, nilaiGayaAman, type SimpulDom } from '../../src/lib/discovery/svgSanitize.ts'

// The compound panel draws a molecule from a string the user typed, so the
// drawing never enters the page as HTML. These checks pin the allow-list: what
// a drawing needs survives, and every way to smuggle script does not.

// A DOM small enough to run under plain node.
type Dibangun = { nama: string; atribut: Record<string, string>; anak: unknown[]; teks?: string }
const doc = {
  createElementNS(_ns: string, nama: string) {
    const el: Dibangun = { nama, atribut: {}, anak: [] }
    return {
      ...el,
      setAttribute(k: string, v: string) { el.atribut[k] = v },
      appendChild(c: unknown) { el.anak.push(c); return c },
      get nama() { return el.nama },
      get atribut() { return el.atribut },
      get anak() { return el.anak },
    } as unknown as Element
  },
  createTextNode(teks: string) { return { teks } as unknown as Text },
} as unknown as Document

function el(nama: string, atribut: Record<string, string> = {}, anak: SimpulDom[] = []): SimpulDom {
  return {
    nodeType: 1, nodeName: nama, textContent: null,
    childNodes: anak,
    attributes: Object.entries(atribut).map(([name, value]) => ({ name, value })),
  }
}
const teks = (t: string): SimpulDom => ({ nodeType: 3, nodeName: '#text', textContent: t, childNodes: [] })

// What a molecule drawing is made of gets through.
for (const nama of ['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs']) {
  assert.equal(bolehElemen(nama), true, `drawing element refused: ${nama}`)
}
for (const attr of ['d', 'viewBox', 'fill', 'stroke', 'stroke-width', 'transform', 'points', 'cx', 'cy', 'r', 'x1', 'font-size', 'text-anchor', 'style']) {
  assert.equal(bolehAtribut(attr), true, `drawing attribute refused: ${attr}`)
}

// Every route to running code is refused.
for (const nama of ['script', 'foreignObject', 'iframe', 'image', 'use', 'animate', 'set', 'handler', 'a', 'style']) {
  assert.equal(bolehElemen(nama), false, `dangerous element allowed: ${nama}`)
}
for (const attr of ['onload', 'onclick', 'onmouseover', 'ONLOAD', 'href', 'xlink:href', 'src', 'formaction', 'srcset']) {
  assert.equal(bolehAtribut(attr), false, `dangerous attribute allowed: ${attr}`)
}
for (const gaya of ['background:url(http://x/y)', 'width: expression(alert(1))', 'background:URL(data:,)', '@import "x"']) {
  assert.equal(nilaiGayaAman(gaya), false, `dangerous style allowed: ${gaya}`)
}
assert.equal(nilaiGayaAman('fill:#000000;stroke-width:2px;font-family:sans-serif'), true)

// A whole tree is rebuilt: the drawing stays, the script branch disappears.
const pohon = el('svg', { viewBox: '0 0 340 240', onload: 'alert(1)' }, [
  el('g', { transform: 'translate(2,2)' }, [el('path', { d: 'M 1 1 L 2 2', fill: '#000' })]),
  el('script', {}, [teks('alert(1)')]),
  el('text', { x: '10', y: '20' }, [teks('CH3')]),
])
const bersih = bangunUlang(pohon, doc) as unknown as Dibangun
assert.equal(bersih.nama, 'svg')
assert.deepEqual(bersih.atribut, { viewBox: '0 0 340 240' }, 'onload survived the rebuild')
assert.equal(bersih.anak.length, 2, 'the script branch was not dropped')
assert.equal((bersih.anak[0] as Dibangun).nama, 'g')
assert.equal((bersih.anak[1] as Dibangun).nama, 'text')
assert.equal(((bersih.anak[1] as Dibangun).anak[0] as { teks: string }).teks, 'CH3')

// Markup that will not parse yields nothing rather than a guess.
assert.equal(bersihkanSvg('<svg', doc, () => null), null)

console.log('discovery-svg-sanitize: allow-list keeps the drawing and drops every script route OK')
