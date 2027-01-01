import test from 'node:test'
import assert from 'node:assert/strict'
import { Flight, gates, tick, wind } from '../src/skydiving/flight.ts'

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
