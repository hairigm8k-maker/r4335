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
