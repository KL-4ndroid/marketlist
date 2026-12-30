import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const shell=readFileSync(new URL('../public/index.html',import.meta.url),'utf8').replace('</head>','<meta name="market-snapshot-api" content="/api/v1/snapshot"></head>');
const fixture=JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json',import.meta.url),'utf8'));
const now='2026-12-08T10:00:00+08:00';
const first=structuredClone(fixture.events[0]),old=structuredClone(fixture.events[1]);
first.name='測試限定｜跨年長市集名稱 Handmade Design & Winter Market 紙本手作陶藝生活展';
old.name='測試限定｜原有市集新增場次';
function snapshot(at){
 return {...fixture,events:[first,old],firstCollected:{events:{[first.id]:at},sessions:{[old.sessions[0].id]:at}}};
}
async function setup(page,{at='2026-12-07T10:00:00+08:00',clock=false}={}){
 if(clock)await page.clock.install({time:new Date(now)});else await page.clock.setFixedTime(new Date(now));
 await page.route('**/api/v1/snapshot',r=>r.fulfill({json:snapshot(at)}));
 await page.route(u=>u.origin==='http://127.0.0.1:3100'&&['/','/markets','/markets/'+first.id,'/markets/'+old.id,'/calendar','/favorites'].includes(u.pathname),r=>r.fulfill({contentType:'text/html; charset=utf-8',body:shell}));
}
test('new event has title badge without decorative outline; existing event has only exact dated new session, including home, calendar and saved views',async({page})=>{
 await setup(page);
 await page.setViewportSize({width:390,height:820});
 await page.goto('/markets?status=all');
 const fresh=page.locator('.listing-card').filter({hasText:first.name}),existing=page.locator('.listing-card').filter({hasText:old.name});
 await expect(fresh.locator('h3 .new-collection-badge')).toBeVisible();
 await expect(fresh).toHaveAttribute('data-new-card-until',/^\d+$/);
 await expect(fresh).toHaveCSS('outline-style','none');
 await expect(existing.locator('h3 .new-collection-badge')).toHaveCount(0);
 await expect(existing.locator('.new-session-summary')).toContainText(old.sessions[0].date.replaceAll('-','/'));
 await expect(existing).not.toHaveAttribute('data-new-card-until',/./);
 await expect(fresh.locator('h3')).toContainText('新收錄市集');
 await expect(existing.locator('.new-session-summary')).toContainText('新收錄場次');
 await fresh.getByRole('button',{name:'加入收藏 '+first.name}).click();
 await existing.getByRole('button',{name:'加入收藏 '+old.name}).click();
 await page.goto('/favorites');
 await expect(page.locator('.saved-card').filter({hasText:first.name}).locator('h3 .new-collection-badge')).toBeVisible();
 await expect(page.locator('.saved-card').filter({hasText:old.name}).locator('.new-session-summary')).toBeVisible();
 await page.goto('/calendar?calDate='+old.sessions[0].date+'&status=all');
 await expect(page.locator('.cal-entry').filter({hasText:old.name}).locator('.new-collection-badge')).toBeVisible();
 await page.goto('/markets/'+old.id);
 await expect(page.locator('h1 .new-collection-badge')).toHaveCount(0);
 await expect(page.locator('.detail-session .new-collection-badge')).toBeVisible();
 await page.goto('/');
 await expect(page.locator('article').filter({hasText:first.name}).locator('h3 .new-collection-badge').first()).toBeVisible();
});
test('72-hour expiration removes decoration without replacing a focused control',async({page})=>{
 await setup(page,{at:'2026-12-05T10:00:30+08:00',clock:true});
 await page.goto('/markets/'+first.id);
 await expect(page.locator('h1 .new-collection-badge')).toBeVisible();
 const focus=page.getByRole('button',{name:'加入收藏 '+first.name});await focus.focus();
 await page.clock.fastForward(31000);
 await expect(page.locator('h1 .new-collection-badge')).toHaveCount(0);
 await expect(page.locator('.detail-cover')).not.toHaveAttribute('data-new-card-until',/./);
 await expect(focus).toBeFocused();
 await expect(page.locator('h1')).toContainText(first.name);
});
test('long titles and NEW markers fit all seven required widths',async({page})=>{
 await setup(page);
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const width of [320,375,390,430,768,1024,1440]){
  await page.setViewportSize({width,height:820});
  await page.goto('/markets?status=all');
  await expect(page.locator('.listing-card').filter({hasText:first.name}).locator('h3 .new-collection-badge')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.goto('/markets/'+first.id);
  await expect(page.locator('h1 .new-collection-badge')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(await page.locator('h1 .new-collection-badge').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 }
});

test('priority card refinement: long NEW title, desktop groups and one keyboard focus at all seven widths',async({page},info)=>{
 test.setTimeout(90000);
 await setup(page,{at:'2026-12-09T10:00:00+08:00'});
 await page.clock.setFixedTime(new Date('2026-12-11T10:00:00+08:00'));
 await page.emulateMedia({reducedMotion:'reduce'});
 for(const width of [320,375,390,430,768,1024,1440]){
  await page.setViewportSize({width,height:850});await page.goto('/?hideExpired=0');
  await page.locator('[data-home-period="30days"]').click();
  const row=page.locator('#home-recent .home-recent-row').filter({hasText:first.name}),link=row.locator('.home-recent-link'),fav=row.locator('[data-fav]');
  await expect(row).toBeVisible();await expect(row.locator('h3')).toContainText(first.name);
  await expect(row.locator('h3 .new-collection-badge')).toBeVisible();
  await expect(row).toHaveAttribute('data-new-card-until',/^\d+$/);await expect(row).toHaveCSS('outline-style','none');
  await expect(row.locator('.home-recent-state')).toContainText('報名已過期');
  await expect(row.locator('.home-recent-fee')).toContainText('攤位費用：');
  await expect(row.locator('.home-recent-dates strong')).toContainText('12/11');
  await expect(row.locator('h3')).toHaveCSS('font-size','18px');
  await expect(row.locator('.home-recent-info')).toHaveCSS('display','grid');
  const geometry=await row.evaluate(el=>{
   const b=s=>{const r=el.querySelector(s).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
   const badge=getComputedStyle(el.querySelector('.new-collection-badge'));
   const lum=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
   const a=lum(badge.color),z=lum(badge.backgroundColor);
   return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,link:b('.home-recent-link'),favorite:b('[data-fav]'),identity:b('.home-recent-identity'),facts:b('.home-recent-facts'),state:b('.home-recent-state'),badgeContrast:(Math.max(a,z)+.05)/(Math.min(a,z)+.05)};
  });
  expect(geometry.scrollWidth).toBeLessThanOrEqual(width);expect(geometry.favorite.width).toBeGreaterThanOrEqual(44);expect(geometry.favorite.height).toBeGreaterThanOrEqual(44);
  expect(geometry.link.right).toBeLessThanOrEqual(geometry.favorite.left);
  expect(geometry.badgeContrast).toBeGreaterThanOrEqual(4.5);
  if(width>=900){expect(geometry.identity.right).toBeLessThan(geometry.facts.left);expect(geometry.facts.right).toBeLessThan(geometry.state.left)}
  else {expect(geometry.identity.bottom).toBeLessThanOrEqual(geometry.facts.top);expect(geometry.facts.bottom).toBeLessThanOrEqual(geometry.state.top)}
  // Move focus via keyboard rather than relying on pointer focus heuristics.
  await fav.focus();await page.keyboard.press('Shift+Tab');await expect(link).toBeFocused();
  await expect(link).toHaveCSS('outline-style','solid');await expect(link).toHaveCSS('outline-width','3px');await expect(row).toHaveCSS('outline-style','none');
  await link.scrollIntoViewIfNeeded();
  await info.attach('market_card_refinement_'+width,{body:await page.screenshot(),contentType:'image/png'});
  await info.attach('market_card_geometry_'+width,{body:JSON.stringify(geometry,null,2),contentType:'application/json'});
  await page.keyboard.press('Tab');await expect(fav).toBeFocused();
  await expect(fav).toHaveCSS('outline-style','solid');
  await expect(link).toHaveCSS('outline-style','none');
  await expect(row).toHaveCSS('outline-style','none');
  await page.keyboard.press('Space');await expect(fav).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Space');await expect(fav).toHaveAttribute('aria-pressed','false');
 }
});
