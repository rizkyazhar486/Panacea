// Cardiovascular vertical slice: whole body → heart → myocardium → cardiomyocyte → sarcomere/SR/T-tubule → channels → EC coupling → genes.
// Hierarchy note: `parentId` is hierarchical context (part_of for structures; for pathway/gene nodes, the cell type in which the cited function is described).
// Typed biological relations live only in `edges`. Every reference has a record in data/verified-citations/concept-graph.json that says
// what was checked. A checked reference is not a clinical review of the statement that cites it.
import { CONCEPT_GRAPH_SCHEMA_VERSION, type ConceptEdge, type ConceptGraphSpec, type ConceptNode, type ScientificReference, type VisualizationBinding } from '../model/types.ts'

const REFS: ScientificReference[] = [
  { id: 'ref:openstax-ap2e', kind: 'open_textbook', citation: 'OpenStax. Anatomy and Physiology 2e (ch. 10 Muscle Tissue; ch. 19 The Cardiovascular System: The Heart). Rice University.', url: 'https://openstax.org/books/anatomy-and-physiology-2e', license: 'CC BY-NC-SA 4.0; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:bers-2002', kind: 'peer_reviewed', citation: 'Bers DM. Cardiac excitation–contraction coupling. Nature 2002;415:198–205.', doi: '10.1038/415198a', pmid: '11805843', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:gambardella-2018', kind: 'peer_reviewed', citation: 'Gambardella J, Trimarco B, Iaccarino G, Santulli G. New Insights in Cardiac Calcium Handling and Excitation-Contraction Coupling. Adv Exp Med Biol 2018;1067:373-385.', doi: '10.1007/5584_2017_106', pmid: '28956314', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:lu-pu-2020', kind: 'peer_reviewed', citation: 'Lu F, Pu WT. The architecture and function of cardiac dyads. Biophys Rev 2020;12(4):1007-1017.', doi: '10.1007/s12551-020-00729-x', pmid: '32661902', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:crocini-2021', kind: 'peer_reviewed', citation: 'Crocini C, Gotthardt M. Cardiac sarcomere mechanics in health and disease. Biophys Rev 2021;13(5):637-652.', doi: '10.1007/s12551-021-00840-7', pmid: '34745372', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:ragusa-2024', kind: 'peer_reviewed', citation: 'Ragusa R, Caselli C. Focus on cardiac troponin complex: From gene expression to cardiomyopathy. Genes Dis 2024;11(6):101263.', doi: '10.1016/j.gendis.2024.101263',
    pmid: '39211905', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:esc-hf-2021', kind: 'peer_reviewed', citation: 'McDonagh TA et al. 2021 ESC Guidelines for the diagnosis and treatment of acute and chronic heart failure. Eur Heart J 2021;42:3599–3726.', doi: '10.1093/eurheartj/ehab368', pmid: '34447992', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:hgnc-symbols', kind: 'curated_database', citation: 'HUGO Gene Nomenclature Committee (HGNC). Approved gene symbols RYR2, CACNA1C, ATP2A2, TNNC1.', url: 'https://www.genenames.org', license: 'CC0', verification: 'verified_in_repo' },
  { id: 'ref:hgnc-myh7', kind: 'curated_database', citation: 'HUGO Gene Nomenclature Committee (HGNC). Approved gene symbol MYH7 (myosin heavy chain 7).', url: 'https://www.genenames.org/data/gene-symbol-report/#!/hgnc_id/HGNC:7577', license: 'CC0', verification: 'verified_in_repo' },
  { id: 'ref:geisterfer-lowrance-1990', kind: 'peer_reviewed', citation: 'Geisterfer-Lowrance AA, Kass S, Tanigawa G, et al. A molecular basis for familial hypertrophic cardiomyopathy: a beta cardiac myosin heavy chain gene missense mutation. Cell 1990;62(5):999-1006.', doi: '10.1016/0092-8674(90)90274-i',
    pmid: '1975517', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:xu-2021', kind: 'peer_reviewed', citation: 'Xu X, Kaindl J, Clark MJ, et al. Binding pathway determines norepinephrine selectivity for the human β1AR over β2AR. Cell Res 2021;31(5):569-579.', doi: '10.1038/s41422-020-00424-2', pmid: '33093660', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:myagmar-2017', kind: 'peer_reviewed', citation: 'Myagmar BE, Flynn JM, Cowley PM, et al. Adrenergic Receptors in Individual Ventricular Myocytes. Circ Res 2017;120(7):1103-1115.', doi: '10.1161/CIRCRESAHA.117.310520', pmid: '28219977', license: 'publisher copyright; cited only, no text reproduced', verification: 'verified_in_repo' },
  { id: 'ref:ncbi-gene-ryr2', kind: 'curated_database', citation: 'NCBI Gene. RYR2, Homo sapiens. Gene ID 6262.', url: 'https://www.ncbi.nlm.nih.gov/gene/6262', ncbiGene: '6262', license: 'NCBI public domain data', verification: 'verified_in_repo' },
  { id: 'ref:ncbi-gene-tnnc1', kind: 'curated_database', citation: 'NCBI Gene. TNNC1, Homo sapiens. Gene ID 7134.', url: 'https://www.ncbi.nlm.nih.gov/gene/7134', ncbiGene: '7134', license: 'NCBI public domain data', verification: 'verified_in_repo' },
]

const NO3D: VisualizationBinding = { representation: 'schematic', spatialPrecision: 'none', note: 'Evidence-labelled educational schematic, not anatomical realism.' }
const CONCEPTUAL: VisualizationBinding = { representation: 'conceptual', spatialPrecision: 'none', note: 'Molecular concept; no spatial asset.' }
const HEART3D: VisualizationBinding = { representation: 'anatomical_3d', assetKey: 'adult_male.cardiovascular', spatialPrecision: 'organ_level', note: 'Organ-level mesh only; substructure positions are not claimed.' }
const OS = ['ref:openstax-ap2e'], BERS = ['ref:bers-2002'], BOTH = ['ref:openstax-ap2e', 'ref:bers-2002']
const CALCIUM = ['ref:gambardella-2018', 'ref:lu-pu-2020'], DYAD = ['ref:lu-pu-2020'], TROPONIN = ['ref:ragusa-2024'], CROCINI = ['ref:crocini-2021']

// Pure: builds a node and touches nothing else. Without the annotation Rollup keeps the whole spec (the spread reads its
// argument) in every bundle that imports this domain's index, used or not.
const n = /* @__NO_SIDE_EFFECTS__ */ (x: Omit<ConceptNode, 'learningObjectives'> & { learningObjectives?: readonly string[] }): ConceptNode => ({ learningObjectives: [], ...x })

const NODES: ConceptNode[] = [
  n({ id: 'pcg:human_body', label: 'Human body', scale: 'whole_body', parentId: null, definition: 'The whole organism, root of the anatomical hierarchy.', referenceIds: OS, visualization: { representation: 'anatomical_3d', assetKey: 'adult_male.surface', spatialPrecision: 'organ_level' } }),
  n({ id: 'pcg:cardiovascular_system', label: 'Cardiovascular system', scale: 'organ_system', parentId: 'pcg:human_body', ontologyId: 'UBERON:0004535', definition: 'Heart and vessels that circulate blood.', referenceIds: OS, visualization: HEART3D }),
  n({ id: 'pcg:heart', label: 'Heart', scale: 'organ', parentId: 'pcg:cardiovascular_system', ontologyId: 'UBERON:0000948', definition: 'Four-chambered muscular pump that drives blood through the pulmonary and systemic circuits.', function: 'Generates pressure to propel blood.', referenceIds: OS, visualization: HEART3D, learningObjectives: ['Name the four chambers and the great vessels they connect to.'] }),
  n({ id: 'pcg:left_ventricle', label: 'Left ventricle', scale: 'substructure', parentId: 'pcg:heart', ontologyId: 'UBERON:0002084', definition: 'Chamber that ejects blood into the aorta for the systemic circulation.', function: 'Systemic pressure pump; stroke volume is the volume ejected per beat.', referenceIds: OS, visualization: NO3D, learningObjectives: ['Compute cardiac output from heart rate and stroke volume with correct units.'] }),
  n({ id: 'pcg:cardiac_conduction_system', label: 'Cardiac conduction system', scale: 'substructure', parentId: 'pcg:heart', definition: 'Specialised myocardial cells (sinoatrial node, atrioventricular node, His–Purkinje fibres) that initiate and coordinate the heartbeat.', referenceIds: OS, visualization: NO3D }),
  n({ id: 'pcg:coronary_arteries', label: 'Coronary arteries', scale: 'substructure', parentId: 'pcg:heart', ontologyId: 'UBERON:0001621', definition: 'Arteries arising from the aortic root that perfuse the myocardium.', referenceIds: OS, visualization: NO3D }),
  n({ id: 'pcg:myocardium', label: 'Myocardium', scale: 'tissue', parentId: 'pcg:heart', ontologyId: 'UBERON:0002349', definition: 'Cardiac muscle layer of the heart wall.', referenceIds: [...OS, ...CROCINI], visualization: NO3D }),
  n({ id: 'pcg:cardiomyocyte', label: 'Cardiomyocyte', scale: 'cell', parentId: 'pcg:myocardium', ontologyId: 'CL:0000746', definition: 'Striated, typically uninucleate or binucleate contractile cell of the myocardium joined by intercalated discs.', function: 'Converts an electrical action potential into force via excitation–contraction coupling.', referenceIds: [...BOTH, ...CALCIUM, ...CROCINI], visualization: NO3D, learningObjectives: ['Describe how a cardiomyocyte action potential triggers contraction.'] }),
  n({ id: 'pcg:sarcomere', label: 'Sarcomere', scale: 'organelle', parentId: 'pcg:cardiomyocyte', ontologyId: 'GO:0030017', definition: 'Repeating contractile unit of the myofibril formed by overlapping thin (actin) and thick (myosin) filaments.', referenceIds: [...OS, ...CROCINI, ...TROPONIN], visualization: NO3D }),
  n({ id: 'pcg:sarcoplasmic_reticulum', label: 'Sarcoplasmic reticulum', scale: 'organelle', parentId: 'pcg:cardiomyocyte', ontologyId: 'GO:0016529', definition: 'Specialised endoplasmic reticulum that stores and releases the calcium used for contraction.', referenceIds: BOTH, visualization: NO3D }),
  n({ id: 'pcg:sarcolemma_t_tubule', label: 'Sarcolemma and T-tubules', scale: 'organelle', parentId: 'pcg:cardiomyocyte', definition: 'Plasma membrane and its transverse invaginations that bring the action potential close to the sarcoplasmic reticulum.', referenceIds: BOTH, visualization: NO3D }),
  n({ id: 'pcg:mitochondrion', label: 'Mitochondrion', scale: 'organelle', parentId: 'pcg:cardiomyocyte', ontologyId: 'GO:0005739', definition: 'Organelle producing most of the ATP that fuels cross-bridge cycling and calcium re-uptake.', referenceIds: OS, visualization: NO3D }),
  n({ id: 'pcg:ltype_calcium_channel', label: 'L-type calcium channel', scale: 'molecular_structure', parentId: 'pcg:sarcolemma_t_tubule', definition: 'Voltage-gated channel admitting a small Ca²⁺ influx during the action potential plateau.', referenceIds: BERS, visualization: CONCEPTUAL }),
  n({ id: 'pcg:ryanodine_receptor_2', label: 'Ryanodine receptor 2 (RyR2)', scale: 'molecular_structure', parentId: 'pcg:sarcoplasmic_reticulum', definition: 'Ca²⁺-release channel of the sarcoplasmic reticulum, opened by trigger calcium.', referenceIds: [...BERS, ...CALCIUM], visualization: CONCEPTUAL }),
  n({ id: 'pcg:serca2a', label: 'SERCA2a', scale: 'molecular_structure', parentId: 'pcg:sarcoplasmic_reticulum', definition: 'ATP-driven pump returning cytosolic Ca²⁺ to the sarcoplasmic reticulum, enabling relaxation.', referenceIds: BERS, visualization: CONCEPTUAL }),
  n({ id: 'pcg:troponin_c', label: 'Troponin C', scale: 'molecular_structure', parentId: 'pcg:sarcomere', definition: 'Thin-filament protein that binds Ca²⁺ and permits actin–myosin interaction.', referenceIds: [...OS, ...TROPONIN], visualization: CONCEPTUAL }),
  n({ id: 'pcg:excitation_contraction_coupling', label: 'Excitation–contraction coupling', scale: 'pathway', parentId: 'pcg:cardiomyocyte', ontologyId: 'GO:0060048', definition: 'Calcium-induced calcium release: depolarisation opens L-type channels, trigger Ca²⁺ opens RyR2, released Ca²⁺ binds troponin C to start contraction; SERCA2a and extrusion restore diastolic calcium.', function: 'Couples membrane excitation to force generation.', pathophysiology: 'Altered calcium handling is discussed in the cited review in the context of heart failure; no diagnostic inference is made here.', referenceIds: BOTH, visualization: { representation: 'schematic', spatialPrecision: 'none', note: 'Educational pathway diagram.' }, learningObjectives: ['Order the steps of calcium-induced calcium release.', 'Explain why relaxation needs ATP.'] }),
  n({ id: 'pcg:cardiac_dyad', label: 'Cardiac dyad', scale: 'organelle', parentId: 'pcg:cardiomyocyte', definition: 'Junction where a T-tubule lies against the junctional sarcoplasmic reticulum, so that calcium entry can trigger calcium release.', referenceIds: DYAD, visualization: NO3D }),
  n({ id: 'pcg:junctional_sarcoplasmic_reticulum', label: 'Junctional sarcoplasmic reticulum', scale: 'organelle', parentId: 'pcg:cardiomyocyte', definition: 'Part of the sarcoplasmic reticulum that faces a T-tubule and holds the ryanodine receptors.', referenceIds: DYAD, visualization: NO3D }),
  n({ id: 'pcg:cardiac_troponin_complex', label: 'Cardiac troponin complex', scale: 'molecular_structure', parentId: 'pcg:sarcomere', ontologyId: 'GO:1990584', definition: 'Regulatory complex of the thin filament made of troponin C, troponin I and troponin T.', referenceIds: TROPONIN, visualization: CONCEPTUAL }),
  n({ id: 'pcg:cytosolic_calcium', label: 'Cytosolic calcium', scale: 'molecular_structure', parentId: 'pcg:cardiomyocyte', definition: 'Free Ca²⁺ in the cytosol. Its rise triggers contraction of the sarcomere.', referenceIds: CALCIUM, visualization: CONCEPTUAL }),
  n({ id: 'pcg:calcium_induced_calcium_release', label: 'Calcium-induced calcium release', scale: 'pathway', parentId: 'pcg:cardiomyocyte', definition: 'Ca²⁺ entering through L-type channels opens ryanodine receptors, which release more Ca²⁺ from the sarcoplasmic reticulum.', referenceIds: CALCIUM, visualization: CONCEPTUAL }),
  n({ id: 'pcg:thin_filament_calcium_activation', label: 'Calcium-dependent thin-filament activation', scale: 'pathway', parentId: 'pcg:cardiomyocyte', definition: 'Ca²⁺ binding to troponin C lets myosin cross-bridges interact with the thin filament.', referenceIds: TROPONIN, visualization: CONCEPTUAL }),
  n({ id: 'pcg:beta1_adrenergic_receptor', label: 'Beta-1 adrenergic receptor', scale: 'molecular_structure', parentId: 'pcg:cardiomyocyte', definition: 'Receptor for epinephrine and norepinephrine, with about tenfold selectivity for norepinephrine over the beta-2 receptor. In mice it is present in every ventricular myocyte.', referenceIds: ['ref:xu-2021', 'ref:myagmar-2017'], visualization: CONCEPTUAL }),
  n({ id: 'pcg:gene_cacna1c', label: 'CACNA1C', scale: 'gene', parentId: 'pcg:cardiomyocyte', definition: 'Gene encoding the pore-forming α1C subunit of the cardiac L-type calcium channel.', referenceIds: ['ref:hgnc-symbols'], visualization: CONCEPTUAL }),
  n({ id: 'pcg:gene_ryr2', label: 'RYR2', scale: 'gene', parentId: 'pcg:cardiomyocyte', definition: 'Gene encoding ryanodine receptor 2.', referenceIds: ['ref:hgnc-symbols', 'ref:ncbi-gene-ryr2'], visualization: CONCEPTUAL }),
  n({ id: 'pcg:gene_tnnc1', label: 'TNNC1', scale: 'gene', parentId: 'pcg:cardiomyocyte', definition: 'Gene encoding cardiac troponin C.', referenceIds: ['ref:hgnc-symbols', 'ref:ncbi-gene-tnnc1'], visualization: CONCEPTUAL }),
  n({ id: 'pcg:gene_atp2a2', label: 'ATP2A2', scale: 'gene', parentId: 'pcg:cardiomyocyte', definition: 'Gene encoding SERCA2 (SERCA2a is the cardiac splice isoform).', referenceIds: ['ref:hgnc-symbols'], visualization: CONCEPTUAL }),
  n({ id: 'pcg:gene_myh7', label: 'MYH7', scale: 'gene', parentId: 'pcg:cardiomyocyte', definition: 'Gene encoding the beta-cardiac myosin heavy chain; a missense mutation in it can cause familial hypertrophic cardiomyopathy.', referenceIds: ['ref:hgnc-myh7', 'ref:geisterfer-lowrance-1990'], visualization: CONCEPTUAL }),
]

const e = (from: string, type: ConceptEdge['type'], to: string, referenceIds: readonly string[], grade: ConceptEdge['grade'] = 'established', note?: string): ConceptEdge => ({ from, type, to, grade, referenceIds, ...(note ? { note } : {}) })
const EC = 'pcg:excitation_contraction_coupling'

const EDGES: ConceptEdge[] = [
  e('pcg:heart', 'composed_of_tissue', 'pcg:myocardium', OS),
  e('pcg:heart', 'supplied_by', 'pcg:coronary_arteries', OS),
  e('pcg:left_ventricle', 'supplied_by', 'pcg:coronary_arteries', OS),
  e('pcg:myocardium', 'contains_cell_type', 'pcg:cardiomyocyte', OS),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:sarcomere', OS),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:sarcoplasmic_reticulum', BOTH),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:sarcolemma_t_tubule', BOTH),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:mitochondrion', OS),
  e('pcg:ltype_calcium_channel', 'participates_in', EC, BERS),
  e('pcg:ryanodine_receptor_2', 'participates_in', EC, BERS),
  e('pcg:serca2a', 'participates_in', EC, BERS),
  e('pcg:troponin_c', 'participates_in', EC, OS),
  e('pcg:ltype_calcium_channel', 'encoded_by', 'pcg:gene_cacna1c', ['ref:hgnc-symbols']),
  e('pcg:ryanodine_receptor_2', 'encoded_by', 'pcg:gene_ryr2', ['ref:hgnc-symbols']),
  e('pcg:serca2a', 'encoded_by', 'pcg:gene_atp2a2', ['ref:hgnc-symbols']),
  e('pcg:troponin_c', 'encoded_by', 'pcg:gene_tnnc1', ['ref:hgnc-symbols', 'ref:ragusa-2024']),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:cardiac_dyad', DYAD),
  e('pcg:cardiomyocyte', 'contains_organelle', 'pcg:junctional_sarcoplasmic_reticulum', DYAD),
  e('pcg:ltype_calcium_channel', 'participates_in', 'pcg:calcium_induced_calcium_release', DYAD),
  e('pcg:ryanodine_receptor_2', 'participates_in', 'pcg:calcium_induced_calcium_release', CALCIUM),
  e('pcg:calcium_induced_calcium_release', 'regulates', 'pcg:cytosolic_calcium', CALCIUM),
  e('pcg:cytosolic_calcium', 'regulates', 'pcg:thin_filament_calcium_activation', TROPONIN),
  e('pcg:cardiac_troponin_complex', 'participates_in', 'pcg:thin_filament_calcium_activation', TROPONIN),
  e('pcg:troponin_c', 'participates_in', 'pcg:thin_filament_calcium_activation', TROPONIN),
]

export const CARDIOVASCULAR_SPEC: ConceptGraphSpec = { schemaVersion: CONCEPT_GRAPH_SCHEMA_VERSION, datasetVersion: '2027.01.01-cardio5', references: REFS, nodes: NODES, edges: EDGES }
