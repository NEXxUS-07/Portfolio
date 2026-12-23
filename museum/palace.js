// Bake repeating details per architectural bay, preserving geometry and depth.
function palace(T,scene,hall,load,basic,metal,last,soft){
 const marble=load('museum/palace/tile0.webp'),leaf=load('museum/palace/tile2.webp')
 const stone=basic(0x927969,marble),shaft=new T.MeshPhongMaterial({map:marble,shininess:22,specular:0x533217})
 const carved=basic(0xf4d6b0,leaf),gold=metal(0xb07532),glint=basic(0xf9cf89)
 const library=basic(0xe7c7ac,load('museum/palace/tile1.webp')),wood=basic(0x281509)
 const windowMat=basic(0xffebcf,load('museum/palace/tile3.webp'));windowMat.fog=false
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
 const gate=load('museum/archive/lion.webp')
 const face=new T.PlaneGeometry(1,1,soft?124:296,soft?124:296)
 // Sculpt the muzzle, orbital sockets, brow and rim independently of the stone grain.
 const pos=face.attributes.position
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i)
  const bump=(a,b,w,h)=>Math.exp(-(((Math.abs(x)-a)/w)**2+((y-b)/h)**2))
  const rim=Math.hypot(x,y+.12)
  pos.setZ(i,.038+.134*bump(0,.181,.117,.084)+.09*bump(.148,.15,.13,.071)+.062*bump(.204,.315,.17,.073)-.039*bump(.189,.242,.062,.047)+.072*Math.exp(-(((rim-.259)/.065)**2)))
 }
 face.computeVertexNormals()
 const u={wall:{value:gate},look:{value:new T.Vector2()}}
 const porch=new T.Mesh(face,new T.ShaderMaterial({
  uniforms:u,side:T.DoubleSide,
  vertexShader:`
   varying vec2 v; varying vec3 n; uniform sampler2D wall;
   void main(){
    v=uv; n=normal;
    vec3 q=position;q.z+=.011*texture2D(wall,v).g;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
   }`,
  fragmentShader:`
   varying vec2 v; varying vec3 n;uniform sampler2D wall;uniform vec2 look;
   void main(){
    vec3 c=pow(texture2D(wall,v).rgb,vec3(.455));
    if(length(v-vec2(.5,.38))<.25 && max(max(c.r,c.g),c.b)<.058)discard;
    float edge=max(abs(v.x-.5),abs(v.y-.5));
    float light=dot(normalize(n),normalize(vec3(look.x-.38,.6-look.y,1.)));
    gl_FragColor=vec4(c*(.79+.28*light)*(1.-smoothstep(.405,.5,edge))+.012,1.);
   }`
 }))
 scene.add(porch)
 const museum=group(scene)
 const panorama=load('museum/archive/hall.webp')
 const backdrop=new T.Mesh(new T.PlaneGeometry(1,1),basic(0xffffff,panorama))
 backdrop.material.fog=false;museum.add(backdrop)
 for(const side of [-1,1])pillar(museum,side*5.42,-3.7,2.46,0,.28)
 vault(museum,0,2.46,0,5.42,2.7)
 batch(museum)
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
   const h=10*Math.tan(cam.fov*Math.PI/360),w=h*cam.aspect
   museum.visible=!porch.visible&&p<count+.55
   hall.visible=!porch.visible&&!museum.visible
   if(porch.visible){
     const size=(portrait?Math.min(h*.58,w*1.12):Math.min(1.15*h,.768*w))
     porch.scale.set(size,size,size*.42)
     porch.position.set(-.52+(portrait?0:w*.169),(portrait?-.30+h*.217:0),-5)
     porch.rotation.y=x*.052;porch.rotation.x=-y*.043
     u.look.value.set(x,y)
     return
   }
   if(museum.visible){
    museum.position.set(-.52,0,-6*p-7.2)
    backdrop.position.set(0,0,-2)
    const height=Math.max(h*2.28,w*1.18)
    backdrop.scale.set(height*1.78,height,1)
    backdrop.material.color.set([0xfff1d6,0xfff2d5,0xa9dbcd,0xa2c8ff,0xffad8b][sceneIndex(Math.round(p))]||0xffffff)
    return
   }
   const base=Math.floor(p)
   bays.forEach((o,i)=>{
     o.visible=i<(fast?3:4)
     o.position.z=-6*(base+i)-1.75
   })
   end.position.z=-6*p-(18)
 }
 return {update,decorate,stone,carved,batch}
}
