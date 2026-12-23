// Orthographic tabletop with two curved leaves and a turning sheet.
// The semantic text version stays available for accessibility, zoom and print.
function createVolume(){
 const book=$('codex'),canvas=document.createElement('canvas')
 canvas.id='binding3d';canvas.setAttribute('aria-label','Illustrated portfolio. Tap to open the full text and images.')
 canvas.setAttribute('role','button');canvas.tabIndex=0
 $('leaves').before(canvas)
 const T=THREE,scene=new T.Scene(),cam=new T.OrthographicCamera(-3,3,2,-2,.01,30)
 cam.position.z=10
 const rig=new T.Group();scene.add(rig);rig.rotation.x=-.086
 let r,last=-1,frame=0,version=0,half=0
 const cache=new Map()
 function image(src){
  if(!cache.has(src)){
   const o=new Image();o.src=src
   cache.set(src,o.decode().then(()=>o).catch(()=>null))
  }
  return cache.get(src)
 }
 const cube=new T.BoxGeometry()
 function block(mat,x,y,z,w,h,d){
  const o=new T.Mesh(cube,mat);o.scale.set(w,h,d);o.position.set(x,y,z);rig.add(o);return o
 }
 const gold=new T.MeshPhongMaterial({color:0xb58134,specular:0xffdd8c,shininess:35})
 const leather=new T.MeshPhongMaterial({color:0x3c1c10})
 const ribbon=new T.MeshPhongMaterial({color:0x831710})
 const edge=new T.MeshLambertMaterial({color:0xc4914f})
 const key=new T.DirectionalLight(0xffe7c6,2.1);key.position.set(-2,4,6)
 scene.add(key,new T.AmbientLight(0xfff6e5,1.4))
 block(leather,0,0,-.17,5.69,3.68,.22)
 block(gold,0,0,-.048,5.51,3.51,.05)
 for(const s of [-1,1]){
  for(let j=0;j<8;j++)block(j%2?edge:gold,1.34*s,0,j*.021,2.695-j*.011,3.42-j*.013,.021)
  block(leather,s*2.779,0,.036,.096,3.558,.179)
  for(const top of [-1,1]){
   block(gold,s*2.765,top*1.713,.156,.132,.104,.026).rotation.z=.785
   for(let i=0;i<4;i++)block(gold,s*2.778,top*(1.50-i*.036),.14,.08,.012,.02)
  }
  block(gold,s*2.697,0,.15,.226,.317,.19)
  block(leather,s*2.70,0,.25,.184,.261,.015)
  block(gold,s*2.70,0,.28,.12,.12,.04).rotation.z=.785
 }
 block(ribbon,0,.245,.21,.074,3.09,.046)
 const width=2.62,height=3.27
 function leaf(side){
  const geometry=new T.PlaneGeometry(width,height,56,2)
  const o=new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}))
  rig.add(o);o.userData.side=side;return o
 }
 function bend(o,f=0){
  const {position,uv}=o.geometry.attributes,s=o.userData.side
  for(let k=0;k<position.count;k++){
   const t=s===1?uv.getX(k):1-uv.getX(k)
   const angle=f*Math.PI+.36*Math.sin(f*Math.PI)*(1-t)
   const arc=.17*Math.sin(t*Math.PI)+.075*Math.sin(t*2*Math.PI)
   position.setXYZ(k,s*(.032+width*t)*Math.cos(angle),(uv.getY(k)-.5)*height,.195+arc+width*t*Math.sin(angle)+.02*Math.sin(Math.PI*f))
  }
  position.needsUpdate=true;o.frustumCulled=false
 }
 const left=leaf(-1),right=leaf(1),turn=leaf(1);bend(left);bend(right);turn.visible=false
 function layout(){
  if(!r||last<0||!book.open||book.classList.contains('zoom'))return
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const ratio=Math.min(3840/w,2160/h,document.body.dataset.renderer==='cpu'?1:Math.max(devicePixelRatio,2))
  r.setSize(Math.round(w*ratio),Math.round(h*ratio),false)
  const narrow=w/h<1.04,mid=narrow?(half?1.36:-1.36):0
  const a=Math.max(narrow?1.43:2.9,1.89*w/h)
  cam.left=mid-a;cam.right=mid+a;cam.top=a*h/w;cam.bottom=-cam.top;cam.updateProjectionMatrix()
  $('otherHalf').hidden=!narrow
  $('otherHalf').textContent=half?'Left page':'Right page'
  r.render(scene,cam)
 }
 $('otherHalf').onclick=()=>{half=1-half;layout()}
 canvas.onclick=()=>$('scalePage').click()
 canvas.onkeydown=e=>{if(e.key==='Enter')canvas.click()}
 new ResizeObserver(layout).observe(canvas)
 document.addEventListener('fullscreenchange',layout)
 function paint(side,i,paper,art){
  const c=document.createElement('canvas');c.width=1600;c.height=2000
  const ctx=c.getContext('2d'),el=$('leaves').children[i]
  ctx.fillStyle='#f3deb5';ctx.fillRect(0,0,1600,2000)
  if(paper)ctx.drawImage(paper,0,0,1600,2000)
  const text=(str,y,font,color='#33200e')=>{
   ctx.fillStyle=color;ctx.font=font;ctx.textAlign='center';ctx.fillText(str,800,y,1250)
  }
  function wrap(str,y,size,maxLines=5){
   ctx.font=size+'px Georgia,serif';ctx.fillStyle='#362311';ctx.textAlign='center'
   let row='',n=0
   for(const word of str.split(/\s+/)){
    if(ctx.measureText(row+word).width>1210&&row){
     if(++n>=maxLines){ctx.fillText(row.trim()+'…',800,y,1230);return}
     ctx.fillText(row,800,y,1230);row='';y+=size*1.21
    }
    row+=word+' '
   }
   ctx.fillText(row,800,y,1230)
  }
  const names=['The archive','Medical observatory','Camera workshop','Intelligence chamber','Underground vault','Hall of achievements','Celestial armory','Ancient library','Royal treasury','Correspondence']
  text('✦    '+pad(i+1)+'    ✦',1885,'43px Georgia')
  if(side<0){
   text((published?'Kaushik DB':names[sceneIndex(i)]).toUpperCase(),241,'46px s','#81552b')
   text(el.querySelector('h2').textContent,491,'600 192px g')
   wrap(el.querySelector('p').textContent,637,62,4)
   if(art){
    const scale=Math.min(1240/art.width,800/art.height),w=scale*art.width,h=scale*art.height
    ctx.strokeStyle='#a37a3e';ctx.lineWidth=6
    ctx.strokeRect(790-w/2,1320-h/2,w+20,h+20)
    ctx.drawImage(art,800-w/2,1330-h/2,w,h)
   }else{
    text('Kaushik DB',1230,'600 160px g')
    text('P U T T U R    ·    I N D I A',1370,'42px s')
   }
  }else{
   const orig=i>0&&i<=count?(projects?projects[i-1].orig:i):0
   const rows=orig?paths[orig-1]:!i?Array.from(el.querySelectorAll('button'),x=>[x.textContent,'']):Array.from(el.querySelectorAll('.row'),x=>[x.querySelector('span')?.textContent||'',x.querySelector('p')?.textContent||''])
   text(orig?'How it works':!i?'Contents':i===lastPage?'Get in touch':'Field notes',288,'600 123px g')
   if(!rows.length){
    wrap(el.lastChild.textContent,664,62,10)
    if(i===lastPage)text('kaushikdb2004@gmail.com',1545,'58px s')
   }
   const step=1400/Math.max(3,rows.length)
   rows.forEach(([name,detail],j)=>{
    const y=443+j*step
    if(detail&&orig){
     const x=298
     ctx.strokeStyle='#795535';ctx.lineWidth=5
     ctx.beginPath();ctx.arc(x,y-22,49,0,Math.PI*2);ctx.stroke()
     ctx.font='bold 48px Georgia';ctx.fillStyle='#603516';ctx.fillText(pad(j+1),x,y-7)
     ctx.fillRect(377,y-26,102,3);ctx.fillRect(1121,y-26,102,3)
    }
    text(name,y,'bold 68px Georgia','#572b12')
    if(detail)wrap(detail,y+76,Math.min(57,step/5.9),4)
   })
  }
  const grad=ctx.createLinearGradient(side===1?0:1600,0,side===1?1600:0,0)
  grad.addColorStop(0,'#422306aa');grad.addColorStop(.13,'#c0893714');grad.addColorStop(.35,'#fff3cc25');grad.addColorStop(.92,'#80532214');grad.addColorStop(1,'#75411d4a')
  ctx.fillStyle=grad;ctx.fillRect(0,0,1600,2000)
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(8,r.capabilities.getMaxAnisotropy());return map
 }
 let pending=[]
 function finish(){
  cancelAnimationFrame(frame);turn.visible=false
  pending.forEach(m=>m?.dispose());pending=[]
 }
 async function show(i){
  const id=++version;half=0;finish();book.setAttribute('aria-busy','true')
  if(!r){
   try{r=new T.WebGLRenderer({canvas,alpha:true,antialias:true})}
   catch{book.removeAttribute('aria-busy');book.classList.add('zoom');$('scalePage').hidden=true;return}
  }
  const src=i>0&&i<=count?(projects?imageFor(i):'assets/exhibit-'+i+'.webp'):!i?'museum/archive/hall.webp':null
  const [paper,art]=await Promise.all([image('museum/archive/paper.webp'),src?image(src):null,document.fonts.ready])
  if(id!==version)return
  finish()
  const old=[left.material.map,right.material.map],forward=i>last
  for(const leaf of [left,right]){
   leaf.material.map=paint(leaf.userData.side,i,paper,art);leaf.material.needsUpdate=true
  }
  pending=old
  const animate=last>=0&&i!==last&&!reduced.matches&&!book.classList.contains('zoom')
  last=i;layout();book.setAttribute('aria-busy','false');canvas.dataset.chapter=String(i)
  if(!animate){finish();return}
  turn.userData.side=forward?1:-1
  turn.visible=true
  const start=performance.now()
  function flip(now){
   const t=Math.min(1,(now-start)/690),f=t*t*(3-2*t)
   turn.material.map=f<.5?old[forward?1:0]:(forward?left:right).material.map
   const uv=turn.geometry.attributes.uv
   for(let j=0;j<uv.count;j++)uv.setX(j,j%57/56)
   bend(turn,f)
   if(f>=.5)for(let j=0;j<uv.count;j++)uv.setX(j,1-uv.getX(j))
   uv.needsUpdate=true
   if(t===1||!book.open)finish();else frame=requestAnimationFrame(flip)
   r.render(scene,cam)
  }
  frame=requestAnimationFrame(flip)
 }
 return {show,layout}
}
