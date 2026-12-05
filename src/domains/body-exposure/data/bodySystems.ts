// The body systems of the atlas and the source structures that represent each one: which shipped file holds
// them and which names identify them. Pure data, no imports.
//
// It lives apart from lib/bodySystemSourceWave because that module resolves these targets against the full
// generated body index (about 359 kB of source) at import time. Anything that only needs the list of systems
// — the stage, the physiology bridge — can now import it without pulling that index into its bundle.

export type BodySystemId =
  | 'cardiovascular'
  | 'nervous'
  | 'respiratory'
  | 'digestive'
  | 'urinary'
  | 'endocrine'
  | 'reproductive'
  | 'lymphatic-immune'
  | 'musculoskeletal'
  | 'sensory-ent'
  | 'integumentary-surface'

export interface BodySystemSourceTarget {
  id: string
  label: string
  file: string
  hints: readonly string[]
  /**
   * Some source bundles are themselves one reviewed anatomical layer. For
   * example surface.glb contains the complete shipped superficial/surface
   * catalogue and does not expose a single mesh literally named "skin".
   * Selecting the whole source bundle is therefore safer than pretending one
   * fuzzy name represents the integument.
   */
  allSourceNodes?: boolean
}

export interface BodySystemSourceDefinition {
  id: BodySystemId
  label: string
  targets: readonly BodySystemSourceTarget[]
}

export const BODY_SYSTEM_SOURCE_WAVE: readonly BodySystemSourceDefinition[] = [
  { id: 'cardiovascular', label: 'Cardiovascular', targets: [
    { id: 'heart', label: 'Heart', file: 'cardiovascular.glb', hints: ['heart', 'left ventricle', 'right ventricle', 'left atrium', 'right atrium'] },
    { id: 'aorta', label: 'Aorta', file: 'cardiovascular.glb', hints: ['aorta'] },
    { id: 'vena-cava', label: 'Vena cava', file: 'cardiovascular.glb', hints: ['vena cava'] },
    { id: 'pulmonary-vessels', label: 'Pulmonary vessels', file: 'cardiovascular.glb', hints: ['pulmonary artery', 'pulmonary vein'] },
    { id: 'coronary', label: 'Coronary circulation', file: 'cardiovascular.glb', hints: ['coronary'] },
    { id: 'heart-valves', label: 'Heart valves', file: 'cardiovascular.glb', hints: ['leaflet', 'valve', 'papillary muscle'] },
    { id: 'head-neck-vessels', label: 'Carotid / jugular', file: 'cardiovascular.glb', hints: ['carotid', 'jugular', 'vertebral artery', 'cerebral artery'] },
    { id: 'renal-vessels', label: 'Renal vessels', file: 'cardiovascular.glb', hints: ['renal artery', 'renal vein', 'intrarenal'] },
    { id: 'splanchnic-vessels', label: 'Portal / mesenteric', file: 'cardiovascular.glb', hints: ['portal vein', 'mesenteric'] },
    { id: 'limb-vessels', label: 'Limb vessels', file: 'cardiovascular.glb', hints: ['subclavian', 'brachial', 'iliac', 'femoral'] },
  ] },
  { id: 'nervous', label: 'Nervous', targets: [
    // No mesh is literally named "brain"; the source splits it into gyri, sulci and connecting tracts.
    { id: 'brain', label: 'Brain', file: 'nervous.glb', hints: ['corpus callosum', 'fornix', 'commissure', 'septum pellucidum', 'sulcus', 'cuneus', 'precuneus', 'pole'] },
    { id: 'cerebral-cortex', label: 'Cerebral cortex', file: 'nervous.glb', hints: ['gyrus', 'insula', 'cingulate'] },
    { id: 'limbic', label: 'Hippocampus / amygdala', file: 'nervous.glb', hints: ['hippocamp', 'amygdal'] },
    { id: 'basal-ganglia', label: 'Basal ganglia', file: 'nervous.glb', hints: ['caudate', 'lentiform', 'putamen', 'globus pallidus', 'red nucleus'] },
    { id: 'diencephalon', label: 'Thalamus / hypothalamus', file: 'nervous.glb', hints: ['thalamus', 'thalami', 'hypothalamus'] },
    { id: 'brainstem', label: 'Brainstem', file: 'nervous.glb', hints: ['midbrain', 'pons', 'medulla oblongata'] },
    { id: 'cerebellum', label: 'Cerebellum', file: 'nervous.glb', hints: ['cerebellum', 'cerebellar peduncle', 'vermis', 'quadrangular lobule', 'semilunar lobule', 'biventral lobule', 'gracile lobule', 'central lobule'] },
    { id: 'ventricles', label: 'Ventricles / CSF', file: 'nervous.glb', hints: ['ventricle', 'choroid plexus', 'aqueduct'] },
    { id: 'spinal-cord', label: 'Spinal cord', file: 'nervous.glb', hints: ['spinal cord', 'spinal ganglion'] },
    // The source names cranial nerves by numeral, e.g. "Vagus nerve (X)".
    { id: 'cranial-nerves', label: 'Cranial nerves', file: 'nervous.glb', hints: ['cranial nerve', ' (i)', ' (iii)', ' (iv)', ' (v)', ' (vi)', ' (vii)', ' (viii)', ' (ix)', ' (x)', ' (xi)', ' (xii)'] },
    { id: 'autonomic', label: 'Autonomic nerves', file: 'nervous.glb', hints: ['sympathetic', 'vagus'] },
    { id: 'brachial-plexus', label: 'Brachial plexus', file: 'nervous.glb', hints: ['brachial plexus'] },
    { id: 'peripheral-nerves', label: 'Peripheral nerves', file: 'nervous.glb', hints: ['nerve'] },
  ] },
  { id: 'respiratory', label: 'Respiratory', targets: [
    { id: 'trachea', label: 'Trachea', file: 'visceral.glb', hints: ['trachea'] },
    { id: 'bronchi', label: 'Bronchi', file: 'visceral.glb', hints: ['bronch'] },
    { id: 'upper-airway', label: 'Upper airway', file: 'visceral.glb', hints: ['epiglottis', 'nasal cavity'] },
    { id: 'lungs', label: 'Lungs', file: 'visceral.glb', hints: ['lung'] },
    { id: 'pleura', label: 'Pleura', file: 'visceral.glb', hints: ['pleura'] },
    { id: 'diaphragm', label: 'Diaphragm', file: 'muscular.glb', hints: ['diaphragm'] },
  ] },
  { id: 'digestive', label: 'Digestive', targets: [
    { id: 'esophagus', label: 'Esophagus', file: 'visceral.glb', hints: ['esophagus', 'oesophagus'] },
    { id: 'stomach', label: 'Stomach', file: 'visceral.glb', hints: ['stomach'] },
    { id: 'small-bowel', label: 'Small bowel', file: 'visceral.glb', hints: ['duodenum', 'jejunum', 'ileum'] },
    { id: 'colon', label: 'Colon', file: 'visceral.glb', hints: ['colon', 'cecum', 'rectum', 'taenia'] },
    { id: 'appendix', label: 'Appendix', file: 'visceral.glb', hints: ['appendix'] },
    { id: 'hepatobiliary', label: 'Liver / gallbladder', file: 'visceral.glb', hints: ['liver', 'gallbladder', 'gall bladder', 'bile duct'] },
    { id: 'pancreas', label: 'Pancreas', file: 'visceral.glb', hints: ['pancreas', 'pancreatic duct'] },
    { id: 'salivary-glands', label: 'Salivary glands', file: 'visceral.glb', hints: ['parotid', 'submandibular', 'sublingual'] },
    { id: 'gingiva', label: 'Gums', file: 'visceral.glb', hints: ['gingiva'] },
    { id: 'omentum', label: 'Omentum', file: 'visceral.glb', hints: ['omentum'] },
  ] },
  { id: 'urinary', label: 'Urinary', targets: [
    { id: 'kidneys', label: 'Kidneys', file: 'visceral.glb', hints: ['kidney'] },
    { id: 'renal-pelvis', label: 'Renal pelvis', file: 'visceral.glb', hints: ['renal pelvis'] },
    { id: 'ureters', label: 'Ureters', file: 'visceral.glb', hints: ['ureter'] },
    { id: 'bladder', label: 'Urinary bladder', file: 'visceral.glb', hints: ['urinary bladder', 'bladder'] },
    { id: 'urethra', label: 'Urethra', file: 'visceral.glb', hints: ['urethra'] },
  ] },
  { id: 'endocrine', label: 'Endocrine', targets: [
    { id: 'thyroid', label: 'Thyroid', file: 'visceral.glb', hints: ['thyroid'] },
    { id: 'parathyroid', label: 'Parathyroid', file: 'visceral.glb', hints: ['parathyroid'] },
    { id: 'adrenal', label: 'Adrenal glands', file: 'visceral.glb', hints: ['adrenal', 'suprarenal'] },
    { id: 'pituitary', label: 'Pituitary', file: 'visceral.glb', hints: ['adenohypophysis', 'neurohypophysis', 'pituitary'] },
    { id: 'pineal', label: 'Pineal gland', file: 'visceral.glb', hints: ['pineal'] },
    { id: 'pancreas', label: 'Pancreas', file: 'visceral.glb', hints: ['pancreas'] },
  ] },
  { id: 'reproductive', label: 'Reproductive', targets: [
    // Female structures intentionally remain listed even when the current
    // full-body male reference cannot resolve them. Their unavailable state is
    // a visible source gap, not permission to substitute urinary anatomy.
    { id: 'uterus', label: 'Uterus', file: 'visceral.glb', hints: ['uterus'] },
    { id: 'ovary', label: 'Ovaries', file: 'visceral.glb', hints: ['ovary'] },
    { id: 'vagina', label: 'Vagina', file: 'visceral.glb', hints: ['vagina'] },

    // Male reference structures that are actually present in the shipped
    // BodyParts3D/Z-Anatomy lineage and should be selectable in whole-body 3D.
    { id: 'penis', label: 'Penis', file: 'visceral.glb', hints: ['penis', 'glans penis'] },
    { id: 'erectile-tissue', label: 'Erectile tissue', file: 'visceral.glb', hints: ['corpus cavernosum', 'corpus spongiosum'] },
    { id: 'testis', label: 'Testes', file: 'visceral.glb', hints: ['testis', 'testicle'] },
    { id: 'epididymis', label: 'Epididymis', file: 'visceral.glb', hints: ['epididymis'] },
    { id: 'deferent-duct', label: 'Deferent ducts', file: 'visceral.glb', hints: ['ductus deferens', 'deferent duct'] },
    { id: 'ejaculatory-duct', label: 'Ejaculatory ducts', file: 'visceral.glb', hints: ['ejaculatory duct'] },
    // Terminologia Anatomica 2 names the seminal vesicle "seminal gland"; the shipped source uses that name.
    { id: 'seminal-vesicle', label: 'Seminal vesicles', file: 'visceral.glb', hints: ['seminal vesicle', 'seminal gland'] },
    { id: 'prostate', label: 'Prostate', file: 'visceral.glb', hints: ['prostate'] },
  ] },
  { id: 'lymphatic-immune', label: 'Lymphatic / Immune', targets: [
    { id: 'spleen', label: 'Spleen', file: 'lymphoid.glb', hints: ['spleen'] },
    { id: 'thymus', label: 'Thymus', file: 'lymphoid.glb', hints: ['thymus'] },
    // The source names each group "... nodes" without the word "lymph".
    { id: 'lymph-nodes', label: 'Lymph nodes', file: 'lymphoid.glb', hints: ['lymph node', 'node'] },
    { id: 'tonsils', label: 'Tonsils', file: 'lymphoid.glb', hints: ['tonsil'] },
  ] },
  { id: 'musculoskeletal', label: 'Musculoskeletal / Articular', targets: [
    { id: 'skeleton', label: 'Skeleton', file: 'skeletal.glb', hints: ['femur', 'humerus', 'vertebra', 'rib', 'pelvis', 'skull'] },
    { id: 'skull', label: 'Skull', file: 'skeletal.glb', hints: ['frontal bone', 'parietal bone', 'occipital bone', 'temporal bone'] },
    { id: 'muscles', label: 'Major muscles', file: 'muscular.glb', hints: ['muscle'] },
    { id: 'shoulder', label: 'Shoulder complex', file: 'skeletal.glb', hints: ['scapula', 'clavicle', 'humerus'] },
    { id: 'hip', label: 'Hip complex', file: 'skeletal.glb', hints: ['pelvis', 'femur'] },
    { id: 'knee', label: 'Knee complex', file: 'skeletal.glb', hints: ['femur', 'tibia', 'patella'] },
  ] },
  { id: 'sensory-ent', label: 'Sensory / ENT', targets: [
    // The shipped full-body index classifies ocular compartments with the
    // nervous bundle. The previous visceral lookup left the eye disconnected
    // even though source-backed cornea/iris/lens/retina/globe structures exist.
    { id: 'eye-globe', label: 'Eye / globe', file: 'nervous.glb', hints: ['eyeball', 'cornea', 'sclera', 'iris', 'lens', 'retina', 'vitreous body', 'anterior chamber of eyeball'] },
    { id: 'optic-nerve', label: 'Optic nerve', file: 'nervous.glb', hints: ['optic nerve'] },
    { id: 'ocular-motor', label: 'Extraocular motor context', file: 'muscular.glb', hints: ['superior rectus', 'inferior rectus', 'medial rectus', 'lateral rectus', 'superior oblique', 'inferior oblique'] },
    { id: 'ear', label: 'Ear / vestibular context', file: 'nervous.glb', hints: ['cochlea', 'vestibule', 'vestibular nerve', 'vestibulocochlear'] },
    { id: 'tongue', label: 'Tongue', file: 'visceral.glb', hints: ['tongue'] },
    { id: 'pharynx', label: 'Pharynx / soft palate', file: 'visceral.glb', hints: ['pharynx', 'soft palate', 'uvula'] },
  ] },
  { id: 'integumentary-surface', label: 'Integumentary / Surface', targets: [
    {
      id: 'surface',
      label: 'Whole-body surface / face / superficial regions',
      file: 'surface.glb',
      hints: ['surface'],
      allSourceNodes: true,
    },
  ] },
] as const
