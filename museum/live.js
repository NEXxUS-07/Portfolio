const profile='https://github.com/NEXxUS-07';
async function feed(path){
 const key='github:'+path;
 let cache;
 try{cache=JSON.parse(localStorage.getItem(key))}catch{}
 if(cache&&Date.now()-cache.time<300000)return cache;
 try{
 const response=await fetch('https://api.github.com/users/NEXxUS-07/'+path,{signal:AbortSignal.timeout(7500)});
 if(!response.ok)throw Error();
 const data=await response.json();
 const rows=path==='repos'?data.sort((a,b)=>b.pushed_at.localeCompare(a.pushed_at)).slice(0,6).map(r=>[r.name,r.language||'Repository',r.html_url]):data.map(e=>[e.type,e.repo.name,e.created_at]);
 const result={time:Date.now(),rows};
 try{localStorage.setItem(key,JSON.stringify(result))}catch{}
 return result
 }catch{return cache}
}
async function github(){
 stopFX();el('category').textContent='Open source';
 article.innerHTML='<h2>GitHub</h2><a href="'+profile+'" target="_blank" rel="noopener">@NEXxUS-07 ↗</a><div id="activity">Checking public activity…</div>';
 if(!panel.open)panel.showModal();panel.scrollTop=0;
 const box=el('activity'),[repos,events]=await Promise.all(['repos','events/public'].map(feed));
 box.replaceChildren();
 function row(tag,label,url){
 const item=document.createElement(tag);item.textContent=label;
 if(url&&url.startsWith('https://github.com/')){item.href=url;item.target='_blank';item.rel='noopener'}
 box.append(item)
 }
 const stamp=obj=>' · '+new Date(obj.time).toLocaleString();
 if(events){
 const names={PushEvent:'Push',PullRequestEvent:'Pull request',IssuesEvent:'Issue',CreateEvent:'Created',PullRequestReviewEvent:'Review',WatchEvent:'Star',ForkEvent:'Fork',IssueCommentEvent:'Comment'};
 const n=type=>events.rows.filter(e=>e[0]===type).length;
 row('p','Recent public contributions'+stamp(events));
 row('strong',n('PushEvent')+' pushes · '+n('PullRequestEvent')+' PR events · '+n('PullRequestReviewEvent')+' reviews');
 row('p','Based on the latest '+events.rows.length+' public events. GitHub may delay updates.');
 for(const [type,name,date] of events.rows.slice(0,4))row('a',new Date(date).toLocaleDateString()+' · '+(names[type]||type.replace('Event',''))+' · '+name,'https://github.com/'+name)
 }else row('p','Activity unavailable. See the contribution calendar on GitHub.');
 if(repos){
 row('p','Public repositories'+stamp(repos));
 for(const [name,lang,url] of repos.rows)row('a',name+' · '+lang+' ↗',url)
 }else row('a','Browse repositories ↗',profile+'?tab=repositories')
}
document.addEventListener('click',e=>{if(e.target.closest('[data-activity]'))github()});
let audioGraph;
function mixScore(section){
 if(!audioGraph)return;
 const {ac,filter,echo}=audioGraph;
 filter.frequency.setTargetAtTime([3500,1400,6200,950,2100,1250,4800,1750,7600,850][section],ac.currentTime,.7);
 echo.gain.setTargetAtTime([.08,.2,.32,.26,.14,.09,.31,.16,.24,.06][section],ac.currentTime,.8)
}
function connectScore(){
 if(!window.AudioContext)return;
 if(!audioGraph){
 const ac=new AudioContext(),filter=ac.createBiquadFilter(),echo=ac.createGain(),delay=ac.createDelay(2);
 filter.type='lowpass';delay.delayTime.value=.75;
 ac.createMediaElementSource(track).connect(filter).connect(ac.destination);
 filter.connect(delay).connect(echo).connect(ac.destination);
 audioGraph={ac,filter,echo};mixScore(Math.max(0,current))
 }
 audioGraph.ac.resume()
}
