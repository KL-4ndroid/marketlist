// Isolated database rehearsal only: no network, live credentials or production data.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {digest} from '../backend/intake/engine.mjs';
import {readAutonomousBase,runAutonomousIntake,AUTONOMOUS_CONTRACT} from '../backend/repository/autonomous-intake.mjs';

if(!process.argv[2])throw Error('Pass the path to a local PGlite installation');
const {PGlite}=await import(pathToFileURL(resolve(process.argv[2])));
const pg=new PGlite();
const env={MARKET_DATA_BACKEND:'supabase',MARKET_AUTONOMOUS_V10:'1',MARKET_AUTONOMOUS_TARGET:'dev-preview',MARKET_REMOTE_INTAKE:'true',VERCEL_ENV:'preview',SUPABASE_URL:'https://cfmheaxlhyelkedafmul.supabase.co',INTAKE_AUTO_POLICY:'risk-v1',INTAKE_AUTO_PUBLISH:'true'};
const base=JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const sql=name=>readFileSync(new URL('../backend/sql/'+name,import.meta.url),'utf8');
let receives=0,decisions=0,loseDecision=false;
const rpc=async(name,a={})=>{
 let q,v;
 switch(name){
 case 'market_read_bundle':q='select public.market_read_bundle() as result';v=[];break;
 case 'market_receipt':q='select public.market_receipt($1,$2) as result';v=[a.rid,a.include_payload];break;
 case 'market_receive':
  receives++;q='select public.market_receive($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb) as result';
  v=[a.rid,a.chash,a.phash,a.bver,a.bepoch,a.mode_name,JSON.stringify(a.candidate_doc),JSON.stringify(a.proposal_doc),JSON.stringify(a.review_doc),JSON.stringify(a.summary_doc)];break;
 case 'market_decide':
  decisions++;q='select public.market_decide($1,$2,$3,$4,$5) as result';v=[a.rid,a.decision,a.actor_name,a.reason_text,a.verified_hash];break;
 default:throw Error('unsupported rehearsal RPC');
 }
 const {rows}=await pg.query(q,v),r=rows[0].result;
 if(r?.error)throw Error(r.error);
 if(name==='market_decide'&&loseDecision){loseDecision=false;throw Error('TEST ONLY: decision committed, response lost')}
 return r;
};
function handoff(b,day){
 const d=structuredClone(b.snapshot);d.asOfDate=day;
 for(const e of d.events)e.application.checkedOn=day;
 return {contract:AUTONOMOUS_CONTRACT,binding:{baseVersion:b.baseVersion,baseEpoch:b.baseEpoch,baseHash:b.baseHash},
  candidate:d,evidence:{schema:'market-days-source-proof-v1',date:day,runId:'test-only',baseHash:b.baseHash,candidateHash:digest(d),
  observations:d.events.map(e=>({id:e.id,directVerified:true,checkedAt:day+'T09:00:00+08:00',status:e.application.status,evidence:e.application.evidence,url:e.sources.find(s=>['organizer_announcement','organizer_platform_listing','organizer_form'].includes(s.kind))?.url,facts:'TEST ONLY isolated fixture'}))}};
}
const run=(envelope,day)=>runAutonomousIntake({envelope,env,rpc,now:new Date(day+'T10:00:00+08:00')});
try{
 console.log((await pg.query('select version()')).rows[0].version);
 await pg.exec('create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;');
 for(const file of readdirSync(new URL('../backend/sql/',import.meta.url)).filter(n=>/^00[1-9]_.*\.sql$/.test(n)).sort())await pg.exec(sql(file));
 await pg.query('select public.market_bootstrap($1::jsonb,$2,$3)',[JSON.stringify(base),digest(base),'TEST ONLY']);
 await pg.exec('set role service_role');
 const b=await readAutonomousBase({env,rpc});
 assert.equal(b.baseHash,digest(base));assert.deepEqual(b.snapshot,base);
 const d=handoff(b,'2026-12-08');
 const bad=structuredClone(d);bad.evidence.observations=[];
 await assert.rejects(run(bad,'2026-12-08'),/autonomous_applied_evidence_missing/);
 assert.equal(receives,0);assert.equal(decisions,0);
 loseDecision=true;
 const first=await run(d,'2026-12-08');
 assert.equal(first.body.publicationUnconfirmed,true);
 const current=await readAutonomousBase({env,rpc});
 assert.equal(current.baseHash,first.body.summary.proposalHash);
 assert.notEqual(current.baseVersion,b.baseVersion);
 const replay=await run(d,'2026-12-08');
 assert.equal(replay.body.published,true);assert.equal(replay.body.id,first.body.id);
 assert.equal(receives,1);assert.equal(decisions,1);
 console.log('PASS actual service-role receipt, publication with response loss, replay and refreshed full base');
 const second=handoff(current,'2026-12-09');
 const result=await run(second,'2026-12-09');
 assert.equal(result.body.published,true);
 const latest=await readAutonomousBase({env,rpc});
 assert.equal(latest.baseHash,result.body.summary.proposalHash);
 assert.equal(receives,2);assert.equal(decisions,2);
 const unchanged=handoff(latest,'2026-12-09');
 const nochange=await run(unchanged,'2026-12-09');
 assert.equal(nochange.body.state,'no_change');
 assert.equal(receives,2);assert.equal(decisions,2);
 console.log('PASS next-day increment, exact current baseline and read-only no-change');
 await pg.exec('reset role');
 await pg.query('select market_private.rollback_published_version($1,$2,$3,$4,$5)',[b.baseVersion,latest.baseVersion,latest.baseEpoch,'test-only','TEST ONLY rollback']);
 await pg.exec('set role service_role');
 await assert.rejects(readAutonomousBase({env,rpc}),/autonomous_baseline_unavailable/);
 console.log('PASS rollback stops automatic publication and base reuse');
}finally{await pg.close()}
