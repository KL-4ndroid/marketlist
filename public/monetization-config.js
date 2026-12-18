// Public, explicitly whitelisted advertising settings. No API secrets.
export const disabledConfig=()=>({origin:null,enabled:false,google:null,partners:[]});
export function privacyContact(env){
 const name=env.MARKET_ADS_PRIVACY_OPERATOR?.trim(),email=env.MARKET_ADS_PRIVACY_CONTACT?.trim();
 if(!name||name.length>100||!email||email.length>254||!/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email))return null;
 return {name,email};
}
export function publicConfig(env,{fixture=false}={}){
 if(fixture||env.VERCEL_ENV!=='production'||env.MARKET_SEO_INDEX!=='1')return disabledConfig();
 let origin;try{const u=new URL(env.SITE_URL);if(u.protocol!=='https:'||u.origin!==env.SITE_URL)return disabledConfig();origin=u.origin}catch{return disabledConfig()}
 const client=/^ca-pub-\d{16}$/.test(env.MARKET_ADS_GOOGLE_CLIENT||'')?env.MARKET_ADS_GOOGLE_CLIENT:null;
 const approved=env.MARKET_ADS_GOOGLE_READY==='1'&&env.MARKET_ADS_CMP_READY==='1';
 const slot=/^\d{10}$/.test(env.MARKET_ADS_GOOGLE_SLOT||'')?env.MARKET_ADS_GOOGLE_SLOT:null;
 const enabled=env.MARKET_ADS_ENABLED==='1'&&env.MARKET_ADS_PRIVACY_READY==='1'&&!!privacyContact(env);
 const partners=[];
 if(enabled){
  let rows;try{rows=JSON.parse(env.MARKET_ADS_PARTNERS||'[]')}catch{rows=[]}
  if(Array.isArray(rows))for(const row of rows.slice(0,12)){
   if(!row||!['shopee','ichannels','sponsor'].includes(row.provider)||typeof row.title!=='string'||!row.title.trim()||row.title.length>80||typeof row.url!=='string'||row.url.length>2048)continue;
   let u;try{u=new URL(row.url);if(u.protocol!=='https:'||u.username||u.password)continue}catch{continue}
   if(row.provider==='shopee'&&!/(^|\.)shopee\.tw$/.test(u.hostname))continue;
   // iChannels and sponsor URLs can be merchant-specific; operator must verify the exact destination.
   if(!/^\d{4}-\d{2}-\d{2}$/.test(row.until||'')||Number.isNaN(Date.parse(row.until+'T00:00:00Z'))||new Date(row.until+'T00:00:00Z').toISOString().slice(0,10)!==row.until)continue;
   if(!['home','markets','detail','calendar'].includes(row.placement))continue;
   partners.push({provider:row.provider,title:row.title.trim(),url:u.href,until:row.until,placement:row.placement});
  }
 }
 return {origin,enabled,google:enabled&&approved&&client&&slot?{client,slot}:null,partners,verificationPublisher:client};
}
export function adsTxt(config){
 return config.verificationPublisher?'google.com, '+config.verificationPublisher.slice(3)+', DIRECT, f08c47fec0942fa0\n':null;
}
export function routePlacement(path){
 if(path==='/')return 'home';
 if(/^\/markets\/?$/.test(path))return 'markets';
 if(/^\/markets\/[A-Za-z0-9_-]+\/?$/.test(path))return 'detail';
 if(/^\/calendar\/?$/.test(path))return 'calendar';
 return null;
}
export function activePartner(config,placement,now=new Date()){
 return config.partners.find(p=>p.placement===placement&&Date.parse(p.until+'T23:59:59+08:00')>=+now)||null;
}
