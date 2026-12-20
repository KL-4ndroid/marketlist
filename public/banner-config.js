// Self-managed banners: immutable, server-validated raster asset identifiers only.
// No remote image URL, arbitrary HTML or script may reach the public renderer.
export const BANNER_PLACEMENTS=['HOME-D01','LIST-D01','DETAIL-D01'];
export const BANNER_ROUTE={home:'HOME-D01',markets:'LIST-D01',detail:'DETAIL-D01'};
const asset=v=>typeof v==='string'&&/^[a-f0-9]{64}\.webp$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const str=(v,n)=>typeof v==='string'&&v.trim()&&v.trim().length<=n?v.trim():null;
export function bannerRecord(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!['id','title','brand','alt','desktop','mobile','url','placements','from','until','priority','enabled'].includes(k)))return null;
 const title=str(v.title,80),brand=str(v.brand,80),alt=str(v.alt,160);
 if(typeof v.id!=='string'||!/^[a-f0-9]{32}$/.test(v.id)||!title||!brand||!alt||!asset(v.desktop)||(v.mobile&&!asset(v.mobile))||!date(v.from)||!date(v.until)||v.from>v.until||!Number.isInteger(v.priority)||v.priority<1||v.priority>100||typeof v.enabled!=='boolean'||!Array.isArray(v.placements)||!v.placements.length||v.placements.some(p=>!BANNER_PLACEMENTS.includes(p)))return null;
 let url='';if(v.url){try{const u=new URL(v.url);if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>2048)return null;url=u.href}catch{return null}}
 return {id:v.id,title,brand,alt,desktop:v.desktop,mobile:v.mobile||'',url,placements:[...new Set(v.placements)],from:v.from,until:v.until,priority:v.priority,enabled:v.enabled};
}
export function activeBanners(rows,now=new Date()){
 const t=+now;if(!Number.isFinite(t)||!Array.isArray(rows))return [];
 return rows.map(bannerRecord).filter(b=>b&&b.enabled&&Date.parse(b.from+'T00:00:00+08:00')<=t&&Date.parse(b.until+'T23:59:59.999+08:00')>=t).sort((a,b)=>a.priority-b.priority||a.id.localeCompare(b.id));
}
export function selectBanner(rows,route,now=new Date()){
 return activeBanners(rows,now).find(b=>b.placements.includes(BANNER_ROUTE[route]))||null;
}
export const bannerAssetPath=id=>asset(id)?'/api/v1/advertising/image/'+id:null;
