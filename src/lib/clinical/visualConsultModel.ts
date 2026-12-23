// Which 3D reference model the patient page shows for a Visual Consultation
// organ. Most organs use the twin's own close-up model; the parts below reuse
// an existing atlas module that contains them. Blood vessels have no single
// close-up module, so the page shows text for them.

import { modelForFocus, type OrganModel } from '../organModels'

/** BodyParts3D musculoskeletal module (129 named bones, muscles and tendons). */
const MUSKULOSKELETAL: OrganModel = {
  id: 'ortopedi',
  focusKey: null,
  label: 'Bones, joints & muscles',
  scientificName: 'Systema musculoskeletale',
  accent: '#e8ded0',
  illustrated: false,
  hotspots: [],
  sumber: 'bodyparts3d',
  jumlahBagian: 129,
  berkas: 'atlas/ortopedi.glb',
}

const SAME_MODULE: Readonly<Record<string, string>> = {
  // HuBMAP female pelvis: uterus, ovaries, uterine tubes, vagina.
  uterus: 'obgin',
  ovary: 'obgin',
}

export function visualConsultModel(organKey: string): OrganModel | undefined {
  if (organKey === 'skeleton' || organKey === 'joints' || organKey === 'muscles') return MUSKULOSKELETAL
  return modelForFocus(SAME_MODULE[organKey] ?? organKey)
}
