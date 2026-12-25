// What the scale ladder needs from a viewer, stated by the domain (see atlas-stage/viewerContract.ts for why
// the domain names a contract instead of importing a viewer). The composition root hands in the real one.

import type { ComponentType } from 'react'
import type { ScaleSpecimen } from './scaleLadder.ts'
import type { StageClearance } from './stageClearance.ts'

export interface ScaleViewerProps {
  specimen: ScaleSpecimen
  /** Atoms drawn at their van der Waals radius and coloured by element (atom level), or small and coloured by chain (molecule level). */
  atomStyle: 'element' | 'chain'
  /** Segmentation classes the person switched off in the legend. */
  hiddenClasses: ReadonlySet<string>
  /** What the stage's panels cover at the sides; the specimen is framed between them. */
  clearance?: StageClearance
}

export type ScaleViewerComponent = ComponentType<ScaleViewerProps>

/** The person's latest entry for one lab test, read by the composition root from the canonical longitudinal state. */
export interface LabEntry {
  value: number
  unit?: string
  recordedAt: string
  reviewed: boolean
}

export type LatestLab = (labId: string) => LabEntry | null
