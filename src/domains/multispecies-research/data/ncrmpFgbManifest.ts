import type { DatasetManifest } from '../model/survey.ts'

export const NCRMP_FGB_MANIFEST: DatasetManifest = {
  id: 'noaa-ncrmp-fgb-benthic-cover',
  title: 'NOAA National Coral Reef Monitoring Program, benthic cover, Flower Garden Banks, 2013 to 2026',
  sourceUrl: 'https://doi.org/10.7289/v5vd6wts',
  dataUrl: 'https://github.com/MSE-NCCOS-NOAA/ncrmp_benthics',
  version: 'commit 1b9f296ee60a492aee35e148d20eb877829b89e5',
  attribution: 'NOAA National Centers for Coastal Ocean Science; NOAA Southeast Fisheries Science Center (2016). National Coral Reef Monitoring Program: Assessment of coral reef benthic communities in Flower Garden Banks National Marine Sanctuary. NOAA National Centers for Environmental Information. Dataset. https://doi.org/10.7289/v5vd6wts. Accessed 2026-12-25. Tables: Groves, Mateski, Krampitz, Sturm and Viehman (2025), ncrmp.benthic.analysis, R package version 1.0.0.0002.',
  licence: 'Archive: "Some of the data in this dataset has been dedicated to the public domain" under CC0 1.0. Package: MIT.',
  allowedUse: 'Research and education with the attribution above. The archive does not say which years its CC0 statement covers, so ask NOAA before any commercial use.',
  redistribution: 'A reduced table without site positions is included here. NOAA does not endorse this product, and this is not an official NOAA communication.',
  acquisition: 'Divers recorded what lay under evenly spaced points along a line (line point-intercept) at randomly drawn sites.',
  taxonomicCoverage: 'Stony corals mostly to species; algae, sponges and other cover as groups.',
  environmentalContext: 'Coral caps of the East and West Flower Garden Banks, Gulf of Mexico, about 18 to 32 m deep.',
  geographicSensitivity: 'Protected coral species were recorded. Site positions and NOAA sampling-unit numbers are removed.',
  limitations: [
    'Each survey visited different random sites, so a change between years is not the growth or death of a followed colony.',
    'The 95% range covers sampling chance only. Observer error and season are not included.',
    'Water temperature, heat stress, salinity, light and water chemistry were not recorded in this dataset.',
    'Reef roughness is left out: its field changes between 2018 and 2022 and the source gives no unit.',
    'The archive status of the 2026 survey has not been confirmed.',
  ],
  independentValidation: 'none',
  licenceCheckedOn: '2026-12-25',
}
