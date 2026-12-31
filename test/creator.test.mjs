import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { SignJWT, generateKeyPair, exportJWK } from 'jose'
import worker from '../worker/index.ts'
import { dispatch, saveDestinations, unlock } from '../worker/destinations.ts'

const clientId = '123456789-test.apps.googleusercontent.com'
const origin = 'https://r4335.my'
const secret = randomBytes(32).toString('base64')
const hash = (v) => createHash('sha256').update(v).digest('hex')
const form = {
  title: 'Meetup',
  description: '',
  button: 'Send',
  thanks: 'Thanks',
  cover: true,
  color: '#255bea',
  fields: [{ id: 'a', label: 'Name', kind: 'text', required: true }],
}
const discord = 'https://discord.com/api/webhooks/123456789012345678/' + 'a'.repeat(67)

// Execute the Worker SQL against the same migrations, with no production bindings.
function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const migration of ['0001_forms', '0002_google_forms']) {
    db.exec(readFileSync(new URL('../migrations/' + migration + '.sql', import.meta.url), 'utf8'))
  }
  const DB = {
    prepare(sql) {
      const stmt = db.prepare(sql)
      return {
        bind(...args) {
          return {
            first: () => stmt.get(...args) ?? null,
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
          }
        },
      }
    },
    batch: (ops) => ops.map((op) => op.run()),
  }
  const env = {
    DB,
    FORMS_KEY: secret,
    FORM_LIMIT: { limit: async () => ({ success: true }) },
    GOOGLE_CLIENT_ID: clientId,
  }
  function call(
    path = '',
    { cookie = '', account = '', body, method = body ? 'POST' : 'GET', site = origin } = {},
  ) {
    return worker.fetch(
      new Request(site + '/api/forms' + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Origin: site,
          Cookie: cookie,
          'X-Forms-Account': account,
        },
        body: JSON.stringify(body),
      }),
      env,
      {},
    )
  }
  return { db, call, env }
}

test('Management is closed to visitors, including when Google is unconfigured', async (t) => {
  const { call, env } = setup(t)
  delete env.GOOGLE_CLIENT_ID
  const session = await (await call('/auth/session')).json()
  assert.equal(session.user, null)
  assert.equal(session.clientId, null)
  assert.equal((await call('/auth/google', { body: { credential: 'unverified' } })).status, 503)
  assert.equal((await call('/auth/session', { site: 'https://forms.r4335.my' })).status, 404)
  for (const [path, method] of [
    ['', 'GET'],
    ['', 'POST'],
    ['/demo', 'DELETE'],
    ['/demo', 'POST'],
    ['/demo/answers', 'GET'],
    ['/demo/status', 'POST'],
    ['/demo/connections', 'POST'],
  ]) {
    assert.equal(
      (await call(path, { method, cookie: '__Host-form_owner=' + crypto.randomUUID() })).status,
      401,
    )
  }
})

test('Google sign-in verifies a signed ID token, imports only opted-in legacy forms and revokes the session', async (t) => {
  const { call, db } = setup(t)
  const legacy = crypto.randomUUID()
  db.prepare('INSERT INTO forms(slug,owner,form,updated) VALUES(?,?,?,?)').run(
    'existing',
    hash(legacy),
    JSON.stringify(form),
    1,
  )
  const cookie = '__Host-form_owner=' + legacy
  const challenge = await call('/auth/session', { cookie })
  const { nonce, hasLegacy } = await challenge.json()
  assert.equal(hasLegacy, true)
  const cookieHeader = challenge.headers.get('set-cookie')
  assert.match(cookieHeader, /HttpOnly; SameSite=Strict; Path=\/; Max-Age=600; Secure/)
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const pub = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test' }
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [pub] })
  })
  async function login(overrides = {}, claim = false) {
    const credential = await new SignJWT({
      nonce,
      sub: 'creator',
      name: 'Alice',
      email: 'alice@example.com',
      email_verified: true,
      iss: 'https://accounts.google.com',
      aud: clientId,
      exp: Math.floor(Date.now() / 1000) + 300,
      ...overrides,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuedAt()
      .sign(privateKey)
    return call('/auth/google', {
      cookie: cookie + '; __Host-form_nonce=' + nonce,
      body: { credential, claim },
    })
  }
  for (const change of [
    { exp: 42 },
    { aud: 'other' },
    { iss: 'other' },
    { azp: 'other' },
    { nonce: 'wrong' },
    { email_verified: false },
  ]) {
    assert.equal((await login(change)).status, 401)
  }
  const first = await login()
  assert.equal(first.status, 200)
  const account = (await first.json()).user.id
  assert.equal(account, 'google:' + hash('creator'))
  const authenticated = { cookie: first.headers.getSetCookie()[0].split(';')[0], account }
  assert.deepEqual(await (await call('', authenticated)).json(), [])
  assert.equal((await call('', { ...authenticated, account: 'different' })).status, 401)
  assert.equal((await call('/existing/answers', authenticated)).status, 404)
  assert.equal((await call('/auth/logout', { ...authenticated, body: {} })).status, 200)
  assert.equal((await call('', authenticated)).status, 401)
  const next = await (await call('/auth/session', { cookie })).json()
  const credential = await new SignJWT({
    nonce: next.nonce,
    sub: 'creator',
    email: 'alice@example.com',
    email_verified: true,
  })
    .setIssuer('accounts.google.com')
    .setAudience(clientId)
    .setProtectedHeader({ alg: 'RS256', kid: 'test' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(privateKey)
  const claim = await call('/auth/google', {
    cookie: cookie + '; __Host-form_nonce=' + next.nonce,
    body: { credential, claim: true },
  })
  assert.equal(claim.status, 200)
  const claimed = { account, cookie: claim.headers.getSetCookie()[0].split(';')[0] }
  assert.equal((await (await call('', claimed)).json())[0].slug, 'existing')
  db.exec('UPDATE creator_sessions SET expires=0')
  assert.equal((await call('', claimed)).status, 401)
})

test('Save connection stores a private draft, preserves it on publish and never exposes the webhook URL', async (t) => {
  const { db, call } = setup(t)
  function creator(name) {
    const token = crypto.randomUUID(),
      account = 'google:' + hash(name)
    db.prepare('INSERT INTO creator_sessions VALUES(?,?,?,?,?,?)').run(
      hash(token),
      account,
      'creator@example.com',
      name,
      crypto.randomUUID(),
      Date.now() + 50000,
    )
    return { cookie: '__Host-form_session=' + token, account }
  }
  const user = creator('alice'),
    other = creator('bob')
  const changes = { discord: { url: discord } }
  const create = await call('', { ...user, body: { form: { ...form, title: '' }, draft: true, changes } })
  assert.equal(create.status, 201)
  const draft = await create.json()
  assert.equal(draft.published, false)
  const path = '/' + draft.slug
  assert.equal((await call(path)).status, 404)
  assert.equal((await call(path + '/answers', { body: { values: { a: 'Alice' } } })).status, 404)
  assert.equal((await call(path + '/connections', { ...other, body: { changes } })).status, 404)
  assert.equal((await call(path, { ...user, body: { form, slug: 'meetup' } })).status, 200)
  assert.equal((await call(path)).status, 404)
  const stored = db.prepare('SELECT destinations FROM forms WHERE slug=?').get('meetup').destinations
  assert.ok(!stored.includes(discord))
  assert.equal((await unlock(stored, secret, 'meetup')).discord.url, discord + '?wait=true')
  const shared = await (await call('/meetup')).json()
  assert.deepEqual(shared.channels, ['discord'])
  assert.ok(!JSON.stringify(shared).includes(discord))
  assert.ok(!(await (await call('', user)).text()).includes(discord))
  assert.equal(
    (await call('/meetup/connections', { ...user, body: { changes: { discord: null } } })).status,
    200,
  )
  assert.equal(
    (await call('/meetup/answers', { body: { values: { a: 'Guest' } }, site: 'https://forms.r4335.my' }))
      .status,
    201,
  )
  assert.equal((await call('/meetup/answers', other)).status, 404)
  assert.equal((await (await call('/meetup/answers', user)).json()).length, 1)
})

test('Discord uses the allowed endpoint, a bounded embed, no mentions, and records delivery errors', async (t) => {
  const { env } = setup(t)
  for (const url of [
    discord.replace('https:', 'http:'),
    discord.replace('discord.com', 'discord.com.invalid'),
    discord + '?url=other',
    'https://discord.com/channels/123/456',
  ]) {
    await assert.rejects(saveDestinations({ discord: { url } }, null, secret, 'demo'))
  }
  const { encoded } = await saveDestinations(
    { discord: { url: discord + '?thread_id=123456789012345678' } },
    null,
    secret,
    'demo',
  )
  let sent
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    sent = { url, ...init, body: JSON.parse(init.body) }
    return new Response(null, { status: 429 })
  })
  const answer = {
    id: 'unit',
    created: 1000,
    entries: [{ label: 'Name', value: '@everyone **hello** ' + 'a'.repeat(5000) }],
    deliveries: { discord: 'Pending' },
  }
  await dispatch(env.DB, 'demo', 'Registration', encoded, secret, answer)
  assert.equal(sent.url, discord + '?wait=true&thread_id=123456789012345678')
  assert.equal(sent.redirect, 'manual')
  assert.deepEqual(sent.body.allowed_mentions, { parse: [] })
  assert.ok(sent.body.embeds[0].description.length <= 4096)
  assert.equal(answer.deliveries.discord, 'Failed')
})
