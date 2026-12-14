import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {config,plan,safeLink,sha,report,extract} from '../research/core.mjs';
const now=new Date('2026-12-15T08:00:00+08:00');
const stamp='2026-12-15T07:00:00+08:00';
const entry={id:'one',fixedId:'fixed-01',url:config.sources[0].url,method:'static-html',state:'captured',observedAt:stamp,artifact:'a.txt'};
function fixture(fn){const root=mkdtempSync(join(tmpdir(),'md-research-'));try{const content='測試市集 臺南市 攤商招募 12月20日 NT$500';writeFileSync(join(root,'a.txt'),content);fn(root,{...entry,sha256:sha(content)});}finally{rmSync(root,{recursive:true,force:true})}}
test('28 sources, 22 cities, query plan not actual coverage',()=>{assert.equal(config.sources.length,28);assert.equal(config.cities.length,22);assert.equal(new Set(config.sources.map(s=>s.url)).size,28);assert.equal(plan().queries.length,440)});
test('unsafe URL rejection',()=>{for(const u of ['http://example.com','https://127.0.0.1','https://[::1]','https://a.local','https://user:pass@site.org','https://site.org:8443','https://bit.ly/a','https://site.org/a.zip','https://site.org/%0a'])assert.equal(safeLink(u),null,u);assert.equal(safeLink('https://portaly.cc/example#x'),'https://portaly.cc/example')});
test('capture only, no verification or publication',()=>fixture((root,e)=>{const r=report({entries:[e],root,now,base:{schemaVersion:'1.0.0',events:[{id:'old',name:'測試市集'}]}});assert.equal(r.publishable,false);assert.equal(r.coverage.counts.captured,1);assert.equal(r.coverage.counts['not-checked'],27);assert.equal(r.observations[0].directVerified,false);assert.equal(r.observations[0].checkedAt,null);assert.equal(r.observations[0].relatedEventHints[0].id,'old');assert.equal(r.baseline.authoritative,false)}));
test('hash mismatch, duplicate IDs, stale time, wrong fixed source',()=>fixture((root,e)=>{for(const entries of [[{...e,sha256:'0'.repeat(64)}],[e,e],[{...e,observedAt:'2026-12-14T07:00:00+08:00'}],[{...e,url:'https://other.org/'}]])assert.throws(()=>report({entries,root,now}))}));
test('file escape including symlink',()=>fixture((root,e)=>{assert.throws(()=>report({entries:[{...e,artifact:'../outside.txt'}],root,now}));symlinkSync('/etc/hosts',join(root,'link'));assert.throws(()=>report({entries:[{...e,artifact:'link'}],root,now}))}));
test('restricted source does not create evidence or change old data',()=>fixture((root,e)=>{const r=report({entries:[{...e,state:'restricted'}],root,now});assert.equal(r.coverage.counts.restricted,1);assert.equal(r.observations[0].artifactSha256,undefined);assert.equal(r.status,'REVIEW_REQUIRED')}));
test('extract tokens, not inferred dates or fees',()=>{const h=extract('台南市 攤商招募 12/20 500元');assert.deepEqual(h.cities,['臺南市']);assert.deepEqual(h.dateTokens,['12/20']);assert.deepEqual(h.feeTokens,['500元']);assert.equal(h.needsManualReview,true)});
