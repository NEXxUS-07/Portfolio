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
 if(!published)fetch('museum/voice/timing.json').then(r=>r.json()).then(v=>timings=v).catch(()=>{})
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
   if(seek.hidden)recording.src='museum/voice/'+chapter+'.mp3'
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
