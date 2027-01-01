import type { View } from './view'

// Encode RGB scanlines incrementally. Never allocate a full-resolution GPU surface.
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=n&1?0xedb88320^(n>>>1):n>>>1
  return n>>>0
})
function chunk(name:string, data:Uint8Array) {
  const bytes=new Uint8Array(12+data.length)
  const view=new DataView(bytes.buffer)
  view.setUint32(0,data.length)
  bytes.set(new TextEncoder().encode(name),4)
  bytes.set(data,8)
  let crc=0xffffffff
  for(let k=4;k<bytes.length-4;k++) crc=crcTable[(crc^bytes[k])&255]^(crc>>>8)
  view.setUint32(bytes.length-4,crc^0xffffffff)
  return bytes
}

export async function exportPhoto(view:View,side:number,vertical:boolean,signal:AbortSignal,progress:(p:number)=>void) {
  const w=vertical?side*9/16:side, h=vertical?side:side*9/16
  const header=new Uint8Array(13)
  new DataView(header.buffer).setUint32(0,w)
  new DataView(header.buffer).setUint32(4,h)
  header.set([8,2,0,0,0],8)
  const parts:BlobPart[]=[new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',header)]
  const stream=new CompressionStream('deflate')
  const writer=stream.writable.getWriter()
  const read=stream.readable.pipeTo(new WritableStream({
    write(data){parts.push(chunk('IDAT',data))},
  }))
  const cols=Math.ceil(w/Math.min(1920,view.budget.caps.limit-24))
  const rows=Math.ceil(h/Math.min(1080,view.budget.caps.limit-24))
  const stepX=Math.ceil(w/cols),stepY=Math.ceil(h/rows)
  let received=false
  const camera=view.photo(w,h)
  try {
    for(let y=0;y<h;y+=stepY) {
      const th=Math.min(stepY,h-y)
      const lines=new Uint8Array((w*3+1)*th)
      for(let x=0;x<w;x+=stepX){
        signal.throwIfAborted()
        const tw=Math.min(stepX,w-x)
        const pixels=camera.tile(x,y,tw,th)
        for(let j=0;j<th;j++){
          let dest=j*(w*3+1)+1+x*3
          let src=(th-1-j)*tw*4
          if(pixels[src+3]) received=true
          for(let i=0;i<tw;i++){
            lines[dest++]=pixels[src++]
            lines[dest++]=pixels[src++]
            lines[dest++]=pixels[src++]
            src++
          }
        }
        progress(Math.round(100*(y/stepY*cols+x/stepX+1)/(rows*cols)))
        await new Promise(resolve=>setTimeout(resolve,12))
      }
      signal.throwIfAborted()
      await writer.write(lines)
    }
    if (!received) throw new Error('Empty frame')
    await writer.close()
    await read
    signal.throwIfAborted()
    parts.push(chunk('IEND',new Uint8Array()))
    return new Blob(parts,{type:'image/png'})
  } catch (error) {
    await Promise.allSettled([writer.abort(),read])
    throw error
  } finally {
    camera.finish()
  }
}
