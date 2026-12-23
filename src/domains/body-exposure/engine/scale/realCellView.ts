// The real cell: a FIB-SEM volume of a cultured macrophage with machine-learning
// organelle segmentation (OpenOrganelle, Janelia COSEM, CC BY 4.0; see
// public/scale/CREDITS.txt). Only organelles that dataset segments can be shown
// on it; the rest stay on the teaching diagram.
const REAL_CELL_CLASSES = ['pm_seg', 'nucleus_seg', 'mito_seg', 'er_seg', 'golgi_seg'] as const
export const REAL_CELL_CLASS: Readonly<Record<string, (typeof REAL_CELL_CLASSES)[number]>> = {
  membran: 'pm_seg', nukleus: 'nucleus_seg', mitokondria: 'mito_seg', rer: 'er_seg', ser: 'er_seg', golgi: 'golgi_seg',
}
/** Classes to hide on the real cell: none chosen shows all but the dense ER; a chosen organelle shows only itself. */
export function realCellHidden(organel: string | null): ReadonlySet<string> {
  if (!organel) return new Set(['er_seg'])
  const keep = REAL_CELL_CLASS[organel]
  return keep ? new Set(REAL_CELL_CLASSES.filter((c) => c !== keep)) : new Set(['er_seg'])
}
