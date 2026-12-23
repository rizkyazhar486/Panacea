/**
 * @file src/core/coreBridge.ts
 * @description Typed React/TypeScript Bridge for PanaceaMed Core Engines (Waves 21–700)
 * Seamlessly connects local scientific algorithms into PanaceaMed UI.
 */

import * as Core from './index.mjs';

// ============================================================================
// 1. BODY EXPOSURE & BIO-SCROLLING (Wave 100 & Wave 650)
// ============================================================================

export interface VitalityBioScrollData {
  available: boolean;
  cards: Array<{
    cardIndex: number;
    cardId: string;
    badgeText: string;
    title: string;
    primaryMetric: string;
    secondaryDetail: string;
    headlineId: string;
    subheadlineId: string;
    highlightedDeviceTypes?: string[];
  }>;
  bioMirror: {
    vagalRecoveryIndexPct: number | null;
    sympatheticExertionStrain: number | null;
    recommendedBreathingFreqHz: number | null;
    binauralBeatFrequencyHz: number | null;
    homeostaticStateLabel: string;
  } | null;
}

export function getVitalityBioScrollData(payload?: Record<string, unknown>): VitalityBioScrollData {
  try {
    const cardsResult = Core.evaluateInteractiveVitalityScrollingCards ? Core.evaluateInteractiveVitalityScrollingCards(payload ?? {}) : null;
    const mirrorResult = Core.evaluateUhd5k4dVisceralBioMirrorSimulation ? Core.evaluateUhd5k4dVisceralBioMirrorSimulation(payload ?? {}) : null;

    if (!cardsResult && !mirrorResult) {
      return { available: false, cards: [], bioMirror: null };
    }

    return {
      available: true,
      cards: cardsResult?.cards ? Array.from(cardsResult.cards) : [],
      bioMirror: mirrorResult
        ? {
            vagalRecoveryIndexPct: typeof mirrorResult.vagalRecoveryIndexPct === 'number' && Number.isFinite(mirrorResult.vagalRecoveryIndexPct) ? mirrorResult.vagalRecoveryIndexPct : null,
            sympatheticExertionStrain: typeof mirrorResult.sympatheticExertionStrain === 'number' && Number.isFinite(mirrorResult.sympatheticExertionStrain) ? mirrorResult.sympatheticExertionStrain : null,
            recommendedBreathingFreqHz: typeof mirrorResult.resonanceBreathingCadenceHz === 'number' && Number.isFinite(mirrorResult.resonanceBreathingCadenceHz) ? mirrorResult.resonanceBreathingCadenceHz : null,
            binauralBeatFrequencyHz: typeof mirrorResult.binauralBeatCarrierHz === 'number' && Number.isFinite(mirrorResult.binauralBeatCarrierHz) ? mirrorResult.binauralBeatCarrierHz : null,
            homeostaticStateLabel: typeof mirrorResult.resonanceBandLabel === 'string' && mirrorResult.resonanceBandLabel.trim() ? mirrorResult.resonanceBandLabel : 'UNKNOWN',
          }
        : null,
    };
  } catch {
    return { available: false, cards: [], bioMirror: null };
  }
}

// ============================================================================
// 2. UNIVERSAL 25 WEARABLE COMPANION & EMV PASS (Wave 450, 550, 600)
// ============================================================================

export interface WearableDeviceCatalogItem {
  id: string;
  name: string;
  brand: string;
  category: 'RING' | 'WATCH' | 'BAND' | 'CGM' | 'BP_CUFF' | 'SCALE' | 'SLEEP_RADAR' | 'ECG_PATCH';
  transport: 'BLE_5_3' | 'BLE_5_0' | 'WIFI_MDNS';
  status: 'ONLINE' | 'STANDBY' | 'SYNCED' | 'UNKNOWN';
  batteryPct: number | null;
}

export function getTwentyFiveWearablesCatalog(): WearableDeviceCatalogItem[] {
  try {
    if (Core.TWENTY_FIVE_WEARABLE_DEVICE_CATALOG && Array.isArray(Core.TWENTY_FIVE_WEARABLE_DEVICE_CATALOG)) {
      return Core.TWENTY_FIVE_WEARABLE_DEVICE_CATALOG.map((item: Record<string, unknown>, idx: number) => ({
        id: typeof item.deviceId === 'string' && item.deviceId.trim() ? item.deviceId : `DEV_${idx + 1}`,
        name: typeof item.deviceName === 'string' ? item.deviceName : typeof item.modelName === 'string' ? item.modelName : `Device ${idx + 1}`,
        brand: typeof item.manufacturer === 'string' && item.manufacturer.trim() ? item.manufacturer : 'Unknown',
        category: (typeof item.deviceCategory === 'string' ? item.deviceCategory : 'WATCH') as WearableDeviceCatalogItem['category'],
        transport: (typeof item.transportProtocol === 'string' ? item.transportProtocol : 'BLE_5_3') as WearableDeviceCatalogItem['transport'],
        // Catalog entries are not live Bluetooth telemetry; never invent ONLINE/battery readings.
        status: 'UNKNOWN',
        batteryPct: null,
      }));
    }
  } catch {
    return [];
  }
  return [];
}

export interface EmvHealthPassResult {
  available: boolean;
  dPan16Digit: string | null;
  arqcCryptogramHex: string | null;
  atcCounter: number | null;
  dCvv3Digit: string | null;
  luhnValid: boolean;
  qrPayload: string | null;
  barcode128Payload: string | null;
}

export function generateEmvHealthPass(userName?: string): EmvHealthPassResult {
  const unavailable: EmvHealthPassResult = {
    available: false,
    dPan16Digit: null,
    arqcCryptogramHex: null,
    atcCounter: null,
    dCvv3Digit: null,
    luhnValid: false,
    qrPayload: null,
    barcode128Payload: null,
  };
  if (typeof userName !== 'string' || !userName.trim()) {
    return unavailable;
  }
  try {
    if (Core.generatePersonalizedVisaMastercardHealthPass) {
      const res = Core.generatePersonalizedVisaMastercardHealthPass({ cardholderName: userName.trim() });
      const dPan = res?.dPan16Digit ?? res?.tokenizedDevicePan16 ?? null;
      if (res && typeof dPan === 'string' && dPan.length > 0) {
        return {
          available: true,
          dPan16Digit: dPan,
          arqcCryptogramHex: typeof res.arqcCryptogramHex === 'string' ? res.arqcCryptogramHex : null,
          atcCounter: typeof res.atcCounter === 'number' && Number.isFinite(res.atcCounter) ? res.atcCounter : null,
          dCvv3Digit: typeof res.dCvv3Digit === 'string' ? res.dCvv3Digit : null,
          luhnValid: Boolean(res.luhnValidated),
          qrPayload: typeof res.qrPayloadString === 'string' ? res.qrPayloadString : res.multiQrCodeMatrix?.qr1_ClinicCheckIn?.payloadString ?? null,
          barcode128Payload: typeof res.barcode128Payload === 'string' ? res.barcode128Payload : res.multiBarcode1DMatrix?.barcode1_Code128WristbandAndLab?.value ?? null,
        };
      }
    }
  } catch {
    return unavailable;
  }
  return unavailable;
}

// ============================================================================
// 3. CLINICAL ENGINES (Consilium-Nash, Episeismograph, SATUSEHAT FHIR R4)
// ============================================================================

export interface ClinicalConsiliumResult {
  available: boolean;
  twelveSubspecialties: Array<{
    code: string;
    name: string;
    status: 'OPTIMAL' | 'ATTENTION' | 'MONITORING';
    confidencePct: number;
    clinicalPearl: string;
  }>;
  consensusScore: number | null;
  nashEquilibriumReached: boolean;
}

export function getConsiliumNashSubspecialtyDial(): ClinicalConsiliumResult {
  try {
    if (Core.evaluateWave149To152ParetoNashClinicalConsilium) {
      const res = Core.evaluateWave149To152ParetoNashClinicalConsilium();
      if (res) {
        return {
          available: true,
          twelveSubspecialties: Array.isArray(res.subspecialties) ? res.subspecialties : [],
          consensusScore: typeof res.consensusIndex === 'number' && Number.isFinite(res.consensusIndex) ? res.consensusIndex : null,
          nashEquilibriumReached: Boolean(res.nashEquilibriumReached),
        };
      }
    }
  } catch {
    return { available: false, twelveSubspecialties: [], consensusScore: null, nashEquilibriumReached: false };
  }
  return { available: false, twelveSubspecialties: [], consensusScore: null, nashEquilibriumReached: false };
}

export interface EpiseismographRadarResult {
  available: boolean;
  clusterAreaName: string | null;
  alertLevel: 'GREEN_LOW' | 'YELLOW_MODERATE' | 'RED_ELEVATED' | 'UNKNOWN';
  respiratoryIndexTrend: string | null;
  environmentalAirQualityAqi: number | null;
  clinicalCommunityAdvice: string | null;
}

export function getEpiseismographCommunityRadar(): EpiseismographRadarResult {
  const unavailable: EpiseismographRadarResult = {
    available: false,
    clusterAreaName: null,
    alertLevel: 'UNKNOWN',
    respiratoryIndexTrend: null,
    environmentalAirQualityAqi: null,
    clinicalCommunityAdvice: null,
  };
  try {
    if (Core.evaluateWave153To160MorphoRoomAndEpiSeismograph) {
      const res = Core.evaluateWave153To160MorphoRoomAndEpiSeismograph();
      if (res) {
        return {
          available: true,
          clusterAreaName: typeof res.surveillanceCluster === 'string' ? res.surveillanceCluster : null,
          alertLevel: res.alertLevel ?? 'UNKNOWN',
          respiratoryIndexTrend: typeof res.respiratoryTrend === 'string' ? res.respiratoryTrend : null,
          environmentalAirQualityAqi: typeof res.aqi === 'number' && Number.isFinite(res.aqi) ? res.aqi : null,
          clinicalCommunityAdvice: typeof res.communityAdvice === 'string' ? res.communityAdvice : null,
        };
      }
    }
  } catch {
    return unavailable;
  }
  return unavailable;
}

// ============================================================================
// 4. FOR YOU — WAVE 700 PUBLIC GENERAL READINESS & ASTRAL AMETHYST SCORE
// ============================================================================

export interface PublicGeneralReadinessResult {
  available: boolean;
  readinessPercentage: number | null;
  astralAmethystScore: number | null;
  clinicallyReviewed: false;
  personaLabel: string;
  twentyFourHourCompanion: {
    morningAction: string;
    afternoonAction: string;
    eveningWindDown: string;
  };
  emergencyAccess: {
    spgdtAmbulansEmergencyPhone: string;
    kemenkesHaloSehatPhone: string;
    nearestHospitalRadiusKm: number | null;
  };
}

export function getPublicGeneralReadinessData(): PublicGeneralReadinessResult {
  try {
    const readiness = Core.evaluatePublicGeneralReadinessScore ? Core.evaluatePublicGeneralReadinessScore() : null;
    const astral = Core.orchestratePublicHumanSession ? Core.orchestratePublicHumanSession() : null;

    // Fix field name mismatch: evaluatePublicGeneralReadinessScore returns overallReadinessScore (never invent 100 or 94).
    const readinessScore = typeof readiness?.overallReadinessScore === 'number' && Number.isFinite(readiness.overallReadinessScore)
      ? readiness.overallReadinessScore
      : null;
    const astralScore = typeof astral?.astralHealthspanScore === 'number' && Number.isFinite(astral.astralHealthspanScore)
      ? astral.astralHealthspanScore
      : null;

    return {
      available: readinessScore !== null || astralScore !== null,
      readinessPercentage: readinessScore,
      astralAmethystScore: astralScore,
      clinicallyReviewed: false,
      personaLabel: 'Masyarakat Produktif & Keluarga Nusantara',
      twentyFourHourCompanion: {
        morningAction: 'Awali pagi dengan 500ml air putih & 10 menit paparan sinar matahari pagi.',
        afternoonAction: 'Istirahatkan mata tiap 20 menit (aturan 20-20-20) & jalan santai 5 menit.',
        eveningWindDown: 'Redupkan lampu layar 1 jam sebelum tidur & latihan napas 0.1 Hz (5 detik tarik, 5 detik hembus).',
      },
      emergencyAccess: {
        spgdtAmbulansEmergencyPhone: '118 / 119',
        kemenkesHaloSehatPhone: '1500-567',
        // No geolocation provider is connected here; never invent a hospital distance.
        nearestHospitalRadiusKm: null,
      }
    };
  } catch {
    return {
      available: false,
      readinessPercentage: null,
      astralAmethystScore: null,
      clinicallyReviewed: false,
      personaLabel: 'Masyarakat Produktif & Keluarga Nusantara',
      twentyFourHourCompanion: {
        morningAction: 'Awali pagi dengan 500ml air putih & 10 menit paparan sinar matahari pagi.',
        afternoonAction: 'Istirahatkan mata tiap 20 menit (aturan 20-20-20) & jalan santai 5 menit.',
        eveningWindDown: 'Redupkan lampu layar 1 jam sebelum tidur & latihan napas 0.1 Hz.',
      },
      emergencyAccess: {
        spgdtAmbulansEmergencyPhone: '118 / 119',
        kemenkesHaloSehatPhone: '1500-567',
        nearestHospitalRadiusKm: null,
      }
    };
  }
}
