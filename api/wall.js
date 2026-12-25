// Visitors look at the wall and leave something for it. Approving is in studio.js, behind the password.
const {url,token,limited}=require('./_shared.js')
const {check,shown,leave,states}=require('./_wall.js')
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('X-Content-Type-Options','nosniff')
 const send=(n,data)=>res.status(n).json(data)
 if(!url||!token)return send(503,{error:'The wall is not set up yet.'})
 try{
 if(req.method==='GET'){
 if(req.query.mine!==undefined)return send(200,await states(String(req.query.mine).split(',').filter(v=>/^[0-9a-f-]{36}$/.test(v)).slice(0,6)))
 const state=await shown()
 res.setHeader('Cache-Control','public, max-age=0, s-maxage=10, stale-while-revalidate=30')
 return send(200,state)
 }
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-studio']!=='1'||!req.headers['content-type']?.startsWith('application/json'))return send(403,{error:'Use the same HTTPS site.'})
 const entry=check(req.body||{})
 if(typeof entry==='string')return send(400,{error:entry})
 if(await limited(req,'wall',4))return send(429,{error:'That is a lot for one wall. Try again in 10 minutes.'})
 if(!await leave(entry))return send(429,{error:'Many visitors are waiting for a place. Try again tomorrow.'})
 return send(200,{entry})
 }catch{return send(503,{error:'The wall is not answering. Try again soon.'})}
}
