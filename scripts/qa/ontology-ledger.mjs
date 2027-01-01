// Gerbang ledger istilah ontologi — offline dan deterministik. Pasangan dari citation-ledger.mjs.
//
// Kenapa ada: graf konsep hanya memeriksa BENTUK id ontologi ("format-checked only; not live-resolved"). Pencocokan
// dengan rilis resmi (Desember 2026) menemukan id yang bentuknya sah tetapi menunjuk ke hal lain: "slit diaphragm"
// podosit memakai id kompleks perbaikan DNA MutSalpha, "external abdominal oblique" memakai id lobus kuadratus hati.
//
// Tiga lapis:
//   1. cakupan — setiap id UBERON / CL / GO di src/, server/src/ dan app/ harus ada di ledger;
//   2. hidup   — istilah yang sudah ditarik (obsolete) oleh ontologinya ditolak;
//   3. ikatan  — teks di dekat id harus menyebut nama resmi atau sinonim EXACT istilah itu. Pemakaian yang disengaja
//                tetapi tidak menyebut nama itu dicatat di `accepted` beserta alasannya.
// Isi ledger dibuat scripts/bangun/ambil-istilah-ontologi.mjs dari berkas ontologi resmi, tidak ditulis tangan;
// CI mengunduh berkas yang sama (commit + sha256 terkunci) dan membandingkannya ulang.
// Batas yang jujur: ikatan memeriksa kata, bukan kebenaran hubungan biologisnya. FMA, CHEBI, HGNC belum tercakup.

import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fold } from './citation-ledger.mjs'

export const LEDGER_PATH = 'governance/ONTOLOGY_TERM_LEDGER.json'
export const PREFIXES = Object.freeze(['CL', 'GO', 'UBERON'])
/** exact: id-nya tepat tetapi teks menyebutnya dengan kata lain; broad: istilah resminya lebih luas; close: hanya dekat maknanya. */
export const MATCHES = Object.freeze(['exact', 'broad', 'close'])
const SCANNED = ['src', 'server/src', 'app']
/** Data turunan Uberon yang punya generator dan uji sendiri; membacanya ulang di sini hanya menggandakan pemeriksaan. */
const DERIVED = new Set(['src/domains/body-exposure/data/uberonAnatomyRelations.json'])

// Satu id, atau singkatan "CL:0000100/0000188" yang memakai awalan yang sama untuk angka berikutnya.
const TERM = /\b(CL|GO|UBERON):(\d{7}(?:\/\d{7})*)(?!\d)/g

/** Semua id pada satu baris beserta label dalam kurung tepat sesudahnya, bila ada: "CL:0000653 (Podocyte)". */
export function termsOnLine(line) {
  if (typeof line !== 'string') return []
  const out = []
  for (const m of line.matchAll(TERM)) {
    const label = /^\s*\(([^)]+)\)/.exec(line.slice(m.index + m[0].length))?.[1] ?? null
    const numbers = m[2].split('/')
    for (const number of numbers) out.push({ id: `${m[1]}:${number}`, label: numbers.length === 1 ? label : null })
  }
  return out
}

// Kata yang muncul di terlalu banyak nama istilah untuk membuktikan kecocokan.
const GENERIC = new Set('cell cells tissue system organ structure region part body the and for with from into type process'.split(' '))
const singular = (word) => (word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word)
const words = (text) => (fold(text).match(/[a-z0-9]+/g) ?? []).map(singular)
const distinctive = (text) => [...new Set(words(text).filter((word) => word.length >= 3 && !GENERIC.has(word)))]

/**
 * Apakah teks menyebut istilah ini? Lolos bila semua kata bermakna dari nama resmi atau salah satu sinonim EXACT
 * hadir. Nama yang seluruhnya kata umum ("cell", "organ") harus hadir utuh.
 */
export function mentions(term, text) {
  const present = new Set(words(text))
  return [term.name, ...(term.synonyms ?? [])].some((name) => {
    const needed = distinctive(name)
    const required = needed.length > 0 ? needed : words(name)
    return required.length > 0 && required.every((word) => present.has(word))
  })
}

const filled = (value) => typeof value === 'string' && value.trim().length > 0

/** Bentuk ledger: sumber terkunci untuk setiap awalan, istilah terurut dan unik, pengecualian beralasan. */
export function validateLedger(ledger) {
  const violations = []
  const fail = (rule, message) => violations.push({ rule, message: `ontology-ledger: ${rule}: ${message}` })
  if (ledger?.schemaVersion !== 1 || !Array.isArray(ledger.terms) || !Array.isArray(ledger.accepted) || typeof ledger.sources !== 'object') {
    fail('ledger-skema', 'ledger needs schemaVersion 1, sources, terms and accepted')
    return violations
  }
  for (const prefix of PREFIXES) {
    const s = ledger.sources?.[prefix]
    if (!s || !/^[0-9a-f]{40}$/.test(s.commit ?? '') || !/^[0-9a-f]{64}$/.test(s.sha256 ?? '') || !/^https:\/\//.test(s.repository ?? '') || !filled(s.path) || !filled(s.license) || !filled(s.sourceId)) {
      fail('sumber-tidak-terkunci', `${prefix} needs sourceId, repository, path, a full commit, a sha256 and a license`)
    }
  }
  let previous = ''
  const known = new Set()
  for (const term of ledger.terms) {
    if (!/^(CL|GO|UBERON):\d{7}$/.test(term?.id ?? '') || !filled(term.name) || !Array.isArray(term.synonyms)) fail('istilah-tidak-lengkap', JSON.stringify(term?.id))
    if (term.id <= previous) fail('istilah-urutan', `${term.id} is a duplicate or out of order`)
    previous = term.id
    known.add(term.id)
  }
  for (const a of ledger.accepted) {
    if (!known.has(a?.id) || !filled(a.path) || !MATCHES.includes(a.match) || !filled(a.usedFor) || !filled(a.reason)) {
      fail('pengecualian-tidak-lengkap', `${a?.id} in ${a?.path} needs a listed id, path, usedFor, match (${MATCHES.join('|')}) and reason`)
    }
  }
  return violations
}

/**
 * Baris sekitar yang dibaca bila baris id sendiri tidak menyebut istilahnya: objek literal bertingkat menaruh nama
 * di atas id dan rinciannya di bawah. Lebih lebar berarti lebih longgar; uji mengunci bahwa salah-pasang yang
 * pernah ada di main tetap tertangkap pada lebar ini.
 */
export const CONTEXT_BEFORE = 6
export const CONTEXT_AFTER = 8

export function auditTerms({ sources, ledger }) {
  const violations = []
  const fail = (rule, message, id) => violations.push({ rule, id, message: `ontology-ledger: ${rule}: ${message}` })
  const byId = new Map(ledger.terms.map((term) => [term.id, term]))
  const accepted = new Map(ledger.accepted.map((a) => [`${a.id}@${a.path}`, a]))
  const needed = new Set()
  const used = new Set()
  let occurrences = 0
  for (const { path, text } of sources) {
    if (DERIVED.has(path)) continue
    const lines = text.split('\n')
    const inFile = new Map()
    lines.forEach((line, i) => {
      for (const { id, label } of termsOnLine(line)) {
        occurrences += 1
        used.add(id)
        const term = byId.get(id)
        if (!term) { fail('istilah-tidak-terdaftar', `${path}:${i + 1} uses ${id}, which is not in the ledger — add it with scripts/bangun/ambil-istilah-ontologi.mjs`, id); continue }
        if (term.obsolete) { fail('istilah-ditarik', `${path}:${i + 1} uses ${id} "${term.name}", withdrawn by its ontology${term.replacedBy ? `; it names ${term.replacedBy} instead` : ''}`, id); continue }
        // Label dalam kurung adalah klaim langsung tentang id ini, jadi hanya label itu yang dinilai.
        const bound = label !== null ? mentions(term, label) : mentions(term, line) || mentions(term, lines.slice(Math.max(0, i - CONTEXT_BEFORE), i + CONTEXT_AFTER + 1).join('\n'))
        const seen = inFile.get(id) ?? { term, line: i + 1, bound: false, contradicted: null }
        if (bound) seen.bound = true
        else if (label !== null) seen.contradicted ??= { line: i + 1, label }
        inFile.set(id, seen)
      }
    })
    for (const [id, { term, line, bound, contradicted }] of inFile) {
      if (bound && !contradicted) continue
      const key = `${id}@${path}`
      if (accepted.has(key)) { needed.add(key); continue }
      const at = contradicted ? `${path}:${contradicted.line} labels ${id} "${contradicted.label}"` : `${path}:${line} uses ${id}`
      fail('istilah-tidak-cocok', `${at}, but its ontology calls it "${term.name}"`, id)
    }
  }
  for (const key of accepted.keys()) if (!needed.has(key)) fail('pengecualian-basi', `${key} is in accepted but its text already names the term, or the use is gone`, key.split('@')[0])
  for (const id of byId.keys()) if (!used.has(id)) fail('istilah-yatim', `${id} is in the ledger but nothing uses it`, id)
  return { violations, occurrences, used: [...used].sort() }
}

/** Baca berkas sumber (boundary I/O; fungsi di atas murni). */
export function readSources(root) {
  const out = []
  const walk = (dir) => {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.name === 'node_modules') continue
      const full = join(dir, item.name)
      if (item.isDirectory()) walk(full)
      else if (/\.(ts|tsx|mts|mjs|js|json)$/.test(item.name)) out.push({ path: relative(root, full).split(sep).join('/'), text: readFileSync(full, 'utf8') })
    }
  }
  for (const dir of SCANNED) walk(join(root, dir))
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

export const readLedger = (root) => JSON.parse(readFileSync(join(root, LEDGER_PATH), 'utf8'))

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const ledger = readLedger(root)
  const result = auditTerms({ sources: readSources(root), ledger })
  const violations = [...validateLedger(ledger), ...result.violations]
  for (const v of violations) console.error(v.message)
  console.log(`ontology-ledger: ${ledger.terms.length} terms, ${result.occurrences} uses read, ${ledger.accepted.length} reviewed exceptions, ${violations.length} violations`)
  process.exit(violations.length > 0 ? 1 : 0)
}
