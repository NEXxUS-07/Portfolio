const $=id=>document.getElementById(id),editor=$('editor'),statusLine=$('status')
const groups=[['',{stats:'Overview'}],['3D world',{world:'World map',community:'Riders'}],['Portfolio',{projects:'Projects',experience:'Experience',skills:'Skills',awards:'Certifications'}],['Files',{media:'Images',resume:'Résumé'}]]
const tabs=Object.assign({},...groups.map(g=>g[1]))
const intro={projects:'The first entries come first in the 3D world and on the reading page. Up to 10.',experience:'Your work and internships.',skills:'Groups of tools and languages.',awards:'Certificates, awards and courses.',media:'One picture for each project.',resume:'The PDF behind every résumé button.'}
let content,revision,stats,dirty=false,busy=false,current='stats',msgTimer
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
 for(const [value,label,tab] of [[tour+reading,'Page views, last 30 days'],[tour,'3D world'],[reading,'Reading page'],[(content.world||[]).length,'Things you placed','world'],[content.projects.length,'Projects','projects']]){
 const tile=node(tiles,tab?'button':'div');tile.className='tile';node(tile,'b',value.toLocaleString());node(tile,'span',label)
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
}
const cardsOf=()=>editor.querySelector('.cards')
function menu(open){document.body.classList.toggle('menu',open);$('more').setAttribute('aria-expanded',open)}
function draw(key){
 if(key!==current)scrollTo(0,0)
 current=key;menu(false)
 editor.replaceChildren();$('heading').textContent=tabs[key]
 for(const btn of document.querySelectorAll('nav [data-tab]')){btn.classList.toggle('active',btn.dataset.tab===key);btn.dataset.tab===key?btn.setAttribute('aria-current','page'):btn.removeAttribute('aria-current')}
 if(intro[key])node(editor,'p',intro[key]).className='hint'
 if(key==='stats'){drawStats();return}
 if(key==='world'){drawWorld();return}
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
 stats=await api('stats')
 if(!content){
 const response=await fetch('/api/studio?op=content',{cache:'no-store'})
 if(!response.ok)throw Error('Could not load published content.')
 const state=await response.json()
 revision=state?.revision||''
 content=state?.content||await (await fetch('/admin/defaults.json')).json()
 }
 $('login').hidden=true;$('studio').hidden=false;msg('');showState();draw(current)
}
for(const [title,list] of groups){
 const group=node($('sections'),'div');if(title)node(group,'h2',title)
 for(const [key,name] of Object.entries(list)){const b=node(group,'button',name);b.dataset.tab=key;b.onclick=()=>draw(key)}
}
$('more').onclick=()=>menu(!document.body.classList.contains('menu'))
addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)})
$('login').onsubmit=e=>{e.preventDefault();run(async()=>{const password=e.target.password.value;e.target.reset();await api('login',{password});await openStudio()})}
$('publish').onclick=()=>run(async()=>{
 if(content.projects.some(p=>p.link&&!/^https:\/\//i.test(p.link)))throw Error('Project links must start with https://')
 if((content.world||[]).some(i=>i.link&&!/^https:\/\//i.test(i.link)))throw Error('Map links must start with https://')
 if(!confirm('Publish these changes to the 3D world and the reading page?'))return
 $('studio').inert=true
 try{const result=await api('publish',{content,revision});revision=result.revision;dirty=false;showState();msg('Published. Reload the portfolio to see it.')}finally{$('studio').inert=false}
})
$('logout').onclick=()=>run(async()=>{if(!dirty||confirm('Discard changes and sign out?')){await api('logout');dirty=false;location.reload()}})
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
run(()=>openStudio().catch(e=>{if($('login').hidden)throw e}))
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
