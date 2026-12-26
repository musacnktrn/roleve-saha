'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./lidar.js');
const {read} = globalThis.EsikImport;
const asObj = (value, options) => read(new TextEncoder().encode(value).buffer, 'Salon.OBJ', options);
const point = 'v 0 0 0\nv 3 0 0\nv 0 0 -4\n';
const triangle = point + 'f 1 2 3';
const expected = [[0,0,0],[3,0,0],[0,4,0]];

function pack(doc, bin) {
  const json = Buffer.from(JSON.stringify(doc));
  const padded = (json.length+3)&~3;
  const data = Buffer.alloc(20+padded+8+((bin.length+3)&~3));
  const write = (p,v) => data.writeUInt32LE(v,p);
  write(0,0x46546c67); write(4,2); write(8,data.length);
  write(12,padded); write(16,0x4e4f534a);
  data.fill(32,20,20+padded); json.copy(data,20);
  write(20+padded,data.length-28-padded); write(24+padded,0x004e4942);
  bin.copy(data,28+padded);
  return data.buffer;
}
// Konum ve indis dizilerinin her ikisinde de başlangıç boşluğu var.
// Konumların arasına kasıtlı olarak okunmaması gereken baytlar koyduk.
function fixture(edit=()=>{}, type=5123) {
  const size={5121:1,5123:2,5125:4}[type], bin=Buffer.alloc(64+4*size,0xff);
  const coords=[[0,0,0],[3,0,0],[0,0,-4]];
  coords.forEach((p,i)=>p.forEach((n,j)=>bin.writeFloatLE(n,12+16*i+4*j)));
  [0,1,2].forEach((n,i)=>bin.writeUIntLE(n,64+(i+1)*size,size));
  const doc={
    asset:{version:'2.0'}, buffers:[{byteLength:bin.length}],
    bufferViews:[
      {buffer:0,byteOffset:8,byteLength:48,byteStride:16},
      {buffer:0,byteOffset:64,byteLength:size*4}
    ],
    accessors:[
      {bufferView:0,byteOffset:4,componentType:5126,type:'VEC3',count:3},
      {bufferView:1,byteOffset:size,componentType:type,type:'SCALAR',count:3}
    ],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    nodes:[{mesh:0}], scenes:[{nodes:[0]}], scene:0
  };
  edit(doc,bin);
  return pack(doc,bin);
}
function glb(edit, type) {return read(fixture(edit,type),'salon.GLB');}
for (const type of [5121,5123,5125]) {
  test('GLB konum, ofset, adım ve indis tipi '+type,()=>{
    const result=glb(undefined,type);
    assert.deepEqual(result.vertices,expected);
    assert.deepEqual(result.faces,[[0,1,2]]);
    assert.deepEqual(result.meta,{format:'GLB',up:'y',scale:1,skippedFaces:0});
    assert.equal(Math.hypot(...result.vertices[1].map((n,i)=>n-result.vertices[2][i])),5);
  });
}
test('GLB varsayılan sahne, üst matris, alt ölçek, dönüş ve öteleme',()=>{
  const {vertices}=glb(d=>{
    d.scene=1;
    d.scenes.push({nodes:[1]});
    d.nodes.push({children:[2],matrix:[1,0,0,0,0,1,0,0,0,0,1,0,1,2,3,1]});
    d.nodes.push({mesh:0,translation:[2,0,-2],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2],scale:[2,1,1]});
  });
  const actual=[[3,-1,2],[3,5,2],[-1,-1,2]];
  assert.equal(vertices.length,3);
  vertices.forEach((v,i)=>v.forEach((n,j)=>assert.ok(Math.abs(n-actual[i][j])<1e-10)));
});
test('GLB aynı konumları paylaşan parçalar ve indissiz üçgen',()=>{
  const {vertices,faces}=glb(d=>d.meshes[0].primitives.push({attributes:{POSITION:0},mode:4}));
  assert.deepEqual(vertices,expected);
  assert.deepEqual(faces,[[0,1,2],[0,1,2]]);
});
test('GLB sahnesiz ağaç, ikinci örnek ve yansıma',()=>{
  const {vertices,faces}=glb(d=>{
    delete d.scene; delete d.scenes;
    d.nodes.push({mesh:0,scale:[-1,1,1],translation:[5,0,0]},{children:[0,1]});
  });
  assert.deepEqual(vertices.slice(3),[[5,0,0],[2,0,0],[5,4,0]]);
  assert.deepEqual(faces,[[0,1,2],[3,5,4]]);
});
test('GLB sınır dışı, yanlış tipli ve sonlu olmayan geometri engellenir',()=>{
  for (const edit of [
    d=>d.bufferViews[0].byteLength--,
    d=>d.bufferViews[0].byteStride=11,
    d=>d.accessors[0].byteOffset=3,
    d=>d.accessors[1].componentType=5126,
    d=>d.accessors[1].count=2,
    d=>d.accessors[1].count=Number.MAX_SAFE_INTEGER,
    d=>d.accessors[0].sparse={},
    d=>d.meshes[0].primitives[0].mode=0,
    d=>d.nodes[0].rotation=[0,0,0,0],
    d=>d.nodes[0].translation=[1,null,2],
    d=>d.nodes[0].matrix=[0],
    d=>d.nodes[0].mesh=12,
    d=>d.nodes[0].children=[0],
    (_,bin)=>bin.writeFloatLE(NaN,12),
    (_,bin)=>bin.writeUInt16LE(3,66)
  ]) assert.throws(()=>glb(edit),/GLB|koordinat/);
});
test('GLB bozuk başlık, boy ve içerik reddi',()=>{
  for (const offset of [0,4,8,12,16,20]) {
    const bytes=new Uint8Array(fixture());
    bytes[offset]^=1;
    assert.throws(()=>read(bytes,'salon.glb'),/GLB/);
  }
  assert.throws(()=>read(fixture().slice(0,-1),'salon.glb'),/GLB/);
});
test('Draco, Meshopt ve gömülü olmayan geometri reddi',()=>{
  assert.throws(()=>glb(d=>d.extensionsUsed=['KHR_draco_mesh_compression']),/Draco/);
  assert.throws(()=>glb(d=>d.bufferViews[0].extensions={EXT_meshopt_compression:{}}),/Meshopt/);
  assert.throws(()=>glb(d=>d.meshes[0].primitives[0].extensions={KHR_draco_mesh_compression:{}}),/Draco/);
  assert.throws(()=>glb(d=>d.buffers[0].uri='external.bin'),/Harici/);
});
test('Dış görsel ve malzeme bağlantılarını okumaz',()=>{
  const original=globalThis.fetch;
  let calls=0;
  globalThis.fetch=()=>{calls++;throw new Error('Ağ isteği');};
  try {
    assert.deepEqual(glb(d=>d.images=[{uri:'external.jpg'}]).vertices,expected);
    assert.deepEqual(asObj('mtllib external.mtl\n'+triangle).vertices,expected);
    assert.equal(calls,0);
  } finally {globalThis.fetch=original;}
});
test('OBJ metre, Y yukarı, negatif indis, yorumlar ve eğik çizgi biçimleri',()=>{
  const output=asObj(('\uFEFF'+point+'f -3/1 -2//2 -1/3/3 # salon\n').replace(/\n/g,'\r\n'));
  assert.deepEqual(output.vertices,expected);
  assert.deepEqual(output.faces,[[0,1,2]]);
  assert.deepEqual(output.meta,{format:'OBJ',up:'y',scale:1,skippedFaces:0});
});
test('OBJ santimetre ve Z yukarı seçilince kaynak boyutlar metreye döner',()=>{
  const output=asObj('v 0 0 0\rv 300 0 0\rv 0 4e2 0\rf 1 2 3',{scale:0.01,up:'z'});
  assert.deepEqual(output.vertices,expected);
  assert.deepEqual(output.meta,{format:'OBJ',up:'z',scale:0.01,skippedFaces:0});
});
test('OBJ içbükey çokgende üçgenlerin toplam yönlü alanı korunur',()=>{
  const vertices='v 0 0 0\nv 3 0 0\nv 3 2 0\nv 1 0.5 0\nv 0 2 0\n';
  for (const [f,sign] of [['f 1 2 3 4 5 1',1],['f -1 -2 -3 -4 -5',-1]]) {
    const out=asObj(vertices+f,{up:'z'});
    const areas=out.faces.map(face=>{
      const [a,b,c]=face.map(i=>out.vertices[i]);
      return ((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;
    });
    assert.equal(areas.length,3);
    assert.ok(areas.every(n=>n*sign>0));
    assert.equal(areas.reduce((a,b)=>a+b),sign*3.75);
  }
});
test('Sıfır alanlı yüz atlanır, bütünüyle yüzsüz model reddedilir',()=>{
  assert.equal(asObj(triangle+'\nf 1 1 3').meta.skippedFaces,1);
  assert.throws(()=>asObj(point),/üçgen/);
  assert.throws(()=>glb((_,bin)=>bin.writeUInt16LE(2,66)),/üçgen/);
});
test('OBJ eksik geometri, hatalı indis, ölçek, eksen, bilinmeyen dosya ve kodlama reddi',()=>{
  for (const f of ['f 0 1 2','f 1 2 4','f 1 2 -4','f 1 2','f 1 2.2 3','f 1 2 x']) {
    assert.throws(()=>asObj(point+f),/satır 4/);
  }
  assert.throws(()=>asObj(triangle.replace('v 3','v NaN')),/satır 2/);
  for (const options of [{scale:Infinity},{scale:0},{scale:-1},{up:'x'}]) assert.throws(()=>asObj(triangle,options),/OBJ/);
  assert.throws(()=>read(fixture(),'salon.zip'),/\.obj/);
  assert.throws(()=>read(new ArrayBuffer(0),'salon.obj'),/boş/);
  assert.throws(()=>read(Uint8Array.of(255),'salon.obj'),/UTF-8/);
});
test('80 MB üst sınırı veri okunmadan uygulanır',()=>{
  assert.throws(()=>read(new ArrayBuffer(80*1024*1024+1),'salon.glb'),/80 MB/);
});
test('180.000 yüz ve 250.000 köşe dahil, fazlası reddedilir',()=>{
  const full=point+'v 0 0 0\n'.repeat(249997)+'f 1 2 3\n'.repeat(180000);
  const out=asObj(full);
  assert.equal(out.faces.length,180000);
  assert.equal(out.vertices.length,250000);
  assert.throws(()=>asObj(point+'f 1 1 1\n'.repeat(180001)),/180.000/);
  assert.throws(()=>asObj('v 0 0 0\n'.repeat(250001)),/250.000/);
});
test('OBJ alanı sıfır olmayan çapraz dörtgen ölçüye alınmaz',()=>{
  assert.throws(()=>asObj('v 0 0 0\nv 2 2 0\nv 0 2 0\nv 3 0 0\nf 1 2 3 4'),/satır 5/);
});
