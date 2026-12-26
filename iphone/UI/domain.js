'use strict'
const G=globalThis.EsikGeo,E=globalThis.EsikExport, uid=()=>globalThis.crypto?.randomUUID?.()||('e'+Date.now().toString(36)+Math.random().toString(36).slice(2)),
clone=o=>typeof structuredClone==='function'?structuredClone(o):JSON.parse(JSON.stringify(o)),
check=(v,msg)=>{if(!v)throw Error(msg)}, same=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<1e-6),
pt=p=>Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e5),
safeId=s=>typeof s==='string'&&/^[a-z0-9_-]{1,100}$/i.test(s),
identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
now=()=>new Date().toISOString(),
project=(name,demo=false)=>({id:uid(),name:name.trim(),version:1,date:now(),created:now(),demo,scans:[],measurements:[],notes:[],tasks:[],regions:[],levels:[],links:[],revisions:[],limit:.02,refs:[],history:[],records:[]})
const titleFloor=n=>n==0?'Zemin':n+'. kat',labelKind=m=>m==='inside'?'İç mekân':'Dış cephe'
const pieces=P=>P.scans.filter(s=>!s.archived),find=(P,id)=>P.scans.find(s=>s.id===id),bound=(P,id)=>P.links.find(l=>l.id===id),
matrix=(P,s)=>bound(P,s.id)?.matrix||identity,root=(P,id)=>bound(P,id)?.root||id,
common=(P,id)=>pieces(P).filter(s=>root(P,s.id)===root(P,id)),
world=(P,s)=>bound(P,s.id)?G.transformScan(s,matrix(P,s)):s
function validateModel(s){
 check(s&&safeId(s.id)&&['inside','outside'].includes(s.kind)&&Number.isInteger(s.level)&&Math.abs(s.level)<1000&&typeof s.name==='string'&&s.name.length<=160,'Tarama bilgileri geçersiz.')
 check(Array.isArray(s.vertices)&&s.vertices.length<=700000&&s.vertices.every(pt)&&s.faces.length<=900000,'Nokta sayısı veya koordinat aralığı desteklenmiyor.')
 check(Array.isArray(s.elements)&&s.elements.every(q=>q&&typeof q.id==='string'&&q.points?.every(pt)),'Öğe kimliği veya konumu eksik.')
 G.validate(s);check(s.faces.length>0,'Görüntülenebilir yüzey bulunamadı.');return s
}
function rigid(m){
 if(!Array.isArray(m)||m.length!==16||!m.every(Number.isFinite)||!same(m.slice(12),[0,0,0,1]))return false
 const [a,b,c,,d,e,f,,g,h,i]=m
 return Math.abs(a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)-1)<1e-5&&[[a,b,c],[d,e,f],[g,h,i]].every(q=>Math.abs(Math.hypot(...q)-1)<1e-5)
}
function verify(P){
 check(P&&typeof P.name==='string'&&P.name.length>0&&P.name.length<=80&&safeId(P.id)&&Number.isFinite(P.limit)&&P.limit>0&&P.limit<=1&&Number.isInteger(P.version),'Geçersiz bina dosyası.')
 for(let k of ['scans','measurements','notes','tasks','regions','links','levels','revisions','history','refs','records'])check(Array.isArray(P[k]),'Eksik alan · '+k)
 let ids=new Set()
 for(let s of P.scans){validateModel(s);check(!ids.has(s.id),'Tarama kimliği yineleniyor.');ids.add(s.id)}
 let used=new Set()
 for(let l of P.links){
  check(ids.has(l.id)&&ids.has(l.root)&&l.root!==l.id&&!used.has(l.id)&&!bound(P,l.root)&&rigid(l.matrix),'Hatalı parça dönüşümü.')
  used.add(l.id)
 }
 for(let m of P.measurements)check(safeId(m.id)&&ids.has(m.scanId)&&pt(m.a)&&pt(m.b)&&Number.isFinite(m.model)&&(m.manual===null||Number.isFinite(m.manual))&&['length','horizontal','dz'].includes(m.kind)&&Math.abs(m.model-G.measure(m.a,m.b)[m.kind])<1e-5,'Ölçü kaynak noktaları tutarsız.')
 for(let m of P.measurements)if(m.groupIds)check(Array.isArray(m.groupIds)&&m.groupIds.every(id=>ids.has(id))&&Array.isArray(m.hits)&&m.hits.every(id=>id===null||ids.has(id)),'Grup kaynakları hatalı.')
 for(let q of P.notes)check(safeId(q.id)&&ids.has(q.scanId)&&(q.point==null||pt(q.point))&&typeof q.text==='string'&&(!q.image||/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(q.image)),'Saha notu geçersiz.')
 for(let q of P.tasks)check(safeId(q.id)&&['inside','outside'].includes(q.kind)&&typeof q.name==='string'&&['open','done','skip'].includes(q.state),'Rota öğesi bozuk.')
 for(let q of P.regions)check(ids.has(q.scanId)&&q.points?.every(pt)&&Number.isFinite(q.area)&&Number.isFinite(q.perimeter),'Alan kaydı bozuk.')
 for(let q of P.levels)check(Number.isFinite(q.z)&&Number.isInteger(q.level)&&ids.has(q.root),'Kat bilgisi eksik.')
 for(let r of P.revisions){check(ids.has(r.id)&&r.previous?.id===r.id,'Hatalı sürüm.');validateModel(r.previous)}
 return P
}
function makeRoom(name,level,kind,points,height,source='manual',origin=0){
 check(height>.1&&height<1000,'Yükseklik 10 cm ile 1000 m arasında olmalı.')
 G.polygon(points.map(p=>[p[0],p[1],0]))
 let s={id:uid(),kind,name,level,source,vertices:[],faces:[],elements:[],meta:{height,origin}}
 const n=points.length
 for(let z of [origin,origin+height])for(let [x,y] of points)s.vertices.push([x,y,z])
 for(let i=0;i<n;i++){let j=(i+1)%n
  s.faces.push([i,j,j+n],[i,j+n,i+n]);s.elements.push({id:uid(),kind:'wall',points:[i,j,j+n,i+n].map(k=>s.vertices[k].slice())})
 }
 let sign=points.reduce((t,p,i)=>t+p[0]*points[(i+1)%n][1]-p[1]*points[(i+1)%n][0],0)
 const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(r[0]-p[0])*(q[1]-p[1])
 let keys=points.map((_,i)=>i)
 while(keys.length>2){
  let found=false
  for(let i=0;i<keys.length;i++){
   let a=keys[(i+keys.length-1)%keys.length],b=keys[i],c=keys[(i+1)%keys.length]
   if(cross(points[a],points[b],points[c])*sign<=1e-9)continue
   if(keys.some(k=>![a,b,c].includes(k)&&[[a,b],[b,c],[c,a]].every(([p,q])=>cross(points[p],points[q],points[k])*sign>=-1e-10)))continue
   s.faces.push([c,b,a],[a+n,b+n,c+n]);keys.splice(i,1);found=true;break
  }
  check(found,'Köşeleri sınır boyunca sırala. Aynı doğru üzerindeki fazla noktaları kaldır.')
 }
 s.elements.push({id:uid(),kind:'floor',points:s.vertices.slice(0,n).map(p=>p.slice())},{id:uid(),kind:'ceiling',points:s.vertices.slice(n).map(p=>p.slice())})
 s.meta.baseCount=n;return validateModel(s)
}
function makeDemo(){
 let P=project('Avlu Evi',true)
 function add(s,x,y,z,X,Y,Z,kind){
  let offs=s.vertices.length,b=makeRoom('Öğe',s.level,'inside',[[x,y],[X,y],[X,Y],[x,Y]],Z-z,'example',z)
  s.vertices.push(...b.vertices);s.faces.push(...b.faces.map(f=>f.map(i=>i+offs)))
  s.elements.push({id:uid(),kind,points:b.vertices,first:offs})
 }
 let out=makeRoom('Güney cephesi',0,'outside',[[0,0],[8,0],[8,6],[0,6]],6.4,'example')
 add(out,1,-.08,.01,2.25,.03,2.45,'door')
 for(let i=0;i<=1;i++){
  for(let x of i?[.65,4.2]:[4.2])add(out,x,-.09,.62+i*3.2,x+3.05,.04,2.53+i*3.2,'window')
  add(out,7.99,1.4,.62+i*3.2,8.1,4.95,2.53+i*3.2,'window')
  add(out,-.13,-.39,2.98+i*3.2,8.13,6.12,3.18+i*3.2,'detail')
 }
 P.scans.push(out)
 for(let level of [0,1]){
  let s=makeRoom(level?'Oda 02':'Salon',level,'inside',[[.18,.18],[7.82,.18],[7.82,5.82],[.18,5.82]],2.9,'example')
  add(s,3.8,.2,0,4,2.45,2.89,'wall');add(s,3.8,3.6,0,4,5.8,2.89,'wall')
  add(s,.25,4.7,.01,2.65,5.51,.9,'object')
  add(s,.45,2.4,.01,3.2,3.5,.72,'object')
  add(s,4.4,4.61,.01,7.41,5.5,1.12,'object')
  for(let j=0;j<9;j++)add(s,6.23,.46+.31*j,0,7.54,.76+.31*j,.175*(j+1),'stairs')
  P.scans.push(s)
  if(level){
   let M=identity.slice();M[11]=3.2
   P.links.push({id:s.id,root:P.scans[1].id,matrix:M,check:0,rms:0,kind:'example'})
  }
 }
 P.tasks=['Güney cephesi','Saçak altı','Salon','Merdiven altı'].map((name,i)=>({id:uid(),kind:i<2?'outside':'inside',name,state:i%2?'open':'done'}))
 return verify(P)
}
function attach(P,fixed,moving,A,B){
 check(A.length===B.length&&A.length>=4&&A.every(pt)&&B.every(pt),'En az dört eş hedef seç.')
 check(root(P,fixed)!==root(P,moving),'Parçalar zaten bağlı.')
 let r=G.align(B,A,P.limit)
 check(r.ok&&r.check<=P.limit&&r.max<=P.limit&&rigid(r.matrix),'Kontrol hatası sınırı aşıyor. Ortak işaretleri kontrol et.')
 let base=root(P,fixed),family=common(P,moving)
 let multiply=(u,v)=>u.map((_,i)=>v[i%4]*u[i-i%4]+v[i%4+4]*u[i-i%4+1]+v[i%4+8]*u[i-i%4+2]+v[i%4+12]*u[i-i%4+3])
 let links=family.map(s=>({id:s.id,root:base,check:r.check,max:r.max,rms:r.rms,matrix:multiply(r.matrix,matrix(P,s)),fixed,moving,A,B,at:now()}))
 P.history.push({links:P.links,levels:P.levels,when:now()})
 let oldRoot=root(P,moving)
 P.levels=P.levels.filter(q=>q.root!==oldRoot)
 P.links=P.links.filter(q=>!family.some(s=>s.id===q.id)).concat(links)
 return r
}
function gate(P){
 const open=P.tasks.filter(x=>x.state!=='done').length,sets=new Set(pieces(P).map(s=>root(P,s.id))).size
 let critical=P.notes.filter(q=>q.open).length+P.measurements.filter(m=>m.review||m.manual!=null&&Math.abs(m.model-m.manual)>P.limit&&!m.approved).length+P.regions.filter(q=>q.review).length
 const linked=P.links.every(q=>q.check<=P.limit&&(!q.max||q.max<=P.limit))
 const ok=!open&&!critical&&sets===1&&linked&&P.tasks.length>0&&P.scans.length>0&&P.measurements.some(m=>m.manual!=null)
 return {open,critical,sets,ok,linked}
}
function exportData(P,ids,opts){
 let scans=ids.map(id=>find(P,id))
 check(scans.length>0&&new Set(ids.map(id=>root(P,id))).size===1,'Ayrı oturumları önce bağla veya tek parça seç.')
 let mat=id=>matrix(P,find(P,id)),xf=(p,id)=>G.transform(p,mat(id))
 let status=gate(P).ok&&ids.length===pieces(P).length&&!P.demo?'Kontrol edildi':'Kısmi'
 return {id:P.id,name:(P.demo?'ÖRNEK · ':'')+P.name,status,unit:'m',version:P.version,date:P.date.slice(0,10),
 scans:scans.map(s=>{let w=world(P,s);return {id:s.id,name:s.name,kind:s.kind,level:s.level,source:s.source,vertices:w.vertices,faces:w.faces,elements:w.elements.map(q=>({id:q.id,kind:q.kind,points:q.points}))}}),
 measurements:P.measurements.filter(m=>ids.includes(m.scanId)&&!m.review&&(!m.groupIds||m.groupIds.every(id=>ids.includes(id)))).map(m=>{
 let a=xf(m.a,m.scanId),b=xf(m.b,m.scanId),model=G.measure(a,b)[m.kind]
 return {id:m.id,scanId:m.scanId,a,b,model,manual:m.manual,kind:m.kind,source:m.source,label:m.label}}),
 notes:[],lines:[],...opts}
}
function stats(P){
 let nums=P.measurements.filter(v=>v.manual!=null&&!v.review).map(v=>v.manual-v.model),abs=nums.map(Math.abs).sort((a,b)=>a-b)
 let n=abs.length
 return {n,avg:n?nums.reduce((a,b)=>a+b,0)/n:null,median:n?(abs[Math.floor(n/2)]+abs[Math.ceil(n/2)-1])/2:null,p95:n?abs[Math.ceil(.95*n)-1]:null,max:n?abs[n-1]:null}
}
function safeRead(txt){
 let raw=JSON.parse(txt);check(raw.format==='esik-local-v1'&&raw.body&&raw.hash===checksum(JSON.stringify(raw.body)),'Yedek bütünlük denetimi geçmedi.')
 let p=verify(raw.body);p.id=uid();p.name=p.name.slice(0,69)+' · kopya';p.version=1;return p
}
function checksum(txt){let h=0;for(let i=0;i<txt.length;i++)h=(Math.imul(31,h)+txt.charCodeAt(i))>>>0;return h.toString(16).padStart(8,'0')}
const archive=P=>JSON.stringify({format:'esik-local-v1',body:P,hash:checksum(JSON.stringify(P))})

