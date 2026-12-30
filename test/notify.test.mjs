import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../worker/index.ts'

const origin = 'https://r4335.my'

function makeEnv(overrides = {}) {
  return {
    DB: {},
    ASSETS: { fetch: async () => new Response('ok') },
    FORMS_KEY: 'unused',
    FORM_LIMIT: { limit: async () => ({ success: true }) },
    RESEND_API_KEY: 're_test_key',
    ...overrides,
  }
}

function send(body, { site = origin, method = 'POST', env = makeEnv(), headers = {} } = {}) {
  return worker.fetch(
    new Request(site + '/api/notify', {
      method,
      headers: {
        Origin: site,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    }),
    env,
    {},
  )
}

test('Sends valid email signup to hq@r4335.my through Resend', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 })
  })

  const res = await send({ email: '  guest@example.com  ', website: '' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer re_test_key')

  const payload = JSON.parse(calls[0].init.body)
  assert.deepEqual(payload.to, ['hq@r4335.my'])
  assert.ok(!('bcc' in payload))
  assert.equal(payload.from, 'R4335.my <noreply@r4335.my>')
  assert.equal(payload.reply_to, 'guest@example.com')
  assert.match(payload.subject, /guest@example\.com/)
  assert.match(payload.text, /Email: guest@example\.com/)
})

test('Notify me copies the configured inbox privately in a single request on both homepages', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    calls.push(JSON.parse(init.body))
    return Response.json({ id: 'email_123' })
  })
  for (const site of [origin, 'https://www.r4335.my']) {
    const res = await send(
      { email: 'guest@example.com', to: 'stranger@example.org', bcc: ['stranger@example.org'] },
      { site, env: makeEnv({ NOTIFY_BCC: '  owner@example.org  ' }) },
    )
    assert.deepEqual(await res.json(), { ok: true })
  }
  assert.equal(calls.length, 2)
  for (const { bcc, ...payload } of calls) {
    assert.deepEqual(bcc, ['owner@example.org'])
    assert.deepEqual(payload.to, ['hq@r4335.my'])
    assert.equal(payload.reply_to, 'guest@example.com')
    assert.doesNotMatch(JSON.stringify(payload), /owner@example|stranger@example/)
  }
})

test('Invalid or duplicate copies leave only the fixed HQ recipient', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    calls.push(JSON.parse(init.body))
    return Response.json({ id: 'email_123' })
  })
  const settings = ['', 'HQ@r4335.my', 'a@example.org,b@example.org', 'a@example.org\r\nCc: b@example.org']
  for (const NOTIFY_BCC of settings) {
    const res = await send({ email: 'guest@example.com' }, { env: makeEnv({ NOTIFY_BCC }) })
    assert.equal(res.status, 200)
  }
  assert.equal(calls.length, settings.length)
  for (const payload of calls) {
    assert.deepEqual(payload.to, ['hq@r4335.my'])
    assert.ok(!('bcc' in payload))
  }
})

test('Uses custom NOTIFY_FROM when provided', async (t) => {
  let payload
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    payload = JSON.parse(init.body)
    return new Response('{}', { status: 200 })
  })

  const res = await send({ email: 'user@example.my' }, { env: makeEnv({ NOTIFY_FROM: 'Test <onboarding@resend.dev>' }) })
  assert.equal(res.status, 200)
  assert.equal(payload.from, 'Test <onboarding@resend.dev>')
})

test('Rejects invalid methods, origins, hosts, payloads, and emails', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async () => {
    calls.push(1)
    return new Response('{}', { status: 200 })
  })

  assert.equal((await send(null, { method: 'GET' })).status, 405)
  assert.equal((await send({ email: 'a@example.com' }, { headers: { Origin: 'https://evil.test' } })).status, 403)
  assert.equal((await send({ email: 'a@example.com' }, { site: 'https://forms.r4335.my' })).status, 404)
  assert.equal((await send({ email: 'not-an-email' })).status, 400)
  assert.equal((await send({ email: 'a@b' })).status, 400)
  assert.equal((await send({ email: 'a@example.com\r\nBcc:evil@example.com' })).status, 400)
  assert.equal(
    (await send({ email: 'a@example.com' }, { env: makeEnv({ FORM_LIMIT: { limit: async () => ({ success: false }) } }) })).status,
    429,
  )
  assert.equal(calls.length, 0)
})

test('Silently ignores honeypot submissions without calling Resend', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async () => {
    calls.push(1)
    return new Response('{}', { status: 200 })
  })

  const res = await send({ email: 'bot@example.com', website: 'https://spam.example' })
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true })
  assert.equal(calls.length, 0)
})

test('Returns 503 when RESEND_API_KEY is missing and 502 on Resend failure', async (t) => {
  const missing = await send({ email: 'a@example.com' }, { env: makeEnv({ RESEND_API_KEY: undefined }) })
  assert.equal(missing.status, 503)

  t.mock.method(globalThis, 'fetch', async () => new Response('secret error details', { status: 403 }))
  const failed = await send({ email: 'a@example.com' })
  assert.equal(failed.status, 502)
  const body = await failed.json()
  assert.ok(!body.error.includes('secret error details'))
})
