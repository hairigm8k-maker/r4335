import test from 'node:test'
import assert from 'node:assert/strict'
import { NoColorSpace, PerspectiveCamera, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'
import { canopyCell, wingPoint } from '../src/skydiving/canopy.ts'
import { Flight, gates, tick, wind } from '../src/skydiving/flight.ts'
import { surfaceMaps } from '../src/skydiving/materials.ts'
import { CameraMotion } from '../src/skydiving/motion.ts'

const idle = { x: 0, z: 0, brake: false }

function descend(f, altitude, control = () => idle) {
  let steps = 0
  while (f.y > altitude && !f.done && steps < 30000) {
    f.step(control(f))
    steps++
  }
  assert.ok(steps < 30000)
}

function aim(f) {
  const power = 26 - 11 * f.spread
  return {
    x: ((f.goal.x - f.x) * 1.3 - wind.x) / power,
    z: ((f.goal.z - f.z) * 1.3 - wind.z + 7.5 * (1 - f.spread)) / power,
    brake: f.y < 9,
  }
}

test('a complete jump can pass all gates and reach the centre of the landing pad', () => {
  const f = new Flight()
  f.action()
  descend(f, 230, aim)
  assert.equal(f.rings, gates.length)
  f.action()
  descend(f, 0, aim)
  assert.equal(f.phase, 'landed')
  assert.ok(f.distance < 2)
  assert.ok(f.score > 1950)
  const frozen = { ...f }
  f.step(idle)
  assert.deepEqual({ ...f }, frozen)
})

test('opening is altitude gated, takes 1.8 seconds and cannot be reset', () => {
  const f = new Flight()
  f.step(idle)
  assert.equal(f.elapsed, 0)
  f.action()
  f.action()
  assert.equal(f.phase, 'dive')
  descend(f, 590)
  f.action()
  const at = f.openedAt
  for (let i = 0; i < Math.round(1.8 / tick) - 1; i++) f.step(idle)
  assert.equal(f.phase, 'opening')
  f.action()
  assert.equal(f.openedAt, at)
  f.step(idle)
  f.step(idle)
  assert.equal(f.phase, 'glide')
  assert.equal(f.spread, 1)
})

test('missing the deployment window or opening too late ends the run', () => {
  for (const h of [0, 20]) {
    const f = new Flight()
    f.action()
    descend(f, h)
    if (h) f.action()
    descend(f, 0)
    assert.equal(f.phase, 'crash')
  }
})

test('identical fixed-step controls give the same approach at 30 and 60 FPS', () => {
  function fly(fps) {
    const f = new Flight()
    f.action()
    for (let frame = 0; frame < fps * 41; frame++) {
      if (frame === fps * 30) f.action()
      for (let i = 0; i < Math.round(1 / tick / fps); i++) f.step(aim(f))
    }
    return f
  }
  assert.deepEqual(fly(30), fly(60))
})

test('inflated canopy skins meet at the trailing edge and share every suspension point', () => {
  const p = new Vector3(), a = new Vector3(), b = new Vector3()
  for (let cell=0; cell<10; cell++) {
    const geometry = canopyCell(cell)
    const { position, normal, uv, color } = geometry.attributes
    assert.equal(position.count, uv.count)
    assert.equal(position.count, color.count)
    assert.ok(normal.array.every(Number.isFinite))
    for (const u of [cell/5-1, (cell+1)/5-1]) {
      assert.ok(wingPoint(a,u,1,true).equals(wingPoint(b,u,1,false)))
      assert.ok(wingPoint(a,u,0,true).y > wingPoint(b,u,0,false).y)
      for (const t of [.1,.9]) {
        wingPoint(a,u,t,false)
        let d = Infinity
        for (let i=0;i<position.count;i++) d=Math.min(d,a.distanceTo(p.fromBufferAttribute(position,i)))
        assert.ok(d<1e-6)
      }
    }
    geometry.dispose()
  }
})

test('PBR tiles separate sRGB colour and linear normal and ORM channels', () => {
  for (const name of ['tread','ripstop','paint','webbing']) {
    const { map, normalMap, aoMap, roughnessMap, metalnessMap } = surfaceMaps(name)
    assert.equal(map.colorSpace,SRGBColorSpace)
    assert.equal(aoMap,roughnessMap)
    assert.equal(aoMap,metalnessMap)
    assert.equal(aoMap.colorSpace,NoColorSpace)
    assert.equal(normalMap.colorSpace,NoColorSpace)
    for (const tile of [map,normalMap,aoMap]) {
      assert.equal(tile.wrapS,RepeatWrapping)
      assert.equal(tile.wrapT,RepeatWrapping)
      assert.ok(tile.generateMipmaps)
    }
    const data=normalMap.image.data, orm=aoMap.image.data
    let metal=0, min=255, max=0
    for (let i=0;i<data.length;i+=4) {
      const length=Math.hypot(data[i]-127.5,data[i+1]-127.5,data[i+2]-127.5)/127.5
      assert.ok(Math.abs(length-1)<.008)
      min=Math.min(min,orm[i+1])
      max=Math.max(max,orm[i+1])
      metal=Math.max(metal,orm[i+2])
    }
    assert.ok(max>min)
    assert.equal(metal>0,name==='tread' || name==='paint')
  }
})

test('motion blur reprojects using depth and resets across stills and camera cuts', () => {
  const camera = new PerspectiveCamera(64,16/9,.055,32000)
  const motion = new CameraMotion()
  camera.position.set(-60,1400,175)
  camera.updateMatrixWorld()
  const world = new Vector3(12,1298,-40)
  const previous = world.clone().project(camera)
  assert.equal(motion.sample(camera,1/60,false,true),0)
  camera.position.y-=1
  camera.rotation.y+=.02
  camera.fov=66
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  assert.ok(motion.sample(camera,1/60,false,true)>0)
  const reprojection=world.project(camera).applyMatrix4(motion.transform)
  assert.ok(previous.distanceTo(reprojection)<1e-8)
  assert.equal(motion.sample(camera,.016,true,true),0)
  assert.equal(motion.sample(camera,0,true,false),0)
  assert.equal(motion.sample(camera,.016,true,true),0)
  assert.equal(motion.sample(camera,.4,true,true),0)
  camera.position.z+=50
  camera.updateMatrixWorld()
  assert.equal(motion.sample(camera,.016,true,true),0)
  motion.reset()
  assert.equal(motion.sample(camera,.016,true,true),0)
})
