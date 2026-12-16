// Model cards for the published risk equations the What-If simulator uses.
//
// Every number here was read from the PubMed abstract of the cited paper
// (checkedOn). Nothing is inferred beyond that abstract: a field the abstract
// does not report stays null, and `limits` only states what the abstract and
// this repository show (for example, that Panacea has not recalibrated the
// equation). Clinical review is still pending (clinically_reviewed stays false
// in governance/CALCULATOR_REVIEW_REGISTRY.json).

export interface ModelCardText {
  id: string
  en: string
}

export interface ModelCard {
  /** Same id as the entry in governance/CALCULATOR_REVIEW_REGISTRY.json. */
  registryId: string
  name: ModelCardText
  pmid: string
  doi: string
  citation: string
  checkedOn: string
  population: {
    participants: number
    women: number | null
    meanAgeYears: number | null
    ageRangeYears: [number, number]
    setting: ModelCardText
    entryCondition: ModelCardText
  }
  outcome: ModelCardText
  followUpYears: number
  events: number | null
  variables: ModelCardText[]
  discrimination: { label: ModelCardText; cStatistic: number }[]
  limits: ModelCardText[]
}

export const MODEL_CARDS: ModelCard[] = [
  {
    registryId: 'framinghamInputs',
    name: { id: 'Risiko KV umum Framingham 10 tahun', en: 'Framingham general CVD 10-year risk' },
    pmid: '18212285',
    doi: '10.1161/CIRCULATIONAHA.107.699579',
    citation:
      "D'Agostino RB Sr, Vasan RS, Pencina MJ, et al. General cardiovascular risk profile for use in primary care: the Framingham Heart Study. Circulation. 2008;117(6):743-53.",
    checkedOn: '2026-12-15',
    population: {
      participants: 8491,
      women: 4522,
      meanAgeYears: 49,
      ageRangeYears: [30, 74],
      setting: { id: 'Peserta Framingham Heart Study (Amerika Serikat)', en: 'Framingham Heart Study participants (United States)' },
      entryCondition: {
        id: 'Bebas penyakit kardiovaskular saat pemeriksaan rutin',
        en: 'Free of cardiovascular disease at a routine examination',
      },
    },
    outcome: {
      id: 'Kejadian kardiovaskular pertama: penyakit jantung koroner, stroke, penyakit arteri perifer atau gagal jantung',
      en: 'First cardiovascular event: coronary heart disease, stroke, peripheral artery disease or heart failure',
    },
    followUpYears: 12,
    events: 1174,
    variables: [
      { id: 'Umur', en: 'Age' },
      { id: 'Jenis kelamin (persamaan terpisah)', en: 'Sex (separate equations)' },
      { id: 'Kolesterol total', en: 'Total cholesterol' },
      { id: 'Kolesterol HDL', en: 'HDL cholesterol' },
      { id: 'Tekanan darah sistolik', en: 'Systolic blood pressure' },
      { id: 'Sedang diobati untuk hipertensi', en: 'Treatment for hypertension' },
      { id: 'Merokok', en: 'Smoking' },
      { id: 'Diabetes', en: 'Diabetes' },
    ],
    discrimination: [
      { label: { id: 'Laki-laki', en: 'Men' }, cStatistic: 0.763 },
      { label: { id: 'Perempuan', en: 'Women' }, cStatistic: 0.793 },
    ],
    limits: [
      {
        id: 'Dikembangkan pada satu kohort komunitas di Amerika Serikat. Abstrak tidak melaporkan validasi pada populasi Indonesia atau Asia.',
        en: 'Derived in one United States community cohort. The abstract reports no validation in Indonesian or Asian populations.',
      },
      {
        id: 'Panacea belum mengkalibrasi ulang persamaan ini untuk Indonesia, dan belum ada tinjauan klinis.',
        en: 'Panacea has not recalibrated this equation for Indonesia, and clinical review is still pending.',
      },
      {
        id: 'Hanya untuk umur 30 sampai 74 tahun tanpa penyakit kardiovaskular sebelumnya. Di luar itu angka tidak berlaku.',
        en: 'Only for ages 30 to 74 without earlier cardiovascular disease. Outside that the number does not apply.',
      },
      {
        id: 'Perkiraan risiko kelompok, bukan ramalan pribadi dan bukan bukti bahwa mengubah satu faktor akan menurunkan risiko sebesar itu.',
        en: 'A group risk estimate, not a personal forecast, and not proof that changing one factor lowers risk by that amount.',
      },
    ],
  },
]

export function modelCardFor(registryId: string): ModelCard | undefined {
  return MODEL_CARDS.find((c) => c.registryId === registryId)
}
