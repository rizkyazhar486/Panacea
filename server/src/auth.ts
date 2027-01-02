import { allowsVisualWrite } from './domains/identity/visualSeat.js'
import type { Request, Response, NextFunction } from 'express'
import type { IncomingMessage } from 'node:http'
import jwt from 'jsonwebtoken'
import { createHash, randomUUID } from 'node:crypto'
import { OAuth2Client } from 'google-auth-library'
import { config, features } from './config.js'
import { cabutToken, tokenDicabut, upsertUser, getUser, getUserByEmail, getSettings, type Role, type User } from './store.js'
import { sendWelcome } from './domains/identity/email.js'
import { effectiveRoleForRequest, isVerifiedDoctor, roleForLogin } from './domains/identity/accessControl.js'

const googleClient = new OAuth2Client(config.googleClientId)
const COOKIE = 'pmd_session'
export const SESSION_COOKIE_NAME = COOKIE
// Algoritme token dipatok: verifikasi tidak pernah menerima alg lain dari header token.
const JWT_ALG = 'HS256' as const
const SESSION_COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: config.cookieSecure ? 'none' : 'lax',
  path: '/',
} as const

function issueToken(userId: string): string {
  return jwt.sign({ uid: userId }, config.jwtSecret, { algorithm: JWT_ALG, expiresIn: '7d', jwtid: randomUUID() }) // jti: tiap sesi unik, agar dapat dicabut satu per satu
}

export function setSession(res: Response, userId: string): string {
  const token = issueToken(userId)
  res.cookie(COOKIE, token, {
    ...SESSION_COOKIE_ATTRIBUTES,
    maxAge: 7 * 24 * 3600 * 1000,
  })
  return token
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, SESSION_COOKIE_ATTRIBUTES)
}

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

/** Logout sungguhan: token (bearer atau cookie) dicabut di server, bukan hanya cookie dihapus di klien. */
export function revokeSessionToken(req: Request, sekarang = new Date()): boolean {
  const auth = req.headers.authorization
  const token = (auth?.startsWith('Bearer ') ? auth.slice(7) : undefined) || req.cookies?.[COOKIE]
  if (!token) return false
  try {
    const { exp } = jwt.verify(token, config.jwtSecret, { algorithms: [JWT_ALG] }) as { exp: number }
    cabutToken(hashToken(token), new Date(exp * 1000).toISOString(), sekarang)
    return true
  } catch { return false } // token tidak sah/kedaluwarsa: tidak ada yang perlu dicabut
}

function userFromToken(token: string | undefined): User | undefined {
  if (!token) return undefined
  if (tokenDicabut(hashToken(token))) return undefined
  try {
    const { uid } = jwt.verify(token, config.jwtSecret, { algorithms: [JWT_ALG] }) as { uid: string }
    return getUser(uid)
  } catch {
    return undefined
  }
}

export function currentUser(req: Request): User | undefined {
  const auth = req.headers.authorization
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined
  return userFromToken(bearer || req.cookies?.[COOKIE])
}

export function currentUserFromWebSocketRequest(req: IncomingMessage): User | undefined {
  const auth = req.headers.authorization
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7) : undefined
  const cookieToken = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1)

  const user = userFromToken(bearer || cookieToken)
  if (!user) return undefined
  const effectiveRole = effectiveRoleForRequest(
    user,
    getSettings(user.id),
    config.ownerEmail,
    false,
  )
  return effectiveRole === user.role ? user : { ...user, role: effectiveRole }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const u = currentUser(req)
  if (!u) return res.status(401).json({ error: 'unauthorized' })

  const allowOnboardingRole = req.method === 'POST' && req.path === '/api/applications'
  const effectiveRole = effectiveRoleForRequest(
    u,
    getSettings(u.id),
    config.ownerEmail,
    allowOnboardingRole,
  )
  if (!allowsVisualWrite(req.method, req.route?.path, u.id, effectiveRole, process.env, Date.now())) {
    return res.status(403).json({ error: 'visual_seat_required' })
  }
  const effectiveUser = effectiveRole === u.role ? u : { ...u, role: effectiveRole }
  ;(req as Request & { user: User }).user = effectiveUser
  next()
}

/** Use after requireAuth, for an act that only a verified doctor may do. */
export function requireVerifiedDoctor(req: Request, res: Response, next: NextFunction) {
  const { id } = (req as Request & { user: User }).user
  if (!isVerifiedDoctor(getUser(id), getSettings(id))) return res.status(403).json({ error: 'verified_doctor_required' })
  next()
}

export const devLoginEnabled = process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_LOGIN === 'true'

export async function googleLogin(req: Request, res: Response) {
  const { credential, role } = req.body as { credential?: string; role?: Role }
  if (!features.googleLive) {
    return res.status(400).json({ error: 'google_not_configured', hint: 'Set GOOGLE_CLIENT_ID or use an enabled development login only in local development.' })
  }
  if (!credential) return res.status(400).json({ error: 'missing_credential' })
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: config.googleClientId })
    const payload = ticket.getPayload()
    if (!payload?.email || payload.email_verified !== true) return res.status(401).json({ error: 'invalid_token' })

    const email = payload.email.trim().toLowerCase()
    const existing = getUserByEmail(email)
    const isNew = !existing
    const user = upsertUser(
      email,
      payload.name || existing?.name || email,
      roleForLogin(existing, role),
      payload.picture,
    )
    if (isNew) sendWelcome(user.email, user.name, user.role).catch(() => {})
    const token = setSession(res, user.id)
    res.json({ user, token, live: true })
  } catch {
    res.status(401).json({ error: 'verification_failed' })
  }
}

export function devLogin(req: Request, res: Response) {
  if (!devLoginEnabled) return res.status(404).json({ error: 'dev_login_disabled' })

  const { email, name, role } = req.body as { email?: string; name?: string; role?: Role }
  const normalizedEmail = String(email || '').trim().toLowerCase()
  if (!normalizedEmail) return res.status(400).json({ error: 'missing_email' })

  const existing = getUserByEmail(normalizedEmail)
  const isNew = !existing
  const user = upsertUser(
    normalizedEmail,
    String(name || '').trim() || existing?.name || normalizedEmail,
    roleForLogin(existing, role),
  )
  if (isNew) sendWelcome(user.email, user.name, user.role).catch(() => {})
  const token = setSession(res, user.id)
  res.json({ user, token, live: false })
}
