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
 const revision=randomUUID()
 const ok=await db('EVAL',"local v=redis.call('GET',KEYS[1]); if (v and cjson.decode(v).revision or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]);return 1",1,prefix+'content',body.revision||'',JSON.stringify({revision,content:c}))
 return ok?send(200,{revision}):send(409,{error:'Another session published changes. Reload before editing.'})
 }
 return send(404,{})
 }catch{return send(503,{error:'Storage unavailable. Check the Redis connection.'})}
}
