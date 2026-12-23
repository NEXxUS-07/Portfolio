const settings={grade:'Ultra',pointer:true,save:false};
const motionFX={warp:0},el=id=>document.getElementById(id);
const track=new Audio();track.preload='none';track.loop=true;track.volume=.48;
track.src='assets/eclipse.mp3';
const sound=el('sound');
let enabled=false;
function label(){
 const text=enabled?'Pause cosmic soundtrack':'Play cosmic soundtrack';
 sound.setAttribute('aria-pressed',String(enabled));sound.setAttribute('aria-label',text);sound.title=text
}
async function start(){
 try{connectScore()}catch{}try{await track.play()}catch{enabled=false;label();sound.title='Tap to retry audio'}
}
sound.onclick=()=>{enabled=!enabled;label();if(enabled)start();else track.pause()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)track.pause();else if(enabled)start()});
function solarMap(){
 el('category').textContent='Solar navigation';article.innerHTML='<h2>Explore the system</h2><div class="system"><div class="sun"></div></div><div class="routes"></div>';
 pages.forEach(([id,name],i)=>{
 const a=2.4*i+.3,r=12+i*35/(pages.length-1);
 const node=document.createElement('button');node.className='node';node.style.cssText='left:'+(50+r*Math.cos(a))+'%;top:'+(50+r*.86*Math.sin(a))+'%;--h:'+i*41;
 node.title=name;node.setAttribute('aria-label',name);node.innerText=i+1;
 const route=document.createElement('button');route.textContent=pad(i+1)+'  '+name;
 for(const button of [node,route]){
 button.onclick=()=>{panel.close();go(i)};
 button.onmouseenter=button.onfocus=()=>{route.classList.add('selected');node.classList.add('selected')};
 button.onmouseleave=button.onblur=()=>{route.classList.remove('selected');node.classList.remove('selected')}
 }
 article.querySelector('.system').append(node);article.querySelector('.routes').append(route)
 });
 stopFX();panel.showModal();panel.scrollTop=0
}
el('map').onclick=solarMap;
addEventListener('keydown',e=>{if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!panel.open&&e.key.toLowerCase()==='m')solarMap()});
const effects=el('fx'),ctx=effects.getContext('2d'),cursor=el('pointer'),tail=el('tail');
let px=-200,py=-200,ax=-200,ay=-200,flashes=[],trail=[],hovered,active=false,touchTime=0,marks=[],last=0,secret=0;
function dims(){const d=Math.min(1,(document.body.dataset.renderer==='cpu'?850:1920)/innerWidth);effects.width=Math.floor(innerWidth*d);effects.height=Math.floor(innerHeight*d);ctx.setTransform(d,0,0,d,0,0)}
dims();addEventListener('resize',dims);
function stopFX(){
 document.body.classList.remove('cosmicPointer');cursor.hidden=tail.hidden=true;active=false;
 if(hovered)hovered.style.translate='';hovered=null;ctx.clearRect(0,0,innerWidth,innerHeight)
}
function react(e){
 if(!settings.pointer||panel.open||reduced.matches||settings.save){if(active)stopFX();return}
 const desktop=e.pointerType==='mouse';active=true;
 px=e.clientX;py=e.clientY;
 if(!desktop){touchTime=performance.now()}
 cursor.hidden=tail.hidden=!desktop;
 document.body.classList.toggle('cosmicPointer',desktop);
 cursor.style.transform='translate3d('+px+'px,'+py+'px,0)';
 const over=e.target.closest('button,a');
 tail.textContent=!over?'':over.classList.contains('spin')?'Drag':over.classList.contains('inspect')?'View':over.classList.contains('primary')?'Explore':'';
 if(hovered&&hovered!==over){hovered.style.translate='';hovered=null}
 if(desktop&&over?.matches('.primary,header a,header button')){
 const rect=over.getBoundingClientRect();hovered=over;over.style.translate=((px-rect.x-rect.width/2)*.085)+'px '+((py-rect.y-rect.height/2)*.12)+'px'
 }
 const now=performance.now();
 if(now-last>20){trail.push({x:px,y:py,born:now});last=now;if(trail.length>24)trail.shift()}
}
addEventListener('pointermove',e=>{if(!scrolling)react(e)},{passive:true});
addEventListener('pointerdown',e=>{
 react(e);if(!active)return;
 const now=performance.now();flashes.push({x:px,y:py,born:now});if(flashes.length>4)flashes.shift();
 marks.push({x:px,y:py,born:now});if(marks.length>8)marks.shift();
 if(e.target.closest('.brand')){
 secret++;if(secret%5===0){el('secret').hidden=false;setTimeout(()=>el('secret').hidden=true,4000);for(let k=0;k<7;k++)flashes.push({x:innerWidth*(.2+.6*Math.random()),y:innerHeight*(.2+.6*Math.random()),born:now})}
 }
},{passive:true});
document.documentElement.addEventListener('pointerleave',stopFX);
function paintFX(t){
 if(settings.save||reduced.matches||document.hidden||panel.open||scrolling){if(active)stopFX();if(!effects.hidden){ctx.clearRect(0,0,innerWidth,innerHeight);effects.hidden=true}return}effects.hidden=false;
 const w=innerWidth,h=innerHeight;
 ctx.clearRect(0,0,w,h);
 if(touchTime&&t-touchTime>750){touchTime=0;tx=ty=0;active=false}
 if(active&&settings.pointer){
 ax+=(px-ax)*.24;ay+=(py-ay)*.24;
 tail.style.transform='translate3d('+ax+'px,'+ay+'px,0)';
 }
 dustField(t,w,h);motionFX.warp=Math.max(0,Math.min(1,(novaEnd-t)/3000));
 const tint='#ffad65';
 ctx.lineWidth=.8;ctx.strokeStyle=tint;ctx.fillStyle=tint;
 function line(x,y,a,b){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke()}
 function dot(x,y,r){ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill()}
 trail=trail.filter(o=>t-o.born<460);marks=marks.filter(o=>t-o.born<3600);
 for(const o of trail){const a=(t-o.born)/460;ctx.globalAlpha=Math.max(0,1-a);dot(o.x+Math.sin(o.born)*a*25,o.y+a*17,1.6*(1-a))}
 marks.forEach((m,i)=>{ctx.globalAlpha=.5*(1-(t-m.born)/3600);dot(m.x,m.y,2);if(i)line(m.x,m.y,marks[i-1].x,marks[i-1].y)});
 if(active)for(let i=0;i<38;i++){
 let x=(Math.sin(i*10.3)*.48+.5)*w,y=(Math.cos(i*6.89)*.48+.5)*h;
 let d=Math.hypot(x-px,y-py);if(d<147){ctx.globalAlpha=.5*(1-d/147);line(px,py,x,y);dot(x,y,1.8)}
 }
 flashes=flashes.filter(o=>t-o.born<660);
 for(const o of flashes){const a=Math.max(0,(t-o.born)/660);ctx.globalAlpha=.65*(1-a);ctx.beginPath();ctx.arc(o.x,o.y,65*a,0,7);ctx.stroke();
 for(let i=0;i<24;i++){const r=Math.sqrt(a)*(30+i%6*11);dot(o.x+Math.cos(i*2.4)*r,o.y+Math.sin(i*2.4)*r,1.3)}}
 for(let i=0;i<3;i++){
 const p=((t*.001+i*3.9)%12);if(p>1.5)continue;
 const x=w*(.95-i*.12-p*.47),y=h*(.08+i*.09+p*.28);
 ctx.globalAlpha=.8*Math.sin(Math.PI*p/1.5);const g=ctx.createLinearGradient(x,y,x+125,y-45);g.addColorStop(0,'#fff5db');g.addColorStop(1,'transparent');ctx.strokeStyle=g;line(x,y,x+125,y-45);dot(x,y,1.6)
 }
 if(motionFX.warp>.02){ctx.strokeStyle='#a8eafe';ctx.globalAlpha=motionFX.warp*.44;
 for(let i=0;i<80;i++){const a=i*2.4,d=(.06+((i*7919+t*.55)%900)/1600)*w,k=d+motionFX.warp*86;line(w*.5+Math.cos(a)*d,h*.5+Math.sin(a)*d,w*.5+Math.cos(a)*k,h*.5+Math.sin(a)*k)}}
 ctx.globalAlpha=1
}
// Keep pointer feedback independent of scene resolution and pause on hidden tabs.
let effectsLoop=0,scrolling=false;
function animatePointer(t){
 effectsLoop=0;
 paintFX(t);
 if(!scrolling&&!settings.save&&!reduced.matches&&!document.hidden&&!document.querySelector('dialog[open]'))effectsLoop=requestAnimationFrame(animatePointer)
}
function resumeFX(){if(!effectsLoop)effectsLoop=requestAnimationFrame(animatePointer)}
addEventListener('load',()=>{dims();resumeFX()});
el('motion').addEventListener('click',resumeFX);
el('panel').addEventListener('close',resumeFX);
document.addEventListener('visibilitychange',resumeFX);
const dust=Array.from({length:220},()=>({x:Math.random(),y:Math.random(),z:Math.random(),dx:0,dy:0}));
function dustField(t,w,h){
 ctx.fillStyle='#ffe3b1';
 for(const s of dust){
 const x=(s.x*w+t*.003*s.z)%w,y=s.y*h+Math.sin(s.x*29+t*.0004)*12;
 const dx=x-px,dy=y-py,k=active?Math.max(0,1-(dx*dx+dy*dy)/28000):0;
 s.dx+=(k*(dx-dy*.65)-s.dx)*.095;s.dy+=(k*(dy+dx*.65)-s.dy)*.095;
 ctx.globalAlpha=(.15+.55*s.z)*(.78+.22*Math.sin(t*.002+s.y*29));
 const size=.6+s.z*1.1+k;
 ctx.fillRect(x+s.dx,y+s.dy,size,size)
 }
}
let novaEnd=0,keys='',hits=[];
function unlock(name){
 if(reduced.matches||panel.open)return;
 novaEnd=performance.now()+4800;el('secret').textContent='✦ '+name+' ✦';el('secret').hidden=false;
 setTimeout(()=>{if(performance.now()>=novaEnd)el('secret').hidden=true},4900);schedule()
}
addEventListener('keydown',e=>{if(!e.ctrlKey&&!e.metaKey){keys=(keys+e.key.toLowerCase()).slice(-5);if(keys.endsWith('nova'))unlock('Supernova')}});
addEventListener('pointerdown',e=>{
 if(current!==0||panel.open||e.target.closest('a,button'))return;
 if(Math.hypot(e.clientX-innerWidth*(portrait?.5:.696),e.clientY-innerHeight*(portrait?.283:.47))<Math.min(innerWidth*.2,innerHeight*.17)){
 hits=hits.filter(t=>performance.now()-t<1800);hits.push(performance.now());
 if(hits.length===3){hits=[];unlock('Blue eclipse')}
 }
});
