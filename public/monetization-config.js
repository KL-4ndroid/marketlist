// Public configuration only. Never copy arbitrary environment variables or API secrets.
export const disabledConfig=()=>({origin:null,enabled:false,google:null,partners:[],verificationPublisher:null});
const publisher=v=>/^ca-pub-\d{16}$/.test(v||'')?v:null;
const slot=v=>/^\d{10}$/.test(v||'')?v:null;
export function privacyContact(env){
 const name=env.MARKET_ADS_PRIVACY_OPERATOR?.trim(),email=env.MARKET_ADS_PRIVACY_CONTACT?.trim();
 if(!name||name.length>100||!email||email.length>254||!/^[A-Za-z0-9.!#$%&'*+\/=?^_{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(email))return null;
 return {name,email};
}
export function routePlacement(path){
 if(path==='/')return 'home';
 if(/^\/markets\/?$/.test(path))return 'markets';
 if(/^\/markets\/[A-Za-z0-9_-]+\/?$/.test(path))return 'detail';
 if(/^\/calendar\/?$/.test(path))return 'calendar';
 return null;
}
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export function partnerRecord(row){
 if(!row||!['shopee','ichannels','sponsor'].includes(row.provider)||typeof row.title!=='string'||!row.title.trim()||row.title.length>80||typeof row.url!=='string'||row.url.length>2048)return null;
 let u;try{u=new URL(row.url);if(u.protocol!=='https:'||u.username||u.password||u.port)return null}catch{return null}
 if(row.provider==='shopee'&&!/(^|\.)shopee\.tw$/.test(u.hostname))return null;
 // Other partner destinations must be checked by the operator, not inferred from the title.
 if(!validDate(row.until)||!['home','markets','detail','calendar'].includes(row.placement))return null;
 if(row.from!==undefined&&(!validDate(row.from)||row.from>row.until))return null;
 return {provider:row.provider,title:row.title.trim(),url:u.href,until:row.until,placement:row.placement,...(row.from?{from:row.from}:{})};
}
export function publicConfig(env,{fixture=false}={}){
 if(fixture||env.VERCEL_ENV!=='production'||env.MARKET_SEO_INDEX!=='1')return disabledConfig();
 let origin;try{const u=new URL(env.SITE_URL);if(u.protocol!=='https:'||u.origin!==env.SITE_URL)return disabledConfig();origin=u.origin}catch{return disabledConfig()}
 const client=publisher(env.MARKET_ADS_GOOGLE_CLIENT);
 const approved=env.MARKET_ADS_GOOGLE_READY==='1'&&env.MARKET_ADS_CMP_READY==='1';
 const shared=slot(env.MARKET_ADS_GOOGLE_SLOT);
 const slots={home:slot(env.MARKET_ADS_GOOGLE_HOME_SLOT)||shared,markets:slot(env.MARKET_ADS_GOOGLE_MARKETS_SLOT)||shared};
 const enabled=env.MARKET_ADS_ENABLED==='1'&&env.MARKET_ADS_PRIVACY_READY==='1'&&!!privacyContact(env);
 let partners=[];
 if(enabled){
  let rows;try{rows=JSON.parse(env.MARKET_ADS_PARTNERS||'[]')}catch{rows=[]}
  if(Array.isArray(rows))partners=rows.slice(0,12).map(partnerRecord).filter(Boolean);
 }
 const google=enabled&&approved&&client&&(slots.home||slots.markets)?{client,slots}:null;
 return {origin,enabled,google,partners,verificationPublisher:client};
}
export function googleSlot(config,placement){
 const client=publisher(config.google?.client),id=slot(config.google?.slots?.[placement]);
 return config.enabled&&['home','markets'].includes(placement)&&client&&id?{client,slot:id}:null;
}
export function adsTxt(config){
 const client=publisher(config.verificationPublisher);
 return client?'google.com, '+client.slice(3)+', DIRECT, f08c47fec0942fa0\n':null;
}
export function activePartner(config,placement,now=new Date()){
 if(!config.enabled||!Array.isArray(config.partners))return null;
 const time=+now;
 return config.partners.map(partnerRecord).find(p=>p&&p.placement===placement&&(!p.from||Date.parse(p.from+'T00:00:00+08:00')<=time)&&Date.parse(p.until+'T23:59:59.999+08:00')>=time)||null;
}
