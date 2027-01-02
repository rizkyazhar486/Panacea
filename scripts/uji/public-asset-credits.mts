// D8: Public page is an accessible inventory, not a fabricated licence approval.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
const page = readFileSync('public/asset-credits.html', 'utf8')
const body = readFileSync('public/bodyexposure/provenance.html', 'utf8')
const fetalBase = 'https://gin.g-node.org/kcl_cdb/fetal_body_mri_atlas/src/74f11a186c709078d712bb2fd827bfa2b36e3407/'
const fetalEvidence = [fetalBase + 'README.md', fetalBase + 'LICENSE']
function inspect(p: string) {
  const required = [
    '<html lang="en">', '<main>', '<h1>Asset sources and licensing</h1>',
    'bodyexposure/provenance.html', 'bodyexposure/software-notices.html', 'organs/CREDITS.txt',
    'media/ASSET_SOURCES.md', 'images/ASSET_SOURCES.md',
    'logo-mark.png', 'tutorial-video.mp4',
    'https://www.icrp.org/page.asp?id=5',
    'https://github.com/tokotype/PlusJakartaSans/blob/master/OFL.txt',
    'not proof of redistribution rights',
    'not a blanket licence', ...fetalEvidence,
  ]
  return required.filter(v => !p.includes(v))
}
assert.deepEqual(inspect(page), [], 'The public credit page must attribute sources and disclose unverified rights')
for (const path of [
  'public/bodyexposure/provenance.html',
  'public/bodyexposure/software-notices.html',
  'public/organs/CREDITS.txt',
  'public/media/ASSET_SOURCES.md',
  'public/images/ASSET_SOURCES.md',
]) assert.ok(existsSync(path), `The credited file must actually exist: ${path}`)
assert.ok(body.includes('href="../asset-credits.html"'), 'Body Exposure must link the global credits')
// The directly linked anatomy page and its source credits must disclose the
// same unresolved rights as the global inventory, beside each affected group.
const credits = readFileSync('public/bodyexposure/CREDITS.txt', 'utf8')
function inspectRights(text: string) {
  const failures: string[] = []
  for (const group of ['pediatric_*', 'icrp_adult_*', 'fetus.*']) {
    const section = text.split(group + ' ')[1]?.split('\n\n')[0] ?? ''
    if (group === 'fetus.*') {
      if (!section.includes('CC0 1.0') || fetalEvidence.some(url => !section.includes(url)) || /upstream dataset licence unverified/.test(section)) failures.push(group)
    } else if (!section.includes('rightsholder permission for derivatives and redistribution remains unverified') || /redistribution[\s\S]*?cleared/i.test(section)) failures.push(group)
  }
  return failures
}
for (const [name, text] of [['source credits', credits], ['public anatomy page', body]]) {
  assert.deepEqual(inspectRights(text), [], `${name}: unresolved rights must not be presented as cleared`)
  for (const group of ['pediatric_*', 'icrp_adult_*', 'fetus.*']) {
    assert.ok(inspectRights(text.replace(group + ' ', 'missing-group ')).includes(group), `Missing ${group} disclosure must fail`)
  }
  for (const url of fetalEvidence) {
    assert.ok(inspectRights(text.replace(url, '')).includes('fetus.*'), 'Missing pinned fetal licence evidence must fail')
    assert.ok(inspectRights(text.replace(url, url.replace('fetal_body_mri_atlas', 'different_dataset'))).includes('fetus.*'), 'A different dataset cannot clear this fetal atlas')
  }
  assert.ok(inspectRights(text.replace('rightsholder permission for derivatives and redistribution remains unverified', 'Redistribution in Panacea cleared by the project owner')).includes('pediatric_*'), 'Internal owner approval must not become a rightsholder grant')
}
for (const text of [body, readFileSync('bodyexposure/PROVENANCE.md', 'utf8')]) {
  assert.doesNotMatch(text, /redistribution cleared by owner|owner cleared redistribution|clearance of ICRP-derived meshes/i, 'Detailed provenance must not contradict the unresolved rightsholder permission')
  for (const url of fetalEvidence) assert.ok(text.includes(url), 'Verified fetal provenance must link the pinned upstream README and LICENSE')
}
for (const path of [
  'public/bodyexposure/dataset-inspection/fetal-parcels/PROVENANCE.md',
  'public/bodyexposure/dataset-inspection/fetal-parcels/mri/PROVENANCE.md',
]) {
  const provenance = readFileSync(path, 'utf8')
  for (const url of fetalEvidence) assert.ok(provenance.includes(url), path + ': pinned dataset licence evidence required')
  assert.doesNotMatch(provenance, /not re-verified|not reverified|not verified/i, path + ': stale licence uncertainty must be removed')
}
for (const removed of [...fetalEvidence, 'logo-mark.png', 'bodyexposure/software-notices.html', 'https://www.icrp.org/page.asp?id=5', 'not a blanket licence']) {
  assert.ok(inspect(page.replace(removed, '')).includes(removed), `Negative control detects omitted ${removed}`)
}
const CREDIT_FILE_RE = /^(credits?|provenance|licen[cs]es?|notice|asset[-_]sources?)(\.|$)/i
function discoverCreditFiles(rootDir: string): string[] {
  const found: string[] = []
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (CREDIT_FILE_RE.test(entry.name)) {
        found.push(relative(rootDir, full).split(sep).join('/'))
      }
    }
  }
  walk(rootDir)
  return found.sort()
}
function missingCreditLinks(p: string, creditFiles: readonly string[]): string[] {
  return creditFiles.filter((rel) => !p.includes(`href="./${rel}"`))
}
const discoveredCredits = discoverCreditFiles('public')
assert.ok(discoveredCredits.length >= 21, `Expected all published credit/provenance/license files, found ${discoveredCredits.length}`)
assert.deepEqual(missingCreditLinks(page, discoveredCredits), [], 'Every published credit/provenance/license file under public/ must be linked from public/asset-credits.html')
for (const rel of discoveredCredits) {
  assert.ok(existsSync(join('public', rel)), `Discovered credit file must exist: public/${rel}`)
}
for (const rel of discoveredCredits) {
  assert.deepEqual(
    missingCreditLinks(page.replace(`href="./${rel}"`, ''), [rel]),
    [rel],
    `Negative control detects omitted link for ${rel}`,
  )
}
assert.deepEqual(
  missingCreditLinks(page, ['synthetic/UNLINKED_CREDITS.txt']),
  ['synthetic/UNLINKED_CREDITS.txt'],
  'Negative control detects a newly added unlinked credit file',
)
function inspectExternalMediaDisclosure(p: string): string[] {
  const required = [
    'd8j0ntlcm91z4.cloudfront.net',
    'outside <code>public/</code>',
    'not independently verified by this repository',
  ]
  const issues = required.filter((v) => !p.includes(v))
  const para = p.match(/<p>(?:(?!<\/p>)[\s\S])*?cloudfront\.net(?:(?!<\/p>)[\s\S])*?<\/p>/i)?.[0] ?? ''
  if (/(?:cleared|verified\s+licence|licensed\s+for\s+redistribution)/i.test(para)) {
    issues.push('false-clearance:cloudfront')
  }
  return issues
}
assert.deepEqual(
  inspectExternalMediaDisclosure(page),
  [],
  'External CloudFront instructional media must be disclosed as outside public/ and unverified',
)
assert.ok(
  inspectExternalMediaDisclosure(page.replace('d8j0ntlcm91z4.cloudfront.net', '')).includes('d8j0ntlcm91z4.cloudfront.net'),
  'Negative control detects removed CloudFront external media disclosure',
)
assert.ok(
  inspectExternalMediaDisclosure(page.replace('not independently verified by this repository', 'verified licence')).includes('false-clearance:cloudfront'),
  'Negative control rejects false clearance claim on external CloudFront media',
)
// Content-to-license correspondence: prove linked files actually name the expected source and license terms (not just exist / HTTP 200).
const CORRESPONDENCE: readonly [string, readonly string[]][] = [
  ['public/anatomy/CREDITS.txt', ['Z-Anatomy', 'CC BY-SA 4.0', 'BodyParts3D', 'CC BY-SA 2.1']],
  ['public/atlas/CREDITS.txt', ['BodyParts3D 4.0', 'CC BY 4.0', 'MIT']],
  ['public/cardio/CREDITS.txt', ['BodyParts3D 4.0', 'CC BY 4.0']],
  ['public/organs-atlas/CREDITS.txt', ['BodyParts3D 4.0', 'CC BY 4.0']],
  ['public/home/CREDITS.txt', ['Z-Anatomy', 'CC BY-SA 4.0']],
  ['public/landing/CREDITS.txt', ['Z-Anatomy', 'CC BY-SA 4.0']],
  ['public/scale/CREDITS.txt', ['OpenOrganelle', 'CC BY 4.0', 'RCSB PDB', 'CC0 1.0', 'PubChem']],
  ['public/struktur/CREDITS.txt', ['wwPDB', 'CC0 1.0', 'AlphaFold', 'CC BY 4.0']],
  ['public/molecules/CREDITS.txt', ['RDKit', 'BSD-3-Clause', 'PubChem', 'Public Domain']],
  ['public/molekul/PROVENANCE.json', ['1UBI', 'CC0 1.0', 'ProDy']],
  ['public/edukasi/koroner/PROVENANCE.txt', ['libqrencode', 'original Indonesian prose']],
  ['public/prometheus/arena/PROVENANCE.md', ['first-party', 'SVG']],
  ['public/vendor/molstar/LICENSE', ['MIT License', 'Mol*']],
  ['public/vendor/rdkit/LICENSE', ['BSD 3-Clause', 'Rational Discovery']],
]
function checkCorrespondence(pairs: readonly [string, readonly string[]][], read: (p: string) => string): string[] {
  const missing: string[] = []
  for (const [file, terms] of pairs) {
    const content = read(file)
    for (const term of terms) {
      if (!content.includes(term)) missing.push(`${file}:${term}`)
    }
  }
  return missing
}
const readFileText = (rel: string) => readFileSync(rel, 'utf8')
assert.deepEqual(checkCorrespondence(CORRESPONDENCE, readFileText), [], 'Every linked notice file must match its stated source and license')
assert.deepEqual(
  checkCorrespondence([['public/vendor/rdkit/LICENSE', ['BSD 3-Clause']]], () => 'wrong license text'),
  ['public/vendor/rdkit/LICENSE:BSD 3-Clause'],
  'Negative control detects license-content mismatch',
)
console.log(`D8 public asset credits: ${discoveredCredits.length} published credit/provenance/license files linked, content-to-license verified, external media disclosed, accessible markup, legal boundaries and negative controls pass`)

