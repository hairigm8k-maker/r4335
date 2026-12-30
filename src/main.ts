const track = document.querySelector<HTMLElement>('.track')!
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const year = document.querySelector<HTMLElement>('#year')!
let setPlaying: ((playing: boolean) => void) | undefined

year.textContent = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
}).format(new Date())

function updateMotion() {
  const setting = new URLSearchParams(location.search).get('motion')
  const running = setting ? setting === 'on' : !reducedMotion.matches

  if (running && track.childElementCount === 1) {
    // Two copies keep the faded edges filled as one full group scrolls past.
    const group = track.firstElementChild!
    track.append(group.cloneNode(true), group.cloneNode(true))
  } else if (!running && track.childElementCount > 1) {
    track.replaceChildren(track.firstElementChild!)
  }

  document.documentElement.dataset.motion = running ? 'on' : 'off'
  setPlaying?.(running)
}

reducedMotion.addEventListener('change', updateMotion)
window.addEventListener('popstate', updateMotion)
updateMotion()

const canvas = document.querySelector<HTMLCanvasElement>('.stage')!
if (canvas.getContext('webgl2', { alpha: true, antialias: true })) {
  import('./hero')
    .then(({ createHero }) => createHero(canvas))
    .then((play) => {
      setPlaying = play
      play(document.documentElement.dataset.motion === 'on')
    })
    .catch((error) => console.warn('Using the still previews of the 3D models.', error))
}

const form = document.querySelector<HTMLFormElement>('.notify')
const emailInput = document.querySelector<HTMLInputElement>('#notify-email')
const websiteInput = document.querySelector<HTMLInputElement>('#notify-website')
const submitButton = form?.querySelector<HTMLButtonElement>('button[type="submit"]')
const statusText = document.querySelector<HTMLElement>('.notify-status')
const defaultStatus = statusText?.textContent ?? ''

function setStatus(message: string, state: '' | 'success' | 'error' = '') {
  if (!statusText) return
  statusText.textContent = message
  if (state) statusText.dataset.state = state
  else delete statusText.dataset.state
}

emailInput?.addEventListener('input', () => {
  if (emailInput.hasAttribute('aria-invalid')) {
    emailInput.removeAttribute('aria-invalid')
    if (statusText?.dataset.state === 'error') setStatus(defaultStatus)
  }
})

form?.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!emailInput || !submitButton || submitButton.disabled) return
  const email = emailInput.value.trim()
  if (!email || !emailInput.validity.valid) {
    emailInput.setAttribute('aria-invalid', 'true')
    setStatus('Please enter a valid email address.', 'error')
    emailInput.focus()
    return
  }

  emailInput.removeAttribute('aria-invalid')
  submitButton.disabled = true
  submitButton.textContent = 'Sending…'
  setStatus('Signing you up…')

  try {
    const response = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, website: websiteInput?.value ?? '' }),
    })
    const result = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (!response.ok || !result?.ok) {
      setStatus(result?.error || 'Could not send your email right now. Please try again.', 'error')
      return
    }
    emailInput.value = ''
    setStatus('Thanks for signing up! Check your inbox for a welcome email.', 'success')
  } catch {
    setStatus('Could not send your email right now. Please try again.', 'error')
  } finally {
    submitButton.disabled = false
    submitButton.textContent = 'Notify me'
  }
})
