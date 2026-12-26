// The four off-road cars: every value of their physics, inside of what still drives. The game and the server check it again
let carSheet
function drawCars(){
 const {limits,cars}=carSheet,shown=v=>String(+(+v).toFixed(2))
 const all=node(editor,'button','Reset all four cars');all.className='add'
 all.onclick=()=>{if(confirm('Set every car back to how it was built?')){delete content.cars;edited();draw('cars')}}
 const cards=node(editor,'div');cards.className='cards cars'
 for(const [name,{title,values}] of Object.entries(cars)){
 const card=node(cards,'details'),head=node(card,'summary');node(head,'b',title)
 const mark=node(head,'span'),warning=node(card,'p');mark.className='hint';warning.className='hint warning';warning.setAttribute('role','alert')
 const rows=[]
 const get=key=>content.cars?.[name]?.[key]??values[key]
 const show=()=>{
 const n=Object.keys(content.cars?.[name]||{}).length
 mark.textContent=n?n+(n>1?' values changed':' value changed'):'As built'
 warning.textContent=get('topLow')>=get('topHigh')*.7?'The crawler gears are too fast for this top speed. Lower "'+limits.topLow.title+'" or raise "'+limits.topHigh.title+'".':get('low')<=get('high')*1.5?'4L must pull much harder than 4H. Raise "'+limits.low.title+'" or lower "'+limits.high.title+'".':''
 warning.hidden=!warning.textContent
 for(const update of rows)update()
 }
 for(const [key,limit] of Object.entries(limits)){
 const label=node(card,'label',limit.title),value=node(label,'output'),input=node(label,'input'),text=node(label,'small',limit.text)
 text.className='hint'
 Object.assign(input,{type:'range',min:limit.least,max:limit.most,step:limit.step})
 input.oninput=()=>{
 const v=+input.value,cars=content.cars||={},car=cars[name]||={}
 if(Math.abs(v-values[key])<limit.step/2)delete car[key];else car[key]=v
 if(!Object.keys(car).length)delete cars[name]
 if(!Object.keys(cars).length)delete content.cars
 edited();show()
 }
 rows.push(()=>{input.value=get(key);value.textContent=shown(get(key))+(get(key)===values[key]?'':' (built with '+shown(values[key])+')')})
 }
 const reset=node(card,'button','Reset this car')
 reset.onclick=()=>{if(content.cars){delete content.cars[name];if(!Object.keys(content.cars).length)delete content.cars}edited();show()}
 show()
 }
}
// What stops publishing, or an empty text
function carTrouble(){
 for(const [name,car] of Object.entries(content.cars||{})){
 const all={...carSheet.cars[name]?.values,...car}
 if(!(all.topLow<all.topHigh*.7&&all.low>all.high*1.5))return carSheet.cars[name]?.title+': the gears don\'t fit together. Open the car to see why.'
 }
 return ''
}
