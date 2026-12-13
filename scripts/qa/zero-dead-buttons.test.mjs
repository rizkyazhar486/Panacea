// UI/UX law "Zero Dead Buttons": every <button> in the app does something when
// pressed. A button counts as live when it has a press handler, submits or
// resets a form (explicitly, or implicitly inside a <form>), is disabled, takes
// spread props from a caller, or sits inside an element whose own onClick
// handles the press. Anything else looks pressable and does nothing.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'

const ROOT = new URL('../../', import.meta.url).pathname
const PRESS_PROPS = /^(onClick|onMouseDown|onMouseUp|onPointerDown|onPointerUp|onKeyDown|onKeyUp|onTouchStart|onTouchEnd|form|formAction|popoverTarget|popovertarget|commandfor)$/

// Pages that are not part of the product and are kept on purpose.
const EXEMPT = {
  // Isolated agency-landing demo (fictional brand), reachable only by URL; see its header comment.
  'src/pages/DesignDemo.tsx': 3,
}

function tsxFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return tsxFiles(path)
    return name.endsWith('.tsx') ? [path] : []
  })
}

function attr(node, name) {
  return node.attributes.properties.find((a) => !ts.isJsxSpreadAttribute(a) && a.name.getText() === name)
}

function hasPressAncestor(node) {
  for (let p = node.parent; p; p = p.parent) {
    const opening = ts.isJsxElement(p) ? p.openingElement : null
    if (!opening) continue
    if (opening.tagName.getText() === 'form' && !attr(node, 'type')) return true
    if (opening.attributes.properties.some((a) => !ts.isJsxSpreadAttribute(a) && PRESS_PROPS.test(a.name.getText()))) return true
  }
  return false
}

export function deadButtons(source, fileName = 'x.tsx') {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const dead = []
  const visit = (node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === 'button') {
      const props = node.attributes.properties
      const type = attr(node, 'type')?.initializer?.getText() ?? ''
      const live =
        props.some((a) => ts.isJsxSpreadAttribute(a)) ||
        props.some((a) => !ts.isJsxSpreadAttribute(a) && PRESS_PROPS.test(a.name.getText())) ||
        Boolean(attr(node, 'disabled')) ||
        (type !== '' && !/^["']button["']$/.test(type)) ||
        hasPressAncestor(node)
      if (!live) dead.push(sf.getLineAndCharacterOfPosition(node.getStart()).line + 1)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return dead
}

test('no product button is dead', () => {
  const files = tsxFiles(join(ROOT, 'src'))
  assert.ok(files.length > 500, `expected the app sources, found ${files.length}`)
  const offenders = []
  for (const file of files) {
    const rel = file.slice(ROOT.length)
    const dead = deadButtons(readFileSync(file, 'utf8'), rel)
    if (dead.length === 0) continue
    if (EXEMPT[rel] === dead.length) continue
    offenders.push(`${rel}: lines ${dead.join(', ')}`)
  }
  assert.deepEqual(offenders, [])
})

test('the exemptions still match their pages', () => {
  for (const [rel, count] of Object.entries(EXEMPT)) {
    assert.equal(deadButtons(readFileSync(join(ROOT, rel), 'utf8'), rel).length, count, `${rel} changed; recheck its exemption`)
  }
})

test('a button with no action is reported, and each way of being live is accepted', () => {
  assert.deepEqual(deadButtons('const a = <button type="button" className="x">Go</button>'), [1])
  assert.deepEqual(deadButtons('const a = <button>Go</button>'), [1])
  for (const live of [
    '<button type="button" onClick={go}>Go</button>',
    '<button type="submit">Go</button>',
    '<form onSubmit={s}><button>Go</button></form>',
    '<button {...props}>Go</button>',
    '<button type="button" disabled>Go</button>',
    '<div onClick={open}><button type="button">Open</button></div>',
  ]) assert.deepEqual(deadButtons(`const a = ${live}`), [], live)
  // A typed button inside a form does not submit it.
  assert.deepEqual(deadButtons('const a = <form onSubmit={s}><button type="button">x</button></form>'), [1])
})
