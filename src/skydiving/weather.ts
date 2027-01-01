import * as T from 'three'
import { clamp, wind, type Flight } from './flight'
import cloudUrl from './cloud.webp'
import landUrl from './island.webp'
import treeUrl from './tree.webp'
import cloudKtx from './cloud.ktx2?url'
import landKtx from './island.ktx2?url'
import treeKtx from './tree.ktx2?url'

export const sun = new T.Vector3()
export const center = new T.Vector3(0,1080,0)
export const uniforms = {
  clock: { value: 0 }, lightDir: { value: sun }, bank: { value: center },
  haze: { value: 0 }, warmth: { value: 0 }, breeze: { value: new T.Vector2(wind.x,wind.z) },
}
export function random(seed: number) {
  return () => (seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296
}
export async function images(renderer:T.WebGLRenderer, compression:string, limit:number) {
  if (compression!=='–') {
    try {
      const { KTX2Loader }=await import('three/addons/loaders/KTX2Loader.js')
      const loader=new KTX2Loader().detectSupport(renderer).setWorkerLimit(2)
      try {
        const [island,cloud,tree]=await Promise.all([landKtx,cloudKtx,treeKtx].map(async url=>{
          const tex=await loader.loadAsync(url)
          const levels=tex.mipmaps.slice()
          tex.anisotropy=4
          const set=(cap:number)=>{
            const index=levels.findIndex(m=>m.width<=cap)
            if (index<0 || levels[index].width===tex.image.width)return
            tex.dispose()
            tex.mipmaps=levels.slice(index)
            tex.image={width:levels[index].width,height:levels[index].height}
            tex.needsUpdate=true
          }
          set(limit)
          return {tex,set}
        }))
        const fmt=cloud.tex.format
        const format=fmt===T.RGBA_ASTC_4x4_Format?'ASTC':fmt===T.RGBA_ETC2_EAC_Format?'ETC2':'KTX2 · '+fmt
        return {island,cloud,tree,format}
      } finally {loader.dispose()}
    }catch { /* A device may advertise a format while missing its transcoder. */ }
  }
  const read = (src: string) => {
    const img = new Image()
    img.src = src
    return img.decode().then(() => texture(img,limit))
  }
  const [island, cloud, tree] = await Promise.all([read(landUrl),read(cloudUrl),read(treeUrl)])
  return {island,cloud,tree,format:'RGBA8'}
}

function texture(image: HTMLImageElement, cap: number) {
  const tex = new T.Texture<HTMLImageElement | HTMLCanvasElement>()
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  function set(limit: number) {
    const ratio = Math.min(1,limit / image.width)
    const w = Math.round(image.width * ratio)
    if (tex.image?.width === w) return
    tex.dispose()
    if (ratio === 1) tex.image = image
    else {
      const c = document.createElement('canvas')
      c.width = w
      c.height = Math.round(image.height * ratio)
      const ctx = c.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image,0,0,c.width,c.height)
      tex.image = c
    }
    tex.needsUpdate = true
  }
  set(cap)
  return { tex, set }
}

const skyFragment = `
varying vec3 direction;
uniform vec3 lightDir;
uniform float warmth;
void main() {
  vec3 ray=normalize(direction);
  float height=clamp(ray.y+0.018,0.,1.);
  float mu=max(0.,dot(ray,lightDir));
  vec3 zenith=vec3(.017,.144,.46);
  vec3 horizon=mix(vec3(.68,.902,1.04),vec3(1.,.57,.29),warmth*(.1+.84*mu));
  vec3 sky=mix(horizon,zenith,1.-exp(-height*7.8));
  vec3 sunlight=vec3(1.,.84-.22*warmth,.6-.26*warmth);
  sky+=sunlight*(.32*pow(mu,6.)+.77*pow(mu,110.)+2.3*pow(mu,1600.)+8.*smoothstep(.99993,.99998,mu));
  gl_FragColor=vec4(sky,1.);
}`

// Precompute 3D noise once. Sampling interpolated density avoids per-fragment hash loops.
function volumeNoise() {
  const n = 48, data = new Uint8Array(n**3), rand = random(102)
  for (let i = 0; i < data.length; i++) data[i] = rand() * 256
  const map = new T.Data3DTexture(data,n,n,n)
  map.format = T.RedFormat
  map.wrapS = map.wrapT = map.wrapR = T.RepeatWrapping
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
const volumeFragment = `
precision highp sampler3D;
varying vec3 vPos;
uniform sampler3D vol;
uniform vec3 lightDir, bank;
uniform int count;
float noise3(vec3 p) { return texture(vol,p/48.).r; }
float density(vec3 p){
  float envelope=1.-length(p*vec3(1.0,1.55,1.15));
  if(envelope<-.05)return 0.;
  float d=noise3(p*5.)*.63+noise3(p*13.)*.25+noise3(p*31.)*.12;
  return smoothstep(.14,.43,envelope*.82+d*.59-.22);
}
void main(){
  vec3 o=(cameraPosition-bank)/390.;
  vec3 d=normalize(vPos-cameraPosition);
  float b=dot(o,d),h=b*b-dot(o,o)+1.;
  if(h<0.)discard;
  float a=max(0.,-b-sqrt(h));
  float stepL=(-b+sqrt(h)-a)/float(count);
  float t=a+stepL*.5, trans=1.;
  vec3 col=vec3(0.);
  for (int i=0; i<32; i++){
    if (i>=count || trans<.015)break;
    vec3 p=o+t*d;
    float rho=density(p);
    if(rho>.02){
      float lighting=exp(-1.4*density(p+lightDir*.19)-.9*density(p+lightDir*.36));
      vec3 lit=mix(vec3(.42,.53,.68),vec3(1.42,1.3,1.09),lighting);
      float alpha=1.-exp(-rho*stepL*6.);
      col+=trans*lit*alpha;
      trans*=1.-alpha;
    }
    t+=stepL;
  }
  gl_FragColor=vec4(col/max(.0001,1.-trans),1.-trans);
}`

export function weather(scene: T.Scene, cloud: T.Texture) {
  const sky = new T.Mesh(new T.SphereGeometry(27000,32,16),
    new T.ShaderMaterial({ side:T.BackSide, depthWrite:false, uniforms,
      vertexShader:`varying vec3 direction;
        void main(){direction=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
      fragmentShader:skyFragment }))
  sky.renderOrder = -10
  sky.frustumCulled = false
  scene.add(sky)
  const light = new T.DirectionalLight(0xffedce,3)
  const ambient = new T.HemisphereLight(0xc8e4ff,0x9b937a,1.6)
  light.castShadow = true
  light.shadow.bias = -.00012
  light.shadow.normalBias = .006
  light.shadow.radius = 2
  light.shadow.camera.near = .1
  light.shadow.camera.far = 190
  scene.add(light,light.target,ambient)
  scene.fog = new T.FogExp2(0xb6d4e9,.000127)

  const clouds: T.Sprite[] = [], rand = random(783)
  for (let i = 0; i < 66; i++) {
    const a = i*2.39996
    const far = i > 22
    const r = far ? 6400+rand()*10500 : 900+rand()*4600
    const sprite = new T.Sprite(new T.SpriteMaterial({map:cloud,transparent:true,depthWrite:false,
      opacity:far?.95:.98,fog:false}))
    const span = far ? 1300+rand()*4500 : 420 + rand()*1590
    sprite.scale.set(span,span*(.23+.13*rand()),1)
    sprite.position.set(Math.sin(a)*r,far ? 470+rand()*1940 : 600+rand()*720, Math.cos(a)*r)
    sprite.userData.anchor = sprite.position.clone()
    clouds.push(sprite)
    scene.add(sprite)
  }
  const soft = new T.Sprite(new T.SpriteMaterial({map:cloud,depthWrite:false,transparent:true,fog:false}))
  soft.scale.set(790,405,1)
  scene.add(soft)
  const volume = new T.Mesh(new T.SphereGeometry(390,28,18), new T.ShaderMaterial({
    uniforms:{...uniforms,vol:{value:volumeNoise()},count:{value:12}},side:T.BackSide,transparent:true,depthWrite:false,
    vertexShader:`varying vec3 vPos; void main(){vPos=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,fragmentShader:volumeFragment,
  }))
  scene.add(volume)
  const probe = new T.WebGLCubeRenderTarget(128, {generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const cube = new T.CubeCamera(.1,32000,probe)
  const environment = new T.Scene()
  environment.add(sky.clone())
  const ground = new T.Mesh(new T.CircleGeometry(22000,32),new T.MeshBasicMaterial({color:0x607965}))
  ground.rotation.x = -Math.PI/2
  ground.position.y = -1900
  environment.add(ground)
  scene.environment = probe.texture
  scene.environmentIntensity = .52
  let hour = -1
  function relight(renderer: T.WebGLRenderer, value: number, force = false) {
    if (hour === value && !force) return
    hour = value
    const elevation = [25,68,20][value] * Math.PI / 180
    const azimuth = [.81,1.35,-.84][value]
    sun.set(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),-Math.cos(azimuth)*Math.cos(elevation))
    light.color.setHex([0xffe5bf,0xfffaf1,0xffbc81][value])
    uniforms.warmth.value = [.52,0,.93][value]
    cube.update(renderer,environment)
  }
  function shadow(size: number) {
    const map = light.shadow
    if (map.mapSize.x === size) return
    map.mapSize.set(size,size)
    map.map?.dispose()
    map.map = null
    map.needsUpdate = true
  }
  function update(f: Flight,t: number,samples: number,level: number) {
    uniforms.clock.value = t
    center.set(-50+wind.x*t,1080,130+wind.z*t)
    const range = Math.hypot(f.x-center.x,(f.y-center.y)*1.55,(f.z-center.z)*1.15)
    const haze = clamp((298-range)/166)
    uniforms.haze.value = haze
    soft.visible = !samples
    soft.position.copy(center)
    soft.material.opacity = .86 * (1 - haze)
    volume.position.copy(center)
    volume.visible = samples > 0
    volume.material.uniforms.count.value = samples
    clouds.forEach((c,i) => {
      c.visible = i < 42 || level > 0
      const anchor = c.userData.anchor
      c.position.set(anchor.x+wind.x*t,anchor.y,anchor.z+wind.z*t)
      const far = Math.min(1,c.position.length()/19000)
      c.material.color.setRGB(1.15-.47*far,1.12-.30*far,1.03-.08*far)
    })
    const near = clamp(1-f.y/90)
    light.intensity = (hour===1?2.55:3.2) * (1 - .8*haze)
    ambient.intensity = 1.82 + .12*near
    const extent = (f.phase==='door'?3.6:7) + near*(level > 1?39:19)
    const snap = extent * 2 / light.shadow.mapSize.x
    light.target.position.set(...[f.x,f.y+1.2,f.z].map(a=>Math.round(a/snap)*snap) as [number,number,number])
    light.position.copy(light.target.position).addScaledVector(sun,90)
    const c = light.shadow.camera
    c.left=c.bottom=-extent
    c.top=c.right=extent
    c.updateProjectionMatrix()
    const fog = scene.fog as T.FogExp2
    fog.density = .000102+near*.00012+haze*.003
  }
  return { update, shadow, relight, noise:volume.material.uniforms.vol.value }
}
