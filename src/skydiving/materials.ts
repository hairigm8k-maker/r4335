import * as T from 'three'

type Finish = 'webbing' | 'ripstop' | 'tread' | 'paint'
const size = 256
const mask = size - 1
const profiles = {
  webbing: { u: 2, v: 2, relief: .52, rough: .88, metal: 0 },
  ripstop: { u: 2, v: 6, relief: .31, rough: .76, metal: 0 },
  tread: { u: 6, v: 14, relief: .78, rough: .64, metal: .54 },
  paint: { u: 1, v: 1, relief: .18, rough: .41, metal: .18 },
}

function tile(data: Uint8Array, u: number, v: number) {
  const map = new T.DataTexture(data, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(u, v)
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// The same relief drives tangent-space normals, cavity shading and surface wear.
export function surfaceMaps(finish: Finish) {
  const { u, v, relief, rough, metal } = profiles[finish]
  const height = new Float32Array(size * size)
  const color = new Uint8Array(height.length * 4)
  const normal = new Uint8Array(color.length)
  const orm = new Uint8Array(color.length)
  const index = (x: number, y: number) => (y & mask) * size + (x & mask)
  const store = (data: Uint8Array, i: number, a: number, b: number, c: number) => {
    data[i*4] = Math.round(T.MathUtils.clamp(a, 0, 1)*255)
    data[i*4+1] = Math.round(T.MathUtils.clamp(b, 0, 1)*255)
    data[i*4+2] = Math.round(T.MathUtils.clamp(c, 0, 1)*255)
    data[i*4+3] = 255
  }
  const cos = (x: number) => Math.cos(x*Math.PI/4)
  let seed = 319
  for (let i=0; i<height.length; i++) {
    const x = i & mask, y = i >> 8
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    const grain = seed / 4294967296
    let h = 0
    if (finish === 'tread') {
      const a = ((x+y) & 31)-16, b = ((x-y) & 31)-16
      const even = (((x+y+512) >> 5) + ((x-y+512) >> 5)) % 2 === 0
      h = T.MathUtils.smoothstep(1 - (even ? a*a/144+b*b/20 : b*b/144+a*a/20), 0, .52)
    } else if (finish === 'paint') {
      const scratch = (y*3+x+Math.floor(3*cos(x/8))) & mask
      h = .59 + .08*grain - (scratch === 16 && x>38 && x<155 ? .54 : 0)
    } else {
      const warp = .5+.5*cos(x)*cos(y)
      const seam = finish === 'ripstop' && ((x & 31)<3 || (y & 31)<3)
      h = .18 + .52*warp + (seam ? .3 : 0)
    }
    height[i] = h + grain*.06
    const wear = finish === 'paint' ? 1-T.MathUtils.smoothstep(h,.1,.55) : h
    const tint = .84+.12*h+.04*grain
    store(color,i,tint,tint,tint)
    store(orm,i,.8+.24*h,rough+.14*(grain-.5)+.15*(.5-wear),metal ? metal+wear*.4 : 0)
  }
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const dx = (height[index(x-1,y)]-height[index(x+1,y)])*relief
    const dy = (height[index(x,y-1)]-height[index(x,y+1)])*relief
    const scale = .5 / Math.sqrt(1+dx*dx+dy*dy)
    store(normal,index(x,y),.5+dx*scale,.5+dy*scale,.5+scale)
  }
  const map = tile(color,u,v), packed = tile(orm,u,v)
  map.colorSpace = T.SRGBColorSpace
  return { map, normalMap:tile(normal,u,v), aoMap:packed, roughnessMap:packed, metalnessMap:packed }
}

const cache = new Map<Finish,ReturnType<typeof surfaceMaps>>()
export function textured(color: number, finish: Finish) {
  if (!cache.has(finish)) cache.set(finish,surfaceMaps(finish))
  return new T.MeshStandardMaterial({color, ...cache.get(finish),
    metalness:profiles[finish].metal ? 1 : 0, roughness:1})
}
