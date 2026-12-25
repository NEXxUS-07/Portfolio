// NEXX Peak: the summit book. Who has been on top, the best times, and how many mugs were lifted.
const {url,token,hash,db,prefix,limited,rude,link}=require('./_shared.js')
const KEY=prefix+'summit',LATEST=KEY+':latest',TIMES=KEY+':times',CHEERS=KEY+':cheers'
const ID=/^[0-9a-f-]{36}$/,MOST=1000
const cleanName=v=>[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('')
// One line for each rider: name, climbs and best time
const SAVE=`
local raw=redis.call('HGET',KEYS[1],ARGV[1]) local e=raw and cjson.decode(raw) or {c=0}
e.n=ARGV[2] e.c=e.c+1
local t=tonumber(ARGV[3]) if t and t>0 and (not e.t or t<e.t) then e.t=t redis.call('ZADD',KEYS[3],t,ARGV[1]) end
redis.call('HSET',KEYS[1],ARGV[1],cjson.encode(e)) redis.call('ZADD',KEYS[2],ARGV[4],ARGV[1])
local over=redis.call('ZCARD',KEYS[2])-${MOST}
if over>0 then for _,v in ipairs(redis.call('ZRANGE',KEYS[2],0,over-1)) do redis.call('ZREM',KEYS[2],v) redis.call('ZREM',KEYS[3],v) redis.call('HDEL',KEYS[1],v) end end
return 1
`
async function book(me){
 const [latest,times,count,cheers]=await Promise.all([db('ZREVRANGE',LATEST,0,19),db('ZRANGE',TIMES,0,9),db('ZCARD',LATEST),db('GET',CHEERS)])
 const ids=[...new Set([...latest,...times])],raw=ids.length?await db('HMGET',KEY,...ids):[]
 const all=new Map(ids.map((id,i)=>[id,raw[i]&&JSON.parse(raw[i])]))
 const show=list=>list.filter(id=>all.get(id)).map(id=>{const e=all.get(id);return {name:e.n,climbs:e.c||1,time:e.t||null,...(id===me?{isMe:true}:{})}})
 return {count,cheers:+cheers||0,latest:show(latest),fastest:show(times)}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'The book is not set up yet.'})
 try{
 if(req.method==='GET'){
 const state=await book()
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=5, stale-while-revalidate=15')
 return send(200,state)
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{},{time=null}=body
 if(body.cheer===true){
 if(await limited(req,'summit-cheer',30))return send(429,{error:'Enough for today!'})
 await db('INCR',CHEERS)
 return send(200,await book(ID.test(body.id)?hash(body.id).toString('hex').slice(0,24):null))
 }
 // Nobody is up there in less than a minute
 if(!ID.test(body.id)||time!==null&&(!Number.isFinite(time)||time<60||time>3600))return send(400,{error:'This climb could not be saved.'})
 const name=cleanName(body.name)
 if(!name)return send(400,{error:'Write your name first.'})
 if(rude.test(name)||link.test(name))return send(400,{error:'Please pick another name.'})
 if(await limited(req,'summit',20))return send(429,{error:'Too many climbs sent. Try again in 10 minutes.'})
 const me=hash(body.id).toString('hex').slice(0,24)
 await db('EVAL',SAVE,3,KEY,LATEST,TIMES,me,name,time===null?'0':String(Math.round(time*10)/10),String(Date.now()))
 return send(200,await book(me))
 }catch{return send(503,{error:'The book is not answering. Try again soon.'})}
}
