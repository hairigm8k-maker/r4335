import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Env } from './index.ts'
import { Invalid, type Profile } from '../src/forms/model.ts'

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const lifetime = 7 * 24 * 60 * 60

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

function nameFor(req: Request, key: string) {
  return (req.url.startsWith('https:') ? '__Host-' : '') + 'form_' + key
}

function read(req: Request, key: string) {
  const prefix = nameFor(req, key) + '='
  return req.headers
    .get('Cookie')
    ?.split(/;\s*/)
    .find((x) => x.startsWith(prefix))
    ?.slice(prefix.length)
}

function cookie(res: Response, req: Request, key: string, value: string, maxAge: number) {
  res.headers.append(
    'Set-Cookie',
    nameFor(req, key) +
      '=' +
      value +
      '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
      maxAge +
      (req.url.startsWith('https:') ? '; Secure' : ''),
  )
}

async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
}

async function legacyOwner(req: Request) {
  const value = read(req, 'owner')
  return value && /^[a-f0-9-]{36}$/.test(value) ? digest(value) : null
}

export async function session(req: Request, env: Env): Promise<Profile | null> {
  const token = read(req, 'session')
  if (!token || !/^[a-f0-9-]{36}$/.test(token)) return null
  return env.DB.prepare('SELECT owner AS id, name, email FROM creator_sessions WHERE id=? AND expires>?')
    .bind(await digest(token), Date.now())
    .first<Profile>()
}

export async function verifyIdentity(idToken: string, clientId: string, nonce: string) {
  const { payload } = await jwtVerify(idToken, googleKeys, {
    algorithms: ['RS256'],
    audience: clientId,
    issuer: ['accounts.google.com', 'https://accounts.google.com'],
    maxTokenAge: '10m',
    requiredClaims: ['sub', 'exp', 'iat', 'email', 'nonce'],
  })
  if (
    !payload.sub ||
    typeof payload.email !== 'string' ||
    payload.email_verified !== true ||
    payload.nonce !== nonce ||
    (payload.azp !== undefined && payload.azp !== clientId)
  ) {
    throw new Invalid('Google could not verify this sign-in.')
  }
  return {
    id: 'google:' + (await digest(payload.sub)),
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name.slice(0, 120) : payload.email.split('@')[0],
  }
}

const codeLifetime = 10 * 60 * 1000
const resendCooldown = 60 * 1000

function validEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const email = value.trim()
  if (email.length < 5 || email.length > 254) return false
  if (/[\u0000-\u001f\u007f\s<>()[\]\\,;:"]/.test(email)) return false
  const at = email.indexOf('@')
  if (at < 1 || at > 64 || at !== email.lastIndexOf('@')) return false
  const local = email.slice(0, at)
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false
  const labels = email.slice(at + 1).split('.')
  return (
    labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) &&
    labels[labels.length - 1].length >= 2
  )
}

async function codeHash(env: Env, email: string, code: string) {
  return digest(email + ':' + code + ':' + env.FORMS_KEY)
}

async function ensureCodeTable(env: Env) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS email_codes (email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)',
  ).run()
}

async function startSession(
  req: Request,
  env: Env,
  profile: Profile,
  challenge: string,
  claim: boolean,
  oldSession?: string,
) {
  const token = crypto.randomUUID()
  const db = env.DB
  const ops = [
    db.prepare('DELETE FROM creator_sessions WHERE expires<=?').bind(Date.now()),
    db
      .prepare('INSERT INTO creator_sessions(id,owner,email,name,challenge,expires) VALUES(?,?,?,?,?,?)')
      .bind(await digest(token), profile.id, profile.email, profile.name, challenge, Date.now() + lifetime * 1000),
  ]
  if (oldSession) ops.push(db.prepare('DELETE FROM creator_sessions WHERE id=?').bind(await digest(oldSession)))
  const previous = claim ? await legacyOwner(req) : null
  if (previous) ops.push(db.prepare('UPDATE forms SET owner=? WHERE owner=?').bind(profile.id, previous))
  await db.batch(ops)
  const result = json({ user: profile })
  cookie(result, req, 'session', token, lifetime)
  cookie(result, req, 'nonce', '', 0)
  if (previous) cookie(result, req, 'owner', '', 0)
  return result
}

async function requestEmailCode(env: Env, body?: { email?: unknown }) {
  if (!validEmail(body?.email)) return json({ error: 'Please enter a valid email address.' }, 400)
  const email = body.email.trim().toLowerCase()
  if (!env.RESEND_API_KEY)
    return json({ error: 'Email sign-in is temporarily unavailable. Please use Google sign-in.' }, 503)
  await ensureCodeTable(env)
  const existing = await env.DB.prepare('SELECT created FROM email_codes WHERE email=?')
    .bind(email)
    .first<{ created: number }>()
  if (existing && Date.now() - existing.created < resendCooldown)
    return json({ error: 'Please wait a minute before requesting another code.' }, 429)
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0')
  await env.DB.prepare(
    'INSERT INTO email_codes(email,code_hash,expires,attempts,created) VALUES(?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET code_hash=excluded.code_hash, expires=excluded.expires, attempts=0, created=excluded.created',
  )
    .bind(email, await codeHash(env, email, code), Date.now() + codeLifetime, 0, Date.now())
    .run()
  const from = env.NOTIFY_FROM || 'R4335.my <noreply@r4335.my>'
  try {
    const delivery = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: code + ' is your R4335 Forms sign-in code',
        text:
          'Your R4335 Forms sign-in code is ' + code + '.\n\n' +
          'It expires in 10 minutes. If you did not request this code, you can ignore this email.',
        html:
          '<p>Your R4335 Forms sign-in code is:</p>' +
          '<p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:16px 0">' + code + '</p>' +
          '<p>It expires in 10 minutes. If you did not request this code, you can ignore this email.</p>',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    if (!delivery.ok) throw new Error('resend ' + delivery.status)
  } catch {
    await env.DB.prepare('DELETE FROM email_codes WHERE email=?').bind(email).run()
    return json({ error: 'Could not send the code right now. Please try again.' }, 502)
  }
  return json({ ok: true })
}

async function verifyEmailCode(
  req: Request,
  env: Env,
  body?: { email?: unknown; code?: unknown; claim?: boolean },
  oldSession?: string,
) {
  if (!validEmail(body?.email) || typeof body?.code !== 'string' || !/^\d{6}$/.test(body.code.trim()))
    return json({ error: 'Enter the 6-digit code from your email.' }, 400)
  const email = body.email.trim().toLowerCase()
  await ensureCodeTable(env)
  const row = await env.DB.prepare('SELECT code_hash, expires, attempts FROM email_codes WHERE email=?')
    .bind(email)
    .first<{ code_hash: string; expires: number; attempts: number }>()
  if (!row || row.expires <= Date.now())
    return json({ error: 'That code has expired. Request a new one.' }, 401)
  if (row.attempts >= 5) {
    await env.DB.prepare('DELETE FROM email_codes WHERE email=?').bind(email).run()
    return json({ error: 'Too many incorrect attempts. Request a new code.' }, 429)
  }
  if ((await codeHash(env, email, body.code.trim())) !== row.code_hash) {
    await env.DB.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE email=?').bind(email).run()
    return json({ error: 'That code is not correct. Check your email and try again.' }, 401)
  }
  await env.DB.prepare('DELETE FROM email_codes WHERE email=?').bind(email).run()
  const profile: Profile = {
    id: 'email:' + (await digest(email)),
    email,
    name: email.split('@')[0],
  }
  return startSession(req, env, profile, 'email:' + (await digest(email + ':' + Date.now())), body.claim === true, oldSession)
}

export async function auth(
  req: Request,
  env: Env,
  action: string,
  body?: { credential?: unknown; claim?: boolean; email?: unknown; code?: unknown },
) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const configured = clientId && /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)
  if (action === 'session' && req.method === 'GET') {
    const user = await session(req, env)
    if (user) return json({ user })
    const previous = await legacyOwner(req)
    const hasLegacy =
      !!previous &&
      !!(await env.DB.prepare('SELECT 1 FROM forms WHERE owner=? LIMIT 1').bind(previous).first())
    const current = read(req, 'nonce')
    const nonce = current && /^[a-f0-9-]{36}$/.test(current) ? current : crypto.randomUUID()
    const result = json({ user: null, clientId: configured ? clientId : null, nonce, hasLegacy })
    cookie(result, req, 'nonce', nonce, 600)
    return result
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  const oldSession = read(req, 'session')
  if (action === 'logout') {
    if (oldSession)
      await env.DB.prepare('DELETE FROM creator_sessions WHERE id=?')
        .bind(await digest(oldSession))
        .run()
    const result = json({ ok: true })
    cookie(result, req, 'session', '', 0)
    cookie(result, req, 'nonce', '', 0)
    return result
  }
  if (action === 'email/request') return requestEmailCode(env, body)
  if (action === 'email/verify') return verifyEmailCode(req, env, body, oldSession)
  if (action !== 'google') return json({ error: 'Unknown action.' }, 404)
  if (!clientId || !configured) return json({ error: 'Google sign-in is not configured.' }, 503)
  const nonce = read(req, 'nonce')
  if (!nonce || typeof body?.credential !== 'string' || body.credential.length > 8192) {
    return json({ error: 'Your sign-in expired. Reload this page and try again.' }, 401)
  }
  let profile: Profile
  try {
    profile = await verifyIdentity(body.credential, clientId, nonce)
  } catch {
    return json({ error: 'Google sign-in could not be verified. Refresh and try again.' }, 401)
  }

  return startSession(req, env, profile, nonce, body.claim === true, oldSession)
}
