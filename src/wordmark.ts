import { OrthographicCamera, Scene, type Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import wordmarkUrl from '../assets/R4335-MY.glb?url'

export async function loadWordmark(court: Texture) {
  const model = await new GLTFLoader().loadAsync(wordmarkUrl)
  const scene = new Scene()
  scene.environment = court
  scene.environmentRotation.y = Math.PI
  scene.add(model.scene)

  // Match the 9:2 poster and leave headroom for the crest of the wave.
  const camera = new OrthographicCamera(-1.08, 1.08, 0.24, -0.24, 0.1, 10)
  camera.position.z = 4
  const letters = model.scene.children[0].children.map((node) => ({
    node,
    baseline: node.position.y,
    delay: node.userData.order * 0.14,
  }))

  function wave(seconds: number) {
    const time = seconds % 7
    for (const { node, baseline, delay } of letters) {
      // A smooth rise and return, then a pause with the full name aligned.
      const phase = (time - delay) / 1.65
      const lift = phase > 0 && phase < 1 ? Math.sin(phase * Math.PI) ** 2 : 0
      node.position.y = baseline + lift * 0.045
      node.rotation.x = -lift * 0.23
    }
  }

  return { scene, camera, wave }
}
