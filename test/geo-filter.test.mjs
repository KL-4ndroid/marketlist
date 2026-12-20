import test from 'node:test';
import assert from 'node:assert/strict';
import {CITY_GROUPS,CITIES,normalizeCity,matchesGeography,selectedCities} from '../public/geo-filter.js';
const q=s=>new URLSearchParams(s);
test('22 unique cities independent of snapshot coverage',()=>{
 assert.equal(CITIES.length,22);
 assert.equal(new Set(CITIES).size,22);
 assert.ok(CITY_GROUPS.east.includes('宜蘭縣'));
});
test('normalization preserves city and county distinction',()=>{
 assert.equal(normalizeCity(' 臺南市 '),'台南市');
 assert.notEqual(normalizeCity('新竹市'),normalizeCity('新竹縣'));
 assert.notEqual(normalizeCity('嘉義市'),normalizeCity('嘉義縣'));
});
test('cross-region city selection uses OR',()=>{
 const p=q('city=台南市&city=臺中市');
 assert.ok(matchesGeography({region:'south',city:'臺南市'},p));
 assert.ok(matchesGeography({region:'central',city:'台中市'},p));
 assert.equal(matchesGeography({region:'north',city:'桃園市'},p),false);
});
test('legacy region and city remain intersection',()=>{
 const p=q('region=north&city=台南市');
 assert.equal(matchesGeography({region:'south',city:'臺南市'},p),false);
 assert.deepEqual(selectedCities(p),[]);
 assert.deepEqual(selectedCities(q('region=east')),CITY_GROUPS.east);
});
test('unrestricted retains unknown geography, explicit cities do not',()=>{
 const location={region:'unknown',city:'未知'};
 assert.ok(matchesGeography(location,q('')));
 const p=new URLSearchParams(CITIES.map(city=>['city',city]));
 assert.equal(matchesGeography(location,p),false);
 assert.deepEqual(selectedCities(q('')),[]);
});

import {draftParams} from '../public/list-data.js';
test('untouched legacy geography survives draft apply, including contradictory and unknown values',()=>{
 const original=q('region=north&city=台南市&city=未知&sort=date&view=week');
 const next=draftParams([...original].filter(([k])=>k==='region'||k==='city').concat([['fee','free']]),original);
 assert.deepEqual(next.getAll('region'),['north']);
 assert.deepEqual(next.getAll('city'),['台南市','未知']);
 assert.equal(next.get('fee'),'free');
 assert.equal(next.get('sort'),'date');
 assert.equal(next.get('view'),'week');
 assert.equal(matchesGeography({region:'south',city:'台南市'},next),false);
});
test('edited geography replaces legacy intersection without losing other draft filters',()=>{
 const original=q('region=north&city=台南市&sort=date');
 const next=draftParams([['city','台南市'],['city','台中市'],['fee','free']],original);
 assert.equal(next.has('region'),false);
 assert.ok(matchesGeography({region:'south',city:'台南市'},next));
 assert.ok(matchesGeography({region:'central',city:'台中市'},next));
 assert.equal(next.get('fee'),'free');
 assert.equal(next.get('sort'),'date');
});
