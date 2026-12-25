// Visitor Wall tab: what waits for a yes, and what everybody sees. Uses the helpers of studio.js (node, run, api, msg, setWaiting).
const kinds={sign:'Signature',sticker:'Sticker',flag:'Flag'}
const art=import('/admin/wallArt.js')
const ago=t=>{const m=Math.max(0,Math.round((Date.now()-t)/60000));return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+(m<2160?' day ago':' days ago')}
async function paint(canvas,entry){
 const {drawEntry}=await art
 await document.fonts.load('700 40px "Amatic SC"').catch(()=>{})
 let flag=null
 if(entry.k==='flag'){flag=new Image();flag.src='/world/ui/flags/'+entry.s+'.webp';await flag.decode().catch(()=>{});if(!flag.naturalWidth)flag=null}
 const context=canvas.getContext('2d');context.clearRect(0,0,canvas.width,canvas.height)
 drawEntry(context,entry,20,14,canvas.width-40,canvas.height-24,flag)
}
function drawVisitorWall(){
 node(editor,'p','Visitors leave a signature, a sticker or a flag in your world. Until you approve it here, only the visitor who left it sees it. You can still delete it afterwards. No publishing needed.').className='hint'
 const area=node(editor,'div')
 const show=state=>{
 area.replaceChildren();setWaiting(state.waiting.length)
 const decide=(ids,approve,text)=>run(async()=>{show(await api('decide',{ids,approve}));msg(text)})
 const section=(title,list,empty,fill)=>{
 const card=node(area,'section');card.className='box'
 const line=node(card,'div');line.className='line';node(line,'h2',title+' ('+list.length+')')
 if(!list.length){node(card,'p',empty).className='hint';return line}
 const cards=node(card,'div');cards.className='notes'
 for(const entry of list){
 const note=node(cards,'article');note.className='note'
 const canvas=node(note,'canvas');canvas.width=360;canvas.height=270;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',kinds[entry.k]+' from '+entry.n);paint(canvas,entry)
 node(note,'b',entry.n);node(note,'span',kinds[entry.k]+', '+ago(entry.t))
 const row=node(note,'div');row.className='tools';fill(row,entry)
 }
 return line
 }
 const top=section('Waiting for you',state.waiting,'Nothing is waiting. New ones show up here.',(row,entry)=>{
 const yes=node(row,'button','Approve');yes.className='main';yes.onclick=()=>decide([entry.id],true,'On the wall.')
 const no=node(row,'button','Refuse');no.className='remove';no.onclick=()=>decide([entry.id],false,'Refused and deleted.')
 })
 if(state.waiting.length>1)node(top,'button','Approve all').onclick=()=>{if(confirm('Approve all '+state.waiting.length+'?'))decide(state.waiting.map(e=>e.id),true,'All on the wall.')}
 section('On the wall',state.shown,'The wall is still empty.',(row,entry)=>{
 const off=node(row,'button','Delete');off.className='remove';off.onclick=()=>{if(confirm('Delete what '+entry.n+' left? It leaves the wall for everyone.'))decide([entry.id],false,'Deleted from the wall.')}
 })
 if(state.shown.length)node(area,'p','The world shows the newest 32 signatures and stickers and the newest 16 flags. The last 200 are kept here.').className='hint'
 }
 const load=async()=>show(await api('wall'))
 node(area,'p','Loading…')
 load().catch(e=>msg(e.message))
}
