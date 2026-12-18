// What differs between the reference bodies, by sex and life stage.
// Each note is our own paraphrase of what the cited StatPearls chapter's abstract
// states (read via PubMed on 2026-12-15). Page numbers stay empty until a doctor
// checks the full chapter; every citation is marked "needs-verification".
// StatPearls is free to read on NCBI Bookshelf; its reuse licence is not
// confirmed here, so nothing is copied, only paraphrased.

export type VariantGroup = 'woman' | 'man' | 'older' | 'child' | 'baby'

export interface VariantCitation {
  pmid: string
  title: string
  page: null
  status: 'needs-verification'
}

export interface VariantNote {
  group: VariantGroup
  heading: { id: string; en: string }
  text: { id: string; en: string }
  cites: VariantCitation[]
}

const sp = (pmid: string, title: string): VariantCitation => ({ pmid, title, page: null, status: 'needs-verification' })

export const VARIANT_NOTES: readonly VariantNote[] = [
  {
    group: 'woman',
    heading: { id: 'Perempuan dewasa', en: 'Adult woman' },
    text: {
      id: 'Panggul menopang berat tubuh bagian atas, meneruskannya ke tungkai, dan melindungi organ panggul. Pada perempuan, rahim terletak di belakang kandung kemih dan di depan rektum, dari fundus sampai serviks. Sepasang ovarium menghasilkan estrogen dan progesteron. Payudara terutama berisi jaringan kelenjar dan lemak yang dialirkan oleh saluran susu ke puting.',
      en: 'The pelvis carries the weight of the upper body, passes it to the legs and protects the pelvic organs. In women the uterus sits behind the bladder and in front of the rectum, from the fundus down to the cervix. The paired ovaries make oestrogen and progesterone. The breast is mostly glandular and fatty tissue drained by milk ducts to the nipple.',
    },
    cites: [
      sp('29489173', 'Anatomy, Abdomen and Pelvis, Pelvis. StatPearls'),
      sp('29262069', 'Anatomy, Abdomen and Pelvis: Uterus. StatPearls'),
      sp('31424771', 'Anatomy, Abdomen and Pelvis, Ovary. StatPearls'),
      sp('30137859', 'Anatomy, Thorax, Breast. StatPearls'),
    ],
  },
  {
    group: 'man',
    heading: { id: 'Laki-laki dewasa', en: 'Adult man' },
    text: {
      id: 'Pada laki-laki, prostat terletak di panggul sejati dan menambahkan cairan basa yang melindungi dan memberi nutrisi sperma. Testis di skrotum punya fungsi hormon dan produksi sperma; epididimis di sisi belakangnya menyimpan dan mematangkan sperma.',
      en: 'In men the prostate lies in the true pelvis and adds an alkaline fluid that protects and nourishes sperm. The testes in the scrotum have both a hormone role and a sperm-making role; the epididymis along their back stores and matures sperm.',
    },
    cites: [
      sp('31082031', 'Anatomy, Abdomen and Pelvis, Prostate. StatPearls'),
      sp('29261881', 'Anatomy, Abdomen and Pelvis: Testes. StatPearls'),
    ],
  },
  {
    group: 'older',
    heading: { id: 'Lansia', en: 'Older adults' },
    text: {
      id: 'Dengan bertambahnya usia, massa dan kekuatan otot dapat turun bertahap (sarkopenia). Ini dinilai dari kekuatan otot, jumlah atau mutu otot, dan kemampuan fisik, dan berkaitan dengan lebih sering jatuh dan patah tulang.',
      en: 'With age, muscle mass and strength can fall step by step (sarcopenia). It is judged by muscle strength, muscle amount or quality, and physical performance, and it goes with more falls and fractures.',
    },
    cites: [sp('32809648', 'Sarcopenia. StatPearls')],
  },
  {
    group: 'child',
    heading: { id: 'Anak', en: 'Children' },
    text: {
      id: 'Anak tumbuh melalui tonggak perkembangan di lima ranah: motorik kasar, motorik halus, bahasa, kognitif, serta sosial-emosional. Mengenali tonggak ini membantu menemukan keterlambatan lebih awal.',
      en: 'Children grow through developmental milestones in five areas: gross motor, fine motor, language, thinking, and social-emotional. Knowing them helps spot a delay early.',
    },
    cites: [sp('32491450', 'Developmental Milestones. StatPearls')],
  },
  {
    group: 'baby',
    heading: { id: 'Bayi', en: 'Babies' },
    text: {
      id: 'Saat lahir, tulang tengkorak belum menyatu: lima tulang utama dipisahkan sutura, dengan celah lunak (ubun-ubun). Ini memungkinkan kepala menyesuaikan bentuk saat persalinan dan otak tumbuh cepat. Ubun-ubun cekung bisa tanda dehidrasi, dan menonjol bisa tanda infeksi.',
      en: 'At birth the skull bones are not yet joined: five main bones are separated by sutures, with soft gaps (fontanelles). This lets the head mould during birth and the brain grow fast. A sunken fontanelle can point to dehydration, and a bulging one to infection.',
    },
    cites: [sp('31194354', 'Anatomy, Head and Neck: Fontanelles. StatPearls')],
  },
]

/** Which note fits a body in the picker. */
export function variantGroup(sex: 'female' | 'male', age: number): VariantGroup {
  if (age >= 65) return 'older'
  if (age >= 18) return sex === 'female' ? 'woman' : 'man'
  if (age >= 2) return 'child'
  return 'baby'
}
