'use strict'
function chooseView(){
 const b=bounds(scene().flatMap(s=>s.vertices))
 let min=V.view==='section'?b.lo[1]:b.lo[2]
 sheet('Görünüm',select('viewType','Bakış',Object.entries(views),V.view)+input('cut','Planda Z, kesitte Y (m)',num(V.view==='3d'?min+1.2:V.cut,3))+select('style','Yüzey gösterimi',Object.entries(styles),V.style)+tick('hideTop','3B iç mekân ağında tavanı gizle',V.hideTop)+text('Plan yatay, kesit düşey bir düzlemle kesişen gerçek çizgileri gösterir. İki parmakla yaklaş, tek parmakla döndür.')+big('viewSave','Görünümü aç','model'))
}
function levelsMenu(){
 let group=common(P,S),levels=[...new Set(group.map(s=>s.level))].sort((a,b)=>a-b),zs=G.levels(world(P,sel())),rootId=root(P,S)
 let marks=P.levels.filter(q=>q.root===rootId).sort((a,b)=>a.z-b.z)
 sheet('Katlar ve kotlar',text('Yalnız aynı koordinat grubundaki parçalar birlikte görünür. Bu grupta '+group.length+' parça var.')+
 line(B('stack','Tümü','model'),B('spread','Katları aç','layers','',levels.length<2))+
 levels.map(n=>row('isolate:'+n,'layers',titleFloor(n),group.filter(s=>s.level===n).map(s=>s.name).join(' · '))).join('')+
 (marks.length?'<h3>Kot aralıkları</h3>'+marks.map((q,i)=>row('slice:'+i,'layers',titleFloor(q.level),meter(q.z)+' → '+(marks[i+1]?meter(marks[i+1].z):'üst sınır'))).join(''):'')+
 text('Önerilen döşeme kotları · '+(zs.map(z=>meter(z)).join(' / ')||'Yeterli yüzey yok.'))+
 section('Yeni kat sınırı',input('ln','Kat numarası',sel().level)+input('lz','Ortak alt kot (m)',zs.length?num(zs[0],3):'')+big('addLevel','Sınırı kaydet'))+
 section('Parçayı başka kata ata',input('levelId','Kat numarası',sel().level)+text('Parçanın etiketi değişir. Yükseklik ve ölçü değerleri sabit kalır.')+big('retag','Katı değiştir'))+B('join','Oturum bağla','join','full'))
}
function entry(){
 let g=G.measure(...points),v=g[what]
 sheet('Saha ölçüsü',card('<span class="k">'+unitTypes[what]+' · MODEL</span>','<h2>'+num(v*100,2)+' cm</h2>',
 '<p class="summary">ΔX '+meter(g.dx)+'  ·  ΔY '+meter(g.dy)+'  ·  ΔZ '+meter(g.dz)+'<br>Eğim '+(g.slope==null?'düşey':num(g.slope*100,2)+' %')+'</p>')+
 input('label','Ölçü adı','Ölçü '+(P.measurements.length+1),'','text','maxlength="90"')+
 select('source','Kaynak',['Model','Lazer · elle','Şerit metre','Diğer alet'],'Model')+
 '<div class="inline">'+input('real','Saha değeri','','İsteğe bağlı','text',what==='dz'?'':'inputmode="decimal"')+select('unit','Birim',[['.01','cm'],['.001','mm'],['1','m']],'.01')+'</div>'+
 '<div class="delta"><span>Saha − model</span><strong id="delta">—</strong></div>'+text('İlk kayıt yeni bir gözlemdir. Geometriye düzeltme uygulamak için ölçü defterinde etkisini kontrol et.')+
 big('saveM','Ölçüyü kaydet','tick'))
 function sync(){
  if(val('real')&&val('source')==='Model')$('#source').value='Lazer · elle'
  if(!val('real')){$('#delta').textContent='—';return}
  try{$('#delta').textContent=mm(readManual()-v)}catch{$('#delta').textContent='Kontrol et'}
 }
 $('#real').oninput=sync;$('#unit').onchange=sync
}
function readManual(){
 if(!val('real')&&val('source')==='Model')return null
 check(val('source')!=='Model','Ölçüm kaynağını seç.')
 let v=number(val('real'),-1e7,1e7)*Number(val('unit'))
 check(what==='dz'||v>0,'Uzunluk pozitif olmalı.');return v
}
function recordMeasure(){
 let manual=readManual(),a=points[0],b=points[1],model=G.measure(a,b)[what],label=val('label')
 check(label,'Ölçü adını yaz.')
 let group=V.mode==='group'
 let groupIds=group?common(P,S).map(s=>s.id):undefined
 let hits=group?(V.hits||[]).slice(0,2):undefined
 let item={id:uid(),scanId:group?root(P,S):S,groupIds,hits,a,b,manual,model,kind:what,label,source:val('source'),version:P.version,at:now(),locked:false}
 return change(p=>p.measurements.push(item),()=>{tool='';points=[];render();measureDetail(item.id)},'Ölçü kaydedildi.')
}
function measureDetail(id){
 let m=P.measurements.find(q=>q.id===id),s=find(P,m.scanId)
 let diff=m.manual==null?null:m.manual-m.model,issue=diff!=null&&Math.abs(diff)>P.limit
 let source=m.groupIds?'Bağlı grup · '+(m.hits||[]).map(id=>find(P,id)?.name||'XYZ').join(' → '):nameOf(s)
 sheet(m.label,card(text(source+'  /  '+unitTypes[m.kind]),'<h2>'+meter(m.model)+'</h2>',
 text(m.manual==null?'Yalnız model':m.source+' · '+meter(m.manual)+' · Fark '+mm(diff)),text('A  '+formatPt(m.a)+' m'),text('B  '+formatPt(m.b)+' m'))+
 (m.review?warn('Geometri değişti. Bu ölçü eski sürüme bağlı. Uçları yeniden kontrol et.'):issue?warn('Fark proje sınırını geçiyor. Kaynağı tekrar denetle.'):'')+
 line(B('showM:'+id,'Uçları gör','target'),B('lock:'+id,m.locked?'Kilidi aç':'Kilitle','','',m.review))+
 (m.manual!=null&&m.kind==='length'&&!m.review&&!m.groupIds?B('adjust:'+id,'Düzeltmenin etkisini gör','ruler','full'):'')+
 (m.review?B('resolve:'+id,'Yeniden ölç','ruler','primary full'):'')+
 B('removeM:'+id,'Ölçüyü kaldır','','danger full',m.locked))
}
function adjustPreview(id){
 let m=P.measurements.find(q=>q.id===id),s=find(P,m.scanId),g=G.measure(m.a,m.b)
 check(!m.groupIds,'Grup ölçüsü yerel köşeyi değiştiremez.');check(g.length>0&&m.manual>0,'Pozitif bir boy seç.')
 check(!m.locked,'Önce değişecek ölçünün kilidini kaldır.')
 check(common(P,s.id).length===1,'Bağlı parça düzenlemeden önce bağlantıyı geri al. Böylece kontrolü yeniden yapabilirsin.')
 let at=p=>s.vertices.findIndex(v=>same(v,p)),Bidx=at(m.b)
 check(Bidx!==-1,'B için modeldeki tam bir köşeyi seç. Ölçü kaydın korunuyor.')
 let indices=s.vertices.map((q,i)=>same(q,m.b)?i:-1).filter(i=>i>=0)
 let locks=P.measurements.filter(q=>q.scanId===s.id&&q.locked).map(q=>{
  let i=at(q.a),j=at(q.b)
  check(i>=0&&j>=0&&q.kind==='length','Bu parçadaki diğer kilitleri kontrol et.')
  return {i,j,length:q.model}
 })
 let delta=vmul(vsub(m.b,m.a),(m.manual-g.length)/g.length)
 check(Math.hypot(...delta)>.000001,'Ölçü zaten uyumlu.')
 let answer=G.adjust(s,indices,delta,locks)
 let faces=s.faces.filter(f=>f.some(k=>indices.includes(k))).length
 draft.adjust={answer,id,delta,version:P.version}
 sheet('Yerel düzeltme',text('A noktası sabit kalır. B ile aynı köşeyi paylaşan '+faces+' üçgen değişecek. Bütün bina ölçeklenmez.')+
 grid(stat('Model',meter(m.model)),stat('Yeni uzunluk',meter(m.manual)))+text('B hareketi · '+formatPt(delta)+' m')+
 warn('Bağlı alan ve diğer ölçüler kontrol listesine alınacak. Önceki geometri korunur. Değişen yüzeyin düzlemselliğini doğrula.')+big('adjustSave','Yeni sürümü oluştur','tick'))
}
async function applyAdjust(){
 let {answer,id,version,delta}=draft.adjust;check(P.version===version,'Proje değişti. Önizlemeyi yenile.')
 let m=P.measurements.find(q=>q.id===id),s=find(P,m.scanId)
 return change(p=>{
  p.revisions.push({id:s.id,previous:s,version,when:now()});p.scans[p.scans.findIndex(q=>q.id===s.id)]=answer.scan
  for(let q of [...p.measurements,...p.regions])if(q.scanId===s.id&&!q.locked)q.review=true
  let fresh={...m,id:uid(),b:vadd(m.b,delta),model:m.manual,review:false,version:version+1,at:now(),label:m.label+' · düzeltilmiş',locked:true}
  p.measurements.push(fresh)
 },()=>chooseScan(s.id),'Yeni geometri oluşturuldu.')
}
function joinForm(){
 let opts=P.scans.map(s=>[s.id,nameOf(s)+' · '+keyName(s)])
 check(new Set(P.scans.map(s=>root(P,s.id))).size>1,'Bağlanmamış en az iki parça gerekiyor.')
 let first=S||opts[0][0],second=P.scans.find(s=>root(P,s.id)!==root(P,first)).id
 sheet('Tarama eşleştir',row('autoMatch','join','Adlardan toplu birleştir','İşaretleri ve denetim noktalarını bul')+text('Her iki tarafta aynı fiziksel işaretleri aynı sırayla göster. Üçü hizalama, dördüncüsü kontrol içindir. Kapı kasasının iki yüzü ayrı kalır.')+select('fixed','Sabit parça',opts,first)+select('moving','Taşınacak grup',opts,second)+
 text('İzin verilen en büyük fark · '+limitText())+big('joinBegin','Ortak hedefleri seç','target')+
 (P.demo?B('joinDemo','Örnek hedefleri yükle','join','full'):''))
}
function joinBegin(demo){
 let fixed=val('fixed'),moving=val('moving')
 check(root(P,fixed)!==root(P,moving),'Ayrı iki grup seç.')
 navTo('model');join={fixed,moving,side:'a'};S=fixed;tool='join'
 if(demo&&P.demo){
  let f=[[1,0,.1],[2.2,0,.1],[1,0,2.34],[2.2,.06,2.3]]
  join.A=f;join.B=f.map((p,i)=>[p[0],p[1],p[2]+(i===3?.008:0)])
  join.side='b';S=moving;points=join.B.slice();render();return joinPreview()
 }
 render()
}
function pairNext(){
 let s=sel()
 check(points.length===4,'Dört hedef seç.')
 if(join.side==='a'){join.A=points.map(p=>G.transform(p,matrix(P,s)));join.side='b';points=[];S=join.moving;V=INITIAL();render();return}
 join.B=points.map(p=>G.transform(p,matrix(P,s)));joinPreview()
}
function joinPreview(){
 let r=G.align(join.B,join.A,P.limit)
 let ok=r.ok&&r.max<=P.limit&&r.check<=P.limit
 sheet('Hizalama kontrolü',grid(stat('Karesel ortalama',mm(r.rms)),stat('Bağımsız kontrol',mm(r.check)))+
 r.residuals.map((n,i)=>'<div class="delta"><span>Hedef '+(i+1)+'</span><strong>'+mm(n)+'</strong></div>').join('')+
 (ok?text('Üç hedef ve ayrı kontrol, '+limitText()+' sınırı içinde. Kaynak parçalar korunur. Taşınan grubun kat sınırlarını yeniden gözden geçir.'):warn('Kontrol başarısız. Noktaların yerini ve sırasını denetle.'))+
 line(B('pairRedo','Yeniden seç'),B('joinSave','Birleştir','join','primary',!ok)))
}
function areaForm(){
 let r=G.polygon(points)
 sheet('Sınır ölçüsü',grid(stat('Brüt alan',num(r.area)+' m²'),stat('Çevre',meter(r.perimeter)))+input('areaName','Ad','Alan '+(P.regions.length+1))+
 section('Açıklık çıkar',area('holes','Her satıra X Y Z (m). Birden çok boşluk için arada boş satır bırak.'))+big('areaSave','Net alanı kaydet','tick'))
}
async function modelAction(a,i){
 if(a==='parts')return sheet('Model parçaları',pieces(P).map(s=>row('part:'+s.id,s.kind==='outside'?'out':'inside',s.name,titleFloor(s.level)+' · '+keyName(s))).join(''))
 if(a==='tool')return setupTool(i)
 if(a==='toolOff'){V.focus=null;tool='';join=null;points=[];return render()}
 if(a==='snap'){V.snap=V.snap===true?'edge':V.snap==='edge'?false:true;return render()}
 if(a==='style'){V.style=({solid:'mesh',mesh:'points',points:'solid'})[V.style];return render()}
 if(a==='fit'){V.zoom=1;V.pan=[0,0];V.angle=.5;V.elev=.5;return render()}
 if(a==='zoomin'||a==='zoomout'){V.zoom=Math.min(16,Math.max(.25,V.zoom*(a==='zoomin'?1.3:1/1.3)));return view.draw()}
 if(a==='view')return chooseView()
 if(a==='viewSave'){
  let cut=number(val('cut')),v=val('viewType')
  if(v!=='3d')V.split=false;V.style=val('style');V.hideTop=$('#hideTop').checked;V.sectionAxis=V.sectionOrigin=null;V.cut=cut;V.view=v;V.pan=[0,0];V.zoom=1;closeModal();return render()
 }
 if(a==='aim')return sheet('Hedef parça',text('A ve B için farklı parçalar seçebilirsin. Tüm noktalar doğrulanmış ortak eksende tutulur.')+B('focus:all','Tüm grup','layers','full')+common(P,S).map(s=>row('focus:'+s.id,'target',s.name,titleFloor(s.level))).join(''))
 if(a==='focus'){V.focus=i==='all'?null:i;V.layer=null;V.zoom=1;V.pan=[0,0];closeModal();return render()}
 if(a==='point')return sheet('Kesin nokta',input('xyz',V.mode==='group'?'Ortak koordinat · X Y Z (m)':'Parça koordinatı · X Y Z (m)','','0 0 1,25')+text('Boşlukla ayrılmış, aynı yerel eksendeki doğrulanmış değerleri gir. Bu nokta yüzey doğrulamasından geçmez.')+big('addPoint','Noktayı koy','target'))
 if(a==='addPoint')return addPoint(readPt(val('xyz')))
 if(a==='undoPoint'){points.pop();return render()}
 if(a==='what'){what=i;return render()}
 if(a==='entry')return entry()
 if(a==='saveM')return recordMeasure()
 if(a==='detail')return measureDetail(i)
 if(a==='showM'||a==='resolve'){
  let m=P.measurements.find(q=>q.id===i);chooseScan(m.scanId);tool='measure';what=m.kind
  if(m.groupIds){
   if(m.review&&a!=='resolve'){tool='';render();return notify('Bu ölçünün ortak koordinatları değişti. Yeniden ölç.')}
   V.mode='group';V.hits=m.hits||[]
   points=a==='resolve'?[]:[m.a,m.b].map(p=>G.transform(p,matrix(P,sel())))
  }else points=a==='resolve'?[]:[m.a,m.b]
  return render()
 }
 if(a==='lock')return change(p=>{let m=p.measurements.find(q=>q.id===i);m.locked=!m.locked})
 if(a==='removeM')return sheet('Ölçüyü kaldır',text('Ölçü kaydını kaldırmak geometrinin şeklini değiştirmez.')+B('removeYes:'+i,'Kaldır','','danger full'))
 if(a==='removeYes')return change(p=>{p.measurements=p.measurements.filter(q=>q.id!==i||q.locked)})
 if(a==='adjust')return adjustPreview(i)
 if(a==='adjustSave')return applyAdjust()
 if(a==='join')return joinForm()
 if(a==='joinBegin'||a==='joinDemo')return joinBegin(a==='joinDemo')
 if(a==='pairNext')return pairNext()
 if(a==='pairRedo'){closeModal();join.side='a';points=[];S=join.fixed;V=INITIAL();return render()}
 if(a==='joinSave'){
  let j=join
  return change(p=>attach(p,j.fixed,j.moving,j.A,j.B),()=>{chooseScan(j.fixed);V.mode='group';render()},'Parçalar aynı koordinat sistemine alındı.')
 }
 if(a==='unlink')return change(p=>{let h=p.history.pop();check(h,'Birleşim geçmişi yok.');p.links=h.links;p.levels=h.levels;for(let m of p.measurements)if(m.groupIds&&new Set(m.groupIds.map(id=>root(p,id))).size>1)m.review=true},()=>navTo('model'),'Son birleştirme geri alındı.')
 if(a==='retag'){
  let n=number(val('levelId'),-99,500);check(Number.isInteger(n),'Tam sayı gir.')
  return change(p=>{find(p,S).level=n},()=>navTo('model'))
 }
 if(a==='addLevel'){
  let z=number(val('lz')),n=number(val('ln'),-99,500),r=root(P,S)
  check(Number.isInteger(n)&&!P.levels.some(q=>q.root===r&&(Math.abs(q.z-z)<.02||q.level===n)),'Kot veya kat numarası çakışıyor.')
  return change(p=>p.levels.push({z,level:n,root:r}),()=>{render();levelsMenu()})
 }
 if(['spread','stack','isolate','slice'].includes(a)){
  resetView();V.mode='group';V.split=a==='spread';if(a==='isolate')V.layer=Number(i)
  if(a==='slice'){let m=P.levels.filter(q=>q.root===root(P,S)).sort((x,y)=>x.z-y.z);V.low=m[Number(i)].z;V.high=m[Number(i)+1]?.z??null}
  closeModal();return render()
 }
 if(a==='polygon')return areaForm()
 if(a==='areaSave'){
  let holes=val('holes')?val('holes').split(/\n\s*\n/).map(t=>t.split('\n').map(readPt)):[]
  let q=G.netArea(points,holes)
  return change(p=>p.regions.push({id:uid(),scanId:S,points,holes,area:q.net,perimeter:q.perimeter,gross:q.gross,name:val('areaName')}),()=>navTo('quality'),'Alan kaydedildi.')
 }
 return false
}
