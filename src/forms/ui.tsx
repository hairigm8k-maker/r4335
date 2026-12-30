import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Check, X, ArrowRight, CheckCircle2, LoaderCircle, ExternalLink, Copy } from 'lucide-preact'
import {
  colors,
  type FormSpec,
  type PublicForm,
  type Field,
  type Channel,
  maxLength,
  validateAnswers,
} from './model'

export const provider: Record<Channel, string> = {
  sheets: 'Google Sheets',
  discord: 'Discord',
  telegram: 'Telegram',
  webhook: 'Webhook',
}
export const message = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.')
export const isLocal = !['www.r4335.my', 'r4335.my', 'forms.r4335.my'].includes(location.hostname)
export const sharePrefix = isLocal ? location.origin + '/forms/' : 'https://forms.r4335.my/'

let account = ''
export function setAccount(id: string) {
  account = id
}

export async function request<T>(
  path = '',
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const response = await fetch('/api/forms' + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(account ? { 'X-Forms-Account': account } : {}),
    },
    body: JSON.stringify(body),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Could not reach the form service. Please try again.')
  const data = await response.json()
  if (response.status === 401 && account) window.dispatchEvent(new Event('forms-sign-out'))
  if (!response.ok) throw new Error(data.error || 'Could not save your changes.')
  return data
}

export function Brand() {
  return (
    <span class="brand">
      <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path d="M4 10Q4 3 11 3H32L27 12H13V29L4 34Z" fill="#2455ed" />
        <path d="M4 14H26L21 23H13V29L4 34Z" fill="#6396ff" />
        <path d="M4 14L13 23V29L4 34Z" fill="#123dc0" />
      </svg>
      R4335 <span>Forms</span>
    </span>
  )
}

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ComponentChildren
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      class={wide ? 'wide' : ''}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div class="dialog-body">
        <div class="spread">
          <h2>{title}</h2>
          <button class="icon-btn" aria-label="Close" onClick={close}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Share({ slug }: { slug: string }) {
  const [status, setStatus] = useState('')
  const link = sharePrefix + slug
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setStatus('Copied')
    } catch {
      setStatus('Select the link to copy it.')
    }
  }
  return (
    <>
      <div class="share-line">
        <input aria-label="Form link" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
        <button class="primary" onClick={copy}>
          {status === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
          {status === 'Copied' ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {status && status !== 'Copied' && <p role="status">{status}</p>}
      <a class="link" href={link} target="_blank" rel="noreferrer">
        Open form <ExternalLink size={15} />
      </a>
      {isLocal && <p class="hint">Local preview link. Publish on r4335.my to share online.</p>}
    </>
  )
}

// Curved layers keep the header artwork sharp at both preview sizes.
export function Cover() {
  return (
    <div class="art">
      <svg viewBox="0 0 560 126" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="sky" x1="0" y1="1" x2="1" y2="0">
            <stop stop-color="#f5faff" />
            <stop offset=".5" stop-color="#c9e3ff" />
            <stop offset="1" stop-color="#9696ff" />
          </linearGradient>
          <linearGradient id="arc" x1="0" y1="0" x2=".96" y2=".65">
            <stop stop-color="#153cd7" />
            <stop offset=".36" stop-color="#207dff" />
            <stop offset=".77" stop-color="#9decff" />
            <stop offset="1" stop-color="#d5dbff" />
          </linearGradient>
          <linearGradient id="dark" x1=".15" y1=".1" x2=".86" y2=".55">
            <stop stop-color="#769afa" />
            <stop offset=".3" stop-color="#2547e9" />
            <stop offset=".62" stop-color="#111c9e" />
            <stop offset=".84" stop-color="#4c63f6" />
            <stop offset="1" stop-color="#99a9ff" />
          </linearGradient>
          <linearGradient id="silk" x1=".2" x2=".88" y1=".8" y2=".14">
            <stop stop-color="#448dfc" />
            <stop offset=".32" stop-color="#0e3bd2" />
            <stop offset=".58" stop-color="#215cfa" />
            <stop offset=".83" stop-color="#86b5ff" />
            <stop offset="1" stop-color="#cbf5ff" />
          </linearGradient>
          <linearGradient id="edge" x1="0" y1="0" x2="1" y2=".4">
            <stop stop-color="#98e5ff" />
            <stop offset=".33" stop-color="#408bff" />
            <stop offset=".71" stop-color="#283adb" />
            <stop offset="1" stop-color="#745afb" />
          </linearGradient>
        </defs>
        <path fill="url(#sky)" d="M0 0H560V126H0Z" />
        <path fill="url(#arc)" d="M0 7C134 22 141 133 311 65S478 -6 560 -7V126H0Z" />
        <path fill="url(#dark)" d="M0 36C95 86 188 55 277 38C380 17 453 109 560 49V126H0Z" />
        <path fill="url(#silk)" d="M0 74C132 177 249 109 348 40S503 -26 560 -37V126H0Z" />
        <path fill="url(#edge)" d="M0 99C173 204 244 -14 394 69C471 111 520 87 560 59V126H0Z" />
        <path fill="url(#arc)" d="M313 126Q394 30 560 112V126Z" opacity=".47" />
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            d={`M0 ${95 + i * 1.8} C174 ${207 + i * 1.6} 241 ${-24 + i * 4} 394 ${64 + i * 2} Q490 ${125 + i} 560 ${51 + i * 1.55}`}
            fill="none"
            stroke="#ecf9ff"
            opacity={0.33 - i * 0.012}
            stroke-width=".58"
          />
        ))}
      </svg>
    </div>
  )
}

function Question({ field: f }: { field: Field }) {
  const text = f.label || 'Untitled question'
  const attrs = { id: 'q-' + f.id, name: f.id, required: f.required }
  const label = (
    <>
      {text}
      {f.required && <span class="required"> *</span>}
    </>
  )
  if (f.kind === 'checkbox' || f.kind === 'radio')
    return (
      <fieldset>
        <legend>{label}</legend>
        {f.options.map((o, i) => (
          <label class="option" key={i}>
            <input name={f.id} type={f.kind} value={o} required={f.required && f.kind === 'radio'} />
            {o}
          </label>
        ))}
      </fieldset>
    )
  return (
    <div class="question">
      <label for={attrs.id}>{label}</label>
      {f.kind === 'textarea' ? (
        <textarea {...attrs} placeholder="Type your answer" maxLength={maxLength(f.kind)} rows={3} />
      ) : f.kind === 'select' ? (
        <select {...attrs}>
          <option value="" selected>
            Select an option
          </option>
          {f.options.map((o, i) => (
            <option key={i} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...attrs}
          type={f.kind}
          maxLength={maxLength(f.kind)}
          step={f.kind === 'number' ? 'any' : undefined}
          placeholder={
            f.kind === 'email'
              ? 'you@example.com'
              : f.kind === 'tel'
                ? '+60 12 345 6789'
                : f.kind === 'number'
                  ? 'Enter a number'
                  : text.toLowerCase().includes('name')
                    ? 'Enter your name'
                    : 'Your answer'
          }
        />
      )}
    </div>
  )
}

export function FormView({
  spec,
  slug,
  connected = [],
}: {
  spec: FormSpec
  slug?: string
  connected?: Channel[]
}) {
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: SubmitEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    try {
      const data = new FormData(e.currentTarget as HTMLFormElement)
      const values = Object.fromEntries(
        spec.fields.map((f) => [f.id, f.kind === 'checkbox' ? data.getAll(f.id) : data.get(f.id) || '']),
      )
      validateAnswers(spec, values)
      setBusy(true)
      if (slug) await request('/' + slug + '/answers', { values, company_site: data.get('company_site') })
      setDone(true)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  const tint = [
    'none',
    'hue-rotate(44deg)',
    'hue-rotate(105deg)',
    'hue-rotate(162deg)',
    'hue-rotate(-68deg)',
    'saturate(.38) brightness(.72)',
  ][colors.indexOf(spec.color)]
  return (
    <article class="paper" style={{ '--accent': spec.color, '--tint': tint }}>
      {spec.cover && <Cover />}
      {done ? (
        <div class="confirmation">
          <CheckCircle2 size={42} />
          <h2>{spec.thanks}</h2>
          {!slug && <p>Preview only. No response was sent.</p>}
          <button class="secondary" onClick={() => setDone(false)}>
            {slug ? 'Submit another response' : 'Back to preview'}
          </button>
        </div>
      ) : (
        <form class="render" onSubmit={submit}>
          <h2>{spec.title || 'Untitled form'}</h2>
          {spec.description && <p>{spec.description}</p>}
          <input name="company_site" tabIndex={-1} class="trap" aria-hidden="true" autoComplete="off" />
          {spec.fields.map((f) => (
            <Question field={f} key={f.id + f.kind} />
          ))}
          {slug && (
            <p class="privacy">
              Your answers go to the form creator
              {connected.length
                ? ' and their connected services (' + connected.map((c) => provider[c]).join(', ') + ')'
                : ''}
              . Never share passwords, payment details or verification codes.
            </p>
          )}
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
          <button class="send" type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle class="spin" size={17} />
            ) : (
              <>
                {spec.button || 'Submit'} <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>
      )}
    </article>
  )
}

export function Published({ slug }: { slug: string }) {
  const [data, setData] = useState<PublicForm>()
  const [error, setError] = useState('')
  useEffect(() => {
    request<PublicForm>('/' + slug)
      .then((result) => {
        document.title = result.form.title + ' · R4335 Forms'
        setData(result)
      })
      .catch((e) => setError(message(e)))
  }, [slug])
  return (
    <div class="published glacier">
      {data ? (
        <FormView spec={data.form} slug={slug} connected={data.channels} />
      ) : error ? (
        <section class="paper confirmation">
          <h2>{error}</h2>
          <p>Check the link with the form creator.</p>
        </section>
      ) : (
        <LoaderCircle size={28} class="spin" />
      )}
      <a href={isLocal ? '/forms/' : 'https://r4335.my/forms/'} class="powered">
        <Brand />
      </a>
      <a
        class="report"
        href={'mailto:contact@r4335.my?subject=' + encodeURIComponent('Report form ' + slug)}
      >
        Report this form
      </a>
    </div>
  )
}
