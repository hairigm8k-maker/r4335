import { useState } from 'preact/hooks'
import {
  Check,
  CircleCheck,
  Copy,
  FileSpreadsheet,
  LockKeyhole,
  Plus,
  Send,
  Settings2,
  Webhook,
} from 'lucide-preact'
import { channels, type Channel, type Changes } from './model'
import { Modal, message, provider } from './ui'
import { script } from './sheets'

const descriptions = {
  sheets: 'Add a row to your spreadsheet.',
  discord: 'Send a message to a Discord channel.',
  telegram: 'Get alerts from your Telegram bot.',
  webhook: 'Send JSON to Make, Zapier, n8n and more.',
}
const label = (channel: Channel) => (channel === 'discord' ? 'Discord webhook' : provider[channel])

export function DestinationIcon({ channel }: { channel: Channel }) {
  const Icon = { sheets: FileSpreadsheet, telegram: Send, webhook: Webhook, discord: null }[channel]
  return (
    <span class={'field-icon ' + channel} aria-hidden="true">
      {Icon ? (
        <Icon size={21} />
      ) : (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
          <path d="M8.7 4 9.5 5.6Q12 5 14.5 5.6L15.3 4Q18 4.5 20 5.8Q23 10 23 17Q20.8 19 17 20L15.6 17.9L17.6 17L17 16.4Q12 19 7 16.4L6.4 17L8.4 17.9L7 20Q3.2 19 1 17Q1 10 4 5.8Q6 4.5 8.7 4Z" />
          <ellipse cx="8.4" cy="12.4" rx="1.9" ry="2.2" fill="white" />
          <ellipse cx="15.6" cy="12.4" rx="1.9" ry="2.2" fill="white" />
        </svg>
      )}
    </span>
  )
}

type Save = (changes: Changes) => Promise<void>

function Setup({
  channel,
  connected,
  published,
  save,
  close,
  discordConnected,
}: {
  channel: Channel
  discordConnected: boolean
  connected: boolean
  published: boolean
  save: Save
  close: () => void
}) {
  const [url, setUrl] = useState('')
  const [chat, setChat] = useState('')
  const [sheet, setSheet] = useState('')
  const [key] = useState(() => crypto.randomUUID())
  const [copied, copy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, fail] = useState('')
  const discordURL =
    channel === 'webhook' && /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\//i.test(url.trim())
  const code = channel === 'sheets' ? script(sheet.trim(), key) : ''
  async function submit(remove = false) {
    if (busy) return
    if (remove && !confirm('Disconnect ' + provider[channel] + '? Future responses will stop going there.'))
      return
    fail('')
    setBusy(true)
    try {
      const data =
        channel === 'telegram' ? { chat, token: url } : channel === 'sheets' ? { sheet, key, url } : { url }
      if (discordURL && !remove) {
        if (discordConnected && !confirm('Replace your saved Discord webhook?')) return setBusy(false)
        await save({ discord: { url } })
      } else await save({ [channel]: remove ? null : data })
    } catch (e) {
      fail(message(e))
      setBusy(false)
    }
  }
  const inputs = {
    telegram: ['Bot token', '123456789:…'],
    sheets: ['Apps Script URL', 'https://script.google.com/macros/s/…/exec'],
    discord: ['Discord webhook URL', 'https://discord.com/api/webhooks/…'],
    webhook: ['HTTPS webhook URL', 'https://hooks.zapier.com/hooks/catch/…'],
  }
  return (
    <Modal
      title={label(channel)}
      close={() => {
        if (!busy) close()
      }}
    >
      <form
        class="connection-form"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div class="stack setup">
          {connected && (
            <div class="current-destination spread">
              <span class="row">
                <CircleCheck size={16} />
                Connected
              </span>
              <button type="button" class="link danger" disabled={busy} onClick={() => submit(true)}>
                Disconnect
              </button>
            </div>
          )}
          {connected && (
            <p>Saved credentials are hidden. Enter new details below to replace this connection.</p>
          )}
          {channel === 'discord' && (
            <p>
              In Discord, open <b>Server Settings → Integrations → Webhooks</b>. Choose the channel, then
              select <b>Copy Webhook URL</b>.
            </p>
          )}
          {channel === 'telegram' && (
            <p>
              Create a bot with <b>@BotFather</b> and start a chat with it or add it to your group.
            </p>
          )}
          {channel === 'sheets' && (
            <>
              <p>Choose a spreadsheet you own. The script below grants permission to add rows.</p>
              <label>
                Google Sheets link
                <input
                  type="url"
                  required
                  placeholder="https://docs.google.com/spreadsheets/d/…"
                  value={sheet}
                  onInput={(e) => {
                    copy(false)
                    setSheet(e.currentTarget.value)
                  }}
                />
              </label>
              {code && (
                <>
                  <p>
                    1. Open <b>Extensions → Apps Script</b> in the sheet. Paste this private script into a
                    new file.
                  </p>
                  <details>
                    <summary>View private script</summary>
                    <textarea
                      rows={5}
                      readOnly
                      value={code}
                      aria-label="Apps Script"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  </details>
                  <button
                    class="secondary"
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(code)
                        copy(true)
                        fail('')
                      } catch {
                        fail('Open View private script and copy the code manually.')
                      }
                    }}
                  >
                    <Copy size={16} />
                    {copied ? 'Copied' : 'Copy private script'}
                  </button>
                  <p>
                    2. Select <b>Deploy → New deployment → Web app</b>. Run as yourself with access for{' '}
                    <b>Anyone</b>. The script checks a private key before writing.
                  </p>
                  <p>
                    3. Authorize the script and paste its web app URL here. Keep this window open until you
                    save.
                  </p>
                </>
              )}
            </>
          )}
          {channel === 'webhook' && (
            <p>
              Accepts Zapier, Make, n8n Cloud, Pipedream and Webhook.site URLs. Discord URLs are saved under{' '}
              <b>Discord webhook</b>.
            </p>
          )}
          <label>
            {inputs[channel][0]}
            <input
              type="password"
              required
              autoComplete="off"
              spellcheck={false}
              placeholder={inputs[channel][1]}
              value={url}
              onInput={(e) => setUrl(e.currentTarget.value)}
            />
          </label>
          {discordURL && (
            <p class="notice">
              This URL will {discordConnected ? 'replace' : 'create'} the Discord connection. Your other
              webhooks will stay unchanged.
            </p>
          )}
          {channel === 'telegram' && (
            <label>
              Chat ID
              <input
                required
                placeholder="-1001234567890 or @channel"
                value={chat}
                onInput={(e) => setChat(e.currentTarget.value)}
              />
            </label>
          )}
          {channel === 'webhook' && (
            <details>
              <summary>Example JSON</summary>
              <pre>
                {JSON.stringify(
                  {
                    id: '…',
                    title: 'Event',
                    submittedAt: '2026-01-01T12:00:00Z',
                    answers: [{ label: 'Name', value: 'Alex' }],
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          )}
          <p class="hint row">
            <LockKeyhole size={15} />
            {published
              ? 'Applies to new responses as soon as you save.'
              : 'Saved to a private draft. Delivery starts after publishing.'}
          </p>
        </div>
        <div class="save-area">
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <div class="end">
            <button class="secondary" type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button class="primary" type="submit" disabled={busy}>
              <Check size={17} />
              {busy ? 'Saving…' : 'Save connection'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

export function Connect({
  active,
  published,
  save,
}: {
  active: Channel[]
  published: boolean
  save: Save
}) {
  const [open, setOpen] = useState<Channel>()
  const [status, notify] = useState('')
  return (
    <div class="connections">
      <div class="spread">
        <h1>Connections</h1>
        <span class="total">
          {active.length} of {channels.length} connected
        </span>
      </div>
      <p>Every submission stays in Responses. Pick where else to send it.</p>
      {status && (
        <div class="saved-connection row" role="status">
          <CircleCheck size={17} />
          {status}
        </div>
      )}
      {channels.map((k) => {
        const connected = active.includes(k)
        return (
          <button
            key={k}
            class={'provider connection field-box' + (connected ? ' enabled' : '')}
            aria-label={(connected ? 'Manage ' : 'Connect ') + label(k)}
            onClick={() => {
              notify('')
              setOpen(k)
            }}
          >
            <DestinationIcon channel={k} />
            <span>
              <b>{label(k)}</b>
              {connected ? (
                <small class="connected">
                  <Check size={14} />
                  Connected
                </small>
              ) : (
                <small>{descriptions[k]}</small>
              )}
            </span>
            <span class="soft row">
              {connected ? (
                <>
                  <Settings2 size={15} />
                  Manage
                </>
              ) : (
                <>
                  <Plus size={15} />
                  Connect
                </>
              )}
            </span>
          </button>
        )
      })}
      <div class="notice row">
        <LockKeyhole size={17} />
        Credentials are encrypted when saved. Only connect destinations you control.
      </div>
      {open && (
        <Setup
          channel={open}
          discordConnected={active.includes('discord')}
          connected={active.includes(open)}
          published={published}
          close={() => setOpen(undefined)}
          save={async (changes) => {
            await save(changes)
            notify(
              provider[changes.discord ? 'discord' : open] +
                (changes[open] === null
                  ? ' disconnected.'
                  : published
                    ? ' saved. New replies will be forwarded.'
                    : ' saved to draft. Publish to start receiving replies.'),
            )
            setOpen(undefined)
          }}
        />
      )}
    </div>
  )
}
