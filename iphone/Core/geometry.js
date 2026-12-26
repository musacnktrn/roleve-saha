/* Eşik · ölçü ve hizalama. X ve Y yatay, Z yukarı, metre. [codex] */
;(function (global) {
  'use strict';
  const EPS = 1e-9;
  const finite = Number.isFinite;
  const array = Array.isArray;
  const fail = message => { throw new Error(message); };
  const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
  const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
  const mul = (a,t) => [a[0]*t, a[1]*t, a[2]*t];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const norm = a => Math.hypot(a[0],a[1],a[2]);
  const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const centre = ps => mul(ps.reduce(add,[0,0,0]),1/ps.length);
  const positive = t => finite(t) && t>0;
  const count = (a,lo,hi,msg) => {
    if (!array(a) || a.length<lo || a.length>hi) fail(msg);
  };
  function vector(p,n=3,limit=1e8) {
    count(p,n,n,'Koordinat veya matris boyutu geçersiz.');
    for (let i=0;i<n;i++) if (!finite(p[i]) || Math.abs(p[i])>limit) fail('Geçersiz sayı veya koordinat.');
    return p;
  }
  function normalized(p) {
    const length=norm(vector(p));
    if (length<EPS) fail('Yön vektörü sıfır olamaz.');
    return mul(p,1/length);
  }
  function mesh(v,f) {
    count(v,0,500000,'Nokta listesi eksik veya çok büyük.');
    count(f,0,800000,'Üçgen listesi eksik veya çok büyük.');
    for (const p of v) vector(p);
    for (const tri of f) {
      count(tri,3,3,'Üçgen üç indis gerektirir.');
      const [i,j,k]=tri;
      for (const n of tri) if (!Number.isSafeInteger(n) || n<0 || n>=v.length) fail('Ağda olmayan noktaya başvuru.');
      if (i===j || i===k || j===k || norm(cross(sub(v[j],v[i]),sub(v[k],v[i])))<1e-14)
        fail('Sıfır alanlı üçgen.');
    }
  }
  function validText(s) {
    return typeof s==='string' && s.trim().length>0 && s.length<=512;
  }
  const types = new Set(['wall','door','window','floor','opening','ceiling','object','detail','stairs']);
  function validate(scan) {
    if (!scan || !validText(scan.id) || !validText(scan.name)) fail('Tarama kimliği ve adı gerekli.');
    if (!['inside','outside'].includes(scan.kind)) fail('İç veya dış tarama seçin.');
    if (!Number.isSafeInteger(scan.level)) fail('Kat numarası tam sayı olmalı.');
    if (!['ARKit','RoomPlan','manual','example','GLB','OBJ'].includes(scan.source)) fail('Kayıt kaynağı bilinmiyor.');
    mesh(scan.vertices,scan.faces);
    count(scan.elements,0,100000,'Eleman listesi eksik veya çok büyük.');
    if (!scan.vertices.length && !scan.elements.length) fail('Taramada nokta bulunamadı.');
    const ids=new Set();
    let total=0;
    for (const e of scan.elements) {
      if (!e || !types.has(e.kind) || !validText(e.id) || ids.has(e.id)) fail('Öğe türünü ve benzersiz kimliğini kontrol edin.');
      ids.add(e.id);
      count(e.points,1,100000,'Öğe köşeleri geçersiz.');
      if ((total+=e.points.length)>1000000) fail('Öğe sayısını azaltın.');
      for (const pt of e.points) vector(pt);
    }
    let budget=100000;
    function jsonValue(v,depth) {
      if (depth>16 || --budget<0) fail('Ek veri fazla büyük.');
      if (v===null || typeof v==='string' || typeof v==='boolean' || finite(v)) return;
      if (typeof v!=='object') fail('Kaydın ek verisi geçersiz.');
      for (const key of Object.keys(v)) jsonValue(v[key],depth+1);
    }
    if ('meta' in scan) {
      if (!scan.meta || array(scan.meta) || typeof scan.meta!=='object') fail('Ek veri nesnesi geçersiz.');
      jsonValue(scan.meta,0);
    }
    return true;
  }
  function measure(a,b) {
    const [dx,dy,dz]=sub(vector(b),vector(a));
    const horizontal=Math.hypot(dx,dy);
    return {length:Math.hypot(horizontal,dz),horizontal,dx,dy,dz,slope:horizontal>EPS?dz/horizontal:null};
  }
  function checkMatrix(m) {
    vector(m,16,1e9);
    if (m[12]!==0 || m[13]!==0 || m[14]!==0 || m[15]!==1) fail('Geçersiz dönüşüm son satırı.');
    const r=[m.slice(0,3),m.slice(4,7),m.slice(8,11)];
    if (r.some(row=>Math.abs(norm(row)-1)>1e-6) || Math.abs(dot(r[0],r[1]))>1e-6 ||
        dist(cross(r[0],r[1]),r[2])>1e-6) fail('Ölçek, kayma veya yansıma içeren dönüşüm reddedildi.');
  }
  function apply(p,m) {
    const [x,y,z]=p;
    return [m[0]*x+m[1]*y+m[2]*z+m[3],m[4]*x+m[5]*y+m[6]*z+m[7],m[8]*x+m[9]*y+m[10]*z+m[11]];
  }
  function transform(p,m) {
    checkMatrix(m);
    return vector(apply(vector(p),m));
  }
  function transformScan(scan,m) {
    validate(scan); checkMatrix(m);
    const mapped=p=>vector(apply(p,m));
    return {...scan,vertices:scan.vertices.map(mapped),faces:scan.faces.map(t=>t.slice()),
      elements:scan.elements.map(e=>({...e,points:e.points.map(mapped)})),
      meta:JSON.parse(JSON.stringify(scan.meta||{}))};
  }

  // A symmetric 4 by 4 eigensystem. Jacobi handles half turns and rank-two targets.
  function rotation(h) {
    const [[a,b,c],[d,e,f],[g,j,k]]=h;
    const n=[[a+e+k,f-j,g-c,b-d],[f-j,a-e-k,b+d,g+c],[g-c,b+d,e-a-k,f+j],[b-d,g+c,f+j,k-a-e]];
    const u=Array.from({length:4},(_,i)=>[0,1,2,3].map(t=>Number(i===t)));
    const scale=Math.max(...n.flat().map(Math.abs));
    if (scale<1e-14) fail('Hedeflerden yön hesaplanamadı.');
    for (let step=0;step<80;step++) {
      let p=0,q=1,big=0;
      for (let i=0;i<4;i++) for (let t=i+1;t<4;t++)
        if (Math.abs(n[i][t])>big) {p=i;q=t;big=Math.abs(n[i][t]);}
      if (big<=scale*1e-14) break;
      const angle=.5*Math.atan2(2*n[p][q],n[q][q]-n[p][p]),cs=Math.cos(angle),sn=Math.sin(angle);
      const pp=n[p][p],qq=n[q][q],pq=n[p][q];
      for (let i=0;i<4;i++) {
        if (i!==p && i!==q) {
          const ip=n[i][p],iq=n[i][q];
          n[p][i]=n[i][p]=cs*ip-sn*iq;
          n[q][i]=n[i][q]=sn*ip+cs*iq;
        }
        const up=u[i][p],uq=u[i][q];
        u[i][p]=cs*up-sn*uq; u[i][q]=sn*up+cs*uq;
      }
      n[p][p]=cs*cs*pp-2*sn*cs*pq+sn*sn*qq;
      n[q][q]=sn*sn*pp+2*sn*cs*pq+cs*cs*qq;
      n[p][q]=n[q][p]=0;
    }
    const col=[0,1,2,3].sort((p,q)=>n[q][q]-n[p][p]);
    if (n[col[0]][col[0]]-n[col[1]][col[1]]<1e-11*scale) fail('Tek bir güvenilir yön bulunamadı.');
    const [w,x,y,z]=u.map(r=>r[col[0]]);
    return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),0,
      2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),0,
      2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y),0,0,0,0,1];
  }
  function nonCollinear(pts) {
    const data=pts.slice(0,-1),base=data[0];
    let long=[0,0,0],width=0;
    for (let i=0;i<pts.length;i++) {
      vector(pts[i]);
      for (let j=0;j<i;j++) if (dist(pts[i],pts[j])<1e-6) fail('Aynı hedef veya kontrol noktası birden fazla kullanılamaz.');
    }
    for (const p of data) if (dist(p,base)>norm(long)) long=sub(p,base);
    for (const p of data) width=Math.max(width,norm(cross(long,sub(p,base)))/norm(long));
    if (width<Math.max(1e-6,norm(long)*1e-4)) fail('En az üç hedef aynı doğru dışında olmalı.');
  }
  // A reflection of targets with 3D support cannot be accepted even with a permissive length tolerance.
  // A completely planar target set does not determine which side of its plane is outside.
  function parity(moving,fixed) {
    const p=centre(moving),q=centre(fixed);
    const h=[[0,0,0],[0,0,0],[0,0,0]];
    for (let i=0;i<moving.length;i++) {
      const a=sub(moving[i],p),b=sub(fixed[i],q);
      for (let r=0;r<3;r++) for (let c=0;c<3;c++) h[r][c]+=a[r]*b[c];
    }
    const det=dot(cross(h[0],h[1]),h[2]);
    const scale=Math.max(...h.flat().map(Math.abs));
    return det < -1e-9*scale*scale*scale;
  }
  function align(moving,fixed,limit=.02) {
    count(moving,4,512,'Üç ortak işaret ve bağımsız bir son kontrol gerekli.');
    count(fixed,moving.length,moving.length,'İşaret sayıları eşleşmiyor.');
    if (!positive(limit)) fail('Tolerans sıfırdan büyük olmalı.');
    nonCollinear(moving); nonCollinear(fixed);
    const a=moving.slice(0,-1),b=fixed.slice(0,-1),p=centre(a),q=centre(b);
    const h=[[0,0,0],[0,0,0],[0,0,0]];
    for (let i=0;i<a.length;i++) {
      const x=sub(a[i],p),y=sub(b[i],q);
      for (let j=0;j<3;j++) for (let k=0;k<3;k++) h[j][k]+=x[j]*y[k];
    }
    const matrix=rotation(h),offset=sub(q,apply(p,matrix));
    matrix[3]=offset[0]; matrix[7]=offset[1]; matrix[11]=offset[2];
    checkMatrix(matrix);
    const residuals=a.map((pt,i)=>dist(apply(pt,matrix),b[i]));
    const rms=Math.sqrt(residuals.reduce((sum,x)=>sum+x*x,0)/a.length);
    const max=Math.max(...residuals),check=dist(apply(moving[a.length],matrix),fixed[a.length]);
    const outliers=[];
    residuals.forEach((d,i)=>{if(d>limit+1e-10) outliers.push(i);});
    const reflection=parity(moving,fixed);
    return {matrix,rms,max,check,residuals,outliers,reflection,ok:!reflection && outliers.length===0 && check<=limit+1e-10};
  }

  // Use an orthonormal in-plane basis so measured areas include actual surface slope.
  function orient(a,b,c) {return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);}
  function onSegment(p,a,b) {
    return Math.abs(orient(a,b,p))<=EPS && p[0]>=Math.min(a[0],b[0])-EPS &&
      p[0]<=Math.max(a[0],b[0])+EPS && p[1]>=Math.min(a[1],b[1])-EPS && p[1]<=Math.max(a[1],b[1])+EPS;
  }
  function crosses(a,b,c,d,edges=true) {
    const x=orient(a,b,c),y=orient(a,b,d),z=orient(c,d,a),w=orient(c,d,b);
    if (((x>EPS && y< -EPS)||(x< -EPS && y>EPS)) && ((z>EPS && w< -EPS)||(z< -EPS && w>EPS))) return true;
    return edges && (onSegment(c,a,b)||onSegment(d,a,b)||onSegment(a,c,d)||onSegment(b,c,d));
  }
  // +1 inside, 0 on the boundary and -1 outside.
  function inside(p,ring) {
    let yes=false;
    for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[j],b=ring[i];
      if (onSegment(p,a,b)) return 0;
      if ((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) yes=!yes;
    }
    return yes?1:-1;
  }
  function ringData(input,basis) {
    count(input,3,2049,'Alan için en az üç, en fazla 2048 köşe seçin.');
    for (const p of input) vector(p);
    const points=dist(input[0],input[input.length-1])<EPS?input.slice(0,-1):input;
    count(points,3,2048,'En az üç farklı köşe seçin.');
    const n=points.length,origin=points[0];
    let sum=[0,0,0],perimeter=0;
    for (let i=0;i<n;i++) {
      const a=points[i],b=points[(i+1)%n],l=dist(a,b);
      if (l<EPS) fail('Aynı köşeyi iki kez seçmeyin.');
      perimeter+=l;
      sum=add(sum,cross(sub(a,origin),sub(b,origin)));
    }
    if (norm(sum)<EPS) fail('Alan sıfır veya sınır kendiyle kesişiyor.');
    if (!basis) {
      const normal=normalized(sum),u=normalized(sub(points[1],origin));
      basis={normal,u,v:cross(normal,u),origin};
    }
    const ring=points.map(p=>{
      const d=sub(p,basis.origin);
      if (Math.abs(dot(basis.normal,d))>1e-5) fail('Köşeler aynı düzlemde olmalı.');
      return [dot(d,basis.u),dot(d,basis.v)];
    });
    for (let i=0;i<n;i++) {
      const a=ring[i],b=ring[(i+1)%n],prev=ring[(i+n-1)%n];
      if (onSegment(prev,a,b)||onSegment(b,prev,a)) fail('Bir kenar geri katlanıyor.');
      for (let j=i+2;j<n;j++) {
        if (i===0 && j===n-1) continue;
        if (crosses(a,b,ring[j],ring[(j+1)%n])) fail('Çokgen kendiyle kesişiyor.');
      }
    }
    return {area:norm(sum)/2,perimeter,basis,ring};
  }
  function polygon(points) {
    const {area,perimeter}=ringData(points);
    return {area,perimeter};
  }
  function netArea(outer,holes=[]) {
    const {area:gross,perimeter,basis,ring}=ringData(outer),done=[];
    count(holes,0,512,'En çok 512 açıklık desteklenir.');
    let openings=0,total=ring.length;
    for (const hole of holes) {
      const {area,ring:r}=ringData(hole,basis);
      if ((total+=r.length)>4096) fail('Sınırları sadeleştirin.');
      for (let i=0;i<r.length;i++) {
        const a=r[i],b=r[(i+1)%r.length];
        if (inside(a,ring)<0) fail('Açıklık ana yüzeyin dışında.');
        // Split at polygon vertices too. A door may contact the floor along an edge.
        const cuts=[0,1];
        for (let j=0;j<ring.length;j++) {
          const c=ring[j],d=ring[(j+1)%ring.length];
          if (crosses(a,b,c,d,false)) fail('Açıklık ana yüzeyi aşıyor.');
          if (onSegment(c,a,b)) {
            const k=Math.abs(b[0]-a[0])>Math.abs(b[1]-a[1])?0:1;
            cuts.push((c[k]-a[k])/(b[k]-a[k]));
          }
        }
        cuts.sort((x,y)=>x-y);
        for (let j=1;j<cuts.length;j++) {
          const t=(cuts[j-1]+cuts[j])/2;
          if (inside([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],ring)<0)
            fail('Açıklık ana yüzeyin dışında.');
        }
        for (const other of done) {
          if (inside(a,other)>=0 || inside(other[0],r)>=0) fail('Açıklıklar birbiriyle örtüşüyor.');
          for (let j=0;j<other.length;j++) if (crosses(a,b,other[j],other[(j+1)%other.length]))
            fail('Bitişik veya çakışan açıklıklar için tek sınır seçin.');
        }
      }
      openings+=area;
      done.push(r);
    }
    if (openings>gross+EPS) fail('Açıklıklar brüt alandan büyük.');
    return {gross,openings,net:Math.max(0,gross-openings),perimeter};
  }

  // A closed edge graph is insufficient: two faces can still cross away from their edges.
  // For a triangle pair with one shared corner, only the opposite edges can create extra contact.
  function checkSurface(vertices,faces) {
    const bad=()=>fail('Kabuk kendiyle kesişiyor. Hacim için yüzleri düzeltin.');
    const triangles=faces.map(f=>{
      const p=f.map(i=>vertices[i]);
      const normal=cross(sub(p[1],p[0]),sub(p[2],p[0]));
      const n=mul(normal,1/norm(normal));
      const lo=[0,1,2].map(i=>Math.min(p[0][i],p[1][i],p[2][i]));
      const hi=[0,1,2].map(i=>Math.max(p[0][i],p[1][i],p[2][i]));
      return {f,p,n,lo,hi};
    });
    const overlaps=(a,b)=>a.lo.every((x,i)=>x<=b.hi[i]+EPS&&a.hi[i]+EPS>=b.lo[i]);
    function contact(a,b,shared) {
      const omit=b.n.map(Math.abs).indexOf(Math.max(...b.n.map(Math.abs)));
      const drop=p=>[p[(omit+1)%3],p[(omit+2)%3]];
      const r=b.p.map(drop);
      for (let j=0;j<3;j++) {
        const k=(j+1)%3;
        if (a.f[j]===shared || a.f[k]===shared) continue;
        const u=a.p[j],v=a.p[k];
        const s=dot(sub(u,b.p[0]),b.n),t=dot(sub(v,b.p[0]),b.n);
        if (Math.min(s,t)>EPS || Math.max(s,t)< -EPS) continue;
        if (Math.abs(s)<=EPS && Math.abs(t)<=EPS) {
          const x=drop(u),y=drop(v);
          if (inside(x,r)>=0||inside(y,r)>=0||r.some((q,i)=>crosses(x,y,q,r[(i+1)%3]))) bad();
        } else {
          const ratio=Math.min(1,Math.max(0,s/(s-t)));
          if (inside(drop(add(u,mul(sub(v,u),ratio))),r)>=0) bad();
        }
      }
    }
    function checkPair(a,b) {
      if (!overlaps(a,b)) return;
      const shared=a.f.filter(i=>b.f.includes(i));
      if (shared.length===2) {
        if (dot(a.n,b.n)<-1+1e-12) bad();
        return;
      }
      contact(a,b,shared[0]);contact(b,a,shared[0]);
    }
    function tree(set) {
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
      for (const t of set) for (let k=0;k<3;k++) {
        if (lo[k]>t.lo[k]) lo[k]=t.lo[k];
        if (hi[k]<t.hi[k]) hi[k]=t.hi[k];
      }
      if (set.length<=8) return {lo,hi,set};
      const d=sub(hi,lo),axis=d.indexOf(Math.max(...d)),mid=set.length>>1;
      set.sort((a,b)=>a.lo[axis]+a.hi[axis]-b.lo[axis]-b.hi[axis]);
      return {lo,hi,left:tree(set.slice(0,mid)),right:tree(set.slice(mid))};
    }
    function visit(a,b) {
      if (!overlaps(a,b)) return;
      if (a.set&&b.set) {
        for (let i=0;i<a.set.length;i++) for (let j=a===b?i+1:0;j<b.set.length;j++) checkPair(a.set[i],b.set[j]);
      } else if (a===b) {
        visit(a.left,a.left);visit(a.left,a.right);visit(a.right,a.right);
      } else if (!a.set) {
        visit(a.left,b);visit(a.right,b);
      } else {
        visit(a,b.left);visit(a,b.right);
      }
    }
    const root=tree(triangles);visit(root,root);
  }


  function volume(vertices,faces) {
    mesh(vertices,faces);
    if (faces.length<4) fail('Kapalı bir yüzey ağı gerekli.');
    const edges=new Map(),unique=new Set(),adj=Array.from({length:faces.length},()=>[]);
    const turn=new Int32Array(faces.length*3);
    const base=vertices[faces[0][0]];
    let sum=0,comp=0;
    for (let n=0;n<faces.length;n++) {
      const face=faces[n],id=face.slice().sort((a,b)=>a-b).join('/');
      if (unique.has(id)) fail('Aynı üçgen iki kez tanımlanmış.');
      unique.add(id);
      for (let j=0;j<3;j++) {
        const a=face[j],b=face[(j+1)%3],key=Math.min(a,b)*vertices.length+Math.max(a,b);
        const prev=edges.get(key);
        if (prev===undefined) edges.set(key,{a,n,j});
        else {
          if (!prev || prev.a===a) fail('Ağ yönleri veya kenar bağlantıları tutarsız.');
          turn[3*n+j]=3*prev.n+(prev.j+1)%3;turn[3*prev.n+prev.j]=3*n+(j+1)%3;
          adj[prev.n].push(n);adj[n].push(prev.n);
          edges.set(key,null);
        }
      }
      const [x,y,z]=face.map(i=>sub(vertices[i],base));
      const term=dot(x,cross(y,z))-comp,next=sum+term;
      comp=(next-sum)-term;sum=next;
    }
    for (const e of edges.values()) if (e!==null) fail('Açık kabukta hacim üretilemez.');
    const queued=new Uint8Array(faces.length),queue=[0];
    queued[0]=1;
    for (let i=0;i<queue.length;i++) for (const k of adj[queue[i]]) if (!queued[k]) {
      queue.push(k);queued[k]=1;
    }
    if (queue.length!==faces.length) fail('Her kapalı kabuğun hacmini ayrı hesaplayın.');
    const visited=new Uint8Array(turn.length),fans=new Uint8Array(vertices.length);
    for (let i=0;i<turn.length;i++) if (!visited[i]) {
      const key=faces[Math.floor(i/3)][i%3];
      if (fans[key]) fail('Bir köşede bağımsız yüzeyler birleşiyor.');
      fans[key]=1;
      let j=i;
      do {visited[j]=1;j=turn[j];} while (!visited[j]);
      if (j!==i) fail('Köşe çevresindeki yüzler tutarsız.');
    }
    checkSurface(vertices,faces);
    if (Math.abs(sum)<EPS) fail('Hacimsiz yüzey.');
    return Math.abs(sum)/6;
  }

  function ray(vertices,faces,origin,direction) {
    mesh(vertices,faces);vector(origin);
    const dir=normalized(direction);
    let nearest=Infinity,result=null;
    for (let i=0;i<faces.length;i++) {
      const f=faces[i],a=vertices[f[0]],u=sub(vertices[f[1]],a),v=sub(vertices[f[2]],a);
      const p=cross(dir,v),det=dot(u,p);
      if (Math.abs(det)<1e-14) continue;
      const vec=sub(origin,a),s=dot(vec,p)/det;
      if (s< -EPS||s>1+EPS) continue;
      const q=cross(vec,u),t=dot(dir,q)/det;
      if (t< -EPS||s+t>1+EPS) continue;
      const distance=dot(v,q)/det;
      if (distance>EPS && distance<nearest) {
        nearest=distance;
        result={point:add(origin,mul(dir,distance)),face:i,distance,barycentric:[1-s-t,s,t]};
      }
    }
    return result;
  }

  function section(vertices,faces,origin,normal) {
    mesh(vertices,faces);vector(origin);
    const n=normalized(normal);
    const distances=vertices.map(p=>{const d=dot(sub(p,origin),n);return Math.abs(d)<1e-8?0:d;});
    const regular=new Map(),flat=new Map();
    function put(a,b,coplanar=false) {
      if (dist(a,b)<1e-8) return;
      const key=[a,b].map(p=>p.map(v=>Math.round(v*1e7)).join(',')).sort().join('/');
      if (coplanar) {
        if (flat.has(key)) flat.delete(key);
        else flat.set(key,[a.slice(),b.slice()]);
      } else regular.set(key,[a.slice(),b.slice()]);
    }
    for (const f of faces) {
      if (f.every(k=>distances[k]===0)) {
        for (let j=0;j<3;j++) put(vertices[f[j]],vertices[f[(j+1)%3]],true);
        continue;
      }
      const hits=[];
      for (let j=0;j<3;j++) {
        const a=f[j],b=f[(j+1)%3],x=distances[a],y=distances[b];
        if (x===0) hits.push(vertices[a]);
        else if (x*y<0) hits.push(add(vertices[a],mul(sub(vertices[b],vertices[a]),x/(x-y))));
      }
      if (hits.length===2) put(hits[0],hits[1]);
    }
    for (const [key,line] of flat) if (!regular.has(key)) regular.set(key,line);
    return [...regular.values()];
  }


  // A list of candidate elevations only. Explicit floor elements outrank unclassified horizontal meshes.
  function levels(scan) {
    validate(scan);
    const support=[];
    function group(z,weight) {
      if (positive(weight)) support.push({z,weight});
    }
    for (const e of scan.elements) {
      if (e.kind!=='floor' || e.points.length<3) continue;
      const m=centre(e.points);
      if (e.points.every(p=>Math.abs(m[2]-p[2])<=.065)) group(m[2],1);
    }
    const explicit=support.length>0;
    if (!explicit) {
      for (const [i,j,k] of scan.faces) {
        const a=scan.vertices[i],b=scan.vertices[j],c=scan.vertices[k];
        const normal=cross(sub(b,a),sub(c,a));
        if (Math.abs(normal[2])<.995*norm(normal)) continue;
        group((a[2]+b[2]+c[2])/3,Math.abs(normal[2])/2);
      }
    }
    support.sort((a,b)=>a.z-b.z);
    const candidates=[];
    for (const q of support) {
      const last=candidates[candidates.length-1];
      if (last && q.z-last.z<=.12) {
        last.z+=(q.z-last.z)*q.weight/(last.weight+q.weight);
        last.weight+=q.weight;
      } else candidates.push({...q});
    }
    if (explicit) return candidates.map(x=>x.z);
    const accepted=[];
    for (const c of candidates.filter(item=>item.weight>=2).sort((a,b)=>b.weight-a.weight))
      if (accepted.every(o=>Math.abs(o-c.z)>=1.35)) accepted.push(c.z);
    return accepted.sort((a,b)=>a-b);
  }
  function diff(before,after,limit=.02) {
    validate(before);validate(after);
    if (!positive(limit)) fail('Değişim eşiği geçersiz.');
    const result={added:[],moved:[],unchanged:[],unseen:[]};
    const table=new Map(before.elements.map(e=>[e.id,e]));
    for (const e of after.elements) {
      const old=table.get(e.id);
      if (!old) {result.added.push(e.id);continue;}
      const n=e.points.length;
      let same=false;
      if (old.kind===e.kind && old.points.length===n) {
        // Corner order can start at another endpoint, or run in reverse.
        const first=e.points[0];
        let k=0;
        for (let j=1;j<n;j++) if (dist(old.points[j],first)<dist(old.points[k],first)) k=j;
        same=[1,-1].some(sign=>e.points.every((p,j)=>dist(p,old.points[(k+n+sign*j)%n])<=limit+1e-10));
      }
      result[same?'unchanged':'moved'].push(e.id);
      table.delete(e.id);
    }
    result.unseen=[...table.keys()];
    return result;
  }
  function adjust(scan,indices,delta,locks=[]) {
    validate(scan); vector(delta);
    count(indices,1,scan.vertices.length,'Taşınacak en az bir köşe seçin.');
    count(locks,0,100000,'Kilit listesi geçersiz.');
    const idx=new Set(indices);
    const valid=i=>Number.isInteger(i) && i>=0 && i<scan.vertices.length;
    if (![...idx].every(valid)) fail('Geçersiz köşe numarası.');
    const vertices=scan.vertices.map((p,i)=>idx.has(i)?vector(add(p,delta)):p.slice());
    for (const lock of locks) {
      if (!lock || !valid(lock.i) || !valid(lock.j) || lock.i===lock.j || !positive(lock.length)) fail('Geçersiz uzunluk kilidi.');
      const tol=lock.tolerance===undefined?1e-6:lock.tolerance;
      if (!finite(tol)||tol<0) fail('Kilit toleransını kontrol edin.');
      if (Math.abs(dist(vertices[lock.i],vertices[lock.j])-lock.length)>tol+1e-10) fail('Düzeltme sabit ölçüyle çelişiyor.');
    }
    const key=p=>p.join(',');
    // Coincident, independently indexed vertices must be selected as a group if a semantic corner uses them.
    const moved=new Set(),fixed=new Set();
    for (let i=0;i<scan.vertices.length;i++) (idx.has(i)?moved:fixed).add(key(scan.vertices[i]));
    const elements=scan.elements.map(e=>({...e,points:e.points.map(p=>{
      if (!moved.has(key(p))) return p.slice();
      if (fixed.has(key(p))) fail('Aynı köşeye bağlı tüm noktaları birlikte seçin.');
      return add(p,delta);
    })}));
    for (const tri of scan.faces) {
      if (!tri.some(i=>idx.has(i)) || tri.every(i=>idx.has(i))) continue;
      const [i,j,k]=tri;
      const normal=v=>cross(sub(v[j],v[i]),sub(v[k],v[i]));
      if (dot(normal(vertices),normal(scan.vertices))<=0) fail('Düzeltme üçgeni ters çeviriyor.');
    }
    const changed={...scan,vertices,faces:scan.faces.map(f=>f.slice()),elements,meta:JSON.parse(JSON.stringify(scan.meta||{}))};
    validate(changed);
    return {scan:changed,moved:idx.size,max:norm(delta)};
  }

  // Four corners on a single plane. No depth is inferred from the image.
  function project2(p,h) {
    vector(p,2); vector(h,9,1e24);
    const x=p[0],y=p[1],z=h[6]*x+h[7]*y+h[8];
    if (Math.abs(z)<=1e-12) fail('Bu nokta görüntü düzlemine taşınamıyor.');
    return vector([(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z],2);
  }
  function inverse3(m) {
    const [a,b,c,d,e,f,g,h,i]=m;
    const co=[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d];
    const det=a*co[0]+b*co[3]+c*co[6];
    if (!finite(det)||Math.abs(det)<1e-16) fail('Dört farklı ve doğrusal olmayan köşe seçin.');
    return co.map(v=>v/det);
  }
  function frame2(pts) {
    count(pts,4,4,'Dört farklı köşe seçin.');
    for (const p of pts) vector(p,2);
    const [a,b,c,d]=pts;
    const scale=Math.max(...pts.map(p=>Math.hypot(p[0]-a[0],p[1]-a[1])));
    if (scale<EPS) fail('Köşeler farklı olmalı.');
    for (let i=0;i<4;i++) {
      if (Math.abs(orient(pts[i],pts[(i+1)%4],pts[(i+2)%4]))<1e-8*scale*scale)
        fail('Fotoğraf köşeleri doğrusal olamaz.');
    }
    const m=[a[0],b[0],c[0],a[1],b[1],c[1],1,1,1],inv=inverse3(m);
    const weights=[0,3,6].map(k=>inv[k]*d[0]+inv[k+1]*d[1]+inv[k+2]);
    return m.map((v,k)=>v*weights[k%3]);
  }
  function homography(src4,dst4) {
    const a=inverse3(frame2(src4)),b=frame2(dst4);
    const mat=Array.from({length:9},(_,k)=>{
      const j=k%3,i=k-j;
      return a[j]*b[i]+a[3+j]*b[i+1]+a[6+j]*b[i+2];
    });
    const div=Math.abs(mat[8])>1e-10?mat[8]:Math.max(...mat.map(Math.abs));
    const h=mat.map(v=>v/div);
    const w=src4.map(([x,y])=>Math.sign(h[6]*x+h[7]*y+h[8]));
    if (w.some(s=>s!==w[0])) fail('Eşleşen köşeleri aynı çevre sırasıyla seçin.');
    for (let j=0;j<4;j++) {
      const [x,y]=project2(src4[j],h);
      if (Math.hypot(x-dst4[j][0],y-dst4[j][1])>1e-5) fail('Köşeler güvenilir biçimde eşleştirilemedi.');
    }
    return h;
  }
  const api=Object.freeze({validate,measure,polygon,netArea,volume,align,transform,transformScan,
    section,levels,ray,diff,adjust,homography,project2});
  global.EsikGeo=api;
  if (typeof module==='object' && module && module.exports) module.exports=api;
})(globalThis);

