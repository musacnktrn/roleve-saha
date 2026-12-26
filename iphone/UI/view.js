'use strict'
const vsub=(a,b)=>a.map((v,i)=>v-b[i]),vadd=(a,b)=>a.map((v,i)=>v+b[i]),vmul=(a,t)=>a.map(v=>v*t),vdot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const INITIAL=()=>({angle:.5,elev:.5,zoom:1,pan:[0,0],view:'3d',style:'solid',hideTop:true,split:false,cut:1.2,snap:true,mode:'single',layer:null,low:null,high:null})
function bounds(vs){
 let lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
 for(let v of vs)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],v[i]);hi[i]=Math.max(hi[i],v[i])}
 return {lo,hi,center:vmul(vadd(lo,hi),.5),span:vsub(hi,lo)}
}
function cutLines(scans,V){
 let z=V.cut
 if(V.view==='section'&&V.sectionAxis)return scans.flatMap(s=>G.section(s.vertices,s.faces,V.sectionOrigin,[-V.sectionAxis[1],V.sectionAxis[0],0]))
 return scans.flatMap(s=>G.section(s.vertices,s.faces,V.view==='section'?[0,z,0]:[0,0,z],V.view==='section'?[0,1,0]:[0,0,1]))
}
function viewer(el,scans,V,onPick,markers,closed=false){
 const ctx=el.getContext('2d'),screens=new Map(),K=Math.min(2,devicePixelRatio||1)
 let w,h,scale,cx,cy,side,up,toward,bound,frame=0,moved=false,pinch=null
 const arr=scans.map(s=>{
  let raw=s.vertices,delta=V.split?s.level*3:0
  let ps=delta?raw.map(p=>[p[0],p[1],p[2]+delta]):raw
  let b=bounds(ps),clr={},cells=[]
  for(let e of s.elements||[])if(Number.isInteger(e.first))for(let j=0;j<8;j++)clr[e.first+j]=e.kind
  for(let i=0;i<s.faces.length;i++){
   let f=s.faces[i],a=ps[f[0]],q=ps[f[1]],c=ps[f[2]],t=vsub(q,a),r=vsub(c,a)
   let n=[t[1]*r[2]-t[2]*r[1],t[2]*r[0]-t[0]*r[2],t[0]*r[1]-t[1]*r[0]],norm=Math.hypot(...n)||1
   n=vmul(n,1/norm)
   let z=(a[2]+q[2]+c[2])/3
   if(V.low!=null&&z-delta<V.low||V.high!=null&&z-delta>=V.high)continue
   // Only remove horizontal upper faces from the 3D preview. Model, sections and exports use original geometry.
   if(V.hideTop&&V.view==='3d'&&s.kind==='inside'&&['GLB','OBJ','ARKit'].includes(s.source)&&b.span[2]>1.6&&Math.abs(n[2])>.88&&z>b.hi[2]-Math.min(.32,b.span[2]*.1))continue
   const kind=clr[f[0]],base=s.meta?.baseCount||0
   let material=kind==='window'?'#27757b':kind==='door'?'#ae6b43':kind==='stairs'?'#ba885e':kind==='object'?'#388578':kind==='detail'?'#355a60':Math.abs(n[2])>.8?(z<b.center[2]?'#ddcaa7':'#d1dfd9'):(s.kind==='outside'?'#faf6e8':'#e1eee9')
   cells.push({f,i,n,z,material,cut:base>0&&i<2*base+2*(base-2)&&s.kind==='inside',outer:s.kind==='outside'&&base>0})
  }
  let edges=new Map()
  if(onPick&&V.snap==='edge'){
   for(let e of cells)for(let j=0;j<3;j++){
    let i=e.f[j],k=e.f[(j+1)%3],key=Math.min(i,k)+':'+Math.max(i,k)
    if(!edges.has(key))edges.set(key,e.n)
    else if(edges.get(key)&&Math.abs(vdot(edges.get(key),e.n))>.999)edges.set(key,null)
   }
  }
  return {s,ps,delta,b,cells,edges,shown:[],pp:[]}
 })
 const areas=arr.flatMap(q=>[q.b.lo,q.b.hi]);bound=bounds(areas)
 const lines=['section','plan'].includes(V.view)?cutLines(scans,V):[]
 let project=i=>{let p=vsub(i,bound.center);return [cx+vdot(p,side)*scale,cy-vdot(p,up)*scale,vdot(p,toward)]}
 function textAt(p,t,color='#0c504d'){
  ctx.font='bold 12px -apple-system, Arial';ctx.textAlign='center';ctx.textBaseline='middle'
  let width=ctx.measureText(t).width+14,x=Math.max(width/2+2,Math.min(w-width/2-2,p[0])),y=Math.min(h-15,Math.max(15,p[1]))
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x-width/2,y-11,width,22,6);ctx.fill();ctx.fillStyle='white';ctx.fillText(t,x,y)
 }
 function point(p){return project(p)}
 function line(a,b,c='#183e42',wd=1){
  ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=c;ctx.lineWidth=wd;ctx.stroke()
 }
 function draw(light=false){
  if(!el.isConnected)return
  w=el.clientWidth;h=el.clientHeight
  if(!w||!h)return
  if(el.width!==Math.round(w*K)||el.height!==Math.round(h*K)){el.width=Math.round(w*K);el.height=Math.round(h*K)}
  ctx.setTransform(K,0,0,K,0,0);ctx.clearRect(0,0,w,h)
  let a=V.view==='3d'?V.angle:V.view==='side'?Math.PI/2:0,b=V.view==='3d'?V.elev:V.view==='plan'?Math.PI/2:0
  if(V.view==='section'&&V.sectionAxis)a=Math.atan2(V.sectionAxis[1],V.sectionAxis[0])
  let c=Math.cos(a),s=Math.sin(a),t=Math.sin(b),u=Math.cos(b)
  side=[c,s,0];up=[-s*t,c*t,u];toward=[s*u,-c*u,t]
  let width=vdot(bound.span,side.map(Math.abs)),height=vdot(bound.span,up.map(Math.abs))
  // Keep all fitted corners clear of the view buttons, dimension label and bottom controls.
  const topBar=el.parentElement.querySelector('.banner'),bottomBar=el.parentElement.querySelector('.overlay')
  const top=(topBar?topBar.offsetTop+topBar.offsetHeight:0)+(tool==='measure'?42:16)
  const bottom=bottomBar?bottomBar.offsetTop-16:h-40
  const room=Math.max(48,bottom-top)
  scale=Math.min((w-40)/Math.max(.001,width),room/Math.max(.001,height),800)*V.zoom;cx=w/2+V.pan[0];cy=top+room/2+V.pan[1]
  let visible=[]
  for(let r of arr){
   r.pp=r.ps.map(project);r.shown=[];let stride=light?Math.ceil(r.cells.length/6500):1
   for(let j=0;j<r.cells.length;j+=stride){
    let e=r.cells[j],p=r.pp[e.f[0]],q=r.pp[e.f[1]],l=r.pp[e.f[2]]
    if(e.cut&&V.view==='3d'&&vdot(e.n,toward)>.015)continue
    if(Math.max(p[0],q[0],l[0])<0||Math.min(p[0],q[0],l[0])>w||Math.max(p[1],q[1],l[1])<0||Math.min(p[1],q[1],l[1])>h)continue
    if(V.view==='section'||V.view==='plan')continue
    r.shown.push(e);visible.push({p,q,l,e,d:(p[2]+q[2]+l[2])/3,r})
   }
  }
  if(lines.length||V.view==='section'||V.view==='plan'){
   for(let [a,b] of lines)line(point(a),point(b),'#144948',2)
   if(!lines.length)textAt([w/2,h/2],'Bu düzlemde kesit yok.','#784521')
  }else{
   if(V.style!=="points"&&!light)paintDepth(ctx,visible,K,V.style)
   else visible.sort((a,b)=>a.d-b.d)
   for(let {p,q,l,e,r} of (V.style==="points"||light?visible:[])){
    if(V.style==='points'||(light&&visible.length>5400)){ctx.fillStyle=r.s.kind==='inside'?'#17786c':'#214c62';ctx.fillRect(p[0]-1,p[1]-1,2.8,2.8);continue}
    ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.lineTo(l[0],l[1]);ctx.closePath()
    let lightness=Math.abs(vdot(e.n,[.4,-.28,.8]))
    ctx.fillStyle=e.material;ctx.fill()
    ctx.fillStyle='rgba(12,50,56,'+(.24*(1-lightness))+')';ctx.fill()
    ctx.strokeStyle=V.style==='mesh'?'#15464f9a':'#123b401f';ctx.lineWidth=V.style==='mesh'?.85:.45;ctx.stroke()
   }
  }
  if(arr.length===1&&arr[0].s.source==='RoomPlan'&&V.view==='3d'){for(let e of arr[0].s.elements){if(!['door','window','opening'].includes(e.kind))continue;let pts=e.points.map(project);for(let i=0;i<pts.length;i++)line(pts[i],pts[(i+1)%pts.length],e.kind==='window'?'#058774':'#a15323',1.6)}}
  if(V.split)for(let r of arr)textAt([55,project(r.b.center)[1]],titleFloor(r.s.level))
  let ms=markers.map(project)
  if(ms.length>1){for(let j=1;j<ms.length;j++)line(ms[j-1],ms[j],'#048d79',3);if(closed&&ms.length>2)line(ms.at(-1),ms[0],'#048d79',3)}
  if(ms.length===2&&!closed&&tool==='measure'){
   let len=G.measure(markers[0],markers[1])[what]
   textAt([(ms[0][0]+ms[1][0])/2,Math.max(65,Math.min(ms[0][1],ms[1][1])-29)],meter(len))
  }
  ms.forEach((p,i)=>{
   ctx.fillStyle='#00685e';ctx.beginPath();ctx.arc(p[0],p[1],10,0,2*Math.PI);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke()
   ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText('ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]||String(i+1),p[0],p[1])
  })
  let len=[.001,.005,.01,.05,.1,.25,.5,1,2,5,10,20,50,100,200,500,1000].filter(m=>m*scale<85).pop()
  if(len){let x=16,y=h-19;line([x,y],[x+len*scale,y],'#103a3a',1.8);for(let k of [x,x+len*scale])line([k,y],[k,y-5]);ctx.fillStyle='#173f3d';ctx.font='bold 11px Arial';ctx.textAlign='left';ctx.fillText((len<1?len*100+' cm':len+' m'),x,y-12)}
  ctx.fillStyle='#234d4f';ctx.font='600 11px Arial';ctx.textAlign='right';ctx.fillText('× '+V.zoom.toFixed(1),w-15,h-19)
 }
 function select(x,y){
  if(!onPick)return
  if(['plan','section'].includes(V.view)){
   let best=14,res=null
   // A slice crosses many triangle seams on a flat wall. Only open ends and changes
   // of direction are real corner targets. Retain the exact world endpoint on tap.
   const near=new Map()
   function endpoint(p,P,Q){
    const distance=Math.hypot(P[0]-x,P[1]-y)
    if(distance>14)return
    const key=p.map(v=>Math.round(v*1e7)).join(',')
    const dx=Q[0]-P[0],dy=Q[1]-P[1],n=Math.hypot(dx,dy)
    if(n<1e-7)return
    const hit=near.get(key)
    if(!hit)near.set(key,{point:p,distance,x:dx/n,y:dy/n,straight:false,turn:false})
    else{
     const cosine=(hit.x*dx+hit.y*dy)/n
     if(cosine<-.99999)hit.straight=true
     else if(cosine<.99999)hit.turn=true
    }
   }
   for(const pair of lines){
    const [A,B]=pair.map(project),dx=B[0]-A[0],dy=B[1]-A[1]
    if(V.snap===true){endpoint(pair[0],A,B);endpoint(pair[1],B,A)}
    const f=Math.min(1,Math.max(0,((x-A[0])*dx+(y-A[1])*dy)/(dx*dx+dy*dy||1)))
    const dd=Math.hypot(A[0]+dx*f-x,A[1]+dy*f-y)
    if(dd<best){best=dd;res=vadd(pair[0],vmul(vsub(pair[1],pair[0]),f))}
   }
   let corner=null
   for(const c of near.values())if((!c.straight||c.turn)&&(!corner||c.distance<corner.distance))corner=c
   if(corner)return onPick(corner.point)
   if(res)return onPick(res)
   return notify('Kesit çizgisine dokun.')
  }
  let u=vadd(bound.center,vadd(vmul(side,(x-cx)/scale),vmul(up,(cy-y)/scale))),from=vadd(u,vmul(toward,Math.hypot(...bound.span)+1)),nearest=null,source=null,depth=Infinity
  for(let r of arr){
   if(!r.shown.length)continue
   let hit=G.ray(r.ps,r.shown.map(f=>f.f),from,vmul(toward,-1))
   if(!hit)continue
   let d=vdot(vsub(from,hit.point),toward)
   if(d>=depth)continue
   depth=d;nearest=hit.point;source=r.s.id
   if(V.snap==='edge'){
    let best=16,f=r.shown[hit.face].f
    for(let j=0;j<3;j++){
     let i=f[j],k=f[(j+1)%3],key=Math.min(i,k)+':'+Math.max(i,k)
     if(!r.edges.get(key))continue
     let a=r.pp[i],b=r.pp[k],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)))
     let d=Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)
     if(d<best){best=d;nearest=vadd(r.ps[i],vmul(vsub(r.ps[k],r.ps[i]),t))}
    }
   }else if(V.snap){
    let best=17
    for(let k of r.shown[hit.face].f){let ds=Math.hypot(r.pp[k][0]-x,r.pp[k][1]-y);if(ds<best){nearest=r.ps[k];best=ds}}
   }
  }
  if(nearest)onPick(nearest,source);else notify('Ölçülebilir yüzeye dokun.')
 }
 const local=e=>{let b=el.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
 let lens=null,timer=0
 function clearLens(){clearTimeout(timer);lens?.remove();lens=null}
 function magnify(x,y){
  if(!onPick||moved||screens.size!==1||!el.isConnected)return
  if(!lens){
   lens=document.createElement('canvas');lens.id='lens';lens.width=lens.height=216
   lens.style.cssText='position:absolute;pointer-events:none;width:108px;height:108px;border:3px solid white;border-radius:55px;box-shadow:0 4px 16px #0a424440;background:#e2eee8;inset:auto;z-index:2'
   el.parentNode.append(lens)
  }
  lens.style.left=Math.max(3,Math.min(w-111,x-54))+'px'
  lens.style.top=(y>139?y-133:Math.min(h-112,y+24))+'px'
  let k=lens.getContext('2d');k.clearRect(0,0,216,216);k.drawImage(el,(x-22)*K,(y-22)*K,44*K,44*K,0,0,216,216)
  k.beginPath();k.moveTo(85,108);k.lineTo(131,108);k.moveTo(108,85);k.lineTo(108,131)
  k.strokeStyle='#fff';k.lineWidth=6;k.stroke();k.lineWidth=3;k.strokeStyle='#014941';k.stroke()
 }
 el.oncontextmenu=e=>e.preventDefault()
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);screens.set(e.pointerId,local(e));clearLens();if(screens.size===1){moved=false;timer=setTimeout(()=>magnify(...local(e)),310)}else moved=true;pinch=null}
 el.onpointermove=e=>{
  if(!screens.has(e.pointerId))return
  let a=screens.get(e.pointerId),b=local(e),dx=b[0]-a[0],dy=b[1]-a[1]
  if(lens){magnify(...b);return}
  if(!moved&&Math.hypot(dx,dy)<5)return
  clearLens()
  moved=true;screens.set(e.pointerId,b)
  if(screens.size>=2){
   let [p,q]=screens.values(),d=Math.hypot(p[0]-q[0],p[1]-q[1])
   if(pinch>5)V.zoom=Math.min(18,Math.max(.25,V.zoom*d/pinch))
   pinch=d;V.pan[0]+=dx/2;V.pan[1]+=dy/2
  }else if(V.view==='3d'){V.angle+=dx*.01;V.elev=Math.max(-1.5,Math.min(1.53,V.elev+dy*.009))}
  else{V.pan[0]+=dx;V.pan[1]+=dy}
  cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>draw(true))
 }
 el.onpointerup=e=>{clearLens();let p=local(e);screens.delete(e.pointerId);if(!screens.size){cancelAnimationFrame(frame);draw();if(!moved)try{select(...p)}catch(x){notify(x.message)}}}
 el.onpointercancel=()=>{clearLens();screens.clear();cancelAnimationFrame(frame);draw()}
 el.onwheel=e=>{if(e.ctrlKey){e.preventDefault();V.zoom=Math.max(.25,Math.min(18,V.zoom*Math.exp(-e.deltaY*.01)));draw()}}
 let ob=new ResizeObserver(()=>draw());ob.observe(el);draw()
 return {draw,project,select,dispose(){clearLens();ob.disconnect();cancelAnimationFrame(frame)}}
}

