// Endless Canyon: the best run of each rider, for everyone and among friends.
const {url,token,hash,db,prefix,limited,rude,link}=require('./_shared.js')
const KEY=prefix+'canyon',NAMES=KEY+':names',FRIENDS=KEY+':friends',USERS=prefix+'friends:users'
const ID=/^[0-9a-f-]{36}$/,MOST=1000
const cleanName=v=>[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('')
const SAVE=`
local old=redis.call('ZSCORE',KEYS[1],ARGV[1])
if not old or tonumber(ARGV[2])>tonumber(old) then redis.call('ZADD',KEYS[1],ARGV[2],ARGV[1]) end
redis.call('HSET',KEYS[2],ARGV[1],ARGV[3])
if ARGV[4]~='' then local mine=redis.call('HGET',KEYS[3],ARGV[4]) if not mine or tonumber(ARGV[2])>tonumber(mine) then redis.call('HSET',KEYS[3],ARGV[4],ARGV[2]) end end
local over=redis.call('ZCARD',KEYS[1])-${MOST}
if over>0 then for _,v in ipairs(redis.call('ZRANGE',KEYS[1],0,over-1)) do redis.call('ZREM',KEYS[1],v) redis.call('HDEL',KEYS[2],v) end end
return redis.call('ZREVRANK',KEYS[1],ARGV[1])
`
async function board(me){
 const [raw,count]=await Promise.all([db('ZREVRANGE',KEY,0,24,'WITHSCORES'),db('ZCARD',KEY)])
 const ids=raw.filter((_,i)=>i%2===0),names=ids.length?await db('HMGET',NAMES,...ids):[]
 return {count,scores:ids.map((id,i)=>({name:names[i]||'Rider',score:+raw[2*i+1],...(id===me?{isMe:true}:{})}))}
}
// Only for the one who has the key of this list
async function getFriend(friend){
 if(!friend||!ID.test(friend.id))return null
 const raw=await db('HGET',USERS,friend.id),user=raw&&JSON.parse(raw)
 return user&&user.h===hash(String(friend.key)).toString('hex').slice(0,24)?{...user,id:friend.id}:null
}
async function friendsBoard(user){
 const others=Object.keys(user.f||{}).filter(id=>ID.test(id)),ids=[user.id,...others]
 const [scores,users]=await Promise.all([db('HMGET',FRIENDS,...ids),others.length?db('HMGET',USERS,...others):[]])
 return ids.map((id,i)=>{
 const other=i?users[i-1]&&JSON.parse(users[i-1]):user
 return other&&(!i||other.f?.[user.id])?{name:other.n,score:+scores[i]||0,...(i?{}:{isMe:true})}:null
 }).filter(Boolean).sort((a,b)=>b.score-a.score)
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'The list is not set up yet.'})
 try{
 if(req.method==='GET'){
 const state=await board()
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=5, stale-while-revalidate=15')
 return send(200,state)
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{},{score,metres}=body
 if(!ID.test(body.id))return send(400,{error:'This result could not be saved.'})
 const me=hash(body.id).toString('hex').slice(0,24),user=await getFriend(body.friend)
 let rank=null
 // Without a score: only the lists
 if(score!==undefined){
 const name=cleanName(body.name)
 // Ten times the best points for every metre, coins and tricks included, is more than anybody reaches
 if(!Number.isInteger(score)||!Number.isInteger(metres)||metres<1||metres>23000||score<1||score>metres*110+20000)return send(400,{error:'This result could not be saved.'})
 if(!name)return send(400,{error:'Write your name first.'})
 if(rude.test(name)||link.test(name))return send(400,{error:'Please pick another name.'})
 if(await limited(req,'canyon',40))return send(429,{error:'Too many results sent. Try again in 10 minutes.'})
 rank=await db('EVAL',SAVE,3,KEY,NAMES,FRIENDS,me,score,name,user?user.id:'')
 }
 else if(await limited(req,'canyon-look',90))return send(429,{error:'Too many tries. Wait a few minutes.'})
 else rank=await db('ZREVRANK',KEY,me)
 const [state,friends]=await Promise.all([board(me),user?friendsBoard(user):null])
 return send(200,{...state,rank:Number.isInteger(rank)?rank+1:null,friends})
 }catch{return send(503,{error:'The list is not answering. Try again soon.'})}
}
