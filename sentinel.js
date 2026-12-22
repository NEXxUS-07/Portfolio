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
   if(guided){caption.textContent=text;labelGuide()}
   say.lang='en-IN';say.rate=.96;say.pitch=.86
   say.voice=speech.getVoices().find(v=>/^en/i.test(v.lang)&&/Daniel|David|Rishi|George|Ravi|Ryan|Alex\b/.test(v.name))||speech.getVoices().find(v=>/^en/i.test(v.lang))||null
   say.onend=()=>read(n+1)
   say.onerror=()=>{if(id===token){stop();if(guided){guided=false;labelGuide();$('tales').click()}body.querySelector('output').textContent='Voice unavailable on this device. The full transcript is below.'}}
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
 $('tales').onclick=()=>{if(chapter!==current||!body.children.length)render(Math.max(0,current));box.showModal();stopFX();listen.focus()}
 listen.onclick=play
 $('dismiss').onclick=()=>box.close()
 $('backStory').onclick=()=>render(chapter-1)
 $('forthStory').onclick=()=>chapter===lastPage?box.close():render(chapter+1)
 box.onclose=()=>{if(!guided)stop();labelGuide();resumeFX();if(engine)schedule();if(chapter!==current)go(chapter)}
 box.onkeydown=e=>e.stopPropagation()
 let guided=false,delay=0
 document.body.insertAdjacentHTML('beforeend','<aside id="escort"><canvas aria-hidden="true"></canvas><button id="guideVoice" aria-pressed="false">▶ Narrate</button></aside><div id="captions" hidden></div>')
 const caption=$('captions'),voice=$('guideVoice')
 function labelGuide(){
  voice.textContent=guided?'■ Mute':'▶ Narrate'
  voice.setAttribute('aria-pressed',String(guided))
  caption.hidden=!guided||box.open||!playing
 }
 window.stopGuide=()=>{clearTimeout(delay);guided=false;stop();labelGuide()}
 voice.onclick=()=>{
  guided=!guided
  stop();clearTimeout(delay)
  if(guided){render(Math.max(0,current));caption.textContent=body.querySelector('p').textContent;play()}
  labelGuide()
 }
 window.followChapter=i=>{
  document.body.dataset.stop=i
  if(!guided||box.open)return
  clearTimeout(delay);stop();labelGuide()
  delay=setTimeout(()=>{
   if(!guided||current!==i||box.open)return
   render(i);caption.textContent=body.querySelector('p').textContent;play();labelGuide()
  },340)
 }
 recording.addEventListener('timeupdate',()=>{
  if(!guided||!playing)return
  const marks=timings[chapter];if(!marks)return
  const index=Math.max(0,marks.filter(v=>v<=recording.currentTime).length-1)
  const row=body.querySelectorAll('p')[index]
  if(!row)return
  const parts=row.innerText.match(/.{1,86}(?:\s|$)/g)||[row.innerText]
  const f=(recording.currentTime-marks[index])/((marks[index+1]||recording.duration)-marks[index])
  caption.textContent=parts[Math.min(parts.length-1,Math.max(0,Math.floor(f*parts.length)))]||row.textContent
  labelGuide()
 })
 recording.addEventListener('ended',labelGuide)
 window.centurionSpeaking=()=>playing
 addEventListener('pagehide',stop)
})()

;(()=>{
 const L=legion(THREE),canvas=$('escort').querySelector('canvas'),soft=document.body.dataset.renderer==='cpu'
 let stage
 try{stage=L.stage(canvas)}catch{canvas.hidden=true;return}
 const {scene,r,cam,size}=stage
 const actor=L.knight(scene)
 cam.position.set(0,1.17,5.33);cam.lookAt(0,1.17,0)
 let poseKey=''
 function fit(){size(canvas.clientWidth||150,canvas.clientHeight||300,soft?1.2:2);poseKey=''}
 fit();addEventListener('resize',fit)
 let aim=0,step=0,walkUntil=0,last=0,greet=0
 window.saluteBook=()=>{greet=performance.now()+720}
 addEventListener('pointermove',e=>aim=(e.clientX/innerWidth-.46)*.97,{passive:true})
 addEventListener('scroll',()=>{walkUntil=performance.now()+325;step=scrollY/innerHeight*12},{passive:true})
 function animate(now){
  requestAnimationFrame(animate)
  const walk=reduced.matches?0:Math.max(0,Math.min(1,(walkUntil-now)/220))
  const talking=!reduced.matches&&window.centurionSpeaking()
  if(document.hidden||now-last<(soft?140:33)||document.querySelector('dialog[open]'))return
  const state=[current,Math.round(aim*30),step,now<greet,reduced.matches].join('/')
  if(!walk&&!talking&&poseKey===state)return
  poseKey=walk||talking?'':state
  last=now
  const point=now<greet?1.25:current>0?(current===lastPage?.94:.69):.16
  actor.root.rotation.y=.34+walk*.57
  actor.root.position.x=reduced.matches?0:(now<greet?.18:0)+.10*Math.sin(step*.51)
  actor.pose(reduced.matches?0:step,walk,talking?Math.abs(Math.sin(now*.016)):0,point+(talking?.12*Math.sin(now*.004):0),reduced.matches?0:aim)
  r.render(scene,cam)
 }
 requestAnimationFrame(animate)
 if(reduced.matches||scrollY>1||location.hash&&location.hash!=='#home')return
 const intro=document.createElement('dialog')
 intro.id='procession'
 intro.innerHTML='<div class="horizon"></div><div class="brandFire"><img src="assets/mark.svg" alt=""><b>Kaushik DB</b><small>The Centurion’s Archive</small></div><div id="car"></div><button class="warSound">Sound off</button><button id="skipCharge">Skip intro →</button>'
 document.body.append(intro)
 for(let i=0;i<42;i++){
  const spark=document.createElement('i');spark.className='ember';spark.style.cssText='left:'+Math.random()*100+'%;animation-delay:-'+Math.random()*3+'s'
  intro.append(spark)
 }
 const march=new Audio("archive/charge.mp3"),soundButton=intro.querySelector(".warSound")
 soundButton.onclick=()=>{if(march.paused){march.play().catch(()=>soundButton.textContent="Sound off");soundButton.textContent="Sound on"}else{march.pause();soundButton.textContent="Sound off"}}
 let timer,frame,ride
 function end(){
  march.pause();clearTimeout(timer);cancelAnimationFrame(frame);intro.close();intro.remove();ride?.dispose();resumeFX();schedule()
 }
 intro.oncancel=end;intro.querySelector("#skipCharge").onclick=end;intro.onwheel=end;intro.ontouchmove=end
 intro.onkeydown=e=>e.stopPropagation()
 intro.showModal()
 const car=$('car'),screen=document.createElement('canvas')
 car.append(screen)
 try{
  ride=L.stage(screen);ride.size(car.clientWidth,car.clientHeight,soft?.82:2)
  const update=L.chariot(ride.scene)
  const start=performance.now()
  let previous=-100
  function draw(now){
   if(now-previous<(soft?85:16)){frame=requestAnimationFrame(draw);return}
   previous=now
   const t=(now-start)/1000
   update(t)
   ride.cam.position.set(0,1.21,6.32-.42*Math.min(3,t));ride.cam.lookAt(0,1.2,0)
   ride.r.render(ride.scene,ride.cam)
   frame=requestAnimationFrame(draw)
  }
  draw(start)
 }catch{car.innerHTML='<img src="palace/ride.webp" alt="Centurion">'}
 timer=setTimeout(end,5450)
})()
