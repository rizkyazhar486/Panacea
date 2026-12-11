// Tulis public/bodyexposure/ontology.<tag>.json untuk satu tubuh, dari salah satu sumber:
//   tabel crosswalk HuBMAP/HRA (CSV: node_name,OntologyID,label), dicocokkan lewat nama sumber persis
//     node bodyexposure/pipeline/publish_ontology_crosswalk.mjs --csv ~/Downloads/crosswalkfemale.csv --body HUMAN.ADULT.FEMALE
//   label Uberon human view, untuk tubuh tanpa tabel crosswalk (mis. atlas saraf MNI152)
//     node bodyexposure/pipeline/publish_ontology_crosswalk.mjs --obo path/to/human-view.obo --body ATLAS.NERVOUS.MNI152
// Berkas sumber tidak disalin ke repo; hash SHA-256 dicatat supaya hasilnya dapat direproduksi dari berkas yang sama.
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import { buildCrosswalk, buildLabelCrosswalk } from '../../src/domains/body-exposure/engine/ontologyCrosswalk.ts'
import { parseUberonObo } from '../../src/domains/body-exposure/engine/uberonObo.ts'

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const home = (p) => p?.replace(/^~/, os.homedir())
const csvPath = home(arg('--csv')), oboPath = home(arg('--obo')), bodyId = arg('--body')
if (!(csvPath || oboPath) || !bodyId) { console.error('usage: (--csv <file> | --obo <human-view.obo>) --body <body id>'); process.exit(2) }

// Struktur yang sengaja tidak dicocokkan lewat nama, dengan alasannya (ikut tertulis di berkas terbit).
const LABEL_EXCLUSIONS = {
  'ATLAS.NERVOUS.MNI152': [
    { rawName: /^cerebellar-lobule-.*-fs-[lr]$/, reason: 'FastSurfer hemispheric lobule. A bare name such as "lobule V" is an EXACT synonym of the vermis lobule (UBERON:0004079), so a name match would give it the wrong id.' },
  ],
}

function parseCsv(text) {  // CSV sederhana dengan tanda kutip ganda
  const rows = []; let row = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}

const structures = JSON.parse(await readFile('bodyexposure/manifest/structures.json', 'utf8')).structures
const tag = bodyId.replace('HUMAN.', '').replaceAll('.', '_').toLowerCase()
let out
if (csvPath) {
  const buf = await readFile(csvPath)
  const [head, ...body] = parseCsv(buf.toString('utf8'))
  const col = (n) => head.indexOf(n)
  if ([col('node_name'), col('OntologyID'), col('label')].includes(-1)) throw new Error('CSV needs the columns node_name, OntologyID, label')
  const rows = body.map((r) => ({ node_name: r[col('node_name')] ?? '', OntologyID: r[col('OntologyID')] ?? '', label: r[col('label')] ?? '' }))
  const res = buildCrosswalk(rows, structures, bodyId)
  out = {
    schema: 1, body_id: bodyId,
    source: 'HuBMAP / Human Reference Atlas ASCT+B 3D model crosswalk (node name to Uberon/FMA id)',
    licence_note: 'Identifiers and labels only. The licence of the crosswalk table was not confirmed from a machine-readable source; attribute to HuBMAP / HRA.',
    csv: { file: csvPath.split('/').pop(), sha256: createHash('sha256').update(buf).digest('hex'), rows: rows.length },
    matched_structures: Object.keys(res.map).length, structures_total: res.structures_total,
    rejected: res.rejected, unmatched_rows: res.unmatched_rows.length, map: res.map,
  }
  console.log(`${res.rejected.length} rows rejected, ${res.unmatched_rows.length} rows without a structure`)
} else {
  const text = await readFile(oboPath, 'utf8')
  const release = parseUberonObo(text)
  const version = /^data-version: (.+)$/m.exec(release.header)?.[1]
  const license = /^property_value: dcterms-license (\S+)$/m.exec(release.header)?.[1]
  if (!version || !license) throw new Error('OBO header is missing data-version or license')
  const exclusions = LABEL_EXCLUSIONS[bodyId] ?? []
  const res = buildLabelCrosswalk(structures, release, bodyId, exclusions)
  out = {
    schema: 1, body_id: bodyId,
    source: 'Uberon human view, exact label or EXACT synonym',
    source_url: 'http://purl.obolibrary.org/obo/uberon/subsets/human-view.obo',
    release: version, license,
    obo: { file: oboPath.split('/').pop(), sha256: createHash('sha256').update(text).digest('hex') },
    method: 'A structure gets an id only when its atlas name, without side and dataset qualifiers, equals the label or an EXACT synonym of exactly one Uberon term attested in humans (FMA cross-reference or HRA subset). The atlas group is checked against the term\'s is_a/part_of ancestors; a mismatch is flagged, not corrected.',
    exclusions: exclusions.map((e) => ({ raw_name: e.rawName.source, reason: e.reason })),
    matched_structures: Object.keys(res.map).length, structures_total: res.structures_total,
    map: res.map, unmapped: res.unmapped,
  }
  const outside = Object.values(res.map).filter((e) => e.outside_group).length
  console.log(`release ${version}; ${outside} mapped structures sit outside their atlas group in Uberon`)
}
await writeFile(`public/bodyexposure/ontology.${tag}.json`, JSON.stringify(out) + '\n')
console.log(`ONTOLOGY ${bodyId}: ${out.matched_structures}/${out.structures_total} structures mapped`)
