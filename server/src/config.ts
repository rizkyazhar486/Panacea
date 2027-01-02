import 'dotenv/config'

// Refuse to boot in production with the insecure default JWT secret — a real
// secret MUST be provided via the JWT_SECRET env var, otherwise every session
// token could be forged. Fail fast & loud rather than run insecurely.
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET must be set in production. Refusing to start with the insecure development default.')
}

const genomicsTimeout = Number(process.env.GENOMICS_WORKER_TIMEOUT_MS)

export const config = {
  port: Number(process.env.PORT) || 8787,
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret',
  ownerEmail: (process.env.OWNER_EMAIL || 'rizkyazhar486@gmail.com').toLowerCase(),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  midtrans: {
    serverKey: process.env.MIDTRANS_SERVER_KEY || '',
    clientKey: process.env.MIDTRANS_CLIENT_KEY || '',
    isProduction: process.env.MIDTRANS_IS_PRODUCTION === 'true',
  },
  /** The owner's own merchant QR text, as issued by the bank. Empty or damaged: institutional invoices cannot be issued. */
  qrisPayload: process.env.QRIS_PAYLOAD || '',
  tokenToIdr: Number(process.env.TOKEN_TO_IDR) || 1000,
  aiConsultPnc: Number(process.env.AI_CONSULT_PNC) || 49,
  creatorSubPnc: Number(process.env.CREATOR_SUB_PNC) || 100, // monthly creator subscription
  creatorSubAdminPnc: Number(process.env.CREATOR_SUB_ADMIN_PNC) || 25, // platform cut
  vapid: {
    publicKey: process.env.VAPID_PUBLIC_KEY || '',
    privateKey: process.env.VAPID_PRIVATE_KEY || '',
    subject: process.env.VAPID_SUBJECT || 'mailto:admin@panaceamed.id',
  },
  emailFrom: process.env.EMAIL_FROM || 'Panaceamed.id <onboarding@resend.dev>',
  // Render is the public backend/control plane. Heavy genomic jobs can be
  // delegated to a private worker without exposing worker credentials to the
  // browser. Empty worker URL means "unavailable", never simulated success.
  genomics: {
    workerUrl: (process.env.GENOMICS_WORKER_URL || '').replace(/\/+$/, ''),
    workerToken: process.env.GENOMICS_WORKER_TOKEN || '',
    provider: process.env.GENOMICS_WORKER_PROVIDER || 'render-worker',
    timeoutMs: Number.isFinite(genomicsTimeout)
      ? Math.max(5_000, Math.min(120_000, genomicsTimeout))
      : 30_000,
  },
  // ICD-11 WHO. Gratis, tapi lewat OAuth2 client credentials yang perlu
  // didaftarkan sekali di https://icd.who.int/icdapi. Kalau kosong, pencarian
  // diagnosis jatuh ke ICD-10-CM (NLM, tanpa kunci) dan layarnya berkata
  // demikian — lihat server/src/domains/medical-reference/icd11.ts.
  whoIcd: {
    clientId: process.env.WHO_ICD_CLIENT_ID || '',
    clientSecret: process.env.WHO_ICD_CLIENT_SECRET || '',
  },
  // Official foundation-model runtime boundaries (CellGemma, AlphaGenome 2, MedGemma 2).
  // Empty URLs/keys fail closed (HTTP 503 provider_not_configured) — never simulated inference.
  scientificModels: {
    cellgemmaUrl: (process.env.CELLGEMMA_ENDPOINT_URL || '').replace(/\/+$/, ''),
    cellgemmaToken: process.env.CELLGEMMA_API_TOKEN || '',
    alphagenomeUrl: (process.env.ALPHAGENOME_ENDPOINT_URL || '').replace(/\/+$/, ''),
    alphagenomeApiKey: process.env.ALPHAGENOME_API_KEY || '',
    alphagenomeCommercialAuthorized: process.env.ALPHAGENOME_COMMERCIAL_AUTHORIZED === 'true',
    alphagenomeCommercialContractRef: (process.env.ALPHAGENOME_COMMERCIAL_CONTRACT_REF || '').trim(),
    medgemmaUrl: (process.env.MEDGEMMA2_ENDPOINT_URL || '').replace(/\/+$/, ''),
    medgemmaApiKey: process.env.MEDGEMMA2_API_KEY || '',
    medgemmaVariant: (process.env.MEDGEMMA2_VARIANT === '26b_moe' ? '26b_moe' : 'e4b') as 'e4b' | '26b_moe',
    allowedProviderHosts: (process.env.SCIENTIFIC_MODELS_ALLOWED_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
    allowLocalLoopback: process.env.NODE_ENV === 'test' || process.env.PANACEA_ALLOW_LOCAL_MODEL_LOOPBACK === '1',
    maxRequestBytes: 64 * 1024,
    maxResponseBytes: 2 * 1024 * 1024,
    timeoutMs: Math.max(5_000, Math.min(120_000, Number(process.env.SCIENTIFIC_MODELS_TIMEOUT_MS) || 30_000)),
  },
}

// Feature is "live" only when its credentials are present; otherwise mock mode.
export const features = {
  googleLive: Boolean(config.googleClientId),
  paymentsLive: Boolean(config.midtrans.serverKey),
  aiLive: Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENROUTER_API_KEY),
  pushLive: Boolean(config.vapid.publicKey && config.vapid.privateKey),
  emailLive: Boolean(process.env.RESEND_API_KEY),
  payoutLive: Boolean(process.env.IRIS_API_KEY || process.env.IRIS_CREATOR_KEY),
  icd11Live: Boolean(process.env.WHO_ICD_CLIENT_ID && process.env.WHO_ICD_CLIENT_SECRET),
  genomicsComputeLive: Boolean(config.genomics.workerUrl),
}
