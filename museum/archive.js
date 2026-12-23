;(()=>{
const repos=['','SkinFair','NEXXSNAP','NEXXUS-WIFI-TOOLS','NWExX-SETGO']
const rooms=['The guardian','Medical observatory','Camera workshop','Intelligence chamber','Underground vault','Hall of achievements','Celestial armory','Ancient library','Royal treasury','Grand archive']
const notes=['','Dashboard · SkinFair documentation','Workspace · NEXXSNAP build','NetVision · README excerpt','NWExX Stego Linker · README excerpt']
document.body.insertAdjacentHTML('beforeend',`<button id="folio">Portfolio book ↗</button>
<dialog id="codex" aria-label="Kaushik’s portfolio book">
<div class="binding"><select id="contents" aria-label="Chapter"></select><button id="otherHalf" hidden>Right page</button><button id="scalePage">Read &amp; zoom</button><button id="whole">Fullscreen</button><button id="exportBook">Print / PDF</button><button id="shut" aria-label="Close book">✕</button></div>
<div id="leaves"></div>
<div class="binding"><button id="earlier">← Back</button><span id="folioNo"></span><a href="${resume}" download>Résumé ↓</a><button id="later">Next →</button></div></dialog>`)
const volume=createVolume();const book=$("codex"),leaves=$('leaves'),select=$('contents')
let page=0
function display(i){
 page=(i+pages.length)%pages.length
 select.selectedIndex=page
 for(const [k,node] of [...leaves.children].entries())node.classList.toggle('chosen',page===k)
 $('folioNo').textContent=pad(page+1)+' / '+pad(pages.length)
 leaves.scrollTop=leaves.scrollLeft=0;volume.show(page)
}
function build(){
 pages.forEach(([id,name,meta,text],i)=>{
  const el=document.createElement('div');el.className='leaf'
  const project=i>0&&i<=count,orig=project?(projects?projects[i-1].orig:i):0
  el.innerHTML='<div><small>'+pad(i+1)+' · '+(published?meta:rooms[sceneIndex(i)])+'</small><h2>'+name+'</h2><p>'+text+'</p></div><div></div>'
  const a=el.firstChild,b=el.lastChild
  select.add(new Option(a.querySelector('h2').textContent,i))
  if(!i){
   a.insertAdjacentHTML('beforeend','<img src="museum/archive/hall.webp" alt="The entrance to the archive">')
   b.innerHTML='<h2>Contents</h2>'
   pages.slice(1).forEach((p,n)=>{const link=document.createElement('button');link.innerHTML=pad(n+2)+' · '+p[1];link.onclick=()=>display(n+1);b.append(link,document.createElement('br'))})
  }else{
   const root=templates[i-1].content.cloneNode(true)
   root.querySelectorAll('h2,button').forEach(n=>n.remove())
   if(project){
    const pic=new Image();pic.src=imageFor(i);pic.alt=projects?'Project illustration':notes[i];pic.tabIndex=0
    pic.onclick=()=>{pic.classList.toggle('large');if(pic.classList.contains('large'))book.classList.add('zoom')}
    pic.onkeydown=e=>{if(e.key==='Enter')pic.click()}
    a.append(pic)
    const caption=document.createElement('p');caption.textContent=pic.alt;a.append(caption)
    if(orig&&repos[orig]){
     a.insertAdjacentHTML('beforeend','<a target="_blank" rel="noopener" href="https://github.com/NEXxUS-07/'+repos[orig]+'">'+(orig===4?'Related repository':'Source on GitHub')+' ↗</a>')
     if(orig===4)a.insertAdjacentHTML('beforeend','<p>The linked repository documents media and web generation. The separate assessment work is described in the project notes.</p>')
     const route=document.createElement('div'),info=document.createElement('p')
     route.className='route';a.append(route,info)
     for(const [title,detail] of paths[orig-1]){
      const btn=document.createElement('button');btn.textContent=title
      btn.onclick=()=>{for(const other of route.children)other.setAttribute('aria-pressed',String(other===btn));info.textContent=detail}
      route.append(btn)
     }
     route.firstChild.click()
     if(orig===2&&!projects)annotateExample(a,pic)
     const full=document.createElement('div');full.className='forPaper'
     for(const [title,desc] of paths[orig-1]){const p=document.createElement('p');p.textContent=title+' — '+desc;full.append(p)}
     b.append(full)
    }
   }else{
    const link=document.createElement('button');link.textContent='Visit this room →';link.onclick=()=>{book.close();go(i)};a.append(link)
   }
   b.append(root)
  }
  leaves.append(el)
 })
}
window.openArchive=(i=0)=>{if(!leaves.children.length)build();book.showModal();display(i);stopFX()}
$('folio').onclick=()=>openArchive(current>0&&current<=count?current:0)
select.onchange=()=>display(select.selectedIndex)
$('earlier').onclick=()=>display(page-1);$('later').onclick=()=>display(page+1)
$('shut').onclick=()=>book.close()
$('scalePage').onclick=()=>{book.classList.toggle("zoom");$("scalePage").textContent=book.classList.contains("zoom")?"3D book":"Read & zoom";volume.layout();leaves.querySelectorAll('.large').forEach(i=>i.classList.remove('large'))}
$('whole').onclick=()=>document.fullscreenElement?document.exitFullscreen():book.requestFullscreen().catch(()=>book.classList.toggle('zoom'))
if(!document.fullscreenEnabled)$('whole').hidden=true
$('exportBook').onclick=()=>window.print()
book.onkeydown=e=>{e.stopPropagation();if(e.target!==select&&['ArrowRight','ArrowLeft'].includes(e.key))display(page+(e.key==='ArrowRight'?1:-1))}
book.onclose=()=>{resumeFX();schedule()}
let vault=''
addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey)return
 vault=(vault+e.key.toLowerCase()).slice(-5)
 if(vault!=='vault')return
 window.stopGuide?.()
 $('category').textContent='Hidden chamber · The collection'
 article.innerHTML='<h2>Behind the frames</h2><p>The original concept engravings for the gallery.</p>'
 for(let i=1;i<=4;i++){
  const pic=new Image();pic.src='assets/exhibit-'+i+'.webp';pic.className='print';pic.alt='Concept engraving '+i;article.append(pic)
 }
 panel.showModal();panel.scrollTop=0;stopFX()
},true)
})()

// This small, local interaction illustrates annotation without running the extension.
function annotateExample(el,pic){
 const demo=document.createElement('details')
 demo.className='sample'
 demo.innerHTML='<summary>Try a screenshot annotation</summary><p>Portfolio demo · Tap the screenshot to mark a detail, then save your copy.</p><canvas width="1440" height="810" aria-label="Tap to place a numbered marker"></canvas><button>Clear marks</button><button>Save PNG</button>'
 el.append(demo)
 const c=demo.querySelector('canvas'),ctx=c.getContext('2d')
 let n=0
 function clear(){n=0;ctx.drawImage(pic,0,0,c.width,c.height)}
 demo.ontoggle=()=>{if(demo.open&&!n)pic.decode().then(clear)}
 c.onclick=e=>{
  const x=e.offsetX*c.width/c.clientWidth,y=e.offsetY*c.height/c.clientHeight
  ctx.beginPath();ctx.arc(x,y,34,0,2*Math.PI);ctx.fillStyle='#bf361d';ctx.fill()
  ctx.strokeStyle='#fff4c5';ctx.lineWidth=5;ctx.stroke()
  ctx.font='bold 33px sans-serif';ctx.fillStyle='white';ctx.textAlign='center';ctx.fillText(++n,x,y+11)
 }
 const [reset,save]=demo.querySelectorAll('button')
 reset.onclick=clear
 save.onclick=()=>{const file=document.createElement('a');file.download='NEXXSNAP-example.png';file.href=c.toDataURL();file.click()}
}
