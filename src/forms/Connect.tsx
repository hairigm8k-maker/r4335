import { useState } from 'preact/hooks'
import { Check, ChevronDown, FileSpreadsheet, LockKeyhole, Send, Webhook } from 'lucide-preact'
import { channels, type Channel, type Changes } from './model'
import { provider } from './ui'

const descriptions = {
  sheets: 'Append each submission to a spreadsheet.',
  telegram: 'Get a message from your Telegram bot.',
  webhook: 'Send JSON to Make, Zapier, n8n and more.',
}

function script(sheet: string, key: string) {
  const id = sheet.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{15,})/)?.[1]
  if (!id) return ''
  return `function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.key !== '${key}' || data.spreadsheetId !== '${id}') throw Error('Denied');
  const book = SpreadsheetApp.openById('${id}');
  const lock = LockService.getScriptLock();
  lock.waitLock(6000);
  try {
    const sheet = book.getSheetByName('R4335 Forms') || book.insertSheet('R4335 Forms');
    const safe = v => /^[\\s]*[=+@-]/.test(v) ? "'" + v : v;
    const last = sheet.getLastColumn();
    const headers = last ? sheet.getRange(1,1,1,last).getDisplayValues()[0] : ['Submitted at', 'Form'];
    const row = [data.submittedAt, safe(data.title)];
    const seen = new Set(headers.slice(0, 2));
    for (const answer of data.answers) {
      let label = answer.label;
      for (let i = 2; seen.has(label); i++) label = answer.label + ' (' + i + ')';
      seen.add(label);
      if (!headers.includes(label)) headers.push(label);
      row[headers.indexOf(label)] = safe(answer.value);
    }
    const width = sheet.getMaxColumns();
    if (headers.length > width) sheet.insertColumnsAfter(width, headers.length - width);
    if (headers.length > last) sheet.getRange(1,1,1,headers.length).setValues([headers.map(safe)]);
    sheet.appendRow(headers.map((_,i) => row[i] || ''));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput('ok');
}`
}

export function Connect({
  active,
  changes,
  update,
}: {
  active: Channel[]
  changes: Changes
  update: (v: Changes) => void
}) {
  const [open, setOpen] = useState<Channel>()
  const [copied, copy] = useState(false)
  const tg = changes.telegram
  const sheets = changes.sheets
  const code = sheets ? script(sheets.sheet, sheets.key) : ''
  function clear(k: Channel) {
    const next = { ...changes }
    delete next[k]
    update(next)
  }
  function configure(k: Channel) {
    if (k === 'sheets') update({ ...changes, sheets: { sheet: '', key: crypto.randomUUID(), url: '' } })
    if (k === 'telegram') update({ ...changes, telegram: { chat: '', token: '' } })
    if (k === 'webhook') update({ ...changes, webhook: { url: '' } })
    copy(false)
  }
  return (
    <div class="connections">
      <h1>Connections</h1>
      <p>Every reply is saved in Responses. Choose where else to send new submissions.</p>
      {channels.map((k) => {
        const activeNow = active.includes(k)
        const editing = changes[k]
        const Icon = { telegram: Send, sheets: FileSpreadsheet, webhook: Webhook }[k]
        return (
          <section key={k} class={'connection field-box ' + (open === k ? 'editing' : '')}>
            <button
              class="provider"
              aria-expanded={open === k}
              onClick={() => setOpen(open === k ? undefined : k)}
            >
              <span class={'field-icon ' + k}>
                <Icon size={21} />
              </span>
              <span>
                <b>{provider[k]}</b>
                <small>{descriptions[k]}</small>
              </span>
              {editing !== undefined ? (
                <small class="pending">{editing ? 'Pending' : 'Removing'}</small>
              ) : activeNow ? (
                <Check class="connected" size={18} />
              ) : null}
              <ChevronDown size={17} />
            </button>
            {open === k && (
              <div class="stack setup">
                {editing === undefined && (
                  <>
                    {activeNow && <p class="success">Connected. Saved credentials are hidden.</p>}
                    <button class="secondary" onClick={() => configure(k)}>
                      {activeNow ? 'Replace connection' : 'Set up ' + provider[k]}
                    </button>
                    {activeNow && (
                      <button class="link danger" onClick={() => update({ ...changes, [k]: null })}>
                        Disconnect
                      </button>
                    )}
                  </>
                )}
                {k === 'sheets' && sheets && (
                  <>
                    <label>
                      Google Sheets link
                      <input
                        type="url"
                        placeholder="https://docs.google.com/spreadsheets/d/…"
                        value={sheets.sheet}
                        onInput={(e) => {
                          copy(false)
                          update({ ...changes, sheets: { ...sheets, sheet: e.currentTarget.value } })
                        }}
                      />
                    </label>
                    <p>Use a sheet you own. A link alone does not grant write access.</p>
                    {code && (
                      <>
                        <p>
                          1. In your sheet, open <b>Extensions → Apps Script</b>. Paste this private script
                          into a new file.
                        </p>
                        <textarea
                          rows={5}
                          readOnly
                          value={code}
                          aria-label="Apps Script"
                          onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                          class="secondary"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(code)
                              copy(true)
                            } catch {
                              copy(false)
                            }
                          }}
                        >
                          {copied ? 'Copied' : 'Copy private script'}
                        </button>
                        <p>
                          2. Select <b>Deploy → New deployment → Web app</b>. Run as yourself and give
                          access to <b>Anyone</b>. The script checks a private key before writing.
                        </p>
                        <p>
                          3. Authorize it, paste the web app URL below and publish your changes. Keep this
                          tab open until then.
                        </p>
                      </>
                    )}
                    <label>
                      Apps Script URL
                      <input
                        type="password"
                        autoComplete="off"
                        value={sheets.url}
                        placeholder="https://script.google.com/macros/s/…/exec"
                        onInput={(e) =>
                          update({ ...changes, sheets: { ...sheets, url: e.currentTarget.value } })
                        }
                      />
                    </label>
                  </>
                )}
                {k === 'telegram' && tg && (
                  <>
                    <p>
                      Create a bot with <b>@BotFather</b>, then start a conversation with it or add it to
                      your group. Use the destination chat ID, not the bot ID.
                    </p>
                    <label>
                      Bot token
                      <input
                        autoComplete="off"
                        type="password"
                        placeholder="123456789:…"
                        value={tg.token}
                        onInput={(e) =>
                          update({ ...changes, telegram: { ...tg, token: e.currentTarget.value } })
                        }
                      />
                    </label>
                    <label>
                      Chat ID
                      <input
                        placeholder="e.g. -1001234567890 or @channel"
                        value={tg.chat}
                        onInput={(e) =>
                          update({ ...changes, telegram: { ...tg, chat: e.currentTarget.value } })
                        }
                      />
                    </label>
                  </>
                )}
                {k === 'webhook' && changes.webhook && (
                  <>
                    <label>
                      HTTPS webhook URL
                      <input
                        type="password"
                        autoComplete="off"
                        placeholder="https://hooks.zapier.com/hooks/catch/…"
                        value={changes.webhook.url}
                        onInput={(e) => update({ ...changes, webhook: { url: e.currentTarget.value } })}
                      />
                    </label>
                    <p>
                      Supports Zapier, Make, n8n Cloud, Pipedream and Webhook.site. Each POST contains the
                      form title, response ID, submission time and an array of answers.
                    </p>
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
                  </>
                )}
                {editing !== undefined && (
                  <>
                    <p>
                      {editing
                        ? 'Publish to apply this connection. Only use destinations you control.'
                        : 'Publish to stop sending new replies to this destination.'}
                    </p>
                    <button class="link" onClick={() => clear(k)}>
                      Discard connection change
                    </button>
                  </>
                )}
              </div>
            )}
          </section>
        )
      })}
      <div class="notice row">
        <LockKeyhole size={18} />
        <span>
          Credentials are encrypted on publish. Unsaved connections stay in this tab and are cleared on
          reload.
        </span>
      </div>
    </div>
  )
}
