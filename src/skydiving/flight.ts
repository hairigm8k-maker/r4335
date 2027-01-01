// World axes in metres. Positive X is east and negative Z is north.
export const wind = { x: 1.7, z: -.55 }
export const gates = [
  { x: -58, y: 1400, z: 175, radius: 37 },
  { x: 34, y: 915, z: 103, radius: 33 },
  { x: -18, y: 470, z: 39, radius: 29 },
]
export const landing = { x: 0, y: 0, z: 0, radius: 15 }
export const exitHeight = 1800
export const deployHeight = 600
export const inflation = 1.8
export const tick = 1 / 120
export const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n))
export const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))
export const approach = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt))
export type Phase = 'door' | 'dive' | 'opening' | 'glide' | 'landed' | 'crash'
export type Input = { x: number; z: number; brake: boolean }

export class Flight {
  phase: Phase = 'door'
  x = -90
  z = 282
  y = exitHeight
  vx = 0
  vz = -21
  down = 0
  elapsed = 0
  openedAt = 0
  gate = 0
  rings = 0
  score = 0
  hit = false

  get spread() { return this.openedAt ? ease((this.elapsed - this.openedAt) / inflation) : 0 }
  get done() { return this.phase === 'landed' || this.phase === 'crash' }
  get goal() { return gates[this.gate] ?? landing }
  get distance() { return Math.hypot(this.x, this.z) }

  action() {
    if (this.phase === 'door') this.phase = 'dive'
    else if (this.phase === 'dive' && this.y <= deployHeight) {
      this.openedAt = this.elapsed
      this.phase = 'opening'
    }
  }

  step(input: Input) {
    if (this.phase === 'door' || this.done) return
    this.elapsed += tick
    const spread = this.spread
    if (this.phase === 'opening' && spread === 1) this.phase = 'glide'
    const brake = input.brake && this.phase === 'glide'
    const power = brake ? 6 : 26 - 11 * spread
    const gain = power / Math.max(1, Math.hypot(input.x, input.z))
    const drift = 7.5 * (1 - spread)
    this.vx = approach(this.vx, wind.x + gain * input.x, 2.6, tick)
    this.vz = approach(this.vz, wind.z - drift + gain * input.z, 1.8, tick)
    this.x = clamp(this.x + this.vx * tick, -820, 820)
    this.z = clamp(this.z + this.vz * tick, -820, 820)
    // Arcade drag model. Opening changes drag continuously, independently of render FPS.
    const terminal = 61 - spread * (brake ? 56.8 : 53.4)
    this.down += tick * 9.81 * (1 - (this.down / terminal) ** 2)
    this.y = Math.max(0, this.y - this.down * tick)
    const next = gates[this.gate]
    if (next && this.y <= next.y) {
      this.hit = Math.hypot(this.x - next.x, this.z - next.z) <= next.radius
      if (this.hit) {
        this.rings++
        this.score += 250
      }
      this.gate++
    }
    if (!this.y) {
      this.phase = spread === 1 && this.down < 10 ? 'landed' : 'crash'
      if (this.phase === 'landed') {
        this.score += Math.round(200 + 1000 * Math.exp(-this.distance / 30))
        if (this.down < 6) this.score += 100
      }
    }
  }
}
