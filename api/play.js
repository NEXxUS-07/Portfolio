// Riders who see each other: who is there, which room, and the first messages of their direct connections.
// Nothing is kept: a rider who is silent for 40 seconds is gone.
const {randomUUID,randomBytes,randomInt}=require('node:crypto')
const {url,token,hash,db,prefix,limited,rude,link}=require('./_shared.js')
const PLAYERS=prefix+'play:players',MAIL=prefix+'play:mail',COUNT=prefix+'play:count'
const SILENCE=40000,GHOST=8000,ROOM=8
const ID=/^[0-9a-f-]{36}$/
// "x,y,z,rotation,flags,progress": the slow way, for those who cannot connect directly
// Optional: a TURN server of your own, for networks that allow no direct connection. Without one the slow way is used
const {TURN_URL,TURN_USER,TURN_PASSWORD}=process.env
const relay=TURN_URL&&TURN_USER&&TURN_PASSWORD?{urls:TURN_URL.split(','),username:TURN_USER,credential:TURN_PASSWORD}:undefined
// Or the relay of Cloudflare, with a key of your own: a password for each rider, good for a few hours. Asked once in ten minutes
const {CLOUDFLARE_TURN_ID,CLOUDFLARE_TURN_TOKEN}=process.env
let lent=null
async function getRelay(){
 if(relay||!CLOUDFLARE_TURN_ID||!CLOUDFLARE_TURN_TOKEN)return relay
 if(lent&&Date.now()-lent.t<600000)return lent.servers
 try{
 const response=await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/'+CLOUDFLARE_TURN_ID+'/credentials/generate-ice-servers',{method:'POST',headers:{Authorization:'Bearer '+CLOUDFLARE_TURN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({ttl:21600}),signal:AbortSignal.timeout(2500)})
 const {iceServers}=await response.json()
 lent={t:Date.now(),servers:[iceServers].flat().find(s=>s&&s.credential)}
 return lent.servers
 }catch{return undefined}
}
const STATE=/^[-0-9.,]{0,60}$/

// Forgets the silent ones, then gives everybody
const EVERYBODY=`
local now=tonumber(ARGV[1]) local all={} local raw=redis.call('HGETALL',KEYS[1])
for i=1,#raw,2 do local p=cjson.decode(raw[i+1])
 if now-p.t>${SILENCE} then redis.call('HDEL',KEYS[1],raw[i]) redis.call('HDEL',KEYS[2],raw[i]) else p.id=raw[i] all[#all+1]=p end end
`
const MEMBERS=`
local function members(room,f) local list={} for _,p in ipairs(all) do if p.r==room then list[#list+1]={id=p.id,n=p.n,c=p.c,j=p.j,s=p.s,q=now-p.t,o=(f and f~='' and p.f==f) and 1 or 0} end end return list end
`
const JOIN=EVERYBODY+MEMBERS+`
local room=ARGV[5] local private=ARGV[6]
-- The same page was here before: known by its old key, by its own mark when an answer got lost, or the same visitor who went silent
for i=#all,1,-1 do local p=all[i] if (p.id==ARGV[8] and p.h==ARGV[9]) or (ARGV[10]~='' and p.d==ARGV[10]) or (ARGV[7]~='' and p.f==ARGV[7] and now-p.t>${GHOST}) then redis.call('HDEL',KEYS[1],p.id) if p.id~=ARGV[2] then redis.call('HDEL',KEYS[2],p.id) end table.remove(all,i) end end
local sizes={} local open={}
for _,p in ipairs(all) do sizes[p.r]=(sizes[p.r] or 0)+1 open[p.r]=p.p end
if room=='' then
 if private=='0' then local best=0 for r,n in pairs(sizes) do if open[r]=='0' and n<${ROOM} and n>best then best=n room=r end end end
 if room=='' then for i=11,#ARGV do if not sizes[ARGV[i]] then room=ARGV[i] break end end end
else
 if (sizes[room] or 0)>=${ROOM} then return 'full' end
 private=open[room] or '1'
end
-- Somebody else has this place
if redis.call('HEXISTS',KEYS[1],ARGV[2])==1 then return 'taken' end
local number=redis.call('INCR',KEYS[3])
local me={t=now,h=ARGV[3],n=ARGV[4],c=number%8,r=room,p=private,j=number,s='',f=ARGV[7],d=ARGV[10]}
redis.call('HSET',KEYS[1],ARGV[2],cjson.encode(me)) redis.call('EXPIRE',KEYS[1],600) redis.call('EXPIRE',KEYS[2],600)
me.h=nil me.d=nil me.id=ARGV[2] all[#all+1]=me
return cjson.encode({room=room,private=private,number=number,colour=me.c,members=members(room,ARGV[7]),online=#all})
`
const BEAT=`
local raw=redis.call('HGET',KEYS[1],ARGV[2]) if not raw then return 'gone' end
local me=cjson.decode(raw) if me.h~=ARGV[3] then return 'gone' end
me.t=tonumber(ARGV[1]) me.s=ARGV[4] redis.call('HSET',KEYS[1],ARGV[2],cjson.encode(me)) redis.call('EXPIRE',KEYS[1],600)
`+EVERYBODY+MEMBERS+`
local here={} for _,p in ipairs(all) do if p.r==me.r then here[p.id]=true end end
for i=6,#ARGV,2 do if here[ARGV[i]] then
 local box=redis.call('HGET',KEYS[2],ARGV[i]) box=box and cjson.decode(box) or {}
 if #box<24 then local last=box[#box] box[#box+1]={from=ARGV[2],data=ARGV[i+1],k=math.max(now,last and last.k and last.k+1 or 0)} redis.call('HSET',KEYS[2],ARGV[i],cjson.encode(box)) redis.call('EXPIRE',KEYS[2],600) end
end end
-- Letters stay until the rider says that they arrived: an answer can get lost on the way
local raw=redis.call('HGET',KEYS[2],ARGV[2]) local mail={}
if raw then local got=tonumber(ARGV[5]) local box=cjson.decode(raw)
 for _,m in ipairs(box) do if got<0 or (m.k or 0)>got then mail[#mail+1]=m end end
 if got<0 or #mail==0 then redis.call('HDEL',KEYS[2],ARGV[2]) elseif #mail<#box then redis.call('HSET',KEYS[2],ARGV[2],cjson.encode(mail)) end end
return cjson.encode({members=members(me.r,me.f),mail=mail,online=#all})
`
const LEAVE=`local raw=redis.call('HGET',KEYS[1],ARGV[1]) if raw and cjson.decode(raw).h==ARGV[2] then redis.call('HDEL',KEYS[1],ARGV[1]) redis.call('HDEL',KEYS[2],ARGV[1]) end return 1`

const list=v=>Array.isArray(v)?v:[]            // Lua writes an empty list as {}
const secret=v=>hash(String(v)).toString('hex').slice(0,24)
const cleanName=v=>[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('')

module.exports=async(req,res)=>{
 const op=req.query.op
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'Playing together is not set up yet.'})
 try{
 if(req.method==='GET'&&op==='who'){
 const raw=await db('HVALS',PLAYERS),now=Date.now()
 const all=raw.map(v=>JSON.parse(v)).filter(p=>now-p.t<SILENCE)
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=4, stale-while-revalidate=8')
 return send(200,{online:all.length,riders:all.filter(p=>p.p==='0').slice(0,24).map(p=>({name:p.n,colour:p.c,room:p.r}))})
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{}
 if(op==='join'){
 const name=cleanName(body.name),room=String(body.room||'')
 if(!name)return send(400,{error:'Write a name first.'})
 if(rude.test(name)||link.test(name))return send(400,{error:'Please pick another name.'})
 if(room&&!/^[1-9]\d{4}$/.test(room))return send(400,{error:'A room number has 5 digits.'})
 if(await limited(req,'play',40))return send(429,{error:'Too many tries. Wait a few minutes.'})
 // Who this is for the friends list, only if it is true. Never given to other riders
 const friend=body.friend&&ID.test(body.friend.id)?await db('HGET',prefix+'friends:users',body.friend.id):null
 const known=friend&&JSON.parse(friend).h===secret(body.friend.key)?body.friend.id:''
 const isBack=body.old&&ID.test(body.old.id)&&/^[0-9a-f]{32}$/.test(body.old.key)
 // Asleep for a while and in the same page: the same rider again, so that the lines to the others stay
 let id=isBack&&body.keep===true?body.old.id:randomUUID(),key=isBack&&body.keep===true?body.old.key:randomBytes(16).toString('hex')
 const old=[...isBack?[body.old.id,secret(body.old.key)]:['',''],ID.test(body.tab)?secret(body.tab):'']
 const codes=Array.from({length:6},()=>String(randomInt(10000,100000)))
 const enter=()=>db('EVAL',JOIN,3,PLAYERS,MAIL,COUNT,Date.now(),id,secret(key),name,room,body.isPrivate?'1':'0',known,...old,...codes)
 let result=await enter()
 if(result==='taken'){id=randomUUID();key=randomBytes(16).toString('hex');result=await enter()}
 if(result==='full')return send(409,{error:'This room is full. Eight riders is the most.'})
 const state=JSON.parse(result)
 return send(200,{id,key,name,...state,relay:await getRelay(),members:list(state.members)})
 }
 if(!ID.test(body.id))return send(400,{error:'Join first.'})
 if(op==='beat'){
 const state=typeof body.state==='string'&&STATE.test(body.state)?body.state:''
 const mail=list(body.mail).slice(0,8).filter(m=>m&&ID.test(m.to)&&typeof m.data==='string'&&m.data.length<=7000).flatMap(m=>[m.to,m.data])
 const result=await db('EVAL',BEAT,2,PLAYERS,MAIL,Date.now(),body.id,secret(body.key),state,Number.isFinite(body.got)?String(Math.max(0,Math.floor(body.got))):'-1',...mail)
 if(result==='gone')return send(410,{error:'Join again.'})
 const data=JSON.parse(result)
 return send(200,{online:data.online,members:list(data.members),mail:list(data.mail)})
 }
 if(op==='leave'){
 await db('EVAL',LEAVE,2,PLAYERS,MAIL,body.id,secret(body.key))
 return send(200,{})
 }
 return send(404,{})
 }catch{return send(503,{error:'The riders list is not answering. Try again soon.'})}
}
