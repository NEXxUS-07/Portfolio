const {randomUUID,createHash,timingSafeEqual}=require('node:crypto')
const env=process.env, url=env.KV_REST_API_URL||env.UPSTASH_REDIS_REST_URL, token=env.KV_REST_API_TOKEN||env.UPSTASH_REDIS_REST_TOKEN
const password=env.PORTFOLIO_ADMIN_PASSWORD
const hash=s=>createHash('sha256').update(s).digest()
async function db(...cmd){
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(5000)})
 const data=await response.json()
 if(!response.ok||data.error)throw Error('Storage unavailable')
 return data.result
}
const day=i=>new Date(Date.now()-86400000*i).toISOString().slice(0,10)
const prefix='nova:v1:'
// Shared by every visitor of the 3D world
const whispersKey=prefix+'whispers',scoresKey=prefix+'scores'
async function community(all){
 const [whispers,scores]=await Promise.all([db('LRANGE',whispersKey,0,29),db('ZRANGE',scoresKey,0,all?99:9,'WITHSCORES')])
 return {
 whispers:whispers.map(v=>JSON.parse(v)).reverse(),
 scores:Array.from({length:scores.length/2},(_,i)=>({...JSON.parse(scores[2*i]),duration:+scores[2*i+1]}))
 }
}
// Rides of the ten best times: 10 bytes every tenth of a second
const ghostsKey=prefix+'ghosts'
const best=async()=>(await db('ZRANGE',scoresKey,0,9,'WITHSCORES')).reduce((list,v,i,all)=>i%2?list:[...list,{...JSON.parse(v),duration:+all[i+1]}],[])
const ride=(v,duration)=>{
 if(typeof v!=='string'||v.length>24100||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))return false
 const samples=Buffer.from(v,'base64').length/10
 return Number.isInteger(samples)&&Math.abs(samples-duration/100)<=3
}
async function topGhost(){
 const [scores,saved]=await Promise.all([best(),db('HKEYS',ghostsKey)])
 const first=scores.find(score=>saved.includes(score.id))
 const data=first&&await db('HGET',ghostsKey,first.id)
 return data?{tag:first.tag,duration:first.duration,data}:null
}
async function keepGhosts(){
 const ids=(await best()).map(score=>score.id)
 const old=(await db('HKEYS',ghostsKey)).filter(id=>!ids.includes(id))
 if(old.length)await db('HDEL',ghostsKey,...old)
}
const visitor=req=>hash((req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0]).toString('hex')
async function limited(req,name,max){
 const key=prefix+'limit:'+name+':'+visitor(req)+':'+Math.floor(Date.now()/600000)
 return await db('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],610) end;return n",1,key)>max
}
const country=v=>/^[a-z]{2}(-[a-z]{2,3})?$/i.test(v)?String(v).toLowerCase():''
const between=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const rude=/(f+[\W_]*[uv]+[\W_]*c+[\W_]*k|sh[i1!]t|b[i1!]tch|c[uv]nt|n[i1!]gg|f[a4]gg|wh[o0]re|sl[uv]t|\br[a4]p(e|ist)\b|p[o0]rn|\bd[i1!]ck|\bc[o0]ck\b|\bp[uv]ssy|\bkys\b|kill your|nazi|hitler|chutiy|madarch|b[eh]+nch|bh?osd|randi\b|\bgandu)/i
const link=/(https?:|www\.|:\/\/|\b[\w-]+\.(com|net|org|io|in|ru|xyz|top|me|co|gg|ly|app|dev|shop|info|biz|tk)\b|@\w+\.)/i
const text=(v,max)=>v===undefined||typeof v==='string'&&v.length<=max
// Things the owner places on the map
const placed=i=>i&&typeof i==='object'&&/^[a-z]+\d?(@\d)?$/i.test(i.type)&&i.type.length<20&&between(i.x,-96,288)&&between(i.z,-192,192)&&between(i.rotation??0,-7,7)&&between(i.scale??1,.3,4)&&text(i.title,40)&&text(i.text,1500)&&text(i.link,500)&&(!i.link||/^https:\/\//i.test(i.link))&&text(i.image,200)&&(!i.image||/^\/?(api\/studio\?op=media&id=|assets\/)/.test(i.image))
module.exports=async(req,res)=>{
 const op=req.query.op
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 const setup=[]
 if(!url)setup.push('connect the Redis REST URL')
 if(!token)setup.push('connect the Redis read/write REST token')
 if(!password||password.length<20)setup.push('set PORTFOLIO_ADMIN_PASSWORD to at least 20 characters')
 if(setup.length)return send(503,{error:'In Vercel Production, '+setup.join(' and ')+'. Save and redeploy.'})
 try{
 if(req.method==='GET'){
 if(op==='content')return send(200,JSON.parse(await db('GET',prefix+'content')||'null'))
 if(op==='world'){
 const state=await community()
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=5, stale-while-revalidate=20')
 return send(200,state)
 }
 if(op==='ghost'){
 const ghost=await topGhost()
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=5, stale-while-revalidate=20')
 return send(200,ghost)
 }
 if(op==='media'&&/^[0-9a-f-]{36}$/.test(req.query.id)){
 const value=await db('GET',prefix+'file:'+req.query.id)
 if(!value)return send(404,{})
 const {type,base64}=JSON.parse(value)
 res.setHeader('Content-Type',type)
 res.setHeader('Cache-Control','public,max-age=31536000,immutable')
 if(type==='application/pdf')res.setHeader('Content-Disposition','attachment; filename="Kaushik-DB.pdf"')
 return res.status(200).send(Buffer.from(base64,'base64'))
 }
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const body=req.body||{}
 if(op==='visit'){
 const key=prefix+day(0)+':'+(body.view==='tour'?'tour':'reader')
 await db('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],2764800) end;return n",1,key)
 return send(200,{})
 }
 if(op==='whisper'){
 const message=String(body.message||'').normalize('NFKC').replace(/[\p{C}\s]+/gu,' ').trim()
 if(!message||[...message].length>30||![body.x,body.z].every(v=>between(v,-600,800))||!between(body.y,-20,100))return send(400,{error:'Whispers are 1 to 30 characters.'})
 if(rude.test(message)||link.test(message))return send(400,{error:'Please keep it kind, with no links.'})
 if(await limited(req,'whisper',5))return send(429,{error:'That is a lot of whispers. Try again in 10 minutes.'})
 await db('LPUSH',whispersKey,JSON.stringify({id:randomUUID(),message,countrycode:country(body.countryCode),x:body.x,y:body.y,z:body.z}))
 await db('LTRIM',whispersKey,0,29)
 return send(200,await community())
 }
 if(op==='score'){
 if(!/^[A-Z]{3}$/.test(body.tag)||!Number.isInteger(body.duration)||!between(body.duration,12000,3600000))return send(400,{error:'This time could not be saved.'})
 if(rude.test(body.tag)||/^(FUK|FUC|FUX|FCK|KKK|FAG|NIG|CUM|ASS|TIT|SEX|JIZ|KYS|DIK|COK)$/.test(body.tag))return send(400,{error:'Please pick another tag.'})
 if(await limited(req,'score',12))return send(429,{error:'Too many times sent. Try again in 10 minutes.'})
 const id=randomUUID()
 await db('ZADD',scoresKey,body.duration,JSON.stringify({id,tag:body.tag,countryCode:country(body.countryCode)}))
 await db('ZREMRANGEBYRANK',scoresKey,100,-1)
 if(ride(body.ghost,body.duration)&&(await best()).some(score=>score.id===id)){
 await db('HSET',ghostsKey,id,body.ghost)
 await keepGhosts()
 }
 return send(200,await community())
 }
 const session=prefix+'auth:'+hash(password).toString('hex')+':'
 const cookie=(id,ttl)=>res.setHeader('Set-Cookie','__Host-studio='+id+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite=Strict')
 if(op==='login'){
 const key=prefix+'attempt:'+hash((req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0]).toString('hex')+':'+Math.floor(Date.now()/600000)
 if(await db('INCR',key)>8)return send(429,{error:'Too many attempts. Retry in 10 minutes.'})
 await db('EXPIRE',key,610)
 if(!timingSafeEqual(hash(String(body.password||'')),hash(password)))return send(401,{error:'Incorrect password.'})
 const id=randomUUID()
 await db('SET',session+id,'1','EX',3600);cookie(id,3600);return send(200,{})
 }
 const id=req.headers.cookie?.match(/(?:^|; )__Host-studio=([a-f0-9-]{36})(?:;|$)/)?.[1]
 if(!id||!await db('GET',session+id))return send(401,{error:'Sign in to continue.'})
 if(op==='logout'){await db('DEL',session+id);cookie('',0);return send(200,{})}
 if(op==='stats'){
 const dates=Array.from({length:30},(_,i)=>day(i))
 const counts=await db('MGET',...dates.flatMap(d=>[prefix+d+':tour',prefix+d+':reader']))
 return send(200,dates.map((d,i)=>[d,+counts[2*i],+counts[2*i+1]]))
 }
 if(op==='community')return send(200,await community(true))
 if(op==='remove'){
 const kind=body.kind==='score'
 const entries=await db(...(kind?['ZRANGE',scoresKey,0,-1]:['LRANGE',whispersKey,0,-1]))
 const entry=entries.find(v=>JSON.parse(v).id===body.id)
 if(entry)await db(...(kind?['ZREM',scoresKey,entry]:['LREM',whispersKey,0,entry]))
 if(entry&&kind)await db('HDEL',ghostsKey,body.id)
 return send(200,await community(true))
 }
 if(op==='upload'){
 const {base64,type}=body
 const magic={'application/pdf':'255044462d','image/webp':'52494646','image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff'}
 const bytes=Buffer.from(String(base64),'base64')
 if(!Object.hasOwn(magic,type)||bytes.length>3000000||!bytes.toString('hex',0,8).startsWith(magic[type])||type==='image/webp'&&bytes.toString('ascii',8,12)!=='WEBP')return send(400,{error:'Invalid image or PDF.'})
 const key=randomUUID()
 await db('SET',prefix+'file:'+key,JSON.stringify({type,base64}))
 return send(200,{path:'/api/studio?op=media&id='+key})
 }
 if(op==='publish'){
 const c=body.content
 if(!c||JSON.stringify(c).length>150000||!['projects','skills','experience','awards'].every(k=>Array.isArray(c[k])&&c[k].every(x=>x&&typeof x.title==='string'&&x.title.trim()&&Object.values(x).every(v=>typeof v==='string')))||c.projects.length>10||c.projects.some(x=>!x.image)||typeof c.resume!=='string')return send(400,{error:'Check titles, images and content length.'})
 if(c.world!==undefined&&(!Array.isArray(c.world)||c.world.length>200||!c.world.every(placed)))return send(400,{error:'Check the map: up to 200 items, https links, and images uploaded here.'})
 const revision=randomUUID()
 const ok=await db('EVAL',"local v=redis.call('GET',KEYS[1]); if (v and cjson.decode(v).revision or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]);return 1",1,prefix+'content',body.revision||'',JSON.stringify({revision,content:c}))
 return ok?send(200,{revision}):send(409,{error:'Another session published changes. Reload before editing.'})
 }
 return send(404,{})
 }catch{return send(503,{error:'Storage unavailable. Check the Redis connection.'})}
}
