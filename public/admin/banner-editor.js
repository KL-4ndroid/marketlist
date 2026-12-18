import {bannerRecord,BANNER_PLACEMENTS} from '../banner-config.js';
const labels={'HOME-D01':'首頁','LIST-D01':'找市集','DETAIL-D01':'市集詳情'};
const api='/api/v1/admin/advertising/assets';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
const MAX=2*1024*1024;
const validId=v=>typeof v==='string'&&/^[a-f0-9]{64}\.webp$/.test(v);
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
export function createBannerEditor({request,run,onDirty}){
 const list=document.getElementById('adsBanners'),add=document.getElementById('adsBannerAdd'),notice=document.getElementById('adsBannerStatus');
 let ready=false,generation=0;
 const urls=new Set();
 function release(box){for(const img of box.querySelectorAll('img')){if(urls.delete(img.src))URL.revokeObjectURL(img.src);img.removeAttribute('src')}}
 function sync(){add.disabled=!ready||list.children.length>=8;notice.textContent=ready?'素材服務已啟用。新增素材後仍須儲存廣告設定；未啟用的廣告不公開。':'素材服務尚未開放；目前不可新增或更換圖片。'}
 function row(b={}){
  const box=el('fieldset');box.className='ads-banner';box.dataset.id=b.id||crypto.randomUUID().replaceAll('-','');box.append(el('legend','自營圖片廣告'));
  function field(label,key,type='text',max){const wrap=el('label',label),input=el('input');input.type=type;input.dataset.bannerField=key;if(max)input.maxLength=max;if(type==='checkbox'){wrap.className='ads-check';input.checked=b[key]===true;wrap.prepend(input)}else{input.value=b[key]??'';wrap.append(input)}box.append(wrap);return input}
  const title=field('廣告名稱','title','text',80);field('品牌名稱','brand','text',80);field('圖片替代文字','alt','text',160);field('點擊後前往 HTTPS 網址（選填）','url','url',2048);field('開始日期（台灣時間）','from','date');field('結束日期（台灣時間）','until','date');const priority=field('優先順序（1–100，數字越小越優先）','priority','number');priority.min=1;priority.max=100;priority.value=b.priority??1;
  const group=el('fieldset');group.append(el('legend','刊登版位'));for(const p of BANNER_PLACEMENTS){const label=el('label',labels[p]+' '+p),input=el('input');input.type='checkbox';input.value=p;input.dataset.bannerPlacement='';input.checked=(b.placements||['HOME-D01']).includes(p);label.className='ads-check';label.prepend(input);group.append(label)}box.append(group);
  function material(key,label,ratio){
   const section=el('fieldset');section.append(el('legend',label));const id=el('input');id.type='hidden';id.dataset.bannerField=key;id.value=b[key]||'';section.append(id);
   const status=el('p',id.value?'已儲存素材；可讀取預覽。':'尚未選擇素材');status.setAttribute('role','status');section.append(status);
   const preview=el('div');preview.className='ads-banner-preview '+ratio;const img=el('img');img.alt='廣告素材預覽';img.hidden=true;preview.append(img);section.append(preview);
   const mode=el('select'),ml=el('label','圖片來源');for(const [v,t] of [['file','上傳圖片'],['url','圖片 URL']]){const o=el('option',t);o.value=v;mode.append(o)}ml.append(mode);section.append(ml);
   const fileLabel=el('label','選擇圖片（最多 2 MiB）'),file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp,image/avif';fileLabel.append(file);section.append(fileLabel);
   const urlLabel=el('label','直接 HTTPS 圖片網址'),url=el('input');url.type='url';url.maxLength=2048;urlLabel.append(url);urlLabel.hidden=true;section.append(urlLabel);
   mode.addEventListener('change',()=>{fileLabel.hidden=mode.value!=='file';urlLabel.hidden=mode.value!=='url'});
   function show(result){if(!validId(result?.id)||typeof result.base64!=='string'||result.base64.length>Math.ceil(MAX/3)*4)throw Error('素材回應不完整');const bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));if(urls.delete(img.src))URL.revokeObjectURL(img.src);const src=URL.createObjectURL(new Blob([bytes],{type:'image/webp'}));urls.add(src);img.src=src;img.hidden=false;status.textContent='素材已讀取；圖片不會因此公開。'}
   function action(fn){run(async()=>{const g=generation;section.disabled=true;try{await fn(()=>g===generation&&box.isConnected)}catch(e){if(g===generation&&box.isConnected&&e.name!=='AbortError')status.textContent='素材操作未確認：'+e.message;if(e.name==='AbortError')throw e}finally{if(g===generation&&box.isConnected)section.disabled=!ready}})}
   const upload=el('button','匯入並預覽');upload.type='button';upload.addEventListener('click',()=>action(async current=>{let body;if(mode.value==='file'){const f=file.files[0];if(!f||!f.size||f.size>MAX)throw Error('請選擇 2 MiB 以內的圖片');body={base64:encode(new Uint8Array(await f.arrayBuffer()))}}else{if(!url.value.trim())throw Error('請填寫圖片網址');body={url:url.value.trim()}}if(!current())return;const result=await request(api,{method:'POST',body});if(!current())return;show(result);id.value=result.id;file.value='';url.value='';onDirty()}));
   const read=el('button','讀取已儲存素材預覽');read.type='button';read.className='secondary';read.addEventListener('click',()=>action(async current=>{if(!validId(id.value))throw Error('尚無已儲存素材');const result=await request(api+'?_asset='+encodeURIComponent(id.value));if(current())show(result)}));
   section.append(upload,read);
   if(key==='mobile'){const remove=el('button','改用桌面素材');remove.type='button';remove.className='secondary';remove.addEventListener('click',()=>{id.value='';release(section);img.hidden=true;status.textContent='手機將使用桌面素材';onDirty()});section.append(remove)}
   section.disabled=!ready;box.append(section);
  }
  material('desktop','桌面素材（建議 1200 × 300）','desktop');material('mobile','手機素材（選填，建議 750 × 375）','mobile');
  field('啟用此廣告（取消勾選為草稿／停用）','enabled','checkbox');
  const remove=el('button','移除此廣告設定');remove.type='button';remove.className='secondary';remove.addEventListener('click',()=>{if(!confirm('移除此廣告設定？素材暫時保留，儲存後才生效。'))return;release(box);box.remove();onDirty();sync();add.focus()});box.append(remove);
  list.append(box);return title;
 }
 function clear(){generation++;for(const box of list.children)release(box);list.replaceChildren();ready=false;sync()}
 function paint(rows,available){clear();ready=available===true;for(const b of rows||[])row(b);sync()}
 function collect(){return [...list.children].map(box=>{const b={id:box.dataset.id,placements:[...box.querySelectorAll('[data-banner-placement]:checked')].map(x=>x.value)};for(const input of box.querySelectorAll('[data-banner-field]')){const k=input.dataset.bannerField;b[k]=input.type==='checkbox'?input.checked:k==='priority'?Number(input.value):input.value.trim()}const normalized=bannerRecord(b);if(!normalized)throw Error('請完成自營廣告名稱、品牌、替代文字、桌面素材、日期及版位');return normalized})}
 add.addEventListener('click',()=>{if(!ready||list.children.length>=8)return;row().focus();onDirty();sync()});sync();return {paint,clear,collect};
}
