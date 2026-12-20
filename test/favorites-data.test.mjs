import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizePlan,readPlans,writePlans,hasPersonalPlan,savedModel,savedCounts,selectSaved,legacyNotes,mergeLegacyNotes,needsUnfavoriteConfirmation} from '../public/favorites-data.js';
const snapshot=JSON.parse(readFileSync(new URL('./fixtures/markets-2026-12-07.json',import.meta.url),'utf8')),now=new Date('2026-12-08T10:00:00+08:00');
test('legacy favorites default to interested and missing IDs remain editable',()=>{
 const rows=savedModel(snapshot,new Set([snapshot.events[0].id,'missing-id']),new Map(),now);
 assert.equal(rows.length,2);assert.equal(rows[0].plan.stage,'interested');assert.equal(rows[1].event,null);
 assert.equal(savedCounts(rows).missing,1);assert.equal(selectSaved(rows,{filter:'missing'})[0].id,'missing-id');
});
test('private records round-trip safely and invalid storage falls back',()=>{
 const p=new Map([['__proto__',{stage:'applied',group:'priority',note:'<script>私人備註</script>'}],['x',{stage:'invalid',group:'unknown',note:'a'.repeat(600)}]]);
 const restored=readPlans(writePlans(p));assert.equal(restored.get('__proto__').stage,'applied');assert.equal(Object.hasOwn(restored.get('__proto__'),'note'),false);
 assert.equal(restored.get('x').stage,'interested');assert.equal(Object.hasOwn(restored.get('x'),'note'),false);
 assert.equal(readPlans('invalid').size,0);assert.equal(readPlans('{}').size,0);assert.equal(hasPersonalPlan(normalizePlan(null)),false);assert.equal(hasPersonalPlan(p.get('__proto__')),true);
});
test('urgency is restricted to known active deadlines and pre-application personal stages',()=>{
 const id=snapshot.events[0].id,ids=new Set([id]),p=new Map();
 let rows=savedModel(snapshot,ids,p,now);assert.equal(rows[0].urgent,true);
 p.set(id,{stage:'applied'});rows=savedModel(snapshot,ids,p,now);assert.equal(rows[0].urgent,false);assert.equal(savedCounts(rows).applied,1);
 assert.equal(selectSaved(rows,{filter:'applied'}).length,1);
 assert.equal(savedModel(snapshot,ids,new Map(),new Date('2027-03-01T10:00:00+08:00'))[0].urgent,false);
});
test('group, search and sort preserve separate personal and source statuses',()=>{
 const ids=new Set(snapshot.events.map(e=>e.id)),p=new Map([[snapshot.events[0].id,{stage:'confirmed',group:'priority',note:'確認電力'}]]);
 const rows=savedModel(snapshot,ids,p,now);
 assert.equal(selectSaved(rows,{query:'確認電力'}).length,0);
 const r=selectSaved(rows,{filter:'confirmed',group:'priority'});
 assert.equal(r.length,1);assert.equal(r[0].state,'open');assert.equal(r[0].plan.stage,'confirmed');
 assert.equal(selectSaved(rows,{group:'ungrouped'}).length,snapshot.events.length-1);
 const sorted=selectSaved(rows,{sort:'deadline'});const known=sorted.filter(r=>r.deadline);
 assert.ok(sorted.slice(0,known.length).every(r=>r.deadline));
});

test('legacy notes remain exportable until explicit removal; active model excludes text',()=>{
 const raw=JSON.stringify([['a',{stage:'applied',group:'priority',note:'legacy-only'}],['b',{stage:'interested',note:'keep until confirmed'}]]);
 const plans=readPlans(raw);assert.equal(legacyNotes(raw).length,2);assert.equal(plans.get('a').note,undefined);
 plans.set('a',{stage:'confirmed',group:'compare'});plans.delete('b');
 const retained=mergeLegacyNotes(plans,raw);assert.deepEqual(legacyNotes(retained),legacyNotes(raw));assert.equal(readPlans(retained).get('a').stage,'confirmed');
 const cleaned=writePlans(readPlans(retained));assert.deepEqual(legacyNotes(cleaned),[]);assert.equal(readPlans(cleaned).get('a').group,'compare');
});

test('unfavorite confirms structured or legacy-only records and preserves notes',()=>{
 const raw=JSON.stringify([['a',{note:'legacy'}],['b',{stage:'applied'}]]);
 const plans=readPlans(raw);assert.equal(needsUnfavoriteConfirmation(plans.get('a'),raw,'a'),true);assert.equal(needsUnfavoriteConfirmation(plans.get('b'),raw,'b'),true);assert.equal(needsUnfavoriteConfirmation(null,raw,'c'),false);plans.delete('a');assert.deepEqual(legacyNotes(mergeLegacyNotes(plans,raw)),[{marketId:'a',note:'legacy'}]);
});
