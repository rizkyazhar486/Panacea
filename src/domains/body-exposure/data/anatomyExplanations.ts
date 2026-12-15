// One-paragraph explanations of what each named anatomy structure does and how
// it works, for the Body superpage. Reference knowledge, not patient data.
//
// Writing rules (Rizky, 14 Dec 2026):
// - Every paragraph is written in our own words and cites its sources, the way a
//   thesis does. No passages, tables or figures are copied from any book.
// - Textbooks are cited by title, edition and chapter. The page stays null until
//   a doctor checks it against a legitimate copy; until then every citation is
//   marked 'needs-verification'.
// - StatPearls chapters are cited by PMID. Their licence was not confirmed when
//   these entries were written (the NCBI page could not be opened), so no
//   StatPearls text or figure is reused here.
// - `names` must match the base names in src/lib/bodyIndex.gen.ts or
//   src/lib/systemAtlas.gen.ts exactly; scripts/uji/anatomy-explanations.mts checks it.

import { SKELETAL_EXPLANATIONS, SKELETAL_SOURCES } from './skeletalExplanations'

export type SourceKind = 'textbook' | 'statpearls'

export interface ExplanationSource {
  id: string
  kind: SourceKind
  title: string
  authors: string
  edition?: string
  year: number
  publisher: string
  isbn?: string
  pmid?: string
  url: string
  /** Licence as confirmed at `checkedOn`, or null when it could not be confirmed. */
  licence: string | null
  checkedOn: string
  /** What was checked about the bibliographic record itself. */
  recordCheck: string
}

export interface Citation {
  sourceId: string
  /** Chapter or section as listed in the publisher's table of contents; null when not confirmed. */
  section: string | null
  /** Left empty until a doctor checks it against a legitimate copy. */
  page: null
  status: 'needs-verification'
}

export interface AnatomyExplanation {
  id: string
  title: string
  names: readonly string[]
  paragraph: string
  cites: readonly Citation[]
  /** Deeper sections, each only where the cited source supports it. */
  sections?: { structure?: string; function?: string; clinical?: string }
  kind: 'reference-knowledge'
}

export const EXPLANATION_SOURCES: Record<string, ExplanationSource> = {
  grays42: {
    id: 'grays42',
    kind: 'textbook',
    title: "Gray's Anatomy: The Anatomical Basis of Clinical Practice",
    authors: 'Standring S (ed.)',
    edition: '42nd',
    year: 2020,
    publisher: 'Elsevier',
    isbn: '978-0-7020-7705-0',
    url: 'https://shop.elsevier.com/books/grays-anatomy/standring/978-0-7020-7705-0',
    licence: 'All rights reserved; cited only, nothing reproduced',
    checkedOn: '2026-12-14',
    recordCheck: 'Title, edition, editor, edition date and chapter list read from the publisher page.',
  },
  sobotta17v2: {
    id: 'sobotta17v2',
    kind: 'textbook',
    title: 'Sobotta Atlas of Anatomy, Vol. 2: Internal Organs (English/Latin)',
    authors: 'Paulsen F, Waschke J',
    edition: '17th',
    year: 2023,
    publisher: 'Elsevier',
    isbn: '978-0-7020-6766-2',
    url: 'https://shop.elsevier.com/books/sobotta-atlas-of-anatomy-vol-2-17th-ed-english-latin/paulsen/978-0-7020-6766-2',
    licence: 'All rights reserved; cited only, nothing reproduced',
    checkedOn: '2026-12-14',
    recordCheck: 'Edition, year and ISBN from the publisher page; authors and chapter list from a bookseller listing.',
  },
}

const sp = (pmid: string, title: string, authors: string, year: number): ExplanationSource => ({
  id: `sp-${pmid}`,
  kind: 'statpearls',
  title: `${title} In: StatPearls`,
  authors,
  year,
  publisher: 'StatPearls Publishing',
  pmid,
  url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
  licence: null,
  checkedOn: '2026-12-14',
  recordCheck: 'Title, authors and update date read from the PubMed record.',
})

const STATPEARLS: ExplanationSource[] = [
  sp('29763190', 'Anatomy, Abdomen and Pelvis: Liver.', 'Vernon H, Wehrle CJ, Alia VSK, et al.', 2022),
  sp('29083749', 'Anatomy, Abdomen and Pelvis: Gallbladder.', 'Jones MW, Boget B, Arbor TC, et al.', 2026),
  sp('29083810', 'Anatomy, Abdomen and Pelvis: Biliary Ducts.', 'Hundt M, Wu CY, Young M', 2023),
  sp('30725792', 'Physiology, Biliary.', 'Dave HD, Shumway KR, Al Obaidi NM', 2022),
  sp('30422507', 'Anatomy, Abdomen and Pelvis, Pancreas.', 'Talathi SS, Omole AE, Young M', 2025),
  sp('29493959', 'Anatomy, Abdomen and Pelvis: Stomach.', 'Chaudhry SR, Liman MNP, Omole AE, et al.', 2024),
  sp('29494119', 'Anatomy, Thorax, Esophagus.', 'Omole AE, Bordoni B', 2026),
  sp('29494012', 'Anatomy, Abdomen and Pelvis: Duodenum.', 'Omole AE, Gogna S, Khorasani-Zadeh A', 2026),
  sp('29083773', 'Anatomy, Abdomen and Pelvis, Small Intestine.', 'Collins JT, Nguyen A, Omole AE, et al.', 2025),
  sp('29261962', 'Anatomy, Abdomen and Pelvis: Large Intestine.', 'Omole AE, Mandiga P, Kahai P, et al.', 2025),
  sp('31751014', 'Anatomy, Abdomen and Pelvis: Sigmoid Colon.', 'Omole AE, Sajjad H', 2026),
  sp('29083761', 'Anatomy, Abdomen and Pelvis: Appendix.', 'Hodge BD, Kashyap S, Khorasani-Zadeh A', 2023),
  sp('30521209', 'Anatomy, Abdomen and Pelvis, Peritoneum.', 'Kalra A, Wehrle CJ, Tuma F', 2023),
  sp('29494007', 'Anatomy, Abdomen and Pelvis: Kidneys.', 'Garza FA, Leslie SW', 2025),
  sp('30422575', 'Anatomy, Abdomen and Pelvis Ureter.', 'Lescay HA, Jiang J, Leslie SW, et al.', 2024),
  sp('30285360', 'Anatomy, Abdomen and Pelvis: Bladder.', 'Shermadou ES, Rahman S, Leslie SW', 2023),
  sp('29489211', 'Anatomy, Abdomen and Pelvis: Adrenal Glands (Suprarenal Glands).', 'Megha R, Wehrle CJ, Kashyap S, et al.', 2022),
  sp('31082031', 'Anatomy, Abdomen and Pelvis, Prostate.', 'Singh O, Bolla SR', 2023),
  sp('29763029', 'Anatomy, Abdomen and Pelvis, Seminal Vesicle.', 'McKay AC, Odeluga N, Jiang J, et al.', 2023),
  sp('29261881', 'Anatomy, Abdomen and Pelvis: Testes.', 'Tiwana MS, Leslie SW', 2023),
  sp('29489230', 'Anatomy, Abdomen and Pelvis, Penis.', 'Sam P, LaGrange CA', 2023),
  sp('28846296', 'Anatomy, Head and Neck, Trachea.', 'Derricott H, Jimenez J, La Rose J', 2026),
  sp('29262068', 'Anatomy, Thorax, Lungs.', 'Chaudhry R, Omole AE, Bordoni B', 2024),
  sp('30085590', 'Anatomy, Thorax, Lung Pleura And Mediastinum.', 'Mahabadi N, Goizueta AA, Bordoni B', 2024),
  sp('29262169', 'Anatomy, Head and Neck, Thyroid.', 'Allen E, Fingeret A', 2025),
  sp('30725888', 'Anatomy, Head and Neck, Parathyroid.', 'Ilahi A, Muco E, Ilahi TB', 2023),
  sp('30085581', 'Anatomy, Adenohypophysis (Pars Anterior, Anterior Pituitary).', 'Ilahi S, Ilahi TB', 2022),
  sp('32809568', 'Anatomy, Neurohypophysis.', 'Venugopal S, Launico MV', 2026),
  sp('30247830', 'Physiology, Pineal Gland.', 'Ilahi S, Beriwal N, Ilahi TB', 2023),
  sp('29939559', 'Anatomy, Head and Neck, Tongue.', 'Dotiwala AK, Samra NS', 2023),
  sp('30855909', 'Anatomy, Head and Neck, Salivary Glands.', 'Ghannam MG, Singh P', 2023),
  sp('30480958', 'Anatomy, Head and Neck, Parotid Gland.', 'Chason HM, Downs BW', 2024),
  sp('31194412', 'Anatomy, Head and Neck, Submandibular Gland.', 'La Rose J, Ryan J', 2026),
  sp('30571047', 'Anatomy, Head and Neck, Sublingual Gland.', 'Grewal JS, Bordoni B, Shah J, et al.', 2023),
  sp('31334991', 'Anatomy, Head and Neck, Pharynx.', 'Albahout KS, Lopez RA', 2023),
  sp('30855790', 'Anatomy, Head and Neck: Larynx.', 'Suárez-Quintanilla J, Fernández Cabrera A, Sharma S', 2023),
  sp('32491749', 'Anatomy, Head and Neck, Palate.', 'Helwany M, Rathee M', 2023),
  sp('32809497', 'Anatomy, Head and Neck, Oral Gingiva.', 'Koller A, Sapra A', 2023),
  sp('31334952', 'Anatomy, Head and Neck, Nasal Cavity.', 'Sobiesk JL, Munakomi S', 2023),
  // Whole body beyond the viscera (added 2026-12-18; each record read from PubMed that day).
  sp('29262022', 'Anatomy, Thorax, Heart.', 'Rehman I, Rehman A', 2023),
  sp('30844167', 'Anatomy, Thorax, Heart Aorta.', 'Shahoud JS, Miao JH, Bolla SR', 2023),
  sp('29261906', 'Anatomy, Thorax, Heart Arteries.', 'Chaudhry R, Rahman S, Law MA', 2023),
  sp('30521233', 'Anatomy, Thorax, Heart Pulmonary Arteries.', 'Tucker WD, Weber C, Burns B', 2023),
  sp('30725932', 'Neuroanatomy, Cerebral Cortex.', 'Javed K, Reddy V, Lui F', 2023),
  sp('31194341', 'Neuroanatomy, Thalamus.', 'Torrico TJ, Munakomi S', 2023),
  sp('31335017', 'Neuroanatomy, Brainstem.', 'Basinger H, Hogg JP', 2023),
  sp('30844194', 'Neuroanatomy, Cerebellum.', 'Jimsheleishvili S, Dididze M', 2023),
  sp('32644482', 'Neuroanatomy, Spinal Cord.', 'Khan YS, Lui F', 2023),
  sp('29489170', 'Anatomy, Abdomen and Pelvis, Spleen.', 'Omole AE, Launico MV', 2026),
  sp('30969570', 'Anatomy, Head and Neck, Thymus.', 'Remien K, Jozsa F, Jan A', 2025),
  sp('32491649', 'Anatomy, Lymph Nodes.', 'Więcław M, Gupta V', 2026),
  sp('29494035', 'Anatomy, Head and Neck, Eye.', 'Rehman I, Hazhirkarzar B, Patel BC', 2023),
  sp('30855919', 'Inner Ear Anatomy and Cochlear Physiology.', 'Sutton AE, Peterson DC', 2026),
  sp('30571045', 'Anatomy, Head and Neck: Frontal Bone.', 'Singh O, Varacallo MA', 2025),
]
for (const s of STATPEARLS) EXPLANATION_SOURCES[s.id] = s

const g = (chapter: string | null): Citation => ({ sourceId: 'grays42', section: chapter, page: null, status: 'needs-verification' })
const sob = (chapter: string): Citation => ({ sourceId: 'sobotta17v2', section: chapter, page: null, status: 'needs-verification' })
const pm = (pmid: string): Citation => ({ sourceId: `sp-${pmid}`, section: null, page: null, status: 'needs-verification' })

const THORAX = 'Ch. 1 Organs of the thoracic cavity'
const ABDOMEN = 'Ch. 2 Organs of the abdominal cavity'
const RETRO = 'Ch. 3 Retroperitoneal space and pelvic cavity'

const e = (id: string, title: string, names: string[], paragraph: string, cites: Citation[]): AnatomyExplanation =>
  ({ id, title, names, paragraph, cites, kind: 'reference-knowledge' })

export const ANATOMY_EXPLANATIONS: readonly AnatomyExplanation[] = [
  // ── Digestive tract ────────────────────────────────────────────────────────
  e('liver', 'Liver', ['Liver'],
    'The liver is the largest gland in the abdomen and sits under the right dome of the diaphragm. It receives blood from two sources: oxygen-rich blood from the hepatic artery and nutrient-rich blood from the gut through the portal vein. Its cells process what the gut absorbs, store glycogen, make most plasma proteins such as albumin and clotting factors, break down drugs and toxins, and produce bile, which leaves through the bile ducts to help digest fat. Blood leaves through the hepatic veins into the inferior vena cava.',
    [g('Ch. 66 Liver'), sob(ABDOMEN), pm('29763190')]),
  e('liver-segments', 'Functional segments of the liver', [
    'Posterior segment of liver (I)', 'Left posterior lateral segment of liver (II)', 'Left anterior lateral segment of liver (III)',
    'Left medial segment of liver (IV)', 'Anterior medial segment of liver (V)', 'Anterior lateral segment of liver (VI)',
    'Posterior lateral segment of liver (VII)', 'Posterior medial segment of liver (VIII)'],
    'The liver is divided into eight functional segments, numbered I to VIII. Each segment has its own branch of the portal vein, hepatic artery and bile duct at its centre, with hepatic veins running between segments. Because each segment can work on its own supply, a surgeon can remove one or more segments while the rest of the liver keeps working, and imaging reports use these numbers to say exactly where a lesion lies. Segment I, the caudate lobe, drains straight into the inferior vena cava.',
    [g('Ch. 66 Liver'), pm('29763190')]),
  e('gallbladder', 'Gallbladder', ['Gallbladder'],
    'The gallbladder is a pear-shaped sac on the underside of the liver that stores and concentrates bile between meals by absorbing water from it. When fat reaches the duodenum, the hormone cholecystokinin makes the gallbladder wall contract and the sphincter at the end of the bile duct relax, so a concentrated burst of bile enters the gut just when it is needed to break fat into small droplets.',
    [g('Ch. 67 Gallbladder and biliary tree'), sob(ABDOMEN), pm('29083749'), pm('30725792')]),
  e('bile-duct', 'Bile duct', ['Bile duct'],
    'The bile duct carries bile from the liver and gallbladder down behind the duodenum and through the head of the pancreas to open into the second part of the duodenum, usually together with the main pancreatic duct. A muscular sphincter at its end controls when bile enters the gut. Because it runs through the pancreas, a blockage there, such as a stone or a tumour, can stop bile flow and cause jaundice.',
    [g('Ch. 67 Gallbladder and biliary tree'), pm('29083810'), pm('30725792')]),
  e('pancreas', 'Pancreas', ['Pancreas'],
    'The pancreas lies behind the stomach and has two jobs in one organ. Most of it is exocrine tissue that makes digestive enzymes for protein, fat and starch, plus bicarbonate that neutralises stomach acid; these drain through the pancreatic ducts into the duodenum. Scattered through it are the islets of Langerhans, which release insulin, glucagon and other hormones straight into the blood to keep blood glucose within a narrow range.',
    [g('Ch. 68 Pancreas'), sob(ABDOMEN), pm('30422507')]),
  e('pancreatic-ducts', 'Pancreatic ducts', ['Pancreatic duct', 'Accessory pancreatic duct'],
    'The main pancreatic duct runs the length of the gland, collecting enzyme-rich juice and joining the bile duct to open into the duodenum. The accessory duct drains part of the head of the pancreas and, when present, opens a little higher into the duodenum. These ducts are why disease near the head of the pancreas can block both digestive juice and bile at once.',
    [g('Ch. 68 Pancreas'), pm('30422507')]),
  e('stomach', 'Stomach', ['Stomach', 'Mucosa of stomach'],
    'The stomach is a muscular bag between the oesophagus and the duodenum that stores a meal and starts digesting it. Its lining makes acid, which kills many microbes and activates the enzyme pepsin to begin breaking down protein, and mucus that protects the wall from that acid. Waves of muscle contraction churn food into a semi-liquid called chyme, and the pyloric sphincter lets it into the duodenum a little at a time.',
    [g('Ch. 63 Abdominal oesophagus and stomach'), sob(ABDOMEN), pm('29493959')]),
  e('oesophagus', 'Oesophagus', ['Oesophagus'],
    'The oesophagus is a muscular tube that carries swallowed food from the pharynx, through the chest behind the heart and through the diaphragm, to the stomach. It does not digest anything; waves of contraction called peristalsis push food along even when lying down. Sphincters at the top and bottom stay closed between swallows, and the lower one helps stop stomach acid from flowing back up.',
    [g('Ch. 63 Abdominal oesophagus and stomach'), sob(THORAX), pm('29494119')]),
  e('duodenum', 'Duodenum', ['Duodenum'],
    'The duodenum is the first, C-shaped part of the small intestine, curving around the head of the pancreas. It receives acidic chyme from the stomach together with bile and pancreatic juice, which neutralise the acid and carry on digestion. Its lining also releases hormones that slow stomach emptying and tell the pancreas and gallbladder to release their secretions, so it acts as a control point for the whole upper gut.',
    [g('Ch. 64 Small intestine'), sob(ABDOMEN), pm('29494012')]),
  e('jejunum', 'Jejunum', ['Jejunum'],
    'The jejunum is the middle part of the small intestine and the main site where nutrients are absorbed. Its lining is folded into circular folds covered with finger-like villi, and each lining cell has a brush border of microvilli, which together give a very large surface. Sugars, amino acids and fats pass through these cells into blood capillaries and lymph vessels inside each villus.',
    [g('Ch. 64 Small intestine'), sob(ABDOMEN), pm('29083773')]),
  e('colon', 'Colon', ['Ascending colon', 'Transverse colon', 'Descending colon'],
    'The colon is the main part of the large intestine. The ascending colon rises on the right, the transverse colon crosses below the stomach, and the descending colon runs down the left side. Its main work is absorbing water and salts from what remains after the small intestine, so liquid contents become formed stool. Bacteria living in the colon ferment fibre into short-chain fatty acids that feed the lining cells and make some vitamins.',
    [g('Ch. 65 Large intestine'), sob(ABDOMEN), pm('29261962')]),
  e('sigmoid-colon', 'Sigmoid colon', ['Sigmoid colon'],
    'The sigmoid colon is the S-shaped last part of the colon, running from the left side of the pelvis to the rectum. It holds stool before it passes into the rectum and keeps absorbing water. Because it hangs on its own mesentery it can move, and it is a common site for diverticula and, less often, for twisting.',
    [g('Ch. 65 Large intestine'), pm('31751014')]),
  e('taeniae-coli', 'Taeniae coli', ['Free taenia', 'Mesocolic taenia', 'Omental taenia'],
    'The taeniae coli are three ribbon-like bands of the outer longitudinal muscle of the colon, named for where they lie: free, mesocolic and omental. Because the bands are shorter than the colon wall, they gather it into pouches called haustra. They also guide surgeons, because all three meet at the base of the appendix.',
    [g('Ch. 65 Large intestine'), pm('29261962')]),
  e('appendix', 'Vermiform appendix', ['Vermiform appendix', 'Meso-appendix'],
    'The vermiform appendix is a narrow, blind-ended tube attached to the caecum. Its wall contains much lymphoid tissue, which suggests a role in gut immunity. It hangs from a small fold of peritoneum, the meso-appendix, which carries its artery. When its opening is blocked it can become inflamed, which is appendicitis.',
    [g('Ch. 65 Large intestine'), pm('29083761')]),
  e('peritoneal-folds', 'Omenta and mesocolon', ['Greater omentum', 'Lesser omentum', 'Mesocolon'],
    'These are folds of peritoneum, the thin membrane that lines the abdomen and wraps the gut. The greater omentum hangs like an apron from the stomach over the intestines; it stores fat and can wall off an area of infection. The lesser omentum joins the stomach and duodenum to the liver and carries the bile duct, portal vein and hepatic artery. The mesocolon attaches parts of the colon to the back wall and carries their vessels and nerves.',
    [g('Ch. 62 Peritoneum, mesentery and peritoneal cavity'), sob(ABDOMEN), pm('30521209')]),

  // ── Urinary system ─────────────────────────────────────────────────────────
  e('kidney', 'Kidney', ['Kidney', 'Renal pelvis'],
    'Each kidney lies against the back wall of the abdomen and filters the blood. About a million nephrons in each kidney filter plasma and then take back what the body needs, such as water, glucose and salts, leaving the rest as urine. In doing so the kidneys control blood volume, blood pressure, salt and acid balance, and they also make hormones such as erythropoietin and activate vitamin D. Urine collects in the renal pelvis, a funnel that leads into the ureter.',
    [g('Ch. 72 Kidney and ureter'), sob(RETRO), pm('29494007')]),
  e('ureter', 'Ureter', ['Ureter'],
    'The ureter is a muscular tube about the width of a pencil that carries urine from the renal pelvis to the bladder. Waves of contraction push urine down rather than gravity alone. It enters the bladder wall at a slant, so the bladder squeezes the end shut as it fills, which stops urine flowing back to the kidney.',
    [g('Ch. 72 Kidney and ureter'), sob(RETRO), pm('30422575')]),
  e('urinary-bladder', 'Urinary bladder', ['Urinary bladder'],
    'The urinary bladder is a hollow muscular organ in the pelvis that stores urine. Its wall, the detrusor muscle, relaxes as it fills, so pressure stays low. When it is time to pass urine, nerves make the detrusor contract and the urethral sphincters relax; this is coordinated by centres in the brainstem and is under voluntary control once learned.',
    [g('Ch. 73 Bladder, prostate and urethra'), sob(RETRO), pm('30285360')]),
  e('urethra', 'Urethra', ['Urethra'],
    'The urethra carries urine from the bladder out of the body. In this model, which is a male reference, it runs through the prostate and the penis and also carries semen. Sphincters around it, one smooth and one skeletal muscle, keep it closed so urine is held until voiding.',
    [g('Ch. 73 Bladder, prostate and urethra'), sob(RETRO)]),
  e('suprarenal-gland', 'Suprarenal (adrenal) gland', ['Suprarenal gland'],
    'A suprarenal gland sits on top of each kidney and is really two glands in one. The outer cortex makes steroid hormones: aldosterone, which holds on to salt and water; cortisol, which helps the body cope with stress and controls glucose; and some androgens. The inner medulla, which is part of the sympathetic nervous system, releases adrenaline and noradrenaline for the fight-or-flight response.',
    [g('Ch. 70 Suprarenal (adrenal) gland'), sob(RETRO), pm('29489211')]),

  // ── Male reproductive system ───────────────────────────────────────────────
  e('prostate', 'Prostate', ['Prostate'],
    'The prostate is a walnut-sized gland below the bladder that surrounds the first part of the urethra. It adds a thin, slightly alkaline fluid with enzymes to semen, which helps sperm move and survive. Because it wraps around the urethra, enlargement of the prostate with age can narrow the urethra and make passing urine harder.',
    [g('Ch. 73 Bladder, prostate and urethra'), sob(RETRO), pm('31082031')]),
  e('seminal-gland', 'Seminal gland (seminal vesicle)', ['Seminal gland'],
    'The seminal glands are a pair of coiled glands behind the bladder. They make most of the volume of semen, a fluid rich in fructose that gives sperm energy, together with proteins that help semen clot and later liquefy. Each joins the ductus deferens to form an ejaculatory duct.',
    [g('Ch. 74 Male reproductive system'), sob(RETRO), pm('29763029')]),
  e('sperm-ducts', 'Ductus deferens and ejaculatory duct', ['Ductus deferens', 'Ejaculatory duct'],
    'The ductus deferens is a thick-walled muscular tube that carries sperm from the epididymis, up through the inguinal canal and down behind the bladder. During ejaculation its muscle contracts strongly to move sperm along. Behind the bladder it joins the duct of the seminal gland to form the ejaculatory duct, which passes through the prostate and opens into the urethra.',
    [g('Ch. 74 Male reproductive system'), sob(RETRO)]),
  e('testis', 'Testis and epididymis', ['Testis', 'Epididymis'],
    'The testes are the male gonads, held in the scrotum where the temperature is a little lower than in the body, which sperm production needs. Inside, coiled seminiferous tubules produce sperm, while cells between the tubules make testosterone. Sperm then pass into the epididymis, a long coiled duct on the back of the testis, where they mature and gain the ability to swim before being stored.',
    [g('Ch. 74 Male reproductive system'), sob(RETRO), pm('29261881')]),
  e('penis', 'Penis (erectile bodies)', ['Corpus cavernosum of penis', 'Corpus spongiosum of penis', 'Glans penis'],
    'The penis contains three columns of erectile tissue: two corpora cavernosa on top and one corpus spongiosum below, which surrounds the urethra and widens at its end into the glans. Erection happens when nerve signals relax smooth muscle so blood fills the spaces in this tissue, and the swelling compresses the veins that would drain it. The spongiosum stays softer, which keeps the urethra open for ejaculation.',
    [g('Ch. 74 Male reproductive system'), sob(RETRO), pm('29489230')]),

  // ── Respiratory system ─────────────────────────────────────────────────────
  e('trachea', 'Trachea', ['Trachea'],
    'The trachea, or windpipe, runs from the larynx into the chest, where it divides into the two main bronchi. C-shaped rings of cartilage keep it open while its back wall stays flexible next to the oesophagus. Its lining has mucus-making cells and tiny hairs called cilia that sweep trapped dust and microbes up towards the throat, a self-cleaning system called the mucociliary escalator.',
    [g('Ch. 54 Pleura, lungs, trachea and bronchi'), sob(THORAX), pm('28846296')]),
  e('main-lobar-bronchi', 'Main and lobar bronchi', [
    'Left main bronchus', 'Right main bronchus', 'Intermediate bronchus', 'Left superior lobar bronchus', 'Left inferior lobar bronchus',
    'Right superior lobar bronchus', 'Middle lobar bronchus', 'Right inferior lobar bronchus'],
    'The trachea splits into a right and a left main bronchus, one for each lung. Each main bronchus then divides into lobar bronchi, one for each lobe: three on the right and two on the left; on the right, the stretch between the upper lobe branch and the middle and lower lobe branches is called the intermediate bronchus. The right main bronchus is shorter, wider and more vertical, which is why inhaled objects more often lodge on the right. These airways conduct and warm air but do not exchange gas.',
    [g('Ch. 54 Pleura, lungs, trachea and bronchi'), sob(THORAX), pm('29262068')]),
  e('segmental-bronchi', 'Segmental bronchi', [
    'Apical segmental bronchus of right lung (BI)', 'Posterior segmental bronchus of right lung (BII)', 'Anterior segmental bronchus of right lung (BIII)',
    'Lateral segmental bronchus of right lung (BIV)', 'Medial segmental bronchus of right lung (BV)', 'Superior segmental bronchus of right lung (BVI)',
    'Medial basal segmental bronchus of right lung (BVII)', 'Anterior basal segmental bronchus of right lung (BVIII)', 'Lateral basal segmental bronchus of right lung (BIX)',
    'Posterior basal segmental bronchus of right lung (BX)', 'Apicoposterior segmental bronchus of left lung (BI+BII)', 'Anterior segmental bronchus of left lung (BIII)',
    'Superior lingular segmental bronchus of left lung (BIV)', 'Inferior lingular segmental bronchus of left lung (BV)', 'Superior segmental bronchus of left lung (BVI)',
    '(Anteromedial basal segmental bronchus of left lung)', 'Medial basal segmental bronchus of left lung (BVII)', 'Anterior basal segmental bronchus of left lung (BVIII)',
    'Lateral basal segmental bronchus of left lung (BIX)', 'Posterior basal segmental bronchus of left lung (BX)'],
    'Each lobar bronchus divides into segmental bronchi, numbered B1 to B10, and each one supplies a bronchopulmonary segment: a wedge of lung with its own airway and artery. Because segments are separate units, disease can stay within one segment, a surgeon can remove a single segment, and a bronchoscopist uses these names to say exactly which airway they are looking into. On the left some segments are fused, so their bronchi share a trunk, as in the apicoposterior and anteromedial basal bronchi.',
    [g('Ch. 54 Pleura, lungs, trachea and bronchi'), sob(THORAX), pm('29262068')]),
  e('lung-lobes', 'Lobes of the lungs', [
    'Superior lobe of right lung', 'Middle lobe of right lung', 'Inferior lobe of right lung', 'Superior lobe of left lung', 'Inferior lobe of left lung'],
    'The right lung has three lobes and the left has two, because the heart takes up space on the left; the left upper lobe has a tongue-like part, the lingula, in place of a middle lobe. Inside each lobe the airways branch many times until they end in millions of tiny air sacs, the alveoli, whose thin walls lie against capillaries. Oxygen moves from the air into the blood and carbon dioxide moves out across this barrier.',
    [g('Ch. 54 Pleura, lungs, trachea and bronchi'), sob(THORAX), pm('29262068')]),
  e('pleura', 'Pleura', ['Pleura'],
    'The pleura is a thin double membrane around each lung. One layer covers the lung and the other lines the chest wall, with a film of fluid between them. This fluid lets the lungs slide smoothly as they move, and its surface tension holds the lung to the chest wall so the lung expands when the chest expands. If air or fluid gets into the space between the layers, the lung can collapse.',
    [g('Ch. 54 Pleura, lungs, trachea and bronchi'), sob(THORAX), pm('30085590')]),

  // ── Endocrine glands of the head and neck ─────────────────────────────────
  e('thyroid', 'Thyroid gland', ['Thyroid gland'],
    'The thyroid gland lies in the front of the neck, wrapped around the trachea below the larynx. It takes up iodine from the blood to make thyroid hormones, T4 and T3, which set the pace of metabolism in almost every tissue and are needed for normal growth and brain development. Its release is controlled by TSH from the pituitary. Other cells in the gland make calcitonin, which can lower blood calcium.',
    [g('Ch. 35 Neck'), pm('29262169')]),
  e('parathyroid', 'Parathyroid glands', ['Superior parathyroid gland', 'Inferior parathyroid gland'],
    'The parathyroid glands are usually four small glands on the back of the thyroid, two upper and two lower. They sense the calcium level in the blood and release parathyroid hormone when it falls. This hormone raises calcium by releasing it from bone, keeping more in the kidney, and activating vitamin D so the gut absorbs more. Steady calcium is needed for nerves, muscles and the heart to work.',
    [g('Ch. 35 Neck'), pm('30725888')]),
  e('pituitary', 'Pituitary gland', ['Adenohypophysis', 'Neurohypophysis'],
    'The pituitary gland hangs below the brain in a bony cup of the skull and is controlled by the hypothalamus above it. Its front part, the adenohypophysis, makes hormones that steer other glands and growth: growth hormone, prolactin, TSH, ACTH, FSH and LH. Its back part, the neurohypophysis, is made of nerve endings from the hypothalamus and releases vasopressin, which keeps water in the body, and oxytocin, which acts in childbirth and breastfeeding.',
    [g(null), pm('30085581'), pm('32809568')]),
  e('pineal', 'Pineal gland', ['Pineal gland'],
    'The pineal gland is a small gland deep in the brain, behind the third ventricle. It releases melatonin mainly at night, in response to darkness signalled from the eyes through the hypothalamus. Melatonin helps align the body clock and sleep with the day-night cycle.',
    [g(null), pm('30247830')]),

  // ── Mouth, throat and nose ─────────────────────────────────────────────────
  e('tongue', 'Tongue', ['Tongue'],
    'The tongue is a mass of skeletal muscle covered by mucous membrane. Its inner muscles change its shape and its outer muscles move it, which lets it shape food into a ball for swallowing and form the sounds of speech. Its surface carries papillae with taste buds, and its back part has lymphoid tissue, the lingual tonsil.',
    [g('Ch. 37 Mouth'), pm('29939559')]),
  e('salivary-glands', 'Salivary glands and ducts', [
    'Parotid gland', '(Accessory parotid gland)', 'Parotid duct', 'Submandibular gland', 'Submandibular duct', 'Sublingual gland'],
    'Three pairs of major salivary glands make saliva. The parotid, in front of the ear, makes a watery saliva that drains through the parotid duct into the cheek opposite the upper second molar; a small accessory parotid gland can lie along that duct. The submandibular gland, under the jaw, and the sublingual gland, under the tongue, make saliva with more mucus; the submandibular duct opens under the tongue. Saliva moistens food, starts starch digestion with amylase, protects the teeth and helps with taste and speech.',
    [g(null), pm('30855909'), pm('30480958'), pm('31194412'), pm('30571047')]),
  e('pharynx', 'Pharynx', ['Nasopharynx', 'Oropharynx', 'Laryngopharynx'],
    'The pharynx is a muscular tube behind the nose, mouth and larynx that is shared by the airway and the food passage. The nasopharynx carries only air and has the openings of the auditory tubes. The oropharynx, behind the mouth, carries both air and food. The laryngopharynx leads to both the larynx and the oesophagus. During swallowing its muscles contract in sequence to push food down while the airway is closed off.',
    [g('Ch. 40 Pharynx'), pm('31334991')]),
  e('epiglottis', 'Epiglottis', ['Epiglottis'],
    'The epiglottis is a leaf-shaped flap of elastic cartilage at the entrance of the larynx. When you swallow, the larynx rises and the epiglottis tips back over its entrance, helping to steer food and drink into the oesophagus and away from the airway.',
    [g('Ch. 41 Larynx'), pm('30855790')]),
  e('soft-palate', 'Soft palate and uvula', ['Soft palate', 'Uvula of palate'],
    'The soft palate is the muscular back part of the roof of the mouth, with the uvula hanging from its middle. When you swallow or say certain sounds it lifts and presses against the back of the pharynx, closing off the nasopharynx so food and air do not go up into the nose.',
    [g(null), pm('32491749')]),
  e('gingiva', 'Gingiva', ['Gingiva'],
    'The gingiva, or gum, is the firm mucous membrane that covers the bone of the jaws and wraps around the necks of the teeth. It is attached tightly to the teeth and bone, which seals the tooth roots and their supporting tissues off from the mouth and its bacteria.',
    [g(null), pm('32809497')]),
  e('nasal-mucosa', 'Mucosa of the nasal cavity', ['Mucosa of nasal cavity'],
    'The lining of the nasal cavity warms, moistens and filters the air you breathe. It has a rich blood supply that heats the air, mucus that traps particles and microbes, and cilia that sweep the mucus back towards the throat. A small area at the roof of the nose carries the smell receptors.',
    [g('Ch. 39 Nose, nasal cavity and paranasal sinuses'), pm('31334952')]),

  // ── Heart, vessels, brain, immune organs, eye, ear and skull (whole body, 2026-12-18) ─────────────────────
  e('heart', 'Heart', ['Left ventricle', 'Right ventricle', 'Left atrium', 'Right atrium'],
    'The heart is a muscular pump in the middle of the chest behind the sternum, enclosed in the pericardium with its apex pointing to the left. It has four chambers: the right atrium and right ventricle send blood to the lungs, and the left atrium and left ventricle pump it out to the body through the aorta. Valves between the chambers and at their exits keep blood moving in one direction. The left ventricle has the thickest wall because it pumps against the higher pressure of the systemic circulation, and the heart muscle itself is fed by the coronary arteries.',
    [pm('29262022')]),
  e('aorta', 'Aorta', ['Ascending aorta', 'Aortic arch', 'Thoracic aorta', 'Abdominal aorta'],
    'The aorta is the largest artery and carries oxygen-rich blood from the left ventricle to the body. It rises as the ascending aorta, curves backwards as the aortic arch, which gives off the vessels to the head, neck and arms, and descends through the back of the chest as the thoracic aorta. After it passes through the diaphragm it becomes the abdominal aorta, which supplies the abdominal organs and divides into the right and left common iliac arteries at about the level of the fourth lumbar vertebra.',
    [pm('30844167')]),
  e('coronary-arteries', 'Coronary arteries', ['Right coronary artery', 'Circumflex artery of heart', 'Anterior interventricular artery'],
    'The coronary arteries supply the heart muscle itself with oxygen. The right and left coronary arteries arise from the base of the aorta just above the aortic valve. The left coronary artery soon divides into the anterior interventricular (left anterior descending) artery, which runs down the front of the heart between the ventricles, and the circumflex artery, which runs in the groove between the left atrium and left ventricle. The right coronary artery runs in the groove on the right side and usually supplies the sinoatrial and atrioventricular nodes. Their exact paths vary from person to person.',
    [pm('29261906')]),
  e('pulmonary-arteries', 'Pulmonary arteries', ['Pulmonary trunk', 'Left pulmonary artery', 'Right pulmonary artery'],
    'The pulmonary trunk leaves the right ventricle and divides into the right and left pulmonary arteries, which carry blood low in oxygen to the lungs. Inside each lung they branch alongside the bronchi down to the capillaries around the alveoli, where carbon dioxide leaves the blood and oxygen enters it. Unlike the arteries of the rest of the body, they carry deoxygenated blood, and the pulmonary circulation runs at a much lower pressure than the systemic circulation.',
    [pm('30521233')]),
  e('cerebral-cortex', 'Cerebral cortex', ['Superior frontal gyrus', 'Precentral gyrus', 'Postcentral gyrus'],
    'The cerebral cortex is the folded outer layer of grey matter covering the cerebral hemispheres, divided into frontal, parietal, temporal and occipital lobes. Its ridges are gyri and its grooves are sulci. The precentral gyrus, in front of the central sulcus, holds the primary motor cortex, which starts voluntary movement on the opposite side of the body. The postcentral gyrus, behind it, holds the primary somatosensory cortex, which receives touch, pain and position sense relayed by the thalamus. The frontal lobe, including the superior frontal gyrus, also takes part in planning and controlling behaviour.',
    [pm('30725932')]),
  e('thalamus', 'Thalamus', ['Thalamus'],
    'The thalamus is a paired mass of grey matter in the diencephalon, on each side of the third ventricle. It is made of many nuclei, each with its own role. Nearly every sensory pathway is relayed through it on the way to the cerebral cortex, it passes motor signals from the cerebellum and basal ganglia on to the motor cortex, and its connections with the cortex help regulate consciousness and alertness.',
    [pm('31194341')]),
  e('brainstem', 'Brainstem', ['Midbrain', 'Pons', 'Medulla oblongata'],
    'The brainstem connects the cerebrum to the spinal cord and the cerebellum and is made of three parts: the midbrain, the pons and the medulla oblongata. Every tract running between the brain and the spinal cord passes through it, and ten of the twelve cranial nerves arise from nuclei inside it. It also controls functions needed for life, including breathing, heart rate, blood pressure, consciousness and sleep.',
    [pm('31335017')]),
  e('cerebellum', 'Cerebellum', ['Folium of vermis', 'Tuber of vermis', 'Pyramis of vermis', 'Uvula of vermis', 'Nodule of vermis', 'Lingula of cerebellum', 'Tonsil of cerebellum', 'Biventral lobule', 'Anterior quadrangular lobule'],
    'The cerebellum lies behind the brainstem, beneath the occipital lobes, and is joined to the brainstem by three pairs of peduncles. A narrow midline part, the vermis, joins two hemispheres whose surface is folded into thin folia. It cannot start a movement on its own. Instead it coordinates gait, maintains posture, controls muscle tone and fine-tunes voluntary movement, and damage to it causes clumsy, poorly coordinated movement and loss of balance.',
    [pm('30844194')]),
  e('spinal-cord', 'Spinal cord', ['White matter of spinal cord', 'Anterior horn of spinal cord', 'Posterior horn of spinal cord'],
    'The spinal cord continues down from the medulla oblongata inside the vertebral canal and, in adults, ends at about the first lumbar vertebra. It is covered by the three meninges and cushioned by cerebrospinal fluid. In cross-section, grey matter shaped like a butterfly sits inside white matter: the anterior horns hold the motor neurons that drive skeletal muscle, the posterior horns receive sensory fibres, and the white matter carries the ascending and descending tracts. It gives rise to 31 pairs of spinal nerves.',
    [pm('32644482')]),
  e('spleen', 'Spleen', ['Spleen'],
    'The spleen is the largest organ of the lymphatic system. It lies in the left upper abdomen between the diaphragm and the stomach, under the ninth to eleventh ribs. It filters the blood, removing old and damaged red cells, stores blood cells such as platelets, and watches the blood for microbes with the lymphocytes it holds. People who lose their spleen are more prone to infection by encapsulated bacteria, which is why they are vaccinated against them.',
    [pm('29489170')]),
  e('thymus', 'Thymus', ['Left lobe of thymus', 'Right lobe of thymus'],
    'The thymus is a two-lobed primary lymphoid organ in the upper part of the mediastinum, behind the sternum. Immature lymphocytes from the bone marrow travel to it and mature there into T cells. It is largest early in life and, after puberty, gradually shrinks and is replaced by fat and fibrous tissue as its immune activity declines.',
    [pm('30969570')]),
  e('lymph-nodes', 'Lymph nodes', ['Anterior axillary nodes', 'Posterior axillary nodes'],
    'Lymph nodes are small organs placed along the lymphatic vessels, gathered in groups such as those in the armpit. Fluid that leaks from blood capillaries into the tissues is collected as lymph and passes through at least one node before it returns to the blood near the junction of the jugular and subclavian veins. Inside the node, macrophages remove particles, and antigens and microbes are presented to the B and T lymphocytes that gather there, which starts an immune response.',
    [pm('32491649')]),
  e('eyeball', 'Eyeball', ['Anterior segment of eyeball', 'Posterior segment of eyeball'],
    'The eyeball sits in the orbit and focuses light onto the retina. Its front part holds the cornea, which does most of the focusing, the aqueous humour, the iris with its central pupil and the lens, which adjusts focus for near objects. Its back part is filled with vitreous humour and lined by the retina, whose photoreceptors turn light of about 400 to 700 nanometres into nerve signals that leave through the optic nerve.',
    [pm('29494035')]),
  e('inner-ear', 'Inner ear', ['Cochlea', 'Vestibule'],
    'The inner ear lies deep in the petrous part of the temporal bone. Its bony labyrinth is made of the cochlea, the vestibule and the semicircular canals. The cochlea holds the organ of Corti, whose hair cells turn sound vibrations into nerve signals. The utricle and saccule in the vestibule sense gravity and straight-line movement, and the semicircular ducts sense head rotation. Both kinds of signal travel to the brainstem in the vestibulocochlear nerve.',
    [pm('30855919')]),
  e('frontal-bone', 'Frontal bone', ['Frontal bone'],
    'The frontal bone forms the forehead and the front and top of the skull, as well as the roof of each orbit. At birth its two halves are joined by a temporary frontal suture, which normally fuses during development into a single bone. It protects the frontal lobes of the brain and contains the frontal sinuses, so a fracture or infection here can reach the orbit, the sinuses or the inside of the skull.',
    [pm('30571045')]),
]

const normal = (name: string) => name.replace(/\.(l|r)$/i, '').replace(/^\((.*)\)$/, '$1').trim().toLowerCase()

for (const src of SKELETAL_SOURCES) EXPLANATION_SOURCES[src.id] ??= src

/** Every written explanation: wave 1 (organs) and wave 2 (skeleton). */
export const ALL_EXPLANATIONS: readonly AnatomyExplanation[] = [...ANATOMY_EXPLANATIONS, ...SKELETAL_EXPLANATIONS]

const BY_NAME = new Map<string, AnatomyExplanation>()
for (const x of ALL_EXPLANATIONS) for (const n of x.names) BY_NAME.set(normal(n), x)

/** The explanation for a mesh name (with or without side suffix or brackets), if one exists. */
export function explanationFor(name: string | undefined | null): AnatomyExplanation | undefined {
  return name ? BY_NAME.get(normal(name)) : undefined
}

export function sourceOf(c: Citation): ExplanationSource {
  return EXPLANATION_SOURCES[c.sourceId]!
}
