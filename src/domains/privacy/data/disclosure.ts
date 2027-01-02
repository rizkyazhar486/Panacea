// Shared factual descriptions; not legal approval or deployment certification.
export const PRIVACY_DISCLOSURE = {
  reviewedAt: '2027-01-01',
  draftReview: 'AI content remains a draft until an authorized clinician explicitly approves it.',
  requests: 'In-app Support does not submit or retain data-rights requests. Signed-in personal accounts can download their server data, withdraw health-data consent and record an account-deletion request in Settings → Privacy. Automatic deletion is not active yet, so a recorded request does not mean the data has been erased. For correction, hospital-managed accounts or anything else, contact your service operator through an independently verified channel. This app does not confirm receipt or completion of those requests.',
  localReset: 'Settings → Reset Saved App State resets the app state saved on this device; it does not erase other local caches or server-held records.',
  sharing: 'Revoking a lab-sharing permission ends access through that permission. Revocation does not itself erase stored records.',
  aiProvider: 'When an online AI feature is used, its text is checked for identifying details and sent to an outside AI provider. For clinical text, that provider may keep it for up to 30 days. Pictures are not checked for names, so remove or cover them before uploading.',
  retention: 'Deployment-specific retention periods and the server-deletion process must be confirmed with the service operator; this page does not specify an approved retention schedule.',
  deployment: 'Hosting region, transport security and encryption at rest depend on the deployed infrastructure. This page does not verify those settings. Ask the service operator for current deployment evidence.',
  integration: 'A SATUSEHAT adapter is available in the codebase. Its presence is not evidence of a configured live connection or successful exchange for your record.',
  clinicalAuthority: 'Examination entries and clinical signatures require an authorized clinician. Account verification and content review are separate controls.',
} as const
