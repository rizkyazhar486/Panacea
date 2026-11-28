// Tangga skala Body (Tubuh → Jaringan → Sel → Organel → Molekul → Atom): setiap level di bawah tubuh adalah
// spesimen NYATA dengan sumber, lisensi, dan hubungan yang jujur (tautan makna, bukan zoom ke tubuh ini).
// Diuji: urutan level, pilihan spesimen menurut struktur yang diketuk, berkas aset ada dan sesuai klaimnya,
// dan panggung hanya menampilkan pemilih bila penampil skala disuntikkan.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  MOLECULE_CHOICES, ORGANELLE_STYLE, SCALE_LEVELS, SPECIMENS, provenanceLine, specimenFor,
} from '../../src/domains/body-exposure/engine/scale/scaleLadder.ts'

const gagal = (nama: string, f: () => void) => { try { f() } catch (e) { throw new Error(`[${nama}] ${(e as Error).message}`) } }

gagal('urutan-level-terbesar-ke-terkecil', () => {
  assert.deepEqual(SCALE_LEVELS.map((l) => l.id), ['body', 'tissue', 'cell', 'organelle', 'molecule', 'atom'])
})

gagal('tubuh-tidak-punya-spesimen-level-lain-selalu-punya', () => {
  assert.equal(specimenFor('body', null), null)
  for (const l of SCALE_LEVELS.slice(1)) assert.ok(specimenFor(l.id, null), l.id)
})

gagal('molekul-mengikuti-struktur-yang-diketuk', () => {
  assert.equal(specimenFor('molecule', 'Pancreas')?.id, 'insulin')
  assert.equal(specimenFor('molecule', 'Left ventricle of heart')?.id, 'actin')
  assert.equal(specimenFor('molecule', 'Biceps brachii muscle')?.id, 'actin')
  assert.equal(specimenFor('molecule', 'Abdominal aorta')?.id, 'hemoglobin')
  assert.equal(specimenFor('molecule', null)?.id, 'hemoglobin')
  assert.equal(specimenFor('atom', 'Femur')?.id, 'hemoglobin')
  // Pilihan eksplisit orang menang atas tebakan dari struktur; pilihan yang bukan molekul diabaikan.
  assert.equal(specimenFor('molecule', 'Pancreas', 'dna')?.id, 'dna')
  assert.equal(specimenFor('molecule', 'Pancreas', 'tissue-liver')?.id, 'insulin')
})

gagal('setiap-spesimen-jujur-tentang-asal-dan-lisensi', () => {
  for (const s of Object.values(SPECIMENS)) {
    assert.ok(s.source && s.licence && s.organism && s.evidence && s.extent && s.relation, s.id)
    assert.match(s.licence, /^(CC BY 4\.0|CC0 1\.0)$/, s.id)
    assert.ok(provenanceLine(s).startsWith('Real sample, not this body'), s.id)
    if (s.kind === 'mesh') {
      assert.ok(s.classes?.length, `${s.id}: kelas legenda`)
      for (const c of [...(s.classes ?? []), ...(s.startHidden ?? [])]) assert.ok(ORGANELLE_STYLE[c], `${s.id}: gaya ${c}`)
      assert.match(s.relation, /not taken from the reference body/, s.id)
    }
  }
  for (const id of MOLECULE_CHOICES) assert.equal(SPECIMENS[id].kind, 'atoms', id)
})

gagal('berkas-aset-ada-dan-sesuai-klaim', () => {
  for (const s of Object.values(SPECIMENS)) {
    const path = resolve('public' + s.url)
    const size = statSync(path).size
    // Anggaran unduhan per level di ponsel: tidak ada aset lebih dari 6 MB.
    assert.ok(size > 1000 && size < 6_000_000, `${s.id}: ${size} byte`)
    if (s.kind === 'atoms') {
      const m = JSON.parse(readFileSync(path, 'utf8'))
      assert.equal(m.licence, 'CC0 1.0 (wwPDB)', s.id)
      assert.ok(s.source.endsWith(m.pdbId), `${s.id}: ${m.pdbId}`)
      assert.equal(m.xyz.length, m.element.length * 3, s.id)
      assert.equal(m.chain.length, m.element.length, s.id)
      assert.ok(!m.residue.includes('HOH'), `${s.id}: air sudah dibuang`)
    } else {
      const glb = readFileSync(path)
      assert.equal(glb.toString('ascii', 0, 4), 'glTF', s.id)
      const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
      assert.match(json.asset.copyright, /OpenOrganelle.*CC-BY-4\.0/, s.id)
      const kelas = new Set(json.nodes.map((n: { extras?: { class?: string } }) => n.extras?.class).filter(Boolean))
      assert.deepEqual([...kelas].sort(), [...(s.classes ?? [])].sort(), `${s.id}: kelas di berkas`)
    }
  }
  const unsur = JSON.parse(readFileSync('public/scale/elements.json', 'utf8'))
  for (const s of Object.values(SPECIMENS).filter((x) => x.kind === 'atoms')) {
    for (const e of new Set(JSON.parse(readFileSync(resolve('public' + s.url), 'utf8')).element as string[])) {
      assert.ok(unsur.elements[e]?.cpk, `${s.id}: warna ${e}`)
    }
  }
})

gagal('registri-sumber-memuat-setiap-berkas-dengan-checksum', () => {
  const kredit = readFileSync('public/scale/CREDITS.txt', 'utf8')
  for (const f of readdirSync('public/scale').filter((x) => x !== 'CREDITS.txt')) {
    const blok = kredit.split(/\n(?=\S)/).find((b) => b.startsWith(f + '\n'))
    assert.ok(blok, `${f}: tercatat`)
    for (const k of ['level:', 'source:', 'licence:', 'evidence:']) assert.ok(blok.includes(k), `${f}: ${k}`)
    assert.ok(blok.includes('sha256: ' + createHash('sha256').update(readFileSync('public/scale/' + f)).digest('hex')), `${f}: checksum cocok`)
  }
  assert.match(readFileSync('CREDITS.txt', 'utf8'), /OpenOrganelle.*CC BY 4\.0/)
})

const { build } = await import('esbuild')
const out = await build({
  stdin: { contents: "export { BodyExposureAtlasHome } from './src/domains/body-exposure/ui/BodyExposureAtlasHome.tsx'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty' }, logLevel: 'silent',
})
mkdirSync('node_modules/.cache', { recursive: true })
writeFileSync('node_modules/.cache/scale-ladder.uji.mjs', out.outputFiles[0].text)
const { BodyExposureAtlasHome } = await import(pathToFileURL(resolve('node_modules/.cache/scale-ladder.uji.mjs')).href)
const Pengganti = () => createElement('div', { 'data-stub-viewer': '' })

gagal('pemilih-skala-hanya-bila-penampil-skala-disuntikkan', () => {
  const tanpa = renderToStaticMarkup(createElement(BodyExposureAtlasHome, { Viewer: Pengganti, sendCamera: () => {} }))
  assert.ok(!tanpa.includes('data-scale-picker'))
  const dengan = renderToStaticMarkup(createElement(BodyExposureAtlasHome, { Viewer: Pengganti, sendCamera: () => {}, ScaleViewer: Pengganti }))
  assert.ok(dengan.includes('data-scale-picker'))
  const pemilih = dengan.slice(dengan.indexOf('data-scale-picker'), dengan.indexOf('</select>', dengan.indexOf('data-scale-picker')))
  assert.equal((pemilih.match(/<option /g) ?? []).length, SCALE_LEVELS.length)
  // Mulai di tubuh: penampil tubuh yang tampil, bukan spesimen.
  assert.ok(dengan.includes('data-stub-viewer'))
  assert.ok(!dengan.includes('data-scale-provenance'))
})

console.log('scale-ladder: OK')
