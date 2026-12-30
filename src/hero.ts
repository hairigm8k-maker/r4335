import {
  ACESFilmicToneMapping,
  AnimationMixer,
  EquirectangularReflectionMapping,
  Group,
  PerspectiveCamera,
  Scene,
  Vector4,
  WebGLRenderer,
  type Camera,
} from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from '../assets/R4335-Animated.glb?url'
import courtUrl from '../assets/footprint_court_2k.exr?url'
import { loadWordmark } from './wordmark'

export async function createHero(canvas: HTMLCanvasElement) {
  const page = canvas.parentElement!
  const sculpture = page.querySelector<HTMLElement>('.sculpture')!
  const poster = sculpture.querySelector('img')!
  const logo = page.querySelector<HTMLImageElement>('.wordmark')!
  const [model, court] = await Promise.all([
    new GLTFLoader().loadAsync(modelUrl),
    new EXRLoader().loadAsync(courtUrl),
  ])
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  const scene = new Scene()
  court.mapping = EquirectangularReflectionMapping
  scene.environment = court

  const camera = new PerspectiveCamera(28, 1, 0.1, 20)
  // Clear the whole 1.51-unit animation radius, including arbitrary drag angles.
  camera.position.z = 6.4

  // User rotation is independent of the position and rotation tracks in the GLB.
  const pivot = new Group()
  pivot.add(model.scene)
  scene.add(pivot)
  const mixer = new AnimationMixer(model.scene)
  mixer.clipAction(model.animations[0]).play()

  let playing = false
  let frame = 0
  let previousTime = 0
  let wordmark: Awaited<ReturnType<typeof loadWordmark>> | undefined
  let wordmarkStart = 0
  const heroView = new Vector4()
  const logoView = new Vector4()

  // Share one WebGL context and one filtered environment across the two views.
  function draw(view: Vector4, world: Scene, eye: Camera) {
    renderer.setViewport(view)
    renderer.setScissor(view)
    renderer.render(world, eye)
  }

  function render() {
    draw(heroView, scene, camera)
    if (wordmark) {
      wordmark.flip(playing ? mixer.time - wordmarkStart : 0)
      draw(logoView, wordmark.scene, wordmark.camera)
    }
  }

  function tick(now: number) {
    mixer.update((now - previousTime) / 1000)
    previousTime = now
    render()
    frame = requestAnimationFrame(tick)
  }

  function syncPlayback() {
    cancelAnimationFrame(frame)
    if (playing && !document.hidden && !renderer.getContext().isContextLost()) {
      previousTime = performance.now()
      frame = requestAnimationFrame(tick)
    }
  }

  function resize() {
    // Fit the transparent canvas to the union of the two poster rectangles.
    const parent = page.getBoundingClientRect()
    const hero = poster.getBoundingClientRect()
    const mark = logo.getBoundingClientRect()
    const left = Math.min(hero.left, mark.left)
    const right = Math.max(hero.right, mark.right)
    const width = right - left
    const height = mark.bottom - hero.top
    if (!width || height <= 0) return
    canvas.style.left = `${left - parent.left}px`
    canvas.style.top = `${hero.top - parent.top}px`
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    const resolution = Math.min(Math.max(devicePixelRatio, 1.5), 2, 1800 / Math.max(width, height))
    renderer.setDrawingBufferSize(width, height, resolution)
    renderer.setScissorTest(true)
    // WebGL measures the viewport from the lower left corner.
    heroView.set(hero.left - left, mark.bottom - hero.bottom, hero.width, hero.height)
    logoView.set(mark.left - left, 0, mark.width, mark.height)
    render()
  }

  let drag: { id: number; x: number; start: number } | undefined
  sculpture.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return
    sculpture.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX, start: pivot.rotation.y }
  })
  sculpture.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return
    pivot.rotation.y = drag.start + (event.clientX - drag.x) * Math.PI * 2 / poster.clientWidth
    render()
  })
  sculpture.addEventListener('lostpointercapture', () => { drag = undefined })
  sculpture.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    pivot.rotation.y += (event.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12
    render()
  })

  function showModels(ready: boolean) {
    logo.classList.toggle('ready', ready && !!wordmark)
    sculpture.classList.toggle('ready', ready)
    sculpture.tabIndex = ready ? 0 : -1
  }
  canvas.addEventListener('webglcontextlost', () => {
    showModels(false)
    cancelAnimationFrame(frame)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    resize()
    showModels(true)
    syncPlayback()
  })

  resize()
  const observer = new ResizeObserver(resize)
  for (const element of [page, poster, logo]) observer.observe(element)
  document.addEventListener('visibilitychange', syncPlayback)
  sculpture.title = 'Drag or use the arrow keys to rotate'
  sculpture.setAttribute('role', 'img')
  sculpture.setAttribute('aria-label', `${poster.alt}. ${sculpture.title}.`)
  showModels(true)

  loadWordmark(court)
    .then((mark) => {
      wordmark = mark
      wordmarkStart = mixer.time
      if (renderer.getContext().isContextLost()) return
      render()
      logo.classList.add('ready')
    })
    .catch((error) => console.warn('Using the still image of the R4335.my wordmark.', error))

  return (running: boolean) => {
    playing = running
    if (!running) render()
    syncPlayback()
  }
}
