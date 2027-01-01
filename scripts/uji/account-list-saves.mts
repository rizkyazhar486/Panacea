// A save that replaces a whole list on the account must start from the account's list, and a switch must not show what was not saved.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

const server = read('server/src/index.ts')
for (const [route, merge] of [['self-vitals', 'gabungSelfVitalsLog'], ['vo2max', 'gabungVo2maxLog']]) {
  const at = server.indexOf(`app.put('/api/health-series/${route}'`)
  assert.ok(at > 0 && server.slice(at, at + 400).includes(`${merge}(getHealthProfile(u.email), `), `${route}: a second device would erase the account's readings`)
}

const scores = read('src/pages/fitness/SportsScores.tsx')
assert.ok(scores.includes('favoritesLoaded.current ? favorites : await api.getSportsFavorites()'), 'favorites that did not load would be replaced by one team')
assert.match(scores, /That favorite was not saved/)

const alerts = read('src/components/notifications/HealthAlertSettings.tsx')
assert.doesNotMatch(alerts, /getSettings\(\)\.catch/, 'reminders that did not load would all look switched off')
assert.match(alerts, /!memuat && !gagal &&/)
assert.match(alerts, /setPrefs\(prefs\); setSimpan\('failed'\)/)
console.log('account-list-saves: vitals, VO2max, favorites and reminders keep what the account has')
