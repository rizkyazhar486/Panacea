/** The public case marketplace is not an institutional referral workflow. */
export function allowsSecondOpinionMarketplace(profile: string | undefined): boolean {
  return profile === undefined || profile === 'public'
}
