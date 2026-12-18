import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdsHandler} from '../api/market-ads.js';
const host='example.invalid',token='a'.repeat(40),receiver='b'.repeat(40);
const env={MARKET_DATA_BACKEND:'supabase',VERCEL_ENV:'production',SITE_URL:'https://'+host,MARKET_SEO_INDEX:'1',INTAKE_ADMIN_TOKEN:token,INTAKE_TOKEN:receiver};
const settings={enabled:true,googleEnabled:true,googleClient:'ca-pub-0000000000000001',homeSlot:'0000000001',googleReady:true,cmpReady:true,privacyReady:true,operator:'<test>',contact:'test@example.invalid',partners:[{provider:'sponsor',title:'Fixture only',url:'https://example.invalid/',placement:'home',until:'2099-01-01'}]};
const record={revision:'1',settings,updatedAt:null};
async function request({route='public',method='GET',headers={},body,patch={},rpc=async()=>record}={}){
 let result={};const req={url:'/api/market-ads?_adsRoute='+route,method,headers:{host,...headers},body};
 const res={writeHead(status,headers){result.status=status;result.headers=headers;this.headersSent=true},end(body){result.body=body}};
 await createAdsHandler({env:{...env,...patch},rpc,template:async()=>'<main><!--PUBLIC_PRIVACY_CONTACT--></main>'})(req,res);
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
