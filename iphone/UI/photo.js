'use strict'
// Rectification uses a user-identified, independently sized rectangular plane.
let plate=null
async function planeStart(id){
 const q=P.notes.find(q=>q.id===id);check(q?.image,'Önce kayıtlı bir fotoğraf seç.')
 const img=new Image();img.src=q.image;await img.decode()
 plate={id,img,points:[],rect:null,check:[],ab:[],ok:false,span:0}
 sheet('Düzlemi doğrult',text('Aynı duvar üzerindeki ölçülmüş bir dikdörtgeni sol üstten başlayıp saat yönünde işaretle. İzdüşüm dışındaki çıkmaları ölçme.')+
 '<canvas id="photoPlane" aria-label="Köşeleri işaretlenecek fotoğraf"></canvas><div id="planeHint" class="delta"></div>'+
 grid(decimal('trueWidth','Gerçek en (m)'),decimal('trueHeight','Gerçek boy (m)'))+
 line(B('planeUndo','Geri al','undo'),B('planeRun','Doğrult','target','primary'))+
 '<div id="planeRest"></div>')
 let c=$('#photoPlane');c.width=img.naturalWidth;c.height=img.naturalHeight
 c.onpointerup=e=>{
  let r=c.getBoundingClientRect(),p=[(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]
  let pts=plate.rect?(plate.ok?plate.ab:plate.check):plate.points
  if(pts.length<(plate.rect?2:4))pts.push(p)
  markPlane()
 }
 markPlane()
}
function markPlane(){
 let c=$('#photoPlane'),ctx=c.getContext('2d'),f=plate,pts=f.rect?(f.ok?f.ab:f.check):f.points,unit=c.width/c.getBoundingClientRect().width
 ctx.drawImage(f.rect||f.img,0,0,c.width,c.height)
 pts.forEach(([x,y],i)=>{
  if(i>0){ctx.beginPath();ctx.moveTo(...pts[i-1]);ctx.lineTo(x,y);ctx.strokeStyle='#ffbb46';ctx.lineWidth=2*unit;ctx.stroke()}
  ctx.fillStyle='#07594c';ctx.beginPath();ctx.arc(x,y,9*unit,0,2*Math.PI);ctx.fill()
  ctx.fillStyle='white';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+12*unit+'px Arial';ctx.fillText(String(i+1),x,y)
 })
 let hint='Köşe · '+pts.length+' / 4'
 if(f.rect){
  hint=(f.ok?'Ölçü':'Bağımsız kontrol')+' · '+pts.length+' / 2'
  if(pts.length===2){
   let [a,b]=pts
   f.span=Math.hypot((a[0]-b[0])*f.w/c.width,(a[1]-b[1])*f.h/c.height)
   hint+=' · '+meter(f.span)
  }
 }
 $('#planeHint').textContent=hint
}
function rectify(){
 const f=plate;check(!f.rect&&f.points.length===4,'Dört köşeyi sırayla seç.')
 let w=number(val('trueWidth'),.01,200),h=number(val('trueHeight'),.01,200)
 check(Math.min(w,h)/Math.max(w,h)>.025,'Daha dengeli bir dikdörtgen seç.')
 let src=document.createElement('canvas');src.width=f.img.naturalWidth;src.height=f.img.naturalHeight
 let ctx=src.getContext('2d');ctx.drawImage(f.img,0,0)
 let from=ctx.getImageData(0,0,src.width,src.height).data
 let dest=document.createElement('canvas'),W=dest.width=Math.round(960*w/Math.max(w,h)),H=dest.height=Math.round(960*h/Math.max(w,h)),tar=dest.getContext('2d')
 let corners=[[0,0],[W,0],[W,H],[0,H]]
 for(let j=0;j<4;j++){let [a,b,c]=[0,1,2].map(k=>f.points[(j+k)%4]);check((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])>0,'Köşeleri sırasıyla sol üst, sağ üst, sağ alt ve sol altta seç.')}
 let M=G.homography(corners,f.points),im=tar.createImageData(W,H),out=im.data
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  let z=M[6]*x+M[7]*y+M[8],X=Math.floor((M[0]*x+M[1]*y+M[2])/z),Y=Math.floor((M[3]*x+M[4]*y+M[5])/z)
  if(X<0||Y<0||X>=src.width||Y>=src.height)continue
  let i=(y*W+x)*4,j=(Y*src.width+X)*4
  out[i]=from[j];out[i+1]=from[j+1];out[i+2]=from[j+2];out[i+3]=255
 }
 tar.putImageData(im,0,0)
 let c=$('#photoPlane');c.width=W;c.height=H;f.rect=dest;f.w=w;f.h=h
 $('#trueWidth').disabled=$('#trueHeight').disabled=$('[data-a="planeRun"]').disabled=true
 $('#planeRest').innerHTML=text('Düzlemde mevcut iki ayrı kontrol işaretine dokun. Çerçeve ölçülerinden bağımsız uzunluğu gir.')+decimal('trueCheck','Doğrudan ölçülen kontrol (m)')+big('planeCheck','Kontrolü karşılaştır');markPlane()
}
function planeAction(a,i){
 if(a==='plane')return planeStart(i)
 if(a==='planeRun')return rectify()
 if(a==='planeUndo'){
  let f=plate;(f.rect?(f.ok?f.ab:f.check):f.points).pop();return markPlane()
 }
 if(a==='planeCheck'){
  let f=plate
  check(f.check.length===2&&f.span>0,'İki farklı kontrol işareti seç.')
  let v=number(val('trueCheck'),.001),diff=f.span-v
  check(Math.abs(diff)<=P.limit,'Fark '+mm(diff)+'. Proje sınırı aşıldı. Köşeleri ve kontrolü yeniden seç.')
  f.ok=true;f.known=v;f.diff=diff;$('#error').textContent=''
  $('#planeRest').innerHTML=text('Kontrol farkı '+mm(diff)+'. Şimdi aynı düzlemde iki yeni noktaya dokun. Sonuç fotoğraf tahmini olarak ayrı tutulur.')+big('planeSave','Fotoğraf tahminini kaydet')
  return markPlane()
 }
 if(a==='planeSave'){
  let f=plate;check(f.ok&&f.ab.length===2&&f.span>0,'İki farklı nokta seç.')
  return change(p=>{
   let q=p.notes.find(q=>q.id===f.id)
   q.plane={at:now(),corners:f.points,w:f.w,h:f.h,check:f.check,reference:f.known,difference:f.diff,ab:f.ab,estimate:f.span}
  },()=>{plate=null;navTo('quality')},'Düzlem tahmini nota bağlandı.')
 }
 return false
}
