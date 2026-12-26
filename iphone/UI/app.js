'use strict'
const $=s=>document.querySelector(s),app=$('#app'),modal=$('#modal'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
num=(v,n=2)=>Number(v).toLocaleString('tr-TR',{maximumFractionDigits:n,minimumFractionDigits:n,useGrouping:false}),meter=v=>num(v,3)+' m',mm=v=>num(v*1000,1)+' mm',val=id=>$('#'+id).value.trim(),number=(s,lo=-1e4,hi=1e4)=>{let v=String(s).trim();check(/^[+-]?[0-9]+([.,][0-9]+)?$/.test(v),'Geçerli bir sayı gir.');let x=Number(v.replace(',','.'));check(x>=lo&&x<=hi,'Değer '+lo+' ile '+hi+' arasında olmalı.');return x},
readPt=s=>{let q=s.trim().split(/\s+/);check(q.length===3,'X Y Z değerlerini boşlukla ayır.');return q.map(v=>number(v))},
text=t=>'<p>'+esc(t)+'</p>',warn=t=>'<div class="callout">'+esc(t)+'</div>',B=(a,t,k='',cl='',off=false)=>btn(esc(a),esc(t),k,cl,off),big=(a,t,k='',off=false)=>B(a,t,k,'primary full',off),line=(...items)=>'<div class="actions">'+items.join('')+'</div>',row=(a,k,t,s='',w=false)=>`<button class="item" data-a="${esc(a)}"><span class="ic ${w?'amber':''}">${I(k)}</span><span>${esc(t)}<small>${esc(s)}</small></span>${I('next',17)}</button>`,
formatPt=p=>p.map(v=>num(v,3)).join('  '),stat=(label,v)=>`<div class="stat"><small>${esc(label)}</small><strong>${esc(v)}</strong></div>`,
input=(id,t,v='',ph='',typ='text',extra='')=>`<label>${esc(t)}<input id="${id}" type="${typ}" placeholder="${esc(ph)}" value="${esc(v)}" autocomplete="off" ${extra}></label>`,
decimal=(id,t,v='',ph='')=>input(id,t,v,ph,'text','inputmode="decimal"'),
select=(id,t,options,active)=>`<label>${esc(t)}<select id="${id}">${options.map(o=>{let [v,s]=Array.isArray(o)?o:[o,o];return '<option value="'+esc(v)+'" '+(String(v)===String(active)?'selected':'')+'>'+esc(s)+'</option>'}).join('')}</select></label>`,
area=(id,t,v='',ph='')=>`<label>${esc(t)}<textarea id="${id}" maxlength="16000" placeholder="${esc(ph)}">${esc(v)}</textarea></label>`,
tick=(id,t,yes=false)=>`<label class="check"><input type="checkbox" id="${id}" ${yes?'checked':''}>${esc(t)}</label>`,
card=(...x)=>'<div class="card">'+x.join('')+'</div>',grid=(...x)=>'<div class="grid2">'+x.join('')+'</div>',section=(t,x)=>'<details><summary>'+esc(t)+'</summary>'+x+'</details>',
tabs=(opts,pre,active)=>'<div class="tabs">'+opts.map(([id,label])=>B(pre+id,label,'',id===active?'on':'')).join('')+'</div>'
let P=null,S=null,projects=[],tab='home',kind='outside',info={},draft={},V=INITIAL(),tool='',points=[],what='length',view=null,join=null,photo=null,toast=0,hand='right',timeStart=0
const sel=()=>find(P,S),range=()=>V.mode==='single'?[sel()]:common(P,S).filter(q=>(V.layer==null||q.level===V.layer)&&(!V.focus||q.id===V.focus)),scene=()=>V.mode==='single'?[sel()]:range().map(s=>sliceScan(world(P,s),V.low,V.high)).filter(s=>s.faces.length),
kinds=[['outside','Dış cephe'],['inside','İç mekân']],unitTypes={length:'Uzunluk',horizontal:'Yatay',dz:'Kot farkı'},
views={'3d':'3B model',plan:'Plan',front:'Ön görünüş',side:'Yan görünüş',section:'Kesit'},styles={solid:'Yüzey',mesh:'Ağ',points:'Nokta'},
nameOf=s=>s.name+' · '+titleFloor(s.level),limitText=()=>mm(P.limit),keyName=s=>s.id?.slice(-6)
function notify(s){clearTimeout(toast);$('#toast').textContent=s;toast=setTimeout(()=>$('#toast').textContent='',3200)}
function showError(e){let msg=e?.message||String(e);if($('#error')){$('#error').textContent=msg;$('#error').scrollIntoView({block:'nearest'})}else notify(msg)}
function closeModal(){plate=null;app.inert=false;modal.innerHTML='';photo=null}
function sheet(title,body){
 modal.innerHTML=`<div class="sheet"><section class="drawer" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="row sticky"><h2>${esc(title)}</h2>${B('close','Kapat','close','plain')}</div>${body}<div id="error" role="alert"></div></section></div>`;app.inert=true
}
function resetView(){V=INITIAL();points=[];tool='';join=null;what='length'}
function navTo(name){resetView();closeModal();tab=name;render();window.scrollTo(0,0)}
function chooseScan(id){S=id;kind=sel().kind;navTo('model')}
function missingCount(k){let list=P.tasks.filter(q=>q.kind===k);return [list.filter(q=>q.state==='done').length,list.length]}
function coverage(){
 return '<div class="progress">'+kinds.map(([k,s])=>{let [n,d]=missingCount(k);return `<div><div class="row">${esc(s)}<small>${d?n+' / '+d:'—'}</small></div><div class="track"><i style="width:${d?100*n/d:0}%"></i></div></div>`}).join('')+'</div>'
}
const hero=`<svg class="plan-art" viewBox="0 0 270 178" aria-label="Bina, oda ve ortak eşik çizimi"><g fill="#dce8dd" stroke="#167969" stroke-linejoin="round" stroke-width="1.5"><path d="M18 109 116 154 252 81 154 38Z"/><path fill="#fff" d="M18 109V62L154 8V47L35 96v21Z"/><path d="M154 47V8l98 41v43Z" fill="#bed6cd"/><path fill="#fff" d="M58 112L188 53V22L58 79Z"/><path fill="#cce5d9" d="M115 56l77 35v29l-77-34Z"/><path fill="#fff" d="M116 154v-34l76-38v36Z"/><path fill="#1d5657" d="M144 141v-25l20-10v24Z"/><path fill="#fff" d="M192 117V82l60-29V87Z"/></g><g fill="#0e7062"><circle cx="18" cy="128" r="4"/><circle cx="114" cy="172" r="4"/></g><path d="M18 128 114 172" stroke="#0e7062" stroke-width="2" stroke-dasharray="4 3"/></svg>`
const sourceName=s=>({example:'Örnek',manual:'Elle giriş'})[s]||s
function home(){
 if(!P)return `<div class="shell">${hero}<span class="k">SAHA RÖLÖVESİ</span><h1>İlk binanı oluştur</h1>${text('İç ve dış çekimlerini, ölçülerini ve saha notlarını aynı projede tut.')}${big('new','Yeni bina','plus')}${B('demo','Örnek binayı incele','model','full')}${row('load','file','Dosyadan aç','Eşik proje yedeği veya tarama') }${online?'':warn('Tarayıcıda çizim, ölçüm ve dosya işlemleri çalışır. Gerçek LiDAR çekimi iPhone uygulamasından açılır.')}</div>`
 let list=pieces(P).filter(s=>s.kind===kind),g=gate(P)
 let rows=list.map(s=>row('part:'+s.id,s.kind==='inside'?'inside':'out',s.name,titleFloor(s.level)+' · '+sourceName(s.source)+' · '+s.faces.length+' yüz')).join('')
 return `<div class="hd"><div><span class="k">${P.demo?'ÖRNEK BİNA':'SAHA PROJESİ'} / SÜRÜM ${P.version}</span><h1>${esc(P.name)}</h1></div>${B('projects','Projeler','layers','smallbtn')}</div>
 ${tabs(kinds,'kind:',kind)}<div class="shell" style="padding-top:3px">${card(coverage(),'<p class="fine">Onaylanan saha hedefleri · '+(g.sets||0)+' bağımsız grup</p>')}
 ${info.pending&&!P.demo?row('recover','undo','Yarım kalan kaydı kurtar','iPhone üzerindeki son taslak',true):''}
 ${rows||card(hero,text('Bu yönde kayıt yok. '+(kind==='inside'?'İlk mahalle başla.':'İlk cepheyle başla.')))}
 ${big('add',kind==='inside'?'Mahal ekle':'Cephe ekle','plus')}
 ${line(B('route','Rota','check'),B('load','İçe aktar','file'))}
 ${P.scans.length>1?row('join','join','Parçaları birleştir','Ortak hedefler veya toplu eşleştirme'):''}
 ${P.demo?text('Bu bina kurgusal ölçüler içerir. Gerçek tarama için yeni proje oluştur.'):''}</div>`
}
function model(){
 const s=sel()
 if(!s)return '<div class="shell">'+text('Görüntülenecek bir model ekle.')+big('add','Parça ekle','plus')+'</div>'
 const multi=V.mode!=='single',n=points.length
 let hint='Tek parmakla döndür, iki parmakla yaklaş.',label=multi?(V.focus?nameOf(find(P,V.focus))+' · bağlı':'Bağlı grup'):nameOf(s),bottom=''
 if(tool==='measure'){
  hint=n===0?'A için dokun. Büyüteç için basılı tut.':n===1?'B için ikinci yüzeyi seç.':'Kaydet veya yeni bir A seç.'
  let m=n===2?G.measure(...points):null
  bottom=(multi?B('aim','Hedef parça','layers','smallbtn'):'')+(m?'<div class="measures">'+Object.keys(unitTypes).map(t=>btn('what:'+t,'<small>'+unitTypes[t]+'</small><b>'+meter(m[t])+'</b>','',t===what?'on':'')).join('')+'</div>':'')+line(B('point','XYZ','target'),B('undoPoint','Geri al','undo','',!n),B('entry','Ölçü gir','ruler','primary',n!==2))+(n===2?B('sectionLine','A ve B boyunca kesit al','','link'):'' )
 }else if(tool==='area'){
  hint='Sınırı sırayla seç · '+n+' nokta'
  bottom=line(B('point','XYZ'),B('undoPoint','Geri al','undo','',!n),B('chain','Zincir','','',n<2),B('polygon','Kapat','','primary',n<3))
 }else if(tool==='note'){
  hint=points.length?'Nokta seçildi. Notunu ekle.':'Nokta seç veya konumsuz not bırak.'
  bottom=line(B('point','XYZ'),B('note','Not ekle','plus','primary'))
 }else if(tool==='join'){
  let phase=join.side==='a'?'Sabit':'Hareketli'
  hint=phase+' · '+(n<3?'Hedef '+(n+1):n===3?'Bağımsız kontrol':'4 işaret tamam')
  bottom=line(B('point','XYZ'),B('undoPoint','Geri al','undo','',!n),B('pairNext',join.side==='a'?'Diğer parça':'Hizala','join','primary',n!==4))
 }else{
  hint=V.split?'Aralıklar temsili. Ölçmek için bir parça seç.':V.view!=='3d'?'Kaydır veya iki parmakla yakınlaştır.':hint
  bottom='<div class="toolbar">'+[['measure','Ölç','ruler'],['area','Alan / hat','target'],['note','Not','plus'],['layers','Katlar','layers'],['tools','Diğer','more']].map(([a,b,k])=>B('tool:'+a,b,k)).join('')+'</div>'
 }
 return `<div class="mhead"><div><span class="subtitle">${esc(labelKind(s.kind))} / ${esc(sourceName(s.source))}</span><h2 class="short">${esc(label)}</h2></div>${tool?B('toolOff','Bitir','close','compactbtn'):B('parts','Parça','layers','compactbtn')}</div><div class="stage real"><canvas id="model" role="img" aria-label="Üç boyutlu model, koordinatla seçim de yapılabilir"></canvas><div class="banner">${B('view',views[V.view],'model','smallbtn')}${B('fit','Ortala','target','smallbtn')}</div><div class="overlay">${B('zoomout','−','','smallbtn')}${tool?B('snap',V.snap==='edge'?'Kenar açık':V.snap?'Köşe açık':'Serbest','','smallbtn'):B('style',styles[V.style],'','smallbtn')}${B('zoomin','+','','smallbtn')}</div></div><div class="panel mini"><p class="toolhint">${esc(hint)}</p>${bottom}</div>`
}
function render(){
 if(view){view.dispose();view=null}
 app.className=hand==='left'?'left':''
 const icon='<svg width="28" height="28" viewBox="0 0 32 32"><path fill="#08776b" d="M3 9 18 2v24l-6 3V11L8 13v15l-5 2z"/><path d="M21 5l8 5v19l-8-4zm-5 22 4-2 8 4-4 2z" fill="#153e42"/></svg>'
 let status=P?.demo?'Örnek veri':online?'iPhone':'Yerel dosya'
 let top='<div class="top"><div class="logo">'+icon+'Eşik</div><span class="push"></span><span class="tag brandTag">'+status+'</span>'+B('settings','Ayarlar','info','plain fine')+'</div>'
 let nav='<nav>'+[['home','Proje','home'],['add','Tara','scan'],['model','Model','model'],['quality','Kontrol','check']].map(([a,t,k])=>B(a,t,k,a===tab?'on':'')).join('')+'</nav>'
 app.innerHTML=top+(tab==='home'?home():tab==='model'?model():quality())+(P?nav:'')
 if($('#model')){let show=scene();if(!show.length){V.low=V.high=null;show=scene();notify('Bu aralıkta kayıt yok. Tüm grup açıldı.')}view=viewer($('#model'),show,V,tool?addPoint:null,points,tool==='area')}
}
function addPoint(p,scanId=null){
 check(pt(p),'Nokta hatalı.')
 if(tool==='join')check(points.length<4,'Dört işaret seçildi.')
 if(tool==='note'||tool==='measure'&&points.length===2)points=[]
 check(!points.some(q=>same(q,p)),'Farklı bir nokta seç.')
 if(tool==='measure'&&V.mode==='group'){V.hits=V.hits||[];V.hits[points.length]=scanId||V.focus||null;V.hits.length=points.length+1}
 points.push(p);closeModal();render()
}
function setupTool(t){
 if(t==='layers')return levelsMenu()
 if(t==='tools')return moreTools()
 if(V.mode!=='single'||V.split){if(t==='measure'&&!V.split&&V.low==null&&V.high==null){check(P.links.filter(l=>l.root===root(P,S)).every(l=>l.check<=P.limit&&(l.max||0)<=P.limit),'Grup hata sınırını aşıyor. Bağlantıları denetle.');V.hits=[]}else resetView()}
 tool=t;points=[];what='length';render()
}
function newForm(){sheet('Yeni bina',input('name','Proje adı','','Bina veya yapı adı','text','maxlength="80"')+decimal('limit','Bağlantı kontrol sınırı (mm)','20')+text('20 mm değiştirilebilir bir başlangıç değeridir. İşin kabul koşulunu sen belirlersin.')+big('make','Proje oluştur','plus'))}
function addForm(){
 if(!P)return newForm()
 const warnText=P.demo?'Örnek projede gerçek tarama kapalı. Yeni binada başla.':online?'İçeride oda veya yüzey ağı, dışarıda yakın yüzey ağı kullanılabilir.':'Tarayıcıda ölçülerden model kurabilir ya da kayıt açabilirsin. LiDAR için iPhone uygulaması gerekir.'
 sheet('Yeni parça',select('kind','Kapsam',kinds,kind)+input('name','Mahal veya cephe adı','',kind==='inside'?'Salon':'Güney cephesi','text','maxlength="80"')+input('level','Kat numarası',sel()?.level??0,'-1, 0, 1')+text(warnText)+big('capture','Kamera ve LiDAR','scan',P.demo||!online)+line(B('manual','Elle model','plus'),B('load','Dosya aç','file'))+(P.demo?B('new','Saha projesi aç','','full'):''))
}
function fields(){
 let level=number(val('level'),-99,500);check(Number.isInteger(level),'Kat numarası tam sayı olmalı.')
 let name=val('name');check(name&&name.length<81,'Parça adını gir.')
 return {level,name,kind:val('kind')}
}
function manualForm(){
 draft.fields=fields()
 sheet('Sınırdan model',text('Metre cinsinden ölçülerle kapalı bir hacim kur. Sadece bilinen boyutları kullan. Açık yüzeyleri saha notunda belirt.')+grid(decimal('x','Genişlik (m)',''),decimal('y','Derinlik (m)',''))+grid(decimal('h','Yükseklik (m)',''),input('z','Taban kotu (m)','0'))+section('Düzensiz plan köşeleri',area('corners','Her satıra X ve Y (m)','','0 0\n4 0\n4 2\n3 3\n0 3')+text('Girildiğinde genişlik ve derinlik alanlarının yerine kullanılır.'))+big('manualSave','Model oluştur','model'))
}
async function addAction(a,i){
 if(a==='new')return newForm()
 if(a==='make'){
  let name=val('name');check(name,'Proje adı gerekli.');let p=project(name);p.limit=number(val('limit'),.01,1000)/1000
  return createProject(p)
 }
 if(a==='demo')return createProject(makeDemo())
 if(a==='projects')return sheet('Projeler',big('new','Yeni bina','plus')+B('demo','Örnek bina aç','model','full')+projects.sort((a,b)=>b.date.localeCompare(a.date)).map(p=>row('open:'+p.id,'home',p.name,(p.demo?'Örnek · ':'')+p.count+' parça · '+p.date.slice(0,10))).join(''))
 if(a==='open')return openProject(i)
 if(a==='load')return $('#dataFile').click()
 if(a==='part')return chooseScan(i)
 if(a==='add')return addForm()
 if(a==='manual')return manualForm()
 if(a==='manualSave'){
  let {kind,name,level}=draft.fields,s=val('corners'),points
  if(s)points=s.split(/\r?\n/).filter(x=>x.trim()).map(q=>{let x=q.trim().split(/\s+/);check(x.length===2,'İki koordinat gir.');return x.map(v=>number(v))})
  else{let w=number(val('x'),.02),d=number(val('y'),.02);points=[[0,0],[w,0],[w,d],[0,d]]}
  return acceptScanManual(makeRoom(name,level,kind,points,number(val('h'),.1),P.demo?'example':'manual',number(val('z'))))
 }
 if(a==='capture'||a==='recover'){
  check(!P.demo,'Saha projesi aç.')
  let req=a==='capture'?{action:'scan',...fields(),session:uid()}:{action:'recover'}
  pendingNative={...req,project:P.id};post(req);closeModal();return
 }
 if(a==='recoverYes')return acceptScan(draft.scan,true)
 return false
}
async function acceptScanManual(s){
 await change(p=>{p.scans.push(s);p.tasks.push({id:uid(),name:s.name,kind:s.kind,state:'open',scanId:s.id})},()=>chooseScan(s.id),'Ölçülerden model oluşturuldu.')
}

