// Speed check: how fast the ride runs on a device, at each place. No name, no address, no id: a short code to read it again. Gone after 30 days.
const {randomInt}=require('node:crypto')
const {url,token,db,prefix,limited}=require('./_shared.js')
const LETTERS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',CODE=/^[A-HJ-NP-Z2-9]{5}$/
const text=(v,most)=>String(v??'').normalize('NFKC').replace(/[^\w .,:()/×+-]/g,'').slice(0,most)
const number=(v,most)=>Number.isFinite(v)?Math.max(0,Math.min(most,Math.round(v*10)/10)):0
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'Not set up yet.'})
 try{
 if(req.method==='GET'){
 const code=String(req.query?.code||'').toUpperCase()
 if(!CODE.test(code))return send(400,{error:'Add the code of a check.'})
 if(await limited(req,'speed-look',60))return send(429,{error:'Too many tries. Wait a few minutes.'})
 const raw=await db('GET',prefix+'speed:'+code)
 return raw?send(200,JSON.parse(raw)):send(404,{error:'This code is unknown, or older than 30 days.'})
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const {device={},places}=req.body||{}
 if(!Array.isArray(places)||!places.length||places.length>24)return send(400,{error:'This check could not be saved.'})
 if(await limited(req,'speed',10))return send(429,{error:'Too many checks. Try again in 10 minutes.'})
 const saved={date:new Date().toISOString().slice(0,16),device:{cores:number(device.cores,256),hertz:number(device.hertz,500),wanted:number(device.wanted,500),size:text(device.size,16),renderer:text(device.renderer,10),system:text(device.system,12),quality:text(device.quality,8)},places:places.map(p=>({name:text(p?.name,24),fps:number(p?.fps,500),low:number(p?.low,500),worst:number(p?.worst,9999),script:number(p?.script,9999),freezes:number(p?.freezes,999),scale:number(p?.scale*100,100),peak:number(p?.peak,9999),changes:number(p?.changes,99),light:number(p?.light,2)}))}
 let code=null
 for(let i=0;i<4&&!code;i++){
 const next=Array.from({length:5},()=>LETTERS[randomInt(LETTERS.length)]).join('')
 if(await db('SET',prefix+'speed:'+next,JSON.stringify(saved),'EX',2592000,'NX'))code=next
 }
 return code?send(200,{code}):send(503,{error:'Try again.'})
 }catch{return send(503,{error:'The list is not answering. Try again soon.'})}
}
