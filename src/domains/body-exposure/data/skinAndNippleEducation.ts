// Content for two Body superpage visuals: the layered skin model and the
// inverted-nipple patient-education module. Reference knowledge, not patient data.
//
// Same rules as anatomyExplanations.ts: our own words, sources cited, textbook
// pages empty until a doctor checks them, every citation 'needs-verification'.
// Labels and text come in Indonesian and English; the drawings carry numbers,
// arrows and motion so they still make sense without reading either.

import type { Citation, ExplanationSource } from './anatomyExplanations'
import { EXPLANATION_SOURCES } from './anatomyExplanations'

export type Lang = 'id' | 'en'
export type Bilingual = Readonly<Record<Lang, string>>

export interface EducationPoint {
  /** Number drawn on the visual; the same number in the legend. */
  n: number
  key: string
  label: Bilingual
  text: Bilingual
  cites: readonly Citation[]
}

const sp = (pmid: string, title: string, authors: string, year: number): ExplanationSource => ({
  id: `sp-${pmid}`, kind: 'statpearls', title: `${title} In: StatPearls`, authors, year, publisher: 'StatPearls Publishing',
  pmid, url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`, licence: null, checkedOn: '2026-12-14',
  recordCheck: 'Title, authors and update date read from the PubMed record.',
})
const article = (pmid: string, title: string, authors: string, journal: string, year: number, doi: string): ExplanationSource => ({
  id: `pm-${pmid}`, kind: 'journal', title: `${title} ${journal}`, authors, year, publisher: journal,
  pmid, url: `https://doi.org/${doi}`, licence: null, checkedOn: '2026-12-14',
  recordCheck: 'Title, authors, journal, year, DOI and abstract read from the PubMed record.',
})

export const EDUCATION_SOURCES: Record<string, ExplanationSource> = {
  grays42: EXPLANATION_SOURCES.grays42!,
  sobotta17v1: {
    id: 'sobotta17v1', kind: 'textbook', title: 'Sobotta Atlas of Anatomy, Vol. 1: General Anatomy and Musculoskeletal System (English/Latin)',
    authors: 'Paulsen F, Waschke J', edition: '17th', year: 2023, publisher: 'Elsevier', isbn: '978-0-7020-6765-5',
    url: 'https://shop.elsevier.com/books/sobotta-atlas-of-anatomy-vol1-17th-ed-english-latin/paulsen/978-0-7020-6765-5',
    licence: 'All rights reserved; cited only, nothing reproduced', checkedOn: '2026-12-14',
    recordCheck: 'Authors, year, subtitle and section list from two bookseller listings.',
  },
}
for (const s of [
  sp('28723009', 'Anatomy, Skin (Integument).', 'Lopez-Ojeda W, Pandey A, Alhajj M, et al.', 2022),
  sp('29262154', 'Anatomy, Skin (Integument), Epidermis.', 'Yousef H, Alhajj M, Fakoya AO, et al.', 2024),
  sp('30570967', 'Histology, Dermis.', 'Brown TM, Krishnamurthy K', 2022),
  sp('30726010', 'Histology, Skin.', 'Agarwal S, Krishnamurthy K', 2023),
  sp('29489291', 'Histology, Skin Appendages.', 'Yousef H, Miao JH, Alhajj M, et al.', 2023),
  sp('29261946', 'Anatomy, Hair Follicle.', 'Martel JL, Miao JH, Badri T, et al.', 2024),
  sp('29762994', 'Physiology, Sebaceous Glands.', 'Garza FA, Krishnamurthy K', 2026),
  sp('30020616', 'Anatomy, Skin, Sudoriferous Gland.', 'Patel BC, Treister AD, McCausland C, et al.', 2023),
  sp('30137859', 'Anatomy, Thorax, Breast.', 'Garg R, Peterson DC', 2026),
  article('10654681', 'The inverted nipple: its grading and surgical correction.', 'Han S, Hong YG', 'Plast Reconstr Surg', 1999, '10.1097/00006534-199908000-00010'),
  article('27476082', 'Treatment of the benign inverted nipple: A systematic review and recommendations for future therapy.', 'Hernandez Yenty QM, Jurgens WJ, van Zuijlen PP, et al.', 'Breast', 2016, '10.1016/j.breast.2016.07.011'),
  article('33989058', "Crowdsourcing the Public's Perception and Systematic Review of Nipple Inversion and Its Repair.", 'Stone G, Shauly O, Gould DJ', 'J Womens Health (Larchmt)', 2021, '10.1089/jwh.2020.8953'),
  article('39088932', 'Evaluating acute nipple inversion, imaging findings and outcomes.', 'Hatcher KM, Leon A, Cornell LF, et al.', 'Clin Imaging', 2024, '10.1016/j.clinimag.2024.110242'),
]) EDUCATION_SOURCES[s.id] = s

const c = (sourceId: string, section: string | null = null): Citation => ({ sourceId, section, page: null, status: 'needs-verification' })
const GRAYS_SKIN = c('grays42', 'Ch. 7 Skin and its appendages')
const SOB_SKIN = c('sobotta17v1', 'General Anatomy: Skin and its derivatives')
const GRAYS_BREAST = c('grays42', 'Ch. 53 Chest wall and breast')

const p = (n: number, key: string, label: Bilingual, text: Bilingual, cites: Citation[]): EducationPoint => ({ n, key, label, text, cites })

export const SKIN_POINTS: readonly EducationPoint[] = [
  p(1, 'epidermis', { en: 'Epidermis', id: 'Epidermis' }, {
    en: 'The outer layer is a stack of tightly joined cells with no blood vessels of its own. New cells are made at the bottom layer and pushed upward; on the way they fill with keratin, flatten and die, and the surface layer of dead cells is shed and replaced continuously. This tough, waterproof surface keeps water in and microbes out. Pigment cells (melanocytes) in the bottom layer make melanin that shields cell nuclei from ultraviolet light, and immune cells in the epidermis watch for invaders.',
    id: 'Lapisan terluar adalah tumpukan sel yang saling menempel rapat dan tidak memiliki pembuluh darah sendiri. Sel baru dibuat di lapisan paling bawah lalu terdorong ke atas; dalam perjalanannya sel terisi keratin, memipih dan mati, lalu lapisan sel mati di permukaan terus terlepas dan diganti. Permukaan yang kuat dan kedap air ini menahan air di dalam tubuh dan menahan kuman di luar. Sel pigmen (melanosit) di lapisan bawah membuat melanin yang melindungi inti sel dari sinar ultraviolet, dan sel imun di epidermis berjaga terhadap kuman.',
  }, [GRAYS_SKIN, SOB_SKIN, c('sp-29262154'), c('sp-30726010')]),
  p(2, 'dermis', { en: 'Dermis', id: 'Dermis' }, {
    en: 'Below the epidermis lies the dermis, a layer of connective tissue made of collagen, which gives strength, and elastic fibres, which let skin spring back. Its upper part rises into small ridges (dermal papillae) that lock it to the epidermis and carry capillary loops that feed the epidermis by diffusion. Its deeper part is denser and holds the blood vessels, nerves, hair follicles and glands.',
    id: 'Di bawah epidermis terdapat dermis, lapisan jaringan ikat dari kolagen yang memberi kekuatan dan serat elastis yang membuat kulit kembali ke bentuknya. Bagian atasnya membentuk tonjolan kecil (papila dermis) yang mengunci dermis ke epidermis dan membawa lengkung kapiler yang memberi makan epidermis lewat difusi. Bagian yang lebih dalam lebih padat dan menampung pembuluh darah, saraf, folikel rambut dan kelenjar.',
  }, [GRAYS_SKIN, SOB_SKIN, c('sp-30570967'), c('sp-30726010')]),
  p(3, 'hypodermis', { en: 'Hypodermis (subcutaneous fat)', id: 'Hipodermis (lemak bawah kulit)' }, {
    en: 'The hypodermis is mostly fat cells grouped into lobules separated by thin fibrous walls. It stores energy, insulates against heat loss, cushions underlying structures against knocks, and anchors the skin loosely to the fascia beneath so the skin can slide. Larger blood vessels and nerves run through it on their way to the dermis.',
    id: 'Hipodermis sebagian besar berisi sel lemak yang berkelompok dalam lobulus dan dipisahkan dinding jaringan ikat tipis. Lapisan ini menyimpan energi, menahan panas tubuh, meredam benturan untuk struktur di bawahnya, dan menambatkan kulit secara longgar ke fasia di bawahnya sehingga kulit dapat bergeser. Pembuluh darah dan saraf yang lebih besar melintas di sini sebelum masuk ke dermis.',
  }, [GRAYS_SKIN, c('sp-28723009')]),
  p(4, 'hair-follicle', { en: 'Hair follicle and hair', id: 'Folikel rambut dan rambut' }, {
    en: 'A hair follicle is a tube of epidermis that dips deep into the dermis. At its base the bulb wraps around a small dermal papilla with blood vessels, and dividing cells there build the hair shaft, which hardens with keratin as it moves up and out. Follicles grow in cycles of growth, regression and rest, which is why hairs fall out and regrow. Follicles also hold stem cells that help repair the epidermis after a wound.',
    id: 'Folikel rambut adalah tabung epidermis yang masuk jauh ke dalam dermis. Di dasarnya, bulbus membungkus papila dermis kecil yang berisi pembuluh darah, dan sel yang membelah di sana membangun batang rambut yang mengeras oleh keratin saat bergerak naik ke luar. Folikel tumbuh dalam siklus tumbuh, menyusut dan istirahat, itulah sebabnya rambut rontok lalu tumbuh lagi. Folikel juga menyimpan sel punca yang membantu memperbaiki epidermis setelah luka.',
  }, [GRAYS_SKIN, c('sp-29261946'), c('sp-29489291')]),
  p(5, 'sebaceous-gland', { en: 'Sebaceous gland', id: 'Kelenjar sebasea (minyak)' }, {
    en: 'Sebaceous glands sit beside each hair follicle and empty into it. Their cells fill with oily sebum and then break apart to release it, a whole-cell form of secretion. Sebum coats the hair and the skin surface, keeping them supple and helping limit water loss. When the follicle opening is blocked and sebum builds up, acne lesions can form.',
    id: 'Kelenjar sebasea terletak di samping setiap folikel rambut dan bermuara ke dalamnya. Sel-selnya terisi minyak (sebum) lalu pecah untuk melepaskannya, bentuk sekresi yang melibatkan seluruh sel. Sebum melapisi rambut dan permukaan kulit agar tetap lentur dan membantu mengurangi penguapan air. Bila muara folikel tersumbat dan sebum menumpuk, dapat terbentuk lesi jerawat.',
  }, [GRAYS_SKIN, c('sp-29762994'), c('sp-29489291')]),
  p(6, 'arrector-pili', { en: 'Arrector pili muscle', id: 'Otot penegak rambut (arrector pili)' }, {
    en: 'This tiny band of smooth muscle runs from the follicle to the upper dermis. When sympathetic nerves fire, in cold or fear, it contracts and pulls the hair upright, raising "goosebumps". The pull also squeezes the nearby sebaceous gland.',
    id: 'Pita kecil otot polos ini berjalan dari folikel ke dermis bagian atas. Saat saraf simpatis aktif, misalnya ketika dingin atau takut, otot ini berkontraksi dan menarik rambut berdiri sehingga muncul "merinding". Tarikannya juga menekan kelenjar sebasea di dekatnya.',
  }, [GRAYS_SKIN, c('sp-29489291')]),
  p(7, 'sweat-gland', { en: 'Eccrine sweat gland', id: 'Kelenjar keringat ekrin' }, {
    en: 'An eccrine sweat gland is a tightly coiled tube deep in the dermis with a duct that spirals up to a pore on the skin surface. When the body is hot, sympathetic nerves trigger it to release watery sweat; evaporation of that sweat from the skin carries heat away, the main way the body cools itself.',
    id: 'Kelenjar keringat ekrin adalah tabung yang bergulung rapat di dermis bagian dalam, dengan saluran yang berputar naik ke pori di permukaan kulit. Saat tubuh panas, saraf simpatis memicunya mengeluarkan keringat encer; penguapan keringat dari kulit membawa panas keluar, cara utama tubuh mendinginkan diri.',
  }, [GRAYS_SKIN, c('sp-30020616')]),
  p(8, 'vessels', { en: 'Blood vessels', id: 'Pembuluh darah' }, {
    en: 'Two networks of vessels run parallel to the surface, one deep and one just under the papillae, joined by vertical vessels. Widening them brings warm blood close to the surface to lose heat; narrowing them keeps heat in. They also feed the dermis and, by diffusion, the epidermis above.',
    id: 'Dua jaringan pembuluh darah berjalan sejajar permukaan, satu di dalam dan satu tepat di bawah papila, dihubungkan pembuluh tegak. Pelebarannya membawa darah hangat ke dekat permukaan untuk membuang panas, penyempitannya menahan panas. Pembuluh ini juga memberi makan dermis dan, lewat difusi, epidermis di atasnya.',
  }, [GRAYS_SKIN, c('sp-30570967')]),
  p(9, 'touch-receptors', { en: 'Touch and pressure receptors', id: 'Reseptor sentuh dan tekanan' }, {
    en: 'Skin is a sense organ. Small encapsulated endings in the dermal papillae respond to light touch, larger onion-like corpuscles deep in the dermis and hypodermis respond to pressure and vibration, and free nerve endings sense pain and temperature. Their signals travel along sensory nerves to the spinal cord and brain.',
    id: 'Kulit adalah organ indera. Ujung saraf kecil berkapsul di papila dermis menanggapi sentuhan ringan, badan berlapis seperti bawang di dermis dalam dan hipodermis menanggapi tekanan dan getaran, dan ujung saraf bebas merasakan nyeri dan suhu. Sinyalnya berjalan lewat saraf sensorik ke sumsum tulang belakang dan otak.',
  }, [GRAYS_SKIN, c('sp-28723009')]),
]

export interface NippleGrade {
  grade: 0 | 1 | 2 | 3
  label: Bilingual
  /** How the drawing behaves when the pull arrow is pressed and let go: projection while pulled, after release (0 = flush, 1 = normal projection, negative = inward). */
  pulled: number
  released: number
  /** Fibrous tethering bands drawn under the nipple (0-3). */
  bands: number
  text: Bilingual
}

export const NIPPLE_GRADES: readonly NippleGrade[] = [
  { grade: 0, label: { en: 'Projecting nipple', id: 'Puting menonjol' }, pulled: 1.15, released: 1, bands: 0,
    text: { en: 'The nipple points outward at rest and when touched or cold. Its smooth muscle can make it firmer and more prominent.', id: 'Puting mengarah ke luar saat istirahat maupun saat disentuh atau dingin. Otot polosnya dapat membuatnya lebih kencang dan menonjol.' } },
  { grade: 1, label: { en: 'Grade I', id: 'Derajat I' }, pulled: 1, released: 0.9, bands: 1,
    text: { en: 'The nipple sits inward but is easily drawn out with gentle pressure and stays out well. Tethering under the nipple is minimal.', id: 'Puting tertarik ke dalam tetapi mudah dikeluarkan dengan tekanan lembut dan tetap menonjol dengan baik. Tarikan jaringan di bawah puting sangat sedikit.' } },
  { grade: 2, label: { en: 'Grade II', id: 'Derajat II' }, pulled: 0.8, released: -0.5, bands: 2,
    text: { en: 'The nipple can be drawn out but does not stay and slips back inward. Moderate fibrous tissue under the nipple pulls it back. This is the most common grade in the surgical series that defined the grades.', id: 'Puting dapat dikeluarkan tetapi tidak bertahan dan kembali masuk. Jaringan ikat fibrosa sedang di bawah puting menariknya kembali. Ini derajat yang paling sering pada seri bedah yang menetapkan pembagian derajat ini.' } },
  { grade: 3, label: { en: 'Grade III', id: 'Derajat III' }, pulled: -0.2, released: -0.6, bands: 3,
    text: { en: 'The nipple can hardly be drawn out at all. Dense fibrous bands and short milk ducts hold it inward. This is the least common grade.', id: 'Puting hampir tidak dapat dikeluarkan. Pita fibrosa yang padat dan saluran susu yang pendek menahannya di dalam. Ini derajat yang paling jarang.' } },
]

export const NIPPLE_POINTS: readonly EducationPoint[] = [
  p(1, 'nipple', { en: 'Nipple', id: 'Puting' }, {
    en: 'The nipple is a raised cone at the centre of the areola. The main milk (lactiferous) ducts from the lobes of the breast converge on it and open at its tip. Smooth muscle in the nipple and areola contracts with touch, cold or breastfeeding, which firms and raises the nipple and helps empty the ducts.',
    id: 'Puting adalah tonjolan berbentuk kerucut di tengah areola. Saluran susu utama (duktus laktiferus) dari lobus payudara berkumpul di sini dan bermuara di ujungnya. Otot polos di puting dan areola berkontraksi saat disentuh, dingin atau saat menyusui, sehingga puting mengencang dan terangkat serta membantu mengosongkan saluran.',
  }, [GRAYS_BREAST, c('sp-30137859')]),
  p(2, 'areola', { en: 'Areola and its glands', id: 'Areola dan kelenjarnya' }, {
    en: 'The areola is the pigmented ring of skin around the nipple. The small bumps on it are areolar glands, which release an oily secretion that protects the skin during breastfeeding.',
    id: 'Areola adalah lingkaran kulit berpigmen di sekitar puting. Tonjolan kecil di permukaannya adalah kelenjar areola yang mengeluarkan cairan berminyak untuk melindungi kulit selama menyusui.',
  }, [GRAYS_BREAST, c('sp-30137859')]),
  p(3, 'ducts', { en: 'Milk ducts', id: 'Saluran susu' }, {
    en: 'In an inverted nipple, the ducts under the nipple are often relatively short, and they are surrounded by fibrous bands that tether the nipple inward. How hard it is to draw the nipple out reflects how much of this tethering tissue there is.',
    id: 'Pada puting yang masuk ke dalam, saluran di bawah puting sering relatif pendek dan dikelilingi pita fibrosa yang menambatkan puting ke dalam. Sulit atau mudahnya puting dikeluarkan mencerminkan banyaknya jaringan penambat ini.',
  }, [c('pm-10654681')]),
  p(4, 'fibrous-bands', { en: 'Fibrous bands', id: 'Pita fibrosa' }, {
    en: 'In the grading used by surgeons, fibrosis under the nipple is minimal in grade I, moderate in grade II and severe in grade III, and the grade is judged by how easily the nipple can be drawn out and whether it stays out.',
    id: 'Dalam pembagian derajat yang dipakai dokter bedah, fibrosis di bawah puting minimal pada derajat I, sedang pada derajat II dan berat pada derajat III, dan derajatnya dinilai dari seberapa mudah puting dikeluarkan dan apakah ia bertahan menonjol.',
  }, [c('pm-10654681')]),
]

export const NIPPLE_FACTS: readonly { key: string; text: Bilingual; cites: readonly Citation[] }[] = [
  { key: 'common', text: {
    en: 'An inward or flat nipple is common. A review reports it in about one in ten women, and it is often present from puberty on one or both sides. Long-standing inversion is usually harmless, though it can make breastfeeding harder.',
    id: 'Puting yang masuk ke dalam atau datar cukup sering. Sebuah tinjauan melaporkan sekitar satu dari sepuluh perempuan mengalaminya, sering sejak pubertas di satu atau kedua sisi. Puting yang sudah lama masuk ke dalam biasanya tidak berbahaya, meski dapat membuat menyusui lebih sulit.',
  }, cites: [c('pm-33989058'), c('pm-27476082')] },
  { key: 'treatment', text: {
    en: 'A systematic review found no non-invasive treatment that met its criteria, and recommended that when surgery is chosen for a benign inverted nipple, a method that preserves the milk ducts should be tried first. The decision belongs with a doctor and the person.',
    id: 'Sebuah tinjauan sistematis tidak menemukan terapi non-invasif yang memenuhi kriterianya, dan menyarankan bila operasi dipilih untuk puting masuk yang jinak, metode yang mempertahankan saluran susu dicoba lebih dulu. Keputusannya ada pada dokter dan orang yang bersangkutan.',
  }, cites: [c('pm-27476082')] },
  { key: 'see-doctor', text: {
    en: 'See a doctor soon if a nipple that used to point out turns inward, especially on one side only, or if it comes with a lump, discharge (especially bloody), or skin changes such as dimpling, redness or scaling. In one large imaging study of newly inverted nipples, most were benign but about 6.5% were linked to cancer, so a new change needs an examination.',
    id: 'Segera periksa ke dokter bila puting yang dulunya menonjol berubah masuk ke dalam, terutama hanya di satu sisi, atau disertai benjolan, cairan keluar (terutama berdarah), atau perubahan kulit seperti cekungan, kemerahan atau bersisik. Pada satu studi pencitraan besar tentang puting yang baru masuk ke dalam, sebagian besar jinak tetapi sekitar 6,5% berkaitan dengan kanker, sehingga perubahan baru perlu diperiksa.',
  }, cites: [c('pm-39088932')] },
]

export function educationSource(cite: Citation): ExplanationSource {
  return EDUCATION_SOURCES[cite.sourceId]!
}
