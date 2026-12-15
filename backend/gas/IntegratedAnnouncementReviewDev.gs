// Pure, isolated DEV wire contract only. No Drive access, UrlFetch, triggers, credentials or writes.
// NOT an update to AutonomousRecruitmentWorker.gs. Never creates a COMPLETE handoff.
function mdIntegratedReviewPacket(binding,candidateBytes,evidenceBytes){
  const hex=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b).map(n=>(n&255).toString(16).padStart(2,'0')).join('');
  const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
  const ver=v=>typeof v==='string'&&/^[1-9][0-9]{0,18}$/.test(v)&&(v.length<19||v<='9223372036854775807');
  if(!binding||binding.target!=='dev-preview'||!ver(binding.baseVersion)||!ver(binding.baseEpoch)||!hash(binding.baseHash))throw Error('REVIEW_BINDING');
  if(!candidateBytes||!evidenceBytes||candidateBytes.length<1||evidenceBytes.length<1||candidateBytes.length+evidenceBytes.length>4*1024*1024)throw Error('REVIEW_SIZE');
  const p={contract:'announcement-integrated-review-dev-v1',target:'dev-preview',baseVersion:binding.baseVersion,baseEpoch:binding.baseEpoch,baseHash:binding.baseHash,candidateBase64:Utilities.base64Encode(candidateBytes),candidateRawSha256:hex(candidateBytes),evidenceBase64:Utilities.base64Encode(evidenceBytes),evidenceRawSha256:hex(evidenceBytes)};
  const body=JSON.stringify(p);if(body.length>4*1024*1024)throw Error('REVIEW_SIZE');return body;
}
function mdIntegratedReviewCheckResponse(packet,response){
  const p=JSON.parse(packet),r=JSON.parse(response),b=r.reviewBinding;
  const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
  if(r.contract!==p.contract||!['REVIEW_ONLY_INTEGRATED_PASS','REVIEW_ONLY_NO_DELTA'].includes(r.status)||r.writes!==false||r.publishable!==false||r.published!==false||r.stageEligible!==false||r.network!==false||r.receipt!==null||r.confirmation!==null||!b||b.target!==p.target||b.baseVersion!==p.baseVersion||b.baseEpoch!==p.baseEpoch||b.baseHash!==p.baseHash||b.candidateRawSha256!==p.candidateRawSha256||b.evidenceRawSha256!==p.evidenceRawSha256||!hash(b.candidateHash)||!hash(b.evidenceHash)||!hash(b.proposalHash)||!Array.isArray(r.blockers)||!r.blockers.includes('v11_release_not_authorized')||['proposed','handoff','manifest','id'].some(k=>Object.prototype.hasOwnProperty.call(r,k)))throw Error('REVIEW_RESPONSE_MISMATCH');
  return 'REVIEW_ONLY_NOT_SENT';
}
