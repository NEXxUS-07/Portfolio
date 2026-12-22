(()=>{
 const openings=[
 "I guard Kaushik’s archive. Ride with me from Puttur to the projects he built. Our first stop is a question about trust. What would it take for a doctor to understand a model’s prediction?",
 "Imagine a doctor opening two images. One came from a phone, the other from a dermatoscope. Sending both through the same model could mislead the reader. Kaushik’s first decision was to tell those images apart.",
 "A tester finds a bug. The screenshot proves it, but a private message is visible in the corner. Kaushik built a way to mark the fault and hide that message before the report ever leaves the browser.",
 "A network can look quiet even when dozens of devices are talking. To find out who was there and what they were asking for, Kaushik followed the packets.",
 "Before a web assessment, a tester has to gather the pieces. Kaushik brought discovery and assessment into one Python toolkit. Here’s how those steps fit together.",
 "At Zephyr, Kaushik worked on building applications. In his next internship he looked at them from the other side, asking where those applications might fail.",
 "Follow one prediction through SkinFair. Python handles the model, FastAPI carries the result and React puts it in front of a reader. Here are the other tools in Kaushik’s kit.",
 "Our route runs from Puttur to Nitte. A diploma in computer science led Kaushik to information science and engineering. Here’s the record, starting with his current degree.",
 "Two milestones stand out along the road. A team recognized Kaushik’s work as an intern, and a security course put his new skills to the test.",
 "This is where I hand the story back to you. If you have an engineering role in mind, tell Kaushik which project brought you here."
 ]
 document.body.insertAdjacentHTML('beforeend',`<dialog id="bard" aria-labelledby="chapter">
 <div class="head"><i class="crest"></i><div><small></small><h2 id="chapter"></h2></div><button id="dismiss" aria-label="Close stories">×</button></div>
 <section tabindex="0"></section><input type="range" id="seek" min="0" max="1" step=".1" value="0" aria-label="Narration position" hidden><div class="buttons"><button id="backStory">← Back</button><button id="listen">▶ Listen</button><button id="forthStory">Next →</button></div></dialog>`)
 const box=$('bard'),body=box.querySelector('section'),listen=$('listen'),speech=window.speechSynthesis
 const recording=new Audio()
 const seek=$('seek')
 seek.oninput=()=>{recording.currentTime=Number(seek.value)}
 recording.onloadedmetadata=()=>{
  if(!Number.isFinite(recording.duration)||!playing)return
  seek.max=recording.duration;seek.hidden=false
 }
 let timings=[]
 if(!published)fetch('voice/timing.json').then(r=>r.json()).then(v=>timings=v).catch(()=>{})
 recording.ontimeupdate=()=>{
  if(!seek.hidden)seek.value=recording.currentTime
  if(!playing||!timings[chapter])return
  const n=timings[chapter].filter(t=>t<=recording.currentTime).length-1
  const p=body.querySelectorAll('p')[n]
  if(!p||p.classList.contains('active'))return
  body.querySelector('.active')?.classList.remove('active');p.classList.add('active')
  body.scrollTop=p.offsetTop-body.firstElementChild.offsetTop
 }
 recording.onended=()=>stop()
 let chapter=0,token=0,playing=false,lines=[]
 function stop(){
  token++
  if(playing){recording.pause();speech?.cancel();track.volume=.48}
  seek.hidden=true;seek.value=0
  playing=false;listen.textContent='▶ Listen'
  body.querySelector('.active')?.classList.remove('active')
 }
 function play(){
  if(playing){
   if(!seek.hidden){recording.pause();playing=false;track.volume=.48;listen.textContent='▶ Resume'}
   else stop()
   return
  }
  const id=++token
  playing=true;listen.textContent='■ Stop';track.volume=.11
  if(!published){
   listen.textContent='Pause'
   if(seek.hidden)recording.src='voice/'+chapter+'.mp3'
   recording.play().catch(()=>{
    if(token!==id)return
    seek.hidden=true;listen.textContent='■ Stop'
    if(speech&&window.SpeechSynthesisUtterance)read(0)
    else{stop();body.querySelector('output').textContent='Audio unavailable. The full transcript is below.'}
   })
   return
  }
  function read(n){
   if(token!==id)return
   if(n===lines.length){stop();return}
   const [p,text]=lines[n]
   body.querySelector('.active')?.classList.remove('active');p.classList.add('active')
   body.scrollTop=p.offsetTop-body.firstElementChild.offsetTop
   const say=new SpeechSynthesisUtterance(text)
   say.lang='en-IN';say.rate=.96;say.pitch=.86
   say.voice=speech.getVoices().find(v=>/^en/i.test(v.lang)&&/Daniel|David|Rishi|George|Ravi|Ryan|Alex\b/.test(v.name))||speech.getVoices().find(v=>/^en/i.test(v.lang))||null
   say.onend=()=>read(n+1)
   say.onerror=()=>{if(id===token){stop();body.querySelector('output').textContent='Voice unavailable on this device. The full transcript is below.'}}
   speech.speak(say)
  }
  read(0)
 }
 function render(i){
  const restart=playing;stop();chapter=i
  box.querySelector('small').textContent='The Centurion  ·  '+pad(i+1)+' / '+pad(pages.length)
  $('chapter').innerHTML=pages[i][1]
  const orig=i<=count?(projects?projects[i-1]?.orig:i):sceneIndex(i)
  let story=[openings[orig]||'Let me show you what Kaushik built.']
  if(!i)story=[openings[0],pages[0][3],'Choose Next to hear each chapter, or close this book to explore the gallery.']
  if(published&&i&&i!==lastPage)story=[i<=count?projects[i-1].summary:'From the archive, here is the latest record.']
  if(i){
   const root=templates[i-1].content.cloneNode(true)
   root.querySelectorAll('br,strong,span').forEach(el=>el.after('. '))
   for(const el of root.children)if(!el.matches('h2,button,img')&&el.textContent.trim())story.push(el.textContent.trim())
   if(i<=count&&orig)for(const [name,text] of paths[orig-1])story.push(name+'. '+text)
  }
  body.innerHTML='<output role="status"></output>';lines=[]
  for(const line of story){
   const p=document.createElement('p');p.textContent=line;body.append(p)
   for(const text of line.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]?/g)||[line])if(text.trim())lines.push([p,text.trim()])
  }
  $('backStory').disabled=!i;$('forthStory').textContent=i===lastPage?'Finish ✓':'Next →'
  body.scrollTop=0
  if(published&&(!speech||!window.SpeechSynthesisUtterance)){listen.disabled=true;listen.textContent='Text only'}
  else if(restart)play()
 }
 $('tales').onclick=()=>{render(Math.max(0,current));box.showModal();stopFX();listen.focus()}
 listen.onclick=play
 $('dismiss').onclick=()=>box.close()
 $('backStory').onclick=()=>render(chapter-1)
 $('forthStory').onclick=()=>chapter===lastPage?box.close():render(chapter+1)
 box.onclose=()=>{stop();resumeFX();if(engine)schedule();if(chapter!==current)go(chapter)}
 box.onkeydown=e=>e.stopPropagation()
 addEventListener('pagehide',stop)
})()

;(()=>{
 if(reduced.matches||settings.save||location.hash&&location.hash!=='#home'||scrollY>1)return
 const intro=document.createElement('dialog')
 intro.id='procession'
 intro.innerHTML='<b>Kaushik DB</b><small>The Centurion’s Archive</small><div id="car"><img src="palace/ride.webp" alt="A centurion rides past the gate"><i></i></div><button>Skip intro →</button>'
 document.body.append(intro)
 const car=$('car'),img=car.firstChild
 let r,raf,timer,disposed=false
 const end=()=>{
  if(disposed)return
  disposed=true;clearTimeout(timer);cancelAnimationFrame(raf)
  intro.close();intro.remove();resumeFX();if(engine)schedule();r?.dispose();r?.forceContextLoss()
 }
 intro.oncancel=end;intro.querySelector('button').onclick=end
 intro.onkeydown=e=>e.stopPropagation()
 intro.onwheel=end;intro.ontouchmove=end
 intro.onanimationend=e=>{if(e.animationName==='depart')end()}
 function ride(){
  if(disposed||scrollY>1||panel.open||$('bard').open||reduced.matches){end();return}
  intro.showModal();timer=setTimeout(end,3900)
  if(document.body.dataset.renderer==='cpu')return
  try{
   const T=THREE,scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1.5,.1,20)
   camera.position.z=4.52
   r=new T.WebGLRenderer({alpha:true,antialias:true})
   const w=Math.min(3840,Math.ceil(car.clientWidth*Math.max(2,devicePixelRatio)))
   r.setSize(w,Math.round(w/1.5),false)
   const paint=document.createElement("canvas");paint.width=img.naturalWidth;paint.height=img.naturalHeight;paint.getContext("2d").drawImage(img,0,0);
   const tex=new T.CanvasTexture(paint);tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true
   const rig=new T.Group();scene.add(rig)
   // Separate sculpted reliefs for the team, the driver and the carriage.
   const panels=[[0,0,.556,1],[.556,.54,1,1],[.556,0,1,.54]]
   for(const [x0,y0,x1,y1] of panels){
    const geo=new T.PlaneGeometry(3*(x1-x0),2*(y1-y0),42,30)
    const {position,uv}=geo.attributes
    for(let i=0;i<uv.count;i++){
     const a=uv.getX(i),b=uv.getY(i)
     uv.setXY(i,x0+a*(x1-x0),y0+b*(y1-y0))
     position.setZ(i,.094*Math.sin(a*Math.PI)*Math.sin(b*Math.PI))
    }
    const layer=new T.Mesh(geo,new T.MeshBasicMaterial({map:tex,alphaTest:.3,side:T.DoubleSide}))
    layer.position.set(1.5*(x0+x1-1),y0+y1-1,0);rig.add(layer)
   }
   const wheel=new T.Group();rig.add(wheel);wheel.position.set(.98,-.526,.17)
   const gold=new T.MeshStandardMaterial({color:0xf2ad39,metalness:.55,roughness:.34})
   wheel.add(new T.Mesh(new T.TorusGeometry(.349,.026,12,72),gold))
   wheel.add(new T.Mesh(new T.SphereGeometry(.08,24,16),gold))
   for(let i=0;i<6;i++){
    const spoke=new T.Mesh(new T.CylinderGeometry(.015,.015,.665,8),gold)
    spoke.rotation.z=i*Math.PI/6;wheel.add(spoke)
   }
   const face=new T.Mesh(new T.CircleGeometry(.333,72),new T.MeshBasicMaterial({map:tex.clone()}))
   face.material.map.repeat.set(.215,.33);face.material.map.offset.set(.721,.071);face.material.map.needsUpdate=true
   face.position.z=-.012;wheel.add(face)
   const light=new T.DirectionalLight(0xffe7bb,3);light.position.set(-3,4,4)
   scene.add(light,new T.AmbientLight(0xffebd7,1.1))
   const start=performance.now()
   function frame(now){
    const t=(now-start)/1000
    rig.rotation.y=.28*Math.cos(t*.93);rig.rotation.x=.055
    rig.position.y=.021*Math.sin(t*17)
    wheel.rotation.z=t*9
    r.render(scene,camera);raf=requestAnimationFrame(frame)
   }
   frame(start);car.replaceChildren(r.domElement)
  }catch{r?.dispose()}
 }
 timer=setTimeout(end,6000)
 img.decode().then(()=>{clearTimeout(timer);ride()}).catch(end)
})()
