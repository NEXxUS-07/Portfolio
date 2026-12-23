// Dirt bike portfolio. Content comes from the admin studio (/api/studio) or admin/defaults.json.
import * as C from './cannon-es.js'
import GLYPHS from './glyphs.js'
const T=globalThis.THREE,$=s=>document.querySelector(s)
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),lerp=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,t)=>{t=clamp((t-a)/(b-a),0,1);return t*t*(3-2*t)}
const rng=s=>()=>{s=(s*16807)%2147483647;return s/2147483647}
const still=matchMedia('(prefers-reduced-motion:reduce)').matches
const debug=new URLSearchParams(location.search).has('debug')

/* ---------- content ---------- */
const ABOUT='Final-year B.Tech Information Science & Engineering student (graduating 2027) who builds complete, tested applications end to end: AI models, back end, web, desktop and Android. Trained in ethical hacking and OWASP Top 10 VAPT, with internships in AI-assisted ethical hacking and full-stack development, where I was named Best Intern. I am looking for an entry-level role in software development, AI/ML or cybersecurity.'
const EDUCATION=[['SSLC','Vivekananda English Medium School, Puttur','2017 – 2019','Score: 70.68%'],['Pre-University (SCBA)','Vivekananda PU College, Puttur','2019 – 2021','Score: 60.38%'],['Diploma in Computer Science','Vivekananda Polytechnic College, Puttur','2021 – 2024','Score: 71%'],['B.Tech in Information Science & Engineering','NMAM Institute of Technology, Nitte','2024 – 2027','CGPA: 7.0']]
const EMAIL='kaushikdb2004@gmail.com'
const asset=(s,d)=>/^(assets\/(Kaushik-DB\.pdf|exhibit-[1-4]\.webp)|\/api\/studio\?op=media&id=[a-f0-9-]{36})$/.test(s)?s:d
async function load(){
 try{
  const r=await fetch('/api/studio?op=content',{signal:AbortSignal.timeout(3000),cache:'no-store'})
  if(r.ok){
   const d=await r.json()
   fetch('/api/studio?op=visit',{method:'POST',headers:{'X-Studio':'1','Content-Type':'application/json'},body:'{"view":"tour"}'}).catch(()=>{})
   if(d?.content)return d.content
  }
 }catch{}
 return (await fetch('admin/defaults.json')).json()
}

/* ---------- colours and helpers ---------- */
const K={ink:0x2b1738,plate:0xffd23f,red:0xd8351c,white:0xfff6e6,soil:0xb9492a,grass:0x86a83c,sea:0x1f9aa0,wood:0x8a5636,metal:0xc9c3d2,dark:0x241a2c}
const mats={},M=(c,o)=>o?new T.MeshLambertMaterial({color:c,...o}):mats[c]??=new T.MeshLambertMaterial({color:c})
const mesh=(geo,mat,x=0,y=0,z=0,p)=>{const m=new T.Mesh(geo,typeof mat==='number'?M(mat):mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;p?.add(m);return m}
const box=(w,h,d,c,x,y,z,p)=>mesh(new T.BoxGeometry(w,h,d),c,x,y,z,p)
const cyl=(a,b,h,c,x,y,z,p,n=14)=>mesh(new T.CylinderGeometry(a,b,h,n),c,x,y,z,p)
// a rod between two points
const rod=(a,b,r,c,p,r2=r)=>{const A=new T.Vector3(...a),B=new T.Vector3(...b),d=B.clone().sub(A),m=cyl(r2,r,d.length(),c,0,0,0,p,10);m.position.copy(A).addScaledVector(d,.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return m}
const FONT='BC,"Arial Narrow",sans-serif'
function paint(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t}
function wrap(g,text,x,y,max,maxH,size){
 let lines;for(;size>12;size-=2){g.font=`700 ${size}px ${FONT}`;lines=[''];for(const w of text.split(' ')){const t=(lines.at(-1)+' '+w).trim();if(g.measureText(t).width>max&&lines.at(-1))lines.push(w);else lines[lines.length-1]=t}
  if(lines.length*size*1.02<=maxH&&lines.every(l=>g.measureText(l).width<=max))break}
 g.textAlign='center';g.textBaseline='middle';lines.forEach((l,i)=>g.fillText(l,x,y+(i-(lines.length-1)/2)*size*1.02))}
const geoCache={}
function letterGeo(ch,size,depth){const k=ch+size+depth;if(geoCache[k])return geoCache[k];const p=new T.ShapePath();for(const [o,...a] of GLYPHS[ch][1]){const s=a.map(v=>v*size);o==='M'?p.moveTo(...s):o==='L'?p.lineTo(...s):o==='Q'?p.quadraticCurveTo(...s):p.bezierCurveTo(...s)}
 const g=new T.ExtrudeGeometry(p.toShapes(),{depth,bevelEnabled:true,bevelSize:.035*size/3,bevelThickness:.05,bevelSegments:2,curveSegments:5});g.computeBoundingBox();return geoCache[k]=g}

/* ---------- island layout ---------- */
const N=240,HALF=N/2,R=96
const ZONES={home:[0,0,17],projects:[0,-56,18],experience:[56,-32,16],awards:[62,10,16],contact:[42,50,15],playground:[-6,54,20],education:[-54,5,18],skills:[-53,-30,18]}
const LABEL={home:'Start',projects:'Projects',experience:'Experience',awards:'Awards',contact:'Contact',playground:'Playground',education:'Education',skills:'Skills'}
const stations=[],solids=[],props=[]
let H,road
function layout(c){
 const row=(n,gap,cols=4)=>Array.from({length:n},(_,i)=>{const r=Math.floor(i/cols),k=Math.min(cols,n-r*cols);return [(i%cols-(k-1)/2)*gap,-r*17]})
 const put=(zone,items,gap,cols)=>row(items.length,gap,cols).forEach(([x,z],i)=>{const [a,b]=ZONES[zone];stations.push({zone,x:a+x,z:b+z+6.5,bz:b+z,i,...items[i]})})
 stations.push({zone:'home',x:-12,z:4,i:0,title:'About me',short:'About me',meta:'Puttur, Karnataka, India',text:ABOUT})
 put('projects',c.projects.map(p=>({title:p.title,short:p.title,meta:p.category,tags:p.stack.split(/\s*·\s*/),text:p.details,link:/^https:\/\//i.test(p.link)?p.link:'',image:asset(p.image,'assets/exhibit-1.webp')})),15)
 put('experience',c.experience.map(e=>{const [role,...rest]=e.details.split('\n');return {title:role,short:role.replace(/ with AI| Development/i,''),meta:e.title,text:rest.join('\n')||e.details}}),14)
 put('awards',c.awards.map(e=>{const [a,...b]=e.details.split(/\s*·\s*/);return {title:a,short:a,meta:e.title,text:b.join(', ')}}),9)
 put('education',EDUCATION.map(([title,meta,when,text])=>({title,short:title,meta:meta+' · '+when,when,text})),11.5)
 put('skills',c.skills.map(s=>({title:s.title,short:s.title,tags:s.details.split(/,\s*(?![^(]*\))/)})),11.6,5)
 stations.push({zone:'contact',x:ZONES.contact[0],z:ZONES.contact[1]+5,i:0,title:'Get in touch',short:'Get in touch',contact:1})
}
const paths=[]
function terrain(){
 const v=(x,z)=>new T.Vector3(x,0,z),curve=(...p)=>new T.CatmullRomCurve3(p.map(q=>v(...q)),false,'centripetal')
 const front=k=>[ZONES[k][0],ZONES[k][1]+11]
 // spokes from the start, then a ring that joins every zone
 paths.push(curve([0,14],[0,0],[1,-14],[-2,-28],front('projects')),curve([4,-6],[22,-14],[36,-12],front('experience')),curve([6,3],[26,8],[44,18],front('awards')),curve([4,12],[16,28],[30,44],[42,57]),curve([0,12],[-2,28],[-6,42]),curve([-6,6],[-22,10],[-38,10],front('education')),curve([-6,-5],[-18,-10],[-34,-16],front('skills')))
 paths.push(curve(front('projects'),[26,-36],[42,-28],front('experience')),curve(front('experience'),[74,-10],[76,10],front('awards')),curve(front('awards'),[68,36],[59,53],[42,57]),curve([42,57],[24,66],[8,64],[-6,66]),curve([-24,60],[-40,48],[-52,30],front('education')),curve([-77,17],[-83,4],[-81,-10],front('skills')),curve(front('skills'),[-34,-20],[-20,-36],front('projects')))
 const pts=paths.flatMap(p=>p.getSpacedPoints(Math.ceil(p.getLength()/1.5)));road=pts
 const jumps=[];for(const [i,t] of [[0,.62],[1,.5],[2,.5],[3,.55],[5,.55],[6,.55],[7,.4],[8,.45],[10,.45],[11,.4],[12,.5]]){const p=paths[i].getPointAt(t),d=paths[i].getTangentAt(t);if(stations.every(s=>Math.hypot(s.x-p.x,s.z-p.z)>9.5))jumps.push([p.x,p.z,d.x,d.z,5.2,2.6,1.7])}
 // playground: one big table and a rhythm section
 jumps.push([12,49,0,-1,7,3.4,2.6]);for(let i=0;i<4;i++)jumps.push([-24+i*0,40+i*5.4,0,1,2.7,3,.75])
 H=new Float32Array((N+1)*(N+1))
 const grid=new Float32Array((N+1)*(N+1)).fill(99)
 for(const p of pts)for(let j=-13;j<=13;j++)for(let i=-13;i<=13;i++){const x=Math.round(p.x)+i,z=Math.round(p.z)+j,k=(z+HALF)*(N+1)+x+HALF;if(grid[k]!==undefined)grid[k]=Math.min(grid[k],Math.hypot(x-p.x,z-p.z))}
 for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
  const x=i-HALF,z=j-HALF,k=j*(N+1)+i;let flat=smooth(3.5,12,grid[k])
  for(const [a,b,r] of Object.values(ZONES))flat*=smooth(r*.8,r+7,Math.hypot((x-a)*.8,z-b))
  for(const s of stations)flat*=smooth(8,14,Math.hypot(x-s.x,z-(s.z-3)))
  let y=(1.5+1.3*Math.sin(x*.13+1)*Math.cos(z*.11)+.8*Math.sin(x*.07-z*.09))*flat
  for(const [a,b,c,s,L,W,h] of jumps){const u=Math.abs((x-a)*c+(z-b)*s),w=Math.abs((z-b)*c-(x-a)*s);if(u<L&&w<W+1.8)y=Math.max(y,h*(1-smooth(L*.14,L,u))*(1-smooth(W,W+1.8,w)))}
  const an=Math.atan2(z,x),edge=R+3*Math.sin(an*5)+2*Math.sin(an*9+2),d=Math.hypot(x,z)
  y=lerp(y,-4,smooth(edge-9,edge+7,d));H[k]=y}
 return {grid,jumps}
}
function ground(x,z){x=clamp(x+HALF,0,N-.001);z=clamp(z+HALF,0,N-.001);const i=x|0,j=z|0,u=x-i,w=z-j,k=j*(N+1)+i;return (H[k]*(1-u)+H[k+1]*u)*(1-w)+(H[k+N+1]*(1-u)+H[k+N+2]*u)*w}

/* ---------- scene ---------- */
let scene,cam,ren,sun,world,bikeBody,mapTex,groundMat
const tick=[]
function build(c,geo){
 scene=new T.Scene();scene.background=paint(8,256,(g,w,h)=>{const l=g.createLinearGradient(0,0,0,h);l.addColorStop(0,'#ef7f63');l.addColorStop(1,'#ffdfa6');g.fillStyle=l;g.fillRect(0,0,w,h)});scene.fog=new T.Fog(0xfcc48e,48,130)
 scene.add(new T.HemisphereLight(0xfff0d8,0xa86a6a,1.75));sun=new T.DirectionalLight(0xffdfae,2.5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:1,far:110});sun.shadow.normalBias=.06;sun.shadow.bias=-.0004;scene.add(sun,sun.target)
 world=new C.World({gravity:new C.Vec3(0,-16,0)});world.allowSleep=true;world.broadphase=new C.SAPBroadphase(world);world.defaultContactMaterial.friction=.35;world.defaultContactMaterial.restitution=.15
 const floor=new C.Body({mass:0,shape:new C.Plane()});floor.quaternion.setFromEuler(-Math.PI/2,0,0);world.addBody(floor)
 bikeBody=new C.Body({type:C.Body.KINEMATIC,mass:0,shape:new C.Box(new C.Vec3(.55,.8,1.15))});world.addBody(bikeBody)

 // ground: painted once on a canvas, and reused as the map
 const S=2048,q=S/N,r=rng(7)
 mapTex=paint(S,S,g=>{
  g.fillStyle='#86a83c';g.fillRect(0,0,S,S);g.translate(S/2,S/2);g.scale(q,q)
  for(let i=0;i<900;i++){g.fillStyle=['#93b546','#789a36','#a2bd52','#7fa13a'][i%4]+'70';g.beginPath();g.ellipse((r()-.5)*N,(r()-.5)*N,1+r()*5,1+r()*3,r()*3,0,7);g.fill()}
  // beach
  g.fillStyle='#f0cd8a';g.beginPath();g.rect(-HALF,-HALF,N,N);for(let i=0;i<=200;i++){const a=i/200*Math.PI*2,d=R-6+3*Math.sin(a*5)+2*Math.sin(a*9+2);g.lineTo(Math.cos(a)*d,Math.sin(a)*d)}g.fill('evenodd')
  g.lineCap=g.lineJoin='round'
  const run=(w,c,dash)=>{g.strokeStyle=c;g.lineWidth=w;g.setLineDash(dash||[]);for(const p of paths){g.beginPath();for(const v of p.getSpacedPoints(60))g.lineTo(v.x,v.z);g.stroke()}}
  const pads=(e,c)=>{g.fillStyle=c;for(const s of stations){g.beginPath();g.ellipse(s.x,s.z-2,7.5+e,6.5+e,0,0,7);g.fill()}for(const k of ['home','playground']){const z=ZONES[k];g.beginPath();g.ellipse(z[0],z[1]+(k==='home'?-1:0),(k==='home'?15:22)+e,12+e,0,0,7);g.fill()}}
  run(8.4,'#a03d24');pads(.7,'#a03d24');run(7,'#c4552f');pads(0,'#c4552f');run(3.4,'#d06a3f');run(.5,'#a4442780');
  for(let i=0;i<1500;i++){const p=road[Math.floor(r()*road.length)];g.fillStyle=i%2?'#8f361f90':'#e58a5a90';g.beginPath();g.arc(p.x+(r()-.5)*6,p.z+(r()-.5)*6,.08+r()*.2,0,7);g.fill()}
 })
 const pg=new T.PlaneGeometry(N,N,N,N);pg.rotateX(-Math.PI/2);const pos=pg.attributes.position;for(let i=0;i<pos.count;i++)pos.setY(i,H[i]);pg.computeVertexNormals()
 const land=new T.Mesh(pg,groundMat=new T.MeshLambertMaterial({map:mapTex}));land.receiveShadow=true;scene.add(land)
 // sea with a foam line that breathes along the coast
 const sea=mesh(new T.CircleGeometry(400,48),M(K.sea,{transparent:true,opacity:.86}),0,-1.5,0,scene);sea.rotation.x=-Math.PI/2;sea.castShadow=false
 const fp=[],fi=[];for(let i=0;i<=240;i++){const a=i/240*Math.PI*2,e=R+3*Math.sin(a*5)+2*Math.sin(a*9+2)+1.5;for(const d of [0,1.1+.6*Math.sin(a*23)])fp.push(Math.cos(a)*(e+d),0,Math.sin(a)*(e+d));if(i<240)fi.push(i*2,i*2+2,i*2+1,i*2+1,i*2+2,i*2+3)}
 const fg=new T.BufferGeometry();fg.setAttribute('position',new T.Float32BufferAttribute(fp,3));fg.setIndex(fi);for(const k of [0,1]){const f=new T.Mesh(fg,new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.7,side:T.DoubleSide}));f.position.y=-1.44;scene.add(f);tick.push((d,t)=>{const p=still?.4:(t*.12+k*.5)%1;f.scale.setScalar(1.05-p*.045);f.material.opacity=.75*Math.sin(p*Math.PI)})}

 nature(geo);zones(c)
}
function solid(x,z,w,d,h=9){solids.push({x,z,w:w/2,d:d/2,h});const b=new C.Body({mass:0,shape:new C.Box(new C.Vec3(w/2,h/2,d/2))});b.position.set(x,h/2,z);world.addBody(b)}
function prop(obj,shape,x,y,z,mass,kind,ry=0){
 scene.add(obj);const b=new C.Body({mass,shape,allowSleep:true,sleepSpeedLimit:.25,sleepTimeLimit:.4,linearDamping:.12,angularDamping:.25});b.position.set(x,y,z);b.quaternion.setFromEuler(0,ry,0);world.addBody(b)
 const p={obj,b,kind,home:[b.position.clone(),b.quaternion.clone()]};b.sleep();props.push(p);sync(p);return p}
const sync=p=>{p.obj.position.copy(p.b.position);p.obj.quaternion.copy(p.b.quaternion)}
function sign(text,sub,w,h,x,y,z,o={}){
 const g=new T.Group();g.position.set(x,o.base??0,z);scene.add(g)
 for(const s of [-1,1])box(.28,y+h/2,.28,K.wood,s*(w/2-.6),(y+h/2)/2,-.12,g)
 box(w+.36,h+.36,.22,K.ink,0,y,.06,g)
 const t=paint(768,Math.round(768*h/w),(c,W,H)=>{c.fillStyle=o.bg||'#ffd23f';c.fillRect(0,0,W,H);c.fillStyle=o.fg||'#2b1738';wrap(c,text,W/2,sub?H*.4:H*.52,W*.9,H*(sub?.58:.82),H*.5);if(sub){wrap(c,sub,W/2,H*.81,W*.9,H*.24,H*.2)}})
 const f=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t,fog:true}));f.position.set(0,y,.18);g.add(f);return g}
function decal(w,h,x,z,draw,rot=0){const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:paint(1024,Math.round(1024*h/w),draw),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));m.rotation.set(-Math.PI/2,0,rot);m.position.set(x,.05,z);scene.add(m);return m}
function letters(text,x,z,size,color,kind,gap=.09){
 let w=0;const adv=[...text].map(c=>c===' '?.28:GLYPHS[c][0]+gap*.3);w=adv.reduce((a,b)=>a+b,0)*size;let at=x-w/2
 ;[...text].forEach((ch,i)=>{const a=adv[i]*size;if(ch!==' '){const g=letterGeo(ch,size,size*.24),b=g.boundingBox,c=b.getCenter(new T.Vector3()),s=b.getSize(new T.Vector3()),o=new T.Group();mesh(g,color,-c.x,-c.y,-c.z,o);prop(o,new C.Box(new C.Vec3(s.x/2,s.y/2,s.z/2)),at+a/2,s.y/2+.01,z,1.6,kind)}at+=a})}

function nature(geo){
 const r=rng(42),free=(x,z,m)=>{if(m>0&&x>0&&x<36&&z>12&&z<44)return false;if(Math.hypot(x,z)>R-13||road.some(p=>Math.hypot(p.x-x,p.z-z)<m+3.4))return false;for(const s of stations)if(Math.abs(s.x-x)<8+m&&z-s.z>-15&&z-s.z<20)return false;for(const k of ['home','playground','contact']){const q=ZONES[k];if(Math.hypot(q[0]-x,(q[1]-z)*1.1)<(k==='playground'?27:k==='home'?21:17)+m)return false}return true}
 const inst=(parts,list)=>parts.forEach(([g,c,cast=true])=>{const m=new T.InstancedMesh(g,M(c),list.length),o=new T.Object3D();list.forEach(([x,y,z,s,ry],i)=>{o.position.set(x,y,z);o.scale.setScalar(s);o.rotation.set(0,ry,0);o.updateMatrix();m.setMatrixAt(i,o.matrix)});m.castShadow=cast;m.receiveShadow=true;m.frustumCulled=false;scene.add(m)})
 const scatter=(n,m,a,b,ok=free)=>{const l=[];for(let i=0;i<n*14&&l.length<n;i++){const x=(r()-.5)*2*R,z=(r()-.5)*2*R;if(ok(x,z,m)&&!l.some(q=>Math.hypot(q[0]-x,q[2]-z)<m*2.2))l.push([x,ground(x,z)-.1,z,a+r()*(b-a),r()*6.3])}return l}
 // coconut palms: a curved trunk and folded fronds
 const trunk=new T.CylinderGeometry(.13,.27,6,8,8);{const p=trunk.attributes.position;for(let i=0;i<p.count;i++){const t=(p.getY(i)+3)/6;p.setX(i,p.getX(i)+t*t*1.3);p.setY(i,p.getY(i)+3)}trunk.computeVertexNormals()}
 const fronds=[];for(let k=0;k<9;k++){const a=k/9*6.283,L=2.9;for(let i=0;i<4;i++){const q=t=>[t*L,.55*Math.sin(t*2.2)-1.7*t*t,.52*Math.sin(Math.PI*Math.min(1,t*.86+.12))],A=q(i/4),B=q((i+1)/4);for(const s of [-1,1]){const v=[[A[0],A[1]+.13,0],[B[0],B[1]+.13,0],[B[0],B[1]-.1,B[2]*s],[A[0],A[1]-.1,A[2]*s]].map(([x,y,z])=>[1.3+x*Math.cos(a)-z*Math.sin(a),6+y,x*Math.sin(a)+z*Math.cos(a)]);for(const n of s>0?[0,2,1,0,3,2]:[0,1,2,0,2,3])fronds.push(...v[n])}}}
 const fr=new T.BufferGeometry();fr.setAttribute('position',new T.Float32BufferAttribute(fronds,3));fr.computeVertexNormals();mats[0x3f8f45]=new T.MeshLambertMaterial({color:0x3f8f45,side:T.DoubleSide})
 const nut=new T.IcosahedronGeometry(.3,1);nut.translate(1.3,5.75,.25);const palms=scatter(80,2,.8,1.3)
 inst([[trunk,0xa0714c],[fr,0x3f8f45],[nut,0x7a4a2c]],palms)
 const ball=(R,x,y,z,sy=.85)=>{const g=new T.IcosahedronGeometry(R,1);g.scale(1,sy,1);g.translate(x,y,z);return g},tr=new T.CylinderGeometry(.2,.32,2.4,7);tr.translate(0,1.2,0)
 const bloom=scatter(46,2.2,.8,1.35);inst([[tr,0x6a4030],[ball(1.6,0,3.3,0),0xe8496f],[ball(1.1,1.1,2.9,.4),0xf0688a],[ball(1.15,-1,3,.5),0xd63a63]],bloom)
 const mango=scatter(50,2.3,.85,1.4);inst([[tr,0x6a4030],[ball(1.9,0,3.4,0),0x4d8f3c],[ball(1.2,1.2,2.9,.5),0x5fa348],[ball(1.2,-1.1,3.1,.4),0x417c36]],mango)
 for(const l of [palms,bloom,mango])for(const [x,,z] of l)solids.push({x,z,r:.75,h:6+ground(x,z)})
 const rock=new T.DodecahedronGeometry(.8,0);rock.scale(1.2,.75,1);const rocks=scatter(60,1.2,.5,1.7);inst([[rock,0x9b7f78]],rocks);for(const [x,,z,s] of rocks)if(s>.9)solids.push({x,z,r:s*.8,h:s+ground(x,z)})
 const tuft=[];for(let i=0;i<5;i++){const a=i*1.26;tuft.push(Math.cos(a)*.12-.05,0,Math.sin(a)*.12,Math.cos(a)*.12+.07,0,Math.sin(a)*.12,Math.cos(a)*.4,.55+i%2*.2,Math.sin(a)*.4)}
 const tg=new T.BufferGeometry();tg.setAttribute('position',new T.Float32BufferAttribute(tuft,3));tg.computeVertexNormals();mats[0x6d9433]=new T.MeshLambertMaterial({color:0x6d9433,side:T.DoubleSide})
 const grass=[];for(let i=0;i<5200&&grass.length<1500;i++){const x=(r()-.5)*2*R,z=(r()-.5)*2*R;if(free(x,z,-.2))grass.push([x,ground(x,z)-.03,z,.7+r()*.9,r()*6])}inst([[tg,0x6d9433,false]],grass)
}

function zones(c){
 // start: the name in blocks to ride through
 letters('KAUSHIK DB',0,-7,4.4,K.plate,'name')
 const hint=decal(12,3.2,0,11.5,(g,w,h)=>{g.fillStyle='#fff6e6';wrap(g,'Ride into the letters',w/2,h*.33,w,h*.5,110);wrap(g,'Follow the red tracks to each stop',w/2,h*.74,w,h*.3,64)});tick.push(()=>hint.visible=started);hint.visible=false
 sign('About me','',5,1.8,-12,2.7,-.6)
 solid(-12,-.6,5,.6,4)
 // direction post
 const post=new T.Group();post.position.set(12.5,0,.5);scene.add(post);cyl(.16,.2,6.4,K.wood,0,3.2,0,post)
 ;[['projects',0,1],['skills',-1,1],['education',-1,.75],['experience',1,1],['awards',1,.5],['contact',1,-.5]].forEach(([k,dx],i)=>{const w=3.4,t=paint(512,120,(g,W,Hh)=>{g.fillStyle=i%2?'#fff6e6':'#ffd23f';g.fillRect(0,0,W,Hh);g.fillStyle='#2b1738';const d=dx||0;wrap(g,(d<0?'‹ ':'')+LABEL[k]+(d>0?' ›':d?'':' ↑'),W/2,Hh*.54,W*.9,Hh,84)}),b=box(w,.8,.16,K.ink,dx*.5,5.9-i*.92,.2,post);b.material=[M(K.ink),M(K.ink),M(K.ink),M(K.ink),new T.MeshBasicMaterial({map:t}),M(K.ink)]});solids.push({x:12.5,z:.5,r:.4,h:7})
 for(const [k,x,z,s] of [['projects',0,-37.5,2.1],['skills',ZONES.skills[0],ZONES.skills[1]+17,2.1],['education',ZONES.education[0]+8,ZONES.education[1]+16.5,2.1],['experience',ZONES.experience[0]-11,ZONES.experience[1]+15,2.1],['awards',ZONES.awards[0]-4,ZONES.awards[1]+17,2.1]])if(k!=='x')letters(LABEL[k].toUpperCase(),x+(k==='projects'?-9.5:0),z,s,K.white,'title')
 const L=new T.TextureLoader()
 for(const s of stations){
  const i=s.i,z=s.bz
  if(s.zone==='projects'){
   for(const e of [-1,1]){rod([s.x+e*4.6,0,z-.3],[s.x+e*4.6,8.2,z-.3],.17,K.ink,scene);rod([s.x+e*4.6,0,z-2.4],[s.x+e*4.6,5,z-.4],.12,K.ink,scene)}
   box(11.2,6.6,.3,K.ink,s.x,5.4,z,scene);const m=new T.MeshBasicMaterial({color:0x3a2a48});mesh(new T.PlaneGeometry(10.7,6.02),m,s.x,5.45,z+.17,scene).castShadow=false
   const local=/^assets\/exhibit-([1-4])\.webp$/.exec(s.image);L.load(local?`ride/board-${local[1]}.webp`:s.image,t=>{t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;const a=t.image.width/t.image.height,k=10.7/6.02;if(a>k){t.repeat.x=k/a;t.offset.x=(1-k/a)/2}else{t.repeat.y=a/k;t.offset.y=(1-a/k)/2}m.map=t;m.color.set(0xffffff);m.needsUpdate=true})
   const t=paint(1024,170,(g,W,Hh)=>{g.fillStyle='#ffd23f';g.fillRect(0,0,W,Hh);g.fillStyle='#2b1738';wrap(g,s.short,W/2,Hh*.54,W*.92,Hh*.95,118)});const b=box(11.2,1.86,.36,K.ink,s.x,1.5,z+.35,scene);b.material=[M(K.ink),M(K.ink),M(K.ink),M(K.ink),new T.MeshBasicMaterial({map:t}),M(K.ink)]
   for(const e of [-3.6,0,3.6]){rod([s.x+e,8.7,z],[s.x+e,9.1,z+1],.05,K.ink,scene);cyl(.12,.3,.35,K.red,s.x+e,9,z+1.1,scene)}
   solid(s.x,z-.4,11.2,1.8,8.8)
  }
  if(s.zone==='experience'){
   const h=8+i*2.5,col=[0xe9785a,0x4f7fb0,0x9a6fb0][i%3];box(7.4,h,5,col,s.x,h/2,z-2,scene);box(7.9,.4,5.5,K.white,s.x,h+.2,z-2,scene);box(2,1.2,1.6,K.metal,s.x+1.6,h+1,z-2,scene);rod([s.x-2,h,z-2],[s.x-2,h+3,z-2],.06,K.ink,scene)
   const win=new T.MeshBasicMaterial({color:0xffe7a3}),dim=M(0x31435e);for(let a=0;a<4;a++)for(let y=0;y<Math.floor((h-4.8)/1.6);y++)mesh(new T.PlaneGeometry(1.05,.95),(a*3+y*5+i)%3?win:dim,s.x-2.55+a*1.7,5.5+y*1.6,z+.52,scene).castShadow=false
   box(1.7,2.1,.2,K.ink,s.x,1.05,z+.5,scene);sign(s.short,s.meta,6.4,2,s.x,3.45,z+.9);solid(s.x,z-1.6,7.6,5.4,h)
  }
  if(s.zone==='education'){
   const w=5+i*1.05,h=2.6+i*1.1,col=[0xf6dfae,0xf2c98c,0xeeb27a,0xf6dfae][i%4],q=z-2.2;box(w,h,4,col,s.x,h/2,q,scene)
   const roof=mesh(new T.CylinderGeometry(0,1,1.5+i*.2,4,1),K.red,s.x,h+.75+i*.1,q,scene);roof.rotation.y=Math.PI/4;roof.scale.set(w*.78,1,3.3);roof.geometry.computeVertexNormals()
   for(let y=0;y<=Math.floor((h-2.3)/1.5);y++)for(let a=0;a<3+(i>1);a++)box(.75,.85,.1,0x3f7f95,s.x+(a-(2+(i>1))/2)*w/(4+(i>1)),h-.75-y*1.5,q+2.02,scene)
   for(let a=0;a<4;a++)cyl(.14,.16,1.5,K.white,s.x+(a-1.5)*.9,.75,q+2.5,scene);box(3.4,.22,1.1,K.white,s.x,1.6,q+2.4,scene)
   rod([s.x,h+1.4+i*.2,q],[s.x,h+3.6+i*.2,q],.05,K.ink,scene);const flag=box(1.2,.65,.05,[K.plate,0x4f7fb0,0xe8496f,K.plate][i%4],s.x+.62,h+3.25+i*.2,q,scene);tick.push((d,t)=>{if(!still)flag.rotation.y=Math.sin(t*3+i)*.25})
   sign(s.short,s.when,5.6,1.7,s.x+w/2+(i===3?-3.2:.2),2.2,z+1.6);solid(s.x,q,w,4.4,h+2)
  }
  if(s.zone==='skills'){
   sign(s.short,'',7.6,1.6,s.x,8.1,z-2.6);solid(s.x,z-2.7,7.6,.5,9)
   let k=0,n=1;while(n*(n+1)/2<s.tags.length)n++;const cols=[0xf2c078,0xf6dfae,0xf0a878],w=1.95,h=1.12;const total=n*(n+1)/2;let row=n,y=0;const items=[...s.tags];
   while(items.length){for(let a=0;a<row&&items.length;a++){const name=items.shift(),col=cols[(k++)%3],t=paint(256,148,(g,W,Hh)=>{g.fillStyle='#'+col.toString(16);g.fillRect(0,0,W,Hh);g.strokeStyle='#8a5636';g.lineWidth=12;g.strokeRect(6,6,W-12,Hh-12);g.fillStyle='#2b1738';wrap(g,name,W/2,Hh*.52,W*.82,Hh*.72,58)}),o=new T.Group(),m=box(w-.05,h-.02,1.1,col,0,0,0,o),f=new T.MeshLambertMaterial({map:t});m.material=[M(col),M(col),M(col),M(col),f,f];prop(o,new C.Box(new C.Vec3(w/2-.025,h/2-.005,.55)),s.x+(a-(row-1)/2)*w,y*h+h/2,z,.7,'skill')}row=Math.max(1,row-1);y++}
  }
  if(s.zone==='awards'){
   const h=[1.5,2.3,1.2][i%3],g=new T.Group();g.position.set(s.x,h,z);scene.add(g);cyl(2,2.2,h,K.white,s.x,h/2,z,scene,28);cyl(2.05,2.05,.25,K.red,s.x,h-.2,z,scene,28)
   const cup=new T.LatheGeometry([[.0,0],[.75,0],[.75,.22],[.35,.34],[.16,.6],[.16,1],[.5,1.25],[.85,1.75],[.98,2.5],[.86,2.5],[.72,1.8],[0,1.4]].map(p=>new T.Vector2(...p)),28),gold=new T.MeshStandardMaterial({color:0xffc22e,metalness:.35,roughness:.3,side:T.DoubleSide});mesh(cup,gold,0,0,0,g);for(const e of [-1,1]){const t=mesh(new T.TorusGeometry(.42,.09,8,18),gold,e*1.05,1.95,0,g);t.scale.x=.8}
   g.scale.setScalar(1.15);if(!still)tick.push((d,t)=>{g.rotation.y=t*.6+i});sign(s.short,s.meta,6.4,1.9,s.x,h+5.5,z-2.4);solid(s.x,z,4,4,h+3)
  }
 }
 // lighthouse at the contact stop
 const [lx,lz]=ZONES.contact,lh=new T.Group();lh.position.set(lx,0,lz-3);scene.add(lh);cyl(3,3.4,.9,0x9b7f78,0,.45,0,lh,20)
 for(let i=0;i<5;i++)cyl(2-i*.22-.22,2-i*.22,2.2,i%2?K.red:K.white,0,2+i*2.2,0,lh,24);cyl(1.6,1.6,.25,K.ink,0,12,0,lh,24);const lamp=mesh(new T.CylinderGeometry(.75,.75,1.5,16),new T.MeshBasicMaterial({color:0xfff3b0}),0,12.9,0,lh);lamp.castShadow=false;mesh(new T.ConeGeometry(1.3,1.3,20),K.red,0,14.3,0,lh);box(1,1.9,.2,K.ink,0,1.7,1.85,lh)
 const beam=new T.Group();beam.position.y=12.9;lh.add(beam);for(const s of [-1,1]){const g=new T.ConeGeometry(1.9,15,20,1,true);g.rotateZ(s*Math.PI/2);g.translate(s*7.6,0,0);beam.add(new T.Mesh(g,new T.MeshBasicMaterial({color:0xfff3b0,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide})))}tick.push(d=>{if(!still)beam.rotation.y+=d*.5})
 solids.push({x:lx,z:lz-3,r:3.3,h:15});sign('Get in touch','Email, LinkedIn, GitHub',6,2.1,lx+6.6,2.6,lz-1);solid(lx+6.6,lz-1,6,.6,4)
 // playground
 const [px,pz]=ZONES.playground;decal(4.2,15,px,pz-1,(g,w,h)=>{g.fillStyle='#f6dfae';g.fillRect(0,0,w,h);g.fillStyle='#e0b878';for(let i=1;i<7;i++)g.fillRect(i*w/7,0,5,h);g.fillStyle='#d8351c';g.fillRect(0,h*.86,w,30)})
 const pin=new T.LatheGeometry([[0,0],[.2,0],[.34,.55],[.32,.85],[.15,1.35],[.21,1.68],[.14,1.88],[0,1.92]].map(p=>new T.Vector2(...p)),16);for(let a=0;a<4;a++)for(let i=0;i<=a;i++){const o=new T.Group();mesh(pin,K.white,0,-.96,0,o);cyl(.2,.23,.12,K.red,0,.3,0,o);prop(o,new C.Cylinder(.2,.24,1.92,8),px+(i-a/2)*.92,.97,pz-4.5-a*.85,.5,'pin')}
 sign('Playground','Knock down the pins',6,1.9,px,3.6,pz-10.5);solid(px,pz-10.5,6,.5,5)
 for(let y=0;y<4;y++)for(let a=0;a<4-y;a++){const o=new T.Group();box(1.3,1.3,1.3,[0xe8496f,K.plate,0x4f7fb0,K.white][(a+y)%4],0,0,0,o);prop(o,new C.Box(new C.Vec3(.65,.65,.65)),px-9.5+(a-(3-y)/2)*1.34,.66+y*1.31,pz-3,.5,'block')}
 for(const [x,z] of [[8.6,40],[15.4,40],[8.6,58],[15.4,58],[-20,37],[-28,37],[4,-14],[-5,-14]]){const o=new T.Group();mesh(new T.ConeGeometry(.36,1.1,16),0xff7a1f,0,.05,0,o);cyl(.2,.25,.2,K.white,0,.1,0,o);box(.9,.1,.9,0xff7a1f,0,-.5,0,o);prop(o,new C.Box(new C.Vec3(.42,.55,.42)),x,.56,z,.3,'cone')}
 // pads
 for(const s of stations){const m=new T.Mesh(new T.RingGeometry(2.35,2.75,40),new T.MeshBasicMaterial({color:0xfff6e6,transparent:true,opacity:.95}));m.rotation.x=-Math.PI/2;m.position.set(s.x,.06,s.z);scene.add(m);s.ring=m;const a=mesh(new T.ConeGeometry(.42,.75,4),new T.MeshBasicMaterial({color:K.plate}),s.x,3,s.z,scene);a.rotation.x=Math.PI;s.arrow=a}
 tick.push((d,t)=>{for(const s of stations){s.arrow.position.y=3.1+(still?0:Math.sin(t*3+s.x)*.22);s.arrow.rotation.y+=still?0:d*1.5;s.arrow.visible=!s.seen}})
 // clouds and gulls drift above the sea
 const cm=M(0xfff1dc);for(let i=0;i<9;i++){const g=new T.Group(),a=i*.7;for(const [x,y,r2] of [[0,0,3],[3,.4,2.4],[-3,.2,2.2],[5,-.2,1.5]]){const b=mesh(new T.IcosahedronGeometry(r2,1),cm,x,y,0,g);b.scale.y=.55;b.castShadow=b.receiveShadow=false}g.position.set(Math.cos(a)*108,16+i%3*4,-40-Math.abs(Math.sin(a))*70);scene.add(g);if(!still)tick.push(d=>{g.position.x+=d*.8;if(g.position.x>130)g.position.x=-130})}
}

/* ---------- dirt bike and rider ---------- */
const bike={x:0,y:0,z:8.5,yaw:Math.PI,vx:0,vz:0,vy:0,pitch:0,roll:0,steer:0,air:false,spin:0,flip:0,fall:0,sus:0,sv:0,speed:0}
const B={}
function makeBike(){
 const root=new T.Group(),lean=new T.Group(),body=new T.Group();root.add(lean);lean.add(body);scene.add(root);const G=[];const P=body
 const wheel=(z,p)=>{const g=new T.Group();g.position.set(0,.5,z);p.add(g);const w=new T.Group();g.add(w);const tire=mesh(new T.TorusGeometry(.4,.115,10,26),K.dark,0,0,0,w);tire.rotation.y=Math.PI/2
  const knob=new T.InstancedMesh(new T.BoxGeometry(.2,.09,.09),M(K.dark),20),o=new T.Object3D();for(let i=0;i<20;i++){const a=i/20*6.283;o.position.set((i%2-.5)*.07,Math.sin(a)*.51,Math.cos(a)*.51);o.rotation.x=-a;o.updateMatrix();knob.setMatrixAt(i,o.matrix)}w.add(knob)
  const rim=mesh(new T.TorusGeometry(.31,.03,6,24),K.metal,0,0,0,w);rim.rotation.y=Math.PI/2;for(let i=0;i<8;i++){const a=i*Math.PI/8;rod([0,Math.sin(a)*.3,Math.cos(a)*.3],[0,-Math.sin(a)*.3,-Math.cos(a)*.3],.009,K.metal,w)}const hub=cyl(.08,.08,.2,K.metal,0,0,0,w);hub.rotation.z=Math.PI/2;return w}
 // forward is +z
 B.rear=wheel(-.78,P);const fork=new T.Group();fork.position.set(0,1.13,.5);fork.rotation.x=-.42;P.add(fork);const st=new T.Group();fork.add(st);B.fork=st
 const fw=new T.Group();st.add(fw);B.front=wheel(0,fw);B.front.parent.position.set(0,-.72,.03);for(const e of [-.13,.13]){rod([e,-.72,.03],[e,-.2,0],.045,K.metal,st);rod([e,-.3,0],[e,.12,0],.055,K.red,st)}
 rod([-.42,.24,-.1],[-.12,.14,0],.03,K.ink,st);rod([.12,.14,0],[.42,.24,-.1],.03,K.ink,st);rod([-.13,.14,0],[.13,.14,0],.035,K.ink,st);for(const e of [-1,1])rod([e*.42,.24,-.1],[e*.29,.2,-.06],.045,K.dark,st)
 const plate=(x,y,z,ry,s,p)=>{const m=new T.Mesh(new T.PlaneGeometry(s,s),new T.MeshBasicMaterial({map:paint(128,128,(g,W)=>{g.fillStyle='#fff';g.fillRect(0,0,W,W);g.fillStyle='#2b1738';wrap(g,'07',W/2,W*.54,W,W,110)}),side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=ry;p.add(m)}
 box(.28,.34,.06,K.white,0,.12,.1,st);plate(0,.12,.135,0,.26,st)
 const ff=box(.2,.04,.72,K.red,0,-.14,.2,st);ff.rotation.x=.3
 rod([0,.55,-.75],[0,.62,-.1],.055,K.metal,P);for(const e of [-.09,.09])rod([e,.5,-.78],[e,.6,-.12],.035,K.metal,P)
 box(.26,.36,.42,0x4a4055,0,.62,.08,P);for(let i=0;i<4;i++)box(.32,.025,.32,K.metal,0,.72+i*.05,.1,P)
 rod([0,1.12,.44],[0,.5,.3],.045,K.ink,P);rod([0,1.08,.4],[0,.85,-.5],.045,K.ink,P);rod([0,.5,.28],[0,.52,-.15],.045,K.ink,P);rod([0,.52,-.15],[0,.95,-.3],.045,K.ink,P)
 const tank=mesh(new T.SphereGeometry(.3,14,10),K.red,0,1.08,.18,P);tank.scale.set(.62,.62,1.05);for(const e of [-1,1]){const s=box(.035,.34,.5,K.red,e*.19,.98,.32,P);s.rotation.set(.35,e*.18,0);const sp=box(.03,.26,.42,K.white,e*.13,.93,-.52,P);sp.rotation.x=.2;plate(e*.15,.93,-.52,e*Math.PI/2,.22,P)}
 const seat=box(.22,.1,.86,K.ink,0,1.13,-.32,P);seat.rotation.x=.03;const tail=box(.2,.05,.55,K.red,0,1.12,-.92,P);tail.rotation.x=.2;box(.12,.06,.03,0xff5a3c,0,1.12,-1.2,P)
 rod([.12,.62,.25],[.18,.55,-.1],.035,K.metal,P);rod([.18,.6,-.1],[.2,.9,-.9],.075,K.metal,P,.055)
 // rider
 const r=new T.Group();P.add(r);B.rider=r;const blue=0x2f56b0,limb=(a,b,w,c,p=r)=>{rod(a,b,w,c,p,w*.86);mesh(new T.SphereGeometry(w,10,8),c,...a,p);mesh(new T.SphereGeometry(w*.86,10,8),c,...b,p)}
 for(const e of [-1,1]){limb([e*.13,1.26,-.36],[e*.25,1.05,.06],.115,blue);limb([e*.25,1.05,.06],[e*.22,.62,-.12],.095,K.white);box(.14,.13,.34,K.ink,e*.22,.55,-.06,r);limb([e*.24,1.78,-.05],[e*.38,1.5,.12],.08,K.plate);limb([e*.38,1.5,.12],[e*.38,1.38,.36],.07,K.plate);mesh(new T.SphereGeometry(.085,8,8),K.red,e*.38,1.37,.39,r)}
 limb([0,1.3,-.34],[0,1.74,-.08],.215,K.plate);box(.3,.34,.1,K.ink,0,1.62,-.33,r).rotation.x=.5
 const h=new T.Group();h.position.set(0,2.06,.08);r.add(h);B.head=h;const sh=mesh(new T.SphereGeometry(.235,18,14),K.white,0,0,0,h);sh.scale.set(.95,1,1.08);box(.25,.15,.2,K.white,0,-.12,.2,h);box(.33,.16,.08,K.ink,0,.02,.2,h);box(.27,.1,.03,0x6fd0ea,0,.02,.245,h);const v=box(.3,.035,.3,K.red,0,.19,.24,h);v.rotation.x=-.18;box(.1,.06,.42,K.red,0,.215,-.02,h)
 B.root=root;B.lean=lean;B.body=body
 // dust and tyre tracks
 const dust=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshLambertMaterial({color:0xd9825a,transparent:true,opacity:.75}),70),marks=new T.InstancedMesh(new T.PlaneGeometry(.2,.62).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x6d2a18,transparent:true,opacity:.35,depthWrite:false}),700);for(const m of [dust,marks]){m.frustumCulled=false;const o=new T.Matrix4().makeScale(0,0,0);for(let i=0;i<m.count;i++)m.setMatrixAt(i,o);scene.add(m)}
 B.dust={m:dust,p:Array.from({length:70},()=>({l:0})),n:0,acc:0};B.marks={m:marks,n:0,d:0}
}
const O=globalThis.THREE&&new T.Object3D()
function puff(x,y,z,n=1){const D=B.dust;if(still)return;while(n--){const p=D.p[D.n=(D.n+1)%70];Object.assign(p,{x:x+(Math.random()-.5)*.4,y:y+.15,z:z+(Math.random()-.5)*.4,vx:(Math.random()-.5)*1.6,vy:.8+Math.random()*1.3,vz:(Math.random()-.5)*1.6,l:1,s:.18+Math.random()*.24})}}

/* ---------- riding ---------- */
const key={},stick={x:0,y:0,on:false};let started=false,lastPad=null
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a))
function step(d){
 const b=bike;if(b.fall>0){b.fall-=d;b.vx*=1-3*d;b.vz*=1-3*d;b.x+=b.vx*d;b.z+=b.vz*d;b.y=ground(b.x,b.z);if(b.fall<=0){b.roll=0;b.vx=b.vz=0}return}
 let gas=(key.up?1:0)-(key.down?1:0),turn=(key.left?1:0)-(key.right?1:0),boost=key.boost
 const fx=Math.sin(b.yaw),fz=Math.cos(b.yaw);let f=b.vx*fx+b.vz*fz,l=b.vx*fz-b.vz*fx
 if(stick.on){const m=Math.hypot(stick.x,stick.y);if(m>.18){const df=wrapA(Math.atan2(stick.x,stick.y)-b.yaw);turn=clamp(df*2.2,-1,1);gas=Math.min(1,m*1.15)*(Math.abs(df)>.7&&Math.abs(f)>8?.1:Math.abs(df)>2.1?.45:1)}}
 b.steer=lerp(b.steer,turn,Math.min(1,d*8))
 const max=boost?25:17
 if(!b.air){
  const slope=(ground(b.x+fx,b.z+fz)-ground(b.x-fx,b.z-fz))/2
  if(gas>0)f+=gas*(boost?25:17)*Math.max(0,1-f/max)*d+(slope>0?slope*12*d:0);if(gas<0)f+=(f>.4?-30:-12*(1+f/6))*d
  f-=f*(gas?.12:1.5)*d;f-=slope*15*d;if(!gas&&Math.abs(f)<.35&&Math.abs(slope)<.35)f=0;if(f>max)f-=(f-max)*2*d
  l*=Math.exp(-d*(Math.abs(f)>9&&Math.abs(b.steer)>.6?3.6:8))
  b.yaw+=b.steer*(3/(1+Math.abs(f)*.03))*clamp(f/4.5,-1,1)*d
  b.vx=fx*f+fz*l;b.vz=fz*f-fx*l
  const nx=b.x+b.vx*d,nz=b.z+b.vz*d,g0=ground(b.x,b.z),g1=ground(nx,nz),gv=(g1-g0)/d
  if(key.jump){b.vy=Math.max(0,gv)+7;b.air=true;key.jump=0;b.flip=0;b.y=g0+.02;hop()}
  else if(gv<b.vy-22*d-.35&&b.vy>.8){b.air=true;b.flip=0}
  else{b.vy=gv;b.y=g1;const p=Math.atan2(ground(nx+fx*.78,nz+fz*.78)-ground(nx-fx*.78,nz-fz*.78),1.56);b.pitch=lerp(b.pitch,p+(gas>0&&f<6?.07*gas:0),Math.min(1,d*16))}
  B.dust.acc+=d*(gas>0?10+Math.abs(l)*14:Math.abs(l)*10);if(Math.abs(f)>2)while(B.dust.acc>1){B.dust.acc--;puff(b.x-fx*.8,b.y,b.z-fz*.8)}
  B.marks.d+=Math.abs(f)*d;if(B.marks.d>.5&&g1>-.9){B.marks.d=0;for(const e of [-.8]){const x=nx+fx*e,z=nz+fz*e;O.position.set(x,ground(x,z)+.035,z);O.rotation.set(0,b.yaw,0);O.scale.setScalar(1);O.updateMatrix();B.marks.m.setMatrixAt(B.marks.n=(B.marks.n+1)%700,O.matrix);B.marks.m.instanceMatrix.needsUpdate=true}}
 }else{
  b.vy-=22*d;b.y+=b.vy*d;b.yaw+=b.steer*1.5*d
  const ahead=Math.atan2(b.vy*.55,Math.max(5,Math.abs(f)));if(key.down&&!stick.on||key.trick){b.pitch+=7*d;b.flip+=7*d}else b.pitch=b.pitch+wrapA(ahead-b.pitch)*Math.min(1,d*3.5)
  const g=ground(b.x,b.z);if(b.y<=g&&b.vy<=6){b.y=g;b.air=false;const p=Math.atan2(ground(b.x+fx*.78,b.z+fz*.78)-ground(b.x-fx*.78,b.z-fz*.78),1.56),hit=-b.vy
   if(Math.abs(wrapA(b.pitch-p))>1.45){b.fall=1.1;toast('Wipeout!');thud(70,.25)}else{if(b.flip>4.6)toast(b.flip>10.5?'Double backflip!':'Backflip!');b.sv-=Math.min(hit*.22,2.2)}
   b.pitch=wrapA(b.pitch);b.vy=0;if(hit>5)puff(b.x,b.y,b.z,10)}
 }
 b.x+=b.vx*d;b.z+=b.vz*d
 for(const s of solids){if(b.y>s.h)continue;if(s.r){const x=b.x-s.x,z=b.z-s.z,q=Math.hypot(x,z),m=s.r+.55;if(q<m&&q>.001)bump(x/q,z/q,m-q)}else{const x=b.x-s.x,z=b.z-s.z,w=s.w+.55,e=s.d+.55;if(Math.abs(x)<w&&Math.abs(z)<e){const ox=w-Math.abs(x),oz=e-Math.abs(z);ox<oz?bump(Math.sign(x)||1,0,ox):bump(0,Math.sign(z)||1,oz)}}}
 b.speed=b.vx*fx+b.vz*fz;b.sv+=(-b.sus*170-b.sv*13)*d;b.sus=clamp(b.sus+b.sv*d,-.16,.1);b.spin+=b.speed*d/.5
 b.roll=lerp(b.roll,-b.steer*clamp(b.speed/15,-.2,1)*.62,Math.min(1,d*8))
 if(b.y<-1.75||Math.hypot(b.x,b.z)>R+16){toast('Splash!');thud(160,.3);const p=lastPad||{x:0,z:8.5};place(p.x,p.z+1.5)}
}
function bump(nx,nz,p){const b=bike;b.x+=nx*p;b.z+=nz*p;const v=b.vx*nx+b.vz*nz;if(v<0){b.vx-=nx*v*1.3;b.vz-=nz*v*1.3;if(v<-7)thud(90,.12)}}
function place(x,z,yaw=Math.PI){Object.assign(bike,{x,z,yaw,vx:0,vz:0,vy:0,air:false,fall:0,pitch:0,roll:0,steer:0});bike.y=ground(x,z)}
function pose(d){
 const b=bike;B.root.position.set(b.x,b.y,b.z);B.root.rotation.set(0,b.yaw,0);B.lean.rotation.set(-b.pitch,0,b.fall>0?1.45*Math.min(1,(1.1-b.fall)*5):b.roll,'YXZ');B.body.position.y=b.sus*.5
 // flips turn around the middle of the bike instead of the ground
 const off=b.air?1:0;B.lean.position.y=off*(1-Math.cos(b.pitch))*.9;B.fork.rotation.y=b.steer*.42;B.front.rotation.x=B.rear.rotation.x=b.spin
 const up=b.air?.13:0;B.rider.position.y=lerp(B.rider.position.y,up+b.sus,Math.min(1,d*9));B.rider.rotation.z=-b.roll*.3;B.rider.position.z=lerp(B.rider.position.z,b.pitch>.2?.08:b.speed>12?.05:0,d*6);B.head.rotation.y=b.steer*.45
 const D=B.dust;D.p.forEach((p,i)=>{if(p.l>0){p.l-=d*1.5;p.x+=p.vx*d;p.y+=p.vy*d;p.z+=p.vz*d}const s=p.l>0?p.s*Math.sin(Math.min(1,(1-p.l)*1.2+.25)*Math.PI*.9+.2)*1.4:0;O.position.set(p.x||0,p.y||0,p.z||0);O.rotation.set(0,0,0);O.scale.setScalar(Math.max(0,s));O.updateMatrix();D.m.setMatrixAt(i,O.matrix)});D.m.instanceMatrix.needsUpdate=true
}

/* ---------- camera and stops ---------- */
const look=new T.Vector3(0,1,2),eye=new T.Vector3(2,9,24);let zoom=1,active=null,closed=null,pinned=0
function view(d){
 const w=innerWidth,h=innerHeight,tall=h>w,t=new T.Vector3(bike.x+bike.vx*.2,bike.y*.6+1.1,bike.z+bike.vz*.2);let dist=(tall?25:19.5)*zoom,ox=.17,oy=.6
 if(!started){ // low three-quarter view of the rider before the start
  look.set(bike.x+(tall?.35:1.9),tall?2.9:1.75,bike.z);eye.set(bike.x+(tall?2.6:3.4),1.5,bike.z-(tall?8.6:6.2));cam.position.copy(eye);cam.lookAt(look);sun.target.position.set(0,0,8);sun.position.set(-24,30,-20);return}
 if(active){const s=active,board=s.zone!=='home'&&s.zone!=='contact';t.lerp(new T.Vector3(s.x,board?3:2.5,s.z-3),.6);dist=(tall?29:21)*zoom;oy=.42;if(!tall&&w>820)t.x+=4.6;if(tall)t.y+=4.4;ox=.06}
 look.lerp(t,1-Math.exp(-d*4));const e=new T.Vector3(ox,oy,1).normalize().multiplyScalar(dist).add(look);eye.lerp(e,1-Math.exp(-d*4.5));cam.position.copy(eye);cam.lookAt(look)
 sun.target.position.set(look.x,0,look.z);sun.position.set(look.x-26,38,look.z+24)
}
function stops(){
 let s=null;for(const q of stations)if(Math.hypot(q.x-bike.x,q.z-bike.z)<(q===active?5.2:3))s=q
 if(!s){closed=null;if(active&&performance.now()>pinned)hide();return}
 if(s!==active&&s!==closed)show(s)}
function body(s){
 if(s.contact)return `<p>I’m looking for an entry-level role in software development, AI or cybersecurity.</p><p class="meta addr">${EMAIL}</p><div class="links"><a class="btn" href="mailto:${EMAIL}">Email me</a><a class="btn" href="https://linkedin.com/in/kaushikdb" target="_blank" rel="noopener">LinkedIn</a><a class="btn" href="https://github.com/NEXxUS-07" target="_blank" rel="noopener">GitHub</a><a class="btn" href="${esc(resume)}" download>Résumé</a></div>`
 return (s.image?`<img src="${esc(s.image)}" alt="" width="1672" height="941">`:'')+(s.meta?`<p class="meta">${esc(s.meta)}</p>`:'')+(s.tags?`<div class="tags">${s.tags.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:'')+(s.text||'').split('\n').filter(Boolean).map(p=>`<p>${esc(p)}</p>`).join('')+(s.link?`<div class="links"><a class="btn" href="${esc(s.link)}" target="_blank" rel="noopener">View project</a></div>`:'')}
let resume='assets/Kaushik-DB.pdf'
function show(s){active=lastPad=s;closed=null;if(!s.seen){s.seen=true;s.ring.material.color.set(K.plate);thud(620,.14);count()}$('#card h2').textContent=s.title;$('#card .body').innerHTML=body(s);$('#card .body').scrollTop=0;$('#card').hidden=false}
function hide(){active=null;$('#card').hidden=true}
function count(){const n=stations.filter(s=>s.seen).length;$('#found').innerHTML=`<b>${n}</b>/${stations.length} <span>stops found</span>`;if(n===stations.length)toast('Every stop found!')}
let toastT;function toast(t){$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>$('#toast').hidden=true,1500)}
function start(){if(started||$('#go').disabled)return;started=true;$('#intro').hidden=true;document.body.classList.add('riding')}
function visit(s){start();place(s.x,s.z+.4);look.set(s.x,2,s.z);eye.set(s.x+2,12,s.z+18);hide();show(s)}
let struck=0
function strike(){const n=props.filter(p=>p.kind==='pin'&&p.b.position.distanceTo(p.home[0])>.45).length;if(n===10&&struck<10)toast('Strike!');struck=n}
function reset(){for(const p of props){p.b.position.copy(p.home[0]);p.b.quaternion.copy(p.home[1]);p.b.velocity.setZero();p.b.angularVelocity.setZero();p.b.aabbNeedsUpdate=true;p.b.sleep();sync(p)}struck=0;const p=lastPad;p?place(p.x,p.z+1):place(0,8.5)}

/* ---------- sound ---------- */
let ac,osc,osc2,amp,loud=false
function thud(f,t){if(!loud)return;const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(f,ac.currentTime);o.frequency.exponentialRampToValueAtTime(f*(f>300?1.5:.5),ac.currentTime+t);g.gain.setValueAtTime(.16,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+t);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+t)}
const hop=()=>thud(320,.15)
function engine(){if(!ac)return;const v=Math.abs(bike.speed),gear=v%6/6,f=46+gear*46+v*2.4+(bike.air?35:0);osc.frequency.setTargetAtTime(f,ac.currentTime,.05);osc2.frequency.setTargetAtTime(f*.5,ac.currentTime,.05);amp.gain.setTargetAtTime(loud&&started&&!paused?(key.up||stick.on?.055:.024):0,ac.currentTime,.08)}
$('#sound').onclick=e=>{try{if(!ac){ac=new AudioContext();osc=ac.createOscillator();osc2=ac.createOscillator();osc.type='sawtooth';osc2.type='square';const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=520;amp=ac.createGain();amp.gain.value=0;osc.connect(f);osc2.connect(f);f.connect(amp).connect(ac.destination);osc.start();osc2.start()}ac.resume();loud=!loud}catch{}$('#sound').textContent=loud?'Sound on':'Sound off';$('#sound').setAttribute('aria-pressed',loud);if(e.detail)e.currentTarget.blur()}

/* ---------- controls ---------- */
const codes={KeyW:'up',ArrowUp:'up',KeyS:'down',ArrowDown:'down',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',ShiftLeft:'boost',ShiftRight:'boost',Space:'jump'}
addEventListener('keydown',e=>{if($('#map').open||e.ctrlKey||e.metaKey||e.altKey)return;const on=e.target.closest?.('a,button');if(e.code==='Escape'&&active){closed=active;hide();return}if(e.code==='KeyM'){openMap();return}if(e.code==='KeyR'){reset();return}if(e.code==='Enter'&&!on){start();return}
 const k=codes[e.code];if(!k||k==='jump'&&on)return;e.preventDefault();start();if(k==='jump'){if(e.repeat)return;if(bike.air){key.trick=1;return}key.jump=1;setTimeout(()=>key.jump=0,140);return}key[k]=1})
addEventListener('keyup',e=>{const k=codes[e.code];if(k==='jump')key.trick=0;else if(k)key[k]=0})
const release=()=>{for(const k in key)key[k]=0;stick.on=false;stick.x=stick.y=0;$('#stick i').style.transform=''};addEventListener('blur',release)
const pad=$('#stick'),aim=e=>{const r=pad.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/46,y=(e.clientY-r.top-r.height/2)/46;const m=Math.hypot(x,y);if(m>1){x/=m;y/=m}Object.assign(stick,{x,y,on:true});$('#stick i').style.transform=`translate(${x*36}px,${y*36}px)`}
pad.onpointerdown=e=>{e.preventDefault();try{pad.setPointerCapture(e.pointerId)}catch{}aim(e)};pad.onpointermove=e=>{if(stick.on)aim(e)};pad.onpointerup=pad.onpointercancel=()=>{stick.on=false;stick.x=stick.y=0;$('#stick i').style.transform=''}
const hold=(b,a,z)=>{b.onpointerdown=e=>{e.preventDefault();try{b.setPointerCapture(e.pointerId)}catch{}a()};b.onpointerup=b.onpointercancel=z;b.oncontextmenu=e=>e.preventDefault()}
hold($('#tBoost'),()=>key.boost=1,()=>key.boost=0);hold($('#tJump'),()=>{if(bike.air)key.trick=1;else{key.jump=1;setTimeout(()=>key.jump=0,140)}},()=>key.trick=0)
if(matchMedia('(any-pointer:coarse)').matches)document.body.classList.add('coarse');addEventListener('touchstart',()=>document.body.classList.add('coarse'),{once:true,passive:true})
$('#world').addEventListener('wheel',e=>{zoom=clamp(zoom*(1+Math.sign(e.deltaY)*.08),.65,1.7)},{passive:true})
$('#go').onclick=e=>{start();e.currentTarget.blur()};$('#card button').onclick=e=>{closed=active;hide();e.currentTarget.blur()};$('#reset').onclick=e=>{start();reset();if(e.detail)e.currentTarget.blur()}
function openMap(){
 release();const cv=$('#chart canvas'),g=cv.getContext('2d'),n=cv.width=cv.height=760,k=n/210,at=v=>n/2+v*k;g.fillStyle='#1f9aa0';g.fillRect(0,0,n,n);g.save();g.beginPath();for(let i=0;i<=160;i++){const a=i/160*Math.PI*2,d=R+1+3*Math.sin(a*5)+2*Math.sin(a*9+2);g.lineTo(at(Math.cos(a)*d),at(Math.sin(a)*d))}g.clip();g.drawImage(mapTex.image,n/2-HALF*k,n/2-HALF*k,N*k,N*k);g.restore()
 for(const s of stations){g.fillStyle=s.seen?'#ffd23f':'#fff';g.strokeStyle='#2b1738';g.lineWidth=5;g.beginPath();g.arc(at(s.x),at(s.z),10,0,7);g.fill();g.stroke()}
 g.font=`700 32px ${FONT}`;g.textAlign='center';g.lineWidth=8;g.lineJoin='round';for(const z in ZONES){const x=clamp(at(ZONES[z][0]),70,n-70),y=at(ZONES[z][1])-14;g.strokeStyle='#2b1738';g.strokeText(LABEL[z],x,y);g.fillStyle='#fff';g.fillText(LABEL[z],x,y)}
 g.fillStyle='#d8351c';g.strokeStyle='#fff';g.lineWidth=6;g.beginPath();g.arc(at(bike.x),at(bike.z),13,0,7);g.stroke();g.fill()
 $('#list').innerHTML=Object.keys(ZONES).filter(z=>z!=='playground').map(z=>`<h3>${LABEL[z]}</h3><div>${stations.map((s,i)=>s.zone===z?`<button data-i="${i}" class="${s.seen?'seen':''}">${esc(s.title)}</button>`:'').join('')}</div>`).join('')+'<h3>Playground</h3><div><button data-i="play">Bowling and jumps</button></div>'
 $('#map').showModal()}
$('#mapBtn').onclick=openMap;$('#mapX').onclick=()=>$('#map').close()
$('#list').onclick=e=>{const i=e.target.closest('button')?.dataset.i;if(!i)return;$('#map').close();if(i==='play'){start();hide();place(ZONES.playground[0],ZONES.playground[1]+9)}else visit(stations[i])}
// keep older links such as /#projects and /#case2 working
function route(){const h=location.hash.slice(1),c=/^case(\d+)$/.exec(h),z={about:'home',home:'',certifications:'awards'}[h]??h;const s=c?stations.filter(q=>q.zone==='projects')[c[1]-1]:stations.find(q=>q.zone===z);if(s)visit(s)}

/* ---------- loop ---------- */
let paused=false,last=0,time=0,acc=0,slow=0,ratio=Math.min(2,devicePixelRatio||1)
function size(){ren.setPixelRatio(ratio);ren.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.fov=innerHeight>innerWidth?48:40;cam.updateProjectionMatrix()}
function advance(d){
 time+=d;const n=Math.max(1,Math.ceil(d*120));for(let i=0;i<n;i++)step(d/n)
 bikeBody.position.set(bike.x,bike.y+.85,bike.z);bikeBody.velocity.set(bike.vx,bike.vy,bike.vz);bikeBody.quaternion.setFromEuler(0,bike.yaw,0);bikeBody.aabbNeedsUpdate=true
 world.step(1/60,d,3);for(const p of props)if(p.b.sleepState!==C.Body.SLEEPING)sync(p)
 pose(d);if(started){stops();strike()}for(const f of tick)f(d,time);view(d);engine()}
function frame(t){
 requestAnimationFrame(frame);if(paused||$('#map').open){last=t;return}const raw=(t-last)/1000;last=t;advance(clamp(raw,.001,.05));ren.render(scene,cam)
 // drop resolution, then shadows, when frames run long
 if(raw<.5){slow=raw>.024?slow+1:Math.max(0,slow-.6);if(slow>70){slow=0;if(ratio>1){ratio=Math.max(1,ratio-.5);size()}else if(ratio>.75){ratio=.75;size()}else if(sun.castShadow)sun.castShadow=false}}}
document.addEventListener('visibilitychange',()=>{paused=document.hidden;release();engine()})
async function boot(){
 const [c]=await Promise.all([load(),document.fonts.load(`700 40px BC`),document.fonts.load('italic 800 40px BC')]);resume=asset(c.resume,resume);$('#cv').href=resume
 ren=new T.WebGLRenderer({canvas:$('#world'),antialias:true,powerPreference:'high-performance'});ren.shadowMap.enabled=true;ren.shadowMap.type=T.PCFSoftShadowMap;cam=new T.PerspectiveCamera(40,1,.5,420)
 $('#world').addEventListener('webglcontextlost',()=>location.replace('reading.html'))
 layout(c);const geo=terrain();build(c,geo);makeBike();place(0,8.5);bike.yaw=Math.PI;count();size();addEventListener('resize',size)
 for(let i=0;i<60;i++)view(.1);pose(.016);ren.render(scene,cam);$('#go').disabled=false;$('#go').textContent='Start riding';route();addEventListener('hashchange',route)
 if(debug)globalThis.ride={bike,key,stick,stations,solids,props,place,visit,advance,start,reset,ground,ZONES,paths,render:()=>ren.render(scene,cam),info:()=>ren.info.render,stop:()=>paused=true}
 requestAnimationFrame(t=>{last=t;frame(t)})}
boot().catch(e=>{console.error(e);location.replace('reading.html')})
