import {routePlacement,activePartner} from './monetization-config.js';
const root=document.querySelector('main');
const placement=routePlacement(location.pathname);
const eligible=()=>root?.getAttribute('aria-busy')==='false'&&!!root.querySelector({home:'.home-v04',markets:'.market-results .listing-card',detail:'.detail-cover',calendar:'.cal-entry'}[placement]||'.never');
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
async function init(){
 if(!placement||!root)return;
 let cfg;try{const r=await fetch('/monetization-public.json',{credentials:'same-origin'});if(!r.ok)return;cfg=await r.json()}catch{return}
 if(!cfg?.enabled||cfg.origin!==location.origin||!Array.isArray(cfg.partners))return;
 let mounted=false;
 const observer=new MutationObserver(render);
 function render(){
  if(!eligible()){document.getElementById('market-commercial')?.remove();return}
  if(mounted)return;
  const candidate=activePartner(cfg,placement);
  let partner=null;try{if(candidate&&new URL(candidate.url).protocol==='https:')partner=candidate}catch{}
  // One manual Google display unit per content page; no auto-refresh or Auto Ads code.
  const google=['home','markets'].includes(placement)&&/^ca-pub-\d{16}$/.test(cfg.google?.client||'')&&/^\d{10}$/.test(cfg.google?.slot||'')?cfg.google:null;
  if(!partner&&!google)return;
  mounted=true;
  const section=node('section');section.id='market-commercial';section.className='market-commercial';section.setAttribute('aria-label','廣告與商業合作');
  if(partner){
   const card=node('div');card.className='market-partner';card.append(node('small',partner.provider==='sponsor'?'贊助':'聯盟連結'),node('p',partner.title));
   const a=node('a','查看合作資訊 ↗');a.href=partner.url;a.target='_blank';a.rel='sponsored noopener noreferrer';card.append(a);
   if(partner.provider!=='sponsor')card.append(node('p','透過此連結購買，本站可能獲得分潤。'));
   section.append(card);
  }
  if(google){
   const frame=node('div');frame.className='market-google';frame.append(node('small','廣告'));
   const ins=node('ins');ins.className='adsbygoogle';ins.style.display='block';ins.style.width='100%';ins.style.height='250px';ins.dataset.adClient=google.client;ins.dataset.adSlot=google.slot;frame.append(ins);section.append(frame);
   const load=()=>{
    if(!section.isConnected||!eligible())return;
    try{
     if(!document.getElementById('market-google-script')){
      const s=node('script');s.id='market-google-script';s.async=true;s.crossOrigin='anonymous';s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(google.client);s.onerror=()=>{frame.hidden=true};document.head.append(s);
     }
     (window.adsbygoogle=window.adsbygoogle||[]).push({});
    }catch{frame.hidden=true}
   };
   if('IntersectionObserver' in window){const io=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){io.disconnect();load()}},{rootMargin:'0px'});io.observe(frame)}else load();
  }
  root.after(section);
 }
 observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});render();
}
init();
