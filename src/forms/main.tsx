import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CloudCheck,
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
import { Builder, example, field } from './Builder'
import { Connect } from './Connect'
import { Inbox } from './Inbox'
import { type Changes, type FormSpec, type Saved, slugify, validateForm } from './model'
import { Brand, FormView, Modal, Published, Share, message, request, sharePrefix } from './ui'
import './style.css'
import './panels.css'

const draftKey = 'r4335.forms.draft.v1'
function initial() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || 'null')
    if (draft?.spec?.fields) return draft as { spec: FormSpec; slug: string; edited: boolean }
  } catch {
    /* The editor can still be used without local storage. */
  }
  return { spec: example(), slug: '', edited: false }
}
const tabs = [
  ['Build', PenLine],
  ['Connect', Plug],
  ['Responses', InboxIcon],
] as const
type Tab = (typeof tabs)[number][0]
type Dialog = 'forms' | 'publish' | 'shared' | 'preview' | 'new' | ''

function Studio() {
  const [draft] = useState(initial)
  const [spec, setSpec] = useState(draft.spec)
  const [slug, select] = useState(draft.slug)
  const [forms, list] = useState<Saved[]>([])
  const [tab, go] = useState<Tab>('Build')
  const [dialog, show] = useState<Dialog>('')
  const [path, setPath] = useState('')
  const [changes, update] = useState<Changes>({})
  const [error, fail] = useState('')
  const [connectionError, offline] = useState('')
  const [busy, setBusy] = useState(false)
  const [phone, mobile] = useState(false)
  const [saved, stored] = useState(false)
  const [version, refresh] = useState(0)
  const [edited, markEdited] = useState(draft.edited)
  const current = forms.find((f) => f.slug === slug)
  const dirty = Object.keys(changes).length > 0 || JSON.stringify(spec) !== JSON.stringify(current?.form)
  async function getForms() {
    try {
      const data = await request<Saved[]>()
      list(data)
      offline('')
    } catch (e) {
      offline(message(e))
    }
  }
  useEffect(() => {
    void getForms()
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ spec, slug, edited }))
      stored(true)
    } catch {
      stored(false)
    }
  }, [spec, slug, edited])
  useEffect(() => {
    if (!Object.keys(changes).length) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changes])

  function choose(f?: Saved, blank = false, discard = false) {
    if (
      !discard &&
      dirty &&
      (edited || Object.keys(changes).length) &&
      !confirm('Replace this draft? Any unpublished edits and connection settings will be lost.')
    )
      return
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
    update({})
    go('Build')
    show('')
    fail('')
    refresh((v) => v + 1)
    markEdited(false)
    window.scrollTo(0, 0)
  }
  function openPublish() {
    fail('')
    if (current && !dirty) {
      show('shared')
      return
    }
    setPath(
      current?.slug ||
        (slugify(spec.title).slice(0, 30).replace(/-$/, '') || 'form') +
          '-' +
          crypto.randomUUID().slice(0, 6),
    )
    show('publish')
  }
  async function publish() {
    setBusy(true)
    fail('')
    try {
      const valid = validateForm(spec)
      const result = await request<Pick<Saved, 'channels' | 'slug'>>(current ? '/' + current.slug : '', {
        form: valid,
        slug: path,
        changes,
      })
      const entry = { ...result, form: valid, open: current?.open ?? true, count: current?.count ?? 0 }
      list((prev) => [entry, ...prev.filter((f) => f.slug !== result.slug)])
      select(entry.slug)
      setSpec(valid)
      update({})
      show('shared')
    } catch (e) {
      fail(message(e))
    } finally {
      setBusy(false)
    }
  }
  function close() {
    if (!busy) show('')
  }
  const nav = (
    <nav aria-label="Form workspace">
      {tabs.map(([name, Icon]) => (
        <button key={name} class={tab === name ? 'active' : ''} onClick={() => go(name)}>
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
          <span class="saved row">
            <CloudCheck size={16} />
            {Object.keys(changes).length
              ? 'Pending changes'
              : !dirty
                ? 'Published'
                : saved
                  ? 'Draft saved'
                  : 'Local draft'}
          </span>
          <button class="icon-btn small-preview" aria-label="Preview form" onClick={() => show('preview')}>
            <Eye size={19} />
          </button>
          <button class="primary" onClick={openPublish}>
            {current && !dirty ? (
              <>
                <Link2 size={17} />
                Share
              </>
            ) : (
              <>
                {current ? 'Update' : 'Publish'}
                <ArrowUpRight size={17} />
              </>
            )}
          </button>
        </div>
      </header>
      <main class="workspace">
        <div class="editor">
          <div class="editor-content">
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
                  {current ? (current.open ? 'Live' : 'Closed') : 'Draft'}
                </span>
              </div>
              <button class="link new-form" onClick={() => show('new')}>
                <Plus size={16} />
                New form
              </button>
            </div>
            {connectionError && (
              <p class="error" role="alert">
                {connectionError}{' '}
                <button class="link" onClick={getForms}>
                  Retry
                </button>
              </p>
            )}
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
              <Connect active={current?.channels ?? []} changes={changes} update={update} />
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
      {dialog === 'forms' && (
        <Modal title="My forms" close={close}>
          <p>
            Forms published from this browser. Clearing cookies removes your access. Export replies before
            switching devices.
          </p>
          {forms.map((f) => (
            <button class="choose" key={f.slug} onClick={() => (f.slug === slug ? close() : choose(f))}>
              <span>
                {f.form.title}
                <small>/{f.slug}</small>
              </span>
              <span>{f.count} replies</span>
            </button>
          ))}
          {!forms.length && <p class="notice">You haven’t published a form in this browser yet.</p>}
          <button class="secondary" onClick={() => show('new')}>
            <Plus size={16} />
            New form
          </button>
        </Modal>
      )}
      {dialog === 'new' && (
        <Modal title="New form" close={close}>
          <p>Start a fresh draft. Only one unpublished draft is saved on this device.</p>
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
        <Modal title={current ? 'Update form' : 'Publish form'} close={close}>
          <p>
            Anyone with the link can submit a response. Only this browser can manage the form. Keep its
            cookies to retain access.
          </p>
          <label>
            Public link
            <div class="url">
              <span>{sharePrefix}</span>
              <input
                aria-label="Link name"
                disabled={!!current}
                maxLength={40}
                value={path}
                onInput={(e) => setPath(e.currentTarget.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              />
            </div>
          </label>
          <p class="hint">The link name is fixed after publishing. Use 3–40 letters, numbers or hyphens.</p>
          <div class="notice">
            Prototype · Up to 200 replies per form. Use test data only. Never request passwords, financial
            details or sensitive information.
          </div>
          {Object.keys(changes).length > 0 && <p>Publishing will also apply your connection changes.</p>}
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <div class="end">
            <button class="secondary" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button class="primary" disabled={busy} onClick={publish}>
              {busy ? 'Saving…' : current ? 'Save changes' : 'Publish form'}
              <ArrowUpRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'shared' && current && (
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
    <Studio />
  ),
  document.getElementById('app')!,
)
