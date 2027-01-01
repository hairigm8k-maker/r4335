import * as T from 'three'
import { landing, type Flight } from './flight'
import { levels } from './quality'
import { random, uniforms } from './weather'

const vertexShader = `
attribute vec4 seed;
uniform vec3 anchor;
uniform vec2 breeze;
uniform float clock, age, haze, speed, strength;
uniform bool dust;
varying vec2 corner;
varying float opacity;

void main(){
  corner=position.xy;
  vec3 world;
  float size;
  if(dust){
    float t=max(0.,age-seed.w*.075);
    float life=t/(.54+seed.z*.73);
    vec2 radial=vec2(cos(seed.x*6.283185),sin(seed.x*6.283185));
    vec2 drift=radial*(.07+(.5+seed.y*3.1)*t)+breeze*t*t*.57;
    float lift=sin(min(1.,life)*3.14159)*(.14+seed.z*seed.z*.94);
    world=anchor+vec3(drift.x,.055+lift,drift.y);
    size=(.021+.22*seed.y*seed.y)*(.63+t);
    opacity=.54*smoothstep(0.,.045,t)*(1.-smoothstep(.1,1.,life));
  } else {
    // World-space droplets drift with the cloud. Fade the edges of the repeating volume.
    vec3 wind=vec3(breeze.x,-.42,breeze.y);
    vec3 delta=mod(seed.xyz*19.+clock*wind-cameraPosition+9.5,19.)-9.5;
    float distanceToEye=length(delta);
    world=cameraPosition+delta;
    float fade=smoothstep(1.6,3.,distanceToEye)*(1.-smoothstep(6.,9.5,distanceToEye));
    opacity=fade*speed*(.038+.42*haze)*(.32+.68*seed.w)*strength;
    size=(.012+seed.w*.042)*(.52+haze);
  }
  vec4 view=viewMatrix*vec4(world,1.);
  view.xy+=corner*size;
  gl_Position=projectionMatrix*view;
}`
const fragmentShader = `
uniform bool dust;
uniform float warmth;
varying vec2 corner;
varying float opacity;
void main(){
  float r=dot(corner,corner);
  if(r>=1.) discard;
  vec3 tint=dust?vec3(.64,.49,.29):vec3(1.27,1.33,1.44);
  tint*=vec3(1.,1.-warmth*.1,1.-warmth*.19);
  gl_FragColor=vec4(tint,opacity*(1.-r)*(1.-r));
}`

// Only the uniforms change each frame. A single instanced quad supplies both effects.
export function particles(scene: T.Scene) {
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex([0,1,2,0,2,3])
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
  const rand = random(481)
  const seeds = Float32Array.from({length:levels[3].particles*4},() => rand())
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4))
  const params = { ...uniforms,anchor:{value:new T.Vector3()},age:{value:0},dust:{value:false},
    speed:{value:0},strength:{value:1} }
  const mesh = new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms:params,vertexShader,fragmentShader,transparent:true,depthWrite:false,
  }))
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  scene.add(mesh)
  return (f: Flight, age: number, level: number) => {
    const dust = f.done && f.distance>landing.radius && age<1.35
    const airborne = f.phase==='dive' && f.down>12 && f.y>25
    mesh.visible = dust || airborne
    if (!mesh.visible) return
    params.dust.value = dust
    params.age.value = age
    params.anchor.value.set(f.x,0,f.z)
    params.speed.value = T.MathUtils.smoothstep(f.down,12,58)
    geometry.instanceCount = levels[level].particles
    params.strength.value = Math.sqrt(320/geometry.instanceCount)
  }
}
