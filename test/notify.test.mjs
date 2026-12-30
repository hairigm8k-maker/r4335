import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

function captureBatch(t) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const batch = JSON.parse(init.body)
    calls.push({ url, headers: init.headers, batch })
    return Response.json({ data: batch.map((_, n) => ({ id: 'email_' + n })) })
  })
  return calls
}

test('Resend sends separate HQ, owner and thank-you emails for both homepages', async (t) => {
  const calls = captureBatch(t)
  for (const site of [origin, 'https://www.r4335.my']) {
    const res = await send(
      {
        email: ' Guest@example.com ',
        website: '',
        to: 'stranger@example.org',
        bcc: ['stranger@example.org'],
        html: 'intruder',
      },
      { site, env: makeEnv({ NOTIFY_BCC: '  owner@example.org  ' }) },
    )
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { ok: true })
  }
  assert.equal(calls.length, 2)
  for (const { url, headers, batch } of calls) {
    assert.equal(url, 'https://api.resend.com/emails/batch')
    assert.equal(headers.Authorization, 'Bearer re_test_key')
    assert.deepEqual(
      batch.map((m) => m.to),
      [['hq@r4335.my'], ['owner@example.org'], ['guest@example.com']],
    )
    const [hq, owner, thanks] = batch
    for (const m of batch) {
      assert.equal(m.from, 'R4335.my <noreply@r4335.my>')
      assert.ok(!('bcc' in m || 'cc' in m))
      assert.match(m.html, /https:\/\/r4335\.my\/email\/r4335-header-v2\.png/)
      assert.doesNotMatch(m.html, /interlock\.webp|\/r4335\.png/)
      assert.match(m.html, /alt="R4335.my"/)
      assert.doesNotMatch(JSON.stringify(m), /stranger@example|intruder/)
    }
    for (const m of [hq, owner]) {
      assert.equal(m.reply_to, 'guest@example.com')
      assert.match(m.subject, /guest@example\.com/)
      assert.match(m.text, /Email: guest@example\.com/)
    }
    assert.equal(thanks.reply_to, 'contact@r4335.my')
    assert.match(thanks.text, /Thank you/)
    assert.match(thanks.html, /Thank you/)
    assert.doesNotMatch(JSON.stringify(thanks), /hq@|owner@/)
  }
})
test('Email header keeps the light background behind both marks in dark mode', () => {
  const png = readFileSync(new URL('../public/email/r4335-header-v2.png', import.meta.url))
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.equal(png.readUInt32BE(16), 1116)
  assert.equal(png.readUInt32BE(20), 420)
  assert.equal(png[25], 2, 'Use an opaque RGB image for mail clients')
  assert.ok(!png.includes(Buffer.from('tRNS')))
})

test('Only the registrant gets the published template, with no inline body or subject overrides', async (t) => {
  const calls = captureBatch(t)
  const env = makeEnv({ NOTIFY_BCC: 'owner@example.org', NOTIFY_TEMPLATE: 'r4335-launch-welcome' })
  const response = await send({ email: 'guest@example.com', template: 'other' }, { env })
  assert.equal(response.status, 200)
  const [hq, owner, thanks] = calls[0].batch
  assert.ok(hq.html && owner.html)
  assert.deepEqual(thanks, {
    from: 'R4335.my <noreply@r4335.my>',
    to: ['guest@example.com'],
    reply_to: 'contact@r4335.my',
    template: { id: 'r4335-launch-welcome' },
  })
})

test('Retries use one stable idempotency key without an email address', async (t) => {
  const calls = captureBatch(t)
  for (const email of ['user@example.com', ' User@example.com ', 'other@example.com']) {
    await send({ email })
  }
  const [key, same, other] = calls.map((c) => c.headers['Idempotency-Key'])
  assert.match(key, /^notify\/[a-f0-9]{64}$/)
  assert.equal(key, same)
  assert.notEqual(key, other)
})

test('A signup matching the owner still gets a separate thank-you message', async (t) => {
  const calls = captureBatch(t)
  await send({ email: 'owner@example.org' }, { env: makeEnv({ NOTIFY_BCC: 'owner@example.org' }) })
  const [, owner, thanks] = calls[0].batch
  assert.deepEqual(owner.to, thanks.to)
  assert.notEqual(owner.subject, thanks.subject)
})

test('Invalid or duplicate owner copies leave HQ and the registrant', async (t) => {
  t.mock.method(console, 'warn', () => {})
  const calls = captureBatch(t)
  const settings = [
    undefined,
    '',
    'HQ@r4335.my',
    'a@example.org,b@example.org',
    'a@example.org\r\nCc: b@example.org',
  ]
  for (const NOTIFY_BCC of settings) {
    const res = await send({ email: 'guest@example.com' }, { env: makeEnv({ NOTIFY_BCC }) })
    assert.equal(res.status, 200)
  }
  assert.equal(calls.length, settings.length)
  for (const { batch } of calls) {
    assert.deepEqual(
      batch.map((m) => m.to),
      [['hq@r4335.my'], ['guest@example.com']],
    )
  }
})

test('Uses custom NOTIFY_FROM and escapes values in staff HTML', async (t) => {
  const calls = captureBatch(t)
  const from = 'Test <onboarding@resend.dev>'
  const res = await send({ email: 'a&b@example.my' }, { env: makeEnv({ NOTIFY_FROM: from }) })
  assert.equal(res.status, 200)
  const [hq, thanks] = calls[0].batch
  assert.equal(hq.from, from)
  assert.equal(thanks.from, from)
  assert.match(hq.html, /a&amp;b@example.my/)
  assert.doesNotMatch(thanks.html, /example\.my/)
})

test('Incomplete batch responses cannot report signup success', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: [{ id: 'one' }] }))
  t.mock.method(console, 'error', () => {})
  assert.equal((await send({ email: 'a@example.com' })).status, 502)
})

test('Rejects invalid methods, origins, hosts, payloads, and emails', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async () => {
    calls.push(1)
    return new Response('{}', { status: 200 })
  })

  assert.equal((await send(null, { method: 'GET' })).status, 405)
  assert.equal(
    (await send({ email: 'a@example.com' }, { headers: { Origin: 'https://evil.test' } })).status,
    403,
  )
  assert.equal((await send({ email: 'a@example.com' }, { site: 'https://forms.r4335.my' })).status, 404)
  assert.equal((await send({ email: 'not-an-email' })).status, 400)
  assert.equal((await send({ email: 'a@b' })).status, 400)
  assert.equal((await send({ email: 'a..b@example.com' })).status, 400)
  assert.equal((await send({ email: 'a@example.com\r\nBcc:evil@example.com' })).status, 400)
  assert.equal(
    (
      await send(
        { email: 'a@example.com' },
        { env: makeEnv({ FORM_LIMIT: { limit: async () => ({ success: false }) } }) },
      )
    ).status,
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
