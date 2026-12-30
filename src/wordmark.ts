import { MathUtils, OrthographicCamera, Scene, type Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import wordmarkUrl from '../assets/R4335-MY.glb?url'

export async function loadWordmark(court: Texture) {
  const model = await new GLTFLoader().loadAsync(wordmarkUrl)
  const scene = new Scene()
  scene.environment = court
  scene.environmentRotation.y = Math.PI
  scene.add(model.scene)

  // Match the 9:2 poster and leave room for the letters to rotate.
  const camera = new OrthographicCamera(-1.08, 1.08, 0.24, -0.24, 0.1, 10)
  camera.position.z = 4
  const letters = model.scene.children[0].children.map((node) => ({
    node,
    baseline: node.position.y,
    delay: 0.15 + node.userData.order * 0.145,
  }))

  function flip(seconds: number) {
    const time = seconds % 5.4
    for (const { node, baseline, delay } of letters) {
      // Ease through one full turn, then hold the wordmark still between cycles.
      const phase = (time - delay) / 1.18
      const lift = phase > 0 && phase < 1 ? Math.sin(phase * Math.PI) ** 2 : 0
      node.position.y = baseline + lift * 0.019
      node.rotation.x = -2 * Math.PI * MathUtils.smoothstep(phase, 0, 1)
    }
  }

  return { scene, camera, flip }
}
