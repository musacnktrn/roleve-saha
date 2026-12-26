'use strict'
const DB='esik.saha.v1'
let dbx=null,writing=false,pendingNative=false,online=!!window.webkit?.messageHandlers?.esik
function openStore(){
 return new Promise((ok,no)=>{
  let r=indexedDB.open(DB,1)
  r.onupgradeneeded=()=>{for(let name of ['data','index','before'])r.result.createObjectStore(name)}
  r.onerror=()=>no(r.error)
  r.onsuccess=()=>{dbx=r.result;dbx.onversionchange=()=>{dbx.close();location.reload()};ok()}
 })
}
function getDb(k,id){
 return new Promise((ok,no)=>{
  let r=dbx.transaction(k).objectStore(k),q=id===undefined?r.getAll():r.get(id)
  q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)
 })
}
function writeDb(p,expected){
 return new Promise((ok,no)=>{
  let t=dbx.transaction(['data','index','before'],'readwrite'),bad=false,D=t.objectStore('data'),q=D.get(p.id)
  q.onsuccess=()=>{
   let old=q.result
   if((old?.version||0)!==expected){bad=true;t.abort();return}
   if(old)t.objectStore('before').put(old,p.id)
   D.put(p,p.id);t.objectStore('index').put({id:p.id,name:p.name,date:p.date,demo:p.demo,count:p.scans.length},p.id)
  }
  t.oncomplete=ok;t.onabort=()=>no(Error(bad?'Proje başka pencerede değişti. Yeniden aç.':'Kayıt tamamlanamadı. Boş alanı kontrol et ve yedek al.'))
 })
}
async function openProject(id){
 const p=verify(await getDb('data',id))
 timeStart=0;P=p;projects=await getDb('index');try{localStorage.setItem('esik.last',id)}catch{}
 S=p.scans[0]?.id||null;kind=sel()?.kind||'inside';navTo('home')
}
async function createProject(p){
 verify(p);check(dbx,'Kalıcı depolama çalışmıyor. Tam tarayıcıda aç.')
 await writeDb(p,0);await openProject(p.id)
}
async function change(func,after,toast){
 check(P&&!writing,'Kayıt sürüyor.');writing=true
 try{
  let next=clone(P)
  func(next);next.version=P.version+1;next.date=now();verify(next)
  await writeDb(next,P.version);P=next
  projects=await getDb('index');closeModal()
  if(after)after();else render()
  if(toast)notify(toast)
 }finally{writing=false}
}
async function rollback(){
 let prev=await getDb('before',P.id);check(prev,'Önceki kayıt yok.')
 await change(p=>Object.assign(p,verify(prev)),()=>{S=P.scans[0]?.id||null;navTo('home')},'Önceki kayıt geri geldi.')
}
function post(msg){
 check(online,'Bu eylem Eşik iPhone uygulamasında açılır.')
 window.webkit.messageHandlers.esik.postMessage(msg)
}
function to64(bytes){
 let s=''
 for(let i=0;i<bytes.length;i+=24000)s+=String.fromCharCode(...bytes.subarray(i,i+24000))
 return btoa(s)
}
async function sendFile(file){
 check(file.bytes?.length,'Boş dosya oluşturuldu.')
 if(online){post({action:'share',filename:file.name,base64:to64(file.bytes)});return}
 const f=new File([file.bytes],file.name,{type:file.mime})
 if(navigator.canShare?.({files:[f]})&&navigator.share&&navigator.userActivation?.isActive){
  try{await navigator.share({files:[f]})}catch(e){if(e.name!=='AbortError')throw e}
 }else{
  let a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
}
const jsonFile=(data,name)=>({name,mime:'application/json',bytes:new TextEncoder().encode(data)})
async function acceptScan(s,recovered=false){
 validateModel(s)
 check(P&&!P.demo,'Gerçek kayıtlar için bir saha projesi aç.')
 check(!find(P,s.id),'Bu parça zaten bu binada.')
 await change(p=>{p.scans.push(s);p.tasks.push({id:uid(),kind:s.kind,name:s.name,state:'open',scanId:s.id})},()=>{S=s.id;kind=s.kind;navTo('model')},'Kayıt eklendi. Kapsamı kontrol et.')
 if(recovered&&online){post({action:'ack',session:s.id});info.pending=false}
}
window.esikReceive=msg=>Promise.resolve().then(async()=>{
 if(typeof msg==='string')msg=JSON.parse(msg)
 let req=pendingNative
 if(msg.type==='device'){info=msg.info||{};if(tab==='home'&&!modal.innerHTML)render();return}
 pendingNative=false
 if(msg.type==='error')throw Error(msg.message||'Aygıt işlemi sürdürülmedi.')
 if(msg.type==='cancel'){notify('İşlem iptal edildi.');return}
 if(msg.type==='photo'){
  check(req&&req.action==='photo'&&req.project===P?.id&&$('#media'),'Fotoğraf notunu yeniden aç.')
  await loadPicture('data:image/jpeg;base64,'+msg.base64);return
 }
 if(msg.type==='shared'){notify('Dosya paylaşıldı.');return}
 if(msg.type!=='scan')throw Error('Tanınmayan yanıt.')
 check(req&&req.project===P?.id,'Oturum değişti. Doğru binada son taslağı kurtar.')
 if(req.action==='scan')check(req.session===msg.scan.id,'Tarama kimliği farklı. Taslağı incele.')
 if(find(P,msg.scan.id)){post({action:'ack',session:msg.scan.id});notify('Tarama kaydı zaten mevcut.');return}
 if(req.action==='recover'){
  validateModel(msg.scan);draft.scan=msg.scan
  return sheet('Bekleyen tarama',text(msg.scan.name+' · '+msg.scan.vertices.length+' nokta. Bu taslağı '+P.name+' binasına ekle.')+B('recoverYes','Bu projeye ekle','tick','primary full'))
 }
 await acceptScan(msg.scan,true)
}).catch(e=>{if(online)post({action:"device"});showError(e)})

