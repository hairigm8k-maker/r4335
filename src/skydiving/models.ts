import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { ease, wind, type Flight } from './flight'

const V = T.Vector3
const sides = [-1, 1]

function surface(color: number, roughness = .7, metalness = 0) {
  return new T.MeshStandardMaterial({ color, roughness, metalness })
}

// Linear weave and rubber-tread relief. Mips filter the fine pattern at a distance.
function weave(pitch: number) {
  const pixels = new Uint8Array(128 * 128)
  for (let i = 0; i < pixels.length; i++) {
    const x = i % 128, y = i >> 7
    pixels[i] = 128 + 65 * Math.sin((x + y) * Math.PI / pitch) * Math.sin((x - y) * Math.PI / pitch)
      + (x % 32 === 1 || y % 32 === 1 ? 48 : 0)
  }
  const tex = new T.DataTexture(pixels, 128, 128, T.RedFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(4, 4)
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.needsUpdate = true
  return tex
}

const fabric = weave(3)
function cloth(color: number) {
  const mat = surface(color, .78)
  mat.bumpMap = fabric
  mat.bumpScale = .00045
  return mat
}
const orange = cloth(0xff5416), ink = cloth(0x101d2b), graphite = cloth(0x334354)
const trim = cloth(0xe5ecdc), belt = cloth(0x101416)
const rubber = surface(0x0d1217, .85), metal = surface(0x9ca6b0, .3, .85)
const shell = surface(0xf4eee0, .22, .25), glass = surface(0x205a82, .085, .84)
const light = new T.MeshBasicMaterial({ color: 0xafff82 })
const strap = cloth(0x3e4c55)

function patch() {
  const c = document.createElement('canvas')
  c.width=512
  c.height=152
  const ctx=c.getContext('2d')!
  ctx.fillStyle='#13191f'
  ctx.fillRect(0,0,512,152)
  ctx.strokeStyle='#b39c75'
  ctx.lineWidth=4
  ctx.setLineDash([7,5])
  ctx.strokeRect(9,9,494,134)
  ctx.fillStyle='#ff6727'
  ctx.fillRect(30,36,14,80)
  ctx.fillStyle='#fff3d8'
  ctx.font='900 italic 78px Arial'
  ctx.fillText('S K Y   M Y',60,104,416)
  const map = new T.CanvasTexture(c)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  const m=cloth(0xffffff)
  m.map=map
  return m
}

function place<G extends T.Object3D>(parent: T.Object3D, item: G, x: number, y: number, z: number) {
  item.position.set(x, y, z)
  parent.add(item)
  return item
}
function part(parent: T.Object3D, geo: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
  const m = place(parent, new T.Mesh(geo, mat), x, y, z)
  m.castShadow = m.receiveShadow = true
  return m
}
function box(parent: T.Object3D, mat: T.Material, x: number, y: number, z: number,
             w: number, h: number, d: number, r = 0) {
  return part(parent, r ? new RoundedBoxGeometry(w,h,d,2,r) : new T.BoxGeometry(w,h,d), mat, x,y,z)
}
function oval(parent: T.Object3D, mat: T.Material, x: number, y: number, z: number,
              w: number, h: number, d: number) {
  const m = part(parent, new T.SphereGeometry(1,24,16), mat,x,y,z)
  m.scale.set(w,h,d)
  return m
}

// Elliptic cross-sections model taper, seams and compression folds around joints.
function cut(parent: T.Group, mat: T.Material, profile: number[][]) {
  const verts: number[] = [], indices: number[] = [], uv: number[] = []
  for (let j = 0; j < profile.length; j++) {
    const [y, w, d, offset = 0] = profile[j]
    for (let i = 0; i <= 20; i++) {
      const a = i * Math.PI / 10
      verts.push(w * Math.sin(a), y, offset + d * Math.cos(a))
      uv.push(i / 20, j / (profile.length - 1))
      const k = j * 21 + i
      if (i && j) indices.push(k-22,k-1,k, k-22,k,k-21)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(verts,3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return part(parent, geo, mat, 0,0,0)
}

// Bake rigid pieces per joint/material. Animated joints keep independent transforms.
function batch(group: T.Group) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>()
  for (const m of [...group.children]) {
    if (!(m instanceof T.Mesh)) continue
    m.updateMatrix()
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry
    geo.applyMatrix4(m.matrix)
    if (!buckets.has(m.material)) buckets.set(m.material, [])
    buckets.get(m.material)!.push(geo)
    group.remove(m)
  }
  for (const [mat, parts] of buckets) {
    const geo = mergeGeometries(parts)!
    part(group, geo, mat, 0,0,0)
    parts.forEach(p => p.dispose())
  }
}

function arm(body: T.Group, s: number) {
  const upper = place(body, new T.Group(), .211*s,.485,0)
  const lower = place(upper, new T.Group(), 0,-.30,0)
  oval(upper,orange,0,0,0,.095,.091,.106)
  cut(upper,orange,[[.03,.09,.098],[-.07,.096,.1],[-.15,.083,.089],[-.225,.078,.08],
    [-.247,.071,.07],[-.26,.078,.08],[-.28,.07,.074],[-.30,.074,.072]])
  cut(upper,trim,[[-.102,.094,.1],[-.13,.091,.098]])
  box(upper,ink,.084*s,-.047,0,.026,.085,.099,.012)
  box(upper,ink,0,-.039,.098,.085,.092,.009,.004)
  for (let j=0;j<3;j++)
    box(upper,trim,0,-.016-j*.019,.105,.065,.007,.003).rotation.z=.33*s
  box(upper,belt,0,-.194,.083,.022,.098,.009).rotation.x=.1
  box(upper,trim,.098*s,-.044,0,.004,.011,.066)
  oval(lower,ink,0,0,0,.075,.08,.077)
  cut(lower,graphite,[[0,.076,.079],[-.04,.074,.073],[-.06,.079,.077],[-.16,.063,.068],[-.245,.044,.046]])
  cut(lower,belt,[[-.175,.065,.069],[-.225,.058,.058]])
  oval(lower,rubber,0,-.28,0,.054,.091,.04)
  for (let i=0; i<4; i++)
    oval(lower,belt,(i-1.5)*.024,-.358 + Math.abs(i-1.3)*.01,-.008,.014,.052,.021).rotation.x = .26
  oval(lower,rubber,-.045*s,-.293,-.023,.021,.056,.025).rotation.z = -.5*s
  box(lower,metal,0,-.2,.063,.07,.051,.017,.008)
  box(lower,glass,0,-.2,.073,.056,.038,.007)
  batch(upper)
  batch(lower)
  return { upper, lower, s }
}
function leg(body: T.Group, s: number) {
  const upper = place(body, new T.Group(), .102*s,.004,0)
  const lower = place(upper, new T.Group(), 0,-.445,0)
  cut(upper,ink,[[.07,.093,.108],[-.06,.114,.127],[-.24,.1,.109],[-.37,.084,.089],[-.44,.082,.08]])
  cut(upper,belt,[[-.085,.119,.134],[-.144,.118,.131]])
  box(upper,metal,.112*s,-.118,.025,.021,.054,.056,.006)
  box(upper,strap,0,-.164,.117,.181,.049,.038,.015).rotation.z=s*.27
  box(upper,metal,-.032*s,-.175,.136,.05,.051,.014,.004).rotation.z=s*.27
  box(upper,belt,-.032*s,-.175,.145,.036,.03,.009).rotation.z=s*.27
  box(upper,graphite,.056*s,-.285,.093,.075,.149,.026,.012).rotation.x=.12
  box(upper,strap,.056*s,-.231,.105,.081,.043,.029,.01)
  box(upper,orange,.087*s,-.292,.023,.03,.235,.072,.013).rotation.z = -.13*s
  oval(lower,graphite,0,0,0,.083,.103,.092)
  cut(lower,ink,[[0,.081,.086],[-.069,.084,.088],[-.143,.083,.09,.006],
    [-.245,.065,.076],[-.3,.057,.06],[-.319,.063,.061],[-.333,.052,.06],[-.38,.053,.052]])
  cut(lower,trim,[[-.243,.068,.079],[-.268,.068,.078]])
  box(lower,rubber,0,-.394,-.043,.136,.137,.255,.048)
  box(lower,graphite,0,-.44,-.06,.142,.055,.306,.024)
  for (let i=0;i<8;i++) box(lower,rubber,0,-.471,-.182+i*.036,.128,.018,.023)
  box(lower,orange,0,-.39,.086,.063,.069,.009)
  batch(upper)
  batch(lower)
  return { upper, lower, s }
}

function torso(body: T.Group) {
  oval(body,ink,0,.016,0,.205,.138,.14)
  cut(body,orange,[[.59,.118,.105],[.53,.213,.148],[.47,.239,.154],[.29,.199,.128],
    [.217,.173,.121],[.19,.184,.131],[.161,.17,.126],[.12,.181,.122],[.045,.189,.126]])
  cut(body,belt,[[.128,.194,.14],[.06,.197,.149]])
  box(body,metal,0,.093,-.15,.096,.061,.01)
  oval(body,belt,0,.596,0,.113,.106,.111)
  // Harness, steel hardware and reserve pack.
  box(body,ink,0,.328,.167,.395,.545,.226,.083)
  box(body,graphite,0,.328,.219,.373,.489,.169,.064)
  box(body,belt,0,.325,.266,.314,.421,.094,.046)
  box(body,orange,0,.339,.315,.074,.352,.01,.004)
  box(body,graphite,0,.462,.316,.275,.113,.025,.012)
  part(body,new T.PlaneGeometry(.205,.061),patch(),0,.463,.332)
  box(body,ink,0,.16,.313,.291,.066,.039,.018)
  box(body,metal,0,.19,.334,.057,.025,.012,.005)
  box(body,belt,0,.191,.342,.034,.011,.004)
  box(body,strap,0,.022,.135,.343,.08,.046,.023)
  for (const s of sides) {
    box(body,belt,.132*s,.352,-.116,.073,.491,.068,.021).rotation.z = -.09*s
    box(body,belt,.139*s,.545,.033,.077,.091,.295,.033).rotation.x = .21
    box(body,belt,.158*s,.281,.091,.064,.47,.065,.02).rotation.z = .22*s
    box(body,metal,.137*s,.414,-.154,.081,.078,.021,.01)
    box(body,belt,.137*s,.414,-.168,.052,.038,.009)
    box(body,orange,.16*s,.327,.287,.024,.329,.025,.012)
    box(body,strap,.077*s,.277,.318,.058,.217,.017,.005).rotation.z = -.64*s
    box(body,trim,.077*s,.277,.329,.016,.217,.007).rotation.z = -.64*s
    box(body,metal,.139*s,.372,.304,.052,.076,.036,.008)
    box(body,belt,.139*s,.372,.324,.031,.058,.017,.008)
    box(body,graphite,.181*s,.078,.18,.075,.157,.138,.03)
    box(body,strap,.183*s,.108,.246,.072,.051,.024,.01)
    box(body,metal,.183*s,.094,.261,.027,.034,.013,.005)
    box(body,belt,.16*s,.086,.148,.08,.08,.28,.016)
    for (let i = 0; i < 21; i++) box(body,trim,.117*s,.141+.018*i,.307,.002,.008,.003)
  }
  box(body,belt,0,.34,-.162,.342,.048,.024)
  box(body,metal,0,.34,-.182,.055,.052,.014)
  batch(body)
  const head = place(body,new T.Group(),0,.745,-.018)
  oval(head,shell,0,0,0,.146,.165,.171)
  oval(head,ink,0,-.082,-.012,.145,.098,.158)
  oval(head,rubber,0,.002,-.065,.158,.126,.153)
  oval(head,glass,0,.004,-.078,.153,.117,.151)
  oval(head,orange,0,.005,.01,.043,.166,.172)
  for (const s of sides) {
    oval(head,graphite,.146*s,-.011,-.011,.019,.055,.052)
    oval(head,metal,.158*s,-.011,-.011,.011,.028,.028)
    box(head,rubber,.06*s,.02,.154,.041,.012,.013,.005)
    box(head,rubber,.052*s,.045,.154,.033,.01,.012,.004)
    oval(head,graphite,.067*s,-.082,.13,.067,.026,.019)
  }
  box(head,ink,0,-.098,.135,.15,.023,.022,.007)
  batch(head)
  return head
}

function wingY(u: number) { return 4.76 - 1.32*u*u + .12*Math.sin(Math.PI * (u+1)*5)**2 }

function parachute(root: T.Group) {
  const wing = place(root, new T.Group(),0,0,0)
  const fabricPanel = cloth(0xff4a10)
  fabricPanel.side = T.DoubleSide
  fabricPanel.emissive.set(0x691304)
  const white = cloth(0xfff4db)
  white.side = T.DoubleSide
  const navy = cloth(0x132b44)
  navy.side = T.DoubleSide
  for (let cell = 0; cell < 10; cell++) {
    const geo = new T.PlaneGeometry(1,1,8,14)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const u = (cell + pos.getX(i) + .5) / 5 - 1, t = pos.getY(i) + .5
      pos.setXYZ(i, 3.65*u, wingY(u) - .48 * (t-.47)**2 - .24*t, (t-.5)*2.8)
    }
    geo.computeVertexNormals()
    const mat = [1,8].includes(cell) ? white : [0,9,4,5].includes(cell) ? navy : fabricPanel
    part(wing,geo,mat,0,0,0)
    const rim = geo.clone()
    rim.scale(1,1,-1)
    rim.translate(0,-.22,0)
    rim.computeVertexNormals()
    part(wing,rim,mat,0,0,0)
    box(wing,navy,(cell-4.5)*.73,wingY((cell-4.5)/5)-.31,-1.37,.723,.21,.04)
  }
  for (let j=-5;j<=5;j++) {
    const wall = new T.PlaneGeometry(2.8,.35)
    wall.rotateY(Math.PI/2)
    part(wing,wall,white,j*.73,wingY(j/5)-.34,0)
  }
  batch(wing)
  const cords = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(2*6*2*6),3)
  cords.setAttribute('position',pos)
  const lines = new T.LineSegments(cords,new T.LineBasicMaterial({color:0xfff5cf,transparent:true,opacity:.92}))
  lines.frustumCulled = false
  root.add(lines)
  const risers = sides.map(s => box(root,belt,s*.22,.75,0,.035,.65,.043))
  return (p: number, time: number, roll: number) => {
    wing.visible = lines.visible = p > .025
    for (const r of risers) r.visible = p > .025
    if (!wing.visible) return
    wing.position.set(.08*Math.sin(time*2), .59 + p*.15, .23*(1-p))
    wing.scale.set(.035+.965*p*p, p, .07 + .93*p)
    wing.rotation.z = roll * -.08 + Math.sin(time * 1.7)*.012
    wing.updateMatrix()
    const v = new V()
    let i = 0
    for (const s of sides) for (let j = 0; j <= 5; j++) for (const d of sides) {
      v.set(s*j*.73,wingY(j/5)-.42,d*1.12).applyMatrix4(wing.matrix)
      pos.setXYZ(i++,.22*s,1.04,0)
      pos.setXYZ(i++,v.x,v.y,v.z)
    }
    pos.needsUpdate = true
  }
}

export function skydiver(scene: T.Scene) {
  const root = new T.Group(), body = new T.Group()
  scene.add(root)
  root.add(body)
  const head = torso(body)
  const arms = sides.map(s => arm(body,s))
  const legs = sides.map(s => leg(body,s))
  const canopy = parachute(root)
  return (f: Flight, time: number) => {
    const exit = ease(f.elapsed / 1.1), fly = exit * (1 - f.spread)
    const roll = (f.vx - wind.x) / 26, flap = f.down / 61 * Math.sin(21*time)
    root.position.set(f.x,f.y + .932,f.z)
    body.rotation.set(-1.42*fly - .139*(1-exit),-.15*(1-exit)-.29*roll*exit,-.32*roll*exit,'YZX')
    head.rotation.set(.59*fly-.22*(1-exit),.15*Math.sin(time*.7)+.54*(1-exit)-.12,.045*roll)
    for (const {upper,lower,s} of arms) {
      upper.rotation.z = s*(.26 + fly*1.08 + f.spread*.91 + .032*flap)
      upper.rotation.x = .13 + .17*s*roll + fly*.11 - (.45+.19*s)*(1-exit)
      lower.rotation.z = s*(.07 + fly*.86 + f.spread*1.76)
      lower.rotation.x = .32 + .23*fly + (.62+.36*s)*(1-exit)
    }
    for (const {upper,lower,s} of legs) {
      upper.rotation.z = s*(.094 + .27*fly)
      upper.rotation.x = .11*s + .12 + .22*f.spread + fly*(.13 + .055*s*flap)
      lower.rotation.x = -.14 - .97*fly - .23*f.spread
    }
    canopy(f.spread,time,roll)
  }
}

export function aircraft(scene: T.Scene) {
  const cabin = place(scene,new T.Group(),-90,1800,282)
  const wall = surface(0x455664,.45,.56), floor = surface(0x313e46,.56,.48)
  floor.bumpMap = weave(7)
  floor.bumpScale = .007
  box(cabin,floor,0,-.077,3.6,3.44,.15,8.1)
  box(cabin,wall,0,2.65,3.6,3.5,.18,8.15)
  for (const s of sides) {
    box(cabin,wall,s*1.69,1.28,3.6,.17,2.62,8.12)
    box(cabin,rubber,s*1.58,1.26,-.36,.11,2.65,.145,.04)
    box(cabin,metal,s*1.52,1.2,-.35,.035,2.44,.055)
    box(cabin,rubber,s*1.54,1.38,.38,.164,1.13,.17,.058)
    box(cabin,surface(0xe1a626),s*1.417,1.4,.37,.065,.59,.064,.032)
    for(const h of [1.1,1.7])box(cabin,metal,s*1.48,h,.37,.19,.07,.083,.021)
    box(cabin,light,s*1.59,1.92,.01,.055,.278,.072)
    box(cabin,wall,s*4.3,2.21,3.6,6.7,.26,1.85,.12)
    box(cabin,wall,s*1.78,2.04,7,.17,3.9,1.88,.08)
    for(let j=0;j<6;j++) {
      box(cabin,metal,s*1.567,1.28,.45+j,.106,2.6,.071)
      box(cabin,rubber,s*(.23+.28*j),.005,3,.038,.016,6.7)
      for(let row=0;row<9;row++)
        box(cabin,metal,s*(.23+.28*j),.015,-.17+.16*row,.02,.007,.059)
    }
    for (let i=0;i<17;i++) oval(cabin,metal,s*1.516,.05+i*.15,-.31,.017,.017,.017)
  }
  box(cabin,rubber,0,2.516,-.29,3.18,.154,.16)
  box(cabin,surface(0xf7ac22),0,.004,-.36,3.28,.013,.16)
  for (let i=-8;i<=8;i++) box(cabin,rubber,i*.2,.012,-.36,.092,.004,.157).rotation.y = .37
  box(cabin,wall,0,1.26,7.52,3.43,2.7,.3)
  oval(cabin,wall,0,1.32,7.51,1.72,1.41,2.3)
  batch(cabin)
  return cabin
}
