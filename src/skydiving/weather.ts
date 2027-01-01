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
const clusters = [
  { offset:new T.Vector3(), radius:390 },
  { offset:new T.Vector3(-830,45,-526), radius:473 },
  { offset:new T.Vector3(570,-124,-653), radius:369 },
]
export const uniforms = {
  clock: { value: 0 }, lightDir: { value: sun },
  banks: { value:clusters.map(() => new T.Vector4()) },
  altitude: { value: 1800 }, haze: { value: 0 }, warmth: { value: 0 }, breeze: { value: new T.Vector2(wind.x,wind.z) },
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

// Single-scattering approximation with separate scale heights for air and aerosol.
const scattering = `
float miePhase(float angle, float g) {
  float d=1.+g*g-2.*g*angle;
  return (1.-g*g)/(d*sqrt(d));
}
`
const skyFragment = `
varying vec3 direction;
uniform vec3 lightDir;
uniform float warmth, altitude;
${scattering}
void main() {
  vec3 ray=normalize(direction);
  float mu=clamp(dot(ray,lightDir),-1.,1.);
  float elevation=max(0.,ray.y+.014);
  vec3 gas=vec3(.045,.108,.256)*exp(-altitude/8000.);
  float aerosol=(.054+.044*warmth)*exp(-altitude/1450.);
  // Finite slant paths near the horizon, shorter for the low aerosol layer.
  vec3 rayleigh=gas*inversesqrt(elevation*elevation+.0019);
  float mie=aerosol*inversesqrt(elevation*elevation+.00041);
  vec3 depth=rayleigh+mie;
  vec3 through=exp(-depth);
  vec3 direct=exp(-(gas+aerosol)/max(lightDir.y,.08));
  vec3 incident=mix(vec3(.97,1.,1.07),direct,clamp(.24+warmth*mu*.81,0.,1.));
  vec3 scatter=rayleigh*.75*(1.+mu*mu)+mie*miePhase(mu,.77);
  vec3 sky=incident*(1.-through)*scatter/depth*vec3(.64,1.22,1.96);
  float horizon=exp(-elevation*10.);
  vec3 mist=mix(vec3(.64,.85,1.04),vec3(1.24,.62,.28),warmth*(.12+.87*max(mu,0.)));
  sky=mix(sky,mist,horizon*.81);
  vec3 sunlight=direct*vec3(1.08,1.,.97);
  sky+=sunlight*(.026*miePhase(mu,.885)+10.*smoothstep(.999935,.999984,mu));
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
// Bake the cloud's coarse shape and two noise octaves once. Sun and camera rays
// reuse this field, so a shadow sample needs just one trilinear lookup.
function cloudField() {
  const n = 64, data = new Uint8Array(n**3), rand = random(931)
  const grid = Float32Array.from({length:32**3},() => rand()-.5)
  function noise(x: number,y: number,z: number) {
    const i=Math.floor(x), j=Math.floor(y), k=Math.floor(z)
    const u=x-i, v=y-j, w=z-k
    let value=0
    for(let dz=0;dz<2;dz++) for(let dy=0;dy<2;dy++) {
      const row = (((k+dz)&31)*32+((j+dy)&31))*32
      const a = grid[row+(i&31)], b = grid[row+((i+1)&31)]
      value += (a+(b-a)*u)*(dy?v:1-v)*(dz?w:1-w)
    }
    return value
  }
  const length = (x:number,y:number,z:number) => Math.sqrt(x*x+y*y+z*z)
  for(let k=0;k<n;k++) for(let j=0;j<n;j++) for(let i=0;i<n;i++){
    const x=(2*i+1)/n-1, y=(2*j+1)/n-1, z=(2*k+1)/n-1
    const edge=Math.max(-y-.41, Math.min(
      length(x+.07,y-.05,z-.05)-.59, length(x-.36,y+.08,z+.14)-.44,
      length(x+.48,y+.13,z+.12)-.38, length(x-.15,y+.11,z-.42)-.34))
    if(edge>.42)continue
    const rough=.34*noise(x*6,y*4,z*5)+.17*noise(x*15,y*10,z*13)
    const fade=clamp((.965-length(x,y/1.56,z/1.15))/.15)
    data[(k*n+j)*n+i]=Math.round(255*fade*clamp(.5+1.5*(rough-edge)))
  }
  const map = new T.Data3DTexture(data,n,n,n)
  map.format = T.RedFormat
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
const volumeFragment = `
precision highp sampler3D;
varying vec3 vPos;
uniform sampler3D vol, field;
uniform vec3 lightDir,cloudCenter;
uniform float radius,variation;
uniform float warmth, clock;
uniform int count;
${scattering}
float noise3(vec3 p) { return texture(vol,p/48.).r; }
float density(vec3 p, bool detail) {
  vec3 local=p*vec3(1.,1.56,1.15);
  if(variation<0.) local.x=-local.x;
  if(variation>0.) local.z=-local.z;
  float d=texture(field,local*.5+.5).r;
  if(detail && d>.18 && d<.91){
    vec3 drift=vec3(variation,clock*.043,variation);
    d+=(noise3(p*28.+drift)-.5)*.19;
  }
  return smoothstep(.365,.725,d);
}
void main(){
  vec3 o=(cameraPosition-cloudCenter)/radius;
  vec3 d=normalize(vPos-cameraPosition);
  float b=dot(o,d),h=b*b-dot(o,o)+1.;
  if(h<=0.)discard;
  float a=max(0.,-b-sqrt(h));
  float end=-b+sqrt(h);
  if(abs(d.y)>.00001){
    vec2 slab=(vec2(-.48,.58)-o.y)/d.y;
    a=max(a,min(slab.x,slab.y));
    end=min(end,max(slab.x,slab.y));
  }
  if(end<=a) discard;
  float stepL=(end-a)/float(count);
  float t=a+stepL*.5, trans=1.;
  float mu=clamp(dot(lightDir,d),-1.,1.);
  vec3 sunlight=mix(vec3(1.14,1.13,1.11),vec3(1.36,.96,.59),warmth);
  sunlight*=.87+.14*miePhase(mu,.62);
  vec3 col=vec3(0.);
  for (int i=0; i<32; i++){
    if (i>=count || trans<.016)break;
    vec3 p=o+t*d;
    float rho=density(p,count>8);
    if(rho>.003){
      float optical=2.32*density(p+lightDir*.115,false);
      if(count>8)optical+=1.31*density(p+lightDir*.28,false);
      if(count>18)optical+=.68*density(p+lightDir*.064,true);
      vec3 ambient=mix(vec3(.124,.164,.245),vec3(.49,.59,.76),smoothstep(-.27,.5,p.y));
      vec3 lit=ambient+sunlight*(.08+.92*exp(-optical));
      float alpha=1.-exp(-rho*stepL*8.3);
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
  // Render only the sky pixels left exposed after opaque geometry.
  sky.renderOrder = 10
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
      opacity:far?.68:.96,fog:false}))
    sprite.material.onBeforeCompile = shader => {
      shader.uniforms.variation = {value:i*1.629}
      shader.fragmentShader='uniform float variation;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        vec2 p=vMapUv;
        vec2 shape=sin(p*vec2(8.,4.)+variation);
        p.x+=p.x*(1.-p.x)*(.16*shape.x+.12*shape.y);
        p.y+=p.y*(1.-p.y)*(.23*shape.x+.085*sin(18.*p.x+variation));
        diffuseColor*=texture2D(map,p);`)
    }
    const span = far ? 1300+rand()*4500 : 420 + rand()*1590
    sprite.scale.set(span,span*(.18+.24*rand()),1)
    sprite.position.set(Math.sin(a)*r,far ? 470+rand()*1940 : 600+rand()*720, Math.cos(a)*r)
    sprite.userData.anchor = sprite.position.clone()
    clouds.push(sprite)
    scene.add(sprite)
  }
  const soft = new T.Sprite(new T.SpriteMaterial({map:cloud,depthWrite:false,transparent:true,fog:false}))
  soft.scale.set(790,405,1)
  scene.add(soft)
  const noise = volumeNoise(), field = cloudField()
  const hull = new T.SphereGeometry(1,24,16)
  const volumes = clusters.map(({offset,radius}) => {
    const material = new T.ShaderMaterial({
      uniforms:{...uniforms,vol:{value:noise},field:{value:field},count:{value:12},radius:{value:radius},cloudCenter:{value:new T.Vector3()}},
      side:T.BackSide,transparent:true,depthWrite:false,
      vertexShader:`varying vec3 vPos; void main(){vPos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);}`,fragmentShader:volumeFragment,
    })
    const mesh = new T.Mesh(hull,material)
    mesh.scale.setScalar(radius)
    material.uniforms.variation = {value:offset.x*.013}
    material.uniforms.cloudCenter.value=mesh.position
    scene.add(mesh)
    return {mesh,offset,radius}
  })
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
    uniforms.altitude.value = f.y
    center.set(-50+wind.x*t,1080,130+wind.z*t)
    let haze = 0
    volumes.forEach(({mesh,offset,radius},i) => {
      mesh.position.copy(center).add(offset)
      mesh.visible = i===0 ? samples>0 : samples>8
      mesh.material.uniforms.count.value = i===0 ? samples : Math.ceil(samples*.69)
      const {x,y,z} = mesh.position
      uniforms.banks.value[i].set(x,y,z,i===0 || mesh.visible ? radius : 0)
      if(i===0 || mesh.visible) {
        const range = Math.hypot(f.x-x,(f.y-y)*1.55,(f.z-z)*1.15)
        haze = Math.max(haze,clamp((.76-range/radius)/.42))
      }
    })
    uniforms.haze.value = haze
    soft.visible = !samples
    soft.position.copy(center)
    soft.material.opacity = .86 * (1 - haze)
    clouds.forEach((c,i) => {
      c.visible = i < 42 || level > 0
      const anchor = c.userData.anchor
      c.position.set(anchor.x+wind.x*t,anchor.y,anchor.z+wind.z*t)
      const far = Math.min(1,c.position.length()/19000)
      const sunset=uniforms.warmth.value
      c.material.color.setRGB(1.12-.17*far,1.17-.17*sunset,1.23-.38*sunset+.12*far)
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
    const thickness = Math.exp(-f.y/1450)
    fog.density = .000082+thickness*.000086+near*.000055+haze*.003
    fog.color.setRGB(.52+.34*uniforms.warmth.value,.72,.92-.24*uniforms.warmth.value)
  }
  return { update, shadow, relight, noise }
}
