'use strict'
// Orthographic, screen-space depth. Matches the CPU picking ray.
function paintDepth(ctx,visible,K,style) {
 const w=ctx.canvas.width,h=ctx.canvas.height,out=ctx.createImageData(w,h),bytes=out.data,z=new Float32Array(w*h)
 z.fill(-Infinity)
 for(let {p,q,l,e} of visible){
  let a=p[0]*K,b=p[1]*K,c=q[0]*K,d=q[1]*K,m=l[0]*K,n=l[1]*K
  let det=(d-n)*(a-m)+(m-c)*(b-n)
  if(Math.abs(det)<.00001)continue
  let left=Math.max(0,Math.floor(Math.min(a,c,m))),right=Math.min(w-1,Math.ceil(Math.max(a,c,m))),top=Math.max(0,Math.floor(Math.min(b,d,n))),bottom=Math.min(h-1,Math.ceil(Math.max(b,d,n)))
  let color=parseInt(e.material.slice(1),16),light=.72+.31*Math.abs(vdot(e.n,[.36,-.64,.92]))
  let R=((color>>16)&255)*light,G=((color>>8)&255)*light,B=(color&255)*light
  let dw=(d-n)/det,du=(n-b)/det,sy=(m-c)/det,ty=(a-m)/det
  let width=style==='mesh'?.8:.28,aw=width*K*Math.hypot(dw,sy),bw=width*K*Math.hypot(du,ty),cw=width*K*Math.hypot(du+dw,sy+ty)
  for(let y=top;y<=bottom;y++){
   let x0=dw*(left+.5-m)+sy*(y+.5-n),x1=du*(left+.5-m)+ty*(y+.5-n),idx=y*w+left
   for(let x=left;x<=right;x++,idx++,x0+=dw,x1+=du){
    let x2=1-x0-x1
    if(x0<-.0000001||x1<-.0000001||x2<-.0000001)continue
    let value=p[2]*x0+q[2]*x1+l[2]*x2
    if(value<z[idx])continue
    z[idx]=value
    let i=idx*4,edge=x0<aw||x1<bw||x2<cw?style==='mesh'?.62:.94:1
    bytes[i]=R*edge;bytes[i+1]=G*edge;bytes[i+2]=B*edge;bytes[i+3]=255
   }
  }
 }
 ctx.putImageData(out,0,0)
}
