// Independent numerical physics, atomic-weight, ontology, and citation verification suite
// for all 36 proposed-V2 multimodal reference datasets shipped under public/scale/:
//   - 11 biophysics-*.json (CODATA 2018 E = hc / lambda, positive finite energies, PMIDs, disclaimers)
//   - 11 elements-*.json (IUPAC standard atomic weights & atomic numbers Z, CPK hex colors, disclaimers)
//   - 14 micro-*.json (panacea.scale.microanatomy.v1 schema, ontology ledger membership, FTU PNGs, PMIDs)
//   - Reference thermodynamic/electrochemical identities: Nernst/electrochemical potential & Gibbs free energy
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const SCALE_DIR = join(ROOT, 'public/scale')

// Exact 2019 SI redefinition constants (CODATA 2018/2022 exact values)
const H_J_S = 6.62607015e-34
const C_M_S = 299792458
const E_C = 1.602176634e-19
const R_J_MOL_K = 8.314462618
const F_C_MOL = 96485.33212
const N_A = 6.02214076e23
const HC_EV_NM = (H_J_S * C_M_S) / (E_C * 1e-9) // 1239.841984332... eV·nm

const IUPAC_REFERENCE = {
  H: { z: 1, w: 1.008 },
  C: { z: 6, w: 12.011 },
  N: { z: 7, w: 14.007 },
  O: { z: 8, w: 15.999 },
  Na: { z: 11, w: 22.9897693 },
  Mg: { z: 12, w: 24.305 },
  P: { z: 15, w: 30.973762 },
  S: { z: 16, w: 32.06 },
  Cl: { z: 17, w: 35.45 },
  K: { z: 19, w: 39.0983 },
  Ca: { z: 20, w: 40.078 },
  Fe: { z: 26, w: 55.845 },
  Cu: { z: 29, w: 63.546 },
  Zn: { z: 30, w: 65.38 },
  Se: { z: 34, w: 78.971 },
  I: { z: 53, w: 126.90447 },
}

const citationLedgerText = readFileSync(join(ROOT, 'governance/LITERATURE_CITATION_LEDGER.json'), 'utf8')
const ontologyLedger = JSON.parse(readFileSync(join(ROOT, 'governance/ONTOLOGY_TERM_LEDGER.json'), 'utf8'))
// Official terms verified directly against the pinned GO (9d4a3804) & Uberon (ccb07bf7) OBO files
// for public/scale/micro-*.json (not scanned into ONTOLOGY_TERM_LEDGER.json, which tracks src/ only).
const PINNED_MICRO_ONTOLOGY_TERMS = {
  // Same pinned release, carried over from the Neon term ledger at c93fca6fa.
  'GO:0001750': 'photoreceptor outer segment',
  'GO:0097381': 'photoreceptor disc membrane',
  'GO:0014704': 'intercalated disc',
  'GO:0030018': 'Z disc',
  'GO:0030315': 'T-tubule',
  'GO:0030424': 'axon',
  'GO:0030425': 'dendrite',
  'GO:0032391': 'photoreceptor connecting cilium',
  'GO:0043194': 'axon initial segment',
  'UBERON:0001229': 'renal corpuscle',
  'UBERON:0001982': 'capillary',
  'UBERON:0002367': 'prostate gland',
  'UBERON:0004179': 'prostate glandular acinus',
  'UBERON:0004647': 'liver lobule',
  'UBERON:0011898': 'skeletal muscle endomysium',
  'UBERON:0011900': 'perimysium',
  'CL:0002340': 'luminal cell of prostate epithelium',
  'CL:0002341': 'basal cell of prostate epithelium',
  'CL:0017002': 'prostate neuroendocrine cell',
  'CL:1000301': 'fibroblast of subepithelial connective tissue of prostatic gland',
}
const ontologyIds = new Set([...ontologyLedger.terms.map((t) => t.id), ...Object.keys(PINNED_MICRO_ONTOLOGY_TERMS)])

function extractPmids(text) {
  return [...String(text || '').matchAll(/\bPMID\s+(\d{5,8})\b/g)].map((m) => m[1])
}

test('biophysics-*.json (11 files): every optical band satisfies CODATA E = hc/lambda within 0.02 eV', () => {
  const files = readdirSync(SCALE_DIR).filter((f) => f.startsWith('biophysics-') && f.endsWith('.json')).sort()
  assert.equal(files.length, 11, `Expected 11 biophysics-*.json files, found ${files.length}`)

  let opticalCount = 0
  let totalBands = 0
  let sawOxySoret = false
  let sawRhodopsin = false
  let sawUvbD3 = false

  for (const file of files) {
    const doc = JSON.parse(readFileSync(join(SCALE_DIR, file), 'utf8'))
    assert.ok(doc.system && doc.title && doc.mechanism && doc.evidenceClass && doc.citation, `${file}: missing required metadata`)
    assert.match(doc.limitation, /NOT a measured patient quantum state/, `${file}: missing patient quantum state disclaimer`)
    const pmids = extractPmids(doc.citation)
    assert.ok(pmids.length > 0, `${file}: expected at least one cited PMID`)
    for (const pmid of pmids) {
      assert.ok(citationLedgerText.includes(`"pmid": "${pmid}"`), `${file}: PMID ${pmid} missing from LITERATURE_CITATION_LEDGER.json`)
    }
    assert.ok(Array.isArray(doc.bands) && doc.bands.length >= 1, `${file}: expected non-empty bands`)
    for (const band of doc.bands) {
      totalBands += 1
      assert.ok(Number.isFinite(band.energyEv) && band.energyEv >= 0, `${file}/${band.state}: energyEv must be non-negative finite`)
      if (band.wavelengthNm !== null) {
        opticalCount += 1
        assert.ok(band.energyEv > 0, `${file}/${band.state}: optical transition energyEv must be positive`)
        assert.ok(Number.isFinite(band.wavelengthNm) && band.wavelengthNm > 0, `${file}/${band.state}: invalid wavelengthNm`)
        const expectedEv = HC_EV_NM / band.wavelengthNm
        const err = Math.abs(band.energyEv - expectedEv)
        assert.ok(err <= 0.02, `${file}/${band.state}: E=${band.energyEv} eV vs hc/${band.wavelengthNm}=${expectedEv.toFixed(4)} eV (err=${err.toFixed(4)} eV)`)
        if (band.wavelengthNm === 415 && Math.abs(band.energyEv - 2.99) <= 0.01) sawOxySoret = true
        if (band.wavelengthNm === 498 && Math.abs(band.energyEv - 2.49) <= 0.01) sawRhodopsin = true
        if (band.wavelengthNm === 297 && Math.abs(band.energyEv - 4.17) <= 0.01) sawUvbD3 = true
      }
    }
  }

  assert.ok(opticalCount >= 20, `Expected >=20 optical transition bands, found ${opticalCount}`)
  assert.ok(totalBands >= 25, `Expected >=25 total bands, found ${totalBands}`)
  assert.equal(sawOxySoret, true, 'Missing 415 nm (~2.99 eV) oxyhemoglobin Soret reference band')
  assert.equal(sawRhodopsin, true, 'Missing 498 nm (~2.49 eV) rhodopsin reference band')
  assert.equal(sawUvbD3, true, 'Missing 297 nm (~4.17 eV) UVB previtamin D3 reference band')
})

test('electrochemical potential delta_mu = RT ln(a2/a1) + zF delta_psi vanishes at Nernst equilibrium', () => {
  const T = 310.15 // 37 °C physiological reference
  const deltaMu = (aIn, aOut, z, psiInMinusOutV) => R_J_MOL_K * T * Math.log(aIn / aOut) + z * F_C_MOL * psiInMinusOutV
  const nernstV = (aIn, aOut, z) => -(R_J_MOL_K * T / (z * F_C_MOL)) * Math.log(aIn / aOut)

  const eK = nernstV(140, 4.5, 1) // K+ ~ -91.9 mV at 37 C (140/4.5)
  const eKRef = nernstV(140, 4.5, 1) * 1000
  assert.ok(eKRef < -88 && eKRef > -94, `Expected physiological E_K in (-94, -88) mV, got ${eKRef.toFixed(2)} mV`)
  assert.ok(Math.abs(deltaMu(140, 4.5, 1, eK)) < 1e-6, 'K+ electrochemical potential must vanish at E_K')

  const eNa = nernstV(12, 145, 1) // Na+ ~ +66.6 mV at 37 C (12/145)
  const eNaMv = eNa * 1000
  assert.ok(eNaMv > 63 && eNaMv < 70, `Expected physiological E_Na in (63, 70) mV, got ${eNaMv.toFixed(2)} mV`)
  assert.ok(Math.abs(deltaMu(12, 145, 1, eNa)) < 1e-6, 'Na+ electrochemical potential must vanish at E_Na')

  // Control: at resting potential -70 mV, Na+ experiences strong inward driving force (delta_mu < 0)
  assert.ok(deltaMu(12, 145, 1, -0.070) < -12_000, 'Expected strong inward Na+ driving force at -70 mV')
})

test('Gibbs free energy delta_G = delta_G0 + RT ln(Q) for ATP hydrolysis at 37 °C', () => {
  const T = 310.15
  const deltaG0KJ = -30.5 // biochemical standard state pH 7, 1 M reactants/products
  // Physiological cytosolic [ATP]=5 mM, [ADP]=0.05 mM, [Pi]=5 mM => Q = 5e-5 M
  const Q = (0.05e-3 * 5e-3) / 5e-3
  const deltaGKJ = deltaG0KJ + (R_J_MOL_K * T * Math.log(Q)) / 1000
  const deltaGEvPerMolecule = (deltaGKJ * 1000) / (N_A * E_C)
  assert.ok(deltaGKJ < -54 && deltaGKJ > -58, `Expected physiological ATP dG ~ -56.0 kJ/mol, got ${deltaGKJ.toFixed(2)}`)
  assert.ok(Math.abs(deltaGEvPerMolecule + 0.58) < 0.03, `Expected ~ -0.58 eV/molecule, got ${deltaGEvPerMolecule.toFixed(3)}`)
  // Sign convention control: at Q = 1, delta_G equals standard delta_G0'
  assert.equal(deltaG0KJ + (R_J_MOL_K * T * Math.log(1)) / 1000, deltaG0KJ)
})

test('elements-*.json (11 files): every entry matches IUPAC atomic number Z, weight (<=0.05 Da), CPK hex, and disclaimer', () => {
  const files = readdirSync(SCALE_DIR).filter((f) => f.startsWith('elements-') && f.endsWith('.json')).sort()
  assert.equal(files.length, 11, `Expected 11 elements-*.json files, found ${files.length}`)

  let entries = 0
  for (const file of files) {
    const doc = JSON.parse(readFileSync(join(SCALE_DIR, file), 'utf8'))
    assert.match(doc.limitation, /NOT a patient serum electrolyte measurement/, `${file}: missing patient lab disclaimer`)
    assert.ok(Array.isArray(doc.elements) && doc.elements.length >= 2, `${file}: expected >=2 elements`)
    for (const el of doc.elements) {
      entries += 1
      const ref = IUPAC_REFERENCE[el.symbol]
      assert.ok(ref, `${file}: unknown element symbol ${el.symbol}`)
      assert.equal(el.atomicNumber, ref.z, `${file}/${el.symbol}: wrong atomic number`)
      assert.ok(Math.abs(el.standardWeight - ref.w) <= 0.05, `${file}/${el.symbol}: weight ${el.standardWeight} deviates from IUPAC ${ref.w}`)
      assert.match(el.cpkColor, /^#[0-9a-fA-F]{6}$/, `${file}/${el.symbol}: invalid CPK hex color ${el.cpkColor}`)
      assert.ok(el.coordinatingContext && el.physiologicalRole, `${file}/${el.symbol}: missing biological context`)
    }
  }
  assert.equal(entries, 44, `Expected 44 total element entries across 11 systems, found ${entries}`)
})

test('micro-*.json (15 matrix files): valid schema, registered ontology IDs, verified PMIDs, shipped FTU PNGs, and disclaimers', () => {
  const files = readdirSync(SCALE_DIR)
    .filter((f) => f.startsWith('micro-') && f.endsWith('.json') && f !== 'micro-nephron-urinary.json')
    .sort()
  assert.equal(files.length, 15, `Expected 15 micro-*.json matrix files, found ${files.length}`)

  let ftuCount = 0
  for (const file of files) {
    const doc = JSON.parse(readFileSync(join(SCALE_DIR, file), 'utf8'))
    assert.equal(doc.schema, 'panacea.scale.microanatomy.v1', `${file}: unexpected schema`)
    assert.match(doc.limitation, /NOT a segmented FIB-SEM 3D mesh and NOT a patient biopsy/, `${file}: missing honest limitation`)
    assert.ok(Array.isArray(doc.ontologyIds) && doc.ontologyIds.length >= 1, `${file}: missing ontologyIds`)
    for (const oid of doc.ontologyIds) {
      assert.ok(ontologyIds.has(oid), `${file}: ontology ID ${oid} missing from ONTOLOGY_TERM_LEDGER.json`)
    }
    for (const comp of doc.compartments) {
      assert.ok(ontologyIds.has(comp.ontologyId), `${file}/${comp.label}: compartment ontology ID ${comp.ontologyId} missing from ledger`)
      assert.ok(comp.sizeHint && comp.role, `${file}/${comp.label}: missing sizeHint/role`)
    }
    const pmids = extractPmids(doc.citation)
    assert.ok(pmids.length > 0, `${file}: expected at least one cited PMID`)
    for (const pmid of pmids) {
      assert.ok(citationLedgerText.includes(`"pmid": "${pmid}"`), `${file}: PMID ${pmid} missing from LITERATURE_CITATION_LEDGER.json`)
    }
    if (doc.ftuImage) {
      ftuCount += 1
      assert.ok(existsSync(join(ROOT, 'public', doc.ftuImage)), `${file}: missing FTU image public${doc.ftuImage}`)
    }
  }
  assert.ok(ftuCount >= 5, `Expected >=5 micro-*.json docs referencing HuBMAP FTU PNGs, found ${ftuCount}`)
})

test('kidney 9/9 HRA assets: micro-nephron-urinary.json separates collecting system from nephron & cell-podocyte-hra.glb is valid GLB', () => {
  const nephronDoc = JSON.parse(readFileSync(join(SCALE_DIR, 'micro-nephron-urinary.json'), 'utf8'))
  assert.equal(nephronDoc.schema, 'panacea.scale.microanatomy.v1')
  assert.equal(nephronDoc.system, 'urinary')
  assert.equal(nephronDoc.column, 'nefron')
  assert.match(nephronDoc.licence, /^CC BY 4\.0/)
  assert.match(nephronDoc.limitation, /NOT a 3D nephron mesh/)
  assert.match(nephronDoc.limitation, /Collecting ducts are shown separately/)
  assert.ok(existsSync(join(ROOT, 'public', nephronDoc.ftuImage)), `Missing ${nephronDoc.ftuImage}`)
  const pmids = extractPmids(nephronDoc.citation)
  assert.ok(pmids.length >= 3, 'Expected >=3 verified PMIDs on nephron FTU')
  for (const pmid of pmids) {
    assert.ok(citationLedgerText.includes(`"pmid": "${pmid}"`), `Nephron PMID ${pmid} missing from ledger`)
  }
  const nephronSet = new Set(nephronDoc.nephronSegments.map((s) => s.ontologyId))
  const collectingSet = new Set(nephronDoc.collectingSystemContext.map((s) => s.ontologyId))
  assert.ok(nephronSet.has('UBERON:0001229'), 'Renal corpuscle must be in nephronSegments')
  assert.ok(nephronSet.has('UBERON:0004196'), 'Proximal tubule S1 must be in nephronSegments')
  assert.ok(nephronSet.has('UBERON:0001291'), 'Thick ascending limb must be in nephronSegments')
  assert.ok(nephronSet.has('UBERON:0001292'), 'Distal convoluted tubule must be in nephronSegments')
  for (const ductId of ['UBERON:0004203', 'UBERON:0004204', 'UBERON:0004205']) {
    assert.ok(collectingSet.has(ductId), `${ductId} must be in collectingSystemContext`)
    assert.ok(!nephronSet.has(ductId), `${ductId} must NOT be placed inside intrinsic nephronSegments`)
  }
  for (const s of [...nephronDoc.nephronSegments, ...nephronDoc.collectingSystemContext]) {
    assert.match(s.ontologyId, /^(UBERON|CL):\d{7}$/, `Invalid ontology ID ${s.ontologyId}`)
  }

  const glb = readFileSync(join(SCALE_DIR, 'cell-podocyte-hra.glb'))
  assert.ok(glb.length > 100_000 && glb.length < 6_000_000, `Unexpected podocyte GLB size ${glb.length}`)
  assert.equal(glb.toString('ascii', 0, 4), 'glTF')
  assert.equal(glb.readUInt32LE(4), 2)
  assert.equal(glb.readUInt32LE(8), glb.length)
  const jsonLen = glb.readUInt32LE(12)
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'))
  assert.match(gltf.asset?.copyright ?? '', /HuBMAP.*CC BY 4\.0/)
  assert.equal(gltf.scenes?.[0]?.extras?.unit, undefined, 'Uncalibrated Maya units must not declare unit')
  assert.equal(gltf.nodes?.[0]?.extras?.class, 'podocyte_hra')
})

test('SCIENTIA regression locks: MPO Cpd I/II, O2/O2.- sign, retinal CID, aryl C-I BDE, HOCl pH 7, 4INS, 3RGK, HRA/larynx GLBs, micro-cell-urinary', () => {
  // MPO Compound I (~430 nm) vs Compound II (~458 nm) & HOCl/Cl- pH 7 (+1.28 V)
  const mpo = JSON.parse(readFileSync(join(SCALE_DIR, 'biophysics-lymphatic-immune.json'), 'utf8'))
  const cpd1 = mpo.bands.find((b) => /Compound I/.test(b.state))
  const cpd2 = mpo.bands.find((b) => /Compound II/.test(b.state))
  const hocl = mpo.bands.find((b) => /HOCl/.test(b.state))
  assert.equal(cpd1?.wavelengthNm, 430, 'MPO Compound I Soret stays near 430 nm')
  assert.equal(cpd2?.wavelengthNm, 458, 'MPO Compound II Soret shifts to ~458 nm')
  assert.equal(hocl?.energyEv, 1.28, 'HOCl/Cl- pH 7 midpoint potential is +1.28 V (not pH 0 +1.48 V)')

  // Aryl C-I BDE (~2.82 eV) & GPx distinct from DIO1/DIO2
  const endoBp = JSON.parse(readFileSync(join(SCALE_DIR, 'biophysics-endocrine.json'), 'utf8'))
  const ciBand = endoBp.bands.find((b) => /C\(sp2\)–I/.test(b.state))
  assert.ok(ciBand && ciBand.energyEv >= 2.75 && ciBand.energyEv <= 2.95, 'Aryl C(sp2)-I BDE must be ~2.82 eV (not alkyl 2.4 eV)')
  const endoEl = JSON.parse(readFileSync(join(SCALE_DIR, 'elements-endocrine.json'), 'utf8'))
  const se = endoEl.elements.find((e) => e.symbol === 'Se')
  assert.match(se?.physiologicalRole ?? '', /not deiodinases/i, 'GPx must be distinguished from deiodinases')

  // Retinal 11-cis CID 5280490 vs shipped all-trans CID 638015
  const sensEl = JSON.parse(readFileSync(join(SCALE_DIR, 'elements-sensory-ent.json'), 'utf8'))
  const cEl = sensEl.elements.find((e) => e.symbol === 'C')
  assert.match(cEl?.coordinatingContext ?? '', /5280490/, 'Must name 11-cis-retinal CID 5280490')
  assert.match(cEl?.coordinatingContext ?? '', /all-trans CID 638015/, 'Must disclose shipped retinal.sdf is all-trans CID 638015')

  // No wrong-domain PMIDs remain across public/scale/{elements,biophysics}-*.json, systemScaleRepresentations.ts, or scaleLadder.ts
  const wrongPmids = ['37717558', '26002002', '30851454', '38472304', '36839245']
  const sysReps = readFileSync(join(ROOT, 'src/domains/body-exposure/multiscale/systemScaleRepresentations.ts'), 'utf8')
  const ladderSrc = readFileSync(join(ROOT, 'src/domains/body-exposure/engine/scale/scaleLadder.ts'), 'utf8')
  for (const bad of wrongPmids) {
    assert.ok(!sysReps.includes(`'${bad}'`), `Wrong-domain PMID ${bad} must not remain in systemScaleRepresentations.ts`)
    assert.ok(!ladderSrc.includes(bad), `Wrong-domain PMID ${bad} must not remain in scaleLadder.ts`)
  }
  const matrixSrc = readFileSync(join(ROOT, 'src/domains/body-exposure/multiscale/bodyScaleCoverageMatrix.ts'), 'utf8')
  assert.match(matrixSrc, /wwPDB\|RCSB PDB/, 'enrichDualis must match both wwPDB and RCSB PDB for mixed-experimental-and-predicted')
  assert.match(matrixSrc, /PENDING_COUNSEL_Z_LICENSE_NC_SUBMODELS/, 'bodyScaleCoverageMatrix must flag visceral/sensory/nervous D8 NC sub-model counsel review')
  for (const f of readdirSync(SCALE_DIR).filter((x) => /^(elements|biophysics)-.*\.json$/.test(x))) {
    const raw = readFileSync(join(SCALE_DIR, f), 'utf8')
    for (const bad of wrongPmids) assert.ok(!raw.includes(bad), `Wrong-domain PMID ${bad} must not remain in ${f}`)
  }

  // Redox sign, phosphate formal charge, deoxy-Hb title & UI precision/mapping
  assert.match(sysReps, /defaultParam:\s*-0\.16,\s*minParam:\s*-0\.5/, 'O2/O2.- must preserve negative E0\' (-0.16 V, endergonic)')
  assert.match(sysReps, /formalCharge:\s*-3/, 'PO4^3- must carry net formalCharge -3')
  assert.match(sysReps, /deoxy 555 nm; oxy 415\/542\/577 nm/, 'Cardiovascular 555 nm model must identify deoxy-Hb')
  const panel = readFileSync(join(ROOT, 'src/domains/body-exposure/ui/atlas-stage/ElementalBiophysicsPanel.tsx'), 'utf8')
  assert.match(panel, /lysozyme:\s*'lymphatic-immune'/, 'lysozyme fallback must map to lymphatic-immune')
  assert.ok(!panel.includes('band.state.slice(0, 30)'), 'SVG labels must not be truncated at 30 chars')
  const card = readFileSync(join(ROOT, 'src/domains/body-exposure/ui/atlas-stage/ScientificScaleCard.tsx'), 'utf8')
  assert.match(card, /stepParam\s*<\s*0\.1\s*\?\s*2\s*:\s*1/, 'Slider display must preserve 2 decimals for fine steps')

  // 4INS pig dimer, 3RGK K45R/C110A Fe3+, micro-cell-urinary CL:0002306 removed, prostat Male copyright, larynx deduplicated
  const strManifest = readFileSync(join(ROOT, 'public/struktur/manifest.json'), 'utf8')
  assert.match(strManifest, /Sus scrofa.*TaxID 9823/i, '4INS manifest entry must disclose Sus scrofa pig insulin')
  assert.match(strManifest, /K45R\/C110A/, '3RGK manifest entry must disclose double mutant K45R/C110A')
  const uMicro = JSON.parse(readFileSync(join(SCALE_DIR, 'micro-cell-urinary.json'), 'utf8'))
  assert.ok(!uMicro.ontologyIds.includes('CL:0002306'), 'Proximal tubule CL:0002306 must not sit inside renal corpuscle FTU')
  const readGlbJson = (rel) => {
    const b = readFileSync(join(ROOT, rel))
    return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'))
  }
  assert.match(readGlbJson('public/atlas/prostat.glb').asset.copyright, /for Male \(CC BY 4\.0\)/, 'prostat.glb copyright must state Male')
  const larynx = readGlbJson('public/organs-atlas/larynx.glb')
  assert.ok(!larynx.scenes[0].nodes.includes(1), 'larynx.glb duplicate Cricoid cartilage node 1 must be excluded from scene')
  for (const rel of ['public/scale/tissue-skeletal-muscle.glb', 'public/scale/cell-cytotrophoblast-human.glb']) {
    assert.equal(readGlbJson(rel).scenes?.[0]?.extras?.unit, 'micrometre', `${rel} must declare micrometre unit`)
  }
  const atlasStage = readFileSync(join(ROOT, 'src/pages/bodyhub/CompleteOrganAtlasStage.tsx'), 'utf8')
  for (const id of ['medula-spinalis', 'lutut', 'prostat']) {
    assert.match(atlasStage, new RegExp(`id: '${id}'[^}]*sumber: 'hubmap'`), `${id} must attribute hubmap`)
  }

  // Verified CC0 / Public Domain replacement assets: 11-cis-retinal (CID 5280490), 1MSO WT human insulin, 1GWR human ERalpha LBD
  const dihedral1617 = (fname) => {
    const lines = readFileSync(join(ROOT, 'public/molecules', fname), 'utf8').split(/\r?\n/)
    const cid = lines[0].trim()
    const [nA, nB] = [parseInt(lines[3].slice(0, 3), 10), parseInt(lines[3].slice(3, 6), 10)]
    const atoms = lines.slice(4, 4 + nA).map((l, i) => ({ i: i + 1, x: +l.slice(0, 10), y: +l.slice(10, 20), z: +l.slice(20, 30), el: l.slice(31, 34).trim() }))
    const bonds = lines.slice(4 + nA, 4 + nA + nB).map((l) => ({ a: +l.slice(0, 3), b: +l.slice(3, 6), t: +l.slice(6, 9) }))
    const sub = (p, q) => [p.x - q.x, p.y - q.y, p.z - q.z]
    const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
    const nb = (id, ex) => bonds.filter((x) => (x.a === id || x.b === id) && x.a !== ex && x.b !== ex).map((x) => (x.a === id ? x.b : x.a)).find((n) => atoms[n - 1].el === 'C')
    const p1 = atoms[nb(16, 17) - 1], p2 = atoms[15], p3 = atoms[16], p4 = atoms[nb(17, 16) - 1]
    const b1 = sub(p2, p1), b2 = sub(p3, p2), b3 = sub(p4, p3)
    const n1 = cross(b1, b2), n2 = cross(b2, b3), len = Math.hypot(...b2)
    const m1 = cross(n1, b2.map((x) => x / len))
    return { cid, nA, nB, deg: Math.abs((Math.atan2(dot(m1, n2), dot(n1, n2)) * 180) / Math.PI) }
  }
  const cis = dihedral1617('retinal-11-cis.sdf')
  const trans = dihedral1617('retinal.sdf')
  assert.equal(cis.cid, '5280490')
  assert.equal(cis.nA, 49)
  assert.equal(cis.nB, 49)
  assert.ok(cis.deg < 5, `11-cis-retinal C11=C12 dihedral must be ~0 deg, got ${cis.deg}`)
  assert.equal(trans.cid, '638015')
  assert.ok(trans.deg > 175, `all-trans-retinal C11=C12 dihedral must be ~180 deg, got ${trans.deg}`)

  const msoLines = readFileSync(join(ROOT, 'public/struktur/1mso.pdb'), 'utf8').split(/\r?\n/)
  assert.ok(msoLines.some((l) => l.startsWith('DBREF') && l.includes('P01308') && l.includes('INS_HUMAN')), '1MSO must reference UNP P01308 INS_HUMAN')
  assert.equal(msoLines.filter((l) => l.startsWith('SEQADV')).length, 0, '1MSO must have 0 SEQADV')
  assert.deepEqual([...new Set(msoLines.filter((l) => l.startsWith('ATOM') && l[21] === 'B' && l.slice(22, 26).trim() === '30').map((l) => l.slice(17, 20).trim()))], ['THR'], '1MSO B30 must be WT THR')
  assert.equal(msoLines.filter((l) => l.startsWith('HETATM') && l.slice(17, 20).trim() === 'ZN').length, 2, '1MSO must retain 2 Zn2+ HETATM ions')

  const gwrLines = readFileSync(join(ROOT, 'public/struktur/1gwr.pdb'), 'utf8').split(/\r?\n/)
  assert.ok(gwrLines.some((l) => l.startsWith('SOURCE') && l.includes('9606')), '1GWR must be Homo sapiens TaxID 9606')
  assert.ok(gwrLines.some((l) => l.startsWith('DBREF') && l.includes('P03372') && l.includes('ESR1_HUMAN')), '1GWR must reference UNP P03372 ESR1_HUMAN')
  assert.equal(gwrLines.filter((l) => l.startsWith('HETATM') && l.slice(17, 20).trim() === 'EST').length, 40, '1GWR must retain 40 EST ligand atoms')

  // 9DUU WT human ACTA1 F-actin trimer & ventricular-315.glb CC BY-SA 4.0 whole-cell lock
  const duuLines = readFileSync(join(ROOT, 'public/struktur/9duu.pdb'), 'utf8').split(/\r?\n/)
  assert.ok(duuLines.some((l) => l.startsWith('SOURCE') && l.includes('9606')), '9DUU must be Homo sapiens TaxID 9606')
  assert.ok(duuLines.some((l) => l.startsWith('DBREF') && l.includes('P68133') && l.includes('ACTS_HUMAN')), '9DUU must reference UNP P68133 ACTS_HUMAN')
  assert.equal(duuLines.filter((l) => l.startsWith('SEQADV')).length, 0, '9DUU must have 0 SEQADV')
  assert.equal(duuLines.filter((l) => l.startsWith('HETATM') && l.slice(17, 20).trim() === 'HIC').length, 33, '9DUU must retain HIC 73 PTM HETATM on chains A-C (3x11 atoms)')
  assert.equal(duuLines.filter((l) => l.startsWith('CONECT')).length, 0, '9DUU must have 0 dangling CONECT records')
  assert.ok(duuLines.some((l) => l.trim() === 'END'), '9DUU must terminate with END')
  assert.ok(duuLines.filter((l) => l.startsWith('HELIX ')).length > 0 && duuLines.filter((l) => l.startsWith('SHEET ')).length > 0, '9DUU must retain HELIX/SHEET records')
  // struktur.ts must retain primary MOL_ID 1 organism (not overwrite with MOL_ID 2 phalloidin AMANITA PHALLOIDES)
  assert.match(readFileSync(join(ROOT, 'src/lib/molekul/struktur.ts'), 'utf8'), /!s\.organisme && \/ORGANISM_SCIENTIFIC:\//, 'parsePdb must keep first ORGANISM_SCIENTIFIC line')
  const cm = readGlbJson('public/scale/ventricular-315.glb')
  assert.match(cm.asset?.copyright ?? '', /Frangiamore F.*Sonak F.*Madl J.*Rog-Zielinska EA.*16362349.*CC BY-SA 4\.0/, 'ventricular-315.glb must preserve verified PMID 41031902 authors & Zenodo 16362349 CC BY-SA 4.0 attribution')
  assert.equal(cm.asset?.extras?.unit, 'micrometre', 'ventricular-315.glb must declare micrometre unit')
  assert.equal(cm.accessors?.[1]?.count, 47776 * 3, 'ventricular-315.glb must preserve 47,776 triangles')
  // EMPIAR-10791 healthy lean WT mouse hepatocyte & EMPIAR-13420 primary human macrophage organelles (both CC0 1.0)
  const hep = readGlbJson('public/scale/cell-hepatocyte-lean-6461.glb')
  assert.match(hep.asset?.copyright ?? '', /EMPIAR-10791.*PMID 35264794.*CC0 1\.0/, 'cell-hepatocyte-lean-6461.glb must cite EMPIAR-10791 PMID 35264794 CC0 1.0')
  assert.equal(hep.scenes?.[0]?.extras?.unit, 'micrometre')
  assert.equal(hep.accessors?.[1]?.count, 47232 * 3)
  const mac = readGlbJson('public/scale/organelle-macrophage-human.glb')
  assert.match(mac.asset?.copyright ?? '', /EMPIAR-13420.*PMID 40195500.*CC0 1\.0/, 'organelle-macrophage-human.glb must cite EMPIAR-13420 PMID 40195500 CC0 1.0')
  assert.equal(mac.scenes?.[0]?.extras?.unit, 'micrometre')
  assert.deepEqual(mac.nodes.map((n) => n.extras?.class).sort(), ['golgi_seg', 'ld_seg', 'mito_seg', 'nucleus_seg'])
  // OpenOrganelle jrc_ctl-id8-2 primary WT mouse CD8+ CTL (cell_seg==2; ID8 target cell #1 strictly excluded)
  const ctl = readGlbJson('public/scale/cell-ctl-mouse.glb')
  assert.match(ctl.asset?.copyright ?? '', /jrc_ctl-id8-2.*PMID 35446649.*CC BY 4\.0/, 'cell-ctl-mouse.glb must cite jrc_ctl-id8-2 PMID 35446649 CC BY 4.0')
  assert.equal(ctl.scenes?.[0]?.extras?.unit, 'micrometre')
  assert.match(ctl.asset?.extras?.targetCellExcluded ?? '', /cell_seg == 1.*0 voxels/)
  assert.deepEqual(ctl.nodes.map((n) => n.extras?.class).sort(), ['golgi_seg', 'lyso_seg', 'mito_seg', 'nucleus_seg', 'pm_seg'])
  // HuBMAP HRA 3D Reference Organ for Skin, Female v1.5 (CC BY 4.0, single clean node, 0 template/mirrored nodes)
  const skin = readGlbJson('public/atlas/kulit-hra-vh-female.glb')
  assert.match(skin.asset?.copyright ?? '', /Kristen Browne.*Heidi Schlehlein.*10\.48539\/hbm453\.mvpl\.398.*CC BY 4\.0/, 'kulit-hra-vh-female.glb must cite HRA v1.5 CC BY 4.0 provenance')
  assert.equal(skin.scenes?.[0]?.extras?.unit, 'metre')
  assert.deepEqual(skin.nodes.map((n) => n.name), ['VH_F_skin'])
  assert.equal(skin.accessors?.[2]?.count, 45000 * 3)
  // Runtime UI-node exclusion lock for surface.glb (keeps D8 pinned surface.glb bytes intact)
  for (const rel of ['src/lib/body3dSourceNodeCapture.ts', 'src/lib/anatomySpatialRegistry.ts', 'src/components/digital-twin/RealisticAnatomyAtlas.tsx']) {
    assert.match(readFileSync(join(ROOT, rel), 'utf8'), /Take a picture/, `${rel} must exclude Blender UI node "Take a picture"`)
  }
  // Independent CC BY 4.0 BodyParts3D kulit.glb surface-region classifier lock (zero Z-Anatomy duplication)
  const kulit = readGlbJson('public/atlas/kulit.glb')
  assert.match(kulit.asset?.copyright ?? '', /BodyParts3D.*CC BY 4\.0/i)
  assert.equal(kulit.nodes.length, 5)
  const regionSrc = readFileSync(join(ROOT, 'src/domains/body-exposure/engine/integumentarySurfaceRegions.ts'), 'utf8')
  assert.match(regionSrc, /epigastric-region.*side: 'midline'/)
  assert.doesNotMatch(regionSrc, /\.l'|\.r'/)

  // H01 proofread adult Homo sapiens L2 pyramidal neuron (CC BY 4.0, PMID 38723085)
  const h01 = readGlbJson('public/scale/cell-neuron-h01-human.glb')
  assert.match(h01.asset?.copyright ?? '', /955432427.*PMID: 38723085.*CC BY 4\.0/, 'cell-neuron-h01-human.glb must cite H01 PMID 38723085 CC BY 4.0')
  assert.equal(h01.scenes?.[0]?.extras?.unit, 'micrometre')
  assert.equal(h01.scenes?.[0]?.extras?.cellType, 'L2 pyramidal neuron')
  assert.equal(h01.accessors?.[2]?.count, 94168 * 3)
  assert.equal(h01.scenes?.[0]?.extras?.openBoundaryEdges, 3340)
  assert.equal(h01.scenes?.[0]?.extras?.connectedComponents, 1009)
  assert.equal(h01.scenes?.[0]?.extras?.isWatertight, false)
  assert.equal(h01.scenes?.[0]?.extras?.centeredSignedVolumeUm3, undefined)
  assert.equal(h01.scenes?.[0]?.extras?.uncenteredSignedVolumeUm3, undefined)
  assert.equal(h01.scenes?.[0]?.extras?.publishedVolumeUm3, 2042.51)

  // Live articular cartilage chondrocyte + DTAF PCM halo (Zenodo 5874143, PMID 34993700, CC BY 4.0)
  const chon = readGlbJson('public/scale/cell-chondrocyte-sibole.glb')
  assert.match(chon.asset?.copyright ?? '', /5874143.*CC BY 4\.0/, 'cell-chondrocyte-sibole.glb must cite Zenodo 5874143 CC BY 4.0')
  assert.equal(chon.scenes?.[0]?.extras?.unit, 'micrometre')
  assert.equal(chon.scenes?.[0]?.extras?.nonManifoldEdgesCell, 0)
  assert.equal(chon.scenes?.[0]?.extras?.boundaryEdgesCell, 0)
  assert.equal(chon.scenes?.[0]?.extras?.nonManifoldEdgesPcm, 0)
  assert.equal(chon.scenes?.[0]?.extras?.boundaryEdgesPcm, 0)
  assert.equal(chon.scenes?.[0]?.extras?.clippedFaces, 0)
  assert.ok((chon.scenes?.[0]?.extras?.pcmHaloRatioC002 ?? 0) > 1.3)

  // 10 HuBMAP HRA CC BY 4.0 reference organs in public/atlas/
  for (const [fn, expectedNodes, uberon] of [
    ['uterus-hra-female.glb', 12, 'UBERON:0000995'],
    ['ovary-hra-female-left.glb', 1, 'UBERON:0002119'],
    ['ovary-hra-female-right.glb', 1, 'UBERON:0002118'],
    ['fallopian-tube-hra-female-left.glb', 5, 'UBERON:0001303'],
    ['lymph-node-hra-female.glb', 8, 'UBERON:0002509'],
    ['thymus-hra-female.glb', 3, 'UBERON:0002370'],
    ['spleen-hra-female.glb', 6, 'UBERON:0002106'],
    ['paru-hra-female.glb', 75, 'UBERON:0001004'],
    ['trakea-hra-female.glb', 3, 'UBERON:0003126'],
    ['laring-hra-female.glb', 11, 'UBERON:0001737'],
  ]) {
    const g = readGlbJson(`public/atlas/${fn}`)
    assert.match(g.asset?.copyright ?? '', new RegExp(`${uberon}.*CC BY 4\\.0`), `${fn} must cite ${uberon} and CC BY 4.0`)
    assert.equal(g.nodes.length, expectedNodes, `${fn} node count mismatch`)
  }
})

test('physiologicalSpeciation.ts: exact Henderson-Hasselbalch microspecies charges across all 25 PubChem 3D molecules', async () => {
  const { PHYSIOLOGICAL_SPECIATION, hendersonHasselbalchFraction, dominantFractionPercent } = await import(
    '../../src/domains/body-exposure/multiscale/physiologicalSpeciation.ts'
  )
  const manifest = JSON.parse(readFileSync(join(ROOT, 'public/molecules/manifest.json'), 'utf8'))
  const sdfIds = Object.entries(manifest.compounds).filter(([, v]) => v.conformer).map(([k]) => k)
  assert.equal(sdfIds.length, 25, `Expected 25 shipped 3D SDF conformers, got ${sdfIds.length}`)
  for (const id of sdfIds) {
    const spec = PHYSIOLOGICAL_SPECIATION[id]
    assert.ok(spec, `Missing physiological speciation record for ${id}`)
    assert.equal(spec.physiologicalPh, 7.4)
    assert.equal(spec.pubchemCid, manifest.compounds[id].cid, `${id}: PubChem CID mismatch`)
    const pct = dominantFractionPercent(spec)
    assert.ok(pct > 50 && pct <= 100, `${id}: dominant microspecies fraction must exceed 50%, got ${pct}%`)
  }
  // Exact textbook pH 7.4 Henderson-Hasselbalch spot checks
  assert.ok(hendersonHasselbalchFraction(7.4, 3.86, 'acid') > 0.999, 'L-lactate must be >99.9% deprotonated at pH 7.4')
  assert.ok(Math.abs(hendersonHasselbalchFraction(7.4, 6.51, 'acid') - 0.886) < 0.005, 'ATP4- fraction at pH 7.4 (pKa=6.51) must be ~88.6%')
  assert.ok(Math.abs(hendersonHasselbalchFraction(7.4, 6.4, 'acid') - 0.909) < 0.005, 'Citrate3-/ADP3- fraction at pH 7.4 (pKa=6.4) must be ~90.9%')
  assert.ok(hendersonHasselbalchFraction(7.4, 9.97, 'base') > 0.99, 'Serotonin amine must be >99% protonated (+1) at pH 7.4')
  assert.equal(PHYSIOLOGICAL_SPECIATION.acetylcholine.dominantChargePh74, 1)
  assert.equal(PHYSIOLOGICAL_SPECIATION.atp.dominantChargePh74, -4)
  assert.equal(PHYSIOLOGICAL_SPECIATION.atp.matchesSdfCharge, false)
  assert.equal(PHYSIOLOGICAL_SPECIATION.lactate.dominantChargePh74, -1)
  assert.equal(PHYSIOLOGICAL_SPECIATION.lactate.matchesSdfCharge, false)
  assert.equal(PHYSIOLOGICAL_SPECIATION.gaba.dominantChargePh74, 0)
  assert.equal(PHYSIOLOGICAL_SPECIATION.glucose.dominantChargePh74, 0)
  assert.equal(PHYSIOLOGICAL_SPECIATION.cholesterol.dominantChargePh74, 0)
  assert.equal(PHYSIOLOGICAL_SPECIATION.co2.dominantChargePh74, -1)
  assert.equal(PHYSIOLOGICAL_SPECIATION.co2.matchesSdfCharge, false)
  assert.equal(dominantFractionPercent(PHYSIOLOGICAL_SPECIATION.co2), 95.2)
  assert.equal(dominantFractionPercent(PHYSIOLOGICAL_SPECIATION.epinephrine), 94.0)
  assert.equal(dominantFractionPercent(PHYSIOLOGICAL_SPECIATION.norepinephrine), 94.0)
})
