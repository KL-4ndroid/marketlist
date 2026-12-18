import {selectBanner,bannerAssetPath} from './banner-config.js';
import {routePlacement,activePartner,googleSlot} from './monetization-config.js';
const root=document.querySelector('main'),placement=routePlacement(location.pathname);
const selector={home:'.home-v04',markets:'.market-results .listing-card',detail:'.detail-cover',calendar:'.cal-entry'}[placement];
const eligible=()=>!!selector&&root?.getAttribute('aria-busy')==='false'&&!!root.querySelector(selector);
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
async function init(){
 if(!placement||!root)return;
 let cfg;try{const r=await fetch('/api/v1/advertising',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;cfg=await r.json()}catch{return}
 if(!cfg?.enabled||cfg.origin!==location.origin||!Array.isArray(cfg.partners))return;
 let section=null,partnerKey='',partnerCard=null,googleFrame=null,io=null,adObserver=null,timeout=null,requested=false,failed=false;
 const google=googleSlot(cfg,placement);
 let banner=null,bannerKey='',failedBanner='';
 function dropBanner(){banner?.remove();banner=null;bannerKey=''}
 function syncBanner(){
  const b=selectBanner(cfg.banners,placement),key=b?JSON.stringify(b):'';
  let anchor=placement==='home'?(root.querySelector('#home-urgent')||root.querySelector('#home-regions')):placement==='markets'?root.querySelectorAll('.market-results .listing-card')[5]:placement==='detail'?root.querySelector('.detail-v06'):null;
  if(!b||!anchor||key===failedBanner){dropBanner();return false}
  if(banner?.isConnected&&bannerKey===key&&anchor.nextElementSibling===banner)return true;
  dropBanner();
  const box=node('aside');box.className='market-direct-banner';box.setAttribute('aria-label','廣告 · '+b.brand);box.dataset.placement=b.placements.find(p=>p==={home:'HOME-D01',markets:'LIST-D01',detail:'DETAIL-D01'}[placement]);
  box.append(node('small','廣告 · '+b.brand));
  const picture=node('picture');
  if(b.mobile){const source=node('source');source.media='(max-width: 599px)';source.srcset=bannerAssetPath(b.mobile);picture.append(source)}
  const img=node('img');img.alt=b.alt;img.src=bannerAssetPath(b.desktop);img.loading='lazy';img.decoding='async';img.width=1200;img.height=300;
  img.addEventListener('error',()=>{failedBanner=key;dropBanner();render()},{once:true});picture.append(img);
  if(b.url){const a=node('a');a.href=b.url;a.target='_blank';a.rel='sponsored noopener noreferrer';a.append(picture);box.append(a)}else box.append(picture);
  banner=box;bannerKey=key;anchor.after(box);return true;
 }
 function tidy(){
  if(section&&!section.children.length){section.remove();section=null}
 }
 function stopPending(){
  io?.disconnect();io=null;adObserver?.disconnect();adObserver=null;
  if(timeout!==null){clearTimeout(timeout);timeout=null}
 }
 function dropGoogle(){
  stopPending();googleFrame?.remove();googleFrame=null;tidy();
 }
 function failGoogle(){failed=true;dropGoogle();render()}
 function getSection(){
  if(!section){section=node('section');section.id='market-commercial';section.className='market-commercial';section.setAttribute('aria-label','廣告與商業合作');root.after(section)}
  return section;
 }
 function syncPartner(){
  const p=activePartner(cfg,placement),key=p?JSON.stringify(p):'';
  if(key===partnerKey&&(!p||partnerCard?.isConnected))return;
  partnerCard?.remove();partnerCard=null;partnerKey=key;
  if(!p){tidy();return}
  const card=node('div');card.className='market-partner';card.append(node('small',p.provider==='sponsor'?'贊助':'聯盟連結'),node('p',p.title));
  const a=node('a','查看合作資訊 ↗');a.href=p.url;a.target='_blank';a.rel='sponsored noopener noreferrer';card.append(a);
  if(p.provider!=='sponsor')card.append(node('p','透過此連結購買，本站可能獲得分潤。'));
  partnerCard=card;getSection().prepend(card);
 }
 function mountGoogle(){
  if(!google||googleFrame||requested||failed)return;
  const frame=node('div');frame.className='market-google';frame.append(node('small','廣告'));
  const ins=node('ins');ins.className='adsbygoogle';ins.style.display='block';ins.style.width='100%';ins.style.height='250px';ins.dataset.adClient=google.client;ins.dataset.adSlot=google.slot;frame.append(ins);
  googleFrame=frame;getSection().append(frame);
  const load=()=>{
   if(requested||failed||!frame.isConnected||!eligible()||document.visibilityState==='hidden'||ins.getBoundingClientRect().width<1)return;
   requested=true;io?.disconnect();io=null;
   try{
    adObserver=new MutationObserver(()=>{
     if(ins.dataset.adStatus==='unfilled'){failGoogle();return}
     if(ins.dataset.adStatus==='filled'&&timeout!==null){clearTimeout(timeout);timeout=null}
    });
    adObserver.observe(ins,{attributes:true,attributeFilter:['data-ad-status']});
    const s=node('script');s.id='market-google-script';s.async=true;s.crossOrigin='anonymous';s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(google.client);s.onerror=failGoogle;
    (window.adsbygoogle=window.adsbygoogle||[]).push({});
    timeout=setTimeout(()=>{if(ins.dataset.adStatus!=='filled')failGoogle()},15000);
    document.head.append(s);
   }catch{failGoogle()}
  };
  if('IntersectionObserver' in window){
   io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))load()});io.observe(frame);
   // Retry visibility only before a request; never refresh a served ad.
   document.addEventListener('visibilitychange',()=>{if(!requested&&frame.isConnected&&frame.getBoundingClientRect().top<innerHeight&&frame.getBoundingClientRect().bottom>0)load()},{passive:true});
  }else failGoogle();
 }
 function render(){
  if(!eligible()){
   dropBanner();dropGoogle();partnerCard?.remove();partnerCard=null;partnerKey='';tidy();return;
  }
  const direct=syncBanner();
  // Detail has a single commercial slot; home/list have at most two.
  if(direct&&placement==='detail'){dropGoogle();partnerCard?.remove();partnerCard=null;partnerKey=''}
  else if(google&&!failed){partnerCard?.remove();partnerCard=null;partnerKey='';mountGoogle()}
  else syncPartner();
  tidy();
 }
 const observer=new MutationObserver(render);
 observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
 // Re-evaluate campaign expiry when returning to a tab; no advertising refresh.
 document.addEventListener('visibilitychange',render);
 window.addEventListener('focus',render);
 render();
}
init();
