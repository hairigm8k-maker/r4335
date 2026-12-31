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
import { auth, session, json } from './auth.ts'
import { dispatch, saveDestinations } from './destinations.ts'
import { handleNotify, type NotifyEnv } from './notify.ts'
import { handleAdmin } from './admin.ts'

export interface Env extends NotifyEnv {
  DB: D1Database
  ASSETS: Fetcher
  GOOGLE_CLIENT_ID?: string
  FORMS_KEY: string
}

interface Row {
  slug: string
  owner: string
  form: string
  channels: string
  destinations: string | null
  open: number
  published: number
  updated: number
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
  const match = /^\/api\/forms(?:\/([a-z0-9-]{1,48})(?:\/(answers|status|connections))?)?$/.exec(
    url.pathname,
  )
  const account = /^\/api\/forms\/auth\/(session|google|logout|email\/request|email\/verify)$/.exec(url.pathname)
  if (!match && !account) return missing()
  const [, slug, action] = match ?? []
  const db = env.DB
  const method = req.method
  if (method !== 'GET') {
    if (req.headers.get('Origin') !== url.origin)
      return json({ error: 'Open the form on its own site.' }, 403)
    const ip = req.headers.get('CF-Connecting-IP') || 'local'
    const allowed = await env.FORM_LIMIT.limit({ key: (action === 'answers' ? 'submit:' : 'manage:') + ip })
    if (!allowed.success) return json({ error: 'Too many requests. Try again in a minute.' }, 429)
  }
  const creatorHost = ['r4335.my', 'localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (account) {
    if (!creatorHost) return missing()
    const body = method === 'POST' && account[1] !== 'logout' ? await parseBody(req) : undefined
    return auth(req, env, account[1], body)
  }
  const publicRead = !!slug && !action && method === 'GET'
  const submit = action === 'answers' && method === 'POST'
  const user = creatorHost && !publicRead && !submit ? await session(req, env) : null
  if (!publicRead && !submit && !user) return json({ error: 'Sign in to manage forms.' }, 401)
  if (user && req.headers.get('X-Forms-Account') !== user.id)
    return json({ error: 'Your account changed. Please reload.' }, 401)
  const owner = user?.id
  if (!slug && method === 'GET') {
    const { results } = await db
      .prepare(
        `SELECT slug,form,open,published,channels,(SELECT count(*) FROM answers a WHERE a.slug=f.slug) AS count
      FROM forms f WHERE owner=? ORDER BY updated DESC`,
      )
      .bind(owner)
      .all<Row & { count: number }>()
    const forms = results.map((row) => ({
      ...row,
      open: !!row.open,
      published: !!row.published,
      form: JSON.parse(row.form),
      channels: JSON.parse(row.channels),
    }))
    return json(forms)
  }

  const row = slug ? await db.prepare('SELECT * FROM forms WHERE slug=?').bind(slug).first<Row>() : null
  if (slug && (!row || (!row.published && (publicRead || submit)))) return missing()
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
  if (row && row.owner !== owner) return missing()
  if (!owner) return missing()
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
    check(row?.published, 'Publish the form first.')
    check(typeof data?.open === 'boolean', 'Choose whether the form is open.')
    await db
      .prepare('UPDATE forms SET open=? WHERE slug=? AND owner=?')
      .bind(Number(data.open), slug, owner)
      .run()
    return json({ ok: true })
  }
  if (row && action === 'connections') {
    check(data?.changes && Object.keys(data.changes).length === 1, 'Save one connection at a time.')
    const { enabled, encoded } = await saveDestinations(data.changes, row.destinations, env.FORMS_KEY, slug)
    const result = await db
      .prepare(
        'UPDATE forms SET destinations=?,channels=?,updated=? WHERE slug=? AND owner=? AND updated=?',
      )
      .bind(encoded, JSON.stringify(enabled), Date.now(), slug, owner, row.updated)
      .run()
    if (!result.meta.changes)
      return json({ error: 'This form changed in another tab. Reload before saving.' }, 409)
    return json({ channels: enabled })
  }
  const draft = data?.draft === true
  check(!draft || !row?.published, 'A published form cannot be changed back to a draft.')
  const form = validateForm(data?.form, draft)
  const name = row?.published ? slug : draft ? slug || crypto.randomUUID() : data.slug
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
    row?.slug ?? name,
    name,
  )
  const args = [JSON.stringify(form), encoded, JSON.stringify(enabled), Date.now(), name, owner]
  const published = draft ? 0 : 1
  const open = row?.published ? row.open : published
  if (row) {
    const result = await db
      .prepare(
        'UPDATE OR IGNORE forms SET form=?, destinations=?, channels=?, updated=?, slug=?, published=?, open=? WHERE slug=? AND owner=? AND updated=?',
      )
      .bind(...args.slice(0, 5), published, open, slug, owner, row.updated)
      .run()
    if (!result.meta.changes)
      return json({ error: 'Link name unavailable or this form was changed elsewhere.' }, 409)
  } else {
    const result = await db
      .prepare(
        'INSERT INTO forms(form,destinations,channels,updated,slug,owner,published,open) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM forms WHERE owner=?) < 20 ON CONFLICT(slug) DO NOTHING',
      )
      .bind(...args, published, open, owner)
      .run()
    if (!result.meta.changes)
      return json(
        { error: 'Name already taken or 20-form limit reached. Try another name or remove an old form.' },
        409,
      )
  }
  return json({ slug: name, channels: enabled, open: !!open, published: !!published }, row ? 200 : 201)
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
    if (
      (share && pathname === '/') ||
      ((share || hostname === 'www.r4335.my') && (pathname === '/forms' || pathname === '/forms/'))
    )
      return Response.redirect('https://r4335.my/forms/', 302)
    // Only explicitly attached form domains reach this Worker. Never provision
    // arbitrary DNS records or grant the application access to the zone.
    if (alias && pathname === '/')
      return Response.redirect('https://forms.r4335.my/' + alias + url.search, 302)
    if (pathname.startsWith('/api/admin/')) {
      if (share || alias) return json({ error: 'Not found.' }, 404)
      return handleAdmin(req, env, url)
    }
    if (pathname === '/api/notify') {
      if (share || alias) return json({ error: 'Not found.' }, 404)
      return handleNotify(req, env, url)
    }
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
      const google = publicPath ? '' : ' https://accounts.google.com/gsi/'
      headers.set(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "img-src 'self' data:",
          "style-src 'self' 'unsafe-inline'" + google,
          "script-src 'self' https://static.cloudflareinsights.com" + google,
          "connect-src 'self' https://cloudflareinsights.com" + google,
          publicPath ? "frame-src 'none'" : 'frame-src https://accounts.google.com/gsi/',
          "frame-ancestors 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; '),
      )
      headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
      headers.set('Cache-Control', 'private, no-store')
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      headers.set('Referrer-Policy', publicPath ? 'no-referrer' : 'strict-origin-when-cross-origin')
      return new Response(html.body, { status: html.status, headers })
    }
    if (pathname.startsWith('/hh/')) {
      const page = await env.ASSETS.fetch(req)
      const headers = new Headers(page.headers)
      headers.set('X-Robots-Tag', 'noindex, nofollow')
      headers.set('Cache-Control', 'private, no-store')
      return new Response(page.body, { status: page.status, headers })
    }
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
