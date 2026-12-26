/* Eşik · Yerel tarama aktarımı. Yalnızca geometri, metre ve Z yukarı. */
;(function (global) {
  'use strict';

  const MAX_BYTES = 80 * 1024 * 1024;
  const MAX_VERTICES = 250000, MAX_FACES = 180000;
  const fail = message => { throw new Error(message); };
  const invalid = () => fail('GLB geometrisi bozuk veya eksik. Taramayı yeniden dışa aktarın.');
  const compression = () => fail('Sıkıştırılmış GLB açılamıyor. Draco ve Meshopt kapalı GLB veya OBJ seçin.');
  const large = () => fail('En fazla 250.000 köşe ve 180.000 üçgen açılabilir. Modeli sadeleştirin veya oda oda aktarın.');
  const integer = n => Number.isSafeInteger(n) && n >= 0;
  const object = obj => obj !== null && typeof obj === 'object' && !Array.isArray(obj);
  function decode(bytes) {
    try { return new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
    catch { fail('Dosya metni okunamadı. UTF-8 OBJ veya ikili GLB seçin.'); }
  }

  function model(format, up, scale) {
    const vertices = [], faces = [], meta = {format, up, scale, skippedFaces:0};
    if ((up !== 'y' && up !== 'z') || !Number.isFinite(scale) || scale <= 0)
      fail('OBJ için Y veya Z düşey eksenini ve pozitif metre katsayısını seçin.');
    function vertex(x,y,z) {
      if (vertices.length >= MAX_VERTICES) large();
      const p = up === 'y' ? [x*scale,-z*scale,y*scale] : [x*scale,y*scale,z*scale];
      for (let i=0; i<3; i++) {
        if (!Number.isFinite(p[i]) || Math.abs(p[i]) > 1e8)
          fail('Geçersiz koordinat. Dosyayı ve ölçü birimini kontrol edin.');
        if (p[i] === 0) p[i] = 0; // -0 değerini kaldır.
      }
      vertices.push(p);
    }
    function roomFor(count) {
      if (faces.length + meta.skippedFaces + count > MAX_FACES) large();
    }
    function triangle(i,j,k) {
      const a=vertices[i], b=vertices[j], c=vertices[k];
      const u=b[0]-a[0], v=b[1]-a[1], w=b[2]-a[2];
      const x=c[0]-a[0], y=c[1]-a[1], z=c[2]-a[2];
      if (Math.hypot(v*z-w*y,w*x-u*z,u*y-v*x) < 1e-14) meta.skippedFaces++;
      else faces.push([i,j,k]);
    }
    function finish() {
      if (!faces.length) fail('Ölçülebilir üçgen bulunamadı. Nokta bulutu yerine yüzeyli bir model aktarın.');
      return {vertices, faces, meta};
    }
    return {vertex, vertices, triangle, roomFor, finish};
  }

  // glTF matrisleri sütun öncelikli. Yerel dönüşüm sırası ölçek, dönüş, öteleme.
  const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  function multiply(a,b) {
    const out = new Array(16).fill(0);
    for (let c=0;c<16;c+=4) for (let r=0;r<4;r++)
      for (let k=0;k<4;k++) out[c+r] += a[4*k+r]*b[c+k];
    if (!out.every(Number.isFinite)) invalid();
    return out;
  }
  function vector(values, length) {
    if (!Array.isArray(values) || values.length !== length || !values.every(Number.isFinite)) invalid();
    return values;
  }
  function transform({matrix, translation, rotation, scale}) {
    if (matrix !== undefined) {
      vector(matrix,16);
      if ([translation,rotation,scale].some(v=>v!==undefined) ||
          matrix[3] || matrix[7] || matrix[11] || matrix[15] !== 1) invalid();
      return matrix;
    }
    const [tx,ty,tz] = vector(translation === undefined ? [0,0,0] : translation,3);
    const [a,b,c] = vector(scale === undefined ? [1,1,1] : scale,3);
    const q = vector(rotation === undefined ? [0,0,0,1] : rotation,4);
    const norm = Math.hypot(...q);
    if (Math.abs(norm-1) > 0.001) invalid();
    const [x,y,z,w] = q.map(n => n/norm);
    return [
      a*(1-2*y*y-2*z*z), a*2*(x*y+z*w), a*2*(x*z-y*w), 0,
      b*2*(x*y-z*w), b*(1-2*x*x-2*z*z), b*2*(y*z+x*w), 0,
      c*2*(x*z+y*w), c*2*(y*z-x*w), c*(1-2*x*x-2*y*y), 0,
      tx, ty, tz, 1
    ];
  }
  function mirrored(m) {
    return m[0]*(m[5]*m[10]-m[6]*m[9])-m[4]*(m[1]*m[10]-m[2]*m[9])
         + m[8]*(m[1]*m[6]-m[2]*m[5]) < 0;
  }
  function at(list,index) {
    if (!Array.isArray(list) || !integer(index) || !object(list[index])) invalid();
    return list[index];
  }

  function glb(bytes) {
    const dv = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
    const u32 = pos => dv.getUint32(pos,true);
    if (bytes.length < 28 || u32(0)!==0x46546c67 || u32(4)!==2)
      fail('Geçerli bir GLB 2.0 dosyası seçin.');
    if (u32(8)!==bytes.length || u32(16)!==0x4e4f534a || u32(12)%4 || u32(12)>bytes.length-20) invalid();
    if (u32(12)>8*1024*1024) fail('GLB sahne bilgisi çok büyük. Modeli sadeleştirin.');
    const end = 20+u32(12), text = decode(bytes.subarray(20,end));
    let doc;
    try { doc = JSON.parse(text); } catch { invalid(); }
    if (!object(doc) || doc.asset?.version!=='2.0') invalid();
    for (const values of [doc.extensionsUsed,doc.extensionsRequired]) {
      if (values===undefined) continue;
      if (!Array.isArray(values) || !values.every(v=>typeof v==='string')) invalid();
      if (values.some(v=>/draco|meshopt/i.test(v))) compression();
    }
    if (doc.extensionsRequired?.some(v=>!/^KHR_(materials_|texture_|lights_)/.test(v)))
      fail('GLB ek bir kod çözücü gerektiriyor. Standart üçgenli GLB veya OBJ aktarın.');
    const buffer = at(doc.buffers,0);
    if (doc.buffers.length!==1 || buffer.uri!==undefined)
      fail('Tüm geometriyi tek GLB dosyasına gömerek aktarın. Harici dosyalar okunmaz.');
    if (end+8>bytes.length || u32(end+4)!==0x004e4942 || !integer(buffer.byteLength) ||
        u32(end)!==Math.ceil(buffer.byteLength/4)*4 || end+8+u32(end)>bytes.length) invalid();
    for (let p=end+8+u32(end); p<bytes.length; p+=8+u32(p)) {
      if (p+8>bytes.length || u32(p)%4 || p+8+u32(p)>bytes.length ||
          [0x4e4f534a,0x004e4942].includes(u32(p+4))) invalid();
    }
    function accessor(id,position) {
      const a=at(doc.accessors,id), v=at(doc.bufferViews,a.bufferView);
      if (v.extensions?.EXT_meshopt_compression || v.extensions?.KHR_meshopt_compression) compression();
      if (a.sparse!==undefined || a.normalized || (position ?
          a.type!=='VEC3' || a.componentType!==5126 :
          a.type!=='SCALAR' || ![5121,5123,5125].includes(a.componentType)))
        fail('Desteklenmeyen GLB veri düzeni. Standart üçgenli GLB veya OBJ seçin.');
      const unit = a.componentType===5121 ? 1 : a.componentType===5123 ? 2 : 4;
      const size = position ? 12 : unit;
      const start = v.byteOffset===undefined ? 0 : v.byteOffset;
      const offset = a.byteOffset===undefined ? 0 : a.byteOffset;
      const stride = v.byteStride===undefined ? size : v.byteStride;
      if (v.buffer!==0 || !integer(a.count) || !a.count || !integer(start) || !integer(offset) ||
          start%unit || offset%unit || !integer(v.byteLength) || start+v.byteLength>buffer.byteLength ||
          !integer(stride) || stride<size || stride>252 || (v.byteStride!==undefined && stride%4) ||
          offset+stride*(a.count-1)+size>v.byteLength) invalid();
      const base=end+8+start+offset;
      return {count:a.count, address:i=>base+i*stride, index(i) {
        const pos=base+i*stride;
        return unit===1 ? dv.getUint8(pos) : unit===2 ? dv.getUint16(pos,true) : u32(pos);
      }};
    }
    const out=model('GLB','y',1);
    function addMesh(id,m) {
      const mesh=at(doc.meshes,id), positions = new Map(), flip=mirrored(m);
      if (!Array.isArray(mesh.primitives) || !mesh.primitives.length) invalid();
      for (const prim of mesh.primitives) {
        if (!object(prim)) invalid();
        if (prim.extensions?.KHR_draco_mesh_compression) compression();
        if (prim.targets!==undefined || (prim.mode!==undefined && prim.mode!==4))
          fail('GLB içinde yalnız sabit üçgen yüzeyler desteklenir. Üçgenli model aktarın.');
        const key=prim.attributes?.POSITION, a=accessor(key,true);
        const indices=prim.indices===undefined ? null : accessor(prim.indices,false);
        const count=indices ? indices.count : a.count;
        if (count%3) invalid();
        out.roomFor(count/3);
        if (!positions.has(key)) {
          if (out.vertices.length+a.count>MAX_VERTICES) large();
          positions.set(key,out.vertices.length);
          for (let i=0;i<a.count;i++) {
            const p=a.address(i), x=dv.getFloat32(p,true), y=dv.getFloat32(p+4,true), z=dv.getFloat32(p+8,true);
            out.vertex(m[0]*x+m[4]*y+m[8]*z+m[12], m[1]*x+m[5]*y+m[9]*z+m[13],
                       m[2]*x+m[6]*y+m[10]*z+m[14]);
          }
        }
        const first=positions.get(key);
        const local=i=>{
          const index=indices ? indices.index(i) : i;
          if (index>=a.count) invalid();
          return first+index;
        };
        for (let i=0;i<count;i+=3) out.triangle(local(i),local(i+(flip?2:1)),local(i+(flip?1:2)));
      }
    }
    const seen=new Set();
    function visit(id,parent,depth) {
      if (depth>128 || seen.has(id)) fail('GLB sahnesinde döngü, yinelenen düğüm veya aşırı derinlik var.');
      seen.add(id);
      const node=at(doc.nodes,id);
      if (node.skin!==undefined || node.extensions?.EXT_mesh_gpu_instancing)
        fail('Sabit yüzeyler içeren bir GLB dosyası aktarın.');
      const world=multiply(parent,transform(node));
      if (node.mesh!==undefined) addMesh(node.mesh,world);
      if (node.children!==undefined) {
        if (!Array.isArray(node.children)) invalid();
        for (const child of node.children) visit(child,world,depth+1);
      }
    }
    if (doc.scenes!==undefined || doc.scene!==undefined) {
      const scene=at(doc.scenes,doc.scene===undefined ? 0 : doc.scene);
      if (!Array.isArray(scene.nodes)) invalid();
      for (const id of scene.nodes) visit(id,identity,0);
    } else if (doc.nodes!==undefined) {
      if (!Array.isArray(doc.nodes)) invalid();
      const children=new Set();
      for (const n of doc.nodes) {
        if (!object(n) || (n.children!==undefined && !Array.isArray(n.children))) invalid();
        for (const i of n.children || []) children.add(i);
      }
      doc.nodes.forEach((_,i)=>{ if (!children.has(i)) visit(i,identity,0); });
      if (seen.size!==doc.nodes.length) invalid();
    } else {
      if (!Array.isArray(doc.meshes)) invalid();
      doc.meshes.forEach((_,i)=>addMesh(i,identity));
    }
    return out.finish();
  }

  const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/;
  const reference = /^([+-]?\d+)(?:\/(?:[+-]?\d+|(?:[+-]?\d+)?\/[+-]?\d+))?$/;
  function obj(bytes,{up='y',scale=1}) {
    const text=decode(bytes), out=model('OBJ',up,scale);
    let lineNo=0, work=0;
    const badLine=()=>fail('OBJ satır '+lineNo+' okunamadı. Köşe ve yüz tanımlarını kontrol edin.');
    // Büyük normal bileşeni boyunca izdüşüm, ardından içbükey yüzler için kulak kesme.
    function polygon(ids) {
      if (ids.length<3) badLine();
      out.roomFor(ids.length-2);
      if (ids.length===3) return out.triangle(...ids);
      if (ids.length>512 || (work+=ids.length**2)>10000000)
        fail('OBJ çok karmaşık. Yüzleri üçgenlere bölerek yeniden aktarın.');
      const pts=ids.map(i=>out.vertices[i]), n=[0,0,0];
      for (let i=0;i<pts.length;i++) {
        const a=pts[i], b=pts[(i+1)%pts.length];
        n[0]+=(a[1]-b[1])*(a[2]+b[2]);
        n[1]+=(a[2]-b[2])*(a[0]+b[0]);
        n[2]+=(a[0]-b[0])*(a[1]+b[1]);
      }
      const axis=n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
      if (!n[axis]) badLine();
      const x=(axis+1)%3, y=(axis+2)%3, sign=Math.sign(n[axis]);
      const turn=(a,b,c)=>sign*((b[x]-a[x])*(c[y]-a[y])-(b[y]-a[y])*(c[x]-a[x]));
      // Kesişen kenarlar birden çok örtüşen üçgen üreterek ölçüyü bozabilir.
      if (new Set(ids).size!==ids.length) badLine();
      const opposite=(a,b)=>(a<0 && b>0) || (a>0 && b<0);
      for (let i=0;i<pts.length;i++) for (let j=i+2;j<pts.length;j++) {
        if (!i && j===pts.length-1) continue;
        const a=pts[i], b=pts[i+1], c=pts[j], d=pts[(j+1)%pts.length];
        if (opposite(turn(a,b,c),turn(a,b,d)) && opposite(turn(c,d,a),turn(c,d,b))) badLine();
      }
      while (ids.length>3) {
        const len=ids.length;
        let found=false;
        for (let j=0;j<len;j++) {
          const i=(j+len-1)%len, k=(j+1)%len;
          const a=pts[i], b=pts[j], c=pts[k];
          if (turn(a,b,c)<=0) continue;
          if (pts.some((q,t)=>t!==i && t!==j && t!==k &&
             turn(a,b,q)>=0 && turn(b,c,q)>=0 && turn(c,a,q)>=0)) continue;
          out.triangle(ids[i],ids[j],ids[k]);
          pts.splice(j,1);
          ids.splice(j,1);
          found=true;
          break;
        }
        if (!found) badLine();
      }
      if (turn(...pts)<0) badLine();
      out.triangle(...ids);
    }
    // Satırları tek tek işle. Büyük taramaların tüm satırlarını bellekte çoğaltma.
    const newline=/\r\n?|\n/g;
    for (let start=0;start<text.length;) {
      const match=newline.exec(text);
      const end=match ? match.index : text.length;
      lineNo++;
      if (end-start>65536) fail('OBJ satırı çok uzun. Üçgenli model seçin.');
      const line=text.slice(start,end).replace(/#.*/,'').trim();
      start=match ? newline.lastIndex : text.length;
      if (!/^[vf](?:\s|$)/.test(line)) continue; // Doku, normal, malzeme ve dış yollar kullanılmaz.
      const fields=line.split(/\s+/);
      if (fields[0]==='v') {
        if (fields.length<4 || !fields.slice(1,4).every(s=>decimal.test(s))) badLine();
        out.vertex(+fields[1],+fields[2],+fields[3]);
      } else {
        const ids=[];
        for (let i=1;i<fields.length;i++) {
          const parsed=reference.exec(fields[i]);
          if (!parsed) badLine();
          const n=Number(parsed[1]), index=n<0 ? out.vertices.length+n : n-1;
          if (!integer(index) || index>=out.vertices.length) badLine();
          ids.push(index);
        }
        if (ids.length>3 && ids[0]===ids[ids.length-1]) ids.pop();
        polygon(ids);
      }
    }
    return out.finish();
  }

  function read(arrayBuffer,filename,options={}) {
    if (!(arrayBuffer instanceof ArrayBuffer || ArrayBuffer.isView(arrayBuffer)) || !arrayBuffer.byteLength)
      fail('Dosya boş veya okunamadı.');
    if (arrayBuffer.byteLength>MAX_BYTES) fail('Dosya 80 MB sınırını aşıyor. Dokusuz veya sadeleştirilmiş model seçin.');
    const bytes=ArrayBuffer.isView(arrayBuffer)
      ? new Uint8Array(arrayBuffer.buffer,arrayBuffer.byteOffset,arrayBuffer.byteLength)
      : new Uint8Array(arrayBuffer);
    if (/\.glb$/i.test(filename)) return glb(bytes);
    if (/\.obj$/i.test(filename)) return obj(bytes,options || {});
    fail('Yalnızca .glb veya .obj dosyaları açılabilir.');
  }
  global.EsikImport=Object.freeze({read});
})(globalThis);
