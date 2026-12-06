import { createContext } from 'react'

/** A phone stage can place the viewer's Spatial controls in its existing inspector. */
export const AtlasSpatialControlsHost = createContext<HTMLElement | null | undefined>(undefined)
