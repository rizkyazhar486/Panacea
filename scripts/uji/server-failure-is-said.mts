// F1: when the server does not answer, a page must say so instead of showing an empty or finished result.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { editsOverAccount, mergeTrend } from '../../src/domains/personal-health/engine/profileSave.ts'
import { afterFailedDelete, afterFailedShare, afterFailedUpdate, afterShare, afterUpdate, POST_SYNC_TEXT, type PostSyncProblem } from '../../src/domains/social/postSync.ts'

type Post = { id: string; at: string; caption: string; syncProblem?: PostSyncProblem }
const a: Post = { id: 'a', at: '2026-12-25T10:00', caption: 'A' }
const b: Post = { id: 'b', at: '2026-12-25T09:00', caption: 'B' }
const c: Post = { id: 'c', at: '2026-12-25T08:00', caption: 'C' }
const offline = new TypeError('Failed to fetch')
const status = (n: number) => Object.assign(new Error('x'), { status: n })

// A failed share is marked; sharing it again takes the server id and clears the mark.
const failed = afterFailedShare([a, b], 'a')
assert.equal(failed[0].syncProblem, 'not-shared')
assert.equal(failed[1], b, 'other posts are untouched')
assert.deepEqual(afterShare(failed, 'a', 'srv')[0], { ...a, id: 'srv', syncProblem: undefined })

// A failed delete puts the post back in its place with the reason, because others still see it.
for (const error of [offline, status(500), status(401), status(429)]) {
  const back = afterFailedDelete([a, c], b, error)
  assert.deepEqual(back.map((p) => p.id), ['a', 'b', 'c'])
  assert.equal(back[1].syncProblem, 'not-deleted')
}
// The feed may have pulled the post again before the failure arrived: still one copy.
assert.deepEqual(afterFailedDelete([a, b, c], b, offline).map((p) => p.id), ['a', 'b', 'c'])
// Nothing on the server (never shared, or already gone): the delete stands.
for (const n of [403, 404]) assert.deepEqual(afterFailedDelete([a, c], b, status(n)), [a, c])
assert.deepEqual(afterFailedDelete([a], undefined, offline), [a])

// A change that did not arrive is marked, never hides "not shared", and is cleared by the next change that arrives.
assert.equal(afterFailedUpdate([a], 'a', offline)[0].syncProblem, 'not-updated')
assert.equal(afterFailedUpdate(failed, 'a', offline)[0].syncProblem, 'not-shared')
assert.equal(afterFailedUpdate([a], 'a', status(403))[0].syncProblem, undefined, "a comment kept locally on someone else's post is no problem")
assert.equal(afterUpdate(afterFailedUpdate([a], 'a', offline), 'a')[0].syncProblem, undefined)
assert.equal(afterUpdate(failed, 'a')[0].syncProblem, 'not-shared')
for (const text of Object.values(POST_SYNC_TEXT)) assert.ok(text.length > 40)

// The screens that swallowed the failure use what they are given.
const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8')
const store = read('lib/store.tsx')
for (const use of ['afterFailedShare(st.posts, p.id)', 'afterFailedUpdate(st.posts, id, e)', 'afterFailedDelete(st.posts, removed, e)']) assert.ok(store.includes(use), `the feed hides a failure: ${use}`)
assert.match(store, /syncProblem: lp\.syncProblem/, 'the next pull of the feed erases the reason')
assert.match(read('pages/social/Feed.tsx'), /POST_SYNC_TEXT\[post\.syncProblem\]/)
const search = read('components/layout/PencarianGlobal.tsx')
assert.match(search, /setOrangGagal\(true\)/)
assert.match(search, /setTagarGagal\(true\)/)
assert.match(search, /could not be loaded/)
const food = read('components/tiles/UbinPangan.tsx')
assert.doesNotMatch(food, /catch\(\(\) => setHasil\(\[\]\)\)/, 'an unreachable food database reads as "Not found"')
assert.match(food, /could not be reached/)
assert.match(read('lib/api.ts'), /if \(r\.error\) throw new Error\(r\.error\); return r\.pangan/)

// The health form: an account copy that was never read is not replaced, and once read only the person's edits go over it.
type Row = { date: string; restingHr?: number; steps?: number }
type Form = { weightKg: number; heightCm: number; restingHr: number; history?: Row[] }
const openedWith: Form = { weightKg: 0, heightCm: 165, restingHr: 0, history: [] }
const account: Partial<Form> = { heightCm: 171, restingHr: 58, history: [{ date: '2026-01-02', restingHr: 61 }, { date: '2026-01-03', steps: 4000 }] }
const merged = editsOverAccount(account, openedWith, { ...openedWith, weightKg: 64, history: [{ date: '2026-01-03', restingHr: 58 }] })
assert.deepEqual(merged, { weightKg: 64, heightCm: 171, restingHr: 58, history: [{ date: '2026-01-02', restingHr: 61 }, { date: '2026-01-03', restingHr: 58, steps: 4000 }] })
assert.equal(editsOverAccount(account, openedWith, { ...openedWith, heightCm: 172 }).heightCm, 172, 'an edit wins over the account')
assert.equal(editsOverAccount({ ...account, weightKg: 70 }, { ...openedWith, weightKg: 70 }, { ...openedWith, weightKg: 0 }).weightKg, 0, 'clearing a field is an edit too')
assert.deepEqual(editsOverAccount({}, openedWith, openedWith), openedWith, 'a new account changes nothing')
assert.deepEqual(mergeTrend<Row>([{ date: '2026-01-02', restingHr: 61 }], [{ date: '2026-01-02', restingHr: undefined }]), [{ date: '2026-01-02', restingHr: 61 }], 'an empty value erases nothing')
assert.equal(mergeTrend(Array.from({ length: 120 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10) }))).length, 90)
const health = read('pages/bodyhub/HealthProfile.tsx')
assert.ok(health.indexOf('if (accountError) throw accountError') > 0 && health.indexOf('if (accountError) throw accountError') < health.indexOf('await api.saveHealthProfile('), 'the form is sent although the account copy was never read')
assert.match(health, /Your account data could not be loaded/)

// A source that did not answer is not a source without results, and a failed access check is not "among the first registrants".
assert.match(read('lib/medicalSources.ts'), /const data = await api\.searchTrials\(query, false, ''\)\s+if \(signal\?\.aborted\) throw abortError\(\)\s+if \(data\.error\) throw/)
assert.match(read('components/medstudy/MedicalEvidenceExplorer.tsx'), /could not be searched, so results from there are missing/)
assert.doesNotMatch(read('pages/clinical/ClinicalCalculators.tsx'), /setAccess\(\{ unlocked: true, free: true/, 'an unanswered access check claims free access forever')
console.log('server-failure-is-said: feed, search, food lookup, health form, evidence search and calculators say when the server did not answer')
