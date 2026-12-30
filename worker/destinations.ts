import {
  channels,
  check,
  clean,
  type Answer,
  type Channel,
  type Changes,
  type Settings,
} from '../src/forms/model.ts'

type Connections = Partial<Settings>
const encode = new TextEncoder()
const from64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
const to64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

async function masterKey(secret: string) {
  return crypto.subtle.importKey('raw', from64(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function unlock(encoded: string | null, secret: string, slug: string): Promise<Connections> {
  if (!encoded) return {}
  const [iv, data] = encoded.split('.')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: from64(iv), additionalData: encode.encode(slug) },
    await masterKey(secret),
    from64(data),
  )
  return JSON.parse(new TextDecoder().decode(plain))
}

export async function saveDestinations(
  changes: Changes,
  previous: string | null,
  secret: string,
  slug: string,
  targetSlug = slug,
) {
  check(
    changes &&
      typeof changes === 'object' &&
      !Array.isArray(changes) &&
      Object.keys(changes).every(
        (k) =>
          channels.includes(k as Channel) &&
          (changes[k as Channel] === null ||
            (!!changes[k as Channel] && typeof changes[k as Channel] === 'object')),
      ),
    'Invalid connection settings.',
  )
  const config = await unlock(previous, secret, slug)
  for (const name of channels) {
    if (changes[name] === null) delete config[name]
  }
  if (changes.telegram) {
    const token = clean(changes.telegram.token, 140, 'your bot token')
    const chat = clean(changes.telegram.chat, 70, 'your chat ID')
    check(
      /^\d{5,16}:[a-zA-Z0-9_-]{25,110}$/.test(token) &&
        /^(-?\d{1,20}|@[a-zA-Z][a-zA-Z0-9_]{4,31})$/.test(chat),
      'Check the Telegram bot token and chat ID.',
    )
    config.telegram = { token, chat }
  }
  if (changes.sheets) {
    const sheet = clean(changes.sheets.sheet, 500, 'your spreadsheet link')
    const url = clean(changes.sheets.url, 500, 'your Apps Script deployment URL')
    const key = clean(changes.sheets.key, 100, 'the connection key')
    check(
      /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]{15,}(?:[/?#]|$)/.test(sheet),
      'Paste the Google Sheets sharing link.',
    )
    check(
      /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{15,}\/exec$/.test(url) && /^[\w-]{24,}$/.test(key),
      'Use the deployed Apps Script URL ending in /exec and the original connection key.',
    )
    config.sheets = { sheet, url, key }
  }
  if (changes.discord) {
    const value = clean(changes.discord.url, 512, 'your Discord webhook URL')
    const parts =
      /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v10\/)?webhooks\/(\d{15,22})\/([A-Za-z0-9._-]{30,180})(?:\?thread_id=(\d{15,22}))?$/.exec(
        value,
      )
    check(parts, 'Paste the full Discord webhook URL from Server Settings → Integrations → Webhooks.')
    const [, id, token, thread] = parts
    config.discord = {
      url:
        'https://discord.com/api/webhooks/' +
        id +
        '/' +
        token +
        '?wait=true' +
        (thread ? '&thread_id=' + thread : ''),
    }
  }
  if (changes.webhook) {
    const value = clean(changes.webhook.url, 1500, 'your webhook URL')
    check(URL.canParse(value), 'Enter a valid webhook URL.')
    const url = new URL(value)
    // Restrict public relays to dedicated webhook services. Never follow a receiver redirect.
    const allowed = [
      /^https:\/\/hooks\.zapier\.com\/hooks\/catch\/\d+\/[\w-]+\/?$/,
      /^https:\/\/hook(?:\.[a-z0-9]+)?\.make\.com\/[\w-]+$/,
      /^https:\/\/[\w-]+\.app\.n8n\.cloud\/webhook\/[\w/-]+$/,
      /^https:\/\/[\w-]+\.m\.pipedream\.net\/?$/,
      /^https:\/\/webhook\.site\/[a-f0-9-]{36}$/,
    ]
    check(
      allowed.some((pattern) => pattern.test(url.origin + url.pathname)) &&
        !url.username &&
        !url.password &&
        !url.hash,
      'Use a Zapier, Make, n8n Cloud, Pipedream or Webhook.site receiver. For Discord use the Discord connection.',
    )
    config.webhook = { url: url.href }
  }
  const enabled = Object.keys(config) as Channel[]
  if (!enabled.length) return { encoded: null, enabled }
  check(secret, 'Connections are unavailable. Please contact the site owner.')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encode.encode(targetSlug) },
    await masterKey(secret),
    encode.encode(JSON.stringify(config)),
  )
  return { encoded: to64(iv) + '.' + to64(new Uint8Array(ciphertext)), enabled }
}

async function deliver(name: Channel, config: Connections, title: string, answer: Answer) {
  const signal = AbortSignal.timeout(9000)
  const payload = {
    id: answer.id,
    title,
    submittedAt: new Date(answer.created).toISOString(),
    answers: answer.entries,
  }
  let url: string
  let body: object = payload
  if (name === 'discord') {
    url = config.discord!.url
    // Keep user input out of mentions, link previews and formatting directives.
    const plain = (value: string) => value.replace(/([\\*_~|`>\[\]])/g, '\\$1')
    const summary = answer.entries
      .map((e) => '**' + plain(e.label) + '**\n' + plain(e.value || '—'))
      .join('\n\n')
    const description =
      summary.length > 3950 ? summary.slice(0, 3950) + '\n… Open Responses for the full reply.' : summary
    body = {
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: plain(title),
          description,
          color: 0x5865f2,
          timestamp: payload.submittedAt,
          footer: { text: 'R4335 Forms · New response' },
        },
      ],
    }
  } else if (name === 'telegram') {
    const { token, chat } = config.telegram!
    url = 'https://api.telegram.org/bot' + token + '/sendMessage'
    const summary = [title, ...answer.entries.map((e) => e.label + ' · ' + (e.value || '—'))].join('\n\n')
    const text =
      summary.length > 3950 ? summary.slice(0, 3950) + '\n… View the full reply in R4335 Forms.' : summary
    body = { chat_id: chat, text, link_preview_options: { is_disabled: true } }
  } else if (name === 'sheets') {
    const { sheet, key } = config.sheets!
    url = config.sheets!.url
    body = { ...payload, key, spreadsheetId: sheet.split('/d/')[1].split(/[/?#]/)[0] }
  } else {
    url = config.webhook!.url
  }
  let response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal,
  })
  if (name === 'sheets') {
    const next = response.headers.get('location')
    if (
      response.status === 302 &&
      next &&
      new URL(next).origin === 'https://script.googleusercontent.com'
    ) {
      response = await fetch(next, { redirect: 'manual', signal })
    }
    return response.ok && (await response.text()).trim() === 'ok'
  }
  await response.body?.cancel()
  return response.ok
}

export async function dispatch(
  db: D1Database,
  slug: string,
  title: string,
  encoded: string,
  secret: string,
  answer: Answer,
) {
  let config: Connections = {}
  try {
    config = await unlock(encoded, secret, slug)
  } catch {
    /* Show failed delivery without logging secrets. */
  }
  await Promise.all(
    channels
      .filter((k) => answer.deliveries[k])
      .map(async (name) => {
        const ok = await deliver(name, config, title, answer).catch(() => false)
        answer.deliveries[name] = ok ? 'Sent' : 'Failed'
      }),
  )
  await db
    .prepare('UPDATE answers SET deliveries=? WHERE id=?')
    .bind(JSON.stringify(answer.deliveries), answer.id)
    .run()
}
