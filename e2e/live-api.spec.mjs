import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const base=JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
test('live API refresh removes withdrawn content, retains favorites, and recovers from failure',async({page})=>{
 await page.clock.install({time:new Date('2026-12-08T10:00:00+08:00')});
 let fail=false,doc=structuredClone(base),requests=0,staticRequests=0;
 await page.route('**/markets',async route=>{
  if(route.request().resourceType()!=='document')return route.continue();
  const r=await route.fetch();const html=(await r.text()).replace('</head>','<meta name="market-snapshot-api" content="/api/v1/snapshot"></head>');
  await route.fulfill({response:r,body:html});
 });
 await page.route('**/data/markets.json',route=>{staticRequests++;return route.fulfill({json:base})});
 await page.route('**/api/v1/snapshot',route=>{requests++;return route.fulfill(fail?{status:503,json:{error:'offline'}}:{json:doc})});
 await page.addInitScript(({id,base})=>{localStorage.setItem('market-days:favorites',JSON.stringify([id]));localStorage.setItem('market-days:last-api-snapshot',JSON.stringify(base));localStorage.setItem('market-days:last-snapshot',JSON.stringify(base))},{id:base.events[0].id,base});
 await page.goto('/markets');await expect(page.locator('main')).toContainText(base.events[0].name);
 await expect.poll(()=>requests).toBe(1);
 doc={...doc,events:[]};
 await page.clock.fastForward(61000);
 expect(requests).toBe(1);
 await page.getByRole('button',{name:'更新資料',exact:true}).click();
 await expect.poll(()=>requests).toBe(2);
 await expect(page.locator('main')).not.toContainText(base.events[0].name);
 fail=true;await page.getByRole('button',{name:'更新資料',exact:true}).click();
 await expect(page.locator('[data-cache-status]')).toContainText('暫時無法更新，顯示上次取得的資料');
 await expect(page.locator('main')).not.toContainText(base.events[0].name);
 expect(staticRequests).toBe(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:favorites')))).toContain(base.events[0].id);
 fail=false;doc=structuredClone(base);await page.getByRole('button',{name:'更新資料',exact:true}).click();
 await expect(page.locator('main')).toContainText(base.events[0].name);
});

test('snapshot cache refreshes in background at twelve-hour boundary',async({page})=>{
 const start=new Date('2026-12-08T10:00:00+08:00');
 await page.clock.install({time:start});
 let requests=0,release;const gate=new Promise(resolve=>{release=resolve});
 await page.route('**/markets',async route=>{const r=await route.fetch();await route.fulfill({response:r,body:(await r.text()).replace('</head>','<meta name="market-snapshot-api" content="/api/v1/snapshot"></head>')})});
 await page.route('**/api/v1/snapshot',async route=>{requests++;if(requests>1)await gate;await route.fulfill({json:requests===1?base:{...base,events:[]}})});
 await page.goto('/markets');await expect(page.locator('main')).toContainText(base.events[0].name);
 try{
  await page.clock.fastForward(12*60*60*1000-60000);expect(requests).toBe(1);
  await page.clock.fastForward(120000);await expect.poll(()=>requests).toBe(2);
  await expect(page.locator('main')).toContainText(base.events[0].name);
 }finally{release()}
 await expect(page.locator('main')).not.toContainText(base.events[0].name);
});
