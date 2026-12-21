import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const reminders = readFileSync('src/pages/bodyhub/MedicationReminders.tsx', 'utf8')
const tautan = readFileSync('src/components/clinical/TautanRekamPraktik.tsx', 'utf8')
const drugInfo = readFileSync('src/pages/medstudy/DrugInfo.tsx', 'utf8')
const dataLab = readFileSync('src/pages/bodyhub/DataLabAdvanced.tsx', 'utf8')

test('MedicationReminders surfaces load, add, toggle, and remove errors honestly', () => {
  assert.doesNotMatch(reminders, /api\.listReminders\(\)\.then\(setReminders\)\.catch\(\(\) => \{\}\)/)
  assert.match(reminders, /Do not assume you have none/)
  assert.match(reminders, /Could not save this medication reminder/)
  assert.match(reminders, /Could not update this medication reminder/)
  assert.match(reminders, /It is still active — please retry/)
})

test('TautanRekamPraktik never swallows consent revocation or link-status failures', () => {
  assert.doesNotMatch(tautan, /api\.unlink\(l\.patientId\)\.then\(muat\)\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(tautan, /api\.myLinks\(\)\.then\(\(r\) => setLinks\(r\.links\)\)\.catch\(\(\) => \{\}\)/)
  assert.match(tautan, /access has not been revoked yet/)
  assert.match(tautan, /Could not check patient app link status/)
})

test('DrugInfo reports failed related-product lookups', () => {
  assert.doesNotMatch(drugInfo, /api\.findRelatedDrugs\(text\)\.then\(\(rr\) => setRelated\(rr\.drugs\)\)\.catch\(\(\) => \{\}\)/)
  assert.match(drugInfo, /Could not load related brand\/generic products right now\./)
})

test('DataLabAdvanced EncryptedVault never reports saved when localStorage write fails', () => {
  assert.match(dataLab, /Could not save encrypted entry — browser storage may be full or disabled\./)
  assert.doesNotMatch(dataLab, /localStorage\.setItem\(VAULT_KEY, JSON\.stringify\(payload\)\) \} catch \{ \/\* ignore \*\/ \}/)
})
