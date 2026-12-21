// Tests for personal-health habit toolkit sanitizers and cross-account storage isolation.
// Covers NutritionToolkit, SleepToolkit, and MindToolkit migration off raw localStorage.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  sanitizeDailyChecklist,
  sanitizeSugarStreakStart,
  sanitizeWeeklyPlants,
  sanitizeWakeTimeList,
  sanitizeDreamEntries,
  sanitizeReactionBestMs,
  sanitizeStringList,
  sanitizeDetoxSessions,
  sanitizeDayList,
  sanitizeLifeScores,
  sanitizeWinEntries,
  sanitizeNonNegativeCounter,
} from '../../src/domains/personal-health/engine/habitToolkitData.ts'
import {
  readToolkitStorage,
  writeToolkitStorage,
  toolkitStorageKey,
} from '../../src/domains/personal-health/adapters/toolkitStorage.ts'
import { readPersonalHealthStorageScope } from '../../src/domains/personal-health/adapters/storageScope.ts'

const NOW = Date.parse('2026-12-21T10:00:00.000Z')

function makeMemoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)) },
    removeItem: (k) => { map.delete(String(k)) },
    _map: map,
  }
}

test('sanitize_daily_checklist_menerima_hari_sama_dan_menolak_hari_lain_atau_key_tak_dikenal', () => {
  const allowed = ['Olive oil', 'Leafy greens']
  assert.deepEqual(
    sanitizeDailyChecklist({ day: '2026-12-21', items: { 'Olive oil': true, 'Unknown': true, 'Leafy greens': 'yes' } }, '2026-12-21', allowed),
    { 'Olive oil': true }
  )
  assert.deepEqual(
    sanitizeDailyChecklist({ day: '2026-12-20', items: { 'Olive oil': true } }, '2026-12-21', allowed),
    {}
  )
  assert.deepEqual(sanitizeDailyChecklist(null, '2026-12-21', allowed), {})
})

test('sanitize_sugar_streak_start_menolak_masa_depan_dan_nilai_tidak_valid', () => {
  assert.equal(sanitizeSugarStreakStart(NOW - 86_400_000, NOW), NOW - 86_400_000)
  assert.equal(sanitizeSugarStreakStart(NOW + 600_000, NOW), null)
  assert.equal(sanitizeSugarStreakStart(0, NOW), null)
  assert.equal(sanitizeSugarStreakStart(-1, NOW), null)
  assert.equal(sanitizeSugarStreakStart('123', NOW), null)
  assert.equal(sanitizeSugarStreakStart(Number.NaN, NOW), null)
})

test('sanitize_weekly_plants_menjaga_minggu_unik_dan_menolak_minggu_lama', () => {
  assert.deepEqual(
    sanitizeWeeklyPlants({ week: '2026-12-20', list: ['  Lentils ', 'lentils', '', 42, 'Oats'] }, '2026-12-20'),
    ['lentils', 'oats']
  )
  assert.deepEqual(
    sanitizeWeeklyPlants({ week: '2026-12-13', list: ['lentils'] }, '2026-12-20'),
    []
  )
})

test('sanitize_sleep_dan_mind_menolak_data_rusak_dan_memotong_batas', () => {
  assert.deepEqual(sanitizeWakeTimeList(['06:30', '25:00', '7:00', '07:15']), ['06:30', '07:15'])
  assert.deepEqual(sanitizeDreamEntries([{ t: NOW, text: ' Lucid dream ' }, { t: -1, text: 'bad' }, { t: NOW, text: '   ' }]), [{ t: NOW, text: 'Lucid dream' }])
  assert.equal(sanitizeReactionBestMs(245.4), 245)
  assert.equal(sanitizeReactionBestMs(0), null)
  assert.equal(sanitizeReactionBestMs(-10), null)
  assert.equal(sanitizeReactionBestMs(120_000), null)
  assert.deepEqual(sanitizeStringList([' work ', '', null, 'sleep']), ['work', 'sleep'])
  assert.deepEqual(sanitizeDetoxSessions([600, -5, 0, Number.POSITIVE_INFINITY, 900]), [600, 900])
  assert.deepEqual(sanitizeDayList(['2026-12-21', '2026-12-21', 'bad', '2026-12-20']), ['2026-12-21', '2026-12-20'])
})

test('isolasi_akun_toolkit_tidak_mengadopsi_legacy_dan_memblokir_baca_silang', () => {
  const prevStorage = globalThis.localStorage
  const prevDateNow = Date.now
  const mem = makeMemoryStorage()
  globalThis.localStorage = mem
  Date.now = () => NOW

  const setSession = (id, patientId = `pt-${id}`) => {
    mem.setItem('panaceamed.session.v1', JSON.stringify({
      account: { id, patientId },
      loginAt: NOW - 1000,
    }))
    return readPersonalHealthStorageScope()
  }

  try {
    // Seed unowned legacy key — must NEVER be adopted.
    mem.setItem('pmd_med_checklist_v1', JSON.stringify({ day: '2026-12-21', items: { 'Olive oil': true } }))
    const scopeA = setSession('u-a')
    assert.equal(scopeA.kind, 'account')
    assert.deepEqual(
      readToolkitStorage('pmd_med_checklist_v1', scopeA, (v) => sanitizeDailyChecklist(v, '2026-12-21', ['Olive oil'])),
      {}
    )
    assert.equal(writeToolkitStorage('pmd_med_checklist_v1', scopeA, { day: '2026-12-21', items: { 'Olive oil': true } }), true)
    assert.deepEqual(
      readToolkitStorage('pmd_med_checklist_v1', scopeA, (v) => sanitizeDailyChecklist(v, '2026-12-21', ['Olive oil'])),
      { 'Olive oil': true }
    )
    assert.equal(typeof toolkitStorageKey('pmd_med_checklist_v1', scopeA), 'string')

    // Switch session to account B — A's data must NOT leak and stale scopeA writes must be rejected.
    const scopeB = setSession('u-b')
    assert.equal(scopeB.kind, 'account')
    assert.deepEqual(
      readToolkitStorage('pmd_med_checklist_v1', scopeB, (v) => sanitizeDailyChecklist(v, '2026-12-21', ['Olive oil'])),
      {}
    )
    assert.equal(writeToolkitStorage('pmd_med_checklist_v1', scopeA, { day: '2026-12-21', items: { 'Olive oil': true } }), false)
    assert.equal(writeToolkitStorage('pmd_med_checklist_v1', null, { day: '2026-12-21', items: { 'Olive oil': true } }), false)
  } finally {
    globalThis.localStorage = prevStorage
    Date.now = prevDateNow
  }
})

test('sanitize_widget_pertumbuhan_menjaga_skor_menang_dan_penghitung', () => {
  const allowed = ['money', 'career', 'family', 'time', 'health', 'social']
  assert.deepEqual(
    sanitizeLifeScores({ money: -2, career: 14, family: 7, time: 0, health: 8, social: 6 }, allowed),
    { money: 0, career: 10, family: 7, time: 0, health: 8, social: 6 }
  )
  assert.equal(sanitizeLifeScores({ money: 5, career: '5', family: 5, time: 5, health: 5, social: 5 }, allowed), null)
  assert.equal(sanitizeLifeScores({ money: 5 }, allowed), null)
  assert.equal(sanitizeLifeScores(null, allowed), null)

  assert.deepEqual(
    sanitizeWinEntries([
      { id: '1', text: ' Walked 30m ', date: '2026-12-21' },
      { id: '', text: 'missing id', date: '2026-12-21' },
      { id: '2', text: '   ', date: '2026-12-21' },
      { id: '3', text: 'bad date', date: '2026/12/21' },
    ], 2),
    [{ id: '1', text: 'Walked 30m', date: '2026-12-21' }]
  )
  assert.equal(sanitizeWinEntries([{ id: '1', text: 'a', date: '2026-12-20' }, { id: '2', text: 'b', date: '2026-12-21' }, { id: '3', text: 'c', date: '2026-12-21' }], 2).length, 2)

  assert.equal(sanitizeNonNegativeCounter(4.9), 4)
  assert.equal(sanitizeNonNegativeCounter(0), 0)
  assert.equal(sanitizeNonNegativeCounter(-1), 0)
  assert.equal(sanitizeNonNegativeCounter('3'), 0)
  assert.equal(sanitizeNonNegativeCounter(Number.NaN), 0)
})

test('tiga_halaman_toolkit_dan_growth_widgets_bebas_localStorage_mentah', () => {
  for (const file of [
    'src/pages/bodyhub/NutritionToolkit.tsx',
    'src/pages/bodyhub/SleepToolkit.tsx',
    'src/pages/mental/MindToolkit.tsx',
    'src/components/dashboard/PanaceaGrowthWidgets.tsx',
    'src/components/dashboard/LifeWealthCompass.tsx',
  ]) {
    const src = fs.readFileSync(file, 'utf8')
    assert.equal(/\blocalStorage\s*\./.test(src), false, `${file} must not access localStorage directly`)
  }
})
