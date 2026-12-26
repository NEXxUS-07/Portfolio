// How attempts at the Extreme Expedition end: only counters for each map and version of its course. No name, no address, no id of anybody.
// The review of them (12 to 18 of 100 won, after 1,000 attempts) is for whoever sets up the course. The game never reads this
const {url,token,db,prefix,limited}=require('./_shared.js')
// As in folio/sources/data/extreme.js
const MAPS=['peak','amazon','redrock'],LOST=['left','reset','wrecked','rolled','fuel','lost'],OUT=['practice','late','closed'],LEAST=1000,BAND=[.12,.18]
// All or nothing, and the same attempt only once: a report whose answer was lost comes again. KEYS: list, counters, attempt
const COUNT="if KEYS[3] and not redis.call('SET',KEYS[3],1,'NX','EX',ARGV[3]) then return 0 end;redis.call('SADD',KEYS[1],ARGV[1]);redis.call('HINCRBY',KEYS[2],ARGV[2],1);return 1",KEEP=30*86400
const isCount=(v,most)=>Number.isInteger(v)&&v>=0&&v<=most
const empty=()=>({won:0,lost:0})
function sum(map,version,raw){
 const solo={...empty(),first:empty(),again:empty()},convoy=empty(),out={},gates={},reasons={}
 for(let i=0;i<raw.length;i+=2){
 const [result,who,turn,gate,reason]=raw[i].split(':'),n=+raw[i+1]
 if(result==='out'){out[reason]=(out[reason]||0)+n;continue}
 if(who==='convoy'){convoy[result]+=n;continue}
 solo[result]+=n;solo[turn][result]+=n
 if(result==='lost'){gates[gate]=(gates[gate]||0)+n;reasons[reason]=(reasons[reason]||0)+n}
 }
 const count=solo.won+solo.lost,share=count?Math.round(solo.won/count*1000)/1000:null
 return {map,version,solo,convoy,out,gates,reasons,count,share,review:count<LEAST?'collecting':share<BAND[0]?'too hard':share>BAND[1]?'too easy':'in the band'}
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'Not set up yet.'})
 try{
 if(req.method==='GET'){
 const courses=(await db('SMEMBERS',prefix+'extreme')).sort()
 const list=await Promise.all(courses.map(async key=>{const [map,version]=key.split(':');return sum(map,+version,await db('HGETALL',prefix+'extreme:'+key))}))
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=30')
 return send(200,{least:LEAST,band:BAND,courses:list})
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const {map,version,result,reason,gate,isRetry,isConvoy,id}=req.body||{}
 const isRight=result==='won'?reason==='finish':result==='lost'?LOST.includes(reason):result==='out'&&OUT.includes(reason)
 if(!MAPS.includes(map)||!isCount(version,99)||version<1||!isRight||!isCount(gate,30)||id!==undefined&&!/^[a-f0-9]{32}$/.test(id))return send(400,{error:'This attempt could not be counted.'})
 if(await limited(req,'extreme',40))return send(429,{error:'Too many attempts. Try again in 10 minutes.'})
 const course=map+':'+version
 const keys=[prefix+'extreme',prefix+'extreme:'+course,...id?[prefix+'extreme-seen:'+id]:[]]
 const isNew=await db('EVAL',COUNT,keys.length,...keys,course,[result,isConvoy===true?'convoy':'solo',isRetry===true?'again':'first',gate,reason].join(':'),KEEP)
 return send(200,{ok:true,isNew:isNew===1})
 }catch(error){console.error('extreme',error.message);return send(503,{error:'The list is not answering. Try again soon.'})}
}
