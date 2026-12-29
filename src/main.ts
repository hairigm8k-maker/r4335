const track = document.querySelector<HTMLElement>('.track')!
const motion = document.querySelector<HTMLAnchorElement>('#motion')!
const motionLabel = motion.querySelector('span')!
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const year = document.querySelector<HTMLElement>('#year')!
let setPlaying: ((playing: boolean) => void) | undefined

year.textContent = new Intl.DateTimeFormat('en-GB', {
  year: 'numeric',
  timeZone: 'Asia/Kuala_Lumpur',
}).format(new Date())

function updateMotion() {
  const url = new URL(location.href)
  const setting = url.searchParams.get('motion')
  const running = setting ? setting === 'on' : !reducedMotion.matches

  if (running && track.childElementCount === 1) {
    // Two copies keep the faded edges filled as one full group scrolls past.
    const group = track.firstElementChild!
    track.append(group.cloneNode(true), group.cloneNode(true))
  }

  document.documentElement.dataset.motion = running ? 'on' : 'off'
  setPlaying?.(running)
  motionLabel.textContent = running ? 'Pause motion' : 'Resume motion'
  url.searchParams.set('motion', running ? 'off' : 'on')
  motion.href = url.href
  motion.hidden = false
}

motion.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  history.replaceState(null, '', motion.href)
  updateMotion()
})

reducedMotion.addEventListener('change', updateMotion)
window.addEventListener('popstate', updateMotion)
updateMotion()

const canvas = document.querySelector<HTMLCanvasElement>('.sculpture canvas')!
if (canvas.getContext('webgl2', { alpha: true, antialias: true })) {
  import('./hero')
    .then(({ createHero }) => createHero(canvas))
    .then((play) => {
      setPlaying = play
      play(document.documentElement.dataset.motion === 'on')
    })
    .catch((error) => console.warn('Using the still image of Interlock.', error))
}
