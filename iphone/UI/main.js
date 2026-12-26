'use strict'
function settings(){
 let s=Object.entries({ios:'iOS',roomPlan:'RoomPlan',depth:'Derinlik',mesh:'Yüzey ağı',motion:'Hareket',barometer:'Barometre',camera:'Kamera',thermal:'Sıcaklık',battery:'Pil'}).filter(([k])=>info[k]!=null).map(([k,v])=>text(v+' · '+(info[k]===true?'Destekleniyor':info[k]===false?'Yok':String(info[k])))).join('')
 sheet('Eşik ayarları',text(online?'iPhone üzerinde yerel çalışma':'Mobil web · Çekim dosyalarını cihazda işler')+s+
 line(B('hand',hand==='left'?'Sağ el':'Sol el'),B('help','Kılavuz','info'))+
 (P?section('Proje sınırını değiştir',decimal('limit','İzin verilen fark (mm)',num(P.limit*1000,2))+big('setLimit','Sınırı kaydet'))+row('backup','file','Yedek al','Sürüm ve medya dâhil')+row('previous','undo','Son değişikliği geri al','Bir önceki yerel sürüm')+B('projects','Proje listesi','home','full'):'')+
 (online?'':B('howScan','LiDAR ile nasıl tararım?','scan','full'))+B('load','Dosya aç','file','full')+B('new','Yeni bina','plus','full'))
}
async function run(a,i){
 if(writing&&a!=='close')return notify('Proje kaydediliyor.')
 if(a==='quick')return quickForm()
 if(a==='quickCapture')return startRoom()
 if(a==='howScan')return howScan()
 if(a==='saveImport')return keepSurface()
 if(a==='close')return closeModal()
 if(a==='settings')return settings()
 if(a==='help')return sheet('İlk ölçün',text('Proje oluştur. İç veya dış parça ekle. iPhone’da taramayı, tarayıcıda elle model ya da dosyayı seç.')+text('Modelde döndür ve yaklaş. Ölç ile aynı parçada iki yüzeye dokun. Saha değerini girmek için birimi kontrol et. Kontrol ekranında defteri aç.')+text('Parçaları bağlarken iki tarafta aynı üç hedefi ve ayrı bir kontrol noktasını seç. Fark kabul sınırı içindeyse bağlantıyı önizle.')+warn('Cihaz ve saha kabulü tamamlanmadı. Uygulamadaki kritik boyları bağımsız ölçüyle doğrula. Verilerin için düzenli yerel yedek al.'))
 if(a==='hand'){hand=hand==='left'?'right':'left';try{localStorage.setItem('esik.hand',hand)}catch{}closeModal();return render()}
 if(a==='previous')return sheet('Önceki sürüm',text('Son kayıttan önceki kopyaya dönülecek. Yeniden geri alarak bugünkü kopyaya dönebilirsin.')+big('prevOK','Önceki sürüme dön','undo'))
 if(a==='prevOK')return rollback()
 if(a==='setLimit'){let t=number(val('limit'),.01,1000)/1000;return change(p=>p.limit=t)}
 if(a==='kind'){kind=i;return render()}
 if(['home','model','quality'].includes(a))return navTo(a)
 if(await addAction(a,i)!==false)return
 if(await modelAction(a,i)!==false)return
 if(await groupAction(a,i)!==false)return
 if(await planeAction(a,i)!==false)return
 if(await fieldAction(a,i)!==false)return
 throw Error('Komut tanınmadı.')
}
document.addEventListener('click',e=>{
 if(e.target.classList.contains('sheet'))return closeModal()
 let b=e.target.closest('[data-a]');if(!b||b.disabled)return
 let [a,i]=b.dataset.a.split(':');run(a,i).catch(showError)
})
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()})
$('#dataFile').onchange=async e=>{
 try{
 let f=e.target.files[0];if(!f)return
 if(/\.(glb|obj)$/i.test(f.name))return await readSurface(f)
 check(/\.(json|esik)$/i.test(f.name)||f.type==='application/json','GLB, OBJ veya Eşik proje dosyası seç.')
 check(f.size<75*1024*1024,'75 MB üzerindeki dosyayı bölerek aç.')
 const txt=await f.text(),raw=JSON.parse(txt)
 if(raw.format==='esik-local-v1'){let copy=safeRead(txt);return await createProject(copy)}
 if(raw.schema==='esik-selected/1'){
  check(Array.isArray(raw.scans)&&raw.scans.length,'Seçili dosyada parça yok.')
  let p=project(String(raw.name||'Aktarım').slice(0,70),raw.scans.some(s=>s.source==='example'))
  p.scans=raw.scans.map(s=>validateModel({...s,meta:{}}));p.measurements=raw.measurements||[]
  p.notes=(raw.notes||[]).map(q=>({...q,open:true,category:'Aktarım'}))
  p.tasks=p.scans.map(s=>({name:s.name,id:uid(),scanId:s.id,kind:s.kind,state:'open'}))
  await createProject(p);notify('Seçili veriler açıldı. Bağlantıları yeniden denetle.');return
 }
 let s=validateModel(raw)
 if(P&&!P.demo&&s.source!=='example')await acceptScan(s)
 else{let p=project(s.name.slice(0,70),s.source==='example');p.scans.push(s);await createProject(p)}
 }catch(ex){showError(ex)}finally{e.target.value=''}
}
$('#imageFile').onchange=async e=>{
 let u=null
 try{let f=e.target.files[0];if(!f)return;check(f.size<24*1024*1024,'Fotoğraf 24 MB sınırını aşıyor.');u=URL.createObjectURL(f);await loadPicture(u)}catch(x){showError(x)}finally{if(u)URL.revokeObjectURL(u);e.target.value=''}
}
async function init(){
 try{
  await openStore();projects=await getDb('index')
  let id=null;try{hand=localStorage.getItem('esik.hand')==='left'?'left':'right';id=localStorage.getItem('esik.last')}catch{}
  if(projects.length)await openProject(projects.find(p=>p.id===id)?.id||projects[0].id)
  else render()
  if(online)post({action:'device'})
  document.body.dataset.ready='ok'
 }catch(e){
  document.body.dataset.ready='blocked'
  render();sheet('Yerel kayıt açılamadı',text(e.message)+text('Kayıt alanını ve tarayıcı ayarlarını denetle. Dosyayı tam bir tarayıcıda veya iPhone uygulamasında aç.')+(projects.length?B('projects','Diğer projeleri gör','layers','full'):''))
 }
}
init()

