const $=id=>document.getElementById(id),main=document.querySelector('main'),panel=$('panel'),article=panel.querySelector('article');
const pages=[
 ['home','Kaushik DB','Puttur, India · Class of 2027','I build AI tools and full-stack apps with a focus on security.','Explore projects ↓'],
 ['projects','SkinFair AI','01 / Machine learning','My skin analysis model reached 77.4% balanced accuracy on 1,503 held-out dermoscopy images.','Explore the results'],
 ['nexxsnap','NEXXSNAP','02 / Chrome extension','Capture a bug, mark up the screenshot and export a report without sending data out of the browser.','Explore the extension'],
 ['wifi','WiFi Monitoring','03 / Networking · README preview','A Python and Scapy toolkit for discovering devices and making sense of network traffic.','Explore the toolkit'],
 ['security','Steganography','04 / Related repository · NWExX','I combined information gathering, vulnerability scanning and testing tools in one Python project.','View project'],
 ['experience','Experience','2024 – 2025 · Internships','From building web applications at Zephyr to assessing web vulnerabilities with Internshala Trainings.','View internships'],
 ['skills','Technical skills','Engineering · AI · Security','I work across the stack, from training models in PyTorch to testing applications with Playwright.','Browse skills'],
 ['education','Education','2024 – 2027 · Nitte','I’m pursuing a B.Tech in Information Science and Engineering at NMAM Institute of Technology.','View education'],
 ['awards','Recognition','Certifications & awards','I received the Best Intern award at Zephyr and scored 88% in Ethical Hacking with AI training.','View credentials'],
 ['contact','Get in touch','Puttur, Karnataka · India','I’m looking for an entry-level role in software development, machine learning or cybersecurity.','Contact me']
];
if(projects){
 pages.splice(1,4,...projects.map((x,i)=>[i?(['','nexxsnap','wifi','security'][i]||'exhibit-'+(i+1)):'projects',esc(x.title),String(i+1).padStart(2,'0')+' / '+esc(x.category),esc(x.summary),'View project']))
 for(const [key,id] of [['experience',1],['skills',2],['awards',4]]){
 const page=pages[projects.length+id]
 page[2]=published[key].length+' entries'
 page[3]=published[key].slice(0,3).map(x=>esc(x.title)).join(' · ')
 }
 if(!projects.length){pages[0][4]='Explore experience ↓';document.querySelectorAll('a[href="#projects"]').forEach(a=>a.hidden=true)}
}
const count=projects?.length??4,lastPage=pages.length-1
const imageFor=i=>projects?projects[i-1].image:'museum/archive/'+i+'.jpg'
const sceneIndex=i=>i<=count?(i?1+(i-1)%4:0):i-count+4
const pad=n=>String(n).padStart(2,'0'),templates=document.querySelectorAll('template');
const preference=matchMedia('(prefers-reduced-motion: reduce)');
let manual=null;
try{manual=localStorage.getItem('kaushik-motion')}catch{}
const reduced={get matches(){return manual===null?preference.matches:manual==='off'}};
function syncMotion(){resumeFX();
 $('motion').textContent=reduced.matches?'Motion off':'Motion on';
 $('motion').setAttribute('aria-pressed',String(!reduced.matches));
 $('motion').setAttribute('aria-label',reduced.matches?'Enable animation':'Reduce motion');
 if(reduced.matches){tx=ty=mx=my=0}engine?.resize();schedule()
}
$('motion').onclick=()=>{
 manual=reduced.matches?'on':'off';
 try{localStorage.setItem('kaushik-motion',manual)}catch{}
 syncMotion()
};
preference.addEventListener('change',syncMotion);
function caseTools(i){
 const orig=projects?projects[i-1].orig:i;if(orig)enhanceCase(orig,article);
 const foot=document.createElement('div');foot.className='caseFoot';
 foot.innerHTML='<button>Copy project link</button><button>Next project →</button>';article.append(foot);
 const url=new URL(location.href);url.hash='case'+i;history.replaceState(null,'',url);
 foot.firstChild.onclick=async()=>{
 try{await navigator.clipboard.writeText(url.href);foot.firstChild.textContent='Copied ✓'}catch{
 const field=document.createElement('input');field.setAttribute('aria-label','Project link');field.readOnly=true;field.value=url.href;foot.firstChild.replaceWith(field);field.select()
 }
 };
 foot.lastChild.onclick=()=>{const k=i%count+1;scrollTo({top:k*unit,behavior:'instant'});goal=scrollPos=k;schedule();show(k)}
}
function show(i){
 if(i>0&&i<=count&&!reduced.matches&&!settings.save){document.body.classList.remove('jumping');void document.body.offsetWidth;document.body.classList.add('jumping');setTimeout(()=>document.body.classList.remove('jumping'),680)}
 $('category').textContent=i?pages[i][2]:'Portfolio index';
 if(i){
 article.innerHTML=(i<=count?'<img class="print" alt="" src="'+imageFor(i)+'">':'')+templates[i-1].innerHTML;
 if(i<=count){
  caseTools(i)
  if(!projects&&i>=3){
   const note=document.createElement('p')
   note.textContent=i===3?'This preview shows the NetVision README.':'The preview shows the related NWExX Stego Linker README. The assessment work below is described separately.'
   article.querySelector('img').after(note)
  }
  const bookLink=document.createElement('button');bookLink.textContent='Read in portfolio book →'
  bookLink.onclick=()=>{panel.close();window.openArchive(i)}
  article.append(bookLink)
 }
 if($('copy'))$('copy').onclick=async()=>{try{await navigator.clipboard.writeText('kaushikdb2004@gmail.com');$('copy').textContent='Copied ✓'}catch{$('copy').textContent='kaushikdb2004@gmail.com'}};
 }else article.innerHTML=pages.map(([id,name],k)=>'<a class="jump" href="#'+id+'">'+pad(k+1)+' &nbsp; '+name+'</a>').join('')+'<button data-activity>GitHub activity ↗</button><a href="reading.html">Recruiter view</a><a href="'+resume+'"  download>Download résumé</a>';
 stopFX();if(!panel.open)panel.showModal();panel.scrollTop=0;$('close').focus({preventScroll:true})
}
$('menu').onclick=()=>show(0);$('close').onclick=()=>panel.close();
panel.onclose=()=>{if(/^#case\d+$/.test(location.hash))history.replaceState(null,'','#'+pages[current][0]);schedule()};panel.onclick=e=>{if(e.target===panel||e.target.closest('.jump'))panel.close()};
const sections=pages.map(([id,name,meta,body,action],i)=>{
 const s=document.createElement('section');s.id=id;s.inert=true;const tag=i?'h2':'h1';
 s.innerHTML='<div class="copy"><div class="eyebrow">'+meta+'</div><'+tag+'>'+name+'</'+tag+'><p>'+body+'</p><div class="actions"><button class="primary">'+action+'</button>'+(!i||i===lastPage?'<a download href="'+resume+'" >Résumé ↓</a>':projects?(projects[i-1]?.link||''):i===2?'<a href="https://github.com/NEXxUS-07/NEXXSNAP">GitHub ↗</a>':'')+'</div></div>'+(i?'<button tabindex="-1" class="inspect" aria-label="Open '+name+'"></button>':'');
 if(!i)s.querySelector('.copy').insertAdjacentHTML('beforeend','<div class="social"><button data-activity>GitHub ✦</button><a href="https://linkedin.com/in/kaushikdb">LinkedIn ↗</a><a href="mailto:kaushikdb2004@gmail.com">Email ↗</a></div>');
 s.querySelectorAll('button').forEach(b=>b.onclick=()=>i?show(i):go(1));
 if(i===lastPage){
 const inspect=s.querySelector('.inspect');inspect.onclick=()=>window.openArchive?.();inspect.setAttribute('aria-label','Open portfolio book')
 const b=document.createElement('button');b.textContent='Open book';b.onclick=inspect.onclick;s.querySelector('.actions').prepend(b)
 }
 if(i===count+2&&!published){
 const tools=document.createElement('div');tools.className='tech';
 ['Py','JS','SQL','Git'].forEach((v,j)=>{const b=document.createElement('button');b.textContent=v;b.title=['Python','JavaScript','SQL','Git'][j];b.onclick=()=>{show(count+2);const row=article.querySelectorAll('.row')[j<2?0:3];row.classList.add('selected');row.scrollIntoView({block:'center'})};tools.append(b)});s.append(tools)
 }
 if(i===1&&!projects){
  s.querySelector('.copy p').textContent='Skin analysis across web, desktop and Android.'
  s.querySelector('.actions').insertAdjacentHTML('beforebegin','<div class="metrics"><div>77.4%<small>Balanced accuracy</small></div><div>1,503<small>Test images</small></div></div>')
 }
 main.append(s);$('rail').insertAdjacentHTML('beforeend','<a href="#'+id+'" aria-label="'+name+'" title="'+name+'"></a>');return s
});
let skyTimer,current=-1,unit,portrait,scrollPos,goal=0,mx=0,my=0,tx=0,ty=0,pending=0,previous=0,engine;
function go(i){i=Math.min(lastPage,Math.max(0,i));history.replaceState(null,'','#'+pages[i][0]);scrollTo({top:i*unit,behavior:reduced.matches?'instant':'smooth'})}
document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#"]');if(a){e.preventDefault();go(pages.findIndex(p=>p[0]===a.hash.slice(1)))}});
$('prev').onclick=()=>go(current<=0?lastPage:current-1);$('next').onclick=()=>go(current===lastPage?0:current+1);
addEventListener('keydown',e=>{if(document.querySelector("dialog[open]"))return;if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(current+(e.key==='ArrowRight'?1:-1))}});
function schedule(){if(!pending)pending=requestAnimationFrame(tick)}
function resize(){
 unit=sections[0].getBoundingClientRect().height;portrait=innerHeight>innerWidth||innerWidth<=820&&innerHeight>530;document.body.classList.toggle('stack',portrait);
 goal=scrollPos=Math.min(lastPage,Math.max(0,scrollY/unit));engine?.resize();schedule()
}
function tick(t){
 pending=0;
 const dt=Math.min(125,t-previous);previous=t;
 const mix=reduced.matches?1:1-Math.exp(-dt/45);
 scrollPos=reduced.matches||!scrolling||Math.abs(goal-scrollPos)>.85?goal:scrollPos+(goal-scrollPos)*(1-Math.exp(-dt/31));mx+=(tx-mx)*mix;my+=(ty-my)*mix;
 if(Math.abs(goal-scrollPos)<.0006)scrollPos=goal;
 const i=Math.round(scrollPos);
 if(scrollPos===goal&&!panel.open&&location.hash!==('#'+pages[i][0])&&Math.abs(i-goal)<.005)history.replaceState(null,'','#'+pages[i][0]);
 if(i!==current){
 current=i;mixScore(sceneIndex(i));$('status').textContent=pad(i+1)+' / '+pages.length;
 sections.forEach((s,k)=>{s.inert=i!==k;$('rail').children[k].toggleAttribute('aria-current',k===i);s.style.visibility=k===i?'visible':'hidden'})
 }
 const d=scrollPos-i;
 const copy=sections[i].firstChild;
 copy.style.opacity=reduced.matches?1:Math.max(.14,Math.min(1,(.58-Math.abs(d))*3.25));
 copy.style.transform='translate3d(0,calc(-50% + '+(reduced.matches?0:-d*85)+'px),0)';
 engine.draw(reduced.matches?i:scrollPos,mx,my,dt);
 if(!reduced.matches&&!document.querySelector('dialog[open]')&&!document.hidden&&scrollPos===0&&!scrolling){
 if(document.body.dataset.renderer==='cpu'){
   clearTimeout(skyTimer)
   if(novaEnd>t)skyTimer=setTimeout(schedule,350)
 }
 else schedule()
 }

 
 if(goal!==scrollPos||Math.abs(tx-mx)+Math.abs(ty-my)>.001)schedule()
}
let settle,resizeTimer;
function markScroll(){
 scrolling=true;clearTimeout(settle);
 settle=setTimeout(()=>{scrolling=false;resumeFX();schedule()},180)
}
addEventListener('scroll',()=>{goal=Math.min(lastPage,Math.max(0,scrollY/unit));markScroll();schedule()},{passive:true});
addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(resize,125)});
function reset(){tx=ty=0;schedule()}
document.documentElement.onpointerleave=reset;
addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||panel.open||reduced.matches||settings.save||scrolling)return;
 tx=e.clientX/innerWidth-.5;ty=e.clientY/innerHeight-.5;schedule()
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
function build(){
 const T=THREE,canvas=document.querySelector('canvas'),r=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance'});
 const gl=r.getContext(),limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(54,1,.08,32);
 scene.fog=new T.Fog(0x050404,5.8,20);scene.background=new T.Color(0x050404);
 const tex=new T.TextureLoader(),textures={};
 function loaded(){lastScene=-1;if(!scrolling)schedule()}

 function load(path){if(!textures[path]){const m=tex.load(path,loaded,undefined,loaded);m.colorSpace=T.SRGBColorSpace;textures[path]=m}return textures[path]}
 const basic=(color,map)=>new T.MeshBasicMaterial({color,map:map||null,side:T.DoubleSide});
 // A moving reflection of the studio sky on brass and enamel.
 const skyData=new Uint8Array(256*128*4);
 for(let j=0;j<128;j++)for(let i=0;i<256;i++){
 const v=Math.sin(i/256*6.2832)*.12+j/128;
 const line=Math.exp(-220*(v-.53)**2)+.33*Math.exp(-43*(v-.29)**2);
 skyData.set([Math.min(255,245*line),Math.min(255,210*line+12),Math.min(255,177*line+26),255],4*(j*256+i))
 }
 const studio=new T.DataTexture(skyData,256,128);studio.mapping=T.EquirectangularReflectionMapping;studio.needsUpdate=true;
 const alloys=new Map();
 const metal=(color)=>{
 const glossy=new T.MeshPhongMaterial({color,shininess:46,specular:0xffddac,envMap:studio,reflectivity:.2,combine:T.AddOperation});
 const matte=new T.MeshLambertMaterial({color,emissive:new T.Color(color).multiplyScalar(.16)});
 alloys.set(glossy,[matte,glossy]);alloys.set(matte,[matte,glossy]);return glossy
 };
 const gold=metal(0xbb8241),rim=metal(0xf5d498),dark=metal(0x422817),blue=metal(0x216275);
 function add(group,geo,mat,x=0,y=0,z=0){
 const mesh=new T.Mesh(geo,mat);mesh.position.set(x,y,z);group.add(mesh);return mesh
 }
 const cube=new T.BoxGeometry(),sphere=new T.SphereGeometry(1,64,40);
 function box(g,m,x,y,z,a,b,c){let o=add(g,cube,m,x,y,z);o.scale.set(a,b,c);return o}
 function ball(g,m,x,y,z,s){const o=add(g,sphere,m,x,y,z);o.scale.setScalar(s);return o}
 function ring(g,m,s,t=.025){return add(g,new T.TorusGeometry(s,t,12,160),m)}
 const light=new T.DirectionalLight(0xffdfbb,2.2);light.position.set(-2,5,4);scene.add(light,new T.HemisphereLight(0xffead0,0x65412a,1.35));
 const fill=new T.PointLight(0xffc58e,13,8);scene.add(fill);
 // A revolving armillary sphere. All parts use live geometry.
 let seed=574;
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 // The camera passes through a vaulted gallery. Distances are in metres.
 const hall=new T.Group();hall.name='Gallery';scene.add(hall);
 const brass=basic(0xb08b5b),black=basic(0x211b17),edge=basic(0xe1c29a);
 const gpu=gl.getExtension('WEBGL_debug_renderer_info');
 const soft=gpu&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL));
 document.body.dataset.renderer=soft?'cpu':'gpu';
 const anisotropy=soft?1:Math.min(16,r.capabilities.getMaxAnisotropy());
 const room=palace(T,scene,hall,load,basic,metal,lastPage,soft)
 const details=[]
 const emblem=new T.MeshBasicMaterial({map:load('assets/mark.svg'),transparent:true,depthWrite:false})
 function logo(g,width,y,z){add(g,new T.PlaneGeometry(width,width*.555),emblem,0,y,z)}
 // Subtle marble grain and a brass joint around each floor tile.
 const marble=document.createElement('canvas');marble.width=marble.height=512;
 const pen=marble.getContext('2d'),pixels=pen.createImageData(512,512);
 for(let y=0;y<512;y++)for(let x=0;x<512;x++){
 const index=4*(x+y*512),light=((x>>8)^(y>>8))===1;
 const vein=Math.sin(.057*x+.043*y+1.3*Math.cos(.08*y)+Math.sin(x*.033));
 const val=(x%256<2||y%256<2)?88:(light?125:26)+3*vein+4*rand()+6*Math.pow(vein,14);
 pixels.data.set([val,val*.94,val*.87,255],index)
 }
 pen.putImageData(pixels,0,0);
 const tile=new T.CanvasTexture(marble);tile.repeat.set(4,36);tile.wrapT=tile.wrapS=T.RepeatWrapping;
 tile.anisotropy=anisotropy;tile.colorSpace=T.SRGBColorSpace;
 const floor=add(hall,new T.PlaneGeometry(8,(72+6*(count-4))),basic(0xffffff,tile),0,-2.25,(-34-3*(count-4)));floor.rotation.x=-Math.PI/2;
 const reflections=[];
 function frame(g,i){
 const texture=load(imageFor(i));texture.anisotropy=anisotropy
 const steel=metal(0x706658),glass=basic(0x090a0b),ivory=basic(0xedd493)
 const group=(parent,x,y,z)=>{const o=new T.Group();parent.add(o);o.position.set(x,y,z);return o}
 function slab(parent,mat,x,y,z,w,h,d,r){
  const path=new T.Shape()
  path.moveTo(r,0);path.lineTo(w-r,0);path.quadraticCurveTo(w,0,w,r);path.lineTo(w,h-r);path.quadraticCurveTo(w,h,w-r,h);path.lineTo(r,h);path.quadraticCurveTo(0,h,0,h-r);path.lineTo(0,r);path.quadraticCurveTo(0,0,r,0)
  const geo=new T.ExtrudeGeometry(path,{depth:d,bevelThickness:.006,bevelSize:.006,bevelSegments:2,curveSegments:5})
  geo.translate(-w/2,-h/2,-d/2);return add(parent,geo,mat,x,y,z)
 }
 const laptop=group(g,i===1?-.295:0,-.732,-.19)
 laptop.rotation.y=.16;laptop.rotation.x=.088
 const lid=group(laptop,0,0,0);lid.rotation.x=-.12
 const high=i===1?1.59:1.434
 slab(lid,steel,0,high/2+.066,0,2.72,high+.125,.052,.07)
 slab(lid,glass,0,high/2+.066,.031,2.70,high+.105,.012,.065)
 add(lid,new T.PlaneGeometry(2.56,high),basic(0xffffff,texture),0,high/2+.064,.046)
 ball(lid,blue,0,high+.096,.047,.012)
 slab(laptop,steel,0,-.041,.734,2.77,1.55,.072,.088).rotation.x=-Math.PI/2
 for(let row=0;row<6;row++)for(let k=0;k<14;k++){
  if(row===5&&k>3&&k<10)continue
  box(laptop,glass,(k-6.5)*.155,.003,.177+.129*row,.142,.024,.115)
 }
 box(laptop,glass,-.077,.003,.82,.9,.024,.115)
 box(laptop,dark,0,-.003,1.18,.804,.009,.44)
 box(laptop,steel,0,.001,1.18,.79,.005,.425)
 room.batch(laptop)
 if(i===1&&!projects){
  const phone=group(g,1.452,-.271,.42);phone.rotation.y=-.26;phone.rotation.x=-.086
  slab(phone,gold,0,0,0,.663,1.33,.084,.09)
  slab(phone,glass,0,0,.044,.646,1.319,.009,.089)
  add(phone,new T.PlaneGeometry(.595,1.186),basic(0xffffff,load('museum/archive/phone.jpg')),0,-.008,.059)
  slab(phone,glass,0,.609,.061,.157,.03,.011,.013)
  box(phone,gold,-.342,.191,0,.014,.179,.028)
  box(phone,gold,0,-.708,0,.77,.14,.37)
 }
 const base=group(g,0,-1.195,.16)
 for(const [m,y,r,h] of [[room.stone,-.58,1.89,1.11],[gold,.019,2.025,.046],[room.stone,.123,2.045,.164],[rim,.194,2.054,.015],[basic(0x83ad94,load("museum/palace/tile0.webp")),.209,2.02,.018]]){
  const band=add(base,new T.CylinderGeometry(r,r,h,80),m,0,y,0);band.scale.z=.746
 }
 for(let j=-8;j<=8;j++){
  const a=j*.176
  const detail=box(base,room.carved,1.886*Math.sin(a),-.36,1.413*Math.cos(a),.29,.549,.047)
  detail.rotation.y=a
 }
 room.batch(base)
 const globe=group(g,-1.92,1.18,-1.55)
 for(let k=0;k<5;k++){const hoop=ring(globe,gold,.53+k*.028,.014);hoop.rotation.set(k*.46,.25*k,.68)}
 ball(globe,rim,0,0,0,.107)
 box(globe,gold,0,1.3,0,.023,1.56,.023)
 spins.push([globe,'y',1.1])
 const reflected=add(hall,new T.PlaneGeometry(3.84,2.16),new T.MeshBasicMaterial({map:texture,transparent:true,opacity:.24,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
 reflected.name='Reflected image';reflections[i]=reflected
 }

 const exhibits=[null],spins=[];
 for(let i=1;i<=lastPage;i++){
 const g=new T.Group();scene.add(g);exhibits.push(g);
 if(i<=count){frame(g,i)
 }else if(i===count+1){
 // Brass compass with cardinal marks and a two-tone needle.
 const dial=document.createElement('canvas');dial.width=dial.height=1024
 const c=dial.getContext('2d');c.translate(512,512);c.fillStyle='#100c0a';c.fillRect(-512,-512,1024,1024)
 c.strokeStyle=c.fillStyle='#efbf76';c.lineWidth=4
 for(const r of [229,237,317,410,430,488]){c.beginPath();c.arc(0,0,r,0,7);c.stroke()}
 for(let a=0;a<120;a++){c.rotate(Math.PI/60);c.fillRect(-2,436,4,a%5?24:47)}
 c.font='bold 72px Georgia';c.textAlign='center';c.textBaseline='middle';
 for(const [i,v] of [...'NESW'].entries())c.fillText(v,Math.sin(i*Math.PI/2)*363,-Math.cos(i*Math.PI/2)*363)
 for(let a=0;a<16;a++){c.rotate(Math.PI/8);c.beginPath();c.moveTo(-42,50);c.lineTo(0,a%2?192:285);c.lineTo(42,50);c.stroke()}
 const face=new T.CanvasTexture(dial);face.colorSpace=T.SRGBColorSpace;
 add(g,new T.CircleGeometry(1.36,96),basic(0xffffff,face),0,0,.125)
 ring(g,gold,.22,.046).position.y=1.67
 const disk=add(g,new T.CylinderGeometry(1.43,1.36,.22,64),gold);disk.rotation.x=Math.PI/2;
 ring(g,rim,1.42,.08);ring(g,gold,1.22,.036).position.z=.13;
 const needle=new T.Group();g.add(needle);for(const s of [-1,1]){const o=add(needle,new T.ConeGeometry(.19,1.18,4),s===1?rim:metal(0x9f3521),0,s*.56,.24);o.rotation.z=s===1?0:Math.PI}
 ball(g,rim,0,0,.31,.125);spins.push([needle,'z',1.45])
 }else if(i===count+2){
 add(g,new T.IcosahedronGeometry(.54,0),blue);
 for(let k=0;k<4;k++){const orbit=new T.Group();g.add(orbit);orbit.rotation.z=k*.785;orbit.rotation.x=1.14;ring(orbit,k%2?gold:rim,1.52,.022);ball(orbit,rim,1.52,0,0,.109);spins.push([orbit,'z',k%2?1:-1])}
 }else if(i===count+3){
 for(let k=0;k<4;k++){
 const book=new T.Group();g.add(book);book.position.y=(k-1.5)*.53;book.rotation.y=k*.24-.32;
 const cover=k%2?blue:dark;box(book,rim,0,0,0,2.54,.37,1.78);
 for(const s of [-1,1])box(book,cover,0,s*.212,0,2.68,.066,1.86);
 box(book,cover,0,0,.91,2.67,.46,.12);
 for(const x of [-1.12,-1,.99,1.1])box(book,gold,x,0,.98,.052,.42,.04)
 box(book,room.carved,0,0,.98,.72,.17,.025)
 }g.rotation.x=.32
 }else if(i===count+4){
 for(const s of [-1,1]){const ribbon=box(g,metal(0x822c1b),s*.43,-.89,-.12,.55,1.27,.105);ribbon.rotation.z=s*.29}
 const coin=add(g,new T.CylinderGeometry(1.08,1.08,.23,48),gold,0,.27,0);coin.rotation.x=Math.PI/2;
 ring(g,rim,.96,.046).position.set(0,.27,.135);
 for(let k=0;k<8;k++){const a=k*Math.PI/4;let ray=add(g,new T.ConeGeometry(.235,.77,4),rim,.36*Math.sin(a),.27+.36*Math.cos(a),.16);ray.rotation.z=-a}
 ball(g,blue,0,.27,.32,.18);logo(g,.51,.27,.52)
 }else{
 box(g,room.stone,0,-1.44,0,1.34,.8,.94)
 box(g,gold,0,-1.105,0,2.46,.055,1.17)
 box(g,room.stone,0,-1.044,0,2.6,.095,1.17)
 const leather=basic(0x803613,load('museum/palace/tile2.webp'))
 box(g,leather,0,0,0,1.66,2.01,.47)
 box(g,edge,.084,0,.014,1.56,1.88,.334)
 box(g,leather,0,0,.226,1.74,2.02,.095)
 for(const d of [-1,1]){
 box(g,gold,d*.779,0,.285,.025,1.876,.017)
 box(g,gold,0,d*.928,.285,1.56,.025,.017)
 }
 box(g,gold,-.64,0,.289,.031,2.02,.013)
 ring(g,rim,.393,.024).position.set(.06,.045,.306)
 logo(g,.535,.05,.345)

 }
 }

 for(const item of exhibits.slice(1))room.batch(item);
 const updateSpace=makeEclipse(T,scene,load);
 const linksLOD=[];
 scene.traverse(o=>{if(o.name==='Brass suspension')linksLOD.push(o)});
 let kTurn=0
 main.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||current<1||current>count)return
 kTurn=e.target.classList.contains('inspect')&&!reduced.matches?(e.clientX/innerWidth-.68)*1.4:0
 })
 let full,travel,moving=null,lastScene=-1;
 function size(){
 const w=innerWidth,h=innerHeight;
 cam.aspect=w/h;cam.fov=portrait?Math.max(60,Math.atan(2.57/(4.6*cam.aspect))*360/Math.PI):54;
 cam.updateProjectionMatrix();
 full=Math.min(Math.max(devicePixelRatio,Math.min(2,3840/Math.max(w,h))),3840/Math.max(w,h),Math.sqrt(8294400/(w*h)),limit/Math.max(w,h));
 // Avoid supersampling on CPU-backed WebGL. Keep native resolution for UHD displays.
 if(soft)full=Math.min(full,Math.max(1,Math.min(devicePixelRatio,Math.sqrt(860000/(w*h)))));
 travel=Math.min(full,Math.sqrt((soft?109000:portrait?900000:1660000)/(w*h)));
 moving=null
 }
 let quality=1,frames=0,total=0;
 function render(dt){
 const fast=scrolling&&!reduced.matches;
 if(fast&&moving&&dt>0){
 total+=dt;
 if(++frames>=12){
 const avg=total/frames;
 const next=Math.max(.55,Math.min(1,quality*(avg>20?.8:avg<17.5?1.1:1)));
 if(Math.abs(next-quality)>.04){quality=next;moving=null}
 frames=total=0
 }
 }else frames=total=0;
 if(moving!==fast){
 moving=fast;
 for(const links of linksLOD)links.visible=!fast;
 for(const trim of details)trim.visible=!fast||!soft;
 cam.far=fast?19:32;cam.updateProjectionMatrix();
 const ratio=moving?travel*quality:full;
 r.setSize(Math.floor(innerWidth*ratio),Math.floor(innerHeight*ratio),false);
 }
 r.render(scene,cam)
 }
 function draw(p,x,y,dt){
 // Software WebGL composites the last view between stops instead of queuing expensive redraws.
 if(soft && scrolling && !reduced.matches && moving!==null && lastScene>=0){
   const delta=Math.min(1,Math.abs(p-lastScene));
   canvas.style.transform='scale('+(1+delta*.095)+')';
   canvas.style.opacity=String(1-.83*delta);
   return
 }
 if(soft)canvas.style.transform='';
 if((reduced.matches||soft)&&moving!==null&&p===lastScene&&moving===false&&canvas.style.opacity==='1'&&novaEnd<performance.now())return
 lastScene=p
 hall.visible=p>.45;
 room.update(p,cam,portrait,x,y,scrolling&&!reduced.matches);
 const veil=1-T.MathUtils.smoothstep(Math.abs(p-.45),0,.14);
 canvas.style.opacity=String(1-veil);
 
 scene.fog.near=6;scene.fog.far=22;
 document.body.classList.toggle('inside',p>.45);
 const wave=Math.sin(p*Math.PI)*(portrait?.32:1);
 cam.position.set(-.52+.26*wave+x*.24,(portrait?-.3:0)-y*.2,-6*p);
 cam.rotation.z=wave*.071;cam.rotation.y=wave*.062;
 const viewHeight=9.2*Math.tan(cam.fov*Math.PI/360),viewWidth=viewHeight*cam.aspect;
 const offset=portrait?0:viewWidth*.196;
 fill.position.set(cam.position.x+offset+x*4,1.6-y*3.6,cam.position.z-2.4);fill.intensity=p<.5?6:11;
 fill.color.set([0xffc08b,0xf0ab55,0x42eeec,0x409cff,0xff4835,0xffb159,0x47cdea,0xffde98,0xff9b45,0xffd894][sceneIndex(Math.round(p))]);
 for(let k=1;k<=lastPage;k++){
 const g=exhibits[k],d=p-k;g.visible=d<(portrait?.48:.65)&&d>(portrait?-.53:-.89)&&p>.45;
 if(k<=count)reflections[k].visible=false;
 if(!g.visible)continue;
 const side=portrait?0:viewWidth*.196;
 const out=T.MathUtils.smoothstep(d,0,.67);
 const incoming=Math.min(1,Math.max(0,-d));
 g.position.set(-.52+side+out*3.8-incoming*2.1,portrait?viewHeight*.195+out*3:k<=count?-.025*viewHeight:0,-6*k-4.6);
 g.scale.setScalar(T.MathUtils.smoothstep(d,portrait?-.53:-.89,portrait?-.22:-.43)*(1-T.MathUtils.smoothstep(d,.27,portrait?.48:.65))*Math.min(viewWidth*(portrait?.211:.106),viewHeight*(portrait?.099:.191))*(k<=count?.97:(k===count+1?.89:.96)));
 g.rotation.y=(portrait?-.027:-.112)+x*.29+d*.51;g.rotation.z=k>count?wave*.2:0;
 if(k!==count+3)g.rotation.x=y*.24+(k>count?.1:portrait?Math.atan(viewHeight*.195/4.6)+.10:.025);
 if(k<=count){
 const echo=reflections[k],kScale=g.scale.x;
 echo.position.set(g.position.x,-4.5-g.position.y,g.position.z+.095);echo.rotation.set(-g.rotation.x,g.rotation.y,0);
 echo.scale.set(kScale,-kScale,kScale)
 }
 }
 for(const [object,axis,v] of spins)object.rotation[axis]=(v===1.45?.68:object.id*.74)+(p-Math.round(p))*v+x*.6;
 const zone=sceneIndex(Math.round(p))
 scene.fog.color.set([0x040508,0x332017,0x072327,0x0a182c,0x2d0a12,0x322314,0x102634,0x1d1511,0x342314,0x492d1b][zone])
 if(kTurn&&exhibits[current]&&current<=count)exhibits[current].rotation.y+=kTurn
 updateSpace(p,cam,x,y);render(dt)
 }
 canvas.addEventListener('webglcontextlost',()=>location.replace('reading.html'+(location.hash==='#projects'?'#work':location.hash)));
 return {resize:size,draw}
}
try{engine=build();resize();const idx=pages.findIndex(a=>a[0]===location.hash.slice(1));if(idx>0){scrollTo(0,unit*idx);goal=scrollPos=idx}syncMotion();const direct=/^#case(\d+)$/.exec(location.hash);if(direct&&+direct[1]>0&&+direct[1]<=count){const k=Number(direct[1]);goal=scrollPos=k;scrollTo(0,k*unit);show(k)}schedule()}catch(err){console.warn(err);location.replace('reading.html'+(location.hash==='#projects'?'#work':location.hash))}
