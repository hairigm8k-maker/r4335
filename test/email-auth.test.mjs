import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from '../worker/index.ts'

function fakeDb() {
  const codes = new Map()
  const sessions = new Map()
  const statement = (sql) => ({
    args: [],
    bind(...args) {
      this.args = args
      return this
    },
    async first() {
      if (sql.includes('FROM email_codes')) return codes.get(this.args[0]) ?? null
      if (sql.includes('FROM creator_sessions')) {
        const row = sessions.get(this.args[0])
        return row && row.expires > this.args[1]
          ? { id: row.owner, name: row.name, email: row.email }
          : null
      }
      return null
    },
    async run() {
      if (sql.startsWith('INSERT INTO email_codes')) {
        const [email, code_hash, expires, attempts, created] = this.args
        codes.set(email, { code_hash, expires, attempts, created })
      } else if (sql.startsWith('DELETE FROM email_codes')) codes.delete(this.args[0])
      else if (sql.startsWith('UPDATE email_codes')) codes.get(this.args[0]).attempts += 1
      else if (sql.startsWith('INSERT INTO creator_sessions')) {
        const [id, owner, email, name, challenge, expires] = this.args
        sessions.set(id, { owner, email, name, challenge, expires })
      } else if (sql.startsWith('DELETE FROM creator_sessions WHERE id')) sessions.delete(this.args[0])
      return { success: true }
    },
    async all() {
      return { results: [] }
    },
  })
  return {
    prepare: statement,
    async batch(ops) {
      for (const op of ops) await op.run()
      return []
    },
  }
}

test('Email registration sends a 6-digit code and verifies it once', async (t) => {
  let sent
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails')
    sent = JSON.parse(init.body)
    return Response.json({ id: 'email_1' })
  })
  const env = {
    DB: fakeDb(),
    ASSETS: { fetch: async () => new Response('not found', { status: 404 }) },
    FORM_LIMIT: { limit: async () => ({ success: true }) },
    FORMS_KEY: 'test-key',
    RESEND_API_KEY: 'test-resend',
  }
  const post = (path, body, cookie) =>
    worker.fetch(
      new Request('https://r4335.my' + path, {
        method: 'POST',
        headers: {
          Origin: 'https://r4335.my',
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
      env,
      {},
    )

  const request = await post('/api/forms/auth/email/request', { email: 'New@Example.com' })
  assert.equal(request.status, 200)
  assert.deepEqual(sent.to, ['new@example.com'])
  const code = sent.subject.match(/\d{6}/)[0]

  const wrong = await post('/api/forms/auth/email/verify', {
    email: 'new@example.com',
    code: code === '000000' ? '111111' : '000000',
  })
  assert.equal(wrong.status, 401)

  const verify = await post('/api/forms/auth/email/verify', { email: 'new@example.com', code })
  assert.equal(verify.status, 200)
  const { user } = await verify.json()
  assert.equal(user.email, 'new@example.com')
  assert.ok(user.id.startsWith('email:'))
  const cookie = verify.headers.getSetCookie().find((c) => c.includes('form_session='))
  assert.ok(cookie.includes('HttpOnly'))

  const again = await post('/api/forms/auth/email/verify', { email: 'new@example.com', code })
  assert.equal(again.status, 401)
})
