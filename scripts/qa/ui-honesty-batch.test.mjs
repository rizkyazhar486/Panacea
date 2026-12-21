import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8')

test('NotificationBell only clears unread after server confirmation and surfaces failure', () => {
  const src = read('src/components/dashboard/NotificationBell.tsx')
  assert.doesNotMatch(src, /markNotificationsRead\(\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /markNotificationsRead\(\)\s*\.then\([\s\S]*setServerItems[\s\S]*\.catch\(\(\) => setMarkReadError\(true\)\)/)
  assert.match(src, /markReadError && \(\s*<div role="alert"/)
})

test('CekHarian surfaces reminder-settings load failure instead of silent defaults', () => {
  const src = read('src/components/clinical/CekHarian.tsx')
  assert.doesNotMatch(src, /api\.getSettings\(\)\.then\([^)]*\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /Could not load saved reminder settings/)
})

test('TrainingPhysiology surfaces sleep and HRV/resting-HR refresh failures', () => {
  const src = read('src/pages/fitness/TrainingPhysiology.tsx')
  assert.doesNotMatch(src, /sleepSeries\(\)\.then\(setNights\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /setSyncError\(`Could not refresh/)
  assert.match(src, /syncError && \(\s*<div role="alert"/)
})

test('SportsScores surfaces league and favorites load failures separately from score errors', () => {
  const src = read('src/pages/fitness/SportsScores.tsx')
  assert.doesNotMatch(src, /getSportsLeagues\(\)\.then\([^)]*\)\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(src, /getSportsFavorites\(\)\.then\(setFavorites\)\.catch\(\(\) => \{\}\)/)
  assert.match(src, /setMetaErr\(`Could not load/)
  assert.match(src, /metaErr && <div role="alert"/)
})
