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
  MOLECULE_CHOICES, ORGANELLE_STYLE, SCALE_LEVELS, SPECIMENS, isComputed, isReferenceModel, moleculeChoices, provenanceLine, specimenFor,
} from '../../src/domains/body-exposure/engine/scale/scaleLadder.ts'
import { clinicalTests } from '../../src/domains/body-exposure/engine/scale/clinicalLinks.ts'
import { UKURAN } from '../../src/lib/fhir.ts'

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

gagal('protein-milik-organ-ditawarkan-hanya-di-organ-itu', () => {
  const pertama = (n: string | null) => moleculeChoices(n)[0]
  // Nama persis dari indeks atlas (bodyIndex.gen.ts).
  for (const [struktur, protein, terbuka] of [
    ['Kidney', 'renin', 'atp'], ['Pancreas', 'amylase', 'insulin'], ['Soleus muscle', 'myoglobin', 'actin'], ['Left ventricle', 'myoglobin', 'hemoglobin'],
    ['Lens', 'crystallin', 'crystallin'], ['Lacrimal gland', 'lysozyme', 'lysozyme'], ['(Accessory parotid gland)', 'lysozyme', 'lysozyme'],
    ['Superior lobe of left lung', 'ace2', 'ace2'], ['Duodenum', 'ace2', 'ace2'],
  ] as const) {
    assert.equal(pertama(struktur), protein, struktur)
    assert.equal(specimenFor('molecule', struktur)?.id, terbuka, `${struktur}: yang pertama tampil`)
    assert.equal(specimenFor('atom', struktur, protein)?.id, protein, `${struktur}: bisa dipilih`)
    assert.ok(SPECIMENS[protein].reference?.includes('PMID'), `${protein}: rujukan keberadaannya di organ`)
  }
  // Pembuluh, saraf, saluran, dan ruang otak yang meminjam nama organ tidak membuka protein organ itu.
  for (const bukan of ['Pancreatic duct', 'Lacrimal canaliculus', 'Lacrimal bone', 'Apical vein of right lung', 'Superficial parotid nodes', 'Nerve to piriformis muscle', 'Circumflex artery of heart', 'Lateral ventricle', 'Intrarenal arteries of left kidney', 'Tonsil of cerebellum', 'Femur', null]) {
    assert.deepEqual(moleculeChoices(bukan), MOLECULE_CHOICES, String(bukan))
  }
  // Pilihan di satu organ tidak terbawa ke organ yang tidak menawarkannya; pilihan bersama tetap berlaku.
  assert.equal(specimenFor('molecule', 'Lens', 'renin')?.id, 'crystallin')
  assert.equal(specimenFor('molecule', 'Kidney', 'crystallin')?.id, 'atp')
  assert.equal(specimenFor('molecule', 'Lens', 'dna')?.id, 'dna')
  assert.deepEqual(specimenFor('tissue', 'Skin', null, 'tissue-meissner')?.id, 'tissue-meissner')
  assert.deepEqual(specimenFor('tissue', 'Liver', null, 'tissue-meissner')?.id, 'tissue-liver')
  assert.equal(specimenFor('tissue', 'Palm')?.id, 'tissue-meissner')
  assert.equal(specimenFor('tissue', 'Epigastric region')?.id, 'tissue-skin')
  assert.equal(specimenFor('molecule', 'Epigastric region', 'dna-p63')?.id, 'dna-p63')
  assert.equal(specimenFor('tissue', 'Brainstem region'), null)
  assert.equal(moleculeChoices('Brainstem region').includes('dna-p63'), false)
  assert.equal(moleculeChoices('Thyroid gland').includes('dna-hnf1a'), false)
  assert.equal(moleculeChoices('Thyroid gland').includes('dna-pdx1'), false)
  assert.equal(moleculeChoices('Cochlea').includes('dna-pax6'), false)
  assert.equal(moleculeChoices('Iris sphincter muscle').includes('myoglobin'), false)
})

gagal('jaringan-dan-organel-mengikuti-organ-bukan-potongan-kata', () => {
  const kasus: [string, string | null, string | null][] = [
    ['Heart', 'tissue-heart', 'organelle-heart-crop423'],
    ['Left ventricle of heart', 'tissue-heart', 'organelle-heart-crop423'],
    ['Right atrium', 'tissue-heart', 'organelle-heart-crop423'],
    ['Hippocampus', 'tissue-hippocampus', 'organelle-human-pyramidal-mito'],
    ['Brain', 'tissue-hippocampus', null],
    ['Skin of face', 'tissue-skin', 'organelle-skin-nuclei'],
    ['Skin of finger', 'tissue-meissner', 'organelle-meissner-nuclei'],
    ['Superior lobe of left lung', 'tissue-alveolar-human-hpcls', 'organelle-airway-nuclei'],
    ['Trachea', 'tissue-airway', 'organelle-airway-nuclei'],
    ['Epididymis', 'tissue-epididymis', 'organelle-epididymis-nuclei'],
    ['Thymus', 'tissue-thymus', null],
    ['Pancreas', 'tissue-pancreas', 'organelle-beta-granules'],
    ['Liver', 'tissue-liver', 'organelle-liver-crop267'],
    ['Soleus muscle', 'tissue-skeletal-muscle', 'organelle-muscle-human'],
    ['Biceps brachii muscle', 'tissue-skeletal-muscle', 'organelle-muscle-human'],
    ['Iris sphincter muscle', null, null],
    ['Cardiac muscle', 'tissue-heart', 'organelle-heart-crop423'],
    ['Nerve to piriformis muscle', null, null],
    ['Femur', 'tissue-trabecular-bone', null],
    ['Vertebra L1', 'tissue-trabecular-bone', null],
    // Unmatched named organs fail closed on tissue, cell & organelle (never substitute mouse liver or THP-1 leukemia).
    ['Ear', null, null],
    ['Eyeball', null, null],
    ['Left lateral ventricle', null, null],
    ['Atrium of left lateral ventricle', null, null],
    ['Brain ventricle', null, null],
    ['Adrenal cortex', null, null],
    ['Cerebral cortex', null, 'organelle-human-pyramidal-mito'],
    ['Parahippocampal gyrus', null, null],
    ['Thyroid gland', null, null],
    ['Spleen', null, null],
    ['Stomach', null, null],
    ['Pericardial artery', null, null],
    ['Artery to tail of pancreas', null, null],
    ['Aorta', null, null],
    ['Uterus', null, null],
    ['Ovary', null, null],
  ]
  for (const [nama, jaringan, organel] of kasus) {
    assert.equal(specimenFor('tissue', nama)?.id ?? null, jaringan, `jaringan: ${nama}`)
    assert.equal(specimenFor('organelle', nama)?.id ?? null, organel, `organel: ${nama}`)
  }
  assert.equal(specimenFor('cell', 'Skin of face')?.id, 'cell-csc')
  assert.equal(specimenFor('cell', 'Palm')?.id, 'cell-lamellar')
  assert.equal(specimenFor('cell', 'Skin of finger')?.id, 'cell-lamellar')
  assert.equal(specimenFor('cell', 'Pancreas')?.id, 'cell-beta-pancreas')
  assert.equal(specimenFor('cell', 'Liver')?.id, 'cell-hepatocyte-lean-6461')
  assert.equal(specimenFor('cell', 'Placenta')?.id, 'cell-cytotrophoblast-human')
  assert.equal(specimenFor('cell', 'Hippocampus')?.id, 'cell-pyramidal-neuron-human')
  assert.equal(specimenFor('cell', 'Cerebral cortex')?.id, 'cell-pyramidal-neuron-human')
  assert.equal(specimenFor('cell', 'Temporal lobe')?.id, 'cell-neuron-h01-human')
  assert.equal(specimenFor('cell', 'Cerebellar tonsil')?.id, 'cell-pyramidal-neuron-human')
  assert.equal(specimenFor('cell', 'Tonsil of cerebellum')?.id, 'cell-pyramidal-neuron-human')
  assert.equal(specimenFor('cell', 'Palatine tonsil')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', 'Choroid plexus artery'), null)
  assert.equal(specimenFor('cell', 'Articular cartilage')?.id, 'cell-chondrocyte-sibole')
  assert.equal(specimenFor('cell', 'Superior lobe of left lung')?.id, 'cell-at2-pneumocyte-human')
  assert.equal(specimenFor('cell', 'Alveolus')?.id, 'cell-at2-pneumocyte-human')
  assert.equal(specimenFor('cell', 'Pyramidal lobe of thyroid gland'), null)
  assert.equal(specimenFor('cell', 'Choroid plexus')?.id, 'cell-choroid-plexus')
  // Never substitute fetal placenta or THP-1 leukemia for normal lymphoid, male, or non-pregnant reproductive organs.
  assert.equal(specimenFor('cell', 'Uterus'), null)
  assert.equal(specimenFor('cell', 'Epididymis'), null)
  assert.equal(specimenFor('cell', 'Prostate'), null)
  assert.equal(specimenFor('cell', 'Femur')?.id, 'cell-chondrocyte-sibole')
  assert.equal(specimenFor('cell', 'Spleen')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', 'Thymus')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', 'Lymph node')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', 'Hepatic lymph node')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', 'Lymph node artery'), null)
  assert.equal(specimenFor('cell', 'Bone marrow'), null)
  assert.equal(specimenFor('cell', 'Left ventricle')?.id, 'cell-ventricular-315')
  assert.equal(specimenFor('cell', 'Right atrium'), null)
  assert.equal(specimenFor('cell', 'Cardiac valve'), null)
  assert.equal(specimenFor('cell', 'Macrophage')?.id, 'cell-macrophage')
  assert.equal(specimenFor('cell', 'Cochlea')?.id, 'cell-cochlear-ihc-mouse')
  assert.equal(specimenFor('cell', 'T cell')?.id, 'cell-ctl-mouse')
  assert.equal(specimenFor('cell', null)?.id, 'cell-ctl-mouse')
})

gagal('setiap-spesimen-jujur-tentang-asal-dan-lisensi', () => {
  for (const s of Object.values(SPECIMENS)) {
    assert.ok(s.source && s.licence && s.organism && s.evidence && s.extent && s.relation, s.id)
    assert.match(s.licence, s.id === 'cell-ventricular-315' ? /^CC BY-SA 4\.0$/ : /^(CC BY 4\.0|CC0 1\.0|Public domain \(US Government work\))$/, s.id)
    // A computed conformer or modelled reference organ is never called a real sample; everything measured is.
    assert.ok(provenanceLine(s).startsWith(isComputed(s) ? 'Computed structure, not this body' : isReferenceModel(s) ? 'Reference model, not this body' : 'Real sample, not this body'), s.id)
    if (s.licence.startsWith('Public domain')) assert.match(s.source, /^NCBI PubChem CID \d+$/, `${s.id}: domain publik hanya untuk PubChem`)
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
      if (m.pubchemCid !== undefined) {
        assert.equal(m.licence, 'Public domain (NCBI PubChem, US Government work)', s.id)
        assert.ok(s.source.endsWith(` ${m.pubchemCid}`), `${s.id}: CID ${m.pubchemCid}`)
      } else {
        assert.equal(m.licence, 'CC0 1.0 (wwPDB)', s.id)
        assert.ok(s.source.endsWith(m.pdbId), `${s.id}: ${m.pdbId}`)
      }
      assert.equal(m.xyz.length, m.element.length * 3, s.id)
      assert.equal(m.chain.length, m.element.length, s.id)
      assert.ok(!m.residue.includes('HOH'), `${s.id}: air sudah dibuang`)
      if (m.iCode !== undefined) assert.equal(m.iCode.length, m.element.length, s.id)
      if (m.pdbId) {
        assert.ok(s.evidence.includes(m.pdbId) && s.evidence.includes(`${m.resolutionAngstrom} Å`), `${s.id}: resolusi di kartu cocok dengan berkas`)
        // Semua atom, bukan rangka saja: rantai samping harus ada (berkas pita di public/struktur hanya memuat rangka).
        if (s.reference) assert.ok(m.atomName.some((a: string) => ['CG', 'SG', 'NZ'].includes(a)), `${s.id}: rantai samping ada`)
        if (/MUTANT/.test(m.title)) assert.match(s.evidence, /differs from the natural protein/, `${s.id}: varian disebut`)
      }
    } else {
      const glb = readFileSync(path)
      assert.equal(glb.toString('ascii', 0, 4), 'glTF', s.id)
      const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
      assert.match(json.asset.copyright, s.id === 'cell-ventricular-315' ? /doi\.org\/10\.5281\/zenodo\.16362349.*CC BY-SA 4\.0/ : s.id === 'cell-pyramidal-neuron-human' ? /CC BY 4\.0.*10\.7554\/eLife\.18167.*NeuroMorpho\.Org NMO_107146/ : s.id === 'cell-neuron-h01-human' ? /H01.*CC BY 4\.0/ : s.id === 'cell-at2-pneumocyte-human' || s.id === 'tissue-alveolar-human-hpcls' ? /BioImage Archive S-BIAD3785.*10\.6019\/S-BIAD3785.*CC BY 4\.0/ : s.id === 'cell-cochlear-ihc-mouse' || s.id === 'tissue-cochlea-ihc-sgn-mouse' ? /BioImage Archive S-BIAD4285.*10\.6019\/S-BIAD4285.*CC BY 4\.0/ : s.id === 'organelle-human-pyramidal-mito' ? /BioImage Archive S-BIAD2808.*10\.6019\/S-BIAD2808.*CC0 1\.0/ : isReferenceModel(s) ? /HuBMAP.*CC BY 4\.0/ : /(OpenOrganelle|Zenodo(?::?\s+)10\.5281\/zenodo\.(8114392|5873883|5874143|11061947)|BioImage Archive S-BIAD3408).*CC[- ]BY[- ]4\.0|EMPIAR-(10070|10791|13420).*CC0[- ]1\.0/, s.id)
      if (['tissue-skeletal-muscle', 'cell-cytotrophoblast-human', 'cell-ventricular-315', 'cell-hepatocyte-lean-6461', 'organelle-macrophage-human', 'cell-ctl-mouse', 'cell-pyramidal-neuron-human', 'cell-neuron-h01-human', 'cell-chondrocyte-sibole', 'cell-at2-pneumocyte-human', 'tissue-alveolar-human-hpcls', 'cell-cochlear-ihc-mouse', 'tissue-cochlea-ihc-sgn-mouse', 'organelle-human-pyramidal-mito'].includes(s.id)) {
        assert.equal(json.scenes?.[0]?.extras?.unit, 'micrometre', `${s.id}: physical EM GLB must declare scenes[0].extras.unit='micrometre'`)
      }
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

gagal('tes-klinis-nyata-dan-kode-hanya-dari-tabel-bersama', () => {
  const kode = new Set(UKURAN.map((u) => u.loinc).filter(Boolean))
  assert.deepEqual(clinicalTests('tissue-liver').map((t) => t.loinc), ['1742-6', '1920-8', '6768-6', '1751-7'])
  assert.deepEqual(clinicalTests('insulin').map((t) => t.labId), ['gdp', 'hba1c'])
  // Hemoglobin total tidak punya kode di tabel bersama: tampil tanpa kode, bukan dengan kode karangan.
  assert.equal(clinicalTests('hemoglobin')[0].loinc, undefined)
  for (const id of Object.keys(SPECIMENS)) {
    for (const t of clinicalTests(id)) {
      assert.ok(t.name && t.unit && t.why, `${id}: ${t.labId}`)
      if (t.loinc) assert.ok(kode.has(t.loinc), `${id}: ${t.loinc}`)
    }
  }
  // Spesimen tanpa tes rutin dinyatakan kosong, tidak ditebak.
  for (const id of ['mitochondrion', 'actin', 'dna']) assert.equal(clinicalTests(id).length, 0, id)
})

const { build } = await import('esbuild')
const out = await build({
  stdin: { contents: "export { BodyExposureAtlasHome } from './src/domains/body-exposure/ui/BodyExposureAtlasHome.tsx'; export { ScaleSource } from './src/domains/body-exposure/ui/atlas-stage/ScaleLadder.tsx'", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, write: false, format: 'esm', platform: 'node', jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], loader: { '.css': 'empty' }, logLevel: 'silent',
})
mkdirSync('node_modules/.cache', { recursive: true })
writeFileSync('node_modules/.cache/scale-ladder.uji.mjs', out.outputFiles[0].text)
const { BodyExposureAtlasHome, ScaleSource } = await import(pathToFileURL(resolve('node_modules/.cache/scale-ladder.uji.mjs')).href)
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

gagal('kartu-spesimen-menaruh-nilai-pasien-di-samping-tesnya', () => {
  const nilai = (id: string) => id === 'sgpt' ? { value: 41, unit: 'U/L', recordedAt: '2026-10-02T00:00:00.000Z', reviewed: false } : null
  const html = renderToStaticMarkup(createElement(ScaleSource, { specimen: SPECIMENS['tissue-liver'], atomStyle: 'element', latestLab: nilai }))
  assert.match(html, /LOINC 1742-6/)
  assert.match(html, /Yours: 41 U\/L · 2026-10-02 · not yet reviewed/)
  assert.match(html, /No entry of yours yet/)
  const kosong = renderToStaticMarkup(createElement(ScaleSource, { specimen: SPECIMENS.dna, atomStyle: 'element' }))
  assert.match(kosong, /No routine blood test measures this directly/)
})

console.log('scale-ladder: OK')
