// T-EXP-02 — Executable Kernel-Reuse Silo Audit (read-only, deterministic).
// Scans src/pages, src/domains, src/components, and src/lib for direct browser storage access
// (localStorage, sessionStorage, indexedDB) outside canonical adapters so siloed person/patient
// state is visible and converges toward the canonical kernel instead of multiplying.
import fs from 'node:fs'
import path from 'node:path'

const SCAN_ROOTS = ['src/domains', 'src/pages', 'src/components', 'src/lib']
const CODE_EXT = /\.(?:[cm]?[jt]sx?)$/
const STORAGE_PATTERN = /\b(localStorage|sessionStorage|indexedDB)\s*(?:\.|\?\.)/g

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else if (entry.isFile() && CODE_EXT.test(entry.name) && !/\.(?:test|uji)\./.test(entry.name)) out.push(full)
  }
  return out
}

function classifyLayer(relPath) {
  const norm = relPath.replace(/\\/g, '/')
  if (/^src\/domains\/[^/]+\/adapters?\//.test(norm)) return 'adapter'
  if (/^src\/domains\/[^/]+\/(?:engine|model)\//.test(norm)) return 'engine-or-model'
  if (/^src\/pages\//.test(norm) || /^src\/components\//.test(norm) || /^src\/domains\/[^/]+\/ui\//.test(norm)) return 'ui-or-page'
  if (/^src\/lib\//.test(norm)) return 'lib-legacy'
  return 'other'
}

export function stripLineAndBlockComments(source) {
  // Simple comment stripper preserving line numbers so findings never match prose comments.
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1')
}

export function auditKernelReuse(rootDir = process.cwd()) {
  const findings = []
  const countsByLayer = {
    adapter: 0,
    'engine-or-model': 0,
    'ui-or-page': 0,
    'lib-legacy': 0,
    other: 0,
  }
  const countsByApi = {
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: 0,
  }

  for (const relRoot of SCAN_ROOTS) {
    const files = walkFiles(path.join(rootDir, relRoot))
    for (const filePath of files) {
      const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/')
      const raw = fs.readFileSync(filePath, 'utf8')
      const cleaned = stripLineAndBlockComments(raw)
      const lines = cleaned.split('\n')
      const apis = new Set()
      const hitLines = []

      for (let i = 0; i < lines.length; i += 1) {
        STORAGE_PATTERN.lastIndex = 0
        let match
        while ((match = STORAGE_PATTERN.exec(lines[i])) !== null) {
          apis.add(match[1])
          countsByApi[match[1]] += 1
          hitLines.push(i + 1)
        }
      }

      if (apis.size > 0) {
        const layer = classifyLayer(relPath)
        countsByLayer[layer] += 1
        findings.push({
          file: relPath,
          layer,
          apis: [...apis].sort(),
          occurrences: hitLines.length,
          lines: [...new Set(hitLines)],
        })
      }
    }
  }

  findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
  const engineOrModelSilos = findings.filter((f) => f.layer === 'engine-or-model')
  const uiOrPageSilos = findings.filter((f) => f.layer === 'ui-or-page')

  return Object.freeze({
    schemaVersion: 'KERNEL_REUSE_AUDIT_V1',
    totalFilesWithDirectStorage: findings.length,
    countsByLayer: Object.freeze(countsByLayer),
    countsByApi: Object.freeze(countsByApi),
    engineOrModelSiloCount: engineOrModelSilos.length,
    uiOrPageSiloCount: uiOrPageSilos.length,
    findings: Object.freeze(findings),
  })
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = auditKernelReuse(process.cwd())
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  } else {
    process.stdout.write(
      `Kernel-reuse audit: ${report.totalFilesWithDirectStorage} files with direct browser storage ` +
      `(adapter=${report.countsByLayer.adapter}, engine-or-model=${report.countsByLayer['engine-or-model']}, ` +
      `ui-or-page=${report.countsByLayer['ui-or-page']}, lib-legacy=${report.countsByLayer['lib-legacy']})\n` +
      `APIs: localStorage=${report.countsByApi.localStorage}, sessionStorage=${report.countsByApi.sessionStorage}, indexedDB=${report.countsByApi.indexedDB}\n`
    )
    if (report.engineOrModelSiloCount > 0) {
      process.stdout.write('Engine/model layer silos (highest priority to move to adapters/):\n')
      for (const f of report.findings.filter((x) => x.layer === 'engine-or-model')) {
        process.stdout.write(`  - ${f.file} [${f.apis.join(', ')}] lines ${f.lines.join(',')}\n`)
      }
    }
    process.stdout.write('Top 10 UI/page direct storage files (convergence queue):\n')
    for (const f of report.findings.filter((x) => x.layer === 'ui-or-page').sort((a, b) => b.occurrences - a.occurrences).slice(0, 10)) {
      process.stdout.write(`  - ${f.file} (${f.occurrences} hits: ${f.apis.join(', ')})\n`)
    }
  }
}
