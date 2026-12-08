import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calendarModel,calendarStart,calendarRange,shiftCalendar,periodStats,validDay} from '../public/calendar-data.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8')),now=new Date('2026-12-08T10:00:00+08:00');
test('Taipei date navigation preserves day where possible and handles leap years',()=>{
 assert.equal(validDay('2027-02-30'),false);assert.equal(validDay('2028-02-29'),true);
 assert.equal(shiftCalendar('2027-01-31','month',1),'2027-02-28');
 assert.equal(shiftCalendar('2026-12-31','week',1),'2027-01-07');
 assert.equal(calendarRange('2028-02-29').dates.length,29);
 assert.deepEqual(calendarRange('2026-12-08','week').dates,['2026-12-06','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-12']);
 assert.equal(calendarStart(new URLSearchParams('from=2027-01-01'),now),'2027-01-01');
 assert.equal(calendarStart(new URLSearchParams('calDate=2027-02-30'),now),'2026-12-08');
});
test('activity calendar preserves every source session, including midnight and gaps',()=>{
 const m=calendarModel(snapshot,new URLSearchParams('status=all'),{now});
 const rows=[...m.index.values()].flat();
 assert.equal(rows.flatMap(r=>r.sessions).length,snapshot.events.reduce((n,e)=>n+e.sessions.length,0));
 const cross=m.index.get('2026-12-31').find(r=>r.event.id==='circle-feast-on-wheels-20261231');
 assert.equal(cross.sessions[0].endDayOffset,1);
 assert.ok(!(m.index.get('2027-01-05')||[]).some(r=>r.event.id==='patwo-tainan-luck-too-2027'));
});
test('deadline calendar deduplicates same market per date and preserves unknown time',()=>{
 const m=calendarModel(snapshot,new URLSearchParams('status=all'),{type:'deadline',now});
 assert.ok(m.undatedCount>0);
 for(const [day,rows] of m.index){assert.equal(new Set(rows.map(r=>r.event.id)).size,rows.length);for(const r of rows){assert.ok(r.deadlines.every(a=>a.slice(0,10)===day));assert.equal(new Set(r.deadlines).size,r.deadlines.length)}}
 assert.ok([...m.index.values()].flat().some(r=>r.deadlines.some(a=>a.length===10)));
 assert.ok(m.index.get('2026-12-30').some(r=>r.event.id==='circle-feast-on-wheels-20261231'));
});
test('saved-only and period totals are unique and actual session filters persist',()=>{
 const saved=new Set(['circle-feast-on-wheels-20261231']),m=calendarModel(snapshot,new URLSearchParams('status=all'),{savedOnly:true,favorites:saved,now});
 assert.equal(m.matchedEvents,1);
 assert.ok([...m.index.values()].flat().every(r=>saved.has(r.event.id)));
 assert.equal(periodStats(m,calendarRange('2026-12-31','week'),saved).events,1);
 assert.equal(periodStats(m,calendarRange('2026-12-31','week'),saved).saved,1);
 const f=calendarModel(snapshot,new URLSearchParams('status=all&from=2027-01-01&to=2027-01-01'),{savedOnly:true,favorites:saved,now});
 assert.deepEqual([...f.index.keys()],['2027-01-01']);
});
