import { type ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowUpRight, Check, CircleCheck, Inbox, Link2, LoaderCircle, LockKeyhole, MousePointer2, Plug } from 'lucide-preact'
import type { Profile, Session } from './model'
import { Brand, Cover, Modal, request, message, setAccount } from './ui'
import { DestinationIcon } from './Connect'

type GoogleIdentity = {
  initialize: (options: {
    client_id: string
    nonce: string
    callback: (response: { credential: string }) => void
    auto_select: false
    ux_mode: 'popup'
  }) => void
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } }
  }
}

function GoogleButton({ session }: { session: Session }) {
  const container = useRef<HTMLDivElement>(null)
  const claim = useRef<HTMLInputElement>(null)
  const [error, fail] = useState('')
  const [busy, working] = useState(false)
  useEffect(() => {
    const { clientId, nonce } = session
    if (!clientId || !nonce) return
    const script = document.createElement('script')
    let active = true
    async function signIn({ credential }: { credential: string }) {
      if (!active) return
      working(true)
      try {
        await request('/auth/google', { credential, claim: claim.current?.checked === true })
        // Give the editor its own page without the sign-in SDK.
        location.reload()
      } catch (e) {
        fail(message(e))
        working(false)
      }
    }
    function initialize() {
      if (!active || !container.current || !clientId || !nonce) return
      const google = window.google?.accounts.id
      if (!google) {
        fail('Google sign-in could not load.')
        return
      }
      google.initialize({
        client_id: clientId,
        nonce,
        callback: signIn,
        auto_select: false,
        ux_mode: 'popup',
      })
      google.renderButton(container.current, {
        theme: 'outline',
        size: 'large',
        width: Math.min(400, container.current.clientWidth),
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'left',
      })
    }
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = initialize
    script.onerror = () => fail('Could not load Google sign-in. Check your connection or browser settings.')
    document.head.append(script)
    return () => {
      active = false
      script.remove()
    }
  }, [session])
  if (!session.clientId)
    return (
      <p class="notice" role="status">
        Google sign-in is being set up. Please try again later.
      </p>
    )
  return (
    <div class="google-access">
      {session.hasLegacy && (
        <label class="row">
          <input type="checkbox" ref={claim} />
          Move my existing forms from this browser to the Google account I select.
        </label>
      )}
      {error ? (
        <Retry error={error} />
      ) : busy ? (
        <Loading text="Verifying your account" />
      ) : (
        <div class="google-button" ref={container} />
      )}
    </div>
  )
}

function Loading({ text }: { text: string }) {
  return (
    <p class="row" role="status">
      <LoaderCircle size={18} class="spin" />
      {text}
    </p>
  )
}

function Retry({ error }: { error: string }) {
  return (
    <p class="error" role="alert">
      {error}{' '}
      <button class="link" onClick={() => location.reload()}>
        Try again
      </button>
    </p>
  )
}

function Showcase() {
  return (
    <div class="showcase glacier" aria-hidden="true">
      <div class="showcase-art">
        <div class="sample-form">
          <Cover />
          <div class="sample-content">
            <h2>Event registration</h2>
            <p>Reserve your spot for our next meetup.</p>
            <b>Full name</b>
            <div class="sample-input">Alex Lee</div>
            <b>Which session works for you?</b>
            <div class="row">
              <span class="sample-choice">
                <Check size={15} /> Morning
              </span>
              <span class="sample-choice">Afternoon</span>
            </div>
            <div class="sample-submit">
              Register <ArrowUpRight size={17} />
              <MousePointer2 size={29} fill="#17243e" stroke="white" />
            </div>
          </div>
        </div>
        <div class="response-toast row">
          <span>
            <CircleCheck size={23} />
          </span>
          <div>
            <b>New response</b>
            <small>Event registration</small>
          </div>
        </div>
        <div class="destinations row">
          {(['sheets', 'discord', 'telegram', 'webhook'] as const).map((channel) => (
            <DestinationIcon key={channel} channel={channel} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function Auth({ children }: { children: (user: Profile) => ComponentChildren }) {
  const [privacy, showPrivacy] = useState(false)
  const [session, update] = useState<Session>()
  const [error, fail] = useState('')
  useEffect(() => {
    request<Session>('/auth/session')
      .then((data) => {
        setAccount(data.user?.id || '')
        update(data)
      })
      .catch((e) => fail(message(e)))
    function reload() {
      location.reload()
    }
    function restored(event: PageTransitionEvent) {
      if (event.persisted) reload()
    }
    window.addEventListener('forms-sign-out', reload)
    window.addEventListener('pageshow', restored)
    window.addEventListener('storage', accountChange)
    function accountChange(event: StorageEvent) {
      if (event.key === 'r4335.forms.logout') reload()
    }
    return () => {
      window.removeEventListener('forms-sign-out', reload)
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('storage', accountChange)
    }
  }, [])
  if (session?.user) return <>{children(session.user)}</>
  return (
    <main class="sign-in">
      <div class="access">
        <a href="/" class="brand-link" title="R4335.my">
          <Brand />
        </a>
        <section>
          <p class="eyebrow"><span class="dot" /> R4335 Forms</p>
          <h1>
            Build forms.
            <br />
            <span>Stay connected.</span>
          </h1>
          <p>Sign in with Google to create forms, share links and send responses to your favourite apps.</p>
          {error ? (
            <Retry error={error} />
          ) : session ? (
            <GoogleButton session={session} />
          ) : (
            <Loading text="Checking your session" />
          )}
          <ul class="login-features">
            <li><Link2 size={15} /> Publish a link in minutes</li>
            <li><Plug size={15} /> Send replies to your apps</li>
            <li><Inbox size={15} /> Read responses anywhere</li>
          </ul>
          <p class="hint row">
            <LockKeyhole size={14} />
            Only creators sign in. Anyone with a published link can respond.
          </p>
        </section>
        <footer>
          <button onClick={() => showPrivacy(true)}>Privacy</button>
          <a href="/privacy/">Privacy policy</a>
          <a href="mailto:contact@r4335.my">
            Contact support <ArrowUpRight size={14} />
          </a>
        </footer>
      </div>
      <Showcase />
      {privacy && (
        <Modal title="How we use your data" close={() => showPrivacy(false)}>
          <p>
            We use your Google account ID to identify your forms. Your name and email appear in your account
            menu. A session cookie keeps you signed in for up to seven days.
          </p>
          <p>
            We store drafts, published forms and responses in Cloudflare D1. Unsaved edits may also stay in
            this browser tab. Connection credentials are encrypted before storage.
          </p>
          <p>
            Anyone with a published link can view the open form. Submissions go to its creator and the
            services they connect. Deleting a form removes its responses and connections here. Copies sent
            to other services stay there.
          </p>
          <p>
            For help with your data, email{' '}
            <a class="link" href="mailto:contact@r4335.my">
              contact@r4335.my
            </a>
            .
          </p>
        </Modal>
      )}
    </main>
  )
}
