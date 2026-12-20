import {selectBanner,bannerAssetPath} from './banner-config.js';
import {routePlacement,activePartner,createCommercialRevalidator,removeCommercialContent} from './monetization-config.js';
const root=document.querySelector('main'),placement=routePlacement(location.pathname);
const selector={home:'.home-v04',markets:'.market-results .listing-card',detail:'.detail-cover',calendar:'.cal-entry'}[placement];
const eligible=()=>!!selector&&root?.getAttribute('aria-busy')==='false'&&!!root.querySelector(selector);
const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
async function init(){
 if(!placement||!root)return;
 let cfg=null;
 // Google delivery is deliberately unavailable in the browser, even if the API supplies IDs.
 let section=null,partnerKey='',partnerCard=null;
 let banner=null,bannerKey='',failedBanner='';
 function dropBanner(){removeCommercialContent(banner,root);banner=null;bannerKey=''}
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
  img.addEventListener('error',()=>{if(banner!==box)return;failedBanner=key;dropBanner();render()},{once:true});picture.append(img);
  if(b.url){const a=node('a');a.href=b.url;a.target='_blank';a.rel='sponsored noopener noreferrer';a.append(picture);box.append(a)}else box.append(picture);
  banner=box;bannerKey=key;anchor.after(box);return true;
 }
 function tidy(){
  if(section&&!section.children.length){section.remove();section=null}
 }
 function getSection(){
  if(!section){section=node('section');section.id='market-commercial';section.className='market-commercial';section.setAttribute('aria-label','廣告與商業合作');root.after(section)}
  return section;
 }
 function syncPartner(){
  const p=activePartner(cfg,placement),key=p?JSON.stringify(p):'';
  if(key===partnerKey&&(!p||partnerCard?.isConnected))return;
  removeCommercialContent(partnerCard,root);partnerCard=null;partnerKey=key;
  if(!p){tidy();return}
  const card=node('div');card.className='market-partner';card.append(node('small',p.provider==='sponsor'?'贊助':'聯盟連結'),node('p',p.title));
  const a=node('a','查看合作資訊 ↗');a.href=p.url;a.target='_blank';a.rel='sponsored noopener noreferrer';card.append(a);
  if(p.provider!=='sponsor')card.append(node('p','透過此連結購買，本站可能獲得分潤。'));
  partnerCard=card;getSection().prepend(card);
 }
 function render(){
  if(!cfg||!eligible()){
   dropBanner();removeCommercialContent(partnerCard,root);partnerCard=null;partnerKey='';tidy();return;
  }
  const direct=syncBanner();
  // Detail has a single commercial slot; home/list have at most two.
  if(direct&&placement==='detail'){removeCommercialContent(partnerCard,root);partnerCard=null;partnerKey=''}
  else syncPartner();
  tidy();
 }
 const observer=new MutationObserver(render);
 observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-busy']});
 const checks=createCommercialRevalidator({
  visible:()=>document.visibilityState!=='hidden',
  load:async signal=>{
   const r=await fetch('/api/v1/advertising',{credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',signal});
   if(!r.ok)throw Error('configuration unavailable');
   const next=await r.json();
   return next?.enabled===true&&next.origin===location.origin&&Array.isArray(next.partners)&&Array.isArray(next.banners)?next:null;
  },
  apply:next=>{cfg=next;render()}
 });
 document.addEventListener('visibilitychange',()=>checks.visibility());
 window.addEventListener('focus',()=>{render();checks.refresh()});
 window.addEventListener('pageshow',event=>{if(event.persisted)checks.visibility()});
 checks.refresh(true);
}
init();
