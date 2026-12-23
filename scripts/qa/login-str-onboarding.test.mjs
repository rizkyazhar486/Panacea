import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const login = readFileSync('src/pages/landing/Login.tsx', 'utf8')

test('clinician STR settings and application persist before login unmounts Login view', () => {
  assert.doesNotMatch(login, /api\.saveSettings\(\{ str: acc\.str \}\)\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(login, /api\.submitApplication\([\s\S]*?\)\.catch\(\(\) => \{\}\)/)
  assert.match(login, /await api\.saveSettings\(\{ str: acc\.str \}\)/)
  assert.match(login, /await api\.submitApplication\(/)
  assert.match(login, /Gagal menyimpan data STR atau mengirim permohonan verifikasi ke server\./)
})

test('welcome message reflects pending STR verification for clinical roles', () => {
  assert.match(login, /sedang menunggu verifikasi STR sebelum akses klinis aktif/)
})
