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

export async function auth(
  req: Request,
  env: Env,
  action: string,
  body?: { credential?: unknown; claim?: boolean },
) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  const configured = clientId && /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)
  if (action === 'session' && req.method === 'GET') {
    const user = await session(req, env)
    if (user) return json({ user })
    if (!configured) return json({ user: null, clientId: null })
    const previous = await legacyOwner(req)
    const hasLegacy =
      !!previous &&
      !!(await env.DB.prepare('SELECT 1 FROM forms WHERE owner=? LIMIT 1').bind(previous).first())
    const current = read(req, 'nonce')
    const nonce = current && /^[a-f0-9-]{36}$/.test(current) ? current : crypto.randomUUID()
    const result = json({ user: null, clientId, nonce, hasLegacy })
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

  const token = crypto.randomUUID()
  const db = env.DB
  const ops = [
    db.prepare('DELETE FROM creator_sessions WHERE expires<=?').bind(Date.now()),
    db
      .prepare('INSERT INTO creator_sessions(id,owner,email,name,challenge,expires) VALUES(?,?,?,?,?,?)')
      .bind(
        await digest(token),
        profile.id,
        profile.email,
        profile.name,
        nonce,
        Date.now() + lifetime * 1000,
      ),
  ]
  if (oldSession)
    ops.push(db.prepare('DELETE FROM creator_sessions WHERE id=?').bind(await digest(oldSession)))
  const previous = body.claim === true ? await legacyOwner(req) : null
  if (previous) ops.push(db.prepare('UPDATE forms SET owner=? WHERE owner=?').bind(profile.id, previous))
  await db.batch(ops)
  const result = json({ user: profile })
  cookie(result, req, 'session', token, lifetime)
  cookie(result, req, 'nonce', '', 0)
  if (previous) cookie(result, req, 'owner', '', 0)
  return result
}
