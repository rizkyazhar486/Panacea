// Wave 2: the skeletal layer of the body model (159 named bones, cartilages and
// teeth). Every claim below is our own paraphrase of what the cited StatPearls
// chapter's abstract states, read through PubMed on 2026-12-15. Nothing is
// copied. Pages stay empty and every citation is "needs-verification" until a
// doctor checks the full chapter. StatPearls is free to read on NCBI Bookshelf,
// but its reuse licence could not be confirmed from here, so `licence` is null.
//
// Each entry has a short summary paragraph plus three deeper sections the card
// can open: structure, function, and clinical relevance. A section is left out
// when the cited abstract does not support it, rather than filled from memory.

import type { AnatomyExplanation, Citation, ExplanationSource } from './anatomyExplanations'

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
  checkedOn: '2026-12-15',
  recordCheck: 'Title, authors, update year and abstract read from the PubMed record.',
})

export const SKELETAL_SOURCES: readonly ExplanationSource[] = [
  sp('29763009', 'Anatomy, Head and Neck, Skull.', 'Anderson BW, Kortz MW, Black AC, Al Kharazi KA', 2023),
  sp('30571045', 'Anatomy, Head and Neck: Frontal Bone.', 'Singh O, Varacallo MA', 2025),
  sp('31082137', 'Anatomy, Head and Neck, Occipital Bone, Artery, Vein, and Nerve.', 'Germann AM, Kashyap V', 2023),
  sp('31335028', 'Anatomy, Sphenoid Bone.', 'Jamil RT, Callahan AL', 2023),
  sp('31335048', 'Anatomy, Head and Neck, Ethmoid Bone.', 'Yu M, Wang SM', 2023),
  sp('31334977', 'Anatomy, Head and Neck, Zygomatic.', 'Yu M, Wang SM', 2023),
  sp('30860762', 'Anatomy, Head and Neck, Maxilla.', 'Soriano RM, Brizuela M', 2025),
  sp('30335325', 'Anatomy, Head and Neck, Mandible.', 'Breeland G, Aktar A, Patel BC', 2023),
  sp('31082161', 'Anatomy, Head and Neck, Nose Bones.', 'AlJulaih GH, Sharma P, Lasrado S', 2023),
  sp('31536243', 'Anatomy, Head and Neck, Nasal Concha.', 'Fakoya AO, Hohman MH, Georgakopoulos B, Le PH', 2024),
  sp('29763001', 'Anatomy, Head and Neck, Nose Paranasal Sinuses.', 'Cappello ZJ, Minutello K, Dublin AB', 2023),
  sp('30969548', 'Anatomy, Head and Neck: Hyoid Bone.', 'Garg R, Fakoya AO, Menezes RG', 2025),
  sp('34033311', 'Anatomy, Head and Neck, Ear Ossicles (Archived).', 'George T, Fakoya AO, Bordoni B', 2024),
  sp('31985978', 'Anatomy, Head and Neck: Larynx Cartilage.', 'Flynn W, Vickerton P', 2023),
  sp('30020624', 'Anatomy, Head and Neck: Larynx Arytenoid Cartilage.', 'Andaloro C, Sharma P, La Mantia I', 2023),
  sp('32491475', 'Anatomy, Head and Neck, Teeth.', 'Morris AL, Tadi P', 2023),
  sp('29083805', 'Anatomy, Back, Cervical Vertebrae.', 'Waxenbaum JA, Reddy V, Margetis K', 2026),
  sp('29083651', 'Anatomy, Back, Thoracic Vertebrae.', 'Waxenbaum JA, Reddy V, Margetis K', 2026),
  sp('29083618', 'Anatomy, Back, Lumbar Vertebrae.', 'Waxenbaum JA, Reddy V, Williams C, Futterman B', 2026),
  sp('31869117', 'Anatomy, Back, Sacral Vertebrae.', 'Sattar MH, Guthrie ST', 2023),
  sp('31751060', 'Anatomy, Back, Coccygeal Vertebrae.', 'Mostafa E, Varacallo MA', 2023),
  sp('31082185', 'Anatomy, Thorax, Sternum.', 'Altalib AA, Miao KH, Menezes RG', 2023),
  sp('30855912', 'Anatomy, Thorax, Ribs.', 'Safarini OA, Bordoni B', 2026),
  sp('30252246', 'Anatomy, Shoulder and Upper Limb, Clavicle.', 'La Rose J, Charlick M, Varacallo MA', 2026),
  sp('30855903', 'Anatomy, Thorax, Scapula.', 'Miniato MA, Mudreac A, Borger J', 2023),
  sp('30521242', 'Anatomy, Shoulder and Upper Limb, Humerus.', 'Mostafa E, Imonugo O, Varacallo MA', 2023),
  sp('31356039', 'Anatomy, Shoulder and Upper Limb, Forearm Radius.', 'Bair MM, Zafar Gondal A', 2023),
  sp('31613529', 'Anatomy, Shoulder and Upper Limb, Forearm Ulna.', 'Baig MA, Byerly DW', 2023),
  sp('30571003', 'Anatomy, Shoulder and Upper Limb, Hand Carpal Bones.', 'Tang A, Varacallo MA', 2022),
  sp('31613464', 'Anatomy, Shoulder and Upper Limb, Hand Bones.', 'Arias DG, Black AC, Varacallo MA', 2023),
  sp('30137809', 'Anatomy, Abdomen and Pelvis: Bones (Ilium, Ischium, and Pubis).', 'Wobser AM, Adkins Z, Wobser RW', 2023),
  sp('29489173', 'Anatomy, Abdomen and Pelvis, Pelvis.', 'Chaudhry SR, Nahian A, Chaudhry K', 2023),
  sp('30422577', 'Anatomy, Bony Pelvis and Lower Limb: Femur.', 'Chang A, Breeland G, Black AC, Hubbard JB', 2023),
  sp('30137819', 'Anatomy, Bony Pelvis and Lower Limb, Knee Patella.', 'Cox CF, Sinkler MA, Black AC, Launico MV, Hubbard JB', 2023),
  sp('30252309', 'Anatomy, Bony Pelvis and Lower Limb: Tibia.', 'Bourne M, Sinkler MA, Murphy PB', 2023),
  sp('29261984', 'Anatomy, Bony Pelvis and Lower Limb: Fibula.', 'Gupton M, Munjal A, Kang M', 2023),
  sp('31082130', 'Anatomy, Bony Pelvis and Lower Limb, Foot Talus.', 'Khan IA, Varacallo MA', 2026),
  sp('30137829', 'Anatomy, Bony Pelvis and Lower Limb: Calcaneus.', 'Gupton M, Özdemir M, Terreberry RR', 2023),
  sp('31536304', 'Anatomy, Bony Pelvis and Lower Limb: Foot and Ankle.', 'Ficke J, Fakoya AO, Byerly DW', 2026),
  sp('31751062', 'Anatomy, Bony Pelvis and Lower Limb: Metatarsal Bones.', 'Lezak B, La Rose J, Massel DH', 2026),
]

const pm = (pmid: string): Citation => ({ sourceId: `sp-${pmid}`, section: null, page: null, status: 'needs-verification' })

interface Sections { structure?: string; function?: string; clinical?: string }
const e = (id: string, title: string, names: string[], paragraph: string, cites: Citation[], sections: Sections = {}): AnatomyExplanation =>
  ({ id, title, names, paragraph, cites, sections, kind: 'reference-knowledge' })

const ordinals = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth']
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const fingers = ['first', 'second', 'third', 'fourth', 'fifth']

export const SKELETAL_EXPLANATIONS: readonly AnatomyExplanation[] = [
  // ── Skull ──────────────────────────────────────────────────────────────────
  e('frontal-bone', 'Frontal bone', ['Frontal bone'],
    'The frontal bone forms the front and top of the skull and the roof of each orbit. It protects the front of the brain and gives the forehead its shape.',
    [pm('30571045'), pm('29763009')],
    {
      structure: 'At birth the frontal bone is in two halves joined by a temporary frontal suture, which normally fuses during development into a single bone. It lies next to the frontal sinus, the brain and the orbit.',
      function: 'It shields the frontal lobes of the brain and forms the upper rim and roof of the eye socket.',
      clinical: 'Frontal bone fractures make up roughly 5 to 15 percent of facial fractures. Because the bone borders the sinus, brain and orbit, a fracture or infection here can lead to a cerebrospinal fluid leak, an orbital injury or spread inside the skull.',
    }),
  e('parietal-bone', 'Parietal bone', ['Parietal bone'],
    'The paired parietal bones form most of the roof and upper sides of the skull. Together with the other bones of the braincase they protect the brain.',
    [pm('29763009')],
    {
      structure: 'The skull has 22 bones in two groups: the braincase (neurocranium), which protects the brain, and the facial skeleton (viscerocranium). The parietal bones belong to the braincase.',
      function: 'Protection of the brain, and a surface for the scalp and its muscles.',
    }),
  e('occipital-bone', 'Occipital bone', ['Occipital bone'],
    'The occipital bone is the back of the skull. Its inner surface forms the posterior cranial fossa, the hollow that holds the cerebellum and brainstem.',
    [pm('31082137'), pm('29763009')],
    {
      structure: 'A flat bone covered by the five layers of the scalp: skin, dense connective tissue, the aponeurosis of occipitofrontalis, loose areolar tissue, and periosteum. The occipital artery, vein and the greater and lesser occipital nerves run in the dense connective tissue layer over it.',
      function: 'Like other flat cranial bones it mainly protects what lies inside and gives a broad surface for muscle attachment.',
    }),
  e('temporal-bone', 'Temporal bone', ['Temporal bone'],
    'The paired temporal bones are part of the braincase that protects the brain. The mandible meets the skull base at the two temporomandibular joints, and the sphenoid articulates with them.',
    [pm('29763009'), pm('30335325'), pm('31335028')],
    {
      structure: 'One of the 22 skull bones of the neurocranium. Its finer anatomy, including the ear, waits on a textbook chapter a doctor has checked.',
    }),
  e('sphenoid-bone', 'Sphenoid bone', ['Sphenoid bone'],
    'The sphenoid is a single, wedge-shaped bone in the middle of the skull base. It links the braincase to the facial skeleton and forms the back of the orbit.',
    [pm('31335028')],
    {
      structure: 'Shaped like a butterfly or bat, with a central body and two wings on each side. It meets the frontal, parietal, ethmoid, zygomatic, temporal, occipital, palatine and vomer bones. Its many foramina and fissures let nerves and vessels pass in and out of the skull.',
      function: 'Gives rigidity and stability to the skull base, which supports the brain.',
    }),
  e('ethmoid-bone', 'Ethmoid bone', ['Ethmoid bone'],
    'The ethmoid is a single, light bone between the eyes. It forms much of the upper nasal cavity and part of the nasal septum, and the inner wall of each orbit.',
    [pm('31335048'), pm('31536243')],
    {
      structure: 'An unpaired cranial bone. The superior and middle nasal conchae are projections of it.',
      function: 'Separates the nasal cavity from the orbits and supports the upper nose.',
    }),
  e('paranasal-sinuses', 'Paranasal sinuses', ['Sinus of frontal bone', 'Sinus of sphenoid bone', 'Anterior cells of ethmoid bone', 'Middle cells of ethmoid bone', 'Posterior cells of ethmoid bone'],
    'The paranasal sinuses are air spaces inside the skull bones around the nose. The frontal, ethmoid and sphenoid sinuses form the roof of the nasal cavity from front to back, and the maxillary sinuses lie at its sides.',
    [pm('29763001'), pm('30860762')],
    {
      structure: 'Each sinus drains through small, branching passages into the nasal cavity. The maxillary sinus, inside the body of the maxilla, is the largest.',
      clinical: 'Because the drainage paths are narrow and connected, swelling can block them; this is why sinus problems often affect several sinuses at once.',
    }),
  e('zygomatic-bone', 'Zygomatic bone (cheekbone)', ['Zygomatic bone'],
    'The paired zygomatic bones form the front and side of the cheeks. They help protect the contents of the orbit and give the face and cheeks their contour.',
    [pm('31334977')]),
  e('maxilla', 'Maxilla (upper jaw)', ['Maxilla'],
    'The two maxillae fuse in the midline to form the upper jaw. The maxilla holds the upper teeth and forms part of the mouth, nose and orbit.',
    [pm('30860762')],
    {
      structure: 'A pyramid-shaped body with four processes: alveolar (holding the teeth), frontal, zygomatic and palatine. The maxillary sinus lies inside the body.',
      function: 'Chewing forces pass from the upper teeth to the skull through the frontal and zygomatic processes.',
      clinical: 'Injury can disturb chewing, speech and breathing. Surgery here must work around the orbit, nose and sinuses.',
    }),
  e('mandible', 'Mandible (lower jaw)', ['Mandible'],
    'The mandible is the largest bone of the skull and forms the lower jaw. It moves at the two temporomandibular joints so the lower teeth can meet the upper ones.',
    [pm('30335325')],
    {
      function: 'Its joints and muscles allow biting and chewing, and several muscles of facial expression attach to it.',
      clinical: 'Mandible fractures are common after trauma, especially in young men, and about half follow interpersonal violence.',
    }),
  e('small-facial-bones', 'Lacrimal, palatine and vomer bones', ['Lacrimal bone', 'Palatine bone', 'Vomer'],
    'These small bones are among the 22 bones of the skull. The palatine bones and the vomer both articulate with the sphenoid. Their finer anatomy waits on a textbook chapter a doctor has checked.',
    [pm('29763009'), pm('31335028')]),
  e('inferior-concha', 'Inferior nasal concha', ['Inferior nasal concha bone'],
    'The inferior concha is the largest of the curled shelves on each side wall of the nose, and unlike the others it is a separate bone. The conchae warm and moisten the air and steer its flow.',
    [pm('31536243')],
    {
      structure: 'Under each concha is a space (meatus) into which drainage channels from the orbit and the paranasal sinuses open.',
      clinical: 'When the lining over the conchae swells, as in allergy or a cold, they can block the nasal airway.',
    }),
  e('nose-skeleton', 'Nasal bones and cartilages', ['Nasal bone', 'Nasal septal cartilage', 'Lateral process of nasal septal cartilage', 'Major alar cartilage'],
    'The nasal bones form the bony bridge of the nose, and the septal and alar cartilages shape its lower part. The nose takes part in breathing and smell.',
    [pm('31082161'), pm('29763001')],
    {
      structure: 'The nasal septum divides the nasal cavity in the midline.',
      clinical: 'The shape of the nose matters in reconstructive surgery of the face and in forensic identification.',
    }),
  e('hyoid', 'Hyoid bone', ['Hyoid bone'],
    'The hyoid is a small U-shaped bone in the front of the neck, above the thyroid cartilage. It touches no other bone and is held in place by muscles of the tongue, floor of the mouth, pharynx and larynx.',
    [pm('30969548')],
    {
      structure: 'Lies below the mandible and in front of the fourth cervical vertebra, in the anterior triangle of the neck.',
      clinical: 'As part of the hyoid-larynx complex it matters in clinical and forensic examination of the neck.',
    }),
  e('ossicles', 'Ear ossicles', ['Malleus', 'Incus', 'Stapes'],
    'The malleus, incus and stapes are the three tiny bones of the middle ear. They pass the vibrations of the eardrum to the fluid of the inner ear, where sound is turned into nerve signals.',
    [pm('34033311')],
    {
      structure: 'The malleus is fixed to the eardrum, the incus sits between, and the stapes rests in the oval window of the inner ear.',
      clinical: 'Otosclerosis and cholesteatoma can damage the chain and cause hearing loss; the facial nerve runs close by.',
    }),
  e('larynx-cartilages', 'Cartilages of the larynx', ['Thyroid cartilage', 'Cricoid cartilage', 'Arytenoid cartilage', 'Corniculate cartilage'],
    'The larynx is a frame of cartilages joined by fibro-elastic membranes and moved by small muscles. It guards the airway like a sphincter, lets you close it to strain, and produces the voice.',
    [pm('31985978'), pm('30020624')],
    {
      structure: 'The paired arytenoid cartilages sit on the upper border of the cricoid. Each has a vocal process that holds the vocal ligament (the edge of the vocal fold) and a muscular process where the muscles that open and close the glottis attach. The corniculate cartilages sit on their tips.',
      function: 'Rotating and sliding the arytenoids opens the glottis for breathing and closes it for voice and protection.',
      clinical: 'Disease of the larynx can threaten the airway or greatly affect quality of life.',
    }),
  e('teeth', 'Teeth', [
    'Upper medial incisor', 'Upper lateral incisor', 'Upper canine', 'Upper first premolar', 'Upper second premolar', 'Upper first molar tooth', 'Upper second molar tooth',
    'Lower medial incisor', 'Lower lateral incisor', 'Lower canine', 'Lower first premolar', 'Lower second premolar', 'Lower first molar tooth', 'Lower second molar tooth'],
    'Teeth are set in the maxilla and mandible and are used for eating and speech. Their layered tissues of different hardness let them bear the large forces and wear of chewing.',
    [pm('32491475')],
    {
      structure: 'There are four types, incisors, canines, premolars and molars, each with its own job by shape and position.',
      function: 'Humans grow two sets: 20 primary teeth in childhood and 32 permanent teeth.',
    }),

  // ── Spine ──────────────────────────────────────────────────────────────────
  e('atlas', 'Atlas (C1)', ['Atlas (C1)'],
    'The atlas is the first neck vertebra. It has no body and no spinous process; instead two side masses carry the skull, whose occipital condyles rest on them.',
    [pm('29083805')],
    {
      structure: 'A ring of bone with two lateral masses. Their upper facets meet the skull and their lower facets meet the axis.',
      function: 'Supports the head and, with the axis, allows much of its turning.',
    }),
  e('axis', 'Axis (C2)', ['Axis (C2)'],
    'The axis is the second neck vertebra. A peg, the dens, rises from its body and fits against the front arch of the atlas, making a pivot.',
    [pm('29083805')],
    { structure: 'It has lateral masses that meet the atlas and a body that passes weight down to C3.' }),
  e('cervical-vertebrae', 'Cervical vertebrae (C3 to C7)', ['Vertebra C3', 'Vertebra C4', 'Vertebra C5', 'Vertebra C6', 'Vertebra C7'],
    'The seven neck vertebrae are the smallest in the spine and together curve forward (lordosis). They protect the spinal cord and allow the most movement of any part of the spine.',
    [pm('29083805')],
    {
      structure: 'Each transverse process has a hole (transverse foramen); in most people the vertebral artery enters at C6 and runs up through C1. Spinous processes are often split in two. C7 has a long spinous process you can feel at the base of the neck (vertebra prominens) and usually does not carry the artery.',
      function: 'Relative disc height is greatest in the neck, which helps explain its range of motion.',
    }),
  e('thoracic-vertebrae', 'Thoracic vertebrae (T1 to T12)', [
    'Vertebra T1', 'Vertebra T2', 'Vertebra T3', 'Vertebra T4', 'Vertebra T5', 'Vertebra T6',
    'Vertebra T7', 'Vertebra T8', 'Vertebra T9', 'Vertebra T10', 'Vertebra T11', 'Vertebra T12'],
    'The twelve thoracic vertebrae curve backward (kyphosis) and carry the ribs. Their body holds red marrow inside a thin shell of compact bone and bears most of the load.',
    [pm('29083651')],
    {
      structure: 'Each has costal facets where ribs attach: the head of a rib meets two neighbouring vertebral bodies, and its tubercle meets the transverse process. T1, T11 and T12 are atypical. T12 is a transition to the lumbar spine.',
      function: 'The ribs and long, downward-sloping spinous processes limit bending forward and back here; T5 to T8 allow the most twisting.',
    }),
  e('lumbar-vertebrae', 'Lumbar vertebrae (L1 to L5)', ['Vertebra L1', 'Vertebra L2', 'Vertebra L3', 'Vertebra L4', 'Vertebra L5'],
    'The five lumbar vertebrae have the largest bodies in the spine and curve forward (lordosis). They carry the weight of the upper body to the pelvis.',
    [pm('29083618')],
    {
      structure: 'Short, thick spinous processes and joint facets set in a near-vertical plane. Discs are thickest here. L5 has the largest body and transverse processes, and its front is taller than its back, forming the angle between the lumbar spine and sacrum.',
      function: 'The facet orientation allows bending forward and back but limits twisting.',
    }),
  e('sacrum', 'Sacrum', ['Sacrum'],
    'The sacrum is five fused vertebrae at the back of the pelvis. It joins the pelvic ring at the sacroiliac joints, between the left and right ilia.',
    [pm('31869117'), pm('30137809')],
    { function: 'Passes the weight of the spine to the pelvis; with the coccyx it forms the "pelvic spine".' }),
  e('coccyx', 'Coccyx (tailbone)', ['Coccyx'],
    'The coccyx is the last part of the spine, usually three to five small fused segments. It curves forward into the pelvis and anchors pelvic ligaments and tendons.',
    [pm('31751060')],
    {
      structure: 'It meets the sacrum at a fibrocartilaginous joint, which fuses in some people, with frequency differing by age and sex. Its segments have no pedicles, laminae or spinous processes.',
      clinical: 'Injury to the coccyx, its attachments or the coccygeal nerve plexus can cause several pain conditions.',
    }),

  // ── Thorax ─────────────────────────────────────────────────────────────────
  e('sternum', 'Sternum (breastbone)', ['Manubrium of sternum', 'Body of sternum', 'Xiphoid process'],
    'The sternum is the flat, T-shaped bone at the centre of the front of the chest. The ribs connect to it through their costal cartilages, closing the rib cage in front.',
    [pm('31082185')],
    {
      structure: 'Three parts from top to bottom: the broad manubrium, the body, and the narrow xiphoid process.',
      clinical: 'Its position and variations matter in chest surgery and forensic examination.',
    }),
  e('ribs', 'Ribs', ordinals.map((o) => `${cap(o)} rib`),
    'The twelve pairs of ribs form the bony cage of the chest. Each rib meets the spine at the back; at the front, ribs are grouped by how they reach the sternum.',
    [pm('30855912')],
    {
      structure: 'Ribs 1 to 7 are true ribs that join the sternum directly through their own cartilage. Ribs 8 to 10 are false ribs that join the cartilage of rib 7. Ribs 11 and 12 are floating ribs. Rib 1 meets only the first thoracic vertebra.',
      clinical: 'Recent cadaver studies show the classic pattern often varies: the tenth rib was floating in over half of specimens, and the eighth rib sometimes reached the sternum directly.',
    }),
  e('costal-cartilages', 'Costal cartilages', ordinals.slice(0, 10).map((o) => `Costal cartilage of ${o} rib`),
    'Costal cartilages are bars of cartilage that link the front ends of the ribs to the sternum, directly for ribs 1 to 7 and through the seventh cartilage for ribs 8 to 10.',
    [pm('30855912'), pm('31082185')],
    { structure: 'The first rib\'s joint with the sternum is fixed (a synarthrosis); the others are sternocostal joints.' }),

  // ── Upper limb ─────────────────────────────────────────────────────────────
  e('clavicle', 'Clavicle (collarbone)', ['Clavicle'],
    'The clavicle is an S-shaped long bone that links the arm to the trunk. With the scapula it forms the shoulder girdle and lets the arm move widely.',
    [pm('30252246')],
    {
      structure: 'Medially it meets the manubrium at the sternoclavicular joint; laterally it meets the acromion at the acromioclavicular joint. Both joints have a disc of fibrocartilage. The coracoclavicular ligament ties it to the scapula.',
      function: 'Its attachments, including sternocleidomastoid, pectoralis major, deltoid and trapezius, support arm movement, and it shields the nerves and vessels behind it.',
      clinical: 'One of the most often broken bones, usually from a direct blow or a fall on an outstretched hand. Whether surgery is needed depends on how far the pieces are displaced.',
    }),
  e('scapula', 'Scapula (shoulder blade)', ['Scapula'],
    'The scapula is a flat, triangular bone on the back of the upper chest. It meets the humerus and the clavicle to form the shoulder.',
    [pm('30855903')],
    {
      structure: 'Joins the humerus at the glenohumeral joint and the clavicle at the acromioclavicular joint.',
      clinical: 'Seventeen muscles attach to it, which helps explain why it rarely breaks.',
    }),
  e('humerus', 'Humerus', ['Humerus'],
    'The humerus is the largest bone of the arm. Its round head forms the ball of the shoulder joint, and its lower end meets the radius and ulna at the elbow.',
    [pm('30521242')],
    {
      structure: 'Below the head lie the anatomical neck, the greater and lesser tubercles with the groove between them, and the surgical neck. The shaft has the deltoid tuberosity and the radial (spiral) groove. The lower end widens into the epicondyles and the condyle, whose capitulum meets the radius and whose trochlea meets the ulna.',
      clinical: 'The surgical neck is a common fracture site.',
    }),
  e('radius', 'Radius', ['Radius'],
    'The radius is the forearm bone on the thumb side. It meets the humerus and ulna at the elbow and the scaphoid and lunate at the wrist.',
    [pm('31356039')],
    {
      structure: 'The disc-shaped head turns against the capitulum and the ulna. Below the neck is the radial tuberosity, where biceps attaches. Pronator, supinator and hand muscles attach along the shaft.',
      clinical: 'Distal radius fractures are among the most common low-energy fractures in adults, and in older people second only to hip fractures. Pulled elbow, a slip of the ligament around the radial head, is common in young children.',
    }),
  e('ulna', 'Ulna', ['Ulna'],
    'The ulna is the longer forearm bone on the little-finger side. It runs from elbow to wrist and takes part in movements at both joints.',
    [pm('31613529')],
    {
      function: 'More than a dozen muscles start or end on it.',
      clinical: 'Several fracture patterns are named for where on the ulna the break lies and how the pieces move.',
    }),
  e('carpal-bones', 'Carpal bones', ['Scaphoid bone', 'Lunate bone', 'Triquetrum bone', 'Pisiform bone', 'Trapezium bone', 'Trapezoid bone', 'Capitate bone', 'Hamate bone'],
    'The eight carpal bones form the wrist between the forearm and the five metacarpals. They sit in two rows: scaphoid, lunate, triquetrum and pisiform, then trapezium, trapezoid, capitate and hamate.',
    [pm('30571003'), pm('31613464')],
    { function: 'Besides forming the wrist framework, they guide the tendons, nerves and vessels that pass into the hand.' }),
  e('metacarpals', 'Metacarpal bones', fingers.map((f) => `${cap(f)} metacarpal bone`),
    'The five metacarpals form the palm, linking the wrist to the fingers. They are part of the 27 bones of each hand.',
    [pm('31613464'), pm('30571003')]),
  e('hand-phalanges', 'Phalanges of the hand', [
    ...fingers.map((f) => `Proximal phalanx of ${f} finger of hand`),
    ...fingers.filter((f) => f !== 'first').map((f) => `Middle phalanx of ${f} finger of hand`),
    ...fingers.map((f) => `Distal phalanx of ${f} finger of hand`)],
    'The phalanges are the finger bones, the last link of the 27 bones of each hand. Their shape and joints underlie the hand\'s fine movements.',
    [pm('31613464')]),

  // ── Pelvis and lower limb ──────────────────────────────────────────────────
  e('hip-bone', 'Hip bone', ['Hip bone'],
    'Each hip bone is three bones, ilium, ischium and pubis, fused around the acetabulum, the socket for the head of the femur. The two hip bones and the sacrum make the pelvic ring.',
    [pm('30137809'), pm('29489173')],
    {
      structure: 'The ring closes at the front at the pubic symphysis and at the back at the sacroiliac joints.',
      function: 'Carries the weight of the upper body to the legs and gives attachment to the muscles of walking; the free ball-and-socket hip joint allows wide leg movement.',
    }),
  e('femur', 'Femur (thigh bone)', ['Femur'],
    'The femur is the longest, heaviest and strongest bone in the body. Its round head fits into the hip socket, and its two lower condyles meet the tibia at the knee.',
    [pm('30422577')],
    {
      structure: 'A neck joins the head to the shaft; the greater and lesser trochanters anchor hip muscles. In the average adult the neck meets the shaft at about 128 degrees, and this angle falls with age.',
      function: 'Hip and knee are synovial joints covered with cartilage to reduce friction.',
    }),
  e('patella', 'Patella (kneecap)', ['Patella'],
    'The patella is the largest sesamoid bone, set in the quadriceps tendon in front of the knee.',
    [pm('30137819')],
    { function: 'It increases the lever arm of the quadriceps so extension is stronger, protects the tendon from rubbing on the femur, and shields the front of the knee joint.' }),
  e('tibia', 'Tibia (shinbone)', ['Tibia'],
    'The tibia is the larger, weight-bearing bone of the leg. It forms the knee with the femur above and the ankle with the fibula and talus below.',
    [pm('30252309')],
    {
      structure: 'Its upper end has medial and lateral condyles with the cruciate ligaments and menisci attached between them. The shaft is triangular and its inner surface lies just under the skin. The lower end forms the medial malleolus.',
    }),
  e('fibula', 'Fibula', ['Fibula'],
    'The fibula is the thin bone on the outer side of the leg. Its lower end forms the lateral malleolus, the outer side of the ankle.',
    [pm('29261984')],
    {
      structure: 'Joined to the tibia along its length by the interosseous membrane, a joint that barely moves.',
      function: 'Its shape is set mainly by the muscles that attach to it.',
      clinical: 'Development: it starts to ossify in the shaft around the eighth week of gestation, and ossification is complete by the second decade.',
    }),
  e('talus', 'Talus', ['Talus'],
    'The talus is the second largest bone of the hindfoot. It passes body weight from the leg to the foot and takes part in the ankle, subtalar and transverse tarsal joints.',
    [pm('31082130')],
    {
      structure: 'No muscles attach to it, its blood supply is limited, and many ligaments of the ankle attach to it.',
      clinical: 'Talus fractures are only about 1 percent of foot and ankle fractures, but most ankle injuries cause some damage to its cartilage.',
    }),
  e('calcaneus', 'Calcaneus (heel bone)', ['Calcaneus'],
    'The calcaneus is the heel bone and the largest tarsal bone. It forms the back of the foot and passes most of the body weight to the ground.',
    [pm('30137829')],
    { structure: 'It meets the talus above and the cuboid in front, and many ligaments and muscles attach to it for walking on two legs.' }),
  e('midfoot', 'Navicular, cuboid and cuneiform bones', ['Navicular bone', 'Cuboid bone', 'Medial cuneiform bone', 'Intermediate cuneiform bone', 'Lateral cuneiform bone'],
    'These five tarsal bones make up the midfoot, between the hindfoot (talus and calcaneus) and the forefoot (metatarsals and toes). Each foot has 26 bones.',
    [pm('31536304')]),
  e('metatarsals', 'Metatarsal bones', fingers.map((f) => `${cap(f)} metatarsal bone`),
    'The five metatarsals form the forefoot, from the great toe (first) to the little toe (fifth). They link the cuneiforms and cuboid to the toes.',
    [pm('31751062')],
    {
      structure: 'Blood comes from branches of the dorsalis pedis and plantar arches; nerves come from the deep fibular and plantar nerves.',
      clinical: 'Fractures, stress injuries, Lisfranc injuries and Freiberg disease are common causes of forefoot pain.',
    }),
  e('foot-phalanges', 'Phalanges and sesamoids of the foot', [
    ...fingers.map((f) => `Proximal phalanx of ${f} finger of foot`),
    ...fingers.filter((f) => f !== 'first').map((f) => `Middle phalanx of ${f} finger of foot`),
    ...fingers.map((f) => `Distal phalanx of ${f} finger of foot`),
    'Sesamoid bones of foot'],
    'The phalanges are the toe bones, part of the forefoot together with the metatarsals. They help with walking and keeping balance upright.',
    [pm('31536304'), pm('31751062')]),
]
