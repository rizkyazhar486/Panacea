// Menulis governance/ONTOLOGY_TERM_LEDGER.json dari berkas ontologi resmi: nama, sinonim EXACT dan status ditarik
// untuk setiap id UBERON / CL / GO yang dipakai kode. Tidak ada nama istilah yang ditulis tangan.
//
// Perbarui (klon resmi lokal; commit dan sha256 ikut dicatat):
//   node scripts/bangun/ambil-istilah-ontologi.mjs --uberon <klon uberon> --cl <klon cell-ontology> --go <klon go-ontology>
// Periksa ulang terhadap sumber yang terkunci (dipakai CI; mengunduh ketiga berkas dari commit yang tercatat):
//   node scripts/bangun/ambil-istilah-ontologi.mjs --check
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditTerms, LEDGER_PATH, PREFIXES, readLedger, readSources } from '../qa/ontology-ledger.mjs'

const ORIGIN = {
  CL: { sourceId: 'cell-ontology', repository: 'https://github.com/obophenotype/cell-ontology', path: 'cl.obo', license: 'CC-BY-4.0' },
  GO: { sourceId: 'gene-ontology', repository: 'https://github.com/geneontology/go-ontology', path: 'src/ontology/go-edit.obo', license: 'CC-BY-4.0' },
  UBERON: { sourceId: 'uberon', repository: 'https://github.com/obophenotype/uberon', path: 'uberon.obo', license: 'CC-BY-3.0' },
}

/** Istilah milik satu awalan dari teks OBO. */
export function parseObo(text, prefix) {
  const terms = new Map()
  for (const block of text.split('\n[').slice(1)) {
    if (!block.startsWith('Term]')) continue
    const id = /^id: (\S+)$/m.exec(block)?.[1]
    if (!id?.startsWith(`${prefix}:`)) continue
    const obsolete = /^is_obsolete: true$/m.test(block)
    const replacedBy = /^replaced_by: (\S+)/m.exec(block)?.[1]
    terms.set(id, {
      id,
      name: /^name: (.+)$/m.exec(block)?.[1] ?? '',
      synonyms: [...block.matchAll(/^synonym: "((?:[^"\\]|\\.)*)" EXACT/gm)].map((m) => m[1].replaceAll('\\"', '"')).sort(),
      ...(obsolete ? { obsolete: true, ...(replacedBy ? { replacedBy } : {}) } : {}),
    })
  }
  return terms
}

export const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/** Istilah ledger untuk id yang diminta; id yang tidak ada di ontologinya adalah kesalahan, bukan baris kosong. */
export function termsFor(ids, texts) {
  const parsed = Object.fromEntries(PREFIXES.map((prefix) => [prefix, parseObo(texts[prefix], prefix)]))
  const missing = ids.filter((id) => !parsed[id.split(':')[0]].has(id))
  if (missing.length > 0) throw new Error(`not in the official ontology: ${missing.join(', ')}`)
  return ids.map((id) => parsed[id.split(':')[0]].get(id))
}

export const render = (ledger) => {
  const { terms, accepted, ...head } = ledger
  const rows = (list) => (list.length > 0 ? `[\n${list.map((row) => `    ${JSON.stringify(row)}`).join(',\n')}\n  ]` : '[]')
  return `${JSON.stringify(head, null, 2).slice(0, -2)},\n  "accepted": ${rows(accepted)},\n  "terms": ${rows(terms)}\n}\n`
}

async function download({ repository, commit, path }) {
  const url = `${repository.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/${commit}/${path}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.text()
}

async function main(argv) {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const ledger = readLedger(root)
  if (argv.includes('--check')) {
    const texts = {}
    for (const prefix of PREFIXES) {
      texts[prefix] = await download(ledger.sources[prefix])
      if (sha256(texts[prefix]) !== ledger.sources[prefix].sha256) throw new Error(`${prefix}: the pinned file does not have the recorded sha256`)
    }
    const official = termsFor(ledger.terms.map((term) => term.id), texts)
    const wrong = official.filter((term, i) => JSON.stringify(term) !== JSON.stringify(ledger.terms[i]))
    for (const term of wrong) console.error(`ontology-ledger: ${term.id} differs from its ontology, which says ${JSON.stringify(term)}`)
    console.log(`ontology-ledger: ${official.length} terms compared with the pinned official files, ${wrong.length} differ`)
    return wrong.length > 0 ? 1 : 0
  }
  const arg = (name) => argv[argv.indexOf(name) + 1]
  const dirs = { CL: arg('--cl'), GO: arg('--go'), UBERON: arg('--uberon') }
  const texts = {}
  for (const prefix of PREFIXES) {
    if (!argv.includes(`--${prefix.toLowerCase()}`)) throw new Error('usage: --uberon <clone> --cl <clone> --go <clone>, or --check')
    const { path } = ORIGIN[prefix]
    texts[prefix] = await readFile(join(dirs[prefix], path), 'utf8')
    const commit = execFileSync('git', ['-C', dirs[prefix], 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    ledger.sources[prefix] = { ...ORIGIN[prefix], commit, dataVersion: /^data-version: (\S+)$/m.exec(texts[prefix])?.[1] ?? null, sha256: sha256(texts[prefix]) }
  }
  const sources = readSources(root)
  const { used } = auditTerms({ sources, ledger: { ...ledger, terms: [], accepted: [] } })
  ledger.terms = termsFor(used, texts)
  await writeFile(join(root, LEDGER_PATH), render(ledger))
  console.log(`ontology-ledger: wrote ${ledger.terms.length} terms`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(await main(process.argv.slice(2)))
