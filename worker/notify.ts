import { signupAlert, thankYouEmail } from './notify-email.ts'

const NOTIFY_TO = 'hq@r4335.my'
const DEFAULT_FROM = 'R4335.my <noreply@r4335.my>'
const MAX_BODY_BYTES = 2048

export interface NotifyEnv {
  RESEND_API_KEY?: string
  NOTIFY_FROM?: string
  NOTIFY_BCC?: string
  NOTIFY_TEMPLATE?: string
  FORM_LIMIT: RateLimit
}

function respond(data: unknown, status = 200, extra?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  })
}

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
  if (labels.length < 2) return false
  return (
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)) &&
    labels[labels.length - 1].length >= 2
  )
}

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const type = req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  const reader = req.body?.getReader()
  if (!reader || type !== 'application/json') return null
  const bytes = new Uint8Array(MAX_BODY_BYTES)
  let count = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (count + value.length > bytes.length) {
      await reader.cancel()
      return null
    }
    bytes.set(value, count)
    count += value.length
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bytes.subarray(0, count)))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export async function handleNotify(req: Request, env: NotifyEnv, url: URL): Promise<Response> {
  if (req.method !== 'POST') return respond({ error: 'Method not allowed.' }, 405, { Allow: 'POST' })
  if (req.headers.get('Origin') !== url.origin)
    return respond({ error: 'Please submit from r4335.my.' }, 403)

  const ip = req.headers.get('CF-Connecting-IP') || 'local'
  const allowed = await env.FORM_LIMIT.limit({ key: 'notify:' + ip })
  if (!allowed.success) return respond({ error: 'Too many requests. Please try again in a minute.' }, 429)

  const body = await readJson(req)
  if (!body) return respond({ error: 'Invalid request.' }, 400)

  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return respond({ ok: true })
  }

  if (!validEmail(body.email)) {
    return respond({ error: 'Please enter a valid email address.' }, 400)
  }
  const email = body.email.trim().toLowerCase()

  if (!env.RESEND_API_KEY) {
    return respond(
      { error: 'Email signup is temporarily unavailable. Please email contact@r4335.my.' },
      503,
    )
  }

  // Keep the existing secret name. Each recipient gets a separate message and delivery event.
  const copy = env.NOTIFY_BCC?.trim()
  const recipients = [NOTIFY_TO]
  if (copy && validEmail(copy) && copy.toLowerCase() !== NOTIFY_TO) recipients.push(copy)
  else if (copy) console.warn('Ignoring invalid or duplicate NOTIFY_BCC.')

  const from = env.NOTIFY_FROM || DEFAULT_FROM
  const alert = signupAlert(email)
  const welcome = thankYouEmail()
  const template = env.NOTIFY_TEMPLATE?.trim()
  const messages = [
    ...recipients.map((to) => ({ from, to: [to], ...alert })),
    {
      from,
      to: [email],
      ...(template ? { template: { id: template }, reply_to: welcome.reply_to } : welcome),
    },
  ]

  try {
    // Identical submissions and retries reuse the same Resend batch for 24 hours.
    const payload = JSON.stringify(messages)
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
    const key = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
    const delivery = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'notify/' + key,
      },
      body: payload,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    })
    const result = delivery.ok ? await delivery.json<{ data?: { id: string }[] }>() : null
    if (
      !Array.isArray(result?.data) ||
      result.data.length !== messages.length ||
      !result.data.every((m) => m.id)
    ) {
      console.error('Resend notify failed:', delivery.status)
      return respond({ error: 'Could not send your email right now. Please try again.' }, 502)
    }
    return respond({ ok: true })
  } catch (err) {
    console.error('Resend notify error:', err instanceof Error ? err.name : 'unknown')
    return respond({ error: 'Could not send your email right now. Please try again.' }, 502)
  }
}
