// Articulated figures share local joint coordinates in both scenes.
function legion(T){
 const pi=Math.PI, sin=Math.sin,cos=Math.cos
 function joint(parent,x=0,y=0,z=0){
  const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
 }
 const paint=(color,metalness=.08,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness})
 const brass=paint(0xd99335,.54,.32),gold=paint(0xffdb7b,.44,.25),iron=paint(0x393638,.58,.36),red=paint(0x991923),skin=paint(0xb66e45),shade=paint(0x1e1110),boot=paint(0x4a271c),burg=paint(0x5b080d)
 const sphere=new T.SphereGeometry(1,18,14),block=new T.BoxGeometry()
 function mesh(g,geo,mat,x,y,z,w,h,d){
  const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(w,h,d);g.add(m);return m
 }
 const oval=(g,...a)=>mesh(g,sphere,...a),box=(g,...a)=>mesh(g,block,...a)
 function tube(g,m,x,y,z,top,bottom,h,d=1){return mesh(g,new T.CylinderGeometry(top,bottom,h,18),m,x,y,z,1,1,d)}
 function band(g,m,x,y,z,r,s){return mesh(g,new T.TorusGeometry(r,s,8,44),m,x,y,z,1,1,1)}
 function knight(parent){
  const root=joint(parent),body=joint(root,0,.97),head=joint(body,0,.89),legs=[],arms=[],tails=[]
  for(let i=-5;i<=5;i++){
   const cape=joint(body,i*.055,.66,-.14)
   box(cape,i%2?red:burg,0,-.65,0,.126,1.3,.067)
   cape.rotation.z=i*.055;tails.push(cape)
  }
  tube(body,iron,0,.34,0,.318,.21,.61,.69)
  for(let i=0;i<6;i++)tube(body,i===0?brass:iron,0,.08+i*.073,0,.251+i*.012,.24+i*.012,.061,.74)
  oval(body,brass,0,.546,0,.345,.22,.231)
  for(let i=-3;i<=3;i++)box(body,gold,i*.038,.534+Math.abs(i)*.02,.23,.038,.091,.021)
  tube(body,boot,0,.04,0,.259,.262,.108,.82)
  box(body,gold,0,.04,.219,.124,.086,.021)
  tube(body,red,0,-.11,0,.245,.337,.3,.84)
  for(let k=-4;k<=4;k++){
   const a=k*.355,l=joint(body,.262*sin(a),0,.204*cos(a))
   l.rotation.y=a;l.rotation.x=-.21
   box(l,boot,0,-.138,0,.079,.266,.026);oval(l,brass,0,-.237,.016,.023,.023,.012)
  }
  tube(body,skin,0,.72,0,.106,.122,.18)
  oval(head,skin,0,-.018,0,.158,.212,.16)
  oval(head,shade,0,-.126,.061,.143,.105,.106)
  const mouth=oval(head,burg,0,-.103,.167,.052,.009,.009)
  oval(head,skin,0,-.048,.163,.025,.041,.027)
  oval(head,brass,0,.09,-.021,.212,.183,.201)
  tube(head,gold,0,.064,0,.216,.233,.041)
  box(head,brass,0,.024,.175,.041,.124,.036)
  for(let k=-9;k<=9;k++){
   const a=k*.149
   box(head,k%2?red:burg,0,.109+.34*cos(a),-.39*sin(a),.087,.19,.084).rotation.x=-a
  }
  for(const s of [-1,1]){
   oval(head,shade,s*.068,.001,.151,.036,.011,.018)
   box(head,brass,s*.149,-.06,.076,.076,.224,.139).rotation.z=-s*.21
   box(head,shade,s*.066,.026,.154,.085,.014,.02).rotation.z=s*.13
   const hip=joint(body,s*.145,-.105),knee=joint(hip,0,-.406)
   tube(hip,skin,0,-.208,0,.117,.09,.41)
   oval(knee,brass,0,0,.03,.094,.101,.092)
   tube(knee,brass,0,-.191,0,.098,.068,.35)
   tube(knee,boot,0,-.317,0,.086,.072,.117)
   oval(knee,boot,0,-.395,.055,.092,.071,.159)
   legs.push([hip,knee,s])
   const shoulder=joint(body,s*.337,.608,0),elbow=joint(shoulder,0,-.318)
   tube(shoulder,skin,0,-.17,0,.081,.069,.31)
   oval(shoulder,red,0,-.071,0,.14,.16,.151)
   for(let k=0;k<3;k++)tube(shoulder,k===0?gold:brass,0,.057-k*.062,0,.083+.017*k,.116+.017*k,.071,1.21)
   tube(elbow,boot,0,-.15,0,.08,.062,.287)
   for(const y of [-.045,-.246])tube(elbow,gold,0,y,0,.084,.084,.041)
   oval(elbow,skin,0,-.339,0,.064,.096,.075)
   arms.push([shoulder,elbow,s])
  }
  function pose(t,walk,say,point,gaze,drive=false){
   body.position.y=.97+Math.abs(sin(t))*.053*walk
   body.rotation.y=.072*sin(t)*walk
   head.rotation.y=gaze;head.rotation.x=say*.05
   mouth.scale.y=.009+.028*say
   for(const [hip,knee,s] of legs){hip.rotation.x=s*sin(t)*.55*walk;knee.rotation.x=Math.max(0,s*cos(t))*.82*walk}
   for(const [shoulder,elbow,s] of arms){
    shoulder.rotation.x=drive?-1.06:-.18-s*sin(t)*.39*walk
    shoulder.rotation.z=s*(.17+(s>0?point*1.16:0))
    elbow.rotation.x=drive?-.61:-.34-(s>0?point*.33:0)
   }
   tails.forEach((o,k)=>o.rotation.x=.22+(drive?.83:.27*walk)+.084*sin(t+k*.23))
  }
  return {root,pose}
 }
 function horse(group,coat,z){
  const h=joint(group,-1.26,0,z),legs=[]
  oval(h,coat,0,1.06,0,.85,.352,.31)
  oval(h,coat,.52,1.03,0,.392,.406,.331)
  oval(h,coat,-.51,1.09,0,.35,.424,.3)
  const neck=joint(h,-.52,1.18)
  oval(neck,coat,-.17,.298,0,.236,.541,.207).rotation.z=.424
  for(let j=0;j<12;j++)oval(neck,boot,-j*.023,.15+j*.055,0,.105,.155,.125).rotation.z=-.45
  oval(neck,coat,-.47,.68,0,.247,.209,.167)
  oval(neck,coat,-.666,.542,0,.155,.282,.132).rotation.z=-.76
  oval(neck,boot,-.814,.411,0,.137,.109,.131)
  for(const side of [-1,1]){
   tube(neck,coat,-.4,.914,side*.072,.009,.058,.217).rotation.z=.19
   oval(neck,shade,-.553,.718,side*.15,.036,.029,.019)
   box(neck,brass,-.389,.63,side*.16,.039,.47,.031).rotation.z=-.33
   box(neck,boot,-.59,.59,side*.164,.47,.044,.03).rotation.z=.65
   oval(neck,gold,-.48,.67,side*.18,.047,.047,.019)
   box(h,boot,.22,1.51,side*.19,2.95,.024,.025).rotation.z=-.065
   box(h,red,-.389,1.15,side*.303,.118,.58,.047).rotation.z=.26
   oval(h,gold,-.38,1.13,side*.346,.076,.076,.028)
   for(const rear of [false,true]){
    const hip=joint(h,rear?.544:-.51,1.048,side*.178),knee=joint(hip,0,-.476)
    oval(hip,coat,0,-.191,0,.147,.336,.127)
    oval(knee,coat,0,0,0,.086,.109,.09)
    tube(knee,coat,0,-.236,0,.063,.044,.452)
    tube(knee,shade,-.02,-.463,0,.072,.091,.118)
    legs.push([hip,knee,side,rear])
   }
  }
  for(let i=0;i<6;i++)oval(h,boot,1.02,.941+i*.031,0,.463,.066,.086).rotation.z=-.53
  return t=>{
   h.position.y=.094+.083*sin(t*2)
   neck.rotation.z=.078*sin(t*2)
   for(const [hip,knee,s,rear] of legs){
    const a=t+s*.49+(rear?pi:0)
    hip.rotation.z=.72*sin(a);knee.rotation.z=(rear?-.74:1.05)*Math.max(0,cos(a))
   }
  }
 }
 function chariot(scene){
  const team=joint(scene),driver=knight(team),wheels=[]
  driver.root.position.set(1.05,.42,0);driver.root.rotation.y=-pi/2;driver.root.scale.setScalar(.79)
  const pair=[horse(team,paint(0x8d6345),-.405),horse(team,paint(0xf4dbc0),.405)]
  box(team,boot,1,.453,0,1.14,.16,1.04)
  box(team,brass,.515,.82,0,.105,.85,1.02)
  for(const s of [-1,1]){
   box(team,brass,.293,.808,s*.612,2.36,.065,.064)
   box(team,burg,.987,.773,s*.49,1.045,.64,.09)
   for(let k=0;k<8;k++)box(team,brass,.48+k*.139,.763,s*.545,.034,.64,.052)
   box(team,gold,.992,1.094,s*.495,1.121,.062,.112)
   const w=joint(team,1.103,.518,s*.651);wheels.push(w)
   band(w,boot,0,0,0,.468,.061);band(w,gold,0,0,s*.056,.477,.021)
   oval(w,brass,0,0,0,.128,.128,.129)
   for(let j=0;j<8;j++)box(w,brass,0,0,0,.912,.032,.048).rotation.z=j*pi/8
  }
  return t=>{
   driver.pose(t*9,0,0,0,0,true);pair.forEach((f,i)=>f(t*9+i*.56));wheels.forEach(w=>w.rotation.z=t*10)
   team.rotation.y=.4*cos(t*.82);team.position.x=.32;driver.root.position.y=.42+.026*sin(t*15)
  }
 }
 function stage(canvas){
  const r=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(29,1,.05,30)
  const key=new T.DirectionalLight(0xffdda5,2.68);key.position.set(3,5,4)
  const rim=new T.DirectionalLight(0xff6622,3);rim.position.set(-3,2,-4)
  scene.add(key,rim,new T.HemisphereLight(0xffeddd,0x70473a,1.48))
  function size(w,h,m=2){const d=Math.min(m,3840/w,2160/h);r.setSize(Math.round(w*d),Math.round(h*d),false);cam.aspect=w/h;cam.updateProjectionMatrix()}
  function dispose(){scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});r.dispose();r.forceContextLoss()}
  return {r,scene,cam,size,dispose}
 }
 return {stage,knight,chariot}
}
