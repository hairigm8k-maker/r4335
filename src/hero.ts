import {
  ACESFilmicToneMapping,
  AnimationMixer,
  EquirectangularReflectionMapping,
  Group,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import modelUrl from '../assets/R4335-Animated.glb?url'
import courtUrl from '../assets/footprint_court_2k.exr?url'

export async function createHero(canvas: HTMLCanvasElement) {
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

  function render() {
    renderer.render(scene, camera)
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
    const size = canvas.clientWidth
    if (!size) return
    const resolution = Math.min(Math.max(devicePixelRatio, 1.5), 2, 1440 / size)
    renderer.setDrawingBufferSize(size, size, resolution)
    render()
  }

  let drag: { id: number; x: number; start: number } | undefined
  canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX, start: pivot.rotation.y }
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return
    pivot.rotation.y = drag.start + (event.clientX - drag.x) * Math.PI * 2 / canvas.clientWidth
    render()
  })
  canvas.addEventListener('lostpointercapture', () => { drag = undefined })
  canvas.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    pivot.rotation.y += (event.key === 'ArrowLeft' ? -1 : 1) * Math.PI / 12
    render()
  })
  canvas.addEventListener('webglcontextlost', () => {
    canvas.classList.remove('ready')
    cancelAnimationFrame(frame)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    resize()
    canvas.classList.add('ready')
    syncPlayback()
  })

  resize()
  new ResizeObserver(resize).observe(canvas)
  document.addEventListener('visibilitychange', syncPlayback)
  canvas.classList.add('ready')
  canvas.title = 'Drag or use the arrow keys to rotate'
  return (running: boolean) => {
    playing = running
    syncPlayback()
  }
}
