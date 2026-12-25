// The wall of the visitors. What is left waits here, and only what the owner approves is ever sent to others.
const {randomUUID}=require('node:crypto')
const {db,prefix,rude,link}=require('./_shared.js')
const WAITING=prefix+'wall:waiting',SHOWN=prefix+'wall:shown'
const MOST=150,KEPT=200          // Waiting, and approved
const PLACES={wall:32,flags:16}  // Seen in the world, the newest first
const STICKERS=['star','heart','flame','bolt','crown','smile','bike','diamond','trophy','rocket','ghost','helmet']
const cleanName=v=>[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('')
const read=async key=>(await db('LRANGE',key,0,-1)).map(v=>JSON.parse(v))

// Lines of a drawing: whole numbers inside 400 x 200, at most 24 lines and 400 points
const strokes=v=>{
 if(!Array.isArray(v)||!v.length||v.length>24)return null
 let points=0
 for(const s of v){
 if(!Array.isArray(s)||s.length<2||s.length%2||(points+=s.length/2)>400)return null
 for(let i=0;i<s.length;i++)if(!Number.isInteger(s[i])||s[i]<0||s[i]>(i%2?200:400))return null
 }
 return v
}
// What came in, checked piece by piece. Gives the entry, or the reason to refuse it
function check(body){
 const n=cleanName(body.name)
 if(!n)return 'Write your name first.'
 if(rude.test(n)||link.test(n))return 'Please pick another name.'
 const entry={id:randomUUID(),k:body.kind,n,t:Date.now()}
 if(body.kind==='sign'){
 if(!strokes(body.strokes))return 'Draw your signature first, not too long.'
 return {...entry,s:body.strokes,c:Number.isInteger(body.colour)&&body.colour>=0&&body.colour<6?body.colour:0}
 }
 if(body.kind==='sticker')return STICKERS.includes(body.sticker)?{...entry,s:body.sticker}:'Pick a sticker.'
 if(body.kind==='flag')return /^[a-z]{2}(-[a-z]{2,3})?$/.test(body.country)?{...entry,s:body.country}:'Pick a flag.'
 return 'Pick a signature, a sticker or a flag.'
}
async function shown(){
 const all=await read(SHOWN)
 return {wall:all.filter(e=>e.k!=='flag').slice(0,PLACES.wall),flags:all.filter(e=>e.k==='flag').slice(0,PLACES.flags)}
}
// What became of the ones a visitor left: still waiting, or approved. The others are gone
async function states(ids){
 const [waiting,done]=await Promise.all([read(WAITING),read(SHOWN)])
 return Object.fromEntries(ids.flatMap(id=>waiting.some(e=>e.id===id)?[[id,'waiting']]:done.some(e=>e.id===id)?[[id,'shown']]:[]))
}
// False when too many are waiting: nobody can push out what others left
const leave=async entry=>await db('EVAL',"if redis.call('LLEN',KEYS[1])>=tonumber(ARGV[2]) then return 0 end redis.call('LPUSH',KEYS[1],ARGV[1]) return 1",1,WAITING,JSON.stringify(entry),MOST)===1
const everything=async()=>{const [waiting,done]=await Promise.all([read(WAITING),read(SHOWN)]);return {waiting,shown:done}}
const waitingCount=()=>db('LLEN',WAITING)
// Approved, or taken away for good
async function decide(ids,isApproved){
 for(const [key,list] of [[WAITING,await db('LRANGE',WAITING,0,-1)],[SHOWN,await db('LRANGE',SHOWN,0,-1)]])
 for(const v of list.reverse())if(ids.includes(JSON.parse(v).id)){
 if(isApproved&&key===SHOWN)continue
 await db('EVAL',"if redis.call('LREM',KEYS[1],0,ARGV[1])>0 and ARGV[2]=='1' then redis.call('LPUSH',KEYS[2],ARGV[1]) redis.call('LTRIM',KEYS[2],0,tonumber(ARGV[3])-1) end return 1",2,key,SHOWN,v,isApproved?'1':'0',KEPT)
 }
}
module.exports={states,check,shown,leave,everything,waitingCount,decide}
