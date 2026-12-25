// The challenge of the day, the same for everyone. A day ends at midnight UTC, and its list is gone two days later.
const {url,token,hash,db,prefix,limited,rude,link}=require('./_shared.js')
const today=()=>Math.floor(Date.now()/86400000)
// Same order as folio/sources/Game/Daily/challenges.js. Times are in milliseconds, the shortest first
const KINDS=[{least:12000,most:900000,isTime:true},{least:1,most:60000},{least:12000,most:900000,isTime:true},{least:100,most:15000}]
const cleanName=v=>[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('')
const MOST=500
// Keeps the best of each rider. The list is always from the lowest number, so points are stored below zero
const SAVE=`
local old=redis.call('ZSCORE',KEYS[1],ARGV[1])
if not old or tonumber(ARGV[2])<tonumber(old) then redis.call('ZADD',KEYS[1],ARGV[2],ARGV[1]) end
redis.call('HSET',KEYS[2],ARGV[1],ARGV[3])
if redis.call('ZCARD',KEYS[1])>${MOST} then local out=redis.call('ZRANGE',KEYS[1],${MOST},-1) for _,v in ipairs(out) do redis.call('ZREM',KEYS[1],v) redis.call('HDEL',KEYS[2],v) end end
redis.call('EXPIRE',KEYS[1],259200) redis.call('EXPIRE',KEYS[2],259200)
return redis.call('ZRANK',KEYS[1],ARGV[1])
`
async function board(day,me){
 const key=prefix+'daily:'+day,[raw,count]=await Promise.all([db('ZRANGE',key,0,9,'WITHSCORES'),db('ZCARD',key)])
 const ids=raw.filter((_,i)=>i%2===0),names=ids.length?await db('HMGET',key+':names',...ids):[]
 return {day,count,scores:ids.map((id,i)=>({name:names[i]||'Rider',score:Math.abs(+raw[2*i+1]),...(id===me?{isMe:true}:{})}))}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'The list is not set up yet.'})
 try{
 if(req.method==='GET'){
 const state=await board(today())
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=5, stale-while-revalidate=15')
 return send(200,state)
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{},{day,score}=body,name=cleanName(body.name)
 // A ride that began just before midnight still counts
 const isOpen=day===today()||day===today()-1&&Date.now()%86400000<1200000
 if(!Number.isInteger(day)||!isOpen)return send(400,{error:'This day is over. There is a new challenge now.'})
 const kind=KINDS[day%KINDS.length]
 if(!/^[0-9a-f-]{36}$/.test(body.id)||!Number.isInteger(score)||score<kind.least||score>kind.most)return send(400,{error:'This result could not be saved.'})
 if(!name)return send(400,{error:'Write your name first.'})
 if(rude.test(name)||link.test(name))return send(400,{error:'Please pick another name.'})
 if(await limited(req,'daily',20))return send(429,{error:'Too many results sent. Try again in 10 minutes.'})
 const key=prefix+'daily:'+day,me=hash(body.id).toString('hex').slice(0,24)
 const rank=await db('EVAL',SAVE,2,key,key+':names',me,kind.isTime?score:-score,name)
 return send(200,{...await board(day,me),rank:Number.isInteger(rank)?rank+1:null})
 }catch{return send(503,{error:'The list is not answering. Try again soon.'})}
}
