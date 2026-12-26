'use strict'
// Confirmation-only registration of shared measured targets. Never use door faces or names alone.
function matchNamedTargets(P){
 const tags=new Map()
 for(let q of P.notes){
  if(!['Kontrol işareti','Denetim noktası'].includes(q.category)||!pt(q.point))continue
  let name=q.text.trim().toLocaleLowerCase('tr-TR').normalize('NFC').replace(/\s+/g,' ')
  if(!name)continue
  if(!tags.has(q.scanId))tags.set(q.scanId,new Map())
  let m=tags.get(q.scanId)
  if(m.has(name))m.set(name,null);else m.set(name,q)
 }
 const valid=[],bad=[],all=pieces(P)
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
  let a=all[i].id,b=all[j].id,x=tags.get(a),y=tags.get(b)
  if(!x||!y||root(P,a)===root(P,b))continue
  const shared=[...x.keys()].filter(t=>x.get(t)&&y.get(t)&&x.get(t).category===y.get(t).category).sort()
  const paired=shared.filter(t=>x.get(t).category==='Kontrol işareti')
  const test=shared.filter(t=>x.get(t).category==='Denetim noktası')
  let label=all[i].name+' / '+all[j].name
  if(paired.length<3||test.length<1){if(shared.length)bad.push(label+' · Yeterli eş veya ayrı denetim yok.');continue}
  let A=paired.map(n=>x.get(n).point),B=paired.map(n=>y.get(n).point)
  const tests=test.map(n=>[x.get(n).point,y.get(n).point])
  try{
   let r=G.align([...B,tests[0][1]],[...A,tests[0][0]],P.limit)
   let err=Math.max(...tests.map(([p,q])=>G.measure(p,G.transform(q,r.matrix)).length))
   check(r.ok&&err<=P.limit&&r.max<=P.limit,'Bağımsız denetim veya hedef hatası büyük.')
   valid.push({a,b,label,A,B,tests,paired,test,max:Math.max(err,r.max),rms:r.rms})
  }catch(e){bad.push(label+' · '+e.message)}
 }
 valid.sort((a,b)=>a.max-b.max)
 let proposal=clone(P),accepted=[],conflicts=[]
 const coords=(id,pt)=>G.transform(pt,matrix(proposal,find(proposal,id)))
 for(let v of valid){
  if(root(proposal,v.a)===root(proposal,v.b))continue
  let a=v.A.concat([v.tests[0][0]]).map(p=>coords(v.a,p)),b=v.B.concat([v.tests[0][1]]).map(p=>coords(v.b,p))
  try{attach(proposal,v.a,v.b,a,b);accepted.push(v)}catch(e){bad.push(v.label+' · '+e.message)}
 }
 for(let v of valid){
  if(root(proposal,v.a)!==root(proposal,v.b))continue
  let pairs=v.A.map((p,i)=>[p,v.B[i]]).concat(v.tests)
  let gap=Math.max(...pairs.map(([p,q])=>G.measure(coords(v.a,p),coords(v.b,q)).length))
  if(gap>P.limit)conflicts.push(v.label+' · Döngü kapanmadı, fark '+mm(gap))
 }
 for(let x of bad)if(!x.includes('Yeterli eş'))conflicts.push(x)
 proposal.history=[...P.history,{links:P.links,levels:P.levels,when:now()}]
 return {accepted,bad,proposal,conflicts}
}
function autoSheet(){
 let r=matchNamedTargets(P);draft.auto=r
 let info=r.accepted.map(x=>card('<h3>'+esc(x.label)+'</h3>',text('Ortak hedefler · '+x.paired.join(', ')),text('Denetim · '+x.test.join(', ')+'  /  En büyük fark '+mm(x.max)))).join('')
 sheet('Toplu eşleştirme',text('İki veya daha çok parçada aynı fiziksel hedeflere aynı adı ver. Her geçiş için en az üç Kontrol işareti ve ayrı bir Denetim noktası gerekir. Ölçek değişmez.')+
 (info||warn('Birleşmeye hazır grup bulunamadı. Modelde Not aracından yüzeye dokun, doğru türü ve işaret adını seç.'))+
 [...new Set([...r.bad,...r.conflicts])].map(warn).join('')+
 text('Uygulama sonrası bağımsız grup sayısı · '+gate(r.proposal).sets+'. Taşınan grubun kat sınırlarını yeniden gözden geçir.')+
 big('autoApply','Önerilen bağları uygula','join',!r.accepted.length||!!r.conflicts.length))
}
function sliceScan(scan,lo,hi){
 if(lo==null&&hi==null)return scan
 const cut=(inpts,z,dir)=>{
  if(z==null||!inpts.length)return inpts
  let out=[]
  for(let i=0;i<inpts.length;i++){
   let p=inpts[i],q=inpts[(i+1)%inpts.length],a=(p[2]-z)*dir>=0,b=(q[2]-z)*dir>=0
   if(a)out.push(p)
   if(a!==b){let t=(z-p[2])/(q[2]-p[2]);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,z])}
  }
  return out
 }
 let vertices=[],faces=[]
 for(let f of scan.faces){
  let q=cut(cut(f.map(i=>scan.vertices[i]),lo,1),hi,-1)
  q=q.filter((v,i)=>!same(v,q[(i+1)%q.length]))
  if(q.length<3)continue
  let base=vertices.length;vertices.push(...q)
  for(let i=1;i<q.length-1;i++)faces.push([base,base+i,base+i+1])
 }
 return {...scan,vertices,faces,elements:[],meta:{}}
}
function chainSummary(ps){
 let legs=[],sum=0
 for(let i=1;i<ps.length;i++){let m=G.measure(ps[i-1],ps[i]);sum+=m.length;legs.push({a:ps[i-1],b:ps[i],...m})}
 return {sum,legs}
}
function chainForm(){
 const m=chainSummary(points)
 sheet('Açık ölçü zinciri',stat('Toplam uzunluk',meter(m.sum))+m.legs.map((e,i)=>'<div class="delta"><span>'+(i+1)+'. parça</span><b>'+meter(e.length)+'</b></div>').join('')+
 input('chainName','Zincir adı','Hat '+(P.measurements.length+1))+
 text('Her parçanın boyu iki nokta olarak kaydedilir. Hat kendiliğinden kapanmaz.')+big('chainSave','Deftere ekle','tick'))
}
async function groupAction(a,i){
 if(a==='autoMatch')return autoSheet()
 if(a==='autoApply'){
  let r=draft.auto
  check(r?.accepted.length&&!r.conflicts.length&&r.proposal.version===P.version,'Önizlemeyi tekrarla.')
  return change(p=>{p.links=r.proposal.links;p.levels=r.proposal.levels;p.history=r.proposal.history},()=>{chooseScan(r.accepted[0].a);V.mode='group';draft.auto=null;render()},'Ortak hedefler doğrulandı.')
 }
 if(a==='chain')return chainForm()
 if(a==='chainSave'){
  let {legs}=chainSummary(points),group=uid(),name=val('chainName')
  check(legs.length&&name,'En az bir boy ve ad gerekiyor.')
  return change(p=>{for(let [j,g] of legs.entries())p.measurements.push({id:uid(),scanId:S,a:g.a,b:g.b,model:g.length,manual:null,source:'Model',kind:'length',label:name+' / '+(j+1),group,version:P.version,at:now()})},()=>navTo('quality'),'Ölçü zinciri kaydedildi.')
 }
 if(a==='sectionLine'){
  check(points.length===2&&G.measure(...points).horizontal>.01,'Kesit için yatayda farklı iki nokta seç.')
  let [a,b]=points,d=vsub(b,a),h=Math.hypot(d[0],d[1])
  V.sectionAxis=[d[0]/h,d[1]/h,0];V.sectionOrigin=a;V.view='section';V.pan=[0,0];V.zoom=1;tool='';points=[];return render()
 }
 return false
}
