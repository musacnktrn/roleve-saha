/* Eşik | Çevrimdışı çıktı motoru. Metre. Sağ elli XYZ. Z yukarı. */
(function (root) {
'use strict'
const encoder=new TextEncoder()
const bytes=s=>encoder.encode(s)
function concat(...parts){
 const chunks=parts.map(p=>typeof p==='string'?bytes(p):p)
 const out=new Uint8Array(chunks.reduce((len,p)=>len+p.length,0))
 let at=0
 for(const p of chunks){out.set(p,at);at+=p.length}
 return out
}
const info=Object.freeze({
 pdf:'Ölçekli çizim, kontrol cetveli ve ayrı ölçü çizelgesi',
 svg:'Ölçekli vektör pafta ve ölçü işaretleri',
 dxf:'Metre biriminde katmanlı 2B çizgiler ve ölçü hattı',
 csv:'A ve B koordinatları, model ve saha değerleri',
 json:'Seçili geometri, kimlikler, gözlemler ve notlar',
 ply:'Üç boyutlu nokta ve varsa üçgen ağı',
 obj:'Gruplanmış üçgenler veya noktalar, dokusuz',
 stl:'İkili üçgen ağı, milimetre kabulü',
 las:'LAS 1.2 yerel nokta bulutu, metre',
 usdz:'OpenUSD paketi, metre ve Z yukarı, dokusuz ağ'
})
const formats=Object.freeze(Object.keys(info))
const mime={pdf:'application/pdf',svg:'image/svg+xml',dxf:'image/vnd.dxf',csv:'text/csv;charset=utf-8',json:'application/json',stl:'model/stl',obj:'model/obj',usdz:'model/vnd.usdz+zip'}
const views={plan:'Kat planı',front:'Ön görünüş',side:'Yan görünüş',section:'Kesit'}
const kinds={length:'Uzunluk',horizontal:'Yatay',dz:'Kot farkı'}
const coords='Yerel XYZ · Z yukarı'
const error=msg=>{throw new Error(msg)}
const clean=x=>String(x??'').normalize('NFC').replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g,' ').trim()
const val=(x)=>{if(!Number.isFinite(x)||Math.abs(x)>1e7)error('Koordinat veya ölçü geçersiz. Metre birimini denetle.');return x}
function point(x){if(!Array.isArray(x)||x.length!==3)error('Eksik 3B nokta.');for(const v of x)val(v);return x}
const list=x=>{if(x==null)return [];if(!Array.isArray(x))error('Dosya verisi liste olmalı.');return x}
const safeKey=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
function shape(data){
 if(!data||typeof data!=='object'||data.unit&&data.unit!=='m')error('Çıktı için metre cinsinden proje gerekli.')
 if(data.view!=null&&!safeKey(views,data.view))error('Geçersiz izdüşüm yönü.')
 let total=0
 const scans=list(data.scans).map((s,i)=>{
  const vertices=list(s.vertices),faces=list(s.faces)
  total+=vertices.length+faces.length
  if(total>1900000)error('Telefon için çok büyük çıktı. Daha az parça seç.')
  for(const p of vertices)point(p)
  for(const f of faces){
   if(!Array.isArray(f)||f.length!==3||!f.every(k=>Number.isInteger(k)&&k>=0&&k<vertices.length)||new Set(f).size<3)error('Üçgen indeksleri geçersiz.')
  }
  const elements=list(s.elements).map(e=>({id:clean(e.id),kind:clean(e.kind),points:list(e.points).map(point)}))
  return {id:clean(s.id||'S'+(i+1)),name:clean(s.name),kind:clean(s.kind),source:clean(s.source),level:val(s.level??0),vertices,faces,elements}
 })
 const measurements=list(data.measurements).map((m,i)=>{
  if(m.kind!=null&&!safeKey(kinds,m.kind))error('Ölçü türünü doğrula.')
  if(m.kind!=='dz'&&(m.model<0||m.manual!=null&&m.manual<0))error('Uzunluk eksi değer alamaz.')
  return {
  id:clean(m.id||'M'+(i+1)),scanId:clean(m.scanId),a:point(m.a),b:point(m.b),model:val(m.model),
  manual:m.manual==null?null:val(m.manual),kind:safeKey(kinds,m.kind)?m.kind:'length',source:clean(m.source),label:clean(m.label)
 }})
 const notes=list(data.notes).map(n=>({id:clean(n.id),scanId:clean(n.scanId),point:n.point==null?null:point(n.point),text:clean(n.text)}))
 const lines=list(data.lines).map(l=>{if(!Array.isArray(l)||l.length!==2)error('Bir çizginin iki ucu olmalı.');return [point(l[0]),point(l[1])]})
 const separator=data.separator===','?',':';'
 return {
  schema:'esik-selected/1',id:clean(data.id),name:clean(data.name)||'Rölöve',unit:'m',
  status:data.status==='Kontrol edildi'?'Kontrol edildi':'Kısmi',
  version:clean(data.version??1),date:clean(data.date)||new Date().toISOString().slice(0,10),
  axes:coords,north:data.north==null?null:val(data.north),scans,measurements,notes,lines,
  view:safeKey(views,data.view)?data.view:'plan',scale:val(Number(data.scale??50)),paper:clean(data.paper||'A4'),
  orientation:data.orientation==='landscape'?'landscape':'portrait',separator,decimal:data.decimal==='.'?'.':data.decimal===','?',':separator===';'?',':'.'
 }
}
function warnings(format,p={}){
 const w=[]
 if(!safeKey(info,format))return ['Bu dosya biçimi desteklenmiyor.']
 if(format!=='json'&&p.notes?.length)w.push('Metin notları yalnız seçili JSON dosyasında yer alır.')
 if(format==='json'&&p.notes?.length)w.push('Seçili notlarda kişisel bilgi olabilir. Paylaşmadan önce gözden geçir.')
 if(format==='csv')w.push('Yalnız ölçü tablosu ve uçlar aktarılır.')
 if(['pdf','svg','dxf'].includes(format)){
  w.push('2B izdüşüm kullanılır. Görünmeyen çizgiler otomatik ayıklanmaz.')
  if(p.view==='section'&&p.measurements?.length)w.push('Kesitte ölçüler yeniden izdüşürülmez. PDF çizelgesinde özgün boyları korunur.')
  if(format==='svg'&&p.measurements?.length)w.push('Ölçü çizelgesi için PDF veya CSV seç.')
  if(p.measurements?.length)w.push('Etiketler ölçünün özgün türünü kullanır. İzdüşümde çakışan uçlar gizlenebilir.')
 }
 if(['ply','obj','las','stl','usdz'].includes(format)){
  w.push('Yalnız 3B geometri aktarılır. Doku, metin ve ölçü verileri dışarıda kalır.')
  if(['stl','usdz'].includes(format)&&p.scans?.some(s=>!s.faces?.length))w.push('Üçgeni olmayan parça varsa aktarım durur.')
  if(format==='usdz')w.push('USDA tabanlı paket. Hedef görüntüleyicide uyumluluğu doğrula.')
  if(format==='las')w.push('Noktalar tarama ağının köşelerinden üretilir.')
  if(format==='stl')w.push('Birim etiketi yok. Okuyucuda mm seç. Kapalı kabuk denetimi ayrıca gerekir.')
 }
 return w
}
const round=(n,d=6)=>Number(n.toFixed(d)).toString()
const n3=n=>n.toFixed(3).replace('.',',')
function csv(p){
 if(p.separator===p.decimal)error('Ondalık işareti ve sütun ayırıcı aynı olamaz.')
 if(!p.measurements.length)error('CSV için en az bir ölçü seç.')
 function cell(x){
  if(typeof x==='number')return String(x).replace('.',p.decimal)
  let t=clean(x)
  if(/^[=+@\-]/.test(t))t="'"+t
  return '"'+t.replace(/"/g,'""')+'"'
 }
 const rows=[['proje_id','proje','sürüm','tarih','durum','ölçü_id','parça_id','açıklama','tür','kaynak','ax_m','ay_m','az_m','bx_m','by_m','bz_m','model_m','saha_m','fark_mm']]
 for(const m of p.measurements){
  rows.push([p.id,p.name,p.version,p.date,p.status,m.id,m.scanId,m.label,m.kind,m.source,...m.a,...m.b,m.model,m.manual,m.manual==null?null:+((m.manual-m.model)*1000).toFixed(6)])
 }
 return bytes('\uFEFF'+rows.map(r=>r.map(cell).join(p.separator)).join('\r\n')+'\r\n')
}
function bounds(vertices,dimension=3){
 const lo=Array(dimension).fill(Infinity),hi=Array(dimension).fill(-Infinity)
 for(const p of vertices)for(let i=0;i<dimension;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],p[i])}
 return {lo,hi}
}
function* points(p){for(const s of p.scans)for(const v of s.vertices)yield v}
function counts(p){
 const v=p.scans.reduce((n,s)=>n+s.vertices.length,0),f=p.scans.reduce((n,s)=>n+s.faces.length,0)
 if(!v)error('Seçimde 3B nokta yok.')
 return {v,f}
}
function withTriangles(p){
 const {f}=counts(p)
 if(!f||p.scans.some(s=>!s.faces.length))error('Üçgen ağı olan parçaları seç.')
 return f
}
function ply(p){
 const {v,f}=counts(p)
 const header=bytes('ply\nformat binary_little_endian 1.0\ncomment ESIK local m Z-up\nelement vertex '+v+'\nproperty double x\nproperty double y\nproperty double z\nelement face '+f+'\nproperty list uchar int vertex_indices\nend_header\n')
 const data=new Uint8Array(header.length+v*24+f*13),d=new DataView(data.buffer)
 data.set(header)
 let at=header.length,base=0
 for(const pt of points(p))for(const x of pt){d.setFloat64(at,x,true);at+=8}
 for(const s of p.scans){
  for(const face of s.faces){data[at++]=3;for(const id of face){d.setInt32(at,id+base,true);at+=4}}
  base+=s.vertices.length
 }
 return data
}
function obj(p){
 counts(p)
 let base=1,buf='# ESIK | unit m | Z up | local XYZ\n',chunks=[]
 function put(row){buf+=row+'\n';if(buf.length>160000){chunks.push(bytes(buf));buf=''}}
 p.scans.forEach((s,i)=>{
  put('o Kat_'+s.level+'_'+(s.kind==='inside'?'Ic':'Dis')+'_'+(i+1))
  for(const v of s.vertices)put('v '+v.join(' '))
  if(s.faces.length)for(const f of s.faces)put('f '+f.map(j=>j+base).join(' '))
  else for(let n=0;n<s.vertices.length;n++)put('p '+(base+n))
  base+=s.vertices.length
 })
 return concat(...chunks,buf)
}
function stl(p){
 const faces=withTriangles(p),data=new Uint8Array(84+50*faces)
 const d=new DataView(data.buffer)
 data.set(bytes('ESIK | coordinates in mm | local Z up | surface mesh'))
 d.setUint32(80,faces,true)
 let at=84
 const write=x=>{d.setFloat32(at,x,true);at+=4}
 for(const s of p.scans)for(const f of s.faces){
  const [a,b,c]=f.map(i=>s.vertices[i])
  const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i])
  const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
  const length=Math.hypot(...normal)
  if(!(length>0))error('Sıfır alanlı üçgen STL olarak yazılamaz.')
  for(const n of normal)write(n/length)
  for(const pt of [a,b,c])for(const n of pt)write(n*1000)
  at+=2
 }
 return data
}
function las(p){
 const {v}=counts(p),{lo,hi}=bounds(points(p)),size=227,quant=.0001
 const data=new Uint8Array(size+20*v),d=new DataView(data.buffer)
 data.set(bytes('LASF'));data[24]=1;data[25]=2
 data.set(bytes('ESIK Z-UP LOCAL METRES'),26);data.set(bytes('ESIK EXPORT'),58)
 d.setUint16(94,size,true);d.setUint32(96,size,true)
 d.setUint16(105,20,true);d.setUint32(107,v,true);d.setUint32(111,v,true)
 lo.forEach((x,i)=>{
  const q=Math.round((hi[i]-x)/quant)
  if(q>2147483647)error('LAS koordinat aralığı tek dosyaya sığmıyor.')
  d.setFloat64(131+8*i,quant,true);d.setFloat64(155+8*i,x,true)
  d.setFloat64(179+16*i,x+q*quant,true);d.setFloat64(187+16*i,x,true)
 })
 let offset=size
 for(const v of points(p)){
  for(let i=0;i<3;i++)d.setInt32(offset+4*i,Math.round((v[i]-lo[i])/quant),true)
  data[offset+14]=9
  data[offset+15]=32
  offset+=20
 }
 return data
}

/* ZIP stored, unencrypted, one USDA layer. Every entry's data starts on a 64 byte boundary. */
function usdz(p){
 const f=withTriangles(p)
 if(f>280000)error('USDZ için daha az üçgen seç. Ağın tamamı için PLY kullanılabilir.')
 const chunks=[]
 let buf=''
 const put=s=>{buf+=s;if(buf.length>120000){chunks.push(bytes(buf));buf=''}}
 put('#usda 1.0\n(\n    defaultPrim = "Esik"\n    metersPerUnit = 1\n    upAxis = "Z"\n)\n\ndef Xform "Esik"\n{\n')
 p.scans.forEach((s,i)=>{
  const {lo,hi}=bounds(s.vertices)
  put('    def Mesh "Parca_'+(i+1)+'"\n    {\n')
  put('        uniform token subdivisionScheme = "none"\n        uniform bool doubleSided = true\n')
  put('        color3f[] primvars:displayColor = [(0.56, 0.72, 0.68)]\n')
  put('        float3[] extent = [('+lo.join(', ')+'), ('+hi.join(', ')+')]\n')
  put('        point3f[] points = [')
  s.vertices.forEach((v,k)=>put((k?', ':'')+'('+v.join(', ')+')'))
  put(']\n        int[] faceVertexCounts = [3'+', 3'.repeat(s.faces.length-1)+']\n        int[] faceVertexIndices = [')
  s.faces.forEach((v,k)=>put((k?', ':'')+v.join(', ')))
  put(']\n        custom int esikLevel = '+Math.trunc(s.level)+'\n    }\n')
 })
 put('}\n')
 const layer=concat(...chunks,buf),name=bytes('Esik.usda')
 let crc=0xffffffff
 for(const b of layer){
  crc^=b
  for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
 }
 crc=(crc^0xffffffff)>>>0
 const pad=64-30-name.length,offset=64+layer.length,dirLength=46+name.length
 const raw=new Uint8Array(offset+dirLength+22),d=new DataView(raw.buffer)
 const u32=(at,val)=>d.setUint32(at,val,true),u16=(at,val)=>d.setUint16(at,val,true)
 function shared(o){
  u16(o,20);u16(o+8,33);u32(o+10,crc);u32(o+14,layer.length);u32(o+18,layer.length);u16(o+22,name.length)
 }
 u32(0,0x04034b50);shared(4);u16(28,pad);raw.set(name,30)
 u16(30+name.length,0x1986);u16(32+name.length,pad-4);raw.set(layer,64)
 u32(offset,0x02014b50);u16(offset+4,20);shared(offset+6);raw.set(name,offset+46)
 const end=offset+dirLength
 u32(end,0x06054b50);u16(end+8,1);u16(end+10,1);u32(end+12,dirLength);u32(end+16,offset)
 return raw
}
function projected(p){
 const flat=([x,y,z])=>p.view==='front'?[x,z]:p.view==='side'?[y,z]:[x,y]
 const lines=[],marks=[]
 const layers=new Set(),segments=new Set()
 function add(a,b,layer){
  const A=flat(a),B=flat(b)
  if(Math.hypot(B[0]-A[0],B[1]-A[1])<=1e-8)return
  const keyA=A.join(','),keyB=B.join(',')
  const key=layer+'|'+(keyA<keyB?keyA+'|'+keyB:keyB+'|'+keyA)
  if(segments.has(key))return
  segments.add(key)
  if(lines.length>=120000)error('Pafta için daha küçük bir alan seç. Tüm ağı PLY olarak aktarabilirsin.')
  lines.push([A,B,layer]);layers.add(layer)
 }
 if(p.lines.length){
  let layer=p.view==='section'?'KESIT':'IZDUSUM'
  if(p.scans.length===1)layer+='_'+String(p.scans[0].level)
  for(const [a,b] of p.lines)add(a,b,layer)
 }else if(p.view!=='section'){
  for(const scan of p.scans){
   const layer='KAT_'+String(scan.level)+'_'+(scan.kind==='inside'?'IC':'DIS')
   if(scan.elements.some(e=>e.points.length>1)){
    for(const el of scan.elements){
     const L=layer+'_'+el.kind.replace(/[^A-Za-z0-9_-]/g,'_').slice(0,18).toUpperCase()
     const pts=el.points
     // Kutu verisi, taban ve karşılık gelen üst çevreden oluşur.
     const prism=pts.length===8&&pts.slice(0,4).every((pt,i)=>pt.every((v,j)=>Math.abs((pts[i+4][j]-v)-(pts[4][j]-pts[0][j]))<1e-7))
     if(prism){
      for(let k=0;k<4;k++){
       const j=(k+1)%4
       add(pts[k],pts[j],L);add(pts[k+4],pts[j+4],L);add(pts[k],pts[k+4],L)
      }
     }else{
      for(let i=1;i<pts.length;i++)add(pts[i-1],pts[i],L)
      if(pts.length>2)add(pts.at(-1),pts[0],L)
     }
    }
   }else{
    const seen=new Set(),n=scan.vertices.length
    for(const [a,b,c] of scan.faces){
     for(const [i,j] of [[a,b],[b,c],[c,a]]){
      const pair=Math.min(i,j)*n+Math.max(i,j)
      if(!seen.has(pair)){seen.add(pair);add(scan.vertices[i],scan.vertices[j],layer)}
     }
    }
   }
  }
 }
 if(p.view!=='section')p.measurements.forEach((m,index)=>{
  const A=flat(m.a),B=flat(m.b)
  if(Math.hypot(B[0]-A[0],B[1]-A[1])>1e-8)marks.push([A,B,index,m])
 })
 if(!lines.length&&!marks.length)error(p.view==='section'?'Seçili düzlemde kesit çizgisi bulunamadı.':'Paftaya aktarılabilecek çizgi yok.')
 const all=function*(){for(const [a,b] of lines){yield a;yield b}for(const [a,b] of marks){yield a;yield b}}
 return {...bounds(all(),2),lines,marks,layers}
}
function dxf(p){
 const g=projected(p)
 const chunks=[]
 let s='',handle=512
 function codes(...pairs){s+=pairs.join('\r\n')+'\r\n';if(s.length>160000){chunks.push(bytes(s));s=''}}
 const section=t=>codes(0,'SECTION',2,t),close=()=>codes(0,'ENDSEC')
 const uid=()=>((handle++).toString(16).toUpperCase())
 section('HEADER')
 codes(9,'$ACADVER',1,'AC1021',9,'$INSUNITS',70,6,9,'$MEASUREMENT',70,1,9,'$EXTMIN',10,g.lo[0],20,g.lo[1],30,0,9,'$EXTMAX',10,g.hi[0],20,g.hi[1],30,0)
 close();section('TABLES')
 codes(0,'TABLE',2,'LTYPE',5,4,100,'AcDbSymbolTable',70,1,0,'LTYPE',5,'A',330,4,100,'AcDbSymbolTableRecord',100,'AcDbLinetypeTableRecord',2,'CONTINUOUS',70,0,3,'Solid',72,65,73,0,40,0,0,'ENDTAB')
 const layers=['0',...g.layers,'OLCU','SAHA']
 codes(0,'TABLE',2,'LAYER',5,2,100,'AcDbSymbolTable',70,layers.length)
 for(const name of layers)codes(0,'LAYER',5,uid(),330,2,100,'AcDbSymbolTableRecord',100,'AcDbLayerTableRecord',2,name,70,0,62,name==='OLCU'?3:name==='SAHA'?30:7,6,'CONTINUOUS')
 codes(0,'ENDTAB');close()
 section('ENTITIES')
 function entity(kind,layer){codes(0,kind,5,uid(),100,'AcDbEntity',8,layer)}
 function line(a,b,l){entity('LINE',l);codes(100,'AcDbLine',10,round(a[0],9),20,round(a[1],9),30,0,11,round(b[0],9),21,round(b[1],9),31,0)}
 for(const [a,b,l] of g.lines)line(a,b,l)
 for(const [a,b,index,m] of g.marks){
  const h=Math.max(0.025,Math.min(0.4,p.scale*.0025)),layer=m.manual==null?'OLCU':'SAHA'
  line(a,b,layer)
  entity('TEXT',layer)
  const caption='M'+(index+1)+' '+kinds[m.kind]+' '+n3(m.manual??m.model)+' m'+(m.manual==null?'':' (saha)')
  codes(100,'AcDbText',10,(a[0]+b[0])/2,20,(a[1]+b[1])/2+h*.25,30,0,40,h,1,caption,100,'AcDbText')
 }
 close();codes(0,'EOF')
 return concat(...chunks,s)
}


/* embedded-typeface */
/*
Copyright (c) 2003 by Bitstream, Inc. All Rights Reserved.
Copyright (c) 2006 by Tavmjong Bah. All Rights Reserved.
DejaVu changes are in public domain


Fonts are (c) Bitstream (see below). DejaVu changes are in public domain. Glyphs imported from Arev fonts are (c) Tavmjung Bah (see below)

Bitstream Vera Fonts Copyright
------------------------------

Copyright (c) 2003 by Bitstream, Inc. All Rights Reserved. Bitstream Vera is
a trademark of Bitstream, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of the fonts accompanying this license ("Fonts") and associated
documentation files (the "Font Software"), to reproduce and distribute the
Font Software, including without limitation the rights to use, copy, merge,
publish, distribute, and/or sell copies of the Font Software, and to permit
persons to whom the Font Software is furnished to do so, subject to the
following conditions:

The above copyright and trademark notices and this permission notice shall
be included in all copies of one or more of the Font Software typefaces.

The Font Software may be modified, altered, or added to, and in particular
the designs of glyphs or characters in the Fonts may be modified and
additional glyphs or characters may be added to the Fonts, only if the fonts
are renamed to names not containing either the words "Bitstream" or the word
"Vera".

This License becomes null and void to the extent applicable to Fonts or Font
Software that has been modified and is distributed under the "Bitstream
Vera" names.

The Font Software may be sold as part of a larger software package but no
copy of one or more of the Font Software typefaces may be sold by itself.

THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS
OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF COPYRIGHT, PATENT,
TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL BITSTREAM OR THE GNOME
FOUNDATION BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, INCLUDING
ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL DAMAGES,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF
THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER DEALINGS IN THE
FONT SOFTWARE.

Except as contained in this notice, the names of Gnome, the Gnome
Foundation, and Bitstream Inc., shall not be used in advertising or
otherwise to promote the sale, use or other dealings in this Font Software
without prior written authorization from the Gnome Foundation or Bitstream
Inc., respectively. For further information, contact: fonts at gnome dot
org. 

Arev Fonts Copyright
------------------------------

Copyright (c) 2006 by Tavmjong Bah. All Rights Reserved.

Permission is hereby granted, free of charge, to any person obtaining
a copy of the fonts accompanying this license ("Fonts") and
associated documentation files (the "Font Software"), to reproduce
and distribute the modifications to the Bitstream Vera Font Software,
including without limitation the rights to use, copy, merge, publish,
distribute, and/or sell copies of the Font Software, and to permit
persons to whom the Font Software is furnished to do so, subject to
the following conditions:

The above copyright and trademark notices and this permission notice
shall be included in all copies of one or more of the Font Software
typefaces.

The Font Software may be modified, altered, or added to, and in
particular the designs of glyphs or characters in the Fonts may be
modified and additional glyphs or characters may be added to the
Fonts, only if the fonts are renamed to names not containing either
the words "Tavmjong Bah" or the word "Arev".

This License becomes null and void to the extent applicable to Fonts
or Font Software that has been modified and is distributed under the 
"Tavmjong Bah Arev" names.

The Font Software may be sold as part of a larger software package but
no copy of one or more of the Font Software typefaces may be sold by
itself.

THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL
TAVMJONG BAH BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.

Except as contained in this notice, the name of Tavmjong Bah shall not
be used in advertising or otherwise to promote the sale, use or other
dealings in this Font Software without prior written authorization
from Tavmjong Bah. For further information, contact: tavmjong @ free
. fr.
*/
const font={"chars":[0,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101,102,103,104,105,106,107,108,109,110,111,112,113,114,115,116,117,118,119,120,121,122,123,124,125,126,160,161,162,163,164,165,166,167,168,169,170,171,172,173,174,175,176,177,178,179,180,181,182,183,184,185,186,187,188,189,190,191,192,193,194,195,196,197,198,199,200,201,202,203,204,205,206,207,208,209,210,211,212,213,214,215,216,217,218,219,220,221,222,223,224,225,226,227,228,229,230,231,232,233,234,235,236,237,238,239,240,241,242,243,244,245,246,247,248,249,250,251,252,253,254,255,286,287,304,305,350,351,8378,8211,8212,8226,8216,8217,8220,8221,8230,8594,8592,8722,8593,8595,10003,960,8710,8240,8730,8804,8805],"widths":[600,318,401,460,838,636,950,780,275,390,390,500,838,318,361,318,337,636,636,636,636,636,636,636,636,636,636,337,337,838,838,838,531,1000,684,686,698,770,632,575,775,752,295,295,656,557,863,748,787,603,787,695,635,611,732,684,989,685,611,685,390,337,390,838,500,500,613,635,550,635,615,352,635,634,278,278,579,278,974,634,612,635,635,411,521,392,634,592,818,592,592,525,636,337,636,838,318,401,636,636,636,636,337,500,500,1000,471,612,838,361,1000,500,500,838,401,401,500,636,636,318,500,401,471,612,969,969,969,531,684,684,684,684,684,684,974,698,632,632,632,632,295,295,295,295,775,748,787,787,787,787,787,838,787,732,732,732,732,611,605,630,613,613,613,613,613,613,982,550,615,615,615,615,278,278,278,278,612,634,612,612,612,612,612,838,612,634,634,634,634,592,635,592,775,635,295,278,635,521,636,500,1000,590,318,318,518,518,1000,838,838,838,838,838,838,602,669,1342,637,838,838],"bbox":[-1021,-463,1793,1232],"size":50920,"stream":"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"}
/* typeface-end */
const glyphs=new Map(font.chars.map((cp,k)=>[String.fromCodePoint(cp),k]))
const code=c=>glyphs.get(c)??glyphs.get('?')
const width=(s,mm)=>Array.from(String(s)).reduce((a,c)=>a+font.widths[code(c)],0)*mm/1000
const fit=(s,w,mm)=>{
 let out=clean(s)
 if(width(out,mm)<=w)return out
 let result='',used=width('…',mm)
 for(const c of out){
  const delta=font.widths[code(c)]*mm/1000
  if(used+delta>w)break
  result+=c;used+=delta
 }
 return result+'…'
}
const swatches={ink:'#163639',sea:'#007264',thin:'#adc4be',paper:'#ffffff',light:'#eaf4f1',war:'#954813',warm:'#fff0df',text:'#496369'}
const sizes={A4:[210,297],A3:[297,420],A2:[420,594],A1:[594,841],A0:[841,1189]}
function sheet(p,includeTable=true){
 if(!safeKey(sizes,p.paper))error('A0 ile A4 arasında bir kâğıt boyutu seç.')
 if(p.measurements.length>1800)error('Bir paftada en çok 1800 ölçü işlenebilir. Ölçüleri ayır veya CSV seç.')
 if(p.scale<1||p.scale>5000)error('Ölçek paydası 1 ile 5000 arasında olmalı.')
 const page=sizes[p.paper].slice()
 if(p.orientation==='landscape')page.reverse()
 const [w,h]=page,g=projected(p),k=1000/p.scale
 const left=16,right=w-16,top=40,bottom=h-43,xSpan=right-left-10,ySpan=bottom-top-10
 const dx=g.hi[0]-g.lo[0],dy=g.hi[1]-g.lo[1]
 if(dx*k>xSpan+.00001||dy*k>ySpan+.00001){
  const cap=Math.ceil(Math.max(dx*1000/xSpan,dy*1000/ySpan))
  error('Çizim '+p.paper+' kâğıdına 1/'+p.scale+' ölçeğinde sığmıyor. Daha büyük kâğıt veya en az 1/'+cap+' seç.')
 }
 const loc=([x,y])=>[(left+right)/2+k*(x-(g.lo[0]+g.hi[0])/2),(top+bottom)/2-k*(y-(g.lo[1]+g.hi[1])/2)]
 const sourceNames={example:'Örnek',manual:'Elle giriş'}
 const pages=[],words=[...new Set(p.scans.map(s=>safeKey(sourceNames,s.source)?sourceNames[s.source]:s.source).filter(Boolean))]
 const capacity=Math.floor((h-83)/9.5),n=includeTable?Math.ceil(p.measurements.length/capacity):0
 let list
 const label=(x,y,size,s,color='ink',max=Infinity)=>list.push(['T',x,y,size,fit(s,max,size),color])
 const line=(a,b,width,col='ink')=>list.push(['L',...a,...b,width,col])
 const box=(x,y,b,H,col)=>list.push(['R',x,y,b,H,col])
 function head(index){
  list=[];pages.push(list)
  const state=p.status==='Kısmi'?'war':'sea'
  box(12,12,2.4,16,'sea')
  label(18,16,3.2,'EŞİK   /   '+(index?'ÖLÇÜ DEFTERİ':'RÖLÖVE')+'     •     '+p.paper+'     /     '+(index+1)+'-'+(n+1),'sea',w-95)
  label(18,25.5,6.2,p.name,'ink',w-86)
  box(w-62,12,50,9,state==='war'?'warm':'light')
  label(w-59,18,3.2,p.status+'   /   v'+p.version,state,44)
  label(w-61,26,3.2,p.date,'text',48)
  line([12,32],[w-12,32],.25,'thin')
  line([12,h-28],[w-12,h-28],.25,'thin')
  label(12,h-21,3.1,'Kaynak  '+(words.join(' + ')||'Yerel kayıt')+'    /    '+p.scans.length+' parça    /    '+p.measurements.length+' ölçü','text',w-24)
  label(12,h-14,3,coords+'    /    Birim m    /    '+(p.north==null?'Kuzey tanımsız':'Kuzey '+n3(p.north)+'°')+'    /    '+(state==='war'?'Eksik alan olabilir':'Kapsam onaylı'),'text',w-24)
 }
 head(0)
 const description=views[p.view]+'   /   1/'+p.scale+'   /   %100 boyutta yazdır'
 label(12,38,3.4,description,'ink',w-24)
 for(const [a,b] of g.lines)line(loc(a),loc(b),.29,'ink')
 const occupied=[],marks=[]
 const gridWidth=Math.ceil(w)+1,grid=new Uint8Array(gridWidth*(Math.ceil(h)+1))
 function trace(a,b){
  const count=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])))
  for(let k=0;k<=count;k++){
   const x=Math.round(a[0]+(b[0]-a[0])*k/count),y=Math.round(a[1]+(b[1]-a[1])*k/count)
   grid[x+y*gridWidth]=1
  }
 }
 if(g.lines.length<8000)for(const [a,b] of g.lines)trace(loc(a),loc(b))
 for(const [A,B,i,m] of g.marks){
  const a=loc(A),b=loc(B),ink=m.manual==null?'sea':'war',id='M'+(i+1)
  line(a,b,.42,ink)
  for(const [x,y] of [a,b])box(x-.65,y-.65,1.3,1.3,ink)
  marks.push({a,b,ink,id,m})
  trace(a,b)
 }
 // Değer ve kaynak renkleri alttaki geometriye karışmasın.
 let hidden=0
 for(const {a,b,ink,id,m} of marks){
  const xc=(a[0]+b[0])*.5,yc=(a[1]+b[1])*.5,wide=Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])
  const sign=(wide?yc<(top+bottom)/2:xc<(left+right)/2)?-1:1
  let best=null
  for(const text of [id+'   '+n3(m.manual??m.model)+' m',id]){
   const ww=width(text,3.05)+3.6
   for(const i of [0,8,16,24])for(const dr of [sign,-sign]){
    const cx=xc+(wide?0:dr*(i+3+ww/2)),cy=yc+(wide?dr*(i+6):0)
    const x=cx-ww/2,y=cy-3.2
    if(x<left-4||x+ww>right+4||y<top||y+6.4>bottom||occupied.some(r=>x<r[2]+1&&x+ww>r[0]-1&&y<r[3]+1&&y+6.4>r[1]-1))continue
    let score=i*.4+(text===id?14:0)+(dr!==sign?1:0)
    for(let r=Math.floor(y)-1;r<=Math.ceil(y+6.4)+1;r++){
     for(let n=Math.floor(x)-1;n<=Math.ceil(x+ww)+1;n++)score+=grid[r*gridWidth+n]
    }
    if(best===null||score<best.score)best={score,x,y,ww,cx,cy,text}
   }
   if(best&&best.score<14)break
  }
  if(!best){hidden++;continue}
  const {x,y,ww,cx,cy,text}=best
  occupied.push([x,y,x+ww,y+6.4])
  line([xc,yc],[cx,cy],.18,ink)
  box(x,y,ww,6.4,ink)
  label(x+1.8,y+4.35,3.05,text,'paper')
 }
 if(hidden)label(w-75,38,3,hidden+' çakışan etiket gizli','war',62)
 // Kontrol boyu gerçek kâğıt uzayında kalır.
 const control=[.005,.01,.02,.05,.1,.2,.25,.5,1,2,2.5,5,10,20,25,50,100,200,500].filter(v=>v*k<=Math.min(105,(w-24)*.56)).at(-1)
 const xx=12+control*k,yy=h-33
 line([12,yy],[xx,yy],.36,'sea')
 for(let j=0;j<6;j++)line([12+j/5*control*k,yy-1.65],[12+j/5*control*k,yy+1],.3,'sea')
 label(12,yy-3.1,3.1,'Kontrol boyu   '+String(control).replace('.',',')+' m   =   '+round(control*k,3).replace('.',',')+' mm','sea',w-24)
 label(w-76,yy-3.1,3,'Ölçü kodu ve özgün değer','text',62)
 box(w-76,yy-1.65,3,3,'sea');label(w-71,yy+1,3,'Model','text',19)
 box(w-49,yy-1.65,3,3,'war');label(w-44,yy+1,3,'Saha','text',19)
 const remaining=w-24-122,xx0=12
 for(let j=0;j<n;j++){
  head(j+1)
  label(12,39,3.3,'Saha değeri bağımsız saklanır. Fark = saha − model.','ink',w-24)
  const x=[xx0+2,xx0+18,xx0+18+remaining,xx0+42+remaining,xx0+65+remaining,xx0+88+remaining]
  const cellwidth=[15,remaining-2,23,22,22,w-15-x[5]]
  box(12,43,w-24,8,'ink')
  ;['Kod','Ölçü ve kaynak','Tür','Model (m)','Saha (m)','Fark (mm)'].forEach((s,i)=>label(x[i],48.3,3,s,'paper',cellwidth[i]))
  p.measurements.slice(j*capacity,(j+1)*capacity).forEach((m,row)=>{
   const at=51+row*9.5,color=m.manual==null?'text':'sea'
   if(row%2===0)box(12,at,w-24,9.5,'light')
   const fields=['M'+(j*capacity+row+1),[m.label||m.id,m.source].filter(Boolean).join(' · '),kinds[m.kind],n3(m.model),m.manual==null?'—':n3(m.manual),m.manual==null?'—':round((m.manual-m.model)*1000,2).replace('.',',')]
   fields.forEach((s,i)=>label(x[i],at+6.2,3.08,s,i<4?'ink':color,cellwidth[i]))
  })
 }
 return {w,h,pages}
}
const xml=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
function svg(p){
 const {w,h,pages}=sheet(p,false)
 let parts=['<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'mm" height="'+h+'mm" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Ölçekli rölöve paftası"><rect width="100%" height="100%" fill="white"/>']
 for(const [op,x,y,a,b,c,d] of pages[0]){
  if(op==='T')parts.push('<text x="'+x+'" y="'+y+'" font-size="'+a+'" font-family="DejaVu Sans,Arial,sans-serif" fill="'+swatches[c]+'">'+xml(b)+'</text>')
  if(op==='R')parts.push('<rect x="'+x+'" y="'+y+'" width="'+a+'" height="'+b+'" fill="'+swatches[c]+'"/>')
  if(op==='L')parts.push('<line x1="'+round(x)+'" y1="'+round(y)+'" x2="'+round(a)+'" y2="'+round(b)+'" stroke-width="'+c+'" stroke="'+swatches[d]+'"/>')
 }
 parts.push('</svg>')
 return parts.join('')
}
function pdf(p){
 const {w,h,pages}=sheet(p),mm=n=>round(n*72/25.4,5),obj=[]
 const put=o=>{obj.push(o);return obj.length}
 const stream=(data,more='')=>concat('<< /Length '+data.length+' '+more+' >>\nstream\n',data,'\nendstream')
 const hex=(k,n=2)=>k.toString(16).padStart(n,'0')
 const encode=s=>Array.from(s).map(ch=>hex(code(ch))).join('')
 const fontData=Uint8Array.from(atob(font.stream),ch=>ch.charCodeAt(0))
 const layer=put(stream(fontData,'/Length1 '+font.size+' /Filter /FlateDecode'))
 const name='/ESIKTR+DejaVuSans'
 const desc=put('<< /Type /FontDescriptor /FontName '+name+' /Flags 4 /FontBBox ['+font.bbox.join(' ')+'] /Ascent 760 /Descent -241 /CapHeight 760 /StemV 87 /ItalicAngle 0 /FontFile2 '+layer+' 0 R >>')
 let cmap='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /EsikTR def\n/CMapType 2 def\n1 begincodespacerange\n<00> <FF>\nendcodespacerange\n'
 for(let k=0;k<font.chars.length;k+=90){
  const group=font.chars.slice(k,k+90)
  cmap+=group.length+' beginbfchar\n'+group.map((c,i)=>'<'+hex(k+i)+'> <'+hex(c,4)+'>').join('\n')+'\nendbfchar\n'
 }
 cmap+='endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend'
 const unicode=put(stream(bytes(cmap)))
 const f=put('<< /Type /Font /Subtype /TrueType /BaseFont '+name+' /FirstChar 0 /LastChar '+(font.chars.length-1)+' /Widths ['+font.widths.join(' ')+'] /FontDescriptor '+desc+' 0 R /ToUnicode '+unicode+' 0 R >>')
 const index=put(null),kids=[]
 const rgb=Object.fromEntries(Object.entries(swatches).map(([k,c])=>[k,c.slice(1).match(/../g).map(x=>round(parseInt(x,16)/255,4)).join(' ')]))
 for(const page of pages){
  const cmds=['1 J 1 j']
  for(const [op,x,y,a,b,c,d] of page){
   const origin=mm(x)+' '+mm(h-y)
   if(op==='T')cmds.push(rgb[c]+' rg BT /E '+mm(a)+' Tf '+origin+' Td <'+encode(b)+'> Tj ET')
   else if(op==='R')cmds.push(rgb[c]+' rg '+origin+' '+mm(a)+' '+mm(-b)+' re f')
   else cmds.push(rgb[d]+' RG '+mm(c)+' w '+origin+' m '+mm(a)+' '+mm(h-b)+' l S')
  }
  const content=put(stream(bytes(cmds.join('\n'))))
  kids.push(put('<< /Type /Page /Parent '+index+' 0 R /Resources << /Font << /E '+f+' 0 R >> >> /MediaBox [0 0 '+mm(w)+' '+mm(h)+'] /Contents '+content+' 0 R >>'))
 }
 obj[index-1]='<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.map(i=>i+' 0 R').join(' ')+'] >>'
 const catalog=put('<< /Type /Catalog /Pages '+index+' 0 R /Lang (tr-TR) /ViewerPreferences << /PrintScaling /None >> >>')
 const header=concat('%PDF-1.7\n%',new Uint8Array([224,225,226,227,10]))
 const parts=[header],refs=['0000000000 65535 f \n']
 let offset=header.length
 obj.forEach((o,i)=>{
  refs.push(String(offset).padStart(10,'0')+' 00000 n \n')
  const block=concat((i+1)+' 0 obj\n',o,'\nendobj\n')
  parts.push(block);offset+=block.length
 })
 return concat(...parts,'xref\n0 '+refs.length+'\n'+refs.join('')+'trailer\n<< /Size '+refs.length+' /Root '+catalog+' 0 R >>\nstartxref\n'+offset+'\n%%EOF\n')
}
function make(format,project){
 if(typeof format!=='string'||!safeKey(info,format))error('Desteklenmeyen dosya türü.')
 const p=shape(project)
 const writers={csv,pdf,dxf,usdz,obj,stl,las,ply,svg:x=>bytes(svg(x)),json:x=>bytes(JSON.stringify(x))}
 const result=writers[format](p)
 if(!result.length)error('Boş dosya oluşturulmadı.')
 if(result.length>66000000)error('Dosya paylaşım sınırını aşıyor. Daha az parça seç.')
 return {name:'Esik.'+format,mime:mime[format]||'application/octet-stream',bytes:result,warnings:warnings(format,p)}
}
const api=Object.freeze({formats,info,warnings,make,preview:p=>svg(shape(p))})
root.EsikExport=api
if(typeof module==='object'&&module.exports)module.exports=api
})(globalThis);

