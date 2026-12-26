'use strict'
let transfer=null, savingScan=false
const webInstall=()=>location.protocol==='https:'||location.hostname==='127.0.0.1'
function startPage(){
 const intro=online?'Duvarları ve açıklıkları tara. Modelde iki noktayı seçip ölçüyü kontrol et.':'Telefonundaki 3B taramayı aç. Modelde iki noktayı seç, ölç ve saha değerini kaydet.'
 return '<div class="shell welcome"><div class="drawing">'+hero+'<div class="scanline"></div></div>'+
 '<span class="k">SAHA RÖLÖVESİ  /  '+(online?'iPHONE':'WEB')+'</span><h1>'+(online?'Salondan başla':'Taramadan ölçüye')+'</h1>'+text(intro)+
 (online?big('quick','Salonu tara','scan'):big('load','Tarama dosyası aç','file'))+
 (online?row('load','file','Dosyadan aç','GLB, OBJ veya Eşik yedeği'):row('howScan','scan','LiDAR ile nasıl tararım?','Web sürümü GLB ve OBJ açar. Canlı çekim için iPhone uygulaması gerekir.'))+
 line(B('new','Yeni bina','plus'),B('demo','Örnek bina','model'))+
 '<p class="fine privacy">Projelerin bu cihazda saklanır. Düzenli olarak dosya yedeği al.</p></div>'
}
function howScan(){
 sheet('LiDAR ile rölöve',card('<h3>Eşik iPhone uygulaması</h3>',text('Mac’te Xcode ile kurduğun Eşik’te “Salonu tara”ya dokun. “Odayı tara · RoomPlan” duvar ve açıklıkları, “Ayrıntı ağı · LiDAR” çevredeki yüzeyleri kaydeder.'))+
 '<h3>Safari’de tarama dosyası aç</h3>'+text('1. LiDAR ile yüzey modeli oluşturan bir iPhone uygulamasında salonu tara. Sıkıştırılmamış GLB ya da OBJ olarak Dosyalar’a kaydet.')+
 text('2. Buradan dosyayı aç. Katı ve mekânı seç. OBJ için uzunluk birimini ve yukarı yönü doğrula.')+
 text('3. Ölç’e dokun, modelde A ve B noktalarını seç. Ölçü gir ile metre veya lazer değerini karşılaştır.')+
 text('En çok 80 MB, 250.000 köşe ve 180.000 üçgen. Renk ve fotoğraf dokusu aktarılmaz. Büyük modelleri oda oda aktar.')+big('load','Tarama dosyası aç','file'))
}
function quickForm(){
 check(online,'Doğrudan çekim için iPhone uygulamasını aç.')
 if(info.pending&&P&&!P.demo)return run('recover')
 if(info.roomPlan===false&&(!info.depth||!info.mesh))return sheet('LiDAR bulunamadı',text('Aygıt oda veya yüzey taramasını desteklemiyor.')+big('load','Dosya aç','file'))
 sheet('Salonu tara',input('building','Proje adı','Evim','','text','maxlength="80"')+input('roomName','Mahal adı','Salon','','text','maxlength="80"')+input('roomLevel','Kat numarası','0')+
 text('Oda için RoomPlan’ı seç. Duvarların birleşimlerini ve açıklıklarını yavaşça göster. Mobilya ve yüzey ayrıntıları için ayrı bir LiDAR ağı çekebilirsin.')+
 big('quickCapture','Kamera ve LiDAR','scan'))
}
async function startRoom(){
 check(online&&!savingScan,'Kamera şu anda açılamıyor.')
 const building=val('building'),name=val('roomName'),level=number(val('roomLevel'),-99,500)
 check(building&&name&&Number.isInteger(level),'Proje, mahal ve tam sayı kat bilgisi gir.')
 savingScan=true
 try{
  kind='inside'
  await createProject(project(building))
  if(info.pending)return await run('recover')
  pendingNative={action:'scan',kind,name,level,session:uid(),project:P.id}
  post(pendingNative)
 }finally{savingScan=false}
}
async function readSurface(file){
 check(file.size<=80*1024*1024,'80 MB üzerindeki modeli oda oda aktar.')
 const current={file:file.name,scope:P&&!P.demo?P.id:null}
 transfer=current
 sheet('Model açılıyor',text('Dosyanın geometrisi cihazda denetleniyor.'))
 try{
  const data=await file.arrayBuffer()
  if(current!==transfer)return
  const obj=/\.obj$/i.test(file.name)
  const surface=EsikImport.read(data,file.name)
  if(current!==transfer)return
  current.surface=surface
  current.data=obj?data:null
  const target=current.scope?select('target','Kayıt yeri',[['active',P.name],['new','Yeni proje']],'active'):''
  sheet('Taramayı kontrol et',card('<span class="k">'+esc(surface.meta.format)+'  /  '+surface.faces.length.toLocaleString('tr-TR')+' ÜÇGEN</span>','<h3 id="extents"></h3>','<p class="fine">X · Y · Z boyutları. Ölçeği bilinen bir mesafeyle kontrol et.</p>')+
   (obj?grid(select('objUp','Yukarı yön',[['y','Y'],['z','Z']],'y'),select('objScale','OBJ birimi',[['1','Metre'],['0.01','Santimetre'],['0.001','Milimetre'],['0.0254','İnç'],['0.3048','Ayak']],'1')):'')+
   input('name','Mahal veya cephe adı','Salon','','text','maxlength="80"')+
   grid(select('kind','Kapsam',kinds,'inside'),input('level','Kat',current.scope?sel()?.level??0:0))+target+
   (surface.meta.skippedFaces?warn(surface.meta.skippedFaces+' geçersiz yüzey alınmadı. Görünümü kontrol et.'):'')+
   big('saveImport','Modeli aç','model'))
  const update=()=>{
   const span=bounds(surface.vertices).span
   const d=obj&&val('objUp')==='z'?[span[0],span[2],span[1]]:span
   $('#extents').textContent=d.map(x=>num(x*(obj?Number(val('objScale')):1),3)).join(' × ')+' m'
  }
  if(obj){$('#objUp').onchange=update;$('#objScale').onchange=update}
  update()
 }catch(e){
  if(current===transfer){transfer=null;sheet('Tarama açılamadı',warn(e.message)+text('Sıkıştırılmamış, üçgen yüzeyli GLB veya OBJ dosyası seç.')+big('load','Başka dosya seç','file'))}
 }
}
async function keepSurface(){
 check(transfer?.surface&&!savingScan,'Dosyayı yeniden aç.')
 const {surface,file,data,scope}=transfer, props=fields(),append=scope&&val('target')==='active'
 check(!append||(P?.id===scope&&!P.demo),'Hedef proje değişti. Dosyayı yeniden aç.')
 const result=data&&(val('objUp')!=='y'||val('objScale')!=='1')?EsikImport.read(data,file,{up:val('objUp'),scale:Number(val('objScale'))}):surface
 const s=validateModel({id:uid(),...props,...result,source:result.meta.format,elements:[]})
 savingScan=true
 try{
  kind=s.kind
  if(append)await acceptScan(s)
  else{
   const p=project(s.name)
   p.scans.push(s)
   p.tasks.push({id:uid(),kind:s.kind,name:s.name,state:'open',scanId:s.id})
   await createProject(p);chooseScan(s.id)
  }
  notify('Model açıldı. Ölç ile iki nokta seç.')
 }finally{savingScan=false}
}

