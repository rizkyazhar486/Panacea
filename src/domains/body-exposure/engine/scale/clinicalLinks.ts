// The blood tests a clinic actually orders that read something about a specimen's level of organisation.
// Pure: names and units come from the lab vocabulary (JENIS_LAB), LOINC codes only from the shared table
// (UKURAN), so nothing here invents a code. A specimen with no routine test says so instead of guessing.

import { JENIS_LAB } from '../../../../lib/lab.ts'
import { UKURAN } from '../../../../lib/fhir.ts'

export interface ClinicalTest {
  /** JENIS_LAB id; the patient's entries live under the longitudinal metric `lab.<labId>`. */
  labId: string
  name: string
  unit: string
  /** Present only when the shared LOINC table holds a code for this test. */
  loinc?: string
  why: string
}

// [lab id, UKURAN key or null when the table has no code, why it belongs to this specimen]
type Link = readonly [string, string | null, string]

const LINKS: Readonly<Record<string, readonly Link[]>> = {
  'tissue-liver': [
    ['sgpt', 'alt', 'Released when liver cells are damaged'],
    ['sgot', 'ast', 'Released by damaged liver (and muscle) cells'],
    ['alp', 'alp', 'Rises when bile flow through the liver is blocked'],
    ['albumin', 'albuminGdL', 'Made only by the liver; low when it makes too little'],
  ],
  'cell-macrophage': [
    ['wbc', 'wbc', 'Counts the white cells; macrophages grow from blood monocytes'],
  ],
  hemoglobin: [
    ['hb', null, 'How much of this protein the blood carries'],
    ['hba1c', 'hba1c', 'The share of it with glucose stuck on, over about three months'],
    ['mcv', 'mcv', 'Size of the red cells that hold it'],
    ['rdw', 'rdw', 'How unequal those red cells are in size'],
  ],
  insulin: [
    ['gdp', 'glukosaPuasaMgdL', 'Fasting glucose, which insulin keeps in range'],
    ['hba1c', 'hba1c', 'Average glucose over about three months'],
  ],
}

export function clinicalTests(specimenId: string): ClinicalTest[] {
  return (LINKS[specimenId] ?? []).flatMap(([labId, ukuran, why]) => {
    const lab = JENIS_LAB.find((j) => j.id === labId)
    if (!lab) return []
    const loinc = ukuran ? UKURAN.find((u) => u.kunci === ukuran)?.loinc : undefined
    return [{ labId, name: lab.nama, unit: lab.satuan, loinc, why }]
  })
}
