(async()=>{
 let checks=[],finish=(d)=>webkit.messageHandlers.done.postMessage(JSON.stringify({checks,...d}))
 const ok=(v,s)=>{if(!v)throw Error(s);checks.push(s)},sleep=n=>new Promise(f=>setTimeout(f,n))
 try{
  for(let n=0;n<150&&(!document.body.dataset.ready||!info.depth);n++)await sleep(15)
  ok(online&&info.roomPlan&&info.depth,'Yerel WebKit ile cihaz bilgisi sözleşmesi')
  ok(document.querySelector('[data-a="quick"]'),'Salonu tara düğmesi')
  await run('quick')
  ok(val('roomName')==='Salon'&&val('roomLevel')==='0','Salon ve kat')
  await sleep(90);webkit.messageHandlers.shot.postMessage('');await sleep(270)
  await run('quickCapture')
  for(let n=0;n<150&&!window.testAck;n++)await sleep(15)
  ok(P?.name==='Evim'&&kind==='inside','İç mekân projesi')
  ok(P?.scans.length===1&&tab==='model'&&sel().source==='RoomPlan','Swift örnek model aktarımı')
  ok(testAck===S&&testAck===(await getDb('data',P.id)).scans[0].id,'Kalıcı kayıttan sonra taramayı onayla')
  await run('tool','measure')
  for(let pos of [[.025,.025,0],[2.975,3.975,0]]){let q=view.project(pos);view.select(q[0],q[1]);await sleep(60)}
  ok(G.measure(...points).length===5,'Swift örnek geometride 5 m')
  await run('undoPoint');await run('undoPoint')
  await run('view');document.getElementById('viewType').value='plan';document.getElementById('cut').value='0';await run('viewSave')
  for(const pos of [[.04,0,0],[2.96,4,0]]){
   const q=view.project(pos),cv=document.getElementById('model'),r=cv.getBoundingClientRect()
   ok(document.elementFromPoint(r.left+q[0],r.top+q[1])===cv,'Plan köşesi düğme dışında')
   view.select(q[0],q[1]);await sleep(60)
  }
  ok(points.length===2&&G.measure(...points).length===5,'Planda köşe yakalama')
  finish({ok:true,scope:'macOS WebKit • gerçek sensör yok'})
 }catch(e){finish({ok:false,error:String(e),stack:e.stack,hint:document.body.innerText.slice(-220)})}
})()
