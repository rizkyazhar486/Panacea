import type { TracedStep } from './lineageTrace'

// Simpul skala organ pada satu jejak lineage: titik untuk kembali ke tubuh 3D dari skala mana pun.
// Hanya simpul organ yang benar-benar terimplementasi; celah atau "tidak berlaku" tidak dijadikan tujuan.
export function lineageOrganStep(steps: readonly TracedStep[]): { readonly nodeId: string; readonly label: string } | null {
  const organ = steps.find((s) => s.scale === 'organ' && s.status === 'implemented' && s.node)
  return organ?.node ? { nodeId: organ.node.id, label: organ.node.label } : null
}
