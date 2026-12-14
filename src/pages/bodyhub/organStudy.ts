// Exact labels in the existing atlas GLBs. Only these named parts have a guided path.
export const organStudy = {
  nefrologi: {
    parts: [
      ['Ginjal kiri', 'Left kidney'], ['Ginjal kanan', 'Right kidney'],
    ],
    scale: 'Nefron', tab: 'nefron',
    text: 'Ginjal berada di belakang rongga perut, di kedua sisi tulang belakang. Di dalam tiap ginjal, glomerulus menyaring darah. Tubulus mengembalikan air dan zat yang masih dibutuhkan ke darah. Sisa cairan menjadi urine.',
    source: 'https://www.niddk.nih.gov/health-information/kidney-disease/kidneys-how-they-work',
    credit: 'BodyParts3D · laki-laki dewasa · CC BY 4.0',
  },
  paru: {
    parts: [
      ['Lobus atas paru kiri', 'Superior lobe of left lung'], ['Lobus bawah paru kiri', 'Inferior lobe of left lung'],
      ['Lobus atas paru kanan', 'Superior lobe of right lung'], ['Lobus tengah paru kanan', 'Middle lobe of right lung'],
      ['Lobus bawah paru kanan', 'Inferior lobe of right lung'],
    ],
    scale: 'Alveolus', tab: 'gas-alveolar',
    text: 'Paru berada di rongga dada. Paru kiri memiliki dua lobus dan paru kanan tiga. Di setiap lobus, udara mencapai kantong kecil bernama alveolus. Oksigen masuk ke darah melewati dinding tipisnya, sedangkan karbon dioksida bergerak ke arah sebaliknya.',
    source: 'https://www.nhlbi.nih.gov/health/lungs/respiratory-system',
    credit: 'Z-Anatomy · usia dan jenis kelamin belum dipastikan · CC BY-SA 4.0',
  },
} as const
