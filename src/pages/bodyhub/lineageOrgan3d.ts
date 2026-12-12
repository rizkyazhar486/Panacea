import { ORGAN_FOCUS, type OrganFocus } from '../../lib/organFocus'

// Simpul organ lineage -> organ di penampil 3D. Dipetakan eksplisit, satu per satu: nama simpul tidak
// pernah ditebak menjadi organ. Simpul tanpa entri, atau entri yang menunjuk organ yang tidak ada di
// ORGAN_FOCUS, tidak mendapat tombol kembali.
const SIMPUL_KE_ORGAN: Readonly<Record<string, string>> = {
  heart: 'heart', // src/lib/biology/cardiovascularVerticalLineage.ts (scale 'organ')
}

export function resolveLineageOrgan3d(organNodeId: string, peta: Readonly<Record<string, string>> = SIMPUL_KE_ORGAN): OrganFocus | null {
  const kunci = Object.prototype.hasOwnProperty.call(peta, organNodeId) ? peta[organNodeId] : undefined
  return kunci ? ORGAN_FOCUS.find((o) => o.key === kunci) ?? null : null
}
