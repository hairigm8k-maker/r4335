import * as T from 'three'
import { approach, clamp, ease, exitHeight, type Flight } from './flight'
import { Budget, capabilities, estimate, type Settings } from './quality'
import { images, uniforms, weather } from './weather'
import { landscape } from './terrain'
import { particles } from './particles'
import { CameraMotion } from './motion'
import { aircraft, skydiver } from './models'

const postFragment = `
varying vec2 vUv;
uniform sampler2D frame;
uniform sampler2D depths;
uniform vec2 px, origin, area;
uniform bool bloom, ao;
uniform float haze, exposure, shutter;
uniform mat4 previousClip;
uniform int taps;
uniform vec3 eye, lightDir;
uniform vec2 breeze;
uniform float clock;
uniform mat3 axes;
uniform vec2 slope;
uniform highp sampler3D mist;
vec3 sampleAt(vec2 v) { return texture2D(frame,clamp(v,0.,1.)).rgb; }
float linearZ(float z){return .055/(1.-z*(1.-.055/32000.));}
float depthAt(vec2 v) {return linearZ(texture2D(depths,v).r);}
float occlusion(vec2 v, float z) {
  float d = z-depthAt(v);
  return smoothstep(.023,.09,d)*(1.-smoothstep(.1,.43,d));
}
vec3 motionBlur(vec3 source, float depth, float z) {
  // Leave the player, canopy and close approach sharp. Reject taps crossing silhouettes.
  if(shutter<=0. || z<15.) return source;
  vec4 prev=previousClip*vec4(vUv*2.-1.,depth*2.-1.,1.);
  if(prev.w<=.001) return source;
  vec2 velocity=(prev.xy/prev.w*.5+.5-vUv)*shutter*smoothstep(15.,30.,z);
  float speed=length(velocity/px);
  if(speed<.7) return source;
  velocity*=min(1.,(4.*float(taps))/speed);
  vec3 sum=source;
  float mass=1.;
  for(int i=1;i<=3;i++){
    if(i>taps)break;
    vec2 stepUV=velocity*(.5*float(i)/float(taps));
    for(int side=-1;side<=1;side+=2){
      vec2 at=vUv+float(side)*stepUV;
      float weight=1.-smoothstep(.05,.23,abs(depthAt(at)/z-1.));
      sum+=sampleAt(at)*weight;
      mass+=weight;
    }
  }
  return sum/mass;
}
void main(){
  vec2 wide=origin+vUv*area;
  vec2 centered=wide-.5;
  vec3 base=sampleAt(vUv);
  vec3 n=sampleAt(vUv+vec2(0.,px.y)), s=sampleAt(vUv-vec2(0.,px.y));
  vec3 e=sampleAt(vUv+vec2(px.x,0.)), w=sampleAt(vUv-vec2(px.x,0.));
  vec3 avg=(n+s+e+w)*.25;
  float edge=abs(luminance(n+s-e-w));
  vec3 color=mix(base,avg,.34*smoothstep(.12,.65,edge));
  float depth=texture2D(depths,vUv).r;
  float z=linearZ(depth);
  color=motionBlur(color,depth,z);
  if (ao) {
    if(z<23.){
      vec2 d=px*clamp(14./z,2.,6.);
      color*=1.-.067*(occlusion(vUv+d,z)+occlusion(vUv-d,z)+
        occlusion(vUv+vec2(d.x,-d.y),z)+occlusion(vUv+vec2(-d.x,d.y),z));
    }
  }
  if (bloom) {
    vec3 glow=vec3(0.);
    for (int i=0;i<8;i++) {
      float a=float(i)*2.4;
      vec3 c=sampleAt(vUv+px*vec2(sin(a),cos(a))*(2.+float(i)));
      glow+=c*smoothstep(.93,2.6,luminance(c));
    }
    color+=glow*.022;
  }
  if(haze>.001) {
    vec3 dir=axes*normalize(vec3((wide*2.-1.)*slope,-1.));
    vec3 p=eye+dir*45.-vec3(breeze.x,0.,breeze.y)*clock;
    float wisps=.7*texture(mist,p/980.).r+.3*texture(mist,p/315.).r;
    float lit=pow(max(0.,dot(dir,lightDir)),3.);
    vec3 fog=mix(vec3(.38,.47,.62),vec3(1.,.97,.93),wisps)+vec3(.4,.31,.14)*lit;
    color=mix(color,fog,haze*mix(.065,.77,smoothstep(11.,120.,z)));
  }
  color*=1.-.32*dot(centered,centered);
  color=mix(vec3(luminance(color)),color,1.075)*exposure;
  gl_FragColor=vec4(max(color,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const V = T.Vector3
export async function createView(canvas: HTMLCanvasElement, options: Settings) {
  const renderer = new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'})
  const gl = renderer.getContext() as WebGL2RenderingContext
  const budget = new Budget(options, capabilities(gl))
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let pending: WebGLQuery | null = null
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = .93
  renderer.info.autoReset = false
  const {cloud,island:ground,tree,format}=await images(renderer,budget.caps.compression,budget.texture)
  const scene = new T.Scene()
  const sky = weather(scene,cloud.tex)
  const land = landscape(scene,ground.tex,tree.tex)
  const motes = particles(scene)
  const motion = new CameraMotion()
  const character = skydiver(scene)
  const cabin = aircraft(scene)
  const camera = new T.PerspectiveCamera(62,1,.055,32000)
  const target = new T.WebGLRenderTarget(1,1,{
    type:budget.caps.hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType),
  })
  const post = new T.Scene()
  const ortho = new T.OrthographicCamera(-1,1,1,-1,0,2)
  const params = {
    mist:{value:sky.noise},lightDir:uniforms.lightDir,clock:uniforms.clock,breeze:uniforms.breeze,
    eye:{value:camera.position},axes:{value:new T.Matrix3()},slope:{value:new T.Vector2()},
    frame:{value:target.texture}, depths:{value:target.depthTexture}, haze:uniforms.haze,
    previousClip:{value:motion.transform},shutter:{value:0},taps:{value:2},
    exposure:{value:1},bloom:{value:true},ao:{value:true},
    px:{value:new T.Vector2()},origin:{value:new T.Vector2()},area:{value:new T.Vector2(1,1)},
  }
  const screen = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:params,depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:postFragment,
  }))
  screen.frustumCulled=false
  post.add(screen)
  const orbit={yaw:0,pitch:0,first:false}
  function resize(restore=false) {
    motion.reset()
    const w=canvas.clientWidth, h=canvas.clientHeight
    if(!w || !h) return
    budget.size(w,h)
    ground.set(budget.texture)
    cloud.set(budget.texture)
    tree.set(budget.texture)
    renderer.setSize(budget.width,budget.height,false)
    camera.aspect=w/h
    sky.shadow(budget.shadow)
    sky.relight(renderer,options.time,restore)
    target.setSize(budget.width,budget.height)
    if(pending) gl.deleteQuery(pending)
    pending=null
    renderer.shadowMap.needsUpdate=true
  }
  function follow(f: Flight,t:number,dt:number) {
    const door=f.phase==='door', leave=ease(f.elapsed/1.34)
    const fall=f.down/61
    const narrow=clamp((1.3-camera.aspect)*1.2)
    const shake=options.shake ? .006*Math.sin(t*26)*fall : 0
    const seat = new V(f.x-.78,f.y+1.58,f.z+2.14+narrow*.58)
    const forward = new V(.045+narrow*.19,-.29-narrow*.103,-1).normalize()
    const pitch = clamp(.92-f.spread*.3+ease((160-f.y)/147)*.45+orbit.pitch,-1.13,1.48)
    const direction=new V(Math.sin(orbit.yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(orbit.yaw)*Math.cos(pitch))
    const body=new V(f.x,f.y+1.1,f.z)
    const d=(3.4+1.44*narrow+(5.5+4.1*narrow)*f.spread)
    const chase=body.clone().addScaledVector(direction,-d)
    chase.y+=.38+f.spread*1.15
    camera.position.copy(seat).lerp(chase,leave)
    if (orbit.first) {
      camera.position.copy(body).add(new V(0,.65-.32*leave,-.32-.74*leave*(1-f.spread)))
      camera.position.addScaledVector(direction,.24)
    }
    if (door) {
      forward.applyAxisAngle(new V(0,1,0),-orbit.yaw)
      forward.y-=orbit.pitch
    }
    if (!orbit.first) direction.y+=.10+.016*f.spread
    const look=forward.lerp(direction,leave).normalize()
    camera.position.x+=shake
    camera.position.y=Math.max(.28,camera.position.y)
    camera.lookAt(camera.position.clone().add(look))
    camera.fov=61+narrow*7+(options.fov?fall*7:0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    params.axes.value.setFromMatrix4(camera.matrixWorld)
    params.slope.value.set(camera.aspect,1).multiplyScalar(Math.tan(camera.fov*Math.PI/360))
    const targetExposure=(door?1.15:.98)-uniforms.haze.value*.14
    params.exposure.value=approach(params.exposure.value,targetExposure,1.4,dt)
  }
  let lastFlight:Flight, lastTime=0, lastTouch=0, shadowTime=-1
  function update(f:Flight,t:number,touch:number,dt:number,photo=false) {
    lastFlight=f
    lastTime=t
    lastTouch=touch
    if (photo || f.phase!=='door' || t-shadowTime>.16 || t<=shadowTime) {
      renderer.shadowMap.needsUpdate=true
      shadowTime=t
    }
    character(f,t)
    cabin.position.set(-90+f.elapsed*17,exitHeight,282+f.elapsed*31)
    cabin.visible=f.elapsed<12
    const level=photo?3:budget.level
    land(f,t,level)
    sky.update(f,t,photo?32:budget.quality.samples,level)
    motes(f,touch,level)
    follow(f,t,dt)
    params.shutter.value=motion.sample(camera,dt,orbit.first,options.motion && !photo && !f.done && f.phase!=='door')
    params.taps.value=level===0?1:level===3?3:2
    params.bloom.value=options.bloom
    params.ao.value=photo || budget.level>=2
  }
  function render() {
    renderer.info.reset()
    params.px.value.set(1/target.width,1/target.height)
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    renderer.setRenderTarget(null)
    renderer.render(post,ortho)
  }

  function draw(f: Flight,t:number,touch:number,dt:number) {
    if (pending && gl.getQueryParameter(pending,gl.QUERY_RESULT_AVAILABLE)) {
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT))
        budget.gpu=gl.getQueryParameter(pending,gl.QUERY_RESULT)/1e6
      gl.deleteQuery(pending)
      pending=null
    }
    const measure=!!timer && !pending
    if(measure){
      pending=gl.createQuery()
      if(pending) gl.beginQuery(timer.TIME_ELAPSED_EXT,pending)
    }
    update(f,t,touch,dt)
    render()
    if(measure && pending) gl.endQuery(timer.TIME_ELAPSED_EXT)
  }

  const point=new V()
  function marker(f:Flight) {
    const goal=f.goal
    point.set(goal.x,goal.y,goal.z).project(camera)
    const a=orbit.yaw, dx=goal.x-f.x, dz=goal.z-f.z
    const east=dx*Math.cos(a)+dz*Math.sin(a), south=dz*Math.cos(a)-dx*Math.sin(a)
    const visible=point.z<=1 && point.z>=-1 && Math.abs(point.x)<.83 && Math.abs(point.y)<.72
    const angle=Math.atan2(south,east)
    return { visible,angle, distance:Math.round(Math.hypot(dx,dz)),
      x:visible?.5+point.x*.5:.5+.355*Math.cos(angle),y:visible?.5-point.y*.5:.5+.295*Math.sin(angle) }
  }

  function fitsNative(){
    const {limit,hdr,budget:mb}=budget.caps
    return limit>=7680 && estimate(7680,4320,budget.shadow,hdr)<mb && innerWidth>=innerHeight
  }
  async function testNative() {
    if(!fitsNative())return false
    const start=performance.now()
    try {
      target.setSize(7680,4320)
      for(let i=0;i<4;i++){
        renderer.setRenderTarget(target)
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return false
        renderer.render(scene,camera)
        gl.finish()
        if(gl.isContextLost() || gl.getError()!==gl.NO_ERROR || performance.now()-start>500)return false
        await new Promise(resolve=>setTimeout(resolve,0))
      }
      budget.native = performance.now()-start<4*36.67
      return budget.native
    } finally {
      renderer.setRenderTarget(null)
      resize()
      if (gl.drawingBufferWidth!==7680 || gl.drawingBufferHeight!==4320) {
        budget.native=false
        resize()
      }
    }
  }
  // All tiles use identical world time, projection centre, lighting and exposure.
  function photo(w:number,h:number) {
    const saved=camera.aspect, original=budget.native
    const oldWidth=target.width,oldHeight=target.height
    update(lastFlight,lastTime,lastTouch,0,true)
    // Match the visible centre crop in the photo preview, including portrait cameras.
    camera.fov=2*Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.min(1,saved/(w/h)))*180/Math.PI
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    params.slope.value.set(w/h,1).multiplyScalar(Math.tan(camera.fov*Math.PI/360))
    const pad=12
    function tile(x:number,y:number,tw:number,th:number) {
      const sw=tw+2*pad, sh=th+2*pad
      renderer.setSize(sw,sh,false)
      target.setSize(sw,sh)
      camera.setViewOffset(w,h,x-pad,y-pad,sw,sh)
      params.origin.value.set((x-pad)/w,1-(y+th+pad)/h)
      params.area.value.set(sw/w,sh/h)
      // Three computes a sprite's billboard in view space, independent of the tile's origin.
      render()
      const pixels=new Uint8Array(tw*th*4)
      gl.readPixels(pad,pad,tw,th,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      if(gl.isContextLost() || gl.getError()!==gl.NO_ERROR)throw new Error('GPU')
      return pixels
    }
    function finish() {
      camera.clearViewOffset()
      camera.aspect=saved
      params.origin.value.set(0,0)
      params.area.value.set(1,1)
      budget.native=original
      target.setSize(oldWidth,oldHeight)
      resize()
      update(lastFlight,lastTime,lastTouch,0)
      render()
    }
    return {tile,finish}
  }
  resize()
  return {renderer,budget,draw,resize,marker,orbit,photo,fitsNative,testNative,format,
    dimensions:()=>[ground.tex.image.width,cloud.tex.image.width] }
}
export type View=Awaited<ReturnType<typeof createView>>
