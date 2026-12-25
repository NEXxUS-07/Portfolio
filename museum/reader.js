// Portfolio as a page: the way back into the world, chips for the skills, smooth jumps
sessionStorage.setItem('ride-return','1')
const place=(()=>{try{return JSON.parse(localStorage.getItem('ride-place'))}catch{return null}})()
const isRecent=place&&Date.now()-place.at<216e5
const opener=window.opener
for(const link of document.querySelectorAll('.js-back')){
 if(isRecent||opener)link.querySelector('span').textContent='Back to your ride'
 link.addEventListener('click',event=>{
  event.preventDefault()
  const home=()=>location.assign('./')
  // Opened by the game: it is still there, in the other tab, where it was left
  if(opener&&!opener.closed){opener.focus();window.close();return setTimeout(home,250)}
  // The game before this page: the browser may still have it, otherwise it starts again at the same place
  if(document.referrer&&new URL(document.referrer).pathname==='/'&&new URL(document.referrer).origin===location.origin&&history.length>1){history.back();return setTimeout(home,600)}
  home()
 })
}
// Jumps inside the page are no pages of their own, or "back" would go through all of them
for(const link of document.querySelectorAll('a[href^="#"]'))link.addEventListener('click',event=>{
 const target=document.querySelector(link.getAttribute('href'))
 if(!target)return
 event.preventDefault()
 target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
 history.replaceState(null,'',link.getAttribute('href')==='#top'?location.pathname:link.getAttribute('href'))
})
function chips(){
 for(const p of document.querySelectorAll('#skills .row p:not(.chips)')){
  const names=p.textContent.split(/,\s*(?![^(]*\))/).map(name=>name.trim()).filter(Boolean)
  p.replaceChildren(...names.map(name=>Object.assign(document.createElement('span'),{textContent:name})))
  p.classList.add('chips')
 }
}
chips()
document.addEventListener('content-ready',chips)
// The section that is being read
const links=[...document.querySelectorAll('header nav a')]
const watch=new IntersectionObserver(entries=>{for(const {isIntersecting,target} of entries)if(isIntersecting)for(const link of links){
 const isHere=link.hash==='#'+target.id
 link.toggleAttribute('aria-current',isHere)
 if(isHere)link.parentElement.scrollTo({left:link.offsetLeft-link.parentElement.offsetLeft-40,behavior:'smooth'})
}},{rootMargin:'-30% 0px -60% 0px'})
document.querySelectorAll('section').forEach(section=>watch.observe(section))
