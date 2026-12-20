import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {isIP} from 'node:net';
import {MAX_ASSET} from './banner-storage.mjs';
const fail=(message,status=422)=>{throw Object.assign(Error(message),{status})};
// Deliberately IPv4-only and deny all special-use ranges. Pin the resolved address
// to the TLS connection; never follow redirects or forward credentials.
export function publicIPv4(ip){
 if(isIP(ip)!==4)return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export async function importImage(url,{resolve=lookup,httpsRequest=request}={}){
 let u;try{u=new URL(url)}catch{fail('圖片網址格式錯誤')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||isIP(u.hostname)||u.hostname.length>253||u.href.length>2048||!u.hostname.includes('.'))fail('僅接受公開 HTTPS 圖片網址');
 let timer;let addresses;
 try{addresses=await Promise.race([resolve(u.hostname,{all:true,family:4}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DNS timeout')),3000)})])}finally{clearTimeout(timer)}
 if(!addresses.length||addresses.some(a=>!publicIPv4(a.address)))fail('圖片來源不是允許的公開位址');
 return new Promise((resolve,reject)=>{
  const req=httpsRequest(u,{method:'GET',agent:false,family:4,lookup:(_host,options,cb)=>options?.all?cb(null,[addresses[0]]):cb(null,addresses[0].address,4),headers:{Accept:'image/jpeg,image/png,image/webp,image/avif','Accept-Encoding':'identity'}},res=>{
   if(res.statusCode!==200||!/^image\/(jpeg|png|webp|avif)(?:;|$)/i.test(res.headers['content-type']||'')||Number(res.headers['content-length'])>MAX_ASSET||res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();reject(Object.assign(Error('圖片來源不支援、過大或要求重新導向'),{status:422}));return}
   const chunks=[];let size=0;res.on('data',c=>{size+=c.length;if(size>MAX_ASSET){req.destroy(Error('圖片過大'));return}chunks.push(c)});res.on('end',()=>resolve(Buffer.concat(chunks)));res.on('error',reject);res.on('aborted',()=>reject(Error('下載中斷')));
  });
  const deadline=setTimeout(()=>req.destroy(Error('下載逾時')),8000);req.on('close',()=>clearTimeout(deadline));req.on('error',reject);req.end();
 });
}
export async function canonicalImage(bytes,{decoder}={}){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_ASSET)fail('圖片大小須在 2 MiB 以內',413);
 // Dependency must be installed and pinned before enabling asset writes.
 const sharp=decoder||(await import('sharp')).default;
 let meta;try{meta=await sharp(bytes,{limitInputPixels:12000000,failOn:'warning'}).metadata()}catch{fail('無法解碼圖片')}
 if(!['jpeg','png','webp','heif','avif'].includes(meta.format)||meta.pages>1||!meta.width||!meta.height||meta.width*meta.height>12000000||meta.width<320||meta.height<80)fail('不支援的圖片格式或尺寸');
 let out;try{out=await sharp(bytes,{limitInputPixels:12000000,failOn:'warning'}).rotate().resize({width:1200,height:600,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer()}catch{fail('圖片轉換失敗')}
 if(out.length>MAX_ASSET)fail('壓縮後圖片仍過大',413);
 return out;
}
