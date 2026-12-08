import {publicSnapshot,isPublicSession} from '../../public/data.js';
// Read-only operator report. Natural expiration is evaluated from real time;
// never delete versions or infer a cancellation from a missing candidate.
export function retentionPreview(snapshot,now=new Date()){
 const active=publicSnapshot(snapshot,now),activeIds=new Set(active.events.map(e=>e.id));
 const retiredMarkets=snapshot.events.filter(e=>!activeIds.has(e.id)).map(e=>e.id);
 const retiredSessions=snapshot.events.flatMap(e=>e.sessions.filter(s=>!isPublicSession(e,s,now)).map(s=>({marketId:e.id,sessionId:s.id})));
 return {activeEvents:active.events.length,activeSessions:active.coverage.sessionDateCount,retiredMarkets,retiredSessions,recoveryWindowDays:7,physicalDeletion:false};
}
