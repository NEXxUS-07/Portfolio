const $=id=>document.getElementById(id),editor=$('editor'),statusLine=$('status')
const tabs={world:'World map',community:'Whispers & times',projects:'Projects',experience:'Experience',skills:'Skills',awards:'Certifications',media:'Media',resume:'Résumé',stats:'Analytics'}
let content,revision,stats,dirty=false,busy=false
function msg(text){statusLine.textContent=text}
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
function edited(){dirty=true;msg('Unpublished changes · Keep this tab open')}
function upload(parent,obj,key,label){
 const pdf=key==='resume'
 const preview=node(parent,pdf?'a':'img')
 function update(){
 preview.hidden=!obj[key]
 if(!obj[key])return
 const path='/'+obj[key].replace(/^\//,'')
 if(pdf){preview.href=path;preview.textContent='Download current PDF ↓'}else{preview.src=path;preview.alt=obj.title}
 }
 update()
 const input=node(node(parent,'label',pdf?'Upload PDF · 3 MB maximum':label||'Replace image · 16:9 recommended · 3 MB maximum'),'input')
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
function draw(key){
 editor.replaceChildren()
 for(const btn of document.querySelectorAll('nav button'))btn.classList.toggle('active',btn.textContent===tabs[key])
 if(key==='stats'){
 const total=stats.reduce((n,r)=>n+r[1]+r[2],0)
 node(editor,'h2',total+' page views · last 30 days')
 node(editor,'p','Daily views in UTC. Repeat visits count separately.')
 node(editor,'button','Refresh').onclick=()=>run(async()=>{stats=await api('stats');draw(key)})
 const table=node(editor,'table')
 for(const row of [['Date','3D tour','Recruiter'],...stats]){const tr=node(table,'tr');row.forEach(v=>node(tr,'td',v))}
 return
 }
 if(key==='world'){drawWorld();return}
 if(key==='community'){drawCommunity();return}
 if(key==='resume'){upload(editor,content,'resume');return}
 const media=key==='media',list=media?content.projects:content[key]
 if(!media){
 const add=node(editor,'button','+ Add entry')
 add.disabled=key==='projects'&&list.length>=10
 add.onclick=()=>{list.push(key==='projects'?{title:'',image:'assets/exhibit-1.webp'}:{title:''});edited();draw(key);const d=editor.lastChild;d.open=true;d.querySelector('input').focus()}
 }
 list.forEach((obj,i)=>{
 const card=node(editor,media?'div':'details')
 if(media)card.className='box'
 const title=node(card,media?'b':'summary',obj.title||'New entry')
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
 const remove=node(card,'button','Delete entry');remove.className='remove'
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
 $('login').hidden=true;$('studio').hidden=false;$('logout').hidden=false;msg(dirty?'Unpublished changes':'');draw('world')
}
for(const [k,name] of Object.entries(tabs))node(document.querySelector('nav'),'button',name).onclick=()=>draw(k)
$('login').onsubmit=e=>{e.preventDefault();run(async()=>{const password=e.target.password.value;e.target.reset();await api('login',{password});await openStudio()})}
$('publish').onclick=()=>run(async()=>{
 if(content.projects.some(p=>p.link&&!/^https:\/\//i.test(p.link)))throw Error('Project links must start with https://')
 if((content.world||[]).some(i=>i.link&&!/^https:\/\//i.test(i.link)))throw Error('Map links must start with https://')
 if(!confirm('Publish these changes to both portfolio views?'))return
 $('studio').inert=true
 try{const result=await api('publish',{content,revision});revision=result.revision;dirty=false;msg('Published · Reload the portfolio to see changes.')}finally{$('studio').inert=false}
})
$('logout').onclick=()=>run(async()=>{if(!dirty||confirm('Discard changes and sign out?')){await api('logout');dirty=false;location.reload()}})
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
run(openStudio)
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
