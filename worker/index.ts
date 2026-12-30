import {
  Invalid,
  check,
  slugify,
  validateAnswers,
  validateForm,
  type Answer,
  type Channel,
  type FormSpec,
} from '../src/forms/model.ts'
import { dispatch, saveDestinations } from './destinations.ts'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  FORMS_KEY: string
  FORM_LIMIT: RateLimit
}

interface Row {
  slug: string
  owner: string
  form: string
  channels: string
  destinations: string | null
  open: number
}

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  })
}
const missing = () => json({ error: 'Form not found.' }, 404)

async function parseBody(req: Request) {
  const reader = req.body?.getReader()
  check(reader && req.headers.get('Content-Type')?.split(';')[0] === 'application/json', 'Send JSON data.')
  const bytes = new Uint8Array(64000)
  let count = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (count + value.length > bytes.length) {
      await reader.cancel()
      throw new Invalid('Please shorten your form or answers.')
    }
    bytes.set(value, count)
    count += value.length
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0, count)))
  } catch {
    throw new Invalid('Invalid request.')
  }
}

async function api(req: Request, env: Env, ctx: ExecutionContext, url: URL) {
  const match = /^\/api\/forms(?:\/([a-z0-9-]{1,48})(?:\/(answers|status))?)?$/.exec(url.pathname)
  if (!match) return missing()
  const [, slug, action] = match
  const db = env.DB
  const method = req.method
  if (method !== 'GET') {
    if (req.headers.get('Origin') !== url.origin)
      return json({ error: 'Open the form on its own site.' }, 403)
    const ip = req.headers.get('CF-Connecting-IP') || 'local'
    const allowed = await env.FORM_LIMIT.limit({ key: (action === 'answers' ? 'submit:' : 'manage:') + ip })
    if (!allowed.success) return json({ error: 'Too many requests. Try again in a minute.' }, 429)
  }
  const secure = url.protocol === 'https:'
  const cookieName = secure ? '__Host-form_owner' : 'form_owner'
  const token = req.headers
    .get('Cookie')
    ?.split('; ')
    .find((x) => x.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1)
  const known = token && /^[a-f0-9-]{36}$/.test(token)
  const key = known ? token : crypto.randomUUID()
  const owner = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))),
    (n) => n.toString(16).padStart(2, '0'),
  ).join('')
  if (!slug && method === 'GET') {
    const { results } = await db
      .prepare(
        `SELECT slug,form,open,channels,(SELECT count(*) FROM answers a WHERE a.slug=f.slug) AS count
      FROM forms f WHERE owner=? ORDER BY updated DESC`,
      )
      .bind(owner)
      .all<Row & { count: number }>()
    const forms = results.map((row) => ({
      ...row,
      open: !!row.open,
      form: JSON.parse(row.form),
      channels: JSON.parse(row.channels),
    }))
    const cookie =
      cookieName +
      '=' +
      key +
      '; Max-Age=31536000; Path=/; HttpOnly; SameSite=Strict' +
      (secure ? '; Secure' : '')
    return json(forms, 200, { 'Set-Cookie': cookie })
  }

  const row = slug ? await db.prepare('SELECT * FROM forms WHERE slug=?').bind(slug).first<Row>() : null
  if (slug && !row) return missing()
  if (row && !action && method === 'GET') {
    if (!row.open) return json({ error: 'This form is closed.' }, 410)
    return json({ form: JSON.parse(row.form), open: true, channels: JSON.parse(row.channels) })
  }
  if (row && action === 'answers' && method === 'POST') {
    if (!row.open) return json({ error: 'This form is closed.' }, 410)
    const data = await parseBody(req)
    check(data && !data.company_site, 'Please reload the form.')
    const spec: FormSpec = JSON.parse(row.form)
    const answer: Answer = {
      id: crypto.randomUUID(),
      created: Date.now(),
      entries: validateAnswers(spec, data.values),
      deliveries: {},
    }
    for (const channel of JSON.parse(row.channels) as Channel[]) answer.deliveries[channel] = 'Pending'
    const result = await db
      .prepare(
        `INSERT INTO answers(id,slug,created,entries,deliveries)
      SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM answers WHERE slug=?)<200
      AND EXISTS (SELECT 1 FROM forms WHERE slug=? AND open=1 AND form=?)`,
      )
      .bind(
        answer.id,
        slug,
        answer.created,
        JSON.stringify(answer.entries),
        JSON.stringify(answer.deliveries),
        slug,
        slug,
        row.form,
      )
      .run()
    if (!result.meta.changes)
      return json({ error: 'This form has changed or reached its response limit.' }, 409)
    if (row.destinations)
      ctx.waitUntil(dispatch(db, slug, spec.title, row.destinations, env.FORMS_KEY, answer))
    return json({ ok: true }, 201)
  }
  if (!known) return json({ error: 'Enable cookies and reload the editor to manage your forms.' }, 403)
  if (row && row.owner !== owner) return missing()
  if (action === 'answers' && method === 'GET') {
    const { results } = await db
      .prepare('SELECT id,created,entries,deliveries FROM answers WHERE slug=? ORDER BY created DESC')
      .bind(slug)
      .all<{ id: string; created: number; entries: string; deliveries: string }>()
    return json(
      results.map((a) => ({ ...a, entries: JSON.parse(a.entries), deliveries: JSON.parse(a.deliveries) })),
    )
  }
  if (row && !action && method === 'DELETE') {
    await db.prepare('DELETE FROM forms WHERE slug=? AND owner=?').bind(slug, owner).run()
    return json({ ok: true })
  }
  if (method !== 'POST' || action === 'answers') return json({ error: 'Method not allowed.' }, 405)
  const data = await parseBody(req)
  if (action === 'status') {
    check(typeof data?.open === 'boolean', 'Choose whether the form is open.')
    await db
      .prepare('UPDATE forms SET open=? WHERE slug=? AND owner=?')
      .bind(Number(data.open), slug, owner)
      .run()
    return json({ ok: true })
  }
  const form = validateForm(data?.form)
  const name = slug || data.slug
  check(
    typeof name === 'string' &&
      name.length >= 3 &&
      slugify(name) === name &&
      ![
        'api',
        'forms',
        'assets',
        'admin',
        'login',
        'signup',
        'account',
        'support',
        'security',
        'payment',
        'billing',
        'reset',
        'www',
        'mail',
        'google',
        'telegram',
        'password',
      ].includes(name),
    'Choose a different name with 3–40 lowercase letters, numbers or hyphens.',
  )
  const changes = data.changes ?? {}
  const { enabled, encoded } = await saveDestinations(
    changes,
    row?.destinations ?? null,
    env.FORMS_KEY,
    name,
  )
  const args = [JSON.stringify(form), encoded, JSON.stringify(enabled), Date.now(), name, owner]
  if (row) {
    await db
      .prepare('UPDATE forms SET form=?, destinations=?, channels=?, updated=? WHERE slug=? AND owner=?')
      .bind(...args)
      .run()
  } else {
    const result = await db
      .prepare(
        `INSERT INTO forms(form,destinations,channels,updated,slug,owner)
      SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM forms WHERE owner=?) < 20 ON CONFLICT(slug) DO NOTHING`,
      )
      .bind(...args, owner)
      .run()
    if (!result.meta.changes)
      return json(
        { error: 'Name already taken or 20-form limit reached. Try another name or remove an old form.' },
        409,
      )
  }
  return json({ slug: name, channels: enabled }, row ? 200 : 201)
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    const { hostname, pathname } = url
    const share = hostname === 'forms.r4335.my'
    const alias = hostname.match(/^f-([a-z0-9-]{3,40})\.r4335\.my$/)?.[1]
    if (hostname.endsWith('r4335.my') && url.protocol === 'http:') {
      url.protocol = 'https:'
      return Response.redirect(url.href, 308)
    }
    if ((share && pathname === '/') ||
        ((share || hostname === 'www.r4335.my') && (pathname === '/forms' || pathname === '/forms/')))
      return Response.redirect('https://r4335.my/forms/', 302)
    // Only explicitly attached form domains reach this Worker. Never provision
    // arbitrary DNS records or grant the application access to the zone.
    if (alias && pathname === '/')
      return Response.redirect('https://forms.r4335.my/' + alias + url.search, 302)
    if (pathname.startsWith('/api/forms')) {
      try {
        return await api(req, env, ctx, url)
      } catch (err) {
        if (err instanceof Invalid) return json({ error: err.message }, 400)
        return json({ error: 'Could not process the request. Please try again.' }, 500)
      }
    }
    const publicPath =
      /^\/forms\/[a-z0-9-]{3,40}\/?$/.test(pathname) || (share && /^\/[a-z0-9-]{3,40}\/?$/.test(pathname))
    if (publicPath || pathname === '/forms/' || pathname === '/forms') {
      const html = await env.ASSETS.fetch(new URL('/forms/', url))
      const headers = new Headers(html.headers)
      headers.set(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      )
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      headers.set('Referrer-Policy', 'no-referrer')
      return new Response(html.body, { status: html.status, headers })
    }
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
