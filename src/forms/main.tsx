import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Circle,
  CloudCheck,
  LogOut,
  Save,
  Eye,
  FilePlus2,
  FolderOpen,
  Inbox as InboxIcon,
  Layers,
  Link2,
  Maximize2,
  Monitor,
  PenLine,
  Plug,
  Plus,
  Smartphone,
} from 'lucide-preact'
import { Auth } from './Auth'
import { Builder, example, field } from './Builder'
import { Connect } from './Connect'
import { Inbox } from './Inbox'
import { type Changes, type Profile, type FormSpec, type Saved, slugify, validateForm } from './model'
import { Brand, FormView, Modal, Published, Share, message, request, sharePrefix } from './ui'
import './style.css'
import './panels.css'
import './account.css'
import './upgrade.css'

const tabs = [
  ['Build', PenLine],
  ['Connect', Plug],
  ['Responses', InboxIcon],
] as const
type Tab = (typeof tabs)[number][0]
type Dialog = 'account' | 'forms' | 'publish' | 'shared' | 'preview' | 'new' | ''

function Studio({ user }: { user: Profile }) {
  const draftKey = 'r4335.forms.draft.v2.' + user.id
  const [spec, setSpec] = useState(example)
  const [slug, select] = useState('')
  const [forms, list] = useState<Saved[]>([])
  const [ready, loaded] = useState(false)
  const [tab, go] = useState<Tab>('Build')
  const [dialog, show] = useState<Dialog>('')
  const [path, setPath] = useState('')
  const [error, fail] = useState('')
  const [connectionError, offline] = useState('')
  const [busy, setBusy] = useState(false)
  const [phone, mobile] = useState(false)
  const [version, refresh] = useState(0)
  const [edited, markEdited] = useState(false)
  const current = forms.find((f) => f.slug === slug)
  const dirty = JSON.stringify(spec) !== JSON.stringify(current?.form)
  async function getForms() {
    try {
      const data = await request<Saved[]>()
      list(data)
      if (!ready) {
        let last: { slug: string; spec?: FormSpec } | null = null
        try {
          last = JSON.parse(sessionStorage.getItem(draftKey) || 'null')
        } catch {
          /* Optional tab recovery. */
        }
        const match = data.find((form) => form.slug === last?.slug)
        const restore = last?.slug === '' || !!match
        const selected = restore ? match : data[0]
        const local = restore ? last?.spec : undefined
        select(selected?.slug || '')
        setSpec(local ?? selected?.form ?? example())
        markEdited(!!local)
        loaded(true)
      }
      offline('')
    } catch (e) {
      offline(message(e))
    }
  }
  useEffect(() => {
    void getForms()
  }, [])
  useEffect(() => {
    if (!ready) return
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ slug, spec: edited ? spec : undefined }))
    } catch {
      /* Save draft still works. */
    }
  }, [slug, spec, ready, edited])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (busy || dialog) return
        if (!current?.published && dirty) void saveForm(true)
        else openPublish()
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })
  async function logout() {
    if (edited && dirty && !confirm('Sign out and discard your unsaved edits?')) return
    setBusy(true)
    try {
      await request('/auth/logout', {})
      try {
        sessionStorage.removeItem(draftKey)
        localStorage.setItem('r4335.forms.logout', crypto.randomUUID())
      } catch {
        /* Cookies are already cleared. */
      }
      location.reload()
    } catch (e) {
      fail(message(e))
      setBusy(false)
    }
  }
  function choose(f?: Saved, blank = false, discard = false) {
    if (!discard && dirty && edited && !confirm('Discard the unsaved edits on this form?')) return
    const next = example()
    if (blank)
      Object.assign(next, {
        title: '',
        description: '',
        fields: [field('text', 'Full name', true)],
        button: 'Submit',
        thanks: 'Thank you for your response!',
      })
    select(f?.slug || '')
    setSpec(f?.form || next)
    go('Build')
    show('')
    fail('')
    refresh((v) => v + 1)
    markEdited(false)
    window.scrollTo(0, 0)
  }
  function openPublish() {
    fail('')
    if (current?.published && !dirty) {
      show('shared')
      return
    }
    setPath(
      current?.published
        ? current.slug
        : (slugify(spec.title).slice(0, 30).replace(/-$/, '') || 'form') +
            '-' +
            crypto.randomUUID().slice(0, 6),
    )
    show('publish')
  }
  async function persist(draft: boolean, changes?: Changes) {
    const valid = validateForm(spec, draft)
    const result = await request<Omit<Saved, 'form' | 'count'>>(current ? '/' + current.slug : '', {
      form: valid,
      slug: draft ? undefined : path,
      changes,
      draft,
    })
    const entry = { ...result, form: valid, count: current?.count ?? 0 }
    list((prev) => [entry, ...prev.filter((f) => f.slug !== current?.slug)])
    select(entry.slug)
    setSpec(valid)
    markEdited(false)
  }
  async function saveForm(draft = false) {
    setBusy(true)
    fail('')
    try {
      await persist(draft)
      if (!draft) show('shared')
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  async function saveConnection(changes: Changes) {
    if (!current) return persist(true, changes)
    const result = await request<Pick<Saved, 'channels'>>('/' + current.slug + '/connections', { changes })
    list((prev) => prev.map((f) => (f.slug === current.slug ? { ...f, channels: result.channels } : f)))
  }
  function close() {
    if (!busy) show('')
  }
  if (!ready)
    return (
      <main class="loading-studio">
        {connectionError ? (
          <p class="error">
            {connectionError}{' '}
            <button class="link" onClick={getForms}>
              Retry
            </button>
          </p>
        ) : (
          <p>Loading your forms...</p>
        )}
      </main>
    )
  const nav = (
    <nav aria-label="Form workspace">
      {tabs.map(([name, Icon]) => (
        <button
          key={name}
          aria-current={tab === name ? 'page' : undefined}
          class={tab === name ? 'active' : ''}
          onClick={() => go(name)}
        >
          <Icon size={17} />
          {name}
          {name === 'Responses' && !!current?.count && <span class="count">{current.count}</span>}
        </button>
      ))}
    </nav>
  )
  return (
    <div class="studio">
      <header class="topbar">
        <a class="brand-link" href="/" title="R4335.my">
          <Brand />
        </a>
        {nav}
        <div class="actions row">
          {!current?.published && dirty ? (
            <button
              class="soft draft-save"
              disabled={busy}
              aria-label="Save draft"
              title="Save draft"
              onClick={() => saveForm(true)}
            >
              <Save size={16} />
              <span>{busy ? 'Saving...' : 'Save draft'}</span>
            </button>
          ) : (
            <span class="saved row">
              <CloudCheck size={16} />
              {dirty ? 'Unpublished edits' : current?.published ? 'Published' : 'Draft saved'}
            </span>
          )}
          <button class="icon-btn small-preview" aria-label="Preview form" onClick={() => show('preview')}>
            <Eye size={19} />
          </button>
          <button class="primary" disabled={busy} title="Ctrl/Cmd + S" onClick={openPublish}>
            {current?.published && !dirty ? (
              <>
                <Link2 size={17} />
                Share
              </>
            ) : (
              <>
                {current?.published ? 'Update' : 'Publish'}
                <ArrowUpRight size={17} />
              </>
            )}
          </button>
          <button
            class="account-button"
            aria-label="My account"
            title={user.email}
            disabled={busy}
            onClick={() => {
              fail('')
              show('account')
            }}
          >
            {(user.name || user.email).slice(0, 1).toUpperCase()}
          </button>
        </div>
      </header>
      <main class="workspace">
        <div class="editor">
          <fieldset class="editor-content" disabled={busy}>
            <div class="spread toolbar">
              <div class="row">
                <button
                  class="link folder"
                  onClick={() => {
                    void getForms()
                    show('forms')
                  }}
                >
                  <FolderOpen size={17} /> My forms <ChevronDown size={14} />
                </button>
                <span class={'tag ' + (current?.open ? 'live' : '')}>
                  {current?.published ? (current.open ? 'Live' : 'Closed') : 'Draft'}
                </span>
              </div>
              <button class="link new-form" onClick={() => show('new')}>
                <Plus size={16} />
                New form
              </button>
            </div>
            <div class="checklist" aria-label="Form progress">
              {(
                [
                  ['Build', spec.title.trim() ? spec.fields.length + ' fields' : 'Add a title', !!spec.title.trim() && spec.fields.length > 0, 'Build'],
                  ['Connect', current?.channels.length ? current.channels.length + ' connected' : 'Optional destinations', !!current?.channels.length, 'Connect'],
                  ['Publish', current?.published ? (current.open ? 'Live now' : 'Closed') : 'Not published yet', !!current?.published, 'Build'],
                  ['Responses', current?.count ? current.count + ' received' : 'None yet', !!current?.count, 'Responses'],
                ] as const
              ).map(([label, detail, done, target]) => (
                <button key={label} class={done ? 'done' : ''} onClick={() => (label === 'Publish' ? openPublish() : go(target))}>
                  <span class="step">{done ? <CheckCircle2 size={13} /> : <Circle size={13} />}{label}</span>
                  <b>{detail}</b>
                </button>
              ))}
            </div>
            {error && !dialog && (
              <p class="error" role="alert">
                {error}
              </p>
            )}
            {connectionError && (
              <p class="error" role="alert">
                {connectionError}{' '}
                <button class="link" onClick={getForms}>
                  Retry
                </button>
              </p>
            )}
            <div class="tab-panel" key={tab}>
            {tab === 'Build' && (
              <Builder
                spec={spec}
                edit={(patch) => {
                  markEdited(true)
                  setSpec((prev) => ({ ...prev, ...patch }))
                }}
              />
            )}
            {tab === 'Connect' && (
              <Connect
                active={current?.channels ?? []}
                published={!!current?.published}
                save={saveConnection}
              />
            )}
            {tab === 'Responses' && (
              <Inbox
                current={current}
                sync={(patch) =>
                  list((prev) => prev.map((f) => (f.slug === slug ? { ...f, ...patch } : f)))
                }
                remove={() => {
                  list((prev) => prev.filter((f) => f.slug !== slug))
                  choose(undefined, true, true)
                }}
              />
            )}
            </div>
          </fieldset>
        </div>
        <aside class="preview glacier">
          <div class="preview-controls spread">
            <div class="row preview-name">
              <span class="dot" />
              Live preview
            </div>
            <div class="row">
              <div class="device-switch row">
                <button
                  class="icon-btn"
                  title="Desktop preview"
                  aria-label="Desktop preview"
                  aria-pressed={!phone}
                  onClick={() => mobile(false)}
                >
                  <Monitor size={17} />
                </button>
                <button
                  class="icon-btn"
                  title="Phone preview"
                  aria-label="Phone preview"
                  aria-pressed={phone}
                  onClick={() => mobile(true)}
                >
                  <Smartphone size={17} />
                </button>
              </div>
              <button
                class="icon-btn"
                title="Expand preview"
                aria-label="Expand preview"
                onClick={() => show('preview')}
              >
                <Maximize2 size={17} />
              </button>
            </div>
          </div>
          <div class={'live-preview' + (phone ? ' phone' : '')}>
            <FormView key={version} spec={spec} />
          </div>
          <p class="preview-hint">Preview only · No responses will be saved</p>
        </aside>
      </main>
      {dialog === 'preview' && (
        <Modal title="Preview" close={close} wide>
          <FormView spec={spec} />
          <p class="preview-hint">Preview only · No responses will be saved</p>
        </Modal>
      )}
      {dialog === 'account' && (
        <Modal title="My account" close={close}>
          <div class="identity row">
            <span class="account-button">{(user.name || user.email).slice(0, 1).toUpperCase()}</span>
            <div>
              <b>{user.name}</b>
              <p>{user.email}</p>
            </div>
          </div>
          <p>
            Signed in with Google. Saved forms and responses are available on any device with this account.
          </p>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <div class="end">
            <button class="secondary" disabled={busy} onClick={logout}>
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'forms' && (
        <Modal title="My forms" close={close}>
          <p>Saved to {user.email}</p>
          {forms.map((f) => (
            <button class="choose" key={f.slug} onClick={() => (f.slug === slug ? close() : choose(f))}>
              <span>
                {f.form.title || 'Untitled form'}
                <small>{f.published ? '/' + f.slug : 'Private draft'}</small>
              </span>
              <span>{f.published ? f.count + ' replies' : 'Draft'}</span>
            </button>
          ))}
          {!forms.length && <p class="notice">Save a draft or publish a form to see it here.</p>}
          <button class="secondary" onClick={() => show('new')}>
            <Plus size={16} />
            New form
          </button>
        </Modal>
      )}
      {dialog === 'new' && (
        <Modal title="New form" close={close}>
          <p>Start from scratch or customise a template. Save a draft to keep it in My forms.</p>
          <button class="choose" onClick={() => choose(undefined, true)}>
            <FilePlus2 size={20} />
            Start from scratch
          </button>
          <button class="choose" onClick={() => choose()}>
            <Layers size={20} />
            Event registration template
          </button>
        </Modal>
      )}
      {dialog === 'publish' && (
        <Modal title={current?.published ? 'Update form' : 'Publish form'} close={close}>
          <p>
            Anyone with the link can respond while your form is open. Only your Google account can manage
            it.
          </p>
          <label>
            Public link
            <div class="url">
              <span>{sharePrefix}</span>
              <input
                aria-label="Link name"
                disabled={!!current?.published}
                maxLength={40}
                value={path}
                onInput={(e) => setPath(e.currentTarget.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              />
            </div>
          </label>
          <p class="hint">The link name is fixed after publishing. Use 3–40 letters, numbers or hyphens.</p>
          <div class="notice">
            Up to 200 responses per form. Never request passwords, financial details or other sensitive
            information.
          </div>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <div class="end">
            <button class="secondary" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button class="primary" disabled={busy} onClick={() => saveForm()}>
              {busy ? 'Saving…' : current?.published ? 'Save changes' : 'Publish form'}
              <ArrowUpRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'shared' && current?.published && (
        <Modal title={current.open ? 'Your form is live' : 'Your form is closed'} close={close}>
          <p class="row">
            <CheckCircle2 size={18} class="connected" />
            {current.open
              ? 'Share this link to start collecting responses.'
              : 'Reopen in Responses to accept new submissions.'}
          </p>
          <Share slug={current.slug} />
          <div class="end">
            <button
              class="secondary"
              onClick={() => {
                go('Responses')
                close()
              }}
            >
              View responses
            </button>
            <button class="primary" onClick={close}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

const short = location.hostname === 'forms.r4335.my'
const slug = (short ? location.pathname : location.pathname.replace(/^\/forms(?:\/|$)/, '')).replace(
  /^\/|\/$/g,
  '',
)
render(
  slug && /^[a-z0-9-]+$/.test(slug) ? (
    <Published slug={slug} />
  ) : short ? (
    <a href="https://r4335.my/forms/">Open R4335 Forms</a>
  ) : (
    <Auth>{(user) => <Studio user={user} />}</Auth>
  ),
  document.getElementById('app')!,
)
