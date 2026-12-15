// Synthetic-only local SQLite transaction rehearsal. NOT a Supabase adapter or HTTP endpoint.
// Explicit operator methods simulate approval; no claim of authenticated human approval.
import {DatabaseSync} from 'node:sqlite';
import {digest} from '../../../backend/intake/engine.mjs';
import {CONTRACT,prepareStrictReleaseRehearsal,rawHash,bytes} from '../../../backend/intake/strict-release-rehearsal.mjs';
import {todayTW} from '../../../public/data.js';
const need=(b,m)=>{if(!b)throw Error(m)};
const parse=b=>JSON.parse(Buffer.from(b).toString('utf8'));
const binding=b=>{const e=parse(b);return {target:e.target,baseVersion:e.baseVersion,baseEpoch:e.baseEpoch,baseHash:e.baseHash,baseRawSha256:rawHash(b)}};
const synthetic=d=>d?.title==='測試快照'&&Array.isArray(d.events)&&d.events.every(e=>e.id.startsWith('fixture-')&&e.organizer==='測試主辦'&&e.sources.every(s=>new URL(s.url).hostname==='market.example.com'));
export class LocalReleaseRehearsal {
 #db;#clock;#fault;
 constructor(path,{clock,syntheticOnly=false,fault=()=>{}}={}){
  need(syntheticOnly===true&&typeof clock==='function','synthetic_rehearsal_required');this.#clock=clock;this.#fault=fault;this.#db=new DatabaseSync(path);
  this.#db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
  CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY, snapshot BLOB NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS pointer(singleton INTEGER PRIMARY KEY CHECK(singleton=1),version INTEGER NOT NULL REFERENCES versions(id),epoch INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS history(epoch INTEGER PRIMARY KEY,version INTEGER NOT NULL REFERENCES versions(id),action TEXT NOT NULL,receipt TEXT);
  CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, plan_hash TEXT NOT NULL, manifest TEXT NOT NULL, base BLOB NOT NULL, candidate BLOB NOT NULL, evidence BLOB NOT NULL, delta BLOB NOT NULL, proposal BLOB NOT NULL, state TEXT NOT NULL CHECK(state IN ('received','approved','published','stale')), published_version INTEGER REFERENCES versions(id), published_epoch INTEGER, approval_hash TEXT, UNIQUE(plan_hash));`);
 }
 #tx(fn){this.#db.exec('BEGIN IMMEDIATE');try{const r=fn();this.#db.exec('COMMIT');return r}catch(e){this.#db.exec('ROLLBACK');throw e}}
 #get(sql,...args){return this.#db.prepare(sql).get(...args)}
 #run(sql,...args){return this.#db.prepare(sql).run(...args)}
 #receipt(id){const r=this.#get('SELECT * FROM receipts WHERE id=?',id);need(r,'unknown_receipt');return r}
 #date(){return todayTW(this.#clock())}
 initialize(baseBytes){const b=parse(baseBytes);need(synthetic(b.snapshot)&&b.contract==='risk-v1-bound-3'&&b.target==='dev-preview'&&b.snapshot.schemaVersion==='1.0.0'&&digest(b.snapshot)===b.baseHash,'invalid_synthetic_base');
  need(b.baseVersion==='999'&&b.baseEpoch==='1000','fixture_version_required');return this.#tx(()=>{need(!this.#get('SELECT * FROM pointer'),'already_initialized');this.#run('INSERT INTO versions VALUES(?,?,?)',999,bytes(b.snapshot),b.baseHash);this.#run('INSERT INTO pointer VALUES(1,999,1000)');this.#run("INSERT INTO history VALUES(1000,999,'seed',NULL)");return this.current()})}
 current(){const p=this.#get('SELECT p.*,v.snapshot,v.hash FROM pointer p JOIN versions v ON p.version=v.id');need(p,'not_initialized');const s=parse(p.snapshot);need(digest(s)===p.hash,'stored_base_integrity');const b={contract:s.schemaVersion==='1.0.0'?'risk-v1-bound-3':'announcement-research-baseline-dev-v1',...(s.schemaVersion==='1.1.0'?{researchOnly:true}:{}),target:'dev-preview',baseVersion:String(p.version),baseEpoch:String(p.epoch),baseHash:p.hash,snapshot:s};const baseBytes=bytes(b);return {baseBytes,approvedBinding:binding(baseBytes)}}
 #fresh(m){const b=this.current().approvedBinding;need(['target','baseVersion','baseEpoch','baseHash','baseRawSha256'].every(k=>m[k]===b[k]),'stale_baseline');need(m.date===this.#date(),'stale_date')}
 #integrity(r){const m=JSON.parse(r.manifest);need(digest(m)===r.plan_hash&&r.id===digest([CONTRACT,r.plan_hash]),'receipt_manifest_integrity');for(const [k,col] of [['baseRawSha256','base'],['candidateRawSha256','candidate'],['evidenceRawSha256','evidence'],['deltaRawSha256','delta'],['proposalRawSha256','proposal']])need(m[k]===rawHash(r[col]),'receipt_raw_integrity:'+col);for(const [k,col] of [['candidateHash','candidate'],['evidenceHash','evidence'],['deltaHash','delta'],['proposalHash','proposal']])need(m[k]===digest(parse(r[col])),'receipt_canonical_integrity:'+col);return m}
 #summary(r){return {id:r.id,planHash:r.plan_hash,state:r.state,publishedVersion:r.published_version,publishedEpoch:r.published_epoch,syntheticRehearsal:true,livePublished:false}}
 async receive({candidateBytes,evidenceBytes}){
  need(Buffer.isBuffer(candidateBytes)&&Buffer.isBuffer(evidenceBytes)&&candidateBytes.length<=4*1024*1024&&evidenceBytes.length<=4*1024*1024,'invalid_raw_document');candidateBytes=Buffer.from(candidateBytes);evidenceBytes=Buffer.from(evidenceBytes);
  need(synthetic(parse(candidateBytes)),'synthetic_candidate_required');const base=this.current();const plan=await prepareStrictReleaseRehearsal({...base,candidateBytes,evidenceBytes,now:this.#clock()});const m=plan.manifest,id=digest([CONTRACT,plan.planHash]);
  return this.#tx(()=>{this.#fresh(m);const prior=this.#get('SELECT * FROM receipts WHERE id=?',id);if(prior){this.#integrity(prior);return this.#summary(prior)}
   this.#run("INSERT INTO receipts(id,plan_hash,manifest,base,candidate,evidence,delta,proposal,state) VALUES(?,?,?,?,?,?,?,?,'received')",id,plan.planHash,JSON.stringify(m),base.baseBytes,candidateBytes,evidenceBytes,bytes(plan.delta),bytes(plan.proposed));return this.#summary(this.#receipt(id))});
 }
 inspect(id){const r=this.#receipt(id);return {...this.#summary(r),manifest:this.#integrity(r)}}
 approveSimulation(id,planHash){return this.#tx(()=>{const r=this.#receipt(id),m=this.#integrity(r);need(planHash===r.plan_hash,'approval_binding_mismatch');need(['received','approved'].includes(r.state),'not_approvable');this.#fresh(m);this.#run("UPDATE receipts SET state='approved',approval_hash=? WHERE id=?",planHash,id);return this.#summary(this.#receipt(id))})}
 async publishSimulation(id,planHash){const r=this.#receipt(id),m=this.#integrity(r);need(planHash===r.plan_hash&&r.approval_hash===planHash,'approval_required');if(r.state==='published')return this.#summary(r);need(r.state==='approved','not_approved');this.#fresh(m);
  const plan=await prepareStrictReleaseRehearsal({baseBytes:Buffer.from(r.base),approvedBinding:binding(r.base),candidateBytes:Buffer.from(r.candidate),evidenceBytes:Buffer.from(r.evidence),now:this.#clock()});need(plan.planHash===planHash,'revalidation_mismatch');
  return this.#tx(()=>{const locked=this.#receipt(id),lm=this.#integrity(locked);need(locked.plan_hash===planHash&&locked.approval_hash===planHash,'approval_changed');if(locked.state==='published')return this.#summary(locked);need(locked.state==='approved','not_approved');this.#fresh(lm);const p=this.#get('SELECT * FROM pointer');const v=Number(this.#get('SELECT max(id)+1 AS n FROM versions').n),epoch=p.epoch+1;
   this.#run('INSERT INTO versions VALUES(?,?,?)',v,locked.proposal,lm.proposalHash);this.#fault('after_version_insert');this.#run('UPDATE pointer SET version=?,epoch=? WHERE singleton=1',v,epoch);this.#run("INSERT INTO history VALUES(?,?,'publish',?)",epoch,v,id);this.#run("UPDATE receipts SET state='published',published_version=?,published_epoch=? WHERE id=?",v,epoch,id);this.#run("UPDATE receipts SET state='stale' WHERE state IN ('received','approved') AND id<>?",id);return this.#summary(this.#receipt(id))});
 }
 rollbackSimulation({version,expectedEpoch}){return this.#tx(()=>{const p=this.#get('SELECT * FROM pointer');need(p.epoch===expectedEpoch,'stale_rollback_epoch');need(Number.isSafeInteger(version)&&version!==p.version&&this.#get('SELECT 1 FROM versions WHERE id=?',version),'invalid_rollback_version');const epoch=p.epoch+1;this.#run('UPDATE pointer SET version=?,epoch=? WHERE singleton=1',version,epoch);this.#fault('after_rollback_pointer');this.#run("INSERT INTO history VALUES(?,?,'rollback',NULL)",epoch,version);this.#run("UPDATE receipts SET state='stale' WHERE state IN ('received','approved')");return this.current().approvedBinding})}
 stats(){return {versions:this.#get('SELECT count(*) n FROM versions').n,history:this.#get('SELECT count(*) n FROM history').n,receipts:this.#get('SELECT count(*) n FROM receipts').n}}
 close(){this.#db.close()}
}
