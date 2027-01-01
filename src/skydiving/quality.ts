import { clamp } from './flight'

export const names = ['Performance', 'Balanced', 'High', 'Ultra']
export const levels = [
  { fps: 30, low: .65, scale: .85, texture: 1024, shadow: 1024, samples: 0, particles: 80 },
  { fps: 30, low: .75, scale: .95, texture: 2048, shadow: 2048, samples: 8, particles: 160 },
  { fps: 60, low: .80, scale: 1, texture: 4096, shadow: 4096, samples: 15, particles: 320 },
  { fps: 60, low: .90, scale: 1, texture: 8192, shadow: 4096, samples: 24, particles: 512 },
]
export const defaults = {
  preset: 'Auto', display: 0, scale: 0, texture: 0, shadow: 0, photo: 7680,
  bloom: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, fov: true, shake: false, time: 0, sound: true,
}
export type Settings = typeof defaults
export const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent) || matchMedia('(pointer:coarse)').matches
const key = 'skyMY.graphics.1'
export function settings(): Settings {
  const config = { ...defaults }
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    for (const [k, value] of Object.entries(config)) {
      if (typeof data[k] === typeof value) Object.assign(config, { [k]: data[k] })
    }
    if (![...names, 'Auto'].includes(config.preset)) config.preset = 'Auto'
    if (![1920, 3840, 7680].includes(config.photo)) config.photo = 7680
  } catch { /* Storage can be disabled. */ }
  return config
}
export function save(options: Settings) {
  try { localStorage.setItem(key, JSON.stringify(options)) } catch { /* Session only */ }
}

type GL = WebGL2RenderingContext
export function capabilities(gl: GL) {
  const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    ...gl.getParameter(gl.MAX_VIEWPORT_DIMS))
  const hdr = !!gl.getExtension('EXT_color_buffer_float') && !!gl.getExtension('OES_texture_float_linear')
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || (mobile ? 4 : 8)
  const budget = Math.min(mobile ? 384 : 1024, memory * (mobile ? 48 : 128))
  const compression = gl.getExtension('WEBGL_compressed_texture_astc') ? 'ASTC' :
    gl.getExtension('WEBGL_compressed_texture_etc') ? 'ETC2' : '–'
  return { limit, hdr, budget, compression }
}
export type Caps = ReturnType<typeof capabilities>

export function estimate(w: number, h: number, shadow: number, hdr: boolean) {
  // HDR + depth, presentation/back buffers, depth shadow map, environment, geometry and textures.
  return Math.ceil((w * h * (hdr ? 20 : 16) + shadow * shadow * 8) / 1048576 + 72)
}

export class Budget {
  level = 1
  native = false
  scale = levels[1].scale
  p95 = 0
  fps = 0
  cpu = 0
  gpu = 0
  private slow = 0
  private fast = 0
  private frames: number[] = []
  private ms = 0
  private work = 0
  options: Settings
  caps: Caps

  constructor(config: Settings, caps: Caps) {
    this.options = config
    this.caps = caps
    this.reset()
  }

  get quality() { return levels[this.level] }
  get texture() { return Math.min(this.caps.limit, this.options.texture || this.quality.texture) }
  get shadow() {
    let px = this.options.shadow || this.quality.shadow
    while (px > 1024 && (px > this.caps.limit ||
        estimate(this.width, this.height, px, this.caps.hdr) > this.caps.budget)) px /= 2
    return Math.min(this.caps.limit, px)
  }
  width = 0
  height = 0
  output = [0, 0]

  reset() {
    this.native = false
    this.level = this.options.preset === 'Auto' ? (mobile ? 1 : 2) : Math.max(0, names.indexOf(this.options.preset))
    this.scale = this.options.scale || this.quality.scale
    this.slow = this.fast = this.ms = this.work = 0
    this.frames = []
  }

  size(w: number, h: number) {
    const maxSide = this.caps.limit
    const dpr = Math.min(devicePixelRatio, (this.options.display || maxSide) / Math.max(w, h))
    this.output = [Math.round(w * dpr), Math.round(h * dpr)]
    const maxPixels = Math.min(mobile ? 2800000 : 8300000, Math.max(1, this.caps.budget - 90) * 1048576 / 24)
    const ratio = Math.min(this.scale * dpr, Math.sqrt(maxPixels / (w * h)), maxSide / Math.max(w, h))
    this.width = this.native ? 7680 : Math.max(2, Math.round(w * ratio))
    this.height = this.native ? 4320 : Math.max(2, Math.round(h * ratio))
    if (this.native) this.output = [7680, 4320]
  }

  sample(frame: number, cpu: number, opening: boolean) {
    if (frame <= 0 || frame > 1000) return false
    this.frames.push(frame)
    this.ms += frame
    this.work += cpu
    if (this.ms < 1000) return false
    this.frames.sort((a, b) => a - b)
    this.p95 = this.frames[Math.ceil(.95 * this.frames.length) - 1]
    this.fps = this.frames.length * 1000 / this.ms
    this.cpu = this.work / this.frames.length
    const target = 1000 / (this.native ? 30 : this.quality.fps)
    this.slow = !opening && this.p95 > 1.10 * target ? this.slow + this.ms : 0
    this.fast = !opening && this.p95 < .85 * target ? this.fast + this.ms : 0
    this.frames = []
    this.ms = this.work = 0
    if (this.native && this.slow >= 3000) {
      this.reset()
      return true
    }
    if (this.native || this.options.preset !== 'Auto') return false
    const previous = this.level, prevScale = this.scale
    if (this.slow >= 3000) {
      if ((this.cpu >= target || this.quality.samples || this.options.scale || this.scale <= this.quality.low) && this.level > 0)
        this.level--
      else if (!this.options.scale) this.scale = clamp(this.scale - .1, this.quality.low, 1)
      this.slow = this.fast = 0
    } else if (this.fast >= 10000 && estimate(this.width, this.height, this.shadow, this.caps.hdr) < this.caps.budget * .7) {
      if (!this.options.scale && this.scale < this.quality.scale) this.scale = this.quality.scale
      else if (this.level < 3 && (this.level !== 1 || this.p95 < 16)) this.level++
      this.fast = this.slow = 0
    }
    if (previous !== this.level) this.scale = this.options.scale || this.quality.scale
    return previous !== this.level || prevScale !== this.scale
  }
}
