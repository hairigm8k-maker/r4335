type Row = Record<string, unknown>
type Data = {
  admin: string
  counts: Row
  forms: Row[]
  answers: Row[]
  sessions: Row[]
  emailCodes: Row[]
}

const statusEl = document.getElementById('status')!
const countsEl = document.getElementById('counts')!
const tabsEl = document.getElementById('tabs')!
const searchEl = document.getElementById('search') as HTMLInputElement
const wrap = document.getElementById('table-wrap')!
let data: Data | null = null
let tab: keyof Omit<Data, 'admin' | 'counts'> = 'forms'

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function cell(key: string, value: unknown) {
  if (value === null || value === undefined) return '—'
  if (['created', 'updated', 'expires'].includes(key) && typeof value === 'number')
    return esc(new Date(value).toLocaleString('en-MY'))
  if (typeof value === 'object') return `<pre>${esc(JSON.stringify(value, null, 1))}</pre>`
  if (key === 'open' || key === 'published') return value ? 'Yes' : 'No'
  return esc(value)
}

function render() {
  if (!data) return
  const rows = data[tab]
  const query = searchEl.value.trim().toLowerCase()
  const filtered = query
    ? rows.filter((row) => JSON.stringify(row).toLowerCase().includes(query))
    : rows
  if (!filtered.length) {
    wrap.innerHTML = '<p class="empty">No records.</p>'
    return
  }
  const columns = [...new Set(filtered.flatMap((row) => Object.keys(row)))]
  wrap.innerHTML =
    '<table><thead><tr>' +
    columns.map((c) => `<th>${esc(c)}</th>`).join('') +
    '</tr></thead><tbody>' +
    filtered
      .map((row) => '<tr>' + columns.map((c) => `<td>${cell(c, row[c])}</td>`).join('') + '</tr>')
      .join('') +
    '</tbody></table>'
}

tabsEl.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-tab]')
  if (!button) return
  tab = button.dataset.tab as typeof tab
  document.getElementById('box-title')!.textContent = button.textContent!.replace(/^\S+\s/, '')
  tabsEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === button))
  render()
})
searchEl.addEventListener('input', render)

async function load() {
  try {
    const response = await fetch('/api/admin/records', { headers: { Accept: 'application/json' } })
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      statusEl.className = 'error'
      statusEl.innerHTML =
        esc(body?.error || 'Could not load records.') +
        (response.status === 401 ? ' <a href="/forms/">Sign in</a>' : '')
      return
    }
    data = body as Data
    document.getElementById('who')!.textContent = data.admin
    statusEl.hidden = true
    countsEl.hidden = false
    tabsEl.hidden = false
    searchEl.hidden = false
    document.getElementById('records-box')!.hidden = false
    countsEl.innerHTML = Object.entries(data.counts)
      .map(([key, value]) => `<div class="count-card"><b>${esc(value)}</b><span>${esc(key)}</span></div>`)
      .join('')
    render()
  } catch {
    statusEl.className = 'error'
    statusEl.textContent = 'Could not load records. Check your connection and refresh.'
  }
}

void load()
