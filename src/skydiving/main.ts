import { clamp, deployHeight, Flight, tick } from './flight'
import { createView, type View } from './view'
import { estimate, mobile, names, save, settings, type Settings } from './quality'
import { exportPhoto } from './photo'
import { Air } from './sound'

const el = (id:string) => document.getElementById(id)!
const canvas = el('world') as HTMLCanvasElement
const dialog = el('dialog') as HTMLDialogElement
const opts = settings()
const air = new Air()
let flight = new Flight()
let view:View
let t=0, last=0, leftover=0, lastPaint=0, landed=0, lastStats=0
let noticeUntil=0, toastTimer=0, best=0
let testing=false, lost=false, photo=false, capture:AbortController | undefined
const held=new Set<string>()
let steer:number | null=null, look:number | null=null, braking=false
let stickX=0, stickZ=0, lastX=0,lastY=0
const axis=el('pad').firstElementChild as HTMLElement
const bestKey='skyMY.record.1'
try{best=Number(localStorage.getItem(bestKey))||0}catch{ /* In-memory record */ }

function label(id:string, value:string){
  const e=el(id)
  if(e.textContent!==value)e.textContent=value
}
function state(mode:string){ document.body.dataset.state=mode }
function toast(msg:string) {
  label('toast',msg)
  clearTimeout(toastTimer)
  toastTimer=window.setTimeout(()=>label('toast',''),3500)
}
function tell(msg:string,sec=2.2) {
  label('notice',msg)
  noticeUntil=flight.elapsed+sec
}
function updateAudio() {
  const on=opts.sound
  el('audio').setAttribute('aria-pressed',String(on))
  el('audio').querySelector('use')!.setAttribute('href',on?'#volume':'#mute')
  air.drive(on && !lost && !dialog.open && !photo && !flight.done,flight.down)
}
function resetPad(){
  stickX=stickZ=0
  axis.style.transform=''
  steer=look=null
  braking=false
  held.clear()
}
function resetView() {
  Object.assign(view.orbit,{yaw:0,pitch:0,first:false})
}
function renderStill() {
  if(view && !lost && !capture && !testing)view.draw(flight,t,landed,0)
}
function resize(restore=false){
  if(!view || lost || capture || testing)return
  if(view.budget.native && innerWidth<innerHeight)view.budget.reset()
  canvas.classList.toggle('native',view.budget.native)
  view.resize(restore)
  renderStill()
}
function diagnostics() {
  const {budget:b,renderer}=view
  const [w,h]=b.output
  const [ground,cloud]=view.dimensions()
  const estimateMB=estimate(b.width,b.height,b.shadow,b.caps.hdr)
  const scaled=b.width<w || b.height<h
  label('diagnostics',[
    (b.native?'Native 8K':names[b.level])+' · '+(b.caps.hdr?'HDR':'SDR')+' · '+b.quality.fps+' FPS sasaran',
    'Paparan '+w+' × '+h+' · '+Math.round(100*b.width/w)+'%',
    'Render '+b.width+' × '+b.height+(scaled?' · Upscaled':''),
    'Had '+b.texture+' px · Pulau '+ground+' · Awan '+cloud+' px',
    'Mip '+view.format+' · GPU '+b.caps.compression+' · Maks '+b.caps.limit,
    'Bayang '+b.shadow+'² · 1 peta · Zarah GPU ≤ '+b.quality.particles,
    (b.quality.samples?'Awan 3D · '+b.quality.samples+' sampel':'Awan 2D + kabus')+' · Motion blur '+(opts.motion?'ON':'OFF'),
    b.fps.toFixed(1)+' FPS · p95 '+b.p95.toFixed(1)+' ms',
    'CPU '+b.cpu.toFixed(1)+' ms · GPU '+(b.gpu?b.gpu.toFixed(1)+' ms':'n/a'),
    renderer.info.render.calls+' panggilan · Anggaran '+estimateMB+' MiB',
  ].join('\n'))
  ;(el('native') as HTMLButtonElement).disabled=!view.fitsNative()||testing
  if (!view.fitsNative())label('nativeInfo','Peranti memerlukan skrin landskap, had GPU dan memori yang mencukupi.')
}
function panel(id:string) {
  resetPad()
  dialog.querySelectorAll('section').forEach(s=>s.hidden=s.id!==id)
  el('close').hidden=id==='recovery'||id==='result'
  if(!dialog.open)dialog.showModal()
  if(id==='graphics'){
    label('nativeInfo','')
    diagnostics()
  }
  updateAudio()
}
function close() {
  if(lost || testing)return
  dialog.close()
  last=performance.now()
  if(opts.sound)air.start()
  updateAudio()
}
function menu(){
  close()
  flight=new Flight()
  resetView()
  resetPad()
  landed=leftover=t=0
  el('record').hidden=!best
  el('record').querySelector('b')!.textContent=best.toLocaleString('en-US')
  state('door')
  label('toast','')
  label('notice','')
}
function start(){
  menu()
  flight.action()
  state('play')
  tell('Ikut penunjuk kuning ke gelang pertama',3)
  updateAudio()
  hud()
}
function chute(){
  if(flight.phase==='door')return start()
  if(flight.phase!=='dive')return
  flight.action()
  if(flight.openedAt){
    air.ping(152,29,.68)
    tell('Payung dibuka',1.8)
  } else tell('Boleh buka payung pada 600 m',1.5)
}
function finish(){
  const ok=flight.phase==='landed'
  if(ok && flight.score>best){
    best=flight.score
    try {localStorage.setItem(bestKey,String(best))}catch{ /* In memory */ }
  }
  const mark=Math.round(flight.distance)
  label('summary',ok?'Pendaratan selamat':'Terjunan tamat')
  label('outcome',!ok?'Payung belum terbuka':mark<=15?'Tepat sasaran!':'Dah mendarat!')
  const points=document.createElement('b')
  points.textContent=flight.score.toLocaleString('en-US')+' mata'
  el('results').replaceChildren(points,flight.rings+'/3 gelang · '+mark+' m dari pusat · '+flight.elapsed.toFixed(1)+' s')
  label('reason',ok?'Rekod peribadi  '+best.toLocaleString('en-US'):'Buka payung lebih awal. Kanopi perlukan 1.8 saat untuk mengembang sepenuhnya.')
  state('result')
  panel('result')
}
function hud(){
  const f=flight
  if(f.elapsed>noticeUntil)label('notice','')
  label('phase',f.phase==='glide'?'Meluncur':f.phase==='opening'?'Buka payung':'Jatuh bebas')
  label('altitude',Math.round(f.y).toLocaleString('en-US'))
  label('speed','↓ '+Math.round(f.down*3.6)+' km/j')
  label('rings','◎ '+f.rings+'/3')
  const deploy=el('deploy')
  const open=f.phase==='glide'
  deploy.classList.toggle('available',open || f.y<=deployHeight)
  deploy.classList.toggle('urgent',f.phase==='dive' && f.y<265)
  const name=open?'Tahan brek':f.phase==='opening'?'Membuka…':'Buka payung'
  const hint=open?(mobile?'Perlahan':'Shift'):f.y<=deployHeight?(mobile?'Ketik':'Space'):'≤ 600 m'
  const title=deploy.querySelector('b')!, caption=deploy.querySelector('span')!
  if(title.textContent!==name)title.textContent=name
  if(caption.textContent!==hint)caption.textContent=hint
  const m=view.marker(f), pin=el('waypoint')
  pin.hidden=f.done || (f.y<12 && m.distance<12)
  pin.classList.toggle('in',m.visible)
  pin.style.left=clamp(m.x*100,13,87)+'%'
  pin.style.top=clamp(m.y*100,18,77)+'%'
  el('needle').style.rotate=m.angle+'rad'
  const value=(f.gate===3?'Sasaran':'Gelang '+(f.gate+1))+' · '+m.distance+' m'
  const tag=pin.querySelector('span')!
  if(tag.textContent!==value)tag.textContent=value
}
function simulate(dt:number) {
  const x=stickX+Number(held.has('d')||held.has('arrowright'))-Number(held.has('a')||held.has('arrowleft'))
  const z=stickZ+Number(held.has('s')||held.has('arrowdown'))-Number(held.has('w')||held.has('arrowup'))
  const a=view.orbit.yaw, c=Math.cos(a), s=Math.sin(a)
  const input={x:c*x-s*z,z:s*x+c*z,brake:braking||held.has('shift')}
  const f=flight, gate=f.gate, height=f.y
  leftover+=dt
  while(leftover>=tick){ f.step(input);leftover-=tick }
  if(gate!==f.gate){
    if(f.hit)air.ping(630,1200,.38)
    tell(f.hit?'Gelang tepat!  +250':'Gelang terlepas',1.4)
  }
  if(f.phase==='dive' && height>deployHeight && f.y<=deployHeight)tell('Payung sedia',1.5)
  if(f.phase==='dive' && height>280 && f.y<=280){
    air.ping(820,380,.67)
    tell('Buka payung sekarang!',3)
  }
  if(f.done){
    if(!landed){air.ping(100,27,.61);resetPad();state('land')}
    landed+=dt
  }
}

function loop(now:number) {
  requestAnimationFrame(loop)
  const frame=now-last
  last=now
  if(lost || testing || photo || dialog.open || document.hidden)return
  const dt=clamp(frame/1000,0,.15)
  t+=dt
  if(flight.phase!=='door')simulate(dt)
  const step=now-lastPaint
  if(step<1000/63)return
  lastPaint=now
  const before=performance.now()
  view.draw(flight,t,landed,step/1000)
  if(flight.phase!=='door' && !flight.done)hud()
  if(now-lastStats>125) {
    air.drive(opts.sound && !flight.done,flight.down)
    lastStats=now
  }
  if(view.budget.sample(step,performance.now()-before,flight.phase==='opening')) resize()
  if(flight.done && landed>1.42)finish()
}
function pause(){
  if(view && !dialog.open && !photo && !lost && !flight.done && flight.phase!=='door')panel('pausePanel')
}
function perspective(){
  view.orbit.first=!view.orbit.first
  view.orbit.pitch=view.orbit.yaw=0
  if(!photo)tell(view.orbit.first?'Kamera helmet':'Kamera belakang',1.2)
  renderStill()
}

function stick(e:PointerEvent) {
  const r=el('pad').getBoundingClientRect()
  const x=(e.clientX-r.left-r.width/2)/(.36*r.width)
  const z=(e.clientY-r.top-r.height/2)/(.36*r.height)
  const d=Math.max(1,Math.hypot(x,z))
  stickX=x/d
  stickZ=z/d
  axis.style.transform='translate('+stickX*86+'%,'+stickZ*86+'%)'
}
canvas.onpointerdown=e=>{
  if(!view || lost || capture || dialog.open || flight.done)return
  canvas.setPointerCapture(e.pointerId)
  if(!photo && flight.phase!=='door' && e.clientX<innerWidth*.45 && steer===null){
    steer=e.pointerId
    const pad=el('pad')
    const radius=pad.offsetWidth/2
    pad.style.left=clamp(e.clientX-radius,4,innerWidth*.45-radius)+'px'
    pad.style.bottom=clamp(innerHeight-e.clientY-radius,4,innerHeight-2*radius)+'px'
    stick(e)
  }else{
    look=e.pointerId
    lastX=e.clientX
    lastY=e.clientY
  }
}
canvas.onpointermove=e=>{
  if(e.pointerId===steer)stick(e)
  if(e.pointerId===look && !capture){
    view.orbit.yaw-=(e.clientX-lastX)*Math.PI*2/innerWidth
    view.orbit.pitch=clamp(view.orbit.pitch+(e.clientY-lastY)*2.3/innerHeight,-1.98,.7)
    lastX=e.clientX
    lastY=e.clientY
    if(photo)renderStill()
  }
}
canvas.onlostpointercapture=e=>{
  if(e.pointerId===steer){
    stickX=stickZ=0
    axis.style.transform=''
    el('pad').removeAttribute('style')
    steer=null
  }
  if(e.pointerId===look)look=null
}
canvas.ondblclick=()=>{ if(!capture){resetView();renderStill()} }
el('deploy').onpointerdown=e=>{
  el('deploy').setPointerCapture(e.pointerId)
  if(flight.phase==='glide')braking=true
  else chute()
}
el('deploy').onlostpointercapture=()=>braking=false
el('deploy').onclick=e=>{if(e.detail===0)chute()}
el('start').onclick=start
el('audio').onclick=()=>{
  opts.sound=!opts.sound
  if(opts.sound) air.start()
  save(opts)
  updateAudio()
}
el('cameraMode').onclick=perspective
el('gear').onclick=()=>panel('graphics')
el('stop').onclick=pause
el('resume').onclick=el('ok').onclick=el('close').onclick=close
el('home').onclick=el('restart').onclick=menu
el('retry').onclick=start
el('reload').onclick=()=>location.reload()
dialog.oncancel=e=>{
  e.preventDefault()
  if(flight.done)menu()
  else close()
}
window.addEventListener('keydown',e=>{
  if(!view || lost || dialog.open || e.metaKey || e.altKey || e.ctrlKey)return
  const k=e.key.toLowerCase()
  if(photo){
    if(k==='escape')leavePhoto()
    else if(k==='c' && !capture)perspective()
    return
  }
  if(k===' ' || k.startsWith('arrow'))e.preventDefault()
  if(e.repeat)return
  held.add(k)
  if(k==='p'|| k==='escape')pause()
  if(k===' '||k==='enter' && e.target===document.body)chute()
  if(k==='c')perspective()
  if(k==='r')resetView()
})
window.addEventListener('keyup',e=>held.delete(e.key.toLowerCase()))
window.addEventListener('blur',pause)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
window.addEventListener('resize',()=>{resize();if(photo)dimensions()})
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault()
  lost=true
  capture?.abort()
  panel('recovery')
})
canvas.addEventListener('webglcontextrestored',()=>{
  lost=false
  view.budget.reset()
  resize(true)
  close()
  if(flight.done)finish()
  else pause()
})

function controls(){
  for(const id of ['texture','shadow']){
    const entry=el(id) as HTMLSelectElement
    for(const px of [1024,2048,4096,8192]){
      if(px<=view.budget.caps.limit)entry.add(new Option(px+' px',String(px)))
    }
  }
  const fields=Array.from(el('graphics').querySelectorAll<HTMLInputElement|HTMLSelectElement>('select,input'))
  function refresh(){
    for(const field of fields) {
      const value=opts[field.id as keyof Settings]
      if(field instanceof HTMLInputElement)field.checked=!!value
      else if(field.id==='scale' && value && value!==1)field.value=String(value).slice(1)
      else field.value=String(value)
    }
  }
  refresh()
  for(const field of fields)field.onchange=()=>{
    const value=field instanceof HTMLInputElement ? field.checked :
      field.id==='preset'?field.value:Number(field.value)
    Object.assign(opts,{[field.id]:value})
    save(opts)
    view.budget.reset()
    resize()
    diagnostics()
  }
  el('auto').onclick=()=>{
    Object.assign(opts,{preset:'Auto',texture:0,shadow:0,scale:0,display:0})
    refresh()
    save(opts)
    view.budget.reset()
    resize()
    diagnostics()
    label('nativeInfo','')
  }
  el('native').onclick=async()=>{
    testing=true
    label('nativeInfo','Menguji beban GPU…')
    diagnostics()
    el('graphics').inert=true
    try{
      const ok=await view.testNative()
      label('nativeInfo',ok && view.budget.native?'Native 8K aktif':'Ujian beban melebihi had. Mod asal dipulihkan.')
    }catch{
      label('nativeInfo','GPU tidak dapat melengkapkan ujian.')
    }finally{
      testing=false
      el('graphics').inert=false
      resize()
      diagnostics()
    }
  }
}
function dimensions() {
  const side=opts.photo, vertical=innerWidth<innerHeight
  label('dimensions',vertical?side*9/16+' × '+side:side+' × '+side*9/16)
  ;(el('resolution') as HTMLSelectElement).value=String(side)
}
function leavePhoto() {
  if(capture){capture.abort();return}
  photo=false
  el('studio').hidden=el('frame').hidden=true
  state(flight.phase==='door'?'door':'play')
  last=performance.now()
  updateAudio()
}
el('leave').onclick=leavePhoto
el('photo').onclick=()=>{
  resetPad()
  photo=true
  updateAudio()
  state('photo')
  el('studio').hidden=el('frame').hidden=false
  label('toast','')
  dimensions()
  renderStill()
}
el('resolution').onchange=()=>{
  opts.photo=Number((el('resolution') as HTMLSelectElement).value)
  save(opts)
  dimensions()
}
el('cancel').onclick=()=>capture?.abort()
el('capture').onclick=async()=>{
  if(capture)return
  const vertical=innerWidth<innerHeight
  const dims=el('dimensions').textContent!.replaceAll(' ','')
  const frame=el('frame')
  renderStill()
  frame.style.background='center / 100% 100% no-repeat url('+canvas.toDataURL('image/jpeg',.9)+')'
  capture=new AbortController()
  el('cancel').hidden=false
  el('capture').hidden=true
  ;(el('resolution') as HTMLSelectElement).disabled=true
  try{
    const file=await exportPhoto(view,opts.photo,vertical,capture.signal,p=>label('dimensions',p+'%'))
    const link=document.createElement('a')
    link.href=URL.createObjectURL(file)
    link.download='SkydivingMY-'+dims+'.png'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),60000)
    toast('PNG '+dims+' siap')
  }catch{
    if(capture.signal.aborted)toast('Eksport dibatalkan')
    else toast('Eksport gagal. Pilih saiz lebih kecil dan cuba lagi.')
  }finally{
    capture=undefined
    frame.style.background=''
    el('capture').hidden=false
    el('cancel').hidden=true
    ;(el('resolution') as HTMLSelectElement).disabled=false
    dimensions()
    resize()
  }
}

async function boot(){
  try{
    view=await createView(canvas,opts)
    controls()
    // Warm shader variants for the canopy and ground while the loading screen is up.
    const preview=new Flight()
    preview.phase='glide'
    preview.elapsed=6
    preview.openedAt=2
    preview.y=5
    view.draw(preview,0,0,0)
    menu()
    renderStill()
    last=lastPaint=performance.now()
    requestAnimationFrame(loop)
  }catch(e){
    console.error(e)
    label('loadText','Tak dapat memuatkan grafik. Semak WebGL 2 dan muat semula.')
  }
}
void boot()
