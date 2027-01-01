// Deeper sections for wave 1 organs (structure, function, clinical).
//
// Each entry is a paraphrase of the PubMed abstract of the StatPearls chapter
// named in `pmid`, which the organ's explanation already cites. A section is
// left out when that abstract does not support it, rather than filled from
// memory. Read on `checkedOn`; clinical review is still pending.

export interface Wave1Sections {
  pmid: string
  /** Authors and chapter, as the citation ledger records them. */
  work: string
  checkedOn: string
  structure?: string
  function?: string
  clinical?: string
}

const ON = '2026-12-16'

export const WAVE1_SECTIONS: Readonly<Record<string, Wave1Sections>> = {
  kidney: {
    pmid: '29494007', work: 'StatPearls, Garza and Leslie, Kidneys', checkedOn: ON,
    structure: 'The two kidneys lie behind the peritoneum, beside the spine between the T12 and L3 vertebrae. Each has a cortex and a medulla that hold the nephrons, and a collecting system that carries urine to the ureter.',
    function: 'They remove nitrogen-containing waste, keep electrolytes and acid-base balance steady, help control blood pressure, take back substances the body needs, and make erythropoietin and calcitriol, the active form of vitamin D.',
    clinical: 'Renal arteries are end arteries, so surgeons protect any accessory renal artery. Nephron-sparing operations remove only the diseased part of a kidney to keep as much function as possible.',
  },
  ureter: {
    pmid: '30422575', work: 'StatPearls, Lescay et al., Ureter', checkedOn: ON,
    structure: 'Each ureter is about 3 to 4 mm wide. It starts at the ureteropelvic junction near L2, runs down behind the peritoneum in front of the psoas muscle, crosses the iliac vessels where they divide, and enters the bladder through the trigone. It develops from the ureteric bud. Its blood comes in segments: renal arteries above, aortic, common iliac and gonadal branches in the middle, and internal iliac branches below. Its nerves come from T12 to L2.',
    function: 'Muscle in its wall moves urine down by waves of contraction. Where it enters the bladder an antireflux mechanism stops urine flowing back towards the kidney.',
    clinical: 'Kidney stones tend to lodge at the two narrow points, where the ureter leaves the kidney and where it enters the bladder, and long stones can catch at the sharp bend at the pelvic brim. Ureteric pain is felt in the T12 to L2 skin areas. Colorectal and gynaecological operations, especially laparoscopic hysterectomy, can injure the ureter.',
  },
  'urinary-bladder': {
    pmid: '30285360', work: 'StatPearls, Shermadou et al., Bladder', checkedOn: ON,
    structure: 'The bladder sits just behind the pubic symphysis, with the rectum behind it in males and the front wall of the vagina behind it in females. It has an apex, a body, a base (fundus) and a neck that leads to the urethra, and the pelvic floor muscles support it from below.',
    function: 'It is a stretchy reservoir that usually holds up to about 500 mL of urine. Empty, it lies in the lesser pelvis; full, it rises into the abdomen.',
    clinical: 'In children the bladder sits in the abdomen and only descends fully into the pelvis at puberty. A child\'s bladder capacity can be estimated as (age in years + 2) x 30 mL.',
  },
  'suprarenal-gland': {
    pmid: '29489211', work: 'StatPearls, Megha et al., Adrenal Glands', checkedOn: ON,
    structure: 'Each adrenal gland is triangular, about 5 cm by 2 cm, weighs 4 to 5 g and sits on the upper pole of a kidney.',
    function: 'It makes stress hormones for the fight-or-flight response, and other hormones that regulate the immune system, metabolism, and salt and water balance.',
  },
  liver: {
    pmid: '29763190', work: 'StatPearls, Vernon et al., Liver', checkedOn: ON,
    structure: 'The liver fills most of the right upper abdomen under the diaphragm. A bare area at the back touches the diaphragm and inferior vena cava, and the falciform ligament divides it into anatomical right and left. It has four anatomical lobes (right, left, caudate and quadrate), but these do not match its eight functional segments, which follow the blood supply. Its working unit is the lobule: plates of liver cells around a central vein, with a portal triad of bile duct, portal vein and hepatic artery branches at each corner, and sinusoids lined by Kupffer cells and stellate cells in between.',
    function: 'Blood flows from the portal triads across the lobule to the central vein. Cells near the triads (zone 1) mainly handle oxidative energy metabolism, and cells near the central vein (zone 3) mainly transform drugs. The liver detoxifies what the gut absorbs: cytochrome P-450 enzymes carry out phase I reactions, and phase II reactions attach glucuronide, glutathione or sulfate.',
  },
  gallbladder: {
    pmid: '29083749', work: 'StatPearls, Jones et al., Gallbladder', checkedOn: ON,
    structure: 'The gallbladder is a pear-shaped sac about 7 to 10 cm long and 4 cm wide, lying in a hollow between liver segments IV and V. The cystic artery, usually from the right hepatic artery, supplies it; small cystic veins drain into the liver; the vagus nerve and the coeliac plexus supply its nerves. It develops from the hepatic diverticulum of the foregut, and it can be absent or doubled.',
    clinical: 'It is a frequent source of abdominal disease and one of the organs surgeons remove most often, so its anatomy and common variants matter for safe diagnosis and surgery.',
  },
  pancreas: {
    pmid: '30422507', work: 'StatPearls, Talathi et al., Pancreas', checkedOn: ON,
    structure: 'The pancreas lies behind the peritoneum across the L1 and L2 vertebrae, between the duodenum and the spleen. Its head rests on the inferior vena cava and renal vein inside the C-shaped loop of the duodenum, followed by the neck, body and a tail that reaches the splenic hilum.',
    function: 'Acinar cells make digestive juice that reaches the duodenum through the main and accessory pancreatic ducts. The islets of Langerhans release insulin and glucagon into the blood.',
    clinical: 'Conditions include annular pancreas, choledochal cysts, pancreatitis and pancreatic cancer. Loss of its digestive or hormone function shapes how blood sugar and symptoms are managed.',
  },
  stomach: {
    pmid: '29493959', work: 'StatPearls, Chaudhry et al., Stomach', checkedOn: ON,
    structure: 'The stomach is the widest part of the digestive tract, a large hollow muscular organ between the oesophagus and the small intestine that can hold about 2 to 3 litres.',
    function: 'It works as a food reservoir and as a blender that mixes what is eaten.',
    clinical: 'Peptic ulcers and stomach cancer are common and can cause pain and bleeding. Operations on the stomach include gastrectomy for cancer, bariatric surgery for obesity and treatment of ulcer disease.',
  },
  trachea: {
    pmid: '28846296', work: 'StatPearls, Derricott et al., Trachea', checkedOn: ON,
    structure: 'The trachea is a flexible tube in the midline built from a cartilage framework, smooth muscle, a mucous lining and glands under that lining.',
    function: 'Together these keep the airway open, clear mucus, protect against inhaling food or fluid, support coughing, help produce voice and take part in the body\'s first-line immune defence.',
    clinical: 'Faulty development can cause oesophageal atresia, a tracheo-oesophageal fistula, tracheal atresia or tracheomalacia. Because it lies close to important neck and chest structures, its anatomy matters for safe surgery.',
  },
  'lung-lobes': {
    pmid: '29262068', work: 'StatPearls, Chaudhry et al., Lungs', checkedOn: ON,
    structure: 'The lungs sit in the chest behind the rib cage on either side of the heart, each wrapped in a double layer of pleura. Their tissue is built from the repeated branching of the airways.',
    function: 'Their main job is gas exchange: oxygen passes from the air into the blood through the alveoli, and carbon dioxide from the body\'s metabolism leaves the same way. Nerves control airway width, breathing and protective reflexes.',
  },
  pleura: {
    pmid: '30085590', work: 'StatPearls, Mahabadi et al., Lung Pleura And Mediastinum', checkedOn: ON,
    structure: 'Each pleura is a serous membrane folded into a two-layered sac. The parietal layer attaches to the chest wall and the visceral layer covers the lung and its vessels, nerves and bronchi. The right and left pleural cavities do not connect.',
    function: 'The pleural fluid between the layers lets the lungs move and inflate easily when breathing.',
  },
  thyroid: {
    pmid: '29262169', work: 'StatPearls, Allen and Fingeret, Thyroid', checkedOn: ON,
    structure: 'The thyroid lies in the front of the neck in the midline, over the C5 to T1 vertebrae, next to the parathyroid glands, the recurrent laryngeal nerves and nearby blood vessels.',
    function: 'It makes thyroid hormone and calcitonin, which regulate metabolism, growth and the level of calcium in the blood.',
    clinical: 'Too little or too much hormone causes hypothyroidism or hyperthyroidism. It can be affected by thyroiditis, autoimmune disease such as Graves disease, and papillary, follicular and medullary cancers. The nearby nerves make its anatomy important in neck surgery.',
  },
}
