// Friends of the riders: saved by both, asked to join, and a message to the phone when the site is closed.
// Kept: a name, the last visit, the friends, and where to send messages. Forgotten after half a year without a visit.
const {randomUUID,randomBytes,generateKeyPairSync,createPrivateKey,sign}=require('node:crypto')
const {url,token,hash,db,prefix,limited,rude,link}=require('./_shared.js')
const USERS=prefix+'friends:users',SEEN=prefix+'friends:seen',VAPID=prefix+'friends:vapid',PLAYERS=prefix+'play:players'
const ID=/^[0-9a-f-]{36}$/,GAMES=['','moto','crown','drag','trail','trail-peak','trail-amazon','trail-safari','trail-redrock']
// Only the message services of the browsers, never another address
const SERVICES=/^https:\/\/(fcm\.googleapis\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[\x21-\x7e]{1,900}$/

const START=`
for _,id in ipairs(redis.call('ZRANGEBYSCORE',KEYS[2],0,tonumber(ARGV[1])-15552000000,'LIMIT',0,50)) do redis.call('HDEL',KEYS[1],id) redis.call('ZREM',KEYS[2],id) end
redis.call('HSET',KEYS[1],ARGV[2],ARGV[4]) redis.call('ZADD',KEYS[2],ARGV[1],ARGV[2]) return 1
`
const ME=`
local now=tonumber(ARGV[1])
local function get(id) local raw=redis.call('HGET',KEYS[1],id) if raw then return cjson.decode(raw) end return nil end
local function put(id,user) redis.call('HSET',KEYS[1],id,cjson.encode(user)) end
local function size(map) local n=0 for _ in pairs(map) do n=n+1 end return n end
local function player(id) local raw=redis.call('HGET',KEYS[3],id) if not raw then return nil end local p=cjson.decode(raw) if now-p.t>25000 then return nil end return p end
local id=ARGV[2] local me=get(id) if not me or me.h~=ARGV[3] then return 'gone' end
`
const LOOK=ME+`
for from,t in pairs(me.a) do if now-t>1209600000 then me.a[from]=nil end end
for from,call in pairs(me.c) do if now-call.t>600000 or not me.f[from] then me.c[from]=nil end end
local friends,asks,calls={},{},{}
if ARGV[5]~='1' then
 me.t=now if ARGV[4]~='' then me.n=ARGV[4] end redis.call('ZADD',KEYS[2],now,id)
 local riding={} local raw=redis.call('HGETALL',KEYS[3])
 for i=1,#raw,2 do local p=cjson.decode(raw[i+1]) if p.f and p.f~='' and now-p.t<=40000 then p.id=raw[i] riding[p.f]=p end end
 for other in pairs(me.f) do local user=get(other)
  if user and user.f[id] then local p=riding[other] friends[#friends+1]={id=other,n=user.n,t=user.t,player=p and p.id,room=p and p.p=='0' and p.r or nil}
  else me.f[other]=nil end end
 put(id,me)
end
for from in pairs(me.a) do local user=get(from) if user then asks[#asks+1]={id=from,n=user.n} end end
for from,call in pairs(me.c) do local user=get(from) if user then calls[#calls+1]={id=from,n=user.n,r=call.r,g=call.g,t=call.t} end end
return cjson.encode({friends=friends,asks=asks,calls=calls,now=now})
`
const ADD=ME+`
local mine,other=player(ARGV[5]),player(ARGV[4])
if not mine or not other or mine.f~=id or mine.r~=other.r or not other.f or other.f=='' or other.f==id then return 'none' end
local user=get(other.f) if not user then return 'none' end
if me.f[other.f] and user.f[id] then return 'friends' end
if size(me.f)>=50 or size(user.f)>=50 or size(user.a)>=20 then return 'full' end
if me.a[other.f] then me.a[other.f]=nil me.f[other.f]=1 user.f[id]=1 put(id,me) put(other.f,user) return 'friends' end
user.a[id]=now put(other.f,user) return 'asked'
`
const ANSWER=ME+`
local from=ARGV[4] if not me.a[from] then return 'none' end
me.a[from]=nil local user=get(from)
if ARGV[5]=='1' and user then
 if size(me.f)>=50 or size(user.f)>=50 then return 'full' end
 me.f[from]=1 user.f[id]=1 user.a[id]=nil put(from,user)
end
put(id,me) return 'done'
`
const REMOVE=ME+`
local user=get(ARGV[4]) me.f[ARGV[4]]=nil me.c[ARGV[4]]=nil put(id,me)
if user then user.f[id]=nil user.c[id]=nil put(ARGV[4],user) end return 'done'
`
const CALL=ME+`
local mine,user=player(ARGV[5]),get(ARGV[4])
if not user or not me.f[ARGV[4]] or not user.f[id] then return 'none' end
if not mine or mine.f~=id then return 'room' end
if user.c[id] and now-user.c[id].t<20000 then return 'soon' end
user.c[id]={r=mine.r,g=ARGV[6],t=now} put(ARGV[4],user) return cjson.encode({s=user.s})
`
const HEARD=ME+`if me.c[ARGV[4]] then me.c[ARGV[4]]=nil put(id,me) end return 'done'`
const PUSH=ME+`me.s=ARGV[4] put(id,me) return 'done'`
const LOST=`local raw=redis.call('HGET',KEYS[1],ARGV[1]) if raw then local u=cjson.decode(raw) if u.s==ARGV[2] then u.s='' redis.call('HSET',KEYS[1],ARGV[1],cjson.encode(u)) end end return 1`

const list=v=>Array.isArray(v)?v:[]
const secret=v=>hash(String(v)).toString('hex').slice(0,24)
const cleanName=v=>{const name=[...String(v||'').normalize('NFKC').replace(/[\p{C}\p{Z}\s]+/gu,' ').replace(/[<>&"'`\\]/g,'').trim()].slice(0,14).join('');return rude.test(name)||link.test(name)?'':name}

// The message services want to know who sends. The pair is made once and stays in the database
async function vapid(){
 let raw=await db('GET',VAPID)
 if(!raw){
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'}),{x,y}=publicKey.export({format:'jwk'})
 const pub=Buffer.concat([Buffer.from([4]),Buffer.from(x,'base64url'),Buffer.from(y,'base64url')]).toString('base64url')
 await db('SET',VAPID,JSON.stringify({pub,key:privateKey.export({format:'jwk'})}),'NX')
 raw=await db('GET',VAPID)
 }
 return JSON.parse(raw)
}
// Without content: the worker of the page asks here what it is about
async function ring(endpoint,host){
 const {pub,key}=await vapid(),part=v=>Buffer.from(JSON.stringify(v)).toString('base64url')
 const text=part({typ:'JWT',alg:'ES256'})+'.'+part({aud:new URL(endpoint).origin,exp:Math.floor(Date.now()/1000)+3600,sub:'https://'+host})
 const signature=sign('sha256',Buffer.from(text),{key:createPrivateKey({key,format:'jwk'}),dsaEncoding:'ieee-p1363'}).toString('base64url')
 const response=await fetch(endpoint,{method:'POST',redirect:'error',headers:{Authorization:`vapid t=${text}.${signature}, k=${pub}`,TTL:'600',Urgency:'high'},signal:AbortSignal.timeout(4000)})
 return response.status
}

module.exports=async(req,res)=>{
 const op=req.query.op
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'Friends are not set up yet.'})
 try{
 if(req.method==='GET'&&op==='key')return send(200,{key:(await vapid()).pub})
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{},now=Date.now()
 if(op==='start'){
 const name=cleanName(body.name)
 if(!name)return send(400,{error:'Please pick another name.'})
 if(await limited(req,'friends',10))return send(429,{error:'Too many tries. Wait a few minutes.'})
 const id=randomUUID(),key=randomBytes(16).toString('hex')
 await db('EVAL',START,2,USERS,SEEN,now,id,'',JSON.stringify({h:secret(key),n:name,t:now,s:'',f:{},a:{},c:{}}))
 return send(200,{id,key})
 }
 const run=(script,...values)=>db('EVAL',script,3,USERS,SEEN,PLAYERS,now,body.id,secret(body.key),...values)
 const other=v=>ID.test(v)?v:''
 if(!ID.test(body.id))return send(400,{error:'Join first.'})
 if(['add','call'].includes(op)&&await limited(req,'friends-'+op,40))return send(429,{error:'Too many tries. Wait a few minutes.'})
 let result
 if(op==='look')result=await run(LOOK,cleanName(body.name),body.isQuiet?'1':'0')
 else if(op==='add')result=await run(ADD,other(body.player),other(body.me))
 else if(op==='answer')result=await run(ANSWER,other(body.friend),body.accept===true?'1':'0')
 else if(op==='remove')result=await run(REMOVE,other(body.friend))
 else if(op==='heard')result=await run(HEARD,other(body.friend))
 else if(op==='push'){
 const endpoint=String(body.endpoint||'')
 if(endpoint&&!SERVICES.test(endpoint))return send(400,{error:'This browser cannot get messages.'})
 result=await run(PUSH,endpoint)
 }
 else if(op==='call')result=await run(CALL,other(body.friend),other(body.me),GAMES.includes(body.game)?body.game:'')
 else return send(404,{})
 if(result==='gone')return send(410,{error:'Your friends list was not found.'})
 if(result==='none')return send(404,{error:op==='add'?'This rider cannot be saved right now.':'Not in your list any more.'})
 if(result==='full')return send(409,{error:'The list is full.'})
 if(result==='room')return send(409,{error:'Join a room first.'})
 if(result==='soon')return send(429,{error:'Asked a moment ago.'})
 if(op==='look'){const data=JSON.parse(result);return send(200,{now:data.now,friends:list(data.friends),asks:list(data.asks),calls:list(data.calls)})}
 if(op==='call'){
 const {s}=JSON.parse(result);let isSent=false
 if(s)try{const status=await ring(s,req.headers.host);isSent=status<300;if(status===404||status===410)await db('EVAL',LOST,1,USERS,body.friend,s)}catch{}
 return send(200,{isSent})
 }
 return send(200,{result})
 }catch{return send(503,{error:'The friends list is not answering. Try again soon.'})}
}
