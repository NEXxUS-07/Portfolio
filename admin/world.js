// World map and community tabs. Uses the helpers of studio.js (node, edited, run, api, upload, msg).
const WORLD={size:480,x:-120,z:-240,max:250}
const things={
 'Words and pictures':{sign:'Sign',picture:'Picture board'},
 'Play':{ramp:'Ramp',boost:'Boost pad',bounce:'Bounce pad',coin:'Coin',ball:'Giant ball',block0:'Block, red',block1:'Block, yellow',block2:'Block, blue',block3:'Block, other',note0:'Music tile 1',note1:'Music tile 2',note2:'Music tile 3',note3:'Music tile 4',note4:'Music tile 5',note5:'Music tile 6',note6:'Music tile 7',note7:'Music tile 8'},
 'Bombs and traps':{tnt:'TNT crate',giftBomb:'Gift bomb',mine:'Mine',cannon:'Cannon',spikes:'Spikes',iceSpikes:'Ice spikes',roller:'Rolling boulder',avalanche:'Giant snowball',bombBox:'Bomb pickup',rocketPad:'Anti-air rocket'},
 'Desert':{cactus:'Cactus',cactusSmall:'Small cactus',rock:'Rock',mesa:'Mesa',palm:'Palm tree',pyramid:'Pyramid',tent:'Tent',skull:'Skull',bones:'Bones',torch:'Torch',arch:'Rock arch',volcano:'Volcano',campfire:'Campfire',domino:'Domino',barrel:'Barrel'},
 'Snow':{pine:'Pine tree',peak:'Mountain',skiJump:'Ski jump',iceRock:'Icy rock',crystal:'Ice crystal',igloo:'Igloo',snowman:'Snowman',snowball:'Snowball',penguin:'Penguin',present:'Present',lamp:'Lamp',iceArch:'Ice arch'}
}
const thingName=type=>Object.values(things).map(group=>group[type]).find(Boolean)||type
const thingGroup=type=>Object.keys(things).findIndex(name=>things[name][type])
let placing='sign',picked=null,zoom=1,night=false
function pickType(parent,value){
 const select=node(parent,'select')
 for(const [name,group] of Object.entries(things)){
 const list=node(select,'optgroup');list.label=name
 for(const [type,label] of Object.entries(group))node(list,'option',label).value=type
 }
 select.value=value
 return select
}
function drawWorld(){
 const list=content.world??=[]
 const round=v=>Math.round(v*10)/10
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
 node(editor,'p','Choose a thing, then tap the map to place it. Drag a pin to move it. Tap a pin to edit it. Visitors see it after you publish.').className='hint'
 const tools=node(editor,'div');tools.className='tools'
 const choice=pickType(node(tools,'label','Place'),placing);choice.onchange=()=>{placing=choice.value}
 const zoomOut=node(tools,'button','−'),zoomIn=node(tools,'button','+'),light=node(tools,'button',night?'Day map':'Night map'),count=node(tools,'span')
 zoomOut.ariaLabel='Zoom out';zoomIn.ariaLabel='Zoom in'
 const split=node(editor,'div');split.className='split'
 const frame=node(split,'div');frame.className='map'
 const map=node(frame,'div');map.className='land'
 const image=node(map,'img');image.alt='Map of the world';image.draggable=false
 const setImage=()=>{image.src='/world/ui/map/map-'+(night?'night':'day')+'.webp';light.textContent=night?'Day map':'Night map'}
 setImage();light.onclick=()=>{night=!night;setImage()}
 const setZoom=(value,keep=true)=>{
 const x=(frame.scrollLeft+frame.clientWidth/2)/map.offsetWidth||.5,y=(frame.scrollTop+frame.clientHeight/2)/map.offsetHeight||.5
 zoom=clamp(value,1,6);map.style.width=zoom*100+'%'
 if(keep){frame.scrollLeft=x*map.offsetWidth-frame.clientWidth/2;frame.scrollTop=y*map.offsetHeight-frame.clientHeight/2}
 }
 zoomIn.onclick=()=>setZoom(zoom*1.5);zoomOut.onclick=()=>setZoom(zoom/1.5);setZoom(zoom,false)
 const panel=node(split,'div');panel.className='box'
 const place=e=>{
 const box=map.getBoundingClientRect()
 return {x:round(clamp((e.clientX-box.left)/box.width*WORLD.size+WORLD.x,-118,358)),z:round(clamp((e.clientY-box.top)/box.height*WORLD.size+WORLD.z,-238,238))}
 }
 const pins=new Map()
 const setPin=item=>{
 const pin=pins.get(item)
 pin.style.left=(item.x-WORLD.x)/WORLD.size*100+'%';pin.style.top=(item.z-WORLD.z)/WORLD.size*100+'%'
 pin.className='pin kind'+thingGroup(item.type)+(item===picked?' picked':'')
 pin.title=pin.ariaLabel=(item.title||thingName(item.type))
 }
 const pick=item=>{const old=picked;picked=item;if(pins.has(old))setPin(old);if(item)setPin(item);drawPanel()}
 const addPin=item=>{
 const pin=node(map,'button');pins.set(item,pin);setPin(item)
 let start=null
 pin.onpointerdown=e=>{pin.setPointerCapture(e.pointerId);start={x:e.clientX,y:e.clientY,moved:false};e.stopPropagation()}
 pin.onpointermove=e=>{
 if(!start||!start.moved&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<6)return
 start.moved=true;Object.assign(item,place(e));setPin(item)
 }
 pin.onpointerup=()=>{if(start?.moved){edited();if(item===picked)drawPanel()}start=null}
 pin.onpointercancel=()=>{start=null}
 pin.onclick=e=>{e.stopPropagation();pick(item)}
 pin.onkeydown=e=>{
 const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
 if(!step)return
 e.preventDefault();item.x=clamp(round(item.x+step[0]),-94,286);item.z=clamp(round(item.z+step[1]),-190,190);setPin(item);edited();if(item===picked)drawPanel()
 }
 }
 const refreshCount=()=>{count.textContent=list.length+' / '+WORLD.max+' placed'}
 const add=item=>{
 if(list.length>=WORLD.max)return msg('The map holds '+WORLD.max+' things. Delete one first.')
 list.push(item);addPin(item);edited();refreshCount();pick(item)
 }
 map.onclick=e=>add({type:placing,...place(e),rotation:.8,scale:1})
 function drawPanel(){
 panel.replaceChildren()
 const item=picked
 if(!item){node(panel,'p',list.length?'Tap a pin to edit it.':'Nothing placed yet. Tap the map to add your first sign.');return}
 node(panel,'b',thingName(item.type)+' · '+item.x+', '+item.z)
 const type=pickType(node(panel,'label','Type'),item.type)
 type.onchange=()=>{item.type=type.value;setPin(item);edited();drawPanel()}
 const field=(key,label,max,tag='input')=>{
 const input=node(node(panel,'label',label),tag);input.maxLength=max;input.value=item[key]||''
 input.oninput=()=>{if(input.value.trim())item[key]=input.value;else delete item[key];setPin(item);edited()}
 }
 field('title',item.type==='sign'?'Title, written on the sign':'Title',40)
 field('text','Details, shown when the rider presses Enter or taps',1500,'textarea')
 field('link','Link (https)',500)
 upload(panel,item,'image','Image · 3 MB maximum')
 if(item.image)node(panel,'button','Remove image').onclick=()=>{delete item.image;edited();drawPanel()}
 const slide=(key,label,min,max,step,get,set,unit)=>{
 const row=node(panel,'label',label+' '),value=node(row,'b'),input=node(row,'input')
 input.type='range';input.min=min;input.max=max;input.step=step;input.value=get();value.textContent=input.value+unit
 input.oninput=()=>{item[key]=set(+input.value);value.textContent=input.value+unit;edited()}
 }
 slide('rotation','Turn',0,360,5,()=>Math.round((item.rotation??0)*180/Math.PI),v=>Math.round(v*Math.PI/180*1000)/1000,'°')
 slide('scale','Size',.5,3,.1,()=>item.scale??1,v=>v,'×')
 const row=node(panel,'div');row.className='tools'
 node(row,'button','Duplicate').onclick=()=>add({...item,x:clamp(round(item.x+4),-94,286)})
 const remove=node(row,'button','Delete');remove.className='remove'
 remove.onclick=()=>{list.splice(list.indexOf(item),1);pins.get(item).remove();pins.delete(item);edited();refreshCount();pick(null)}
 }
 for(const item of list)addPin(item)
 if(!list.includes(picked))picked=null
 refreshCount();drawPanel()
}
function drawCommunity(){
 node(editor,'p','Left by visitors and shared with everyone. Deleting is immediate and can take a few seconds to reach visitors.').className='hint'
 const area=node(editor,'div');area.className='boxes'
 const show=state=>{
 area.replaceChildren()
 const table=(title,list,kind,cells)=>{
 const card=node(area,'section');card.className='box';node(card,'h2',title+' ('+list.length+')')
 if(!list.length){node(card,'p','Nothing yet.').className='hint';return}
 const rows=node(card,'table')
 for(const entry of list){
 const row=node(rows,'tr');for(const value of cells(entry))node(row,'td',value)
 const remove=node(node(row,'td'),'button','Delete');remove.className='remove'
 remove.onclick=()=>run(async()=>{if(confirm('Delete “'+cells(entry)[0]+'”?')){show(await api('remove',{kind,id:entry.id}));msg('Deleted.')}})
 }
 }
 table('Whispers',[...state.whispers].reverse(),'whisper',w=>[w.message,(w.countrycode||'').toUpperCase()])
 table('Lap times',state.scores,'score',s=>[s.tag,(s.countryCode||'').toUpperCase(),new Date(s.duration).toISOString().slice(14,23)])
 }
 const load=async()=>show(await api('community'))
 node(editor,'button','Refresh').onclick=()=>run(load)
 node(area,'p','Loading…')
 load().catch(e=>msg(e.message))
}
