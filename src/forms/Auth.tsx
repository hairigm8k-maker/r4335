import { type ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ArrowUpRight, LoaderCircle, LockKeyhole } from 'lucide-preact'
import type { Profile, Session } from './model'
import { Brand, Modal, request, message, setAccount } from './ui'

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

function EmailLogin({ session }: { session: Session }) {
  const [email, setEmail] = useState('')
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''))
  const [sent, setSent] = useState(false)
  const [busy, working] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'processing' | 'success' | 'error'>('idle')
  const [error, fail] = useState('')
  const claim = useRef<HTMLInputElement>(null)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const code = digits.join('')
  async function sendCode(e: Event) {
    e.preventDefault()
    working(true)
    fail('')
    try {
      await request('/auth/email/request', { email: email.trim() })
      setSent(true)
      setDigits(Array(6).fill(''))
      setPhase('idle')
      setTimeout(() => boxes.current[0]?.focus(), 50)
    } catch (err) {
      fail(message(err))
    } finally {
      working(false)
    }
  }
  async function verifyCode(value: string) {
    if (value.length !== 6 || phase === 'processing' || phase === 'success') return
    working(true)
    setPhase('processing')
    fail('')
    try {
      await request('/auth/email/verify', {
        email: email.trim(),
        code: value,
        claim: claim.current?.checked === true,
      })
      setPhase('success')
      setTimeout(() => location.reload(), 750)
    } catch (err) {
      setPhase('error')
      fail(message(err))
      working(false)
      setTimeout(() => setPhase('idle'), 450)
    }
  }
  function setDigit(index: number, value: string) {
    const clean = value.replace(/\D/g, '')
    if (!clean) {
      const next = [...digits]
      next[index] = ''
      setDigits(next)
      return
    }
    const next = [...digits]
    clean
      .slice(0, 6 - index)
      .split('')
      .forEach((digit, offset) => {
        next[index + offset] = digit
      })
    setDigits(next)
    setPhase('idle')
    fail('')
    const focusIndex = Math.min(index + clean.length, 5)
    boxes.current[focusIndex]?.focus()
    boxes.current[focusIndex]?.select()
    if (next.every(Boolean)) void verifyCode(next.join(''))
  }
  return (
    <div class="email-login">
      {session.hasLegacy && (
        <label class="row claim">
          <input type="checkbox" ref={claim} />
          Move my existing forms from this browser to this account.
        </label>
      )}
      {!sent ? (
        <form onSubmit={sendCode}>
          <label>
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onInput={(e) => setEmail(e.currentTarget.value)}
            />
          </label>
          <button class="primary wide" type="submit" disabled={busy}>
            {busy ? 'Sending code…' : 'Email me a 6-digit code'}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void verifyCode(code)
          }}
        >
          <p class="sent-note">
            We sent a 6-digit code to <b>{email.trim()}</b>. It expires in 10 minutes.
          </p>
          <div>
            <span class="otp-label" id="otp-label">
              Verification code
            </span>
            <div
              class={'otp-boxes' + (phase === 'error' ? ' otp-shake' : '')}
              role="group"
              aria-labelledby="otp-label"
            >
              {digits.map((digit, index) => (
                <input
                  key={index + '-' + digit}
                  ref={(el) => {
                    boxes.current[index] = el
                  }}
                  class={
                    'otp-box' +
                    (digit && phase === 'idle' ? ' otp-trail' : '') +
                    (phase === 'processing' ? ' otp-processing' : '') +
                    (phase === 'success' ? ' otp-trail-success otp-bounce' : '')
                  }
                  style={
                    { '--otp-wave-index': index, '--otp-trail-index': index } as Record<
                      string,
                      number
                    >
                  }
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  aria-label={'Digit ' + (index + 1)}
                  maxLength={index === 0 ? 6 : 1}
                  value={digit}
                  disabled={phase === 'processing' || phase === 'success'}
                  onInput={(e) => setDigit(index, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Backspace' && !digits[index] && index > 0) {
                      boxes.current[index - 1]?.focus()
                      boxes.current[index - 1]?.select()
                    }
                    if (e.key === 'ArrowLeft' && index > 0) boxes.current[index - 1]?.focus()
                    if (e.key === 'ArrowRight' && index < 5) boxes.current[index + 1]?.focus()
                  }}
                  onPaste={(e) => {
                    e.preventDefault()
                    setDigit(0, e.clipboardData?.getData('text') || '')
                  }}
                />
              ))}
            </div>
          </div>
          <div class="error-reveal" data-shown={error ? '' : undefined}>
            <div>
              {error && (
                <p class="error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
          <button class="primary wide" type="submit" disabled={busy || code.length !== 6}>
            {phase === 'success'
              ? 'Verified'
              : phase === 'processing'
                ? 'Verifying…'
                : 'Verify and sign in'}
          </button>
          <div class="code-actions">
            <button type="button" class="link" disabled={busy} onClick={sendCode}>
              Resend code
            </button>
            <button
              type="button"
              class="link"
              disabled={busy}
              onClick={() => {
                setSent(false)
                setDigits(Array(6).fill(''))
                setPhase('idle')
                fail('')
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}
      {error && !sent && (
        <p class="error" role="alert">
          {error}
        </p>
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
          <h1>Sign in to R4335 Forms</h1>
          <p>Register or sign in with your email — we will send a 6-digit verification code. No password needed.</p>
          {error ? (
            <Retry error={error} />
          ) : session ? (
            <>
              <EmailLogin session={session} />
              <p class="divider"><span>or</span></p>
              <GoogleButton session={session} />
            </>
          ) : (
            <Loading text="Checking your session" />
          )}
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
