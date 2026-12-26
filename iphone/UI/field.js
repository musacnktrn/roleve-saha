'use strict'
const namedKind={wall:'Duvar',door:'Kapı',window:'Pencere',floor:'Döşeme',ceiling:'Tavan',opening:'Açıklık',detail:'Detay',object:'Sabit eleman',stairs:'Merdiven'}
function quality(){
 let g=gate(P),s=stats(P),t=P.tasks.filter(q=>q.state!=='done')
 let n=P.measurements.length
 return `<div class="hd"><div><span class="k">${esc(P.name)}</span><h1>Saha kontrolü</h1></div>${B('export','Çıktı','file','smallbtn',!P.scans.length)}</div>
 <div class="shell">${card('<div class="row"><h2>'+ (g.ok?'Kontroller işlendi':'Kısmi kayıt')+'</h2><span class="tag">'+t.length+' açık hedef</span></div>',coverage(),text(g.sets+' ayrı grup · '+g.critical+' ölçü veya not uyarısı'))}
 ${g.sets>1?row('join','join','Oturumları bağla','Bağlantısız parçalar ayrı aktarılır.',true):''}
 ${!g.linked?warn('Bağlantı sınırı geçildi. Birleştirmeyi geri alıp yeniden denetle.'):''}
 ${row('route','check','Hedefler ve eksikler',P.tasks.length?'İç ve dış kontrolleri aç':'İlk hedefi ekle')}
 ${t.slice(0,4).map(q=>row('task:'+q.id,'target',q.name,q.state==='skip'?'Erişilemedi · '+q.reason:labelKind(q.kind),true)).join('')}
 <div class="row"><h3>Ölçü defteri · ${n}</h3>${B('metrics','Hata grafiği','','link')}</div>
 ${n?P.measurements.slice().reverse().map(m=>row('detail:'+m.id,'ruler',m.label+' · '+meter(m.manual??m.model),m.review?'Kontrol gerekli':find(P,m.scanId).name+' · '+m.source+(m.manual==null?'':' · '+mm(m.manual-m.model))+(m.locked?' · Kilitli':''),m.review||m.manual!=null&&Math.abs(m.model-m.manual)>P.limit)).join(''):text('Model ekranında iki nokta seç ve ölçü gir.')}
 ${P.regions.length?'<h3>Alan ve çevre</h3>'+P.regions.map(q=>row('region:'+q.id,'inside',q.name+' · '+num(q.area)+' m²','Çevre '+meter(q.perimeter)+(q.review?' · Eski sürüm':''),q.review)).join(''):''}
 <h3>Saha notları · ${P.notes.length}</h3>${P.notes.map(q=>row('showNote:'+q.id,'target',q.text,q.open?'Açık iş':'Kaydedildi',q.open)).join('')||text('Henüz kayıt yok. Modelden bir nokta seçip not bırakabilirsin.')}
 ${line(B('bench','Saha deneyi','check'),B('backup','Yedek','file'))}</div>`
}
function taskForm(i){
 let q=P.tasks.find(q=>q.id===i)
 sheet(q.name,text(labelKind(q.kind))+(q.scanId?B('part:'+q.scanId,'Modelde aç','target','full'):'')+select('status','Kontrol durumu',[['open','Tekrar git'],['done','Sahada kontrol ettim'],['skip','Erişilemedi']],q.state)+input('reason','Açıklama',q.reason||'')+text('Erişilemeyen yerler kısmi kayıtta görünür ve yüzdesi tamamlanmış sayılmaz.')+big('markTask:'+q.id,'Durumu kaydet'))
}
function plot(){
 let s=stats(P),list=P.measurements.filter(q=>q.manual!=null&&!q.review),size=Math.max(s.max||0,P.limit)*1.1
 let bars=list.slice(-15).map((q,i)=>{let d=q.manual-q.model,k=d/size*100
 return `<rect x="${142+Math.min(k,0)}" y="${26+i*20}" width="${Math.max(1,Math.abs(k))}" height="12" fill="${Math.abs(d)>P.limit?'#a94d14':'#067a6c'}"/><text x="4" y="${36+i*20}">${i+1}</text><text text-anchor="end" x="302" y="${36+i*20}">${num(d*1000,1)}</text>`}).join('')
 let h=36+Math.min(list.length,15)*20
 sheet('Farklar ve kapsam',text('Modelden saha değerine işaretli farklar. Son 15 kayıt milimetre cinsindedir. İki kesikli çizgi proje toleransıdır.')+
 (s.n?`<svg class="chart" viewBox="0 0 310 ${h}" font-size="11"><text x="142" y="13" text-anchor="middle">0</text><text x="295" y="13">mm</text><path d="M142 16V${h}" stroke="#152f34"/>${[-1,1].map(x=>'<path d="M'+(142+x*P.limit/size*100)+' 18V'+h+'" stroke="#ad571c" stroke-dasharray="2 3"/>').join('')}${bars}</svg>`+
 grid(stat('Ortanca |fark|',mm(s.median)),stat('En büyük |fark|',mm(s.max)),stat('Ortalama fark',mm(s.avg)),stat('%95 |fark|',mm(s.p95)))+text(s.n+' ölçü çifti. Bu istatistikler bağımsız doğruluk belgesi değildir.')+list.slice(-15).map((m,i)=>text((i+1)+' · '+m.label+' · '+mm(m.manual-m.model))).join(''):text('Önce bir saha kontrol ölçüsü gir.'))+
 text('Kıyaslamaya girmeyen kayıtlar · '+(P.measurements.length-s.n)))
}
function moreTools(){
 let s=sel(),e=s.elements,counts=Object.entries(namedKind).map(([k,v])=>[v,e.filter(x=>x.kind===k).length]).filter(x=>x[1])
 let rev=P.revisions.filter(q=>q.id===S).at(-1)
 sheet('Model araçları',text(nameOf(s)+' · '+sourceName(s.source)+' · '+s.vertices.length+' köşe · '+s.faces.length+' yüz')+text(counts.map(x=>x.join(' × ')).join(' / ')||'Sınıflandırılmamış ağ')+
 row('parts','model','Parça değiştir','Bağımsız oturumlar')+row('join','join','Ortak hedeflerden bağla','Son nokta yalnız kontrolde')+
 (P.history.length?B('unlink','Son birleşimi geri al','undo','full'):'')+row('volume','inside','Hacmi denetle','Kapalı ve tek parça kabuk')+
 row('export','file','Çizim ve aktarım',E.formats.join(' / ').toUpperCase())+
 (rev?row('diff','layers','Önceki sürümle karşılaştır','Kimliği korunan yapı öğeleri'):'')+
 section('Yapı elemanları',e.slice(0,120).map((v,i)=>row('element:'+i,'target',namedKind[v.kind]+' '+(i+1),v.points.length+' nokta')).join('')||text('Öğe bilgisi yok.'))+
 section('Kaynak ve izleme',text(JSON.stringify(s.meta||{},null,1).slice(0,1400))))
}
function showElement(i){
 let q=sel().elements[Number(i)],b=bounds(q.points)
 let area='—';try{area=num(G.polygon(q.points).area)+' m²'}catch{}
 sheet(namedKind[q.kind],grid(stat('Alt kot',meter(b.lo[2])),stat('Üst kot',meter(b.hi[2])),stat('Yükseklik',meter(b.span[2])),stat('Düzlemsel alan',area))+text('Yerel XYZ ekseninde metre')+q.points.slice(0,30).map(v=>text(formatPt(v))).join('')+
 (q.points.length>=2?big('edge:'+i,'İlk kenarı ölç','ruler'):''))
}
function noteForm(){
 photo=null
 sheet('Saha notu',text(points.length?'Konum · '+formatPt(points[0]):'Parça notu · '+nameOf(sel()))+
 select('category','Tür',['Detay','Eksik yüzey','Tesisat','Hasar','Açıklık','Kontrol işareti','Denetim noktası'])+area('memo','Not','','Kısa tarif ve yapılacak iş')+tick('openTask','Açık iş olarak tut',true)+
 line(B('photo','Fotoğraf ekle','plus'),B('clearPic','Kaldır'))+
 '<div id="media"></div>'+text('Yüz veya belgeyi kapatmak için fotoğrafta dikdörtgen çiz. Kayıtta yalnız düzeltilmiş JPEG tutulur. Fotoğraf yedekte yer alır, standart çıktılara girmez.')+
 big('noteSave','Notu kaydet','tick'))
}
async function loadPicture(url){
 const img=new Image();img.src=url;await img.decode()
 check($('#media'),'Not ekranı kapandı.');let w=Math.min(img.naturalWidth,1500,1500*img.naturalWidth/img.naturalHeight)
 $('#media').innerHTML='<canvas id="pic"></canvas>'
 let c=$('#pic'),ctx=c.getContext('2d');c.width=w;c.height=w*img.naturalHeight/img.naturalWidth;ctx.drawImage(img,0,0,c.width,c.height)
 const pos=e=>{let a=c.getBoundingClientRect();return [(e.clientX-a.x)*c.width/a.width,(e.clientY-a.y)*c.height/a.height]}
 let start=null,raw=null
 c.onpointerdown=e=>{start=pos(e);c.setPointerCapture(e.pointerId);raw=ctx.getImageData(0,0,c.width,c.height)}
 c.onpointermove=e=>{if(start){let end=pos(e);ctx.putImageData(raw,0,0);ctx.fillStyle='#112d35';ctx.fillRect(...start,end[0]-start[0],end[1]-start[1])}}
 c.onpointerup=c.onpointercancel=()=>{start=null;raw=null};photo=c
}
function backupForm(){
 let pics=P.notes.filter(q=>q.image).length
 sheet('Özel proje yedeği',warn('Bu dosya bütün taramaları, eski sürümleri, saha notlarını ve '+pics+' fotoğrafı içerir. Şifrelenmemiş arşivi yalnız güvendiğin yerde tut.')+tick('backupOk','Ham kayıtları dâhil etmek istiyorum')+big('backupSave','Yedeği oluştur','file')+B('load','Yedekten kopya aç','undo','full'))
}
function exportForm(){
 check(S,'Aktarılacak parça yok.')
 let viewType=V.view==='3d'?'plan':V.view,b=bounds(sel().vertices)
 sheet('Dışa aktar',select('fmt','Dosya',E.formats.map(f=>[f,f.toUpperCase()+' · '+E.info[f]]),'pdf')+
 select('scope','Kapsam',[['part',nameOf(sel())],['all','Bağlı grup · '+common(P,S).length+' parça']],(V.mode==='group'||P.measurements.some(m=>m.groupIds?.includes(S)&&!m.review))?'all':'part')+
 select('proj','Pafta görünümü',[['plan','Yatay kesit'],['front','Ön görünüş'],['side','Yan görünüş'],['section','Düşey kesit']],viewType)+
 input('cutOut',V.sectionAxis?'A ve B kesiti geçerli · yatay için Z (m)':'Yatay kesitte Z, düşeyde Y (m)',num(V.view==='3d'?b.lo[2]+1.2:V.cut,3))+
 grid(select('paper','Kâğıt',['A4','A3','A2','A1','A0'],'A4'),select('scale','Ölçek',[10,20,25,50,100,200,500].map(f=>[f,'1 / '+f]),50))+
 tick('landscape','Yatay kâğıt')+text('Fotoğraf ve özel notlar çıkmaz. Proje adı ve ölçü etiketleri dosyada görünebilir. Parça seçimleri dışındaki kat filtreleri uygulanmaz.')+
 big('prepare','Dosyayı denetle','file'))
}
function prepare(){
 let all=val('scope')==='all'
 let ids=all?common(P,S).map(s=>s.id):[S],fmt=val('fmt'),v=val('proj'),p=exportData(!all?{...P,links:[]}:P,ids,{paper:val('paper'),orientation:$('#landscape').checked?'landscape':'portrait',view:v,scale:Number(val('scale'))})
 if(v==='section'&&V.sectionAxis&&all&&bound(P,S))throw Error('Parçadaki kesit hattını aktarmak için tek parça seç.')
 if(['svg','pdf','dxf'].includes(fmt)&&['plan','section'].includes(v)){
  p.lines=cutLines(p.scans,{view:v,cut:number(val('cutOut')),sectionAxis:V.sectionAxis,sectionOrigin:V.sectionOrigin})
  check(p.lines.length,'Kesim bu modelden geçmiyor. Başka bir kot seç.')
  if(v==='section')p.lines=p.lines.map(l=>l.map(([x,y,z])=>[V.sectionAxis?vdot(vsub([x,y,z],V.sectionOrigin),V.sectionAxis):x,z,0]))
 }
 let file=E.make(fmt,p);draft.file=file
 let preview=''
 if(['svg','pdf'].includes(fmt)){
  let svg=E.preview(p);if(typeof svg==='string')preview='<img alt="Pafta görünümü" src="data:image/svg+xml;base64,'+to64(new TextEncoder().encode(svg))+'">'
 }
 sheet('Çıktı denetimi',card('<h3>'+esc(file.name)+'</h3>',text(p.status+' · '+num(file.bytes.length/1024,1)+' KB · '+ids.length+' parça · '+p.measurements.length+' ölçü'))+preview+
 file.warnings.map(warn).join('')+big('share','Dosyayı kaydet','file')+B('export','Ayarlara dön','undo','full'))
}
function benchForm(){
 let prev=P.records.filter(r=>r.elapsed).slice(-5)
 sheet('Zamanlı saha deneyi',text('Aynı rota için geleneksel süreyle telefon süresini karşılaştır. Eşleme hedeflerini doğruluk kontrolüne katma.')+
 (timeStart?text('Başlangıç · '+new Date(timeStart).toLocaleTimeString('tr-TR'))+input('tester','Operatör kodu')+select('method','Yöntem',['Telefon','Geleneksel'])+input('testRun','Tur','1')+decimal('miss','Ölçülemeyen hedef','0')+big('benchEnd','Turu bitir','tick'):big('benchStart','Süreyi başlat','play'))+
 prev.map(r=>text(r.method+' · '+r.tester+' · '+num(r.elapsed/60,1)+' dk · '+r.miss+' eksik')).join(''))
}
async function fieldAction(a,i){
 if(a==='route')return sheet('Hedef listesi',select('rk','Yön',kinds,kind)+input('rname','Kontrol edilecek bölge','','Duvar, saçak veya mahal')+big('addTask','Listeye ekle','plus')+P.tasks.map(q=>row('task:'+q.id,q.state==='done'?'tick':'target',q.name,labelKind(q.kind)+' · '+({done:'Kontrol edildi',skip:'Erişilemedi',open:'Açık'})[q.state])).join(''))
 if(a==='addTask'){let name=val('rname'),k=val('rk');check(name,'Hedef adını gir.');return change(p=>p.tasks.push({id:uid(),name,kind:k,state:'open'}),()=>navTo('quality'))}
 if(a==='task')return taskForm(i)
 if(a==='markTask'){let state=val('status'),reason=val('reason');check(state!=='skip'||reason,'Erişilememe nedenini yaz.');return change(p=>Object.assign(p.tasks.find(q=>q.id===i),{state,reason}))}
 if(a==='metrics')return plot()
 if(a==='region'){let q=P.regions.find(q=>q.id===i);return sheet(q.name,grid(stat('Brüt',num(q.gross)+' m²'),stat('Net',num(q.area)+' m²'),stat('Çevre',meter(q.perimeter)),stat('Boşluk',q.holes.length))+text('Çevre dış sınırı ölçer.')+B('part:'+q.scanId,'Kaynak parça','target','full'))}
 if(a==='element')return showElement(i)
 if(a==='edge'){let q=sel().elements[Number(i)];resetView();points=q.points.slice(0,2);tool='measure';closeModal();return render()}
 if(a==='volume'){
  let s=sel(),n=s.meta?.baseCount
  let vol=Number.isInteger(n)&&['example','manual'].includes(s.source)?G.volume(s.vertices.slice(0,2*n),s.faces.slice(0,4*n-4)):G.volume(s.vertices,s.faces)
  return sheet('Kabuk hacmi',stat(nameOf(s),num(vol,3)+' m³')+text('Yalnız seçili ana kabuk. İçindeki nesnelerin hacimleri düşülmedi.'))
 }
 if(a==='diff'){let rev=P.revisions.filter(q=>q.id===S).at(-1),d=G.diff(rev.previous,sel(),.0001);return sheet('Öğe farkları',grid(stat('Değişti',d.moved.length),stat('Eklendi',d.added.length),stat('Görülmedi',d.unseen.length),stat('Sabit',d.unchanged.length))+text('Yalnız aynı kimlikleri taşıyan öğeler karşılaştırılır.'))}
 if(a==='note')return noteForm()
 if(a==='photo'){
  if(online){pendingNative={action:'photo',project:P.id};post({action:'photo'})}else $('#imageFile').click()
  return
 }
 if(a==='clearPic'){$('#media').innerHTML='';photo=null;return}
 if(a==='noteSave'){
  let text=val('memo');check(text,'Notunu yaz.')
  let q={id:uid(),scanId:S,point:points[0]||null,at:now(),text,category:val('category'),image:photo?.toDataURL('image/jpeg',.84)||null,open:$('#openTask').checked}
  return change(p=>p.notes.push(q),()=>navTo('quality'))
 }
 if(a==='showNote'){
  let q=P.notes.find(n=>n.id===i)
  return sheet(q.category,text(q.text)+(q.image?'<img alt="Saha fotoğrafı" src="'+esc(q.image)+'">':'')+(q.image?B('plane:'+q.id,'Düzlemden ölç','target','full'):'')+(q.plane?warn('Fotoğraf tahmini · '+meter(q.plane.estimate)+' · Kontrol farkı '+mm(q.plane.difference)):'')+text(q.point?'XYZ · '+formatPt(q.point):'Konumsuz not')+B('locate:'+i,'Modelde aç','target','full')+big('closeIssue:'+i,q.open?'Kontrol edildi':'Yeniden aç','tick'))
 }
 if(a==='locate'){let q=P.notes.find(q=>q.id===i);chooseScan(q.scanId);points=q.point?[q.point]:[];tool='note';return render()}
 if(a==='closeIssue')return change(p=>{let q=p.notes.find(q=>q.id===i);q.open=!q.open;q.checked=now()})
 if(a==='backup')return backupForm()
 if(a==='backupSave'){check($('#backupOk').checked,'Ham kayıtlar için seçimi onayla.');return sendFile(jsonFile(archive(P),'Esik.esik'))}
 if(a==='export')return exportForm()
 if(a==='prepare')return prepare()
 if(a==='share')return sendFile(draft.file)
 if(a==='bench')return benchForm()
 if(a==='benchStart'){timeStart=Date.now();return benchForm()}
 if(a==='benchEnd'){
  let tester=val('tester'),miss=number(val('miss'),0),method=val('method'),run=number(val('testRun'),1)
  check(tester,'Operatör kodu gir.')
  await change(p=>p.records.push({tester,miss,method,run,at:now(),elapsed:(Date.now()-timeStart)/1000,stats:stats(p)}));timeStart=0;return
 }
 return false
}
