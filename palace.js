// Bake repeating details per architectural bay, preserving geometry and depth.
function palace(T,scene,hall,load,basic,metal,last,soft){
 const marble=load('palace/tile0.webp'),leaf=load('palace/tile2.webp')
 const stone=basic(0x927969,marble),shaft=new T.MeshPhongMaterial({map:marble,shininess:22,specular:0x533217})
 const carved=basic(0xf4d6b0,leaf),gold=metal(0xb07532),glint=basic(0xf9cf89)
 const library=basic(0xe7c7ac,load('palace/tile1.webp')),wood=basic(0x281509)
 const windowMat=basic(0xffebcf,load('palace/tile3.webp'));windowMat.fog=false
 const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,24)
 const arc=new T.TorusGeometry(1,.021,6,54,Math.PI)
 const orb=new T.SphereGeometry(1,10,6)
 const group=parent=>{const g=new T.Group();parent.add(g);return g}
 function piece(g,shape,m,x,y,z,w,h,d,rz=0){
   const o=new T.Mesh(shape,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.z=rz;g.add(o);return o
 }
 function batch(g){
   const sets=new Map()
   for(const m of [...g.children]){
     if(!m.isMesh||m.isInstancedMesh)continue
     const key=m.geometry.id+'-'+m.material.id
     if(!sets.has(key))sets.set(key,[])
     sets.get(key).push(m)
   }
   for(const list of sets.values()){
     if(list.length<2)continue
     const m=list[0],batch=new T.InstancedMesh(m.geometry,m.material,list.length)
     list.forEach((obj,i)=>{obj.updateMatrix();batch.setMatrixAt(i,obj.matrix);g.remove(obj)})
     g.add(batch)
   }
 }
 function pillar(g,x,bottom,top,z,r){
   const h=top-bottom
   piece(g,cylinder,shaft,x,bottom+h*.5,z,r,h,r)
   for(const end of [1,-1]){
     const y=end>0?top:bottom
     piece(g,cube,stone,x,y,z,r*3,r*.84,r*3)
     piece(g,cylinder,carved,x,y-end*r*1.02,z,r*1.38,r*1.2,r*1.38)
     for(const [t,a] of [[.38,1.58],[1.61,1.29],[1.86,1.13],[2.18,1.04]]){
       piece(g,cylinder,gold,x,y-end*r*t,z,r*a,r*.18,r*a)
       piece(g,cylinder,glint,x,y-end*r*(t+.1),z,r*a,r*.03,r*a)
     }
   }
 }
 function vault(g,c,y,z,r,h){
   for(const [f,m] of [[1,gold],[1.03,stone],[1.066,carved],[1.1,gold],[1.14,stone],[1.18,gold]]){
     piece(g,arc,m,c,y,z,r*f,h*f,r)
   }
 }
 // A relief mesh with a cutout through to the separate solar layer.
 const gate=load('palace/gate.webp')
 const u={wall:{value:gate},span:{value:new T.Vector2()},center:{value:new T.Vector2()},look:{value:new T.Vector2()}}
 const porch=new T.Mesh(new T.PlaneGeometry(1,1,soft?64:192,soft?64:192),new T.ShaderMaterial({
   uniforms:u,depthTest:false,depthWrite:false,transparent:true,
   vertexShader:`
    varying vec2 v;uniform vec2 center,span,look;uniform sampler2D wall;
    void main(){
      v=uv;
      float relief=texture2D(wall,uv).g;
      vec2 q=position.xy*(1.+relief*.036)+look*(.15+relief);
      gl_Position=vec4((center+q*span)*2.-1.,0.,1.);
    }`,
   fragmentShader:`
    varying vec2 v;uniform sampler2D wall;
    void main(){
      vec3 c=pow(texture2D(wall,v).rgb,vec3(.455));
      float hole=1.-smoothstep(.218,.262,length(v-vec2(.5,.415)));
      float cut=hole*(1.-smoothstep(.012,.076,max(max(c.r,c.g),c.b)));
      float edge=max(abs(v.x-.5),abs(v.y-.5));
      gl_FragColor=vec4(c*(1.-smoothstep(.36,.49,edge))+.016,1.-cut);
    }`
 }))
 porch.frustumCulled=false;scene.add(porch)
 const bay=new T.Group()
 for(const side of [-1,1]){
   pillar(bay,side*3.28,-2.19,1.04,0,.19)
   piece(bay,cube,library,side*3.92,0,-3,.18,4.55,6)
   for(let j=0;j<=6;j++){
     const y=-2.22+j*.74
     piece(bay,cube,wood,side*3.8,y,-3,.28,.08,6)
     piece(bay,cube,gold,side*3.65,y+.035,-3,.016,.016,6)
   }
   for(let j=1;j<4;j++)piece(bay,cube,stone,side*3.74,0,-j*1.5,.19,4.5,.085)
   piece(bay,cube,carved,side*3.8,2.51,-3,.2,.62,6)
   piece(bay,cube,gold,side*3.75,2.18,-3,.38,.08,6)
 }
 vault(bay,0,1.04,0,3.28,2.87)
 const ceiling=new T.CylinderGeometry(3.93,3.93,6,32,1,true,-Math.PI/2,Math.PI)
 ceiling.rotateX(-Math.PI/2);piece(bay,ceiling,stone,0,2.23,-3,1,1,1)
 batch(bay)
 const bays=Array.from({length:4},()=>{const o=bay.clone();hall.add(o);return o})
 // Four decorated bays share the original colonnade.
 const accents=[0xefd5a2,0x84ead6,0xe8a655,0x77b6ed,0xe67453,0xcbbd84,0x86abeb,0xc09766,0xffb438,0xd37130]
 const wings=accents.map((color,n)=>{
  const g=group(hall),ink=basic(color)
  const wall=basic(color,n===7?library.map:n===9?windowMat.map:n===4?leaf:marble)
  for(const side of [-1,1]){
   if(n!==7)piece(g,cube,wall,side*3.56,0,-3,.08,4.4,6)
   if(n===7)continue
   for(const z of [-1.5,-4.5]){
    const plaque=group(g)
    plaque.position.set(side*3.49,0,z);plaque.rotation.y=-side*Math.PI*.5
    for(const x of [-1.32,1.32])piece(plaque,cube,gold,x,0,0,.043,4.4,.07)
    if(n===9)continue
    const hoop=(r,m=gold)=>piece(plaque,new T.TorusGeometry(r,.029,6,42),m,0,0,.045,1,1,1)
    if(n===1){
     for(let j=-9;j<=9;j++){
      const x=.67*Math.cos(j*.42),y=j*.18
      piece(plaque,cube,gold,0,y,.09,2*Math.abs(x),.024,.026)
      for(const u of [-1,1])piece(plaque,orb,u===1?ink:glint,x*u,y,.125+.11*u*Math.sin(j*.42),.066,.066,.066)
     }
    }else if(n===2){
     for(const r of [1.07,.99,.72,.49])hoop(r)
     piece(plaque,orb,basic(0x106a6c),0,0,0,.73,.73,.14)
     for(let j=0;j<9;j++){let a=j*.698;piece(plaque,cube,gold,.86*Math.sin(a),.86*Math.cos(a),.082,.046,.37,.035,-a+.54)}
    }else if(n===3||n===6){
     for(let j=1;j<=4;j++)hoop(j*.27,ink)
     for(let j=0;j<6;j++)piece(plaque,orb,glint,Math.sin(j*6.9)*j*.18,Math.cos(j*6.9)*j*.18,.078,.071,.071,.071)
    }else{
     hoop(.96);hoop(.31,ink)
     for(let j=0;j<8;j++){let a=j*.7854;piece(plaque,cube,gold,.61*Math.sin(a),.61*Math.cos(a),.081,.057,.63,.087,-a)}
    }
    batch(plaque)
   }
  }
  return g
 })
 const end=group(hall)
 piece(end,cube,stone,0,.82,-.1,8,6.2,.2)
 piece(end,cube,windowMat,0,.38,.01,5.7,5.32,.12)
 for(let i=0;i<3;i++){
   const wheel=piece(end,new T.TorusGeometry(.66,.018,6,60),gold,0,1.5,3,1,1,1)
   wheel.rotation.y=i*.95;wheel.rotation.x=i*.6
 }
 piece(end,cylinder,gold,0,3,3,.02,2,.02)
 piece(end,orb,glint,0,1.5,3,.14,.14,.14)
 // Reflected light below the window falls across the floor.
 const pool=new T.Mesh(new T.PlaneGeometry(4.8,14),new T.MeshBasicMaterial({map:windowMat.map,opacity:.19,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
 pool.rotation.x=-Math.PI/2;pool.position.set(0,-2.24,7);end.add(pool)
 function decorate(g){
   const trim=group(g)
   for(const side of [-1,1]){
     piece(trim,cube,carved,side*1.999,0,.105,.139,2.42,.083)
     piece(trim,cube,carved,0,side*1.15,.105,4.12,.132,.085)
     for(const y of [-1,1]){
       const x=side*1.975
       piece(trim,cube,gold,x,y*1.14,.158,.196,.196,.05,Math.PI/4)
       piece(trim,orb,glint,x,y*1.14,.198,.067,.067,.045)
       for(let j=1;j<=5;j++){
         piece(trim,orb,gold,x-side*j*.047,y*(1.2-j*.006),.17,.04,.1/j,.029,side*y*.57)
       }
     }
     for(let i=-4;i<=4;i++){
       const k=Math.abs(i)
       piece(trim,orb,gold,i*.068,side*1.21,.13,.05,.17-.028*k,.061,-i*.24)
     }
     piece(trim,orb,glint,0,side*1.207,.181,.067,.085,.026)
   }
   batch(trim);return trim
 }
 function update(p,cam,portrait,x,y,fast){
   porch.visible=p<=.45
   if(porch.visible){
     const a=cam.aspect
     const size=(portrait?Math.min(.59,a*1.15):Math.min(1.19,a*.78))*(1+p*p*10)
     u.span.value.set(size/a,size)
     u.center.value.set(portrait?.5:.681,portrait?.722:.5)
     u.look.value.set(x*.029,y*-.029)
     return
   }
   const base=Math.floor(p)
   for(let j=0;j<wings.length;j++)wings[j].visible=false
   for(let j=0;j<3;j++){
    const n=base+j
    if(n<1||n>last)continue
    const wing=wings[sceneIndex(n)]
    wing.visible=true
    wing.position.z=-6*n-1.75
   }
   const zone=sceneIndex(Math.max(1,Math.round(p)))
   windowMat.color.set(accents[zone])
   pool.material.color.set(accents[zone])
   library.color.set(accents[zone])
   bays.forEach((o,i)=>{
     o.visible=i<(fast?3:4)
     o.position.z=-6*(base+i)-1.75
   })
   end.position.z=-6*p-(18)
 }
 return {update,decorate,stone,carved,batch}
}
