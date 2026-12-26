const $=id=>document.getElementById(id),editor=$('editor'),statusLine=$('status')
const groups=[['',{stats:'Overview'}],['3D world',{wall:'Visitor Wall',world:'World map',cars:'Cars',community:'Riders'}],['Portfolio',{projects:'Projects',experience:'Experience',skills:'Skills',awards:'Certifications'}],['Files',{media:'Images',resume:'Résumé'}]]
const tabs=Object.assign({},...groups.map(g=>g[1]))
const intro={cars:'Pull, grip, steering, springs, damage, fuel and winch of the four off-road cars. Each value has safe limits, so a car always drives. Publish, then reload the game.',projects:'The first entries come first in the 3D world and on the reading page. Up to 10.',experience:'Your work and internships.',skills:'Groups of tools and languages.',awards:'Certificates, awards and courses.',media:'One picture for each project.',resume:'The PDF behind every résumé button.'}
const icons={cars:'M3 16v-4l3-1 2-4h8l2 4 3 1v4zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',stats:'M4 20V11h4v9M10 20V4h4v16M16 20v-6h4v6',wall:'M3 5h18v12H3zM7 21v-4M17 21v-4M6.500 13c2-5 3-5 3 0 1-3 2-3 2.500 0M15 9.500h3M15 12.500h2',world:'M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21zM12 7.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',community:'M9 5a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM2.500 20c.5-4 3-5.500 6.500-5.500s6 1.500 6.500 5.500M16 5.500a3.200 3.200 0 0 1 0 6M18 14.800c2 .7 3.200 2.300 3.500 5.200',projects:'M3 6h7l2 2.500h9V19H3z',experience:'M3 8h18v11H3zM9 8V5h6v3M3 13h18',skills:'M13 2 5 13.500h6L10 22l9-12h-6z',awards:'M12 3a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM8.500 14 7 21.500l5-2.500 5 2.500L15.500 14',media:'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.500 8.500v.1',resume:'M6 3h8l4 4v14H6zM9 12h6M9 16h6',more:'M4 6h16M4 12h16M4 18h16'}
const quick=['stats','wall','world','community']
let content,revision,stats,waiting=0,dirty=false,busy=false,current='stats',msgTimer
function msg(text){statusLine.textContent=text;clearTimeout(msgTimer);if(text&&!text.endsWith('…'))msgTimer=setTimeout(()=>{statusLine.textContent=''},5000)}
function showState(){$('state').textContent=dirty?'Unpublished changes':'';$('publish').classList.toggle('waiting',dirty)}
async function api(op,data={}){
 const r=await fetch('/api/studio?op='+op,{method:'POST',headers:{'Content-Type':'application/json','X-Studio':'1'},body:JSON.stringify(data)})
 const result=await r.json()
 if(!r.ok){
 if(r.status===401){$('login').hidden=false;$('studio').hidden=true}
 throw Error(result.error||'Request failed.')
 }
 return result
}
async function run(fn){
 if(busy)return
 busy=true;$('publish').disabled=true
 try{await fn()}catch(e){msg(e.message)}finally{busy=false;$('publish').disabled=false}
}
function node(parent,tag,text){
 const el=document.createElement(tag)
 if(text!==undefined)el.textContent=text
 parent.append(el);return el
}
function edited(){dirty=true;showState()}
function upload(parent,obj,key,label){
 const pdf=key==='resume'
 const preview=node(parent,pdf?'a':'img')
 function update(){
 preview.hidden=!obj[key];if(pdf)preview.className='file'
 if(!obj[key])return
 const path='/'+obj[key].replace(/^\//,'')
 if(pdf){preview.href=path;preview.textContent='Open the current PDF'}else{preview.src=path;preview.alt=obj.title}
 }
 update()
 const input=node(node(parent,'label',pdf?'Choose a new PDF, up to 3 MB':label||'Choose a new picture, wide (16:9), up to 3 MB'),'input')
 input.type='file';input.accept=pdf?'application/pdf':'image/webp,image/jpeg,image/png'
 input.onchange=()=>run(async()=>{
 const file=input.files[0];if(!file)return
 if(!input.accept.split(',').includes(file.type)||file.size>3000000)throw Error('Choose a supported file up to 3 MB.')
 msg('Uploading…')
 const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})
 const result=await api('upload',{base64,type:file.type})
 obj[key]=result.path;update();edited()
 })
}
function drawStats(){
 const sum=i=>stats.reduce((n,r)=>n+r[i],0),tour=sum(1),reading=sum(2)
 const tiles=node(editor,'div');tiles.className='tiles'
 for(const [value,label,tab] of [[tour+reading,'Page views, last 30 days'],[waiting,'Waiting for the wall','wall'],[tour,'3D world'],[reading,'Reading page'],[(content.world||[]).length,'Things you placed','world'],[content.projects.length,'Projects','projects']]){
 const tile=node(tiles,tab?'button':'div');tile.className='tile';node(tile,'b',value.toLocaleString());node(tile,'span',label);if(tab==='wall'&&value)tile.classList.add('calls')
 if(tab)tile.onclick=()=>draw(tab)
 }
 const card=node(editor,'section');card.className='box'
 const line=node(card,'div');line.className='line';node(line,'h2','Views each day')
 node(line,'button','Refresh').onclick=()=>run(async()=>{stats=await api('stats');draw('stats')})
 const days=[...stats].sort((a,b)=>a[0]<b[0]?-1:1),most=Math.max(1,...days.map(r=>r[1]+r[2]))
 const legend=node(card,'p');legend.className='legend';node(legend,'span','3D world').className='tour';node(legend,'span','Reading page').className='read'
 const chart=node(card,'div');chart.className='chart'
 const read=node(card,'p',tour+reading?'Point at a day to see its numbers. Busiest day: '+most+'.':'No views yet.');read.className='hint'
 for(const [date,a,b] of days){
 const bar=node(chart,'button');bar.ariaLabel=date+': '+a+' in the 3D world, '+b+' on the reading page'
 const top=node(bar,'i'),low=node(bar,'i');top.className='read';low.className='tour'
 top.style.height=b/most*100+'%';low.style.height=a/most*100+'%'
 bar.onpointerenter=bar.onfocus=()=>{read.textContent=bar.ariaLabel}
 }
 const more=node(card,'details');node(more,'summary','All days');const table=node(more,'table')
 for(const row of [['Date (UTC)','3D world','Reading page'],...[...days].reverse()]){const tr=node(table,'tr');row.forEach(v=>node(tr,'td',v))}
 node(card,'p','Repeat visits count separately.').className='hint'
 drawExtreme(node(editor,'section'))
}
// How attempts at the Extreme Expedition end, for each version of a course
async function drawExtreme(box){
 box.className='box';node(box,'h2','Extreme Expedition')
 const note=node(box,'p','Loading…');note.className='hint'
 try{
 const response=await fetch('/api/extreme',{cache:'no-store'}),{courses,least,band,error}=await response.json()
 if(!response.ok)throw Error(error)
 note.textContent=courses.length?'Won by one driver alone. The aim is '+band.map(v=>v*100).join(' to ')+' %, looked at after '+least.toLocaleString()+' attempts. Then change one obstacle in data/extreme.js and raise its version.':'No attempts yet.'
 if(!courses.length)return
 const table=node(box,'table'),row=(tag,list)=>{const tr=node(table,'tr');list.forEach(v=>node(tr,tag,v))}
 row('td',['Map','Attempts','Won','First tries','With friends','Lost most at','Left out'])
 for(const c of courses){
 const share=({won,lost})=>won+lost?won+' of '+(won+lost):'0',worst=Object.entries(c.gates).sort((a,b)=>b[1]-a[1])[0]
 row('td',[c.map+' v'+c.version,c.count,c.share===null?'0':Math.round(c.share*100)+' % ('+c.review+')',share(c.solo.first),share(c.convoy),worst?'after gate '+worst[0]:'nowhere',Object.values(c.out).reduce((n,v)=>n+v,0)])
 }
 }catch(e){note.textContent='The numbers are not there: '+e.message}
}
function setWaiting(n){waiting=n;for(const mark of document.querySelectorAll('[data-tab=wall] .mark')){mark.textContent=n||'';mark.hidden=!n}}
function icon(parent,name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path')
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true}))svg.setAttribute(k,v)
 path.setAttribute('d',icons[name]);svg.append(path);parent.append(svg)
}
function tabButton(parent,key,name){
 const b=node(parent,'button');icon(b,key);node(b,'span',name)
 if(key==='wall'){const mark=node(b,'em');mark.className='mark';mark.hidden=true}
 return b
}
const cardsOf=()=>editor.querySelector('.cards')
function menu(open){document.body.classList.toggle('menu',open);document.querySelector('#more').setAttribute('aria-expanded',open)}
function draw(key){
 if(key!==current){scrollTo(0,0);msg('')}
 current=key;menu(false)
 editor.replaceChildren();$('heading').textContent=tabs[key]
 for(const btn of document.querySelectorAll('[data-tab]')){btn.classList.toggle('active',btn.dataset.tab===key);btn.dataset.tab===key?btn.setAttribute('aria-current','page'):btn.removeAttribute('aria-current')}
 if(intro[key])node(editor,'p',intro[key]).className='hint'
 if(key==='stats'){drawStats();return}
 if(key==='wall'){drawVisitorWall();return}
 if(key==='world'){drawWorld();return}
 if(key==='cars'){drawCars();return}
 if(key==='community'){drawCommunity();return}
 if(key==='resume'){const card=node(editor,'div');card.className='box';upload(card,content,'resume');return}
 const media=key==='media',list=media?content.projects:content[key]
 if(!media){
 const add=node(editor,'button','Add '+{projects:'a project',experience:'an experience',skills:'a skill group',awards:'a certificate'}[key]);add.className='add'
 add.disabled=key==='projects'&&list.length>=10
 add.onclick=()=>{list.push(key==='projects'?{title:'',image:'assets/exhibit-1.webp'}:{title:''});edited();draw(key);const d=cardsOf().lastChild;d.open=true;d.querySelector('input').focus()}
 }
 const cards=node(editor,'div');cards.className=media?'gallery':'cards'
 list.forEach((obj,i)=>{
 const card=node(cards,media?'div':'details')
 if(media)card.className='box'
 const head=media?card:node(card,'summary')
 if(key==='projects'){const thumb=node(head,'img');thumb.className='thumb';thumb.alt='';thumb.src='/'+(obj.image||'').replace(/^\//,'')}
 const title=node(head,'b',obj.title||'New entry')
 if(media){upload(card,obj,'image');return}
 const fields=key==='projects'?['title','category','summary','details','stack','link']:['title','details']
 for(const field of fields){
 const label=field==='link'?'Project URL (HTTPS)':field==='title'&&key==='experience'?'Dates / heading':field[0].toUpperCase()+field.slice(1)
 const input=node(node(card,'label',label),['summary','details'].includes(field)?'textarea':'input')
 input.maxLength=({title:65,summary:180,category:55})[field]||5000
 input.value=obj[field]||''
 input.oninput=()=>{obj[field]=input.value;if(field==='title')title.textContent=input.value;edited()}
 }
 if(key==='projects'){
 upload(card,obj,'image')
 if(obj.original)node(card,'button','Detach original interactive walkthrough').onclick=e=>{delete obj.original;e.target.remove();edited()}
 }
 const row=node(card,'div');row.className='tools'
 const move=(label,to)=>{const b=node(row,'button',label);b.disabled=to<0||to>=list.length;b.onclick=()=>{list.splice(to,0,list.splice(i,1)[0]);edited();draw(key);cardsOf().children[to].open=true}}
 move('Move up',i-1);move('Move down',i+1)
 const remove=node(row,'button','Delete');remove.className='remove'
 remove.onclick=()=>{if(confirm('Remove this entry when you publish?')){list.splice(i,1);edited();draw(key)}}
 })
}
async function openStudio(){
 const [days,wall]=await Promise.all([api('stats'),api('waiting')]);stats=days;setWaiting(wall.waiting)
 if(!content){
 const response=await fetch('/api/studio?op=content',{cache:'no-store'})
 if(!response.ok)throw Error('Could not load published content.')
 const state=await response.json()
 revision=state?.revision||''
 content=state?.content||await (await fetch('/admin/defaults.json')).json()
 }
 carSheet||=await (await fetch('/admin/cars.json',{cache:'no-store'})).json()
 $('login').hidden=true;$('studio').hidden=false;msg('');showState();draw(current)
}
for(const [title,list] of groups){
 const group=node($('sections'),'div');if(title)node(group,'h2',title)
 for(const [key,name] of Object.entries(list)){const b=tabButton(group,key,name);b.dataset.tab=key;b.onclick=()=>draw(key)}
}
// Phones: the most used sections under the thumb
for(const key of quick){const b=tabButton($('quick'),key,{stats:'Overview',wall:'Wall',world:'Map',community:'Riders'}[key]);b.dataset.tab=key;b.onclick=()=>draw(key)}
{const b=tabButton($('quick'),'more','More');b.id='more';b.setAttribute('aria-expanded',false);b.setAttribute('aria-controls','sections')}
document.querySelector('main').onclick=()=>menu(false)
$('more').onclick=()=>menu(!document.body.classList.contains('menu'))
addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
document.querySelector('#login form').onsubmit=e=>{e.preventDefault();run(async()=>{const password=e.target.password.value;e.target.reset();await api('login',{password});await openStudio()})}
$('publish').onclick=()=>run(async()=>{
 if(content.projects.some(p=>p.link&&!/^https:\/\//i.test(p.link)))throw Error('Project links must start with https://')
 if((content.world||[]).some(i=>i.link&&!/^https:\/\//i.test(i.link)))throw Error('Map links must start with https://')
 if(carTrouble())throw Error(carTrouble())
 if(!confirm('Publish these changes to the 3D world and the reading page?'))return
 $('studio').inert=true
 try{const result=await api('publish',{content,revision});revision=result.revision;dirty=false;showState();msg('Published. Reload the portfolio to see it.')}finally{$('studio').inert=false}
})
$('logout').onclick=()=>run(async()=>{if(!dirty||confirm('Discard changes and sign out?')){await api('logout');dirty=false;location.reload()}})
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
run(()=>openStudio().catch(e=>{if($('login').hidden)throw e}))
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
