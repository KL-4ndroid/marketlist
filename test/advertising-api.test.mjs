import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdsHandler} from '../api/market-ads.js';
const host='example.invalid',token='a'.repeat(40),receiver='b'.repeat(40);
const env={SUPABASE_SECRET_KEY:'sb_secret_fixture_only',MARKET_AUTONOMOUS_V10:'review',INTAKE_AUTO_PUBLISH:'false',INTAKE_AUTO_POLICY:'risk-v1',MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-3',MARKET_AUTONOMOUS_PROD_BOUND3:'1',MARKET_AUTONOMOUS_TARGET:'production',SUPABASE_URL:'https://fvdufmvoaiypgaxnuixz.supabase.co',MARKET_DATA_BACKEND:'supabase',VERCEL_ENV:'production',SITE_URL:'https://'+host,MARKET_SEO_INDEX:'1',INTAKE_ADMIN_TOKEN:token,INTAKE_TOKEN:receiver};
const settings={enabled:true,googleEnabled:true,googleClient:'ca-pub-0000000000000001',homeSlot:'0000000001',googleReady:true,cmpReady:true,privacyReady:true,operator:'<test>',contact:'test@example.invalid',partners:[{provider:'sponsor',title:'Fixture only',url:'https://example.invalid/',placement:'home',until:'2099-01-01'}]};
const record={revision:'1',settings,updatedAt:null};
async function request({route='public',method='GET',headers={},body,patch={},rpc=async()=>record,storage,fetcher,asset,url}={}){
 let result={};const req={url:url??('/api/market-ads?_adsRoute='+route+(asset&&['image','asset'].includes(route)?'&_asset='+asset:'')),method,headers:{host,...headers},body};
 const res={writeHead(status,headers){result.status=status;result.headers=headers;this.headersSent=true},end(body){result.body=body}};
 await createAdsHandler({env:{...env,...patch},rpc,storage:storage,fetcher,template:async()=>'<main><!--PUBLIC_PRIVACY_CONTACT--></main>'})(req,res);
 return result;
}
const auth={authorization:'Bearer '+token,'content-type':'application/json',origin:'https://'+host};
test('public projection never delivers Google script configuration; verification survives',async()=>{
 const r=await request();assert.equal(r.status,200);const c=JSON.parse(r.body);assert.equal(c.google,null);assert.equal(c.enabled,true);assert.equal(c.partners.length,1);assert.equal(c.verificationPublisher,settings.googleClient);assert.equal(r.headers['Cache-Control'],'no-store');
 assert.equal(r.body.includes(token),false);assert.equal(r.body.includes('googleReady'),false);
 assert.match((await request({route:'txt'})).body,/^google\.com, pub-/);
});
test('preview, noncanonical host, SEO lock and database failure fail closed',async()=>{
 for(const opts of [{patch:{VERCEL_ENV:'preview'}},{headers:{host:'other.invalid'}},{patch:{MARKET_SEO_INDEX:'0'}},{rpc:async()=>{throw Error('secret')}}]){
  const r=await request(opts);assert.equal(JSON.parse(r.body).enabled,false);assert.equal(JSON.parse(r.body).google,null);assert.equal(r.body.includes('secret'),false);
 }
});
test('admin authorization and cross-site rejection occur before RPC',async()=>{
 let calls=0;const rpc=async()=>{calls++;return record};
 for(const authorization of ['', 'Bearer '+receiver])assert.equal((await request({route:'admin',headers:{authorization},rpc})).status,401);
 assert.equal((await request({route:'admin',method:'POST',headers:{...auth,origin:'https://other.invalid'},rpc})).status,403);assert.equal(calls,0);
});
test('invalid input never writes; optimistic revision conflict is explicit',async()=>{
 let calls=0;const rpc=async()=>{calls++;return {error:'stale_base'}};
 for(const body of [{expectedRevision:'-1',settings},{expectedRevision:'1',settings:{...settings,secret:'no'}},{expectedRevision:'1',settings:{...settings,googleClient:'bad'}}]){
  assert.equal((await request({route:'admin',method:'POST',headers:auth,body,rpc})).status,422);
 }
 assert.equal(calls,0);assert.equal((await request({route:'admin',method:'POST',headers:auth,body:{expectedRevision:'1',settings},rpc})).status,409);assert.equal(calls,1);
});
test('public privacy contact is escaped; unconfirmed contact withheld',async()=>{
 const r=await request({route:'privacy'});assert.ok(r.body.includes('&lt;test&gt;'));assert.ok(!r.body.includes('<test>'));
 const draft=await request({route:'privacy',rpc:async()=>({...record,settings:{...settings,enabled:false,privacyReady:false}})});assert.ok(!draft.body.includes(settings.contact));
});

const dev={VERCEL_ENV:'preview',MARKET_AUTONOMOUS_TARGET:'dev-preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co'};
test('bound DEV and PROD admin read; preview public remains disabled',async()=>{
 for(const patch of [{},dev])assert.equal((await request({route:'admin',headers:auth,patch})).status,200);
 assert.equal(JSON.parse((await request({patch:dev})).body).enabled,false);
});
test('invalid binding denies all admin and asset operations before RPC or storage',async()=>{
 let calls=0;const trap=async()=>{calls++;throw Error('unexpected IO')};
 for(const patch of [{VERCEL_ENV:undefined},{VERCEL_ENV:'development'},{...dev,SUPABASE_URL:env.SUPABASE_URL},{SUPABASE_URL:dev.SUPABASE_URL},{SUPABASE_URL:undefined},{SUPABASE_URL:env.SUPABASE_URL+'/'},{MARKET_AUTONOMOUS_TARGET:undefined},{MARKET_AUTONOMOUS_PROD_BOUND3:'0'},{INTAKE_AUTO_PUBLISH:'true'},{INTAKE_AUTO_PUBLISH:undefined},{MARKET_AUTONOMOUS_V10:undefined},{INTAKE_AUTO_POLICY:'other'},{MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-2'}]){
  for(const route of ['admin','asset'])for(const method of ['GET','POST'])assert.equal((await request({route,method,headers:auth,patch:{MARKET_BANNER_ASSETS_READY:'1',...patch},rpc:trap,storage:{read:trap,putCanonical:trap},fetcher:trap})).status,503);
  assert.equal(JSON.parse((await request({patch,rpc:trap})).body).enabled,false);
 }
 assert.equal(calls,0);
});

 test('public image, privacy and ads.txt fail closed without IO for invalid binding',async()=>{
  let calls=0;const trap=async()=>{calls++;throw Error('unexpected IO')};
  const asset='a'.repeat(64)+'.webp';
  for(const patch of [{...dev},{SUPABASE_URL:dev.SUPABASE_URL},{SUPABASE_URL:undefined},{MARKET_AUTONOMOUS_TARGET:undefined},{MARKET_AUTONOMOUS_PROD_BOUND3:'0'},{INTAKE_AUTO_PUBLISH:'true'},{INTAKE_AUTO_PUBLISH:undefined},{MARKET_AUTONOMOUS_V10:undefined},{INTAKE_AUTO_POLICY:'other'},{MARKET_AUTONOMOUS_CONTRACT:'risk-v1-bound-2'},{VERCEL_ENV:undefined}]){
   for(const method of ['GET','HEAD'])for(const route of ['image','privacy','txt']){
    const r=await request({route,method,asset,patch:{MARKET_BANNER_ASSETS_READY:'1',...patch},rpc:trap,storage:{read:trap,putCanonical:trap},fetcher:trap});
    assert.equal(r.status,route==='privacy'?200:404);
    assert.equal(r.headers['Content-Type'],route==='privacy'?'text/html; charset=utf-8':'text/plain; charset=utf-8');
    assert.equal(r.headers['Cache-Control'],'no-store');assert.equal(r.headers['X-Robots-Tag'],'noindex, nofollow');assert.equal(r.headers['X-Content-Type-Options'],'nosniff');
    if(method==='HEAD')assert.equal(r.body,undefined);
    else if(route==='privacy'){assert.match(r.body,/公開聯絡資料目前未提供/);assert.ok(!r.body.includes(settings.contact));}
    else assert.equal(r.body,route==='image'?'Not found':'Not configured');
   }
  }
  assert.equal(calls,0);
 });

test('ambiguous routes, invalid methods and unauthorized direct functions reject before IO',async()=>{
 let calls=0;const trap=async()=>{calls++;throw Error('unexpected IO')};
 const a='a'.repeat(64)+'.webp',b='b'.repeat(64)+'.webp';
 const cases=[
 ['/api/market-ads?_adsRoute=public&_adsRoute=admin',400],
 ['/api/market-ads?_adsRoute=admin&_adsRoute=admin',400],
 ['/api/market-ads?_adsRoute=image&_asset='+a+'&_asset='+b,400],
 ['/api/v1/advertising?_adsRoute=admin',400],
 ['/api/v1/advertising/image/'+a+'?_asset='+b,400],
 ['/api/v1/advertising/image/'+a+'?_adsRoute=asset',400],
 ['/privacy?_asset='+a,400],
 ['/unknown?_adsRoute=admin',404],
 ['/api/market-ads?_adsRoute=unknown',404],
 ['/api/market-ads?_adsRoute=image&_asset=bad',404],
 ['/api/market-ads?_adsRoute=admin',401,'GET',{}],
 ['/api/market-ads?_adsRoute=asset',401,'POST',{}],
 ['/api/v1/admin/advertising',401,'POST',{}],
 ['/api/v1/advertising',405,'POST'],
 ['/api/v1/admin/advertising',405,'DELETE'],
 ['/api/v1/admin/advertising',403,'POST',{...auth,origin:'https://other.invalid'}]
 ];
 for(const [url,status,method='GET',headers=auth] of cases){
  const r=await request({url,method,headers,patch:{MARKET_BANNER_ASSETS_READY:'1'},rpc:trap,storage:{read:trap,putCanonical:trap},fetcher:trap});assert.equal(r.status,status,url);
 }
 assert.equal(calls,0);
});
test('canonical and rewritten public routes agree',async()=>{
 for(const [path,route] of [['/api/v1/advertising','public'],['/privacy','privacy'],['/ads.txt','txt'],['/api/v1/admin/advertising','admin']]){
  const a=await request({url:path,headers:auth}),b=await request({route,headers:auth});assert.deepEqual(a,b);
 }
});
