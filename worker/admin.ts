import { json, session } from './auth.ts'
import type { Env } from './index.ts'

const defaultAdmins = ['hq@r4335.my', 'business@r4335.my', 'contact@r4335.my']

function admins(env: Env) {
  const configured = (env as Env & { ADMIN_EMAILS?: string }).ADMIN_EMAILS
  const list = configured
    ? configured.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean)
    : defaultAdmins
  return new Set(list)
}

const mask = (value: unknown) =>
  typeof value === 'string' && value.length > 10 ? value.slice(0, 6) + '…' + value.slice(-4) : value

export async function handleAdmin(req: Request, env: Env, url: URL) {
  if (url.pathname !== '/api/admin/records') return json({ error: 'Not found.' }, 404)
  if (req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405)
  const user = await session(req, env)
  if (!user) return json({ error: 'Sign in first, then open this page again.' }, 401)
  if (!admins(env).has(user.email.toLowerCase()))
    return json({ error: 'This account is not an admin.' }, 403)

  const db = env.DB
  const [forms, answers, sessions, codes, counts] = await Promise.all([
    db
      .prepare(
        `SELECT slug, owner, form, channels, open, published, updated,
          (SELECT count(*) FROM answers a WHERE a.slug=f.slug) AS responses
         FROM forms f ORDER BY updated DESC LIMIT 200`,
      )
      .all(),
    db
      .prepare('SELECT id, slug, created, entries, deliveries FROM answers ORDER BY created DESC LIMIT 500')
      .all(),
    db
      .prepare('SELECT id, owner, email, name, expires FROM creator_sessions ORDER BY expires DESC LIMIT 200')
      .all(),
    db
      .prepare('SELECT email, expires, attempts, created FROM email_codes ORDER BY created DESC LIMIT 100')
      .all()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT (SELECT count(*) FROM forms) AS forms,
                (SELECT count(*) FROM answers) AS answers,
                (SELECT count(*) FROM creator_sessions WHERE expires > ?) AS sessions,
                (SELECT count(DISTINCT owner) FROM forms) AS owners`,
      )
      .bind(Date.now())
      .first(),
  ])

  return json({
    admin: user.email,
    counts,
    forms: forms.results.map((row: Record<string, unknown>) => ({
      ...row,
      owner: mask(row.owner),
      form: safeParse(row.form),
      channels: safeParse(row.channels),
    })),
    answers: answers.results.map((row: Record<string, unknown>) => ({
      ...row,
      entries: safeParse(row.entries),
      deliveries: safeParse(row.deliveries),
    })),
    sessions: sessions.results.map((row: Record<string, unknown>) => ({
      ...row,
      id: mask(row.id),
      owner: mask(row.owner),
    })),
    emailCodes: codes.results,
  })
}

function safeParse(value: unknown) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}
