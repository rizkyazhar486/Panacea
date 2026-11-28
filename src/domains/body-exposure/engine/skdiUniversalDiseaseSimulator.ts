import { NORMAL, simulate, type SimInput, type SimOutput } from '../../../lib/bodySim.ts'
import { SKDI_DISEASE_LIST, type SkdiDiseaseEntry, type SkdiDiseaseSystem } from '../../../lib/skdiDiseaseList.ts'
import type { BodyTwinCadCaeSnapshot } from './bodyDigitalTwinEmrBus.ts'

export interface SkdiMultiscaleCascade {
  molecule: string
  organelle: string
  cell: string
  tissue: string
  organ: string
  organSystem: string
  ecosystemDriver: string
}

export interface SkdiDiseaseSimulationRequest {
  disease: SkdiDiseaseEntry
  /** 0 = baseline healthy, 1 = severe acute/advanced presentation */
  severity01: number
  /** User-modified live overrides on top of the disease profile */
  overrides?: Partial<SimInput>
  bodyMassKg?: number
  handheldLoadKg?: number
  trunkBendDeg?: number
  pm25UgM3?: number
  altitudeM?: number
}

export interface SkdiDiseaseSimulationResult {
  disease: SkdiDiseaseEntry
  targetAtlasLayer: 'cardiovascular' | 'muscular' | 'nervous' | 'lymphoid' | 'visceral' | 'skeletal' | 'surface'
  cascade: SkdiMultiscaleCascade
  simInput: SimInput
  simOutput: SimOutput
  cadCae: BodyTwinCadCaeSnapshot
  truthClass: 'EDUCATIONAL_MULTISCALE_DISEASE_MODEL'
}

export const SKDI_TOTAL_DISEASE_COUNT = SKDI_DISEASE_LIST.length

export const SKDI_ALL_SYSTEMS: readonly SkdiDiseaseSystem[] = [
  'Kardiovaskular',
  'Respirasi',
  'Saraf (Neurologi)',
  'Gastrointestinal & Hepatobilier',
  'Ginjal & Saluran Kemih',
  'Endokrin & Metabolik',
  'Hematologi & Imunologi',
  'Muskuloskeletal',
  'Integumen',
  'Reproduksi & Obstetri',
  'Indera',
  'Psikiatri',
  'Forensik & Medikolegal',
]

const CLINICAL_SEARCH_SYNONYMS: Record<string, readonly string[]> = {
  stroke: ['infark serebral', 'serebrovaskular', 'perdarahan intraserebral', 'tia', 'iskemik', 'stroke'],
  asthma: ['asma'],
  'heart attack': ['infark miokard', 'angina'],
  hypertension: ['hipertensi'],
  kidney: ['ginjal', 'nefr', 'uremia'],
  liver: ['hepat', 'sirosis', 'bilier'],
  seizure: ['kejang', 'epilepsi'],
  tuberculosis: ['tuberkulosis', 'tb'],
  pneumonia: ['pneumonia', 'bronkopneumonia'],
}

export function searchSkdiDiseases(
  query: string,
  systemFilter: SkdiDiseaseSystem | 'ALL' = 'ALL',
  limit = 40,
): readonly SkdiDiseaseEntry[] {
  const q = query.trim().toLowerCase()
  const terms = q ? [q, ...(CLINICAL_SEARCH_SYNONYMS[q] ?? [])] : []
  const out: SkdiDiseaseEntry[] = []
  for (const item of SKDI_DISEASE_LIST) {
    if (systemFilter !== 'ALL' && item.system !== systemFilter) continue
    if (terms.length > 0) {
      const hay = `${item.disease} ${item.system} ${item.subsection ?? ''} ${item.level}`.toLowerCase()
      if (!terms.some((term) => hay.includes(term))) continue
    }
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo))

function targetLayerForSystem(sys: SkdiDiseaseSystem): SkdiDiseaseSimulationResult['targetAtlasLayer'] {
  switch (sys) {
    case 'Kardiovaskular': return 'cardiovascular'
    case 'Saraf (Neurologi)':
    case 'Psikiatri':
    case 'Indera': return 'nervous'
    case 'Muskuloskeletal': return 'muscular'
    case 'Hematologi & Imunologi': return 'lymphoid'
    case 'Integumen': return 'surface'
    default: return 'visceral'
  }
}

function cascadeForEntry(entry: SkdiDiseaseEntry): SkdiMultiscaleCascade {
  const name = entry.disease.toLowerCase()
  const sub = (entry.subsection ?? '').toLowerCase()

  if (entry.system === 'Respirasi' || /asma|ppok|pneumonia|tb|tuberkulosis|ards|bronkitis|efusi|pneumotoraks/.test(name)) {
    return {
      molecule: 'IgE / Histamine / Leukotrienes / O₂-CO₂ diffusion gradient',
      organelle: 'Alveolar epithelial mitochondria & surfactant lamellar bodies',
      cell: 'Type I/II pneumocytes, ciliated bronchial cells & alveolar macrophages',
      tissue: 'Respiratory columnar epithelium, bronchial smooth muscle & capillary bed',
      organ: 'Lungs (Paru-paru) & conducting bronchi',
      organSystem: 'Respiratory System',
      ecosystemDriver: 'Ambient PM2.5 particulates, airborne pathogens, allergens & altitude PO₂',
    }
  }
  if (entry.system === 'Kardiovaskular' || /infark|angina|gagal jantung|hipertensi|aritmia|syok|koroner/.test(name)) {
    return {
      molecule: 'Actin-Myosin cross-bridge ATP, Troponin I/T & Nitric Oxide (NO)',
      organelle: 'Cardiomyocyte mitochondria & sarcoplasmic reticulum Ca²⁺ channels',
      cell: 'Cardiomyocytes, SA/AV nodal pacemaker cells & vascular endothelium',
      tissue: 'Striated myocardium & elastic arterial tunica media',
      organ: 'Heart (Jantung) & systemic arterial tree',
      organSystem: 'Cardiovascular System',
      ecosystemDriver: 'Dietary Na⁺, thermal stress, chronic psychosocial load & sedentary lifestyle',
    }
  }
  if (entry.system === 'Ginjal & Saluran Kemih' || /ginjal|nefrotik|nefritis|isk|batu|uremia/.test(name)) {
    return {
      molecule: 'Renin-Angiotensin-Aldosterone (RAAS), Na⁺/K⁺-ATPase & Creatinine',
      organelle: 'Proximal tubular brush-border mitochondria & filtration slit diaphragms',
      cell: 'Glomerular podocytes, mesangial cells & tubular epithelium',
      tissue: 'Renal cortex nephron loops & juxtaglomerular apparatus',
      organ: 'Kidneys (Ginjal) & urinary tract',
      organSystem: 'Urinary System',
      ecosystemDriver: 'Hydration balance, ambient heat stress, nephrotoxins & water sanitation',
    }
  }
  if (entry.system === 'Saraf (Neurologi)' || entry.system === 'Psikiatri' || /stroke|epilepsi|kejang|meningitis|migrain|parkinson/.test(name)) {
    return {
      molecule: 'Glutamate / GABA / Dopamine neurotransmitters & voltage-gated Na⁺ channels',
      organelle: 'Synaptic vesicles, axonal transport microtubules & neuronal mitochondria',
      cell: 'Multipolar cortical neurons, astrocytes & myelinating oligodendrocytes',
      tissue: 'Cerebral gray/white matter tracts & blood-brain barrier endothelium',
      organ: 'Brain (Otak) & spinal cord',
      organSystem: 'Nervous System',
      ecosystemDriver: 'Circadian light cycle, sleep architecture, neuro-infectious vectors & social stress',
    }
  }
  if (entry.system === 'Gastrointestinal & Hepatobilier' || /hepatitis|sirosis|gastritis|diare|tifoid|apendisitis|pankreatitis/.test(name)) {
    return {
      molecule: 'Bile salts, CYP450 enzymes, HCl/gastrin & short-chain fatty acids',
      organelle: 'Hepatocyte smooth ER detoxification & enterocyte microvilli',
      cell: 'Hepatocytes, intestinal enterocytes & gut-associated immune cells',
      tissue: 'GI columnar mucosal epithelium & hepatic sinusoidal lobules',
      organ: 'Liver (Hati), stomach & intestinal tract',
      organSystem: 'Digestive & Hepatobiliary System',
      ecosystemDriver: 'Food/water sanitation, gut microbiome diversity & nutritional quality',
    }
  }
  if (entry.system === 'Hematologi & Imunologi' || /anemia|dengue|malaria|leukemia|sepsis|hiv|lupus/.test(name) || /infeksi/.test(sub)) {
    return {
      molecule: 'Hemoglobin (4HHB) Fe²⁺ heme, Cytokines (IL-6, TNF-α) & Immunoglobulins',
      organelle: 'Bone marrow erythroblast ribosomes & macrophage phagolysosomes',
      cell: 'Biconcave erythrocytes (RBC), T/B lymphocytes, platelets & neutrophils',
      tissue: 'Circulating blood plasma, bone marrow stroma & lymphoid follicles',
      organ: 'Bone marrow, spleen & vascular compartment',
      organSystem: 'Hematologic & Immune System',
      ecosystemDriver: 'Vector ecology (Aedes/Anopheles), pathogen density, vaccination & micronutrients',
    }
  }
  if (entry.system === 'Endokrin & Metabolik' || /diabetes|tiroid|hipertiroid|hipotiroid|obesitas|ketoasidosis/.test(name)) {
    return {
      molecule: 'Insulin (4INS), Glucose (CID 5793), T3/T4 & Cortisol receptor signaling',
      organelle: 'Pancreatic β-cell secretory granules & adipocyte lipid droplets',
      cell: 'Pancreatic islet β-cells, thyrocytes & insulin-sensitive myocytes',
      tissue: 'Endocrine glandular epithelium & microvascular capillary beds',
      organ: 'Pancreas, thyroid & adrenal glands',
      organSystem: 'Endocrine & Metabolic System',
      ecosystemDriver: 'Urban dietary environment, caloric density, iodine intake & physical activity',
    }
  }
  if (entry.system === 'Muskuloskeletal') {
    return {
      molecule: 'Type I/II Collagen fibrils, Hydroxyapatite Ca₁₀(PO₄)₆(OH)₂ & Myosin ATPase',
      organelle: 'Myofibril sarcomeres & chondrocyte Golgi proteoglycan synthesis',
      cell: 'Skeletal myocytes, osteoblasts, osteoclasts & articular chondrocytes',
      tissue: 'Striated skeletal muscle fascicles, hyaline cartilage & cortical bone',
      organ: 'Axial spine, joints & skeletal muscle groups',
      organSystem: 'Musculoskeletal System',
      ecosystemDriver: 'Ergonomic load, UV-D vitamin synthesis, gravity & occupational biomechanics',
    }
  }
  return {
    molecule: 'Structural keratin/collagen, inflammatory mediators & cellular ATP',
    organelle: 'Endoplasmic reticulum, mitochondria & vesicular transport',
    cell: 'Specialized epithelial, stromal & resident immune cells',
    tissue: 'Stratified epithelial / specialized organ parenchyma & microvasculature',
    organ: `${entry.system} target organ`,
    organSystem: entry.system,
    ecosystemDriver: 'Ambient climate, UV radiation, allergen/pathogen exposome & community environment',
  }
}

export function simulateSkdiDisease(req: SkdiDiseaseSimulationRequest): SkdiDiseaseSimulationResult {
  const s = clamp(req.severity01, 0, 1)
  const name = req.disease.disease.toLowerCase()
  const sub = (req.disease.subsection ?? '').toLowerCase()
  const sys = req.disease.system

  const inp: SimInput = { ...NORMAL }

  // Deterministic mechanistic perturbation across all 732 diseases by system + pathology keywords
  if (/syok|sepsis|anafilak/.test(name)) {
    inp.heartRate += Math.round(58 * s)
    inp.svr *= 1 - 0.52 * s
    inp.bloodVolume *= 1 - 0.18 * s
    inp.vo2 += Math.round(140 * s)
    inp.shuntFraction += 0.14 * s
  } else if (/infark|gagal jantung|kardiomiopati|miokarditis/.test(name)) {
    inp.heartRate += Math.round(42 * s)
    inp.contractility *= 1 - 0.55 * s
    inp.svr *= 1 + 0.35 * s
    inp.shuntFraction += 0.12 * s
    inp.respRate += Math.round(12 * s)
  } else if (/hipertensi|preeklamp|eklamp/.test(name)) {
    inp.svr *= 1 + 0.68 * s
    inp.heartRate += Math.round(14 * s)
    inp.renalFunction *= 1 - 0.22 * s
  } else if (/anemia|perdarahan|hemorag|dengue|dbd|malaria|thalasemia|leukemia/.test(name)) {
    inp.hemoglobin -= 7.5 * s
    inp.heartRate += Math.round(38 * s)
    inp.bloodVolume *= 1 - 0.22 * s
    inp.respRate += Math.round(8 * s)
  } else if (/asma|ppok|bronkitis|bronkiolitis|emfisema/.test(name)) {
    inp.deadSpaceFraction += 0.28 * s
    inp.shuntFraction += 0.12 * s
    inp.respRate += Math.round(16 * s)
    inp.tidalVolume -= Math.round(140 * s)
    inp.heartRate += Math.round(28 * s)
  } else if (/pneumonia|ards|edema paru|tb|tuberkulosis|emboli paru|pneumotoraks|efusi/.test(name) || sys === 'Respirasi') {
    inp.shuntFraction += 0.28 * s
    inp.deadSpaceFraction += 0.16 * s
    inp.respRate += Math.round(18 * s)
    inp.heartRate += Math.round(30 * s)
    inp.vo2 += Math.round(70 * s)
  } else if (/ginjal|gagal ginjal|nefr|uremia|glomerulo/.test(name) || sys === 'Ginjal & Saluran Kemih') {
    inp.renalFunction *= 1 - 0.78 * s
    inp.bloodVolume *= 1 + 0.16 * s
    inp.svr *= 1 + 0.32 * s
    inp.hemoglobin -= 3.2 * s
  } else if (/diabetes|ketoasidosis|tiroid|hipertiroid|sepsis/.test(name) || sys === 'Endokrin & Metabolik') {
    inp.vo2 += Math.round(160 * s)
    inp.vco2 += Math.round(135 * s)
    inp.heartRate += Math.round(34 * s)
    inp.respRate += Math.round(12 * s)
    inp.bloodVolume *= 1 - 0.16 * s
  } else if (/stroke|kejang|epilepsi|meningitis|ensefalitis|koma|trauma kepala/.test(name) || sys === 'Saraf (Neurologi)') {
    inp.svr *= 1 + 0.35 * s
    inp.heartRate += Math.round(22 * s)
    inp.respRate += Math.round(8 * s)
    inp.vo2 += Math.round(65 * s)
  } else if (/diare|kolera|gastroenteritis|dehidrasi|sirosis|hepatitis|peritonitis/.test(name) || sys === 'Gastrointestinal & Hepatobilier') {
    inp.bloodVolume *= 1 - 0.28 * s
    inp.heartRate += Math.round(34 * s)
    inp.svr *= 1 + 0.22 * s
    inp.renalFunction *= 1 - 0.25 * s
  } else if (/infeksi|demam|virus|bakteri/.test(sub) || /demam|infeksi|tifoid|abses/.test(name)) {
    inp.heartRate += Math.round(30 * s)
    inp.vo2 += Math.round(110 * s)
    inp.vco2 += Math.round(90 * s)
    inp.svr *= 1 - 0.22 * s
    inp.respRate += Math.round(9 * s)
  } else if (sys === 'Kardiovaskular') {
    inp.heartRate += Math.round(28 * s)
    inp.contractility *= 1 - 0.28 * s
    inp.svr *= 1 + 0.25 * s
  } else {
    // General physiological stress response (pain, inflammation, autonomic activation)
    inp.heartRate += Math.round(22 * s)
    inp.respRate += Math.round(6 * s)
    inp.svr *= 1 + 0.14 * s
    inp.vo2 += Math.round(55 * s)
  }

  // Apply environmental modifiers if provided
  const pm25 = clamp(req.pm25UgM3 ?? 10, 0, 300)
  const altM = clamp(req.altitudeM ?? 0, 0, 5500)
  if (pm25 > 15) {
    inp.shuntFraction += Math.min(0.14, ((pm25 - 15) / 300) * 0.14)
    inp.deadSpaceFraction += Math.min(0.16, ((pm25 - 15) / 300) * 0.16)
  }
  if (altM > 0) {
    const patm = 760 * Math.exp(-altM / 8400)
    inp.fio2 = Number(clamp(inp.fio2 * Math.max(0.35, (patm - 47) / 713), 0.09, 1).toFixed(3))
  }

  // Apply user live overrides last so user numbers ALWAYS win
  if (req.overrides) {
    Object.assign(inp, req.overrides)
  }

  // Keep physically bounded
  inp.heartRate = Math.round(clamp(inp.heartRate, 35, 200))
  inp.contractility = Number(clamp(inp.contractility, 0.25, 1.9).toFixed(2))
  inp.bloodVolume = Number(clamp(inp.bloodVolume, 0.45, 1.4).toFixed(2))
  inp.svr = Number(clamp(inp.svr, 0.3, 2.4).toFixed(2))
  inp.hemoglobin = Number(clamp(inp.hemoglobin, 4.5, 20).toFixed(1))
  inp.respRate = Math.round(clamp(inp.respRate, 6, 48))
  inp.tidalVolume = Math.round(clamp(inp.tidalVolume, 200, 950))
  inp.fio2 = Number(clamp(inp.fio2, 0.09, 1.0).toFixed(3))
  inp.shuntFraction = Number(clamp(inp.shuntFraction, 0.01, 0.65).toFixed(3))
  inp.deadSpaceFraction = Number(clamp(inp.deadSpaceFraction, 0.15, 0.78).toFixed(3))
  inp.renalFunction = Number(clamp(inp.renalFunction, 0.08, 1.25).toFixed(2))

  const simOutput = simulate(inp)

  // Live coupled CAD/CAE biomedical engineering telemetry
  const massKg = clamp(req.bodyMassKg ?? 70, 25, 180)
  const loadKg = clamp(req.handheldLoadKg ?? 5, 0, 50)
  const bendRad = (clamp(req.trunkBendDeg ?? 25, 0, 80) * Math.PI) / 180
  const upperMass = massKg * 0.54
  const lumbarMomentNm = (upperMass * 9.81 * 0.19 + loadKg * 9.81 * 0.38) * Math.sin(bendRad)
  const erectorSpinaeN = lumbarMomentNm / 0.055
  const lumbarL4L5CompressionN = Math.round(erectorSpinaeN + (upperMass + loadKg) * 9.81 * Math.cos(bendRad))
  const cardiacStrokeWorkJ = Number(((simOutput.map * 133.322) * (simOutput.strokeVolume * 1e-6)).toFixed(2))
  const oxygenDeliveryMarginPct = Math.round((simOutput.do2 / Math.max(120, inp.vo2)) * 25)

  return {
    disease: req.disease,
    targetAtlasLayer: targetLayerForSystem(sys),
    cascade: cascadeForEntry(req.disease),
    simInput: inp,
    simOutput,
    cadCae: {
      poiseuilleResistanceRatio: Number(inp.svr.toFixed(2)),
      cardiacStrokeWorkJ,
      oxygenDeliveryMarginPct,
      lumbarL4L5CompressionN,
    },
    truthClass: 'EDUCATIONAL_MULTISCALE_DISEASE_MODEL',
  }
}
