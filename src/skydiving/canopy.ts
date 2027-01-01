import * as T from 'three'

const span = 3.65, chord = 2.8, columns = 12, rows = 20
// One profile for both skins, internal ribs and suspension points. t=0 is the open nose.
export function wingPoint(out: T.Vector3, u: number, t: number, upper: boolean) {
  const billow = Math.pow(Math.abs(Math.sin(Math.PI*5*u)),.68)
  const camber = 4.48 - 1.32*u*u + .14*Math.sin(Math.PI*t) - .12*t
  const thickness = (1-t)*(.103+.29*Math.sqrt(t)+.087*billow)
  const fold = .008*Math.sin(42*u+8*t)*Math.sin(t*Math.PI)*billow
  return out.set(span*u,camber + (upper ? thickness : -.72*thickness) + fold, (t-.5)*chord)
}

export function canopyCell(cell: number) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = []
  const point = new T.Vector3()
  function strip(rib: boolean, upper: boolean) {
    const n = rib ? 1 : columns
    for (let j=0; j<=rows; j++) for (let i=0; i<=n; i++) {
      const s = i/n, t = j/rows, k = positions.length/3
      const u = (cell+(rib ? Number(upper) : s))/5-1
      wingPoint(point,u,t,rib ? i===1 : upper)
      positions.push(point.x,point.y,point.z)
      const shade = rib ? .49 : i===0 || i===n || j===rows-1 ? .68 : j===0 ? .8 : 1
      colors.push(shade,shade,shade)
      uv.push(s,t)
      if (i && j) {
        if (upper) indices.push(k-n-2,k-1,k, k-n-2,k,k-n-1)
        else indices.push(k-n-2,k,k-1, k-n-2,k-n-1,k)
      }
    }
  }
  strip(false,true)
  strip(false,false)
  strip(true,false)
  if (cell===9) strip(true,true)
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}
