const tour=!!document.querySelector('#world'),view=tour?'tour':'reader'
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const asset=(s,fallback)=>/^(assets\/(Kaushik-DB\.pdf|exhibit-[1-4]\.webp)|\/api\/studio\?op=media&id=[a-f0-9-]{36})$/.test(s)?s:fallback
let published,projects,resume='assets/Kaushik-DB.pdf'
function applyContent(c){
 const ts=[...document.querySelectorAll('template')]
 const rows=(k,i)=>{
 const html=c[k].map(x=>{
 const [first,...rest]=esc(x.details).split('\n')
 // The page shows the first of several lines as a title
 return '<div class="row"><span>'+esc(x.title)+'</span><p>'+(!tour&&rest.length?'<strong>'+first+'</strong>'+rest.join('<br>'):[first,...rest].join('<br>'))+'</p></div>'
 }).join('')
 const el=tour?ts[i].content:document.getElementById(k)
 el.querySelectorAll('.row').forEach(e=>e.remove())
 el.querySelector('h2').insertAdjacentHTML('afterend',html)
 }
 rows('experience',4);rows('skills',5);rows('awards',7)
 resume=asset(c.resume,resume)
 document.querySelectorAll('a[href="assets/Kaushik-DB.pdf"]').forEach(a=>a.href=resume)
 projects=c.projects.map((p,i)=>{
 const link=/^https:\/\//i.test(p.link)?'<a href="'+esc(p.link)+'">Project ↗</a>':''
 const image=asset(p.image,'assets/exhibit-1.webp')
 const detail='<h2>'+esc(p.title)+'</h2><small>'+esc(p.stack)+'</small><p>'+esc(p.details).replaceAll('\n','<br>')+'</p>'+link
 return {...p,image,link,detail,orig:/^[1-4]$/.test(p.original)?Number(p.original):0}
 })
 if(tour){
 for(const p of projects){
 const t=document.createElement('template');t.innerHTML=p.detail;ts[0].before(t)
 }
 ts.slice(0,4).forEach(t=>t.remove())
 }else{
 document.querySelector('#work').innerHTML='<h2>Selected projects</h2>'+projects.map((p,i)=>'<details id="case'+(i+1)+'"><summary><img class="art" src="'+p.image+'" alt=""><span><strong>'+esc(p.title)+'</strong>'+esc(p.summary)+'</span></summary><article>'+p.detail+'</article></details>').join('')
 }
 published=c
}
async function boot(){
 try{
 const response=await fetch('/api/studio?op=content',{signal:AbortSignal.timeout(3000),cache:'no-store'})
 if(response.ok){
 const data=await response.json()
 if(data)applyContent(data.content)
 fetch('/api/studio?op=visit',{method:'POST',headers:{'X-Studio':'1','Content-Type':'application/json'},body:JSON.stringify({view})}).catch(()=>{})
 }
 }catch{}
 if(tour){
 for(const src of ['museum/controls.js','museum/cosmos.js','museum/palace.js','museum/journey.js','museum/sentinel.js','museum/volume.js','museum/archive.js']){
 const s=document.createElement('script');s.async=false;s.src=src+'?v=temple';document.body.append(s)
 }
 }else{
 document.querySelectorAll('details').forEach((el,i)=>{
 const id=projects?projects[i].orig:i+1
 if(id)enhanceCase(id,el.querySelector('article'))
 })
 document.dispatchEvent(new Event('content-ready'))
 function locate(){const el=document.getElementById(location.hash.slice(1));if(el?.matches('details')){el.open=true;el.scrollIntoView()}}
 locate();addEventListener('hashchange',locate)
 }
}
boot()
