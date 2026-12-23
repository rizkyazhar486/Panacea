// What the AI credential reviewer sees for a professional onboarding
// application. It judges whether the credentials are complete and plausible
// (STR, degree, field, university, year, specialty, document), so the
// applicant's name and email address stay on Panacea's side (UU PDP 27/2022,
// data minimisation). Owners still see the full application in the admin panel.
export type ApplicationReviewFields = {
  role: string
  str?: unknown
  gelar?: unknown
  keahlian?: unknown
  universitas?: unknown
  tahunLulus?: unknown
  spesialis?: unknown
  subspesialis?: unknown
  pdfName?: unknown
}

const clip = (value: unknown): string => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : '-')

export function buildApplicationReviewText(f: ApplicationReviewFields): string {
  return [
    `Peran: ${clip(f.role)}`,
    `STR: ${clip(f.str)}`,
    `Gelar: ${clip(f.gelar)}`,
    `Keahlian: ${clip(f.keahlian)}`,
    `Universitas: ${clip(f.universitas)} (lulus ${clip(f.tahunLulus)})`,
    `Spesialis: ${clip(f.spesialis)}`,
    `Subspesialis: ${clip(f.subspesialis)}`,
    `Dokumen: ${typeof f.pdfName === 'string' && f.pdfName.trim() ? 'terlampir' : 'tidak ada'}`,
  ].join('\n')
}
