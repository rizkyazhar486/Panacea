import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { pathToFileURL } from 'node:url'

const families = 'CORE EMR CDSS BODY TWIN SIM NEURO ROBOT DEVICE INTEROP HOSP UX PERF SEC PRIV DATA AI BIZ OPS'.split(' ')

export function verifyTrace(requirements, designs, matrix, pathExists) {
  const errors = []
  const collect = (source, pattern, label) => {
    const ids = new Set()
    for (const match of source.matchAll(pattern)) {
      if (ids.has(match[1])) errors.push('Duplicate ' + label + ' ' + match[1])
      ids.add(match[1])
    }
    return ids
  }
  const reqs = collect(requirements, /^## REQ-([A-Z]+-\d{3})$/gm, 'requirement')
  const specs = collect(designs, /^## DES-([A-Z]+-\d{3})$/gm, 'design')
  const lines = matrix.split('\n')
  const dispositionColumn = lines.find(line => line.startsWith('| Requirement |'))
    ?.split('|').findIndex(column => column.trim() === 'Runtime / acceptance')
  const rows = collect(matrix, /^\| <a id="[^"]+"><\/a>\[REQ-([A-Z]+-\d{3})\]/gm, 'row')
  for (const family of families) {
    if (![...reqs].some(id => id.startsWith(family + '-'))) errors.push('Missing family ' + family)
  }
  for (const id of new Set([...reqs, ...specs, ...rows])) {
    if (!reqs.has(id) || !specs.has(id) || !rows.has(id)) errors.push('Incomplete trace ' + id)
    const anchor = id.toLowerCase()
    const row = lines.find(line => line.startsWith('| <a id="req-' + anchor + '"'))
    if (!row?.includes('(DESIGN.md#des-' + anchor + ')') || !row.includes('(REQUIREMENTS.md#req-' + anchor + ')')) errors.push('Wrong links ' + id)
    const refs = [...(row || '').matchAll(/\]\(([^)#]+)\)/g)].map(match => match[1])
    const disposition = row?.split('|')[dispositionColumn]?.trim()
    if (!['GO', 'CONDITIONAL GO', 'NO-GO', 'BLOCKED', 'UNKNOWN', 'RESEARCH ONLY', 'NOT APPLICABLE'].includes(disposition)) errors.push('Invalid disposition ' + id)
    if (refs.length !== 2 || refs.some(path => path.includes('..') || path.startsWith('/') || !pathExists(path))) errors.push('Invalid implementation or test path ' + id)
  }
  return errors
}

export function verifyInstructions(documents, pathExists) {
  const errors = []
  for (const [file, source] of documents) {
    for (const [, target] of source.matchAll(/\]\(([^ )#]+)(?:#[^ )]+)?\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue
      const path = normalize(join(dirname(file), target))
      if (target.startsWith('/') || path === '..' || path.startsWith('../') || !pathExists(path)) {
        errors.push('Broken local documentation link in ' + file + ': ' + target)
      }
    }
    if (file.startsWith('.claude/skills/')) {
      const metadata = source.match(/^---\n([\s\S]*?)\n---/)
      const name = metadata?.[1].match(/^name: ([a-z0-9-]+)$/m)?.[1]
      if (name !== dirname(file).split('/').at(-1) || !metadata?.[1].match(/^description: \S.+$/m)) {
        errors.push('Invalid skill metadata in ' + file)
      }
    }
  }
  return errors
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.cwd()
  const texts = ['REQUIREMENTS.md', 'DESIGN.md', 'REQUIREMENTS_AND_DESIGN.md'].map(file => readFileSync(join(root, file), 'utf8'))
  const pathExists = file => existsSync(join(root, file))
  const docs = ['HIGH_LEVEL.md', 'REQUIREMENTS.md', 'DESIGN.md', 'REQUIREMENTS_AND_DESIGN.md',
    'ACCEPTANCE.md', 'SAFETY.md', 'ROADMAP.md', 'STATE.md', 'SKILL.md']
  const skills = readFileSync(join(root, 'SKILL.md'), 'utf8')
  const skillPaths = [...skills.matchAll(/\]\((\.claude\/skills\/panacea-[a-z0-9-]+\/SKILL.md)\)/g)]
    .map(match => match[1])
  const documents = [...new Set([...docs, ...skillPaths])].filter(file => docs.includes(file) ||
    readFileSync(join(root, file), 'utf8').includes('[execution contract](../../../SKILL.md)'))
  const errors = [
    ...verifyTrace(...texts, pathExists),
    ...verifyInstructions(documents.map(file => [file, readFileSync(join(root, file), 'utf8')]), pathExists),
  ]
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exitCode = 1
  } else console.log('Requirements, designs and verification paths agree.')
}
