import { useEffect, useState } from 'preact/hooks'
import { Download, Inbox as Tray, RefreshCw, Trash2 } from 'lucide-preact'
import { type Answer, type Saved, channels } from './model'
import { message, Modal, provider, request, Share } from './ui'

function exportReplies(slug: string, rows: Answer[]) {
  const quote = (v: string) => '"' + (/^\s*[=+@-]/.test(v) ? "'" : '') + v.replaceAll('"', '""') + '"'
  // Keep historical labels, even when the creator reorders or edits the form.
  const table = rows.map((r) => {
    const obj = new Map<string, string>()
    r.entries.forEach((e) => {
      let key = e.label
      for (let i = 2; obj.has(key); i++) key = e.label + ' (' + i + ')'
      obj.set(key, e.value)
    })
    return { time: new Date(r.created).toISOString(), obj }
  })
  const cols = [...new Set(table.flatMap((r) => [...r.obj.keys()]))]
  const csv = [
    ['Submitted at', ...cols],
    ...table.map((r) => [r.time, ...cols.map((k) => r.obj.get(k) ?? '')]),
  ]
    .map((line) => line.map(quote).join(','))
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }))
  a.download = slug + '-responses.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function Inbox({
  current,
  sync,
  remove,
}: {
  current?: Saved
  sync: (s: Partial<Saved>) => void
  remove: () => void
}) {
  const [rows, setRows] = useState<Answer[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, confirm] = useState(false)
  async function load() {
    if (!current?.published) return
    setError('')
    setBusy(true)
    try {
      const incoming = await request<Answer[]>('/' + current.slug + '/answers')
      setRows(incoming)
      sync({ count: incoming.length })
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [current?.slug])
  async function manage(del = false) {
    if (!current) return
    setError('')
    setBusy(true)
    try {
      if (del) {
        await request('/' + current.slug, undefined, 'DELETE')
        remove()
      } else {
        await request('/' + current.slug + '/status', { open: !current.open })
        sync({ open: !current.open })
      }
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
      confirm(false)
    }
  }
  return (
    <div class="inbox">
      <div class="spread">
        <h1>Responses</h1>
        {current?.published && (
          <div class="row">
            <button
              class="icon-btn"
              title="Refresh"
              aria-label="Refresh responses"
              disabled={busy}
              onClick={load}
            >
              <RefreshCw size={17} class={busy ? 'spin' : ''} />
            </button>
            <button
              class="secondary"
              disabled={!rows.length}
              onClick={() => exportReplies(current.slug, rows)}
            >
              <Download size={16} />
              CSV
            </button>
          </div>
        )}
      </div>
      {current?.published && (
        <>
          <div class="spread">
            <p>
              {current.count} of 200 replies · {current.open ? 'Accepting responses' : 'Closed'}
            </p>
            <button class="link" disabled={busy} onClick={() => manage()}>
              {current.open ? 'Close form' : 'Reopen form'}
            </button>
          </div>
          <Share slug={current.slug} />
        </>
      )}
      {error && <p class="error">{error}</p>}
      {!rows.length && !busy ? (
        <div class="empty">
          <Tray size={32} />
          <h3>No responses yet</h3>
          <p>
            {current?.published
              ? 'Share the link, then refresh to see new replies.'
              : 'Publish this form to start collecting responses.'}
          </p>
        </div>
      ) : (
        rows.map((r, i) => (
          <details class="response" key={r.id} open={i === 0}>
            <summary>
              #{rows.length - i} · {new Date(r.created).toLocaleString()}
            </summary>
            <dl>
              {r.entries.map((e) => (
                <div>
                  <dt>{e.label}</dt>
                  <dd>{e.value || '—'}</dd>
                </div>
              ))}
            </dl>
            {channels.map(
              (name) =>
                r.deliveries[name] && (
                  <span class={'delivery ' + r.deliveries[name]}>
                    {provider[name]} · {r.deliveries[name]}
                  </span>
                ),
            )}
          </details>
        ))
      )}
      {current && (
        <button class="link danger" onClick={() => confirm(true)}>
          <Trash2 size={15} />
          Delete form
        </button>
      )}
      {deleting && (
        <Modal title="Delete this form?" close={() => confirm(false)}>
          <p>
            This permanently deletes the form, saved connections and all responses from R4335. Copies
            already delivered to other platforms will remain.
          </p>
          <div class="end">
            <button class="secondary" onClick={() => confirm(false)}>
              Cancel
            </button>
            <button class="destructive" disabled={busy} onClick={() => manage(true)}>
              Delete permanently
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
