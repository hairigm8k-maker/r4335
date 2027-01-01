import * as T from 'three'
import { ease, gates, type Flight } from './flight'
import { random, uniforms } from './weather'

const width = 8000
// Elevation control points in the original orthophoto. The landing valley stays level.
const peaks = [
  [364,253,610,155],[255,353,373,109],[507,216,503,109],[948,186,838,138],
  [863,357,527,103],[1057,416,597,105],[176,688,486,99],[267,801,541,151],
  [910,857,405,108],[1029,718,643,124],[720,1017,469,121],[444,893,171,59],
]

function elevation(x: number,z: number) {
  const u = x/width*1254+627, v = z/width*1254+627
  let value = 0
  for (const [a,b,h,r] of peaks)
    value += h*Math.exp(-((u-a)**2+(v-b)**2)/(r*r*.76))
  const rough = Math.sin(x*.014+Math.sin(z*.019))*Math.sin(z*.013) + .4*Math.cos(z*.044+x*.03)
  return value*ease((Math.max(Math.abs(x),Math.abs(z))-840)/780)*(1+.18*rough)
}

const landDecl = `
varying vec3 groundPoint;
uniform vec3 lightDir,bank;
uniform vec2 breeze;
uniform float clock;
float hash(vec2 p) {
  vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float terrainNoise(vec2 p) {
  vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),mix(hash(cell+vec2(0,1)),hash(cell+1.),f.x),f.y);
}
`
const terrainColor = `
vec2 coord=groundPoint.xz;
float dist=distance(cameraPosition,groundPoint);
vec3 src=diffuseColor.rgb;
float sea=smoothstep(.0,.04,src.b-src.g*.79)*smoothstep(.0,.06,src.b-src.r);
float edge=max(abs(coord.x),abs(coord.y));
sea=max(sea,smoothstep(3850.,4010.,edge));
vec2 shadowPos=coord+(bank.y-groundPoint.y)*lightDir.xz/lightDir.y;
float nearShadow=1.-smoothstep(105.,390.,length(shadowPos-bank.xz));
float cloudShadow=smoothstep(.47,.85,terrainNoise((shadowPos-breeze*clock)*.00065));
vec3 earth=src*vec3(.79,.9,1.);
if(dist<500.){
  float f=terrainNoise(coord*.78)*.43+terrainNoise(coord*5.)*.26+terrainNoise(coord*.026)*.31;
  vec3 meadow=mix(vec3(.035,.058,.013),vec3(.29,.359,.074),f);
  meadow*=.84+.32*terrainNoise(coord*29.);
  earth=mix(earth,meadow,1.-smoothstep(45.,470.,dist));
}
diffuseColor.rgb=mix(earth,vec3(.004,.059,.11),sea)*(1.-.37*nearShadow-.23*cloudShadow);
`
const seaLight = `
if (sea>.001) {
  vec3 eye=normalize(cameraPosition-groundPoint);
  vec2 waves=coord*.038+clock*vec2(.19,.31);
  vec3 n=normalize(vec3((terrainNoise(waves)-.5)*.19,1.,(terrainNoise(waves+1.7)-.5)*.19));
  float sparkle=pow(max(0.,dot(reflect(-eye,n),lightDir)),170.);
  vec3 water=mix(src*.92,vec3(.008,.075,.145),smoothstep(3420.,3980.,edge));
  water+=vec3(.22,.38,.52)*pow(1.-max(eye.y,0.),4.)+vec3(2.1,1.82,1.28)*sparkle;
  outgoingLight=mix(outgoingLight,water,sea);
}`

function island(scene: T.Scene, image: T.Texture) {
  const mat = new T.MeshStandardMaterial({map:image,roughness:.98})
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader = 'varying vec3 groundPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ngroundPoint=position;')
    shader.fragmentShader = landDecl+shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n'+terrainColor)
      .replace('#include <opaque_fragment>', seaLight+'\n#include <opaque_fragment>')
  }
  // The ocean and terrain share an edge and continuous world coordinates at every LOD.
  function mesh(n: number) {
    const geo = new T.PlaneGeometry(width,width,n,n)
    geo.rotateX(-Math.PI/2)
    const p = geo.attributes.position
    for(let i=0; i<p.count; i++){
      const x=p.getX(i), z=p.getZ(i)
      p.setXYZ(i, Math.abs(x)>3999 ? x*5:x, elevation(x,z), Math.abs(z)>3999 ? z*5:z)
    }
    geo.computeVertexNormals()
    return geo
  }
  const low=mesh(84), high=mesh(196)
  const terrain = new T.Mesh(low,mat)
  terrain.receiveShadow = true
  scene.add(terrain)
  return (f: Flight, level: number) => {
    if(level>0 || f.y<290) terrain.geometry=high
    else if(f.y>355) terrain.geometry=low
  }
}

function field(scene: T.Scene, treeMap:T.Texture) {
  const rand = random(4438), dummy = new T.Object3D(), color = new T.Color()
  const trees = new T.Group()
  scene.add(trees)
  function cluster(geometry: T.BufferGeometry, count: number, tint: number, group = trees) {
    const mat = new T.MeshStandardMaterial({color:tint,roughness:.92, side:T.DoubleSide})
    const mesh = new T.InstancedMesh(geometry,mat,count)
    mesh.receiveShadow = mesh.castShadow = true
    group.add(mesh)
    return mesh
  }
  function instance(mesh: T.InstancedMesh, i:number, x:number,y:number,z:number, sx:number,sy:number,sz:number, a=0){
    dummy.position.set(x,y,z)
    dummy.scale.set(sx,sy,sz)
    dummy.rotation.set(0,a,0)
    dummy.updateMatrix()
    mesh.setMatrixAt(i,dummy.matrix)
    mesh.setColorAt(i,color.setScalar(.55+rand()*.55))
  }
  const count = 720
  const leaves = new T.MeshBasicMaterial({map:treeMap,alphaTest:.43,side:T.DoubleSide})
  const crown = new T.InstancedMesh(new T.PlaneGeometry(),leaves,count*2)
  const shadeMat = new T.MeshBasicMaterial({color:0x162409,transparent:true,opacity:.46,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4})
  shadeMat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='uniform vec3 lightDir; varying vec2 offset;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`
        offset=position.xz*2.;
        vec2 shift=lightDir.xz/lightDir.y;
        transformed.xz-=shift*(.36-.26*dot(offset,lightDir.xz));
        #include <project_vertex>`)
    shader.fragmentShader='varying vec2 offset;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>','diffuseColor.a*=1.-smoothstep(.52,1.,length(offset));\n#include <opaque_fragment>')
  }
  const shade=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),shadeMat,count)
  const upperCrown=new T.PlaneGeometry().rotateX(-Math.PI/2)
  const uv=upperCrown.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setY(i,.34+uv.getY(i)*.66)
  const tops=new T.InstancedMesh(upperCrown,leaves,count)
  trees.add(crown,tops,shade)
  for(let i=0; i<count; i++){
    const a=i*2.4,r=90+rand()**1.65*590,x=Math.sin(a)*r,z=Math.cos(a)*r
    const h=7+rand()*17
    instance(crown,2*i,x,.5*h,z,h,h,h,a)
    instance(crown,2*i+1,x,.5*h,z,h,h,h,a+Math.PI/2)
    instance(shade,i,x,.05,z,h,1,h)
    instance(tops,i,x,.69*h,z,h,h,h,a)
  }
  const walls = cluster(new T.BoxGeometry(),48,0xf6dcc4)
  const roofs = cluster(new T.ConeGeometry(1,1,4),48,0xb35139)
  for(let i=0;i<48;i++){
    const x= (i % 2 ? 1 : -1)*(252+rand()*337), z=-398+rand()*870
    const a=rand()*.6
    instance(walls,i,x,2.9,z,13,5.8,9,a)
    instance(roofs,i,x,7.12,z,10.7,2.8,8,a+Math.PI/4)
  }
  const near = new T.Group()
  scene.add(near)
  const rocks = cluster(new T.IcosahedronGeometry(1,0),360,0x827966,near)
  for(let i=0;i<360;i++){
    const r=17+rand()*100, size=.06+rand()*.43
    instance(rocks,i,Math.sin(i)*r,0,Math.cos(i)*r,size,size*.67,size*.74,i)
  }
  const blade = new T.BufferGeometry()
  blade.setAttribute('position',new T.Float32BufferAttribute([-.08,0,0,.08,0,0,.1,1,0,0,0,-.08,0,0,.08,-.17,.84,0],3))
  blade.computeVertexNormals()
  const grass = cluster(blade,19000,0x94ab47,near)
  grass.castShadow = false
  grass.material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader = 'uniform float clock;uniform vec2 breeze;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`vec2 root=instanceMatrix[3].xz;
      float sway=sin(dot(root,vec2(.6,.33))+clock*1.93);
      transformed.xz+=position.y*breeze*(.11+.11*sway);
      #include <project_vertex>`)
  }
  for(let i=0; i<19000; i++){
    const radius=15.1+rand()**2*46
    const h=.09+rand()*.21
    instance(grass,i,Math.cos(i)*radius,0,Math.sin(i)*radius,h,h,h,i*2.4)
  }
  const marker = new T.Group()
  scene.add(marker)
  const pad = document.createElement('canvas')
  pad.width=pad.height=1024
  const ctx=pad.getContext('2d')!
  for(const [r,c] of [[510,'#fff7df'],[478,'#fc5715'],[380,'#fff9df'],[279,'#ed4d12'],[160,'#262936'],[100,'#ffea3e']] as const){
    ctx.fillStyle=c
    ctx.beginPath()
    ctx.arc(512,512,r,0,Math.PI*2)
    ctx.fill()
    ctx.strokeStyle='#17150e99'
    ctx.setLineDash([6,4])
    ctx.stroke()
  }
  const padMap = new T.CanvasTexture(pad)
  padMap.colorSpace=T.SRGBColorSpace
  padMap.anisotropy=4
  const disc = new T.Mesh(new T.CircleGeometry(15,96),new T.MeshStandardMaterial({map:padMap,roughness:.93,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3}))
  disc.rotation.x=-Math.PI/2
  disc.position.y=.03
  disc.receiveShadow=true
  marker.add(disc)
  const pole = new T.Mesh(new T.CylinderGeometry(.055,.09,6,10),new T.MeshStandardMaterial({color:0xededed}))
  pole.position.set(-17,3,-4)
  pole.castShadow=true
  const sock = new T.Mesh(new T.CylinderGeometry(.24,.52,3.6,18,1,true),
    new T.MeshStandardMaterial({color:0xff6311,side:T.DoubleSide}))
  sock.position.set(-15.4,5.82,-4.53)
  sock.rotation.order='YXZ'
  sock.rotation.y=.314
  sock.rotation.z=-1.68
  marker.add(pole,sock)
  const dustGeometry = new T.BufferGeometry(), points = new Float32Array(110*3)
  dustGeometry.setAttribute('position',new T.BufferAttribute(points,3))
  const dust = new T.Points(dustGeometry,new T.PointsMaterial({color:0xead8a1,size:.116,transparent:true,depthWrite:false}))
  dust.frustumCulled=false
  scene.add(dust)
  return (f: Flight,t: number,landed: number, level: number) => {
    if(f.y<570) trees.visible=true
    if(f.y>660) trees.visible=false
    if(f.y<300) near.visible=true
    if(f.y>350) near.visible=false
    grass.count = level < 1 ? 6500 : level===1 ? 11500 : 19000
    near.scale.y=.0001+ease((302-f.y)/252)
    trees.scale.y=.0001+ease((595-f.y)/344)
    sock.rotation.z=-1.68+Math.sin(t*5)*.062
    dust.visible = f.done && f.distance>15 && landed<1.25
    if(dust.visible){
      dust.material.opacity=.52*(1-landed/1.25)
      for(let i=0;i<points.length;i+=3) {
        const r=landed*(.45+(i%17)*.165)
        points[i]=f.x+Math.cos(i)*r+landed*.9
        points[i+1]=.12+Math.sin(landed*2.5)*.074*(i%13)
        points[i+2]=f.z+Math.sin(i)*r
      }
      dustGeometry.attributes.position.needsUpdate=true
    }
  }
}

export function landscape(scene:T.Scene, map:T.Texture,tree:T.Texture) {
  const surface = island(scene,map), plants=field(scene,tree)
  const rings = gates.map(g=>{
    const ring = new T.Mesh(new T.TorusGeometry(g.radius,1.0,6,80),
      new T.MeshBasicMaterial({color:0xf9ff62,transparent:true,opacity:.75,depthWrite:false}))
    ring.position.set(g.x,g.y,g.z)
    ring.rotation.x=Math.PI/2
    scene.add(ring)
    return ring
  })
  return (f: Flight,t: number,touchdown: number,level:number) => {
    surface(f,level)
    plants(f,t,touchdown,level)
    rings.forEach((ring,i)=>{
      ring.visible = f.phase!=='door' && !f.done && i>=f.gate
      ring.material.opacity = i===f.gate ? .88 : .3
    })
  }
}
