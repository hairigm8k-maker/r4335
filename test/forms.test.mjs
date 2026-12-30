import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { validateAnswers, validateForm } from '../src/forms/model.ts'
import { dispatch, saveDestinations, unlock } from '../worker/destinations.ts'
import worker from '../worker/index.ts'

const form = {
  title: 'Event',
  description: '',
  thanks: 'Thanks',
  color: '#255bea',
  button: 'Send',
  cover: true,
  fields: [
    { id: 'a', label: 'Email', kind: 'email', required: true },
    { id: 'b', label: 'Sessions', kind: 'checkbox', options: ['AM', 'PM'], required: true },
  ],
}
test('Checks form definitions and required answers before saving', () => {
  const spec = validateForm(form)
  assert.throws(() => validateForm({ ...form, title: 'Your password' }))
  assert.throws(() => validateForm({ ...form, fields: [form.fields[0], form.fields[0]] }))
  assert.throws(() => validateAnswers(spec, { a: 'not email', b: ['AM'] }))
  assert.throws(() => validateAnswers(spec, { a: 'guest@example.com', b: [] }))
  assert.throws(() => validateAnswers(spec, { a: 'guest@example.com', b: ['Other'] }))
  assert.equal(validateAnswers(spec, { a: 'guest@example.com', b: ['AM', 'PM'] })[1].value, 'AM, PM')
})

const changes = {
  telegram: { token: '12345678:' + 'x'.repeat(35), chat: '-1234567' },
  sheets: {
    sheet: 'https://docs.google.com/spreadsheets/d/exampleSheet123456789/edit',
    key: crypto.randomUUID(),
    url: 'https://script.google.com/macros/s/exampleScript123456789/exec',
  },
  webhook: { url: 'https://hooks.zapier.com/hooks/catch/12345/demo/' },
}
const secret = randomBytes(32).toString('base64')
test('Destinations are scoped to a form and can be removed independently', async () => {
  const saved = await saveDestinations(changes, null, secret, 'demo')
  assert.ok(!saved.encoded.includes(changes.telegram.token))
  assert.deepEqual(await unlock(saved.encoded, secret, 'demo'), changes)
  const next = await saveDestinations({ telegram: null }, saved.encoded, secret, 'demo')
  assert.deepEqual(next.enabled.sort(), ['sheets', 'webhook'])
  for (const url of [
    'http://hooks.zapier.com/hooks/catch/1/example',
    'https://example.com/',
    'https://hooks.zapier.com.example.com/hooks/catch/1/example',
  ]) {
    await assert.rejects(saveDestinations({ webhook: { url } }, null, secret, 'demo'))
  }
})
test('Each delivery uses its own payload and records success or failure without external requests', async (t) => {
  const saved = await saveDestinations(changes, null, secret, 'demo')
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init })
    if (url === changes.sheets.url)
      return Response.redirect('https://script.googleusercontent.com/macros/echo', 302)
    if (url.startsWith('https://script.googleusercontent.com/')) return new Response('ok')
    return new Response('{}', { status: url === changes.webhook.url ? 400 : 200 })
  })
  let recorded
  const db = {
    prepare() {
      return {
        bind(json) {
          recorded = JSON.parse(json)
          return { run: async () => {} }
        },
      }
    },
  }
  const answer = {
    id: 'test',
    created: 10,
    entries: [{ label: 'Name', value: 'Example' }],
    deliveries: { sheets: 'Pending', telegram: 'Pending', webhook: 'Pending' },
  }
  await dispatch(db, 'demo', 'Event', saved.encoded, secret, answer)
  assert.equal(calls.length, 4)
  assert.ok(calls.every((c) => c.init.redirect === 'manual'))
  assert.equal(
    JSON.parse(calls.find((c) => c.url.includes('telegram.org')).init.body).chat_id,
    changes.telegram.chat,
  )
  const hook = JSON.parse(calls.find((c) => c.url === changes.webhook.url).init.body)
  assert.deepEqual(Object.keys(hook).sort(), ['answers', 'id', 'submittedAt', 'title'])
  assert.deepEqual(recorded, { sheets: 'Sent', telegram: 'Sent', webhook: 'Failed' })
})
test('Share domain, optional aliases and cross-origin protection', async () => {
  const landing = await worker.fetch(new Request('https://forms.r4335.my/'), {}, {})
  assert.equal(landing.headers.get('location'), 'https://r4335.my/forms/')
  const alias = await worker.fetch(new Request('https://f-workshop.r4335.my/?camp=one'), {}, {})
  assert.equal(alias.headers.get('location'), 'https://forms.r4335.my/workshop?camp=one')
  const denied = await worker.fetch(
    new Request('https://r4335.my/api/forms', {
      method: 'POST',
      headers: { Origin: 'https://example.com' },
    }),
    {},
    {},
  )
  assert.equal(denied.status, 403)
})
