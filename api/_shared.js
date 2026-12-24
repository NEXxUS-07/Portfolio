// Used by the functions next to it. Not a function itself: Vercel skips names that start with _
const {createHash}=require('node:crypto')
const env=process.env, url=env.KV_REST_API_URL||env.UPSTASH_REDIS_REST_URL, token=env.KV_REST_API_TOKEN||env.UPSTASH_REDIS_REST_TOKEN
const hash=s=>createHash('sha256').update(s).digest()
async function db(...cmd){
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(5000)})
 const data=await response.json()
 if(!response.ok||data.error)throw Error('Storage unavailable')
 return data.result
}
const prefix='nova:v1:'
const visitor=req=>hash((req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0]).toString('hex')
async function limited(req,name,max){
 const key=prefix+'limit:'+name+':'+visitor(req)+':'+Math.floor(Date.now()/600000)
 return await db('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],610) end;return n",1,key)>max
}
const rude=/(f+[\W_]*[uv]+[\W_]*c+[\W_]*k|sh[i1!]t|b[i1!]tch|c[uv]nt|n[i1!]gg|f[a4]gg|wh[o0]re|sl[uv]t|\br[a4]p(e|ist)\b|p[o0]rn|\bd[i1!]ck|\bc[o0]ck\b|\bp[uv]ssy|\bkys\b|kill your|nazi|hitler|chutiy|madarch|b[eh]+nch|bh?osd|randi\b|\bgandu)/i
const link=/(https?:|www\.|:\/\/|\b[\w-]+\.(com|net|org|io|in|ru|xyz|top|me|co|gg|ly|app|dev|shop|info|biz|tk)\b|@\w+\.)/i
module.exports={url,token,hash,db,prefix,visitor,limited,rude,link}
