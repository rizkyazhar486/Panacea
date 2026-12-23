import { computeAlveolarGasAndAaGradient, computeHemodynamics, computeHillOccupancy } from "../../omnicausalis-multiscale-bridge.ts";
import { simulateRenalAutoregulationAndCountercurrent } from "../renalNephronAutoregulationEngine.ts";

export const TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS = [
  "1_RESTING_HOMEOSTASIS", "2_AEROBIC_EXERCISE", "3_POST_EXERCISE_RECOVERY", "4_ISOTONIC_DEHYDRATION", "5_CRYSTALLOID_VOLUME_EXPANSION",
  "6_ACUTE_HEMORRHAGE_CLASS_II", "7_ALVEOLAR_HYPOXEMIA", "8_ACUTE_HYPERCAPNIA", "9_BRONCHOSPASM_AIRWAY_OBSTRUCTION", "10_SYSTOLIC_HEART_FAILURE_HFrEF",
  "11_SYSTEMIC_HYPERTENSION_AFTERLOAD", "12_PYROGENIC_FEVER", "13_SEPSIS_VASODILATION", "14_PRERENAL_OLIGURIA", "15_POSTPRANDIAL_HYPERGLYCEMIA",
  "16_INSULIN_INDUCED_HYPOGLYCEMIA", "17_HIGH_ANION_GAP_METABOLIC_ACIDOSIS", "18_ACUTE_RESPIRATORY_ACIDOSIS", "19_HYPERVENTILATION_RESPIRATORY_ALKALOSIS", "20_VOMITING_METABOLIC_ALKALOSIS",
  "21_ENVIRONMENTAL_HEAT_STRESS", "22_COLD_THERMOGENESIS", "23_SLOW_WAVE_SLEEP_PARASYMPATHETIC", "24_SYMPATHOADRENAL_STRESS_FIGHT_FLIGHT", "25_CHRONIC_ENDURANCE_ADAPTATION"
] as const;
export type CoupledPhysiologicalScenarioId = (typeof TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS)[number];

function requireFinite(value: number, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number.`);
  }
  return value;
}

// Directive 053 Equations: Nernst, Henderson-Hasselbalch, Michaelis-Menten, Hill, 1-Compartment PK, Brier Score, Error Budget
export function computeCompletePhysiologicalMathematicsSuite(params: {
  readonly extracellularPotassiumMmolL: number;
  readonly intracellularPotassiumMmolL: number;
  readonly arterialBicarbonateMmolL: number;
  readonly arterialPaco2MmHg: number;
  readonly substrateConcentrationUmolL: number;
  readonly vmaxUmolMin: number;
  readonly kmUmolL: number;
  readonly drugDoseMg: number;
  readonly volumeOfDistributionL: number;
  readonly clearanceLPerHour: number;
  readonly elapsedHours: number;
  readonly predictedProbabilities: readonly number[];
  readonly observedOutcomes0or1: readonly (0 | 1)[];
}) {
  requireFinite(params.extracellularPotassiumMmolL, "extracellularPotassiumMmolL");
  requireFinite(params.intracellularPotassiumMmolL, "intracellularPotassiumMmolL");
  requireFinite(params.arterialBicarbonateMmolL, "arterialBicarbonateMmolL");
  requireFinite(params.arterialPaco2MmHg, "arterialPaco2MmHg");
  requireFinite(params.substrateConcentrationUmolL, "substrateConcentrationUmolL");
  requireFinite(params.vmaxUmolMin, "vmaxUmolMin");
  requireFinite(params.kmUmolL, "kmUmolL");
  requireFinite(params.drugDoseMg, "drugDoseMg");
  requireFinite(params.volumeOfDistributionL, "volumeOfDistributionL");
  requireFinite(params.clearanceLPerHour, "clearanceLPerHour");
  requireFinite(params.elapsedHours, "elapsedHours");
  if (params.extracellularPotassiumMmolL <= 0 || params.intracellularPotassiumMmolL <= 0) {
    throw new RangeError("Ion concentrations must be positive.");
  }
  if (params.arterialBicarbonateMmolL <= 0 || params.arterialPaco2MmHg <= 0) {
    throw new RangeError("Bicarbonate and PaCO2 must be positive.");
  }
  if (params.substrateConcentrationUmolL < 0 || params.vmaxUmolMin < 0 || params.kmUmolL <= 0) {
    throw new RangeError("Michaelis-Menten requires substrate >= 0, Vmax >= 0, and Km > 0.");
  }
  if (params.drugDoseMg < 0 || params.volumeOfDistributionL <= 0 || params.clearanceLPerHour < 0 || params.elapsedHours < 0) {
    throw new RangeError("PK parameters require dose >= 0, Vd > 0, clearance >= 0, and elapsedHours >= 0.");
  }
  if (!Array.isArray(params.predictedProbabilities) || !Array.isArray(params.observedOutcomes0or1)) {
    throw new RangeError("Calibration arrays must be provided.");
  }
  if (params.predictedProbabilities.length !== params.observedOutcomes0or1.length) {
    throw new RangeError("predictedProbabilities and observedOutcomes0or1 must have equal length.");
  }

  // 1. Nernst Equilibrium Potential at 37C (RT/F ~ 26.71 mV)
  const nernstPotentialPotassiumMv = Number((26.71 * Math.log(params.extracellularPotassiumMmolL / params.intracellularPotassiumMmolL)).toFixed(2));
  // 2. Henderson-Hasselbalch Arterial pH: pH = 6.1 + log10([HCO3-] / (0.03 * PaCO2))
  const arterialPh = Number((6.1 + Math.log10(params.arterialBicarbonateMmolL / (0.03 * params.arterialPaco2MmHg))).toFixed(3));
  // 3. Michaelis-Menten Enzyme Kinetics: v = (Vmax * [S]) / (Km + [S])
  const michaelisMentenVelocity = Number(((params.vmaxUmolMin * params.substrateConcentrationUmolL) / (params.kmUmolL + params.substrateConcentrationUmolL)).toFixed(3));
  // 4. One-Compartment IV Bolus Pharmacokinetics: C(t) = (Dose / Vd) * exp(-(CL / Vd) * t)
  const kePerHour = params.clearanceLPerHour / params.volumeOfDistributionL;
  const plasmaDrugConcentrationMgL = Number(((params.drugDoseMg / params.volumeOfDistributionL) * Math.exp(-kePerHour * params.elapsedHours)).toFixed(3));
  // 5. Brier Score Calibration: empty is null (never fabricated 0).
  const n = params.predictedProbabilities.length;
  let brierSum = 0;
  for (let i = 0; i < n; i++) {
    const p = params.predictedProbabilities[i];
    const y = params.observedOutcomes0or1[i];
    if (typeof p !== "number" || !Number.isFinite(p) || p < 0 || p > 1) {
      throw new RangeError("Predicted probabilities must be finite numbers in [0, 1].");
    }
    if (y !== 0 && y !== 1) {
      throw new RangeError("Observed outcomes must be strictly 0 or 1.");
    }
    const diff = p - y;
    brierSum += diff * diff;
  }
  const brierScore = n > 0 ? Number((brierSum / n).toFixed(4)) : null;

  return {
    nernstPotentialPotassiumMv,
    arterialPh,
    acidBaseStatus: arterialPh < 7.35 ? ("ACIDEMIA" as const) : arterialPh > 7.45 ? ("ALKALEMIA" as const) : ("NORMAL_PH" as const),
    michaelisMentenVelocity,
    plasmaDrugConcentrationMgL,
    brierScore,
    supportedScenariosCount: TWENTY_FIVE_COUPLED_PHYSIOLOGICAL_SCENARIOS.length,
    truthClass: "SIMULATED_EDUCATIONAL" as const
  };
}

interface ScenarioProfile {
  readonly hr: number; readonly edv: number; readonly esv: number; readonly sbp: number; readonly dbp: number; readonly rap: number;
  readonly fiO2: number; readonly paCO2: number; readonly paO2: number; readonly hco3: number;
  readonly kExt: number; readonly kInt: number; readonly tempC: number;
  readonly adh: number; readonly rAff: number; readonly rEff: number;
  readonly structure: string; readonly function: string; readonly mechanism: string;
  readonly dysfunction: string; readonly manifestation: string; readonly measurement: string;
}

const p = (
  hr: number, edv: number, esv: number, sbp: number, dbp: number, rap: number,
  fiO2: number, paCO2: number, paO2: number, hco3: number, kExt: number, tempC: number,
  adh: number, rAff: number, rEff: number,
  structure: string, fn: string, mechanism: string, dysfunction: string, manifestation: string, measurement: string
): ScenarioProfile => ({
  hr, edv, esv, sbp, dbp, rap, fiO2, paCO2, paO2, hco3, kExt, kInt: 140, tempC, adh, rAff, rEff,
  structure, function: fn, mechanism, dysfunction, manifestation, measurement
});

const SCENARIO_PROFILES: Readonly<Record<CoupledPhysiologicalScenarioId, ScenarioProfile>> = Object.freeze({
  "1_RESTING_HOMEOSTASIS": p(72, 120, 50, 120, 80, 5, 0.21, 40, 95, 24, 4.0, 37.0, 0.55, 1.0, 1.0, "Heart, lungs, nephron", "Baseline perfusion & gas exchange", "Baroreflex & TGF steady state", "None (reference state)", "Comfortable resting physiology", "HR, BP, SpO2, ABG, GFR"),
  "2_AEROBIC_EXERCISE": p(148, 138, 38, 162, 76, 6, 0.21, 38, 94, 22, 4.6, 38.0, 0.72, 1.15, 1.2, "Myocardium, alveoli, skeletal muscle", "Increased O2 delivery & CO", "Sympathetic drive & Bohr right-shift", "None (physiological load)", "Elevated HR, ventilation, warmth", "HR, lactate, VO2, SpO2"),
  "3_POST_EXERCISE_RECOVERY": p(92, 124, 46, 118, 72, 4, 0.21, 37, 96, 21.5, 4.2, 37.5, 0.68, 1.0, 1.05, "SA node, vagal efferent, capillary bed", "EPOC & thermal washout", "Vagal reactivation & vasodilatory decay", "Transient lactate clearance debt", "Gradual HR & BP decline", "HRR-1, BP, temperature"),
  "4_ISOTONIC_DEHYDRATION": p(102, 94, 40, 102, 70, 2, 0.21, 38, 95, 23, 4.3, 37.1, 0.92, 1.25, 1.35, "Venous return & collecting duct", "Fluid & pressure preservation", "ADH & RAAS water/Na+ retention", "Contracted preload", "Tachycardia, concentrated urine", "Urine osmolality, HR, MAP"),
  "5_CRYSTALLOID_VOLUME_EXPANSION": p(68, 142, 54, 128, 80, 9, 0.21, 40, 94, 23.5, 3.9, 36.9, 0.25, 0.9, 0.95, "Atria, LV preload, medullary interstitium", "Natriuresis & preload rise", "Frank-Starling & ADH suppression", "Overload risk if impaired LV", "Higher SV & dilute urine", "CVP/RAP, SV, urine output"),
  "6_ACUTE_HEMORRHAGE_CLASS_II": p(116, 86, 38, 92, 66, 1, 0.21, 34, 96, 19.5, 4.4, 36.7, 0.95, 1.65, 1.35, "Intravascular compartment & macula densa", "Perfusion defense during blood loss", "Baroreflex tachycardia & vasoconstriction", "Reduced EDV, SV, MAP & GFR", "Narrow pulse pressure, oliguria", "HR, MAP, lactate, urine output"),
  "7_ALVEOLAR_HYPOXEMIA": p(96, 120, 46, 124, 78, 5, 0.14, 34, 48, 24, 4.0, 37.0, 0.55, 1.0, 1.0, "Alveolar-capillary membrane", "Arterial oxygenation", "Low inspired PiO2 lowers PAO2", "Hypoxemic oxygen transport drop", "Cyanosis, tachypnea", "SpO2, PaO2, A-a gradient"),
  "8_ACUTE_HYPERCAPNIA": p(94, 122, 48, 132, 82, 6, 0.21, 64, 62, 26.4, 4.5, 37.0, 0.65, 1.05, 1.05, "Respiratory center & alveoli", "CO2 elimination", "Hypoventilation elevates PaCO2", "Acute respiratory acidemia", "Somnolence, dyspnea, flushing", "PaCO2, pH, SpO2"),
  "9_BRONCHOSPASM_AIRWAY_OBSTRUCTION": p(108, 116, 45, 126, 80, 6, 0.21, 50, 66, 25, 4.2, 37.0, 0.60, 1.0, 1.0, "Bronchial smooth muscle & alveoli", "Airway conductance", "V/Q mismatch & trapped gas", "Increased work of breathing", "Wheezing, prolonged expiration", "PEF, SpO2, ABG, A-a"),
  "10_SYSTOLIC_HEART_FAILURE_HFrEF": p(98, 168, 118, 98, 66, 13, 0.21, 38, 82, 22, 4.4, 36.8, 0.85, 1.25, 1.35, "Left ventricle & renal vasculature", "Systemic forward flow", "Depressed contractility raises ESV", "Low EF (<40%) & congestion", "Fatigue, orthopnea, edema", "EF, CO, BNP, eGFR"),
  "11_SYSTEMIC_HYPERTENSION_AFTERLOAD": p(76, 128, 58, 178, 106, 6, 0.21, 40, 92, 24, 4.0, 37.0, 0.55, 1.15, 1.05, "Systemic arterioles & LV wall", "Pressure-flow homeostasis", "Elevated SVR raises LV afterload", "Chronic target-organ load", "Often silent early", "BP, MAP, ECG, UACR"),
  "12_PYROGENIC_FEVER": p(106, 120, 44, 118, 74, 4, 0.21, 36, 92, 23, 4.1, 39.2, 0.72, 1.0, 1.0, "Hypothalamus & peripheral vessels", "Thermoregulatory set-point shift", "PGE2-driven heat gain & metabolic rate", "Increased VO2 & insensible loss", "Fever, tachycardia, chills", "Core temp, HR, lactate"),
  "13_SEPSIS_VASODILATION": p(122, 112, 42, 88, 52, 3, 0.21, 32, 76, 17, 4.7, 38.9, 0.90, 1.1, 0.95, "Endothelium, microcirculation, nephron", "Distributive perfusion control", "Cytokine NO vasodilation & capillary leak", "Hypotension & lactic acidosis", "Fever, hypotension, confusion", "MAP, lactate, SOFA, cultures"),
  "14_PRERENAL_OLIGURIA": p(98, 96, 42, 92, 62, 2, 0.21, 38, 92, 21, 4.8, 37.0, 0.96, 1.5, 1.4, "Afferent/efferent arterioles & tubule", "Glomerular filtration", "Low effective arterial blood volume", "NFP drop below plateau", "Low urine output, rising Cr", "GFR, FE_Na, urine osm"),
  "15_POSTPRANDIAL_HYPERGLYCEMIA": p(78, 124, 50, 122, 78, 5, 0.21, 40, 95, 24, 3.8, 37.1, 0.55, 1.0, 1.0, "Beta-cell, liver, skeletal muscle", "Post-meal glucose clearance", "Insulin surge & K+ intracellular shift", "Transient glycemic excursion", "Mild post-meal fatigue", "Glucose, K+, insulin"),
  "16_INSULIN_INDUCED_HYPOGLYCEMIA": p(104, 122, 44, 132, 72, 4, 0.21, 37, 96, 23.5, 3.3, 36.6, 0.65, 1.0, 1.0, "Adrenal medulla & neuronal membrane", "Counter-regulatory glucose rescue", "Epinephrine & Na+/K+-ATPase K+ shift", "Neuroglycopenia & hypokalemia", "Tremor, diaphoresis, palpitations", "Capillary glucose, K+, HR"),
  "17_HIGH_ANION_GAP_METABOLIC_ACIDOSIS": p(108, 114, 46, 108, 70, 4, 0.21, 26, 104, 12, 5.2, 37.0, 0.78, 1.1, 1.1, "Mitochondria, HCO3- buffer, medulla", "Acid-base compensation", "Kussmaul hyperventilation per Winter's law", "Unbuffered acid load & hyperkalemia", "Deep rapid breathing, malaise", "pH, HCO3-, PaCO2, AG, K+"),
  "18_ACUTE_RESPIRATORY_ACIDOSIS": p(92, 122, 48, 128, 80, 6, 0.21, 60, 64, 26, 4.5, 37.0, 0.60, 1.0, 1.0, "Brainstem drive & alveolar unit", "Minute ventilation", "Acute CO2 retention shifts Henderson-Hasselbalch", "Acidemia before renal compensation", "Headache, drowsiness, hypoxemia", "ABG pH, PaCO2, PaO2"),
  "19_HYPERVENTILATION_RESPIRATORY_ALKALOSIS": p(94, 118, 46, 122, 78, 4, 0.21, 24, 110, 21.5, 3.6, 37.0, 0.50, 1.0, 1.0, "Alveoli & cerebral arterioles", "CO2 clearance", "Excess alveolar ventilation lowers PaCO2", "Alkalemia & ionized Ca2+ drop", "Paresthesias, lightheadedness", "ABG pH, PaCO2, iCa"),
  "20_VOMITING_METABOLIC_ALKALOSIS": p(96, 104, 42, 108, 70, 3, 0.21, 48, 84, 34, 3.1, 37.0, 0.85, 1.15, 1.25, "Gastric parietal cell & distal nephron", "H+/Cl- & K+ balance", "Gastric HCl loss & contraction alkalosis", "Hypokalemic metabolic alkalemia", "Weakness, shallow breathing", "pH, HCO3-, K+, Cl-"),
  "21_ENVIRONMENTAL_HEAT_STRESS": p(118, 106, 40, 106, 64, 2, 0.21, 35, 94, 22.5, 4.2, 38.8, 0.94, 1.25, 1.3, "Cutaneous vessels & eccrine glands", "Evaporative cooling", "Skin vasodilation competes with central volume", "Thermal strain & hypovolemia", "Flushing, heavy sweating, cramps", "Core temp, HR, urine osm"),
  "22_COLD_THERMOGENESIS": p(66, 128, 52, 136, 88, 6, 0.21, 40, 95, 24, 4.1, 35.6, 0.35, 1.15, 1.05, "Cutaneous arterioles & brown adipose", "Core heat conservation", "Vasoconstriction raises SVR & cold diuresis", "Elevated afterload, lower temp", "Shivering, pale extremities", "Core temp, BP, urine vol"),
  "23_SLOW_WAVE_SLEEP_PARASYMPATHETIC": p(54, 126, 52, 106, 66, 5, 0.21, 43, 92, 24, 4.0, 36.4, 0.75, 0.95, 1.0, "Hypothalamus, vagal nucleus, glia", "Nocturnal restoration & BP dipping", "High vagal tone lowers HR & SVR", "None (physiological rest)", "Slow steady pulse, restorative sleep", "HRV, dipping BP, sleep stage"),
  "24_SYMPATHOADRENAL_STRESS_FIGHT_FLIGHT": p(128, 126, 40, 154, 92, 5, 0.21, 33, 100, 22.5, 3.8, 37.3, 0.68, 1.2, 1.25, "Amygdala, adrenal medulla, heart", "Acute mobilization", "Catecholamine surge raises HR, CO, BP", "Sustained load if chronic", "Pounding pulse, tachypnea", "HR, BP, HRV, cortisol"),
  "25_CHRONIC_ENDURANCE_ADAPTATION": p(50, 152, 56, 116, 72, 5, 0.21, 40, 96, 24, 4.0, 36.9, 0.50, 0.95, 1.0, "Eccentric LV chamber & capillaries", "High stroke volume efficiency", "Remodeled EDV sustains CO at low HR", "None (adaptive remodeling)", "Resting bradycardia, rapid recovery", "Resting HR, SV, VO2max")
});

export function evaluateCoupledPhysiologicalScenario(scenarioId: CoupledPhysiologicalScenarioId) {
  if (!Object.prototype.hasOwnProperty.call(SCENARIO_PROFILES, scenarioId)) {
    throw new RangeError(`Unknown physiological scenarioId: ${String(scenarioId)}`);
  }
  const s = SCENARIO_PROFILES[scenarioId];
  const hemodynamics = computeHemodynamics(s.hr, s.edv, s.esv, s.sbp, s.dbp, s.rap);
  const gas = computeAlveolarGasAndAaGradient({
    fiO2Fraction: s.fiO2,
    paCO2MmHg: s.paCO2,
    measuredPaO2MmHg: s.paO2
  });
  const math = computeCompletePhysiologicalMathematicsSuite({
    extracellularPotassiumMmolL: s.kExt,
    intracellularPotassiumMmolL: s.kInt,
    arterialBicarbonateMmolL: s.hco3,
    arterialPaco2MmHg: s.paCO2,
    substrateConcentrationUmolL: 50,
    vmaxUmolMin: 100,
    kmUmolL: 50,
    drugDoseMg: 0,
    volumeOfDistributionL: 40,
    clearanceLPerHour: 5,
    elapsedHours: 0,
    predictedProbabilities: [],
    observedOutcomes0or1: []
  });
  const p50MmHg = Number((26.8 * Math.pow(10, 0.48 * (7.4 - math.arterialPh)) * (1 + (s.tempC - 37.0) * 0.02)).toFixed(2));
  const spo2Pct = Number((Math.min(1, Math.max(0, computeHillOccupancy(s.paO2, p50MmHg, 2.7))) * 100).toFixed(1));
  const renal = simulateRenalAutoregulationAndCountercurrent({
    meanArterialPressureMmHg: hemodynamics.meanArterialPressureMmHg,
    afferentResistanceMultiplier: s.rAff,
    efferentResistanceMultiplier: s.rEff,
    adhVasopressinActivity0to1: s.adh
  });

  return Object.freeze({
    scenarioId,
    hemodynamics: Object.freeze({
      heartRateBpm: s.hr,
      strokeVolumeMl: hemodynamics.strokeVolumeMl,
      ejectionFractionPercent: hemodynamics.ejectionFractionPercent,
      cardiacOutputLMin: hemodynamics.cardiacOutputLMin,
      meanArterialPressureMmHg: hemodynamics.meanArterialPressureMmHg,
      svrDynSecCm5: hemodynamics.svrDynSecCm5
    }),
    pulmonary: Object.freeze({
      fiO2Fraction: s.fiO2,
      alveolarPO2MmHg: gas.value.alveolarPO2MmHg,
      arterialPaO2MmHg: s.paO2,
      arterialPaCO2MmHg: s.paCO2,
      aaGradientMmHg: gas.value.alveolarArterialGradientMmHg,
      p50MmHg,
      spo2Pct
    }),
    acidBaseAndElectrolytes: Object.freeze({
      bicarbonateMmolL: s.hco3,
      arterialPh: math.arterialPh,
      acidBaseStatus: math.acidBaseStatus,
      potassiumMmolL: s.kExt,
      nernstPotassiumMv: math.nernstPotentialPotassiumMv
    }),
    renal: Object.freeze({
      estimatedGfrMlMin: renal.estimatedGfrMlMin,
      tubuloglomerularFeedbackState: renal.tubuloglomerularFeedbackState,
      finalUrineOsmolalityMosmKg: renal.finalUrineOsmolalityMosmKg
    }),
    mechanisticChain: Object.freeze({
      structure: s.structure,
      function: s.function,
      mechanism: s.mechanism,
      dysfunction: s.dysfunction,
      manifestation: s.manifestation,
      measurement: s.measurement
    }),
    truthClass: "SIMULATED_EDUCATIONAL" as const,
    clinicallyReviewed: false as const
  });
}