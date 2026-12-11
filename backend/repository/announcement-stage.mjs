import {prepareAnnouncementDraft,confirmAnnouncementDraft} from '../intake/announcement-draft.mjs';

// Explicitly injected trusted DEV operator executor; no public endpoint or credentials.
// Default is read-only. SQL migration 010 continues to forbid approval and publication.
const literal=v=>"convert_from(decode('"+Buffer.from(String(v),'utf8').toString('hex')+"','hex'),'UTF8')";
const json=v=>literal(JSON.stringify(v))+'::jsonb';
const version=v=>typeof v==='string'&&/^[1-9][0-9]*$/.test(v);
export async function stageAnnouncementCandidate({candidate,execute,write=false,confirmation,now=new Date()}){
 if(typeof execute!=='function')throw Error('trusted DEV executor required');
 const raw=await execute('select public.market_read_bundle();');
 const bundle=typeof raw==='string'?JSON.parse(raw):raw;
 if(!bundle?.current||!version(bundle.versionId)||!version(bundle.epoch)||!['publish','rollback'].includes(bundle.action))throw Error('initialized published baseline required');
 const plan=prepareAnnouncementDraft(bundle.current,candidate,now);
 const {proposed,preflight,...summary}=plan;
 const token={baseVersion:bundle.versionId,baseEpoch:bundle.epoch,baseHash:plan.baseHash,candidateHash:plan.candidateHash,proposalHash:plan.proposalHash};
 if(!write)return {...summary,confirmation:token,mode:'preview',published:false};
 if(confirmation?.baseVersion!==token.baseVersion||confirmation?.baseEpoch!==token.baseEpoch)throw Error('stale staging base or epoch');
 confirmAnnouncementDraft(bundle.current,candidate,confirmation,now);
 // The DB locks and compares version and epoch again inside the staging transaction.
 const report={...preflight,draft:{...summary,confirmation:token}};
 const sql='select market_private.stage_validated_snapshot('+[json(candidate),json(proposed),literal(token.candidateHash),literal(token.proposalHash),token.baseVersion+'::bigint',token.baseEpoch+'::bigint',literal('announcement_dev_preflight'),json(report)].join(',')+');';
 const draftId=await execute(sql);
 if(!version(draftId))throw Error('invalid draft receipt');
 return {...summary,confirmation:token,mode:'staged',draftId,writes:true,published:false};
}
