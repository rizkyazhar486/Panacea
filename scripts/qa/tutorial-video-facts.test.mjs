import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const FACTS = JSON.parse(readFileSync(new URL('governance/TUTORIAL_VIDEO_FACTS.json', root), 'utf8'))

// Just enough of the MP4 box layout to count tracks and read their length and size, without ffprobe.
export function readMp4(buf) {
  const boxes = (from, to) => {
    const out = []
    for (let at = from; at + 8 <= to;) {
      let size = buf.readUInt32BE(at); let head = 8
      if (size === 1) { size = Number(buf.readBigUInt64BE(at + 8)); head = 16 } else if (size === 0) size = to - at
      if (size < head || at + size > to) throw new Error('broken MP4 box')
      out.push({ type: buf.toString('latin1', at + 4, at + 8), from: at + head, to: at + size }); at += size
    }
    return out
  }
  const inside = (box, type) => boxes(box.from, box.to).filter((b) => b.type === type)
  const moov = boxes(0, buf.length).find((b) => b.type === 'moov')
  const mvhd = inside(moov, 'mvhd')[0]; const long = buf[mvhd.from] === 1
  const scale = buf.readUInt32BE(mvhd.from + (long ? 20 : 12))
  const seconds = (long ? Number(buf.readBigUInt64BE(mvhd.from + 24)) : buf.readUInt32BE(mvhd.from + 16)) / scale
  const tracks = inside(moov, 'trak').map((trak) => {
    const tkhd = inside(trak, 'tkhd')[0]; const hdlr = inside(inside(trak, 'mdia')[0], 'hdlr')[0]
    return { kind: buf.toString('latin1', hdlr.from + 8, hdlr.from + 12), width: buf.readUInt32BE(tkhd.to - 8) / 65536, height: buf.readUInt32BE(tkhd.to - 4) / 65536 }
  })
  return { seconds, tracks }
}

const file = readFileSync(new URL(FACTS.file, root))

test('the recorded facts match the published video itself', () => {
  assert.equal(createHash('sha256').update(file).digest('hex'), FACTS.sha256)
  assert.equal(file.length, FACTS.bytes)
  const { seconds, tracks } = readMp4(file)
  assert.ok(Math.abs(seconds - FACTS.durationSeconds) < 0.05, `duration is ${seconds}`)
  const video = tracks.filter((t) => t.kind === 'vide')
  assert.equal(video.length, FACTS.videoTracks)
  assert.equal(tracks.filter((t) => t.kind === 'soun').length, FACTS.audioTracks)
  assert.equal(tracks.filter((t) => !['vide', 'soun'].includes(t.kind)).length, FACTS.otherTracks)
  assert.deepEqual([video[0].width, video[0].height], [FACTS.width, FACTS.height])
})

test('the source commit in the notes is the one written inside the video', () => {
  assert.match(FACTS.sourceCommit, /^[0-9a-f]{40}$/)
  assert.ok(file.includes(`Recorded from PanaceaMed commit ${FACTS.sourceCommit} by ${FACTS.recorder}`))
  assert.ok(readFileSync(new URL('public/media/ASSET_SOURCES.md', root), 'utf8').includes(FACTS.sourceCommit))
})

test('an audio track would be noticed', () => {
  const at = file.indexOf('hdlr') + 12
  const altered = Buffer.from(file); assert.equal(altered.toString('latin1', at, at + 4), 'vide'); altered.write('soun', at, 'latin1')
  assert.equal(readMp4(altered).tracks.filter((t) => t.kind === 'soun').length, 1)
})
