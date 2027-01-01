import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date('2026-12-08T10:00:00+08:00'))});
test('search, filter, detail and persistent favorite',async({page})=>{
 await page.goto('/');await expect(page.getByRole('heading',{level:1})).toContainText('市集日');
 await page.getByRole('searchbox',{name:'搜尋市集'}).fill('台南 趴兔');await page.getByRole('button',{name:'搜尋',exact:true}).click();
 await expect(page.locator('.market')).toHaveCount(1);await expect(page.locator('.market h3')).toContainText('西市趴兔');
 await page.getByRole('button',{name:/加入收藏/}).click();await expect(page.getByRole('button',{name:/取消收藏/})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('link',{name:'查看詳情'}).click();await expect(page.getByRole('heading',{level:1})).toContainText('西市趴兔');
 await expect(page.getByRole('heading',{name:'營業場次'})).toBeVisible();await expect(page.locator('.session')).toHaveCount(10);
 await expect(page.getByRole('link',{name:'前往報名（Google 表單） ↗'})).toHaveAttribute('href','https://forms.gle/eU9mVP9rWDjdoa1W6');
 await page.goto('/favorites');await expect(page.locator('.saved-card')).toHaveCount(1);await page.reload();await expect(page.locator('.saved-card')).toHaveCount(1);
});
test('actual session date, active filters and calendar',async({page})=>{
 await page.goto('/markets?status=all&from=2027-01-05&to=2027-01-05&q='+encodeURIComponent('西市趴兔'));
 await expect(page.getByText('0 個市集・共 0 個營業日')).toBeVisible();await expect(page.getByLabel('已套用篩選')).toBeVisible();
 await page.goto('/calendar?region=south');await expect(page.getByRole('heading',{level:1})).toContainText('行事曆');
 await page.getByRole('button',{name:'報名截止',exact:true}).click();await expect(page.getByRole('button',{name:'報名截止',exact:true})).toHaveClass(/primary/);
 await page.getByRole('button',{name:'週曆',exact:true}).click();await expect(page.locator('.calendar button.day')).toHaveCount(7);
});
test('unknown fee and midnight source semantics',async({page})=>{
 await page.goto('/markets/circle-feast-on-wheels-20261231');await expect(page.getByText('15:00–次日 01:00')).toBeVisible();
 await expect(page.getByText('登入後查看',{exact:true}).first()).toBeVisible();
});
test('data failure shows retry and recovers',async({page})=>{
 await page.route('**/data/markets.json',r=>r.abort());await page.goto('/markets');await expect(page.getByRole('heading',{name:'無法載入資料'})).toBeVisible();await page.unroute('**/data/markets.json');await page.getByRole('button',{name:'重試'}).click();await expect(page.locator('.market').first()).toBeVisible();
});
test('responsive layouts do not overflow',async({page},info)=>{
 test.setTimeout(120000);for(const width of [320,375,390,430,768,1024,1440]){await page.setViewportSize({width,height:850});for(const url of ['/','/markets?region=south','/markets/patwo-tainan-luck-too-2027','/calendar','/favorites','/about','/feedback']){await page.goto(url);await expect(page.locator('main')).toHaveAttribute('aria-busy','false');expect(await page.evaluate(()=>document.documentElement.scrollWidth),url+' '+width).toBeLessThanOrEqual(width);if([390,1440].includes(width))await info.attach('preview-'+width+'-'+url.replace(/[^a-z0-9]/gi,'_'),{body:await page.screenshot({fullPage:true}),contentType:'image/png'})}}
});

test('v0.4 home order, date switch, first-screen controls and eligibility links',async({page})=>{
 await page.setViewportSize({width:390,height:700});await page.goto('/');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const order=await page.locator('.home-v04 > section').evaluateAll(nodes=>nodes.map(x=>x.id||'hero'));
 expect(order).toEqual(['hero','home-urgent','home-regions','home-recent','home-eligible','home-snapshot']);
 const search=page.getByRole('searchbox',{name:'搜尋市集'});expect((await search.boundingBox()).y+(await search.boundingBox()).height).toBeLessThan(630);
 await expect(page.locator('.home-quick a')).toHaveCount(4);
 await expect(page.locator('.home-urgent-card')).not.toHaveCount(0);
 await expect(page.locator('#home-urgent .market')).toHaveCount(3);
 await page.getByRole('button',{name:'下週末',exact:true}).click();
 await expect(page.locator('[data-home-period="nextweekend"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.home-range')).toContainText('12/19');
 await page.getByRole('button',{name:'未來 30 天',exact:true}).click();
 await expect(page.locator('.home-range')).toContainText('2027/01/06');
 await expect(page.getByRole('link',{name:'查看此期間全部市集'})).toHaveAttribute('href',/from=2026-12-08&to=2027-01-06/);
 const urgent=await page.locator('#home-urgent [data-fav]').evaluateAll(nodes=>nodes.map(x=>x.dataset.fav));
 const recent=await page.locator('#home-recent [data-fav]').evaluateAll(nodes=>nodes.map(x=>x.dataset.fav));
 expect(recent.every(id=>!urgent.includes(id))).toBeTruthy();
 const recentRow=page.locator('#home-recent .home-recent-row').first();
 await expect(recentRow.locator('.home-recent-place')).not.toBeEmpty();
 await expect(recentRow.locator('.home-recent-fee')).toContainText('攤位費用：');
 await expect(recentRow.locator('.home-recent-info h3')).toHaveCSS('font-size','18px');
 for(const link of await page.locator('.home-v04 .section-head > a').all()){
  const box=await link.boundingBox();expect(box?.height??0).toBeGreaterThanOrEqual(44);
 }
 await expect(page.locator('.home-quick a').first()).toHaveCSS('white-space','normal');
 await expect(page.locator('.home-urgent-card h3').first()).toHaveCSS('font-size','18px');
 await expect(page.locator('.home-card-facts strong').first()).toHaveCSS('font-size','14px');
 await expect(page.locator('.home-card-facts small').first()).toHaveCSS('font-size','12px');
 expect(await page.locator('.home-card-facts small').first().evaluate(el=>parseFloat(getComputedStyle(el).lineHeight)/parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(1.6,4);
 await expect(page.locator('.home-snapshot .snapshot-note')).toHaveCSS('font-size','12px');
 await expect(page.locator('.home-snapshot .coverage-note')).toHaveCSS('font-size','12px');

 await expect(page.locator('#home-eligible .chip').first()).toHaveAttribute('href',/eligible=/);
 await expect(page.getByRole('heading',{name:'最新收錄與異動'})).toHaveCount(0);
});

test('market directory filter draft, cancel, result count and compact list',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/markets');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const before=page.url();await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 await dialog.locator('[data-geo-region="south"]').check();
 await expect(dialog.getByRole('button',{name:/套用篩選.*個市集/})).toBeVisible();
 await dialog.getByRole('button',{name:'關閉篩選'}).click();
 await expect(dialog).not.toBeVisible();expect(page.url()).toBe(before);
 await page.getByRole('button',{name:/篩選條件/}).click();
 await expect(dialog.locator('[data-geo-region="south"]')).not.toBeChecked();
 await dialog.locator('[data-geo-region="south"]').check();
 await dialog.getByRole('button',{name:'下週末',exact:true}).click();
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(dialog).not.toBeVisible();expect(new URL(page.url()).searchParams.getAll('city')).toEqual(['嘉義市','嘉義縣','台南市','高雄市','屏東縣']);expect(page.url()).toContain('from=2026-12-19');
 await expect(page.getByLabel('已套用篩選')).toBeVisible();
 await page.getByRole('link',{name:'列表',exact:true}).click();
 expect(page.url()).toContain('view=list');expect(new URL(page.url()).searchParams.getAll('city')).toEqual(['嘉義市','嘉義縣','台南市','高雄市','屏東縣']);
 await expect(page.locator('.market-view-switch [aria-current]')).toHaveText('列表');
});
test('market directory budget input is required only in custom mode',async({page})=>{
 await page.goto('/markets');await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.getByRole('dialog'),budget=dialog.getByRole('spinbutton',{name:'自訂每日預算上限（NT$）'});
 await expect(budget).toBeDisabled();
 await dialog.getByLabel('攤費條件').selectOption('budget');
 await expect(budget).toBeEnabled();await expect(budget).toHaveAttribute('required','');
 await budget.fill('0');await expect(budget).toHaveValue('0');
 expect(await budget.evaluate(el=>el.form.checkValidity())).toBe(true);
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(dialog).not.toBeVisible();
 await expect(page).toHaveURL(/fee=budget/);await expect(page).toHaveURL(/max=0/);
});
test('task-first filters open the relevant group and keep county choices behind disclosure',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/markets');
 const dialog=page.locator('#market-filter-dialog'),more=dialog.locator('.filter-more');
 await page.locator('.market-condition').filter({hasText:'地點'}).click();
 await expect(dialog).toBeVisible();await expect(more).not.toHaveAttribute('open','');await expect(dialog.locator('.geo-county-details')).not.toHaveAttribute('open','');
 await dialog.locator('[data-geo-region="south"]').check();
 await expect(dialog.locator('[data-geo-count]')).toHaveText('已選擇 5 / 22 個縣市');await expect(dialog.locator('#draft-result-count')).toContainText('個市集');
 await dialog.locator('.geo-county-details summary').click();
 await dialog.locator('[data-geo-search]').fill('台南');
 await expect(dialog.locator('.geo-city:visible')).toHaveCount(1);await expect(dialog.locator('.geo-city:visible')).toContainText('台南市');
 await dialog.locator('[data-filter-close]').click();
 await page.locator('.market-condition').filter({hasText:'類型'}).click();
 await expect(more).toHaveAttribute('open','');await expect(dialog.locator('[data-filter-section="type"]')).toBeVisible();
});
test('published fee filter keeps published fees in every unit',async({page})=>{
 await page.goto('/markets');await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.locator('#market-filter-dialog');
 await dialog.locator('[data-filter-section="fee"]').getByLabel('攤費條件').selectOption('published');
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(page).toHaveURL(/fee=published/);
 await expect(page.locator('#market-result-count')).toContainText('13 個市集');
 await expect(page.locator('[data-fav="newactive-taipei-yang-2027"]')).toBeVisible();
 await page.locator('#more').click();
 await expect(page.locator('[data-fav="sukilane-taipei-spring-2027"]')).toBeVisible();
});

test('v0.6 detail decision order and persistent official action',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/markets/circle-feast-on-wheels-20261231');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('.detail-decision > div')).toHaveCount(4);
 const eligibilityLink=page.locator('.detail-decision a[href="#detail-eligibility"]');
 await expect(eligibilityLink).toBeVisible();
 const target=await eligibilityLink.boundingBox();expect(target?.height??0).toBeGreaterThanOrEqual(44);
 await expect(page.locator('.detail-decision span').first()).toHaveCSS('font-size','13px');
 await expect(page.locator('.detail-decision')).toHaveCSS('font-variant-numeric','tabular-nums');
 const order=await page.locator('.detail-content > section').evaluateAll(nodes=>nodes.map(x=>x.id));
 expect(order).toEqual(['detail-eligibility','detail-fees','detail-sessions','detail-location','detail-sources']);
 await expect(page.locator('.detail-session')).toHaveCount(4);
 await expect(page.getByText('15:00–次日 01:00',{exact:true})).toBeVisible();
 await page.locator('.detail-jump').getByRole('link',{name:'資料來源',exact:true}).click();
 await expect(page.locator('.detail-action-panel')).toBeInViewport();
 await expect(page.getByRole('link',{name:'前往報名 ↗',exact:true})).toHaveAttribute('href','https://circle-market.com/join');
 await page.getByRole('button',{name:/加入收藏/}).click();
 await expect(page.getByRole('button',{name:/取消收藏/})).toHaveAttribute('aria-pressed','true');
});
test('ended event is removed from public results and has no application action',async({page})=>{
 await page.clock.setFixedTime(new Date('2027-03-01T10:00:00+08:00'));
 await page.goto('/markets/circle-market-20261211');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('.detail-action-buttons').getByRole('link',{name:'前往報名 ↗'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'目前無法取得此市集資訊'})).toBeVisible();
 await expect(page.locator('main .empty')).not.toContainText('報名期限過期');
 await page.goto('/markets?status=all&from=2026-12-11&to=2026-12-11');
 await expect(page.getByText('0 個市集・共 0 個營業日')).toBeVisible();
});

test('v0.7 calendar navigation, exact sessions, saved-only and restored URL',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/calendar?status=all&calDate=2026-12-31');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('[data-date="2026-12-31"]')).toHaveAttribute('aria-pressed','true');
 const row=page.locator('.cal-entry').filter({has:page.locator('a[href="/markets/circle-feast-on-wheels-20261231"]')});
 await expect(row.getByText('15:00–次日 01:00',{exact:true})).toBeVisible();
 await row.getByRole('button',{name:/加入收藏/}).click();
 await expect(page.locator('[data-date="2026-12-31"] .cal-saved-marker')).toBeVisible();
 await page.getByRole('button',{name:/只看收藏/}).click();
 await expect(page.locator('#cal-agenda .cal-entry')).toHaveCount(1);
 await page.getByRole('button',{name:'報名截止',exact:true}).click();
 await page.locator('[data-date="2026-12-30"]').click();
 await expect(page.locator('#cal-agenda .cal-entry')).toHaveCount(1);
 await expect(page.locator('#cal-agenda')).toContainText('23:59 截止');
 await page.getByRole('button',{name:'週曆',exact:true}).click();
 await expect(page.locator('.cal-grid button.day')).toHaveCount(7);
 await page.reload();
 await expect(page.locator('[data-caltype="deadline"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-calmode="week"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-cal-saved]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('[data-date="2026-12-30"]')).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'下一期'}).click();
 await expect(page.locator('[data-date="2027-01-06"]')).toHaveAttribute('aria-pressed','true');
});
test('v0.7 calendar filter uses draft and keeps mode',async({page})=>{
 await page.goto('/calendar?calDate=2026-12-08&calMode=week&calType=deadline');
 await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.getByRole('dialog');await dialog.locator('[data-geo-region="south"]').check();
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(dialog).not.toBeVisible();
 expect(new URL(page.url()).searchParams.getAll('city')).toEqual(['嘉義市','嘉義縣','台南市','高雄市','屏東縣']);expect(page.url()).toContain('calMode=week');expect(page.url()).toContain('calType=deadline');
 await expect(page.locator('[data-caltype="deadline"]')).toHaveAttribute('aria-pressed','true');
});
test('busy calendar days show four entries first and disclose the complete list',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-08T10:00:00+08:00'));
 await page.route('**/data/markets.json',async route=>{
  const response=await route.fetch(),snapshot=await response.json(),base=structuredClone(snapshot.events.find(e=>e.application.status==='open'));
  snapshot.events=Array.from({length:8},(_,i)=>{const date='2026-12-19',id='calendar-busy-'+i;return {...base,id,name:'行事曆擁擠日測試 '+(i+1),startsOn:date,endsOn:date,sessions:[{...base.sessions[0],id:id+'-session',date,startTime:'12:00',endTime:'18:00',endDayOffset:0,applicationDeadlineAt:null}],application:{...base.application,status:'open',checkedOn:'2026-12-07',deadlineType:'date',deadlineDate:'2026-12-15',deadlineAt:null,waitlistFrom:null}}});
  await route.fulfill({json:snapshot});
 });
 await page.goto('/calendar?status=all&hideExpired=0&calDate=2026-12-19');await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const list=page.locator('#cal-agenda>.cal-day-list');await expect(list.locator(':scope > .cal-entry')).toHaveCount(4);await expect(list.locator('.cal-entry')).toHaveCount(8);
 const more=list.locator('.cal-more-list');await expect(more).not.toHaveAttribute('open','');await expect(more.locator('summary')).toHaveText('顯示其餘 4 個市集（共 8 個）');
 await more.locator('summary').click();await expect(more).toHaveAttribute('open','');await expect(list.locator('.cal-entry:visible')).toHaveCount(8);
});

test('v0.8 structured planning persists, filters, and cancellation preserves records',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('test:v08')){localStorage.setItem('market-days:favorites',JSON.stringify(['circle-market-20261211','missing-id']));localStorage.setItem('test:v08','1')}});
 await page.goto('/favorites');await expect(page.locator('.saved-card')).toHaveCount(2);
 const card=page.locator('.saved-card').filter({has:page.locator('a[href="/markets/circle-market-20261211"]')});
 await card.getByRole('button',{name:'編輯出攤紀錄'}).click();const dialog=page.getByRole('dialog');
 await dialog.getByLabel('我的出攤進度').selectOption('applied');
 await dialog.getByLabel('收藏分類').selectOption('priority');
 await expect(dialog.locator('textarea')).toHaveCount(0);
 await dialog.getByRole('button',{name:'儲存紀錄'}).click();
 await expect(dialog).not.toBeVisible();await expect(card).toContainText('優先考慮');expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:planning:v1')))).toEqual([['circle-market-20261211',{stage:'applied',group:'priority'}]]);expect(page.url()).not.toContain('note=');await page.reload();await expect(card).toContainText('優先考慮');await expect(card.locator('.saved-stage')).toHaveText('我的進度：已報名');
 await page.locator('[data-saved-filter="applied"]').click();await expect(page.locator('.saved-card')).toHaveCount(1);
 await card.getByRole('button',{name:'編輯出攤紀錄'}).click();await dialog.getByLabel('收藏分類').selectOption('later');await dialog.getByRole('button',{name:'取消',exact:true}).click();
 await expect(card).toContainText('優先考慮');
 page.once('dialog',d=>d.dismiss());await card.getByRole('button',{name:/取消收藏/}).click();await expect(card).toBeVisible();
 page.once('dialog',d=>d.accept());await card.getByRole('button',{name:/取消收藏/}).click();await expect(card).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:planning:v1')))).toEqual([]);
 await page.getByRole('button',{name:'清除篩選'}).click();await expect(page.locator('.saved-card')).toContainText('missing-id');
 await expect(page.getByRole('link',{name:/收藏行事曆/})).toHaveAttribute('href','/calendar?calSaved=1&status=all&calAnnounced=1');
});

test('v0.9 detail returns to originating calendar and retains date',async({page})=>{
 await page.goto('/calendar?status=all&calDate=2026-12-31&calMode=week');
 const url=page.url();await page.locator('.cal-entry a[href="/markets/circle-feast-on-wheels-20261231"]').click();
 await expect(page.getByRole('link',{name:/返回行事曆/})).toHaveAttribute('href','/calendar?status=all&calDate=2026-12-31&calMode=week');
 await page.getByRole('link',{name:/返回行事曆/}).click();expect(page.url()).toBe(url);
 await expect(page.locator('[data-date="2026-12-31"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.cal-entry a[href="/markets/circle-feast-on-wheels-20261231"]')).toBeFocused();
});
test('v0.9 filter validation prevents reversed dates',async({page})=>{
 await page.goto('/markets');await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.getByRole('dialog');
 await dialog.locator('[name=from]').fill('2027-01-15');await dialog.locator('[name=to]').fill('2027-01-01');
 await expect(dialog.locator('#draft-error')).toContainText('結束日期不能早於開始日期');
 await dialog.getByRole('button',{name:/套用篩選/}).click();await expect(dialog).toBeVisible();
 await dialog.locator('[name=to]').fill('2027-01-20');await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(dialog).not.toBeVisible();expect(page.url()).toContain('to=2027-01-20');
});
test('v0.9 malformed cached snapshot produces recoverable error',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('market-days:last-static-snapshot',JSON.stringify({schemaVersion:'1.0.0',events:[{}]})));
 await page.route('**/data/markets.json',r=>r.abort());await page.goto('/markets');
 await expect(page.getByRole('heading',{name:'無法載入資料'})).toBeVisible();
 await page.unroute('**/data/markets.json');await page.getByRole('button',{name:'重試'}).click();await expect(page.locator('.listing-card').first()).toBeVisible();
});

test('v1.3 stale recruitment remains visible, default all and hide-expired is applied',async({page})=>{
 await page.clock.setFixedTime(new Date('2026-12-17T10:00:00+08:00'));
 await page.goto('/?hideExpired=0');
 await expect(page.locator('#home-recent .home-recent-row').first()).toBeVisible();
 const toggle=page.getByRole('button',{name:'隱藏報名已過期'});
 await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','true');await expect(page).toHaveURL(/hideExpired=1/);
 await page.goto('/markets?status=all');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('.market').first()).toBeVisible();
 await page.getByRole('button',{name:/篩選條件/}).click();
 const dialog=page.locator('#market-filter-dialog');await dialog.locator('.filter-more>summary').click();
 await dialog.getByRole('checkbox',{name:'隱藏報名已過期'}).check();
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(page).toHaveURL(/hideExpired=1/);
 await expect(page.getByLabel('已套用篩選')).toHaveCount(0); // hideExpired is a filter toggle, not a chip (UX round 2)
});

test('v1.3 explicit expired and unknown deadline labels are visible and mixed sessions survive filtering',async({page},info)=>{
 const now=new Date('2026-12-17T10:00:00+08:00');await page.clock.setFixedTime(now);
 await page.route('**/data/markets.json',async route=>{
  const response=await route.fetch(),snapshot=await response.json(),base=snapshot.events[0];
  const clone=(id,name,dates,deadline)=>({...structuredClone(base),id,name,startsOn:dates[0],endsOn:dates.at(-1),application:{...base.application,status:'unverified',checkedOn:null,evidence:null,deadlineType:'per_session',deadlineDate:null,deadlineAt:null,waitlistFrom:null},sessions:dates.map((date,i)=>({...base.sessions[0],id:id+':'+i,date,startTime:'12:00',endTime:'18:00',endDayOffset:0,availability:'not_reported',applicationDeadlineAt:deadline[i]}))});
  snapshot.events=[clone('test-expired','測試已過期',['2026-12-19'],['2026-12-01T12:00:00+08:00']),clone('test-unknown','測試未知期限',['2026-12-19'],[null]),clone('test-mixed','測試混合期限',['2026-12-19','2026-12-20'],['2026-12-01T12:00:00+08:00',null])];
  await route.fulfill({json:snapshot});
 });
 await page.goto('/markets?status=all');
 const expired=page.locator('.market').filter({hasText:'測試已過期'}),unknown=page.locator('.market').filter({hasText:'測試未知期限'}),mixed=page.locator('.market').filter({hasText:'測試混合期限'});
 await expect(expired.locator('.status')).toHaveText('報名已過期');await expect(unknown.locator('.status')).toHaveText('待確認');await expect(unknown.locator('.listing-facts')).toContainText('各場次獨立，請查看詳情');
 await expect(expired.getByRole('link',{name:/前往報名/})).toHaveCount(0);
 await expect(mixed.locator('.listing-facts small')).toContainText(['攤位費用','活動最近可報名場次截止']);
 await page.goto('/markets?hideExpired=1');await expect(expired).toHaveCount(0);await expect(unknown).toHaveCount(1);await expect(mixed).toHaveCount(1);await expect(mixed.locator('.listing-session')).toContainText('12/20');await expect(mixed.locator('.listing-session')).not.toContainText('12/19');
 await page.setViewportSize({width:390,height:850});
 await page.goto('/?hideExpired=0');await expect(page.locator('#home-recent')).toContainText('報名已過期');await expect(page.locator('#home-recent')).toContainText('未確認報名截止日期');
 await expect(page.locator('#home-snapshot .stat')).toHaveCount(3);
 await expect(page.locator('#home-snapshot .stat small')).toHaveText(['有效招募（推算）','符合條件營業日','涵蓋縣市']);
 const operatingDays=page.locator('#home-snapshot .stat').nth(1).locator('strong');
 const visibleDays=await operatingDays.innerText();
 const regionTotal=page.locator('#home-regions .region').last().locator('strong');
 const recentRange=page.locator('#home-recent .home-range');
 await expect(regionTotal).toContainText('3 個市集');await expect(recentRange).toContainText('3 個市集');
 await info.attach('batch01_p2_01_fixture_off',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 const toggle=page.getByRole('button',{name:'隱藏報名已過期'});
 await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','true');
 await expect(operatingDays).not.toHaveText(visibleDays);
 await expect(regionTotal).toContainText('2 個市集');await expect(recentRange).toContainText('2 個市集');
 await expect(page.locator('#home-recent')).not.toContainText('測試已過期');
 await expect(page.locator('#home-recent')).toContainText('測試未知期限');await expect(page.locator('#home-recent')).toContainText('測試混合期限');
 await expect(page.locator('#home-recent')).toContainText('未確認報名截止日期');
 await info.attach('batch01_p2_01_fixture_on',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await toggle.click();await expect(toggle).toHaveAttribute('aria-pressed','false');
 await expect(operatingDays).toHaveText(visibleDays);
 await expect(regionTotal).toContainText('3 個市集');await expect(recentRange).toContainText('3 個市集');
 await page.goto('/calendar?calDate=2026-12-19&hideExpired=1');await expect(page.locator('#cal-agenda')).toContainText('測試未知期限');await expect(page.locator('#cal-agenda')).not.toContainText('測試已過期');await expect(page.locator('#cal-agenda')).not.toContainText('測試混合期限');
 await page.goto('/calendar?calDate=2026-12-19&calMode=month&calType=event&hideExpired=0');await expect(page.locator('.cal-stats strong').first()).toHaveText('3');
 await page.goto('/calendar?calDate=2026-12-19&calMode=month&calType=deadline&hideExpired=0');await expect(page.locator('.cal-undated')).toContainText('另有 2 個市集');
 // Local fixture server has no generated pages for intercepted IDs. Mirror the existing Vercel detail rewrite only in this test.
 await page.route(/\/markets\/test-(expired|mixed)$/,async route=>{const response=await route.fetch({url:new URL('/market-detail.html',route.request().url()).href});expect(response.status()).toBe(200);await route.fulfill({response})});
 await page.goto('/markets/test-expired');await expect(page.locator('.detail-cover-top .status').first()).toHaveText('報名已過期');
 await expect(page.locator('.detail-action-note')).toContainText('報名已過期');
 await expect(page.locator('#detail-sources .detail-facts>div').filter({hasText:'本站推算狀態'}).locator('dd')).toHaveText('報名已過期');
 await expect(page.locator('.detail-action-panel').getByRole('link',{name:'前往報名 ↗',exact:true})).toHaveCount(0);
 await page.goto('/markets/test-mixed');await expect(page.locator('.detail-cover-top .status').first()).toHaveText('待確認');
 await expect(page.locator('.detail-session')).toHaveCount(2);
 await expect(page.locator('.detail-session .detail-state').first()).toHaveText('報名已過期');
 await expect(page.locator('.detail-session .detail-state').last()).toHaveText('待確認');
});

test('batch01 P2-02 sort label stays on one line and control fits',async({page},info)=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:850});await page.goto('/markets');
  await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
  const label=page.locator('.market-sort > span'),select=page.getByRole('combobox',{name:'排序',exact:true});
  await expect(label).toBeVisible();await expect(label).toHaveText('排序');await expect(label).toHaveCSS('white-space','nowrap');
  const lines=await label.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return new Set([...range.getClientRects()].map(r=>r.top)).size});
  expect(lines).toBe(1);
  const bounds=await select.boundingBox();expect(bounds?.width??0).toBeGreaterThan(60);expect(bounds?.height??0).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await select.selectOption('deadline');await expect(select).toHaveValue('deadline');await expect(page).toHaveURL(/sort=deadline/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await select.focus();
  const clearance=await label.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);const text=range.getBoundingClientRect(),label=el.getBoundingClientRect(),select=el.parentElement.querySelector('select'),box=select.getBoundingClientRect(),style=getComputedStyle(select);return {textWidth:text.width,labelWidth:label.width,textRight:text.right,labelRight:label.right,selectLeft:box.left,gap:box.left-text.right,outlineWidth:parseFloat(style.outlineWidth),outlineOffset:parseFloat(style.outlineOffset)}});
  expect(clearance.textRight).toBeLessThanOrEqual(clearance.labelRight+0.5);
  expect(clearance.gap).toBeGreaterThanOrEqual(4);
  expect(clearance.gap).toBeGreaterThanOrEqual(Math.max(0,clearance.outlineWidth+clearance.outlineOffset));
  await info.attach('batch02_b02_04_geometry_'+width,{body:JSON.stringify(clearance,null,2),contentType:'application/json'});
  await info.attach('batch02_b02_04_focused_'+width,{body:await page.screenshot(),contentType:'image/png'});
  await info.attach('batch01_p2_02_fixture_'+width,{body:await page.screenshot(),contentType:'image/png'});
 }
});

test('phase 3 directory retains keyboard focus and clear keeps sort and view',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/markets?region=south&sort=deadline&view=list');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const sort=page.getByRole('combobox',{name:'排序',exact:true});
 await sort.selectOption('checked');await expect(sort).toBeFocused();await expect(sort).toHaveValue('checked');
 const region=page.locator('[data-remove-key="region"]');await expect(region).toBeVisible();
 await expect(page.getByRole('link',{name:'全部清除'})).toHaveAttribute('href','/markets?sort=checked&view=list');
 await region.focus();await region.press('Enter');
 await expect(page.locator('.market-filter-open')).toBeFocused();await expect(page).not.toHaveURL(/region=/);await expect(page).toHaveURL(/sort=checked/);await expect(page).toHaveURL(/view=list/);
 const search=page.getByRole('searchbox',{name:'搜尋市集'});
 await search.fill('不存在的測試關鍵字 123456789');await search.press('Enter');
 await expect(page.locator('#market-result-count')).toBeFocused();await expect(page.locator('#market-result-count')).toHaveText('0 個市集・共 0 個營業日');
 await expect(page.getByRole('button',{name:'調整篩選'})).toBeVisible();
 await page.getByRole('link',{name:'清除條件',exact:true}).click();
 await expect(page).toHaveURL(/sort=checked/);await expect(page).toHaveURL(/view=list/);await expect(page.locator('.listing-card').first()).toBeVisible();
 const count=await page.locator('.listing-card').count();
 await expect(page.getByRole('button',{name:/載入更多/})).toBeVisible();
 await page.getByRole('button',{name:/載入更多/}).press('Enter');
 await expect(page.locator('.listing-card').nth(count).locator('h3 a')).toBeFocused();
});
test('phase 3 task-first directory uses one status selector and compact decision cards',async({page},info)=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:850});await page.goto('/markets');
  await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
  const status=page.getByRole('combobox',{name:'招募狀態',exact:true});await expect(status).toHaveValue('all');expect(await status.locator('option').count()).toBe(7);
  await expect(status.locator('option').first()).toHaveText('目前可看（35）');
  const conditions=page.locator('.market-condition');await expect(conditions).toHaveCount(4);
  for(const button of await conditions.all()){const box=await button.boundingBox();expect(box?.height??0).toBeGreaterThanOrEqual(44)}
  const card=page.locator('.listing-card').first();await expect(card.locator('.listing-session strong')).toHaveCSS('font-size','16px');
  await expect(card.locator('.listing-session small')).toHaveCSS('font-size','12px');
  await expect(card.locator('.listing-facts>div')).toHaveCount(3);await expect(card.locator('.listing-facts')).toHaveCSS('font-variant-numeric','tabular-nums');
  await expect(card.locator('details')).toHaveCount(0);await expect(card.locator('[data-share]')).toHaveCount(0);
  if(width===390){expect((await card.boundingBox()).y).toBeLessThan(700);expect((await card.boundingBox()).height).toBeLessThanOrEqual(340)}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await info.attach('uiux_simplified_directory_'+width,{body:await page.screenshot(),contentType:'image/png'});
 }
});

test('phase 4 detail facts and section focus fit narrow and wide layouts',async({page},info)=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:850});await page.goto('/markets/circle-feast-on-wheels-20261231');
  await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
  const eligibility=page.locator('.detail-decision a[href="#detail-eligibility"]');
  await expect(eligibility).toHaveCSS('font-size','13px');expect((await eligibility.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.detail-session-info p').first()).toHaveCSS('font-size','12px');
  await expect(page.locator('.detail-session-top strong').first()).toHaveCSS('font-size','15px');
  await expect(page.locator('.detail-state').first()).toHaveCSS('font-size','12px');
  await eligibility.focus();await eligibility.press('Enter');
  await expect(page.locator('#detail-eligibility')).toBeFocused();
  await expect(page.locator('#detail-eligibility')).toHaveAttribute('aria-labelledby','detail-eligibility-title');
  if(width===390)expect(await page.locator('#detail-eligibility').evaluate(el=>el.getBoundingClientRect().top)).toBeLessThan(844);
  await page.locator('.detail-jump a[href="#detail-sources"]').click();
  await expect(page.locator('#detail-sources')).toBeFocused();
  for(const a of await page.locator('#detail-sources .source-list a').all()){expect((await a.boundingBox()).height).toBeGreaterThanOrEqual(44)}
  await expect(page.getByRole('link',{name:'前往報名 ↗',exact:true})).toHaveAttribute('href','https://circle-market.com/join');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await info.attach('batch02_phase4_fixture_'+width,{body:await page.screenshot(),contentType:'image/png'});
 }
});
test('phase 4 explicit detail return retains listing query and loaded card focus',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/markets?sort=checked&view=list');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const url=page.url();const initial=await page.locator('.listing-card').count();
 await page.getByRole('button',{name:/載入更多/}).click();
 const link=page.locator('.listing-card').nth(initial).locator('h3 a');await expect(link).toBeVisible();
 const href=await link.getAttribute('href');const count=await page.locator('.listing-card').count();
 await link.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 const beforeScroll=await page.evaluate(()=>scrollY);
 await link.click();await expect(page.locator('.detail-back')).toHaveAttribute('href','/markets?sort=checked&view=list');
 await page.locator('.detail-back').click();await expect(page).toHaveURL(url);
 await expect(page.locator('.listing-card')).toHaveCount(count);
 await expect(page.locator('.listing-card h3 a[href="'+href+'"]')).toBeFocused();
 const recorded=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('market:detailReturn')).scroll);
 const afterScroll=await page.evaluate(()=>scrollY);
 expect(Math.abs(beforeScroll-recorded)).toBeLessThanOrEqual(2);expect(Math.abs(recorded-afterScroll)).toBeLessThanOrEqual(2);
 console.log('DIR-03 scroll '+JSON.stringify({browser:page.context().browser()?.browserType().name(),beforeScroll,recorded,afterScroll}));
});
test('phase 4 home return retains recent period and originating link focus',async({page})=>{
 await page.setViewportSize({width:390,height:740});await page.goto('/');
 await page.getByRole('button',{name:'未來 30 天',exact:true}).click();
 const link=page.locator('#home-recent .home-recent-link').first();await expect(link).toBeVisible();
 const href=await link.getAttribute('href');await link.click();
 await expect(page.locator('.detail-back')).toHaveAttribute('href','/');
 await page.locator('.detail-back').click();
 await expect(page.locator('[data-home-period="30days"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#home-recent .home-recent-link[href="'+href+'"]')).toBeFocused();
});

test('phase 5 calendar date picker and clearing filters preserve selected calendar view',async({page},info)=>{
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:850});await page.goto('/calendar?region=south&calDate=2026-12-08&calMode=week&calType=deadline');
  await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
  const picker=page.getByLabel('選擇日期',{exact:true});const box=await picker.boundingBox();expect(box.height).toBeGreaterThanOrEqual(44);expect(box.width).toBeGreaterThanOrEqual(44);
  await picker.fill('2026-12-19');await expect(picker).toHaveValue('2026-12-19');await expect(page).toHaveURL(/calDate=2026-12-19/);
  await expect(page.locator('[data-date="2026-12-19"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-calmode="week"]')).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('[data-caltype="deadline"]')).toHaveAttribute('aria-pressed','true');
  await page.getByRole('link',{name:'全部清除',exact:true}).click();await expect(page).not.toHaveURL(/region=/);
  await expect(picker).toHaveValue('2026-12-19');await expect(page.locator('[data-calmode="week"]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('[data-caltype="deadline"]')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const dates=await page.locator('.cal-grid button.day').evaluateAll(nodes=>nodes.map(el=>({date:el.dataset.date,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
  expect(dates.length).toBe(7);
  await info.attach('batch02_calendar_targets_'+width,{body:JSON.stringify({width,dates},null,2),contentType:'application/json'});
  await info.attach('batch02_calendar_'+width,{body:await page.screenshot(),contentType:'image/png'});
 }
});
test('phase 5 private notebook detail return preserves filters and query without URL exposure',async({page},info)=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('test:phase5')){localStorage.setItem('market-days:favorites',JSON.stringify(['circle-market-20261211','missing-id']));localStorage.setItem('market-days:planning:v1',JSON.stringify([['circle-market-20261211',{stage:'applied',group:'priority',note:'私人驗收測試備註'}]]));localStorage.setItem('test:phase5','1')}});
 await page.setViewportSize({width:320,height:850});await page.goto('/favorites');await expect(page.locator('.saved-card')).toHaveCount(2);
 await page.locator('#saved-filter').selectOption('applied');await page.locator('#saved-group').selectOption('priority');await page.locator('#saved-sort').selectOption('name');
 const search=page.getByRole('searchbox',{name:'搜尋收藏'});await search.fill('circle-market-20261211');await search.press('Enter');
 await expect(page.locator('#saved-result-count')).toBeFocused();await expect(page.locator('.saved-card')).toHaveCount(1);
 await expect(page.locator('.saved-stage')).toHaveText('我的進度：已報名');await expect(page.locator('.saved-state-label')).toHaveText('公開招募狀態');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
 await info.attach('batch02_saved_320',{body:await page.screenshot(),contentType:'image/png'});
 const link=page.locator('.saved-card h3 a');await link.click();await expect(page.locator('.detail-back')).toHaveAttribute('href','/favorites');await page.locator('.detail-back').click();
 await expect(page).toHaveURL(/\/favorites$/);await expect(search).toHaveValue('circle-market-20261211');await expect(page.locator('#saved-filter')).toHaveValue('applied');await expect(page.locator('#saved-group')).toHaveValue('priority');await expect(page.locator('#saved-sort')).toHaveValue('name');await expect(link).toBeFocused();
 expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('market:detailReturn')).savedView)).toBeNull();
 await page.getByRole('button',{name:'清除篩選'}).click();await expect(page.locator('#saved-sort')).toHaveValue('name');await expect(page.locator('#saved-result-count')).toBeFocused();await expect(page.locator('.saved-card')).toHaveCount(2);
 await expect(page.locator('.saved-card').filter({hasText:'私人驗收測試備註'})).toHaveCount(0);
});

test('batch02 B02-03 measure month and week calendar targets at four narrow widths',async({page},info)=>{
 test.setTimeout(90000);
 for(const width of [320,375,390,430]){
  await page.setViewportSize({width,height:850});
  for(const mode of ['month','week']){
   await page.goto('/calendar?calDate=2026-12-19&calMode='+mode+'&calType=event');
   await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
   const picker=page.getByLabel('選擇日期',{exact:true}), list=page.locator('[data-calmode="list"]');
   await expect(picker).toBeVisible();await expect(list).toBeVisible();
   const pickerBox=await picker.boundingBox(),listBox=await list.boundingBox();
   expect(pickerBox.width).toBeGreaterThanOrEqual(44);expect(pickerBox.height).toBeGreaterThanOrEqual(44);
   expect(listBox.width).toBeGreaterThanOrEqual(44);expect(listBox.height).toBeGreaterThanOrEqual(44);
   const dates=await page.locator('.cal-grid button.day').evaluateAll(nodes=>nodes.map(el=>({date:el.dataset.date,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height})));
   expect(dates.length).toBe(mode==='month'?31:7);
   const minWidth=Math.min(...dates.map(x=>x.width)),minHeight=Math.min(...dates.map(x=>x.height));
   expect(minHeight).toBeGreaterThanOrEqual(44);
   if(width>=375)expect(minWidth).toBeGreaterThanOrEqual(44);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
   const summary={browser:info.project.name,width,mode,minWidth,minHeight,below44:dates.filter(x=>x.width<44).length,dates,picker:{width:pickerBox.width,height:pickerBox.height},list:{width:listBox.width,height:listBox.height}};
   console.log('B02-03 '+JSON.stringify(summary));
   await info.attach('batch02_b02_03_'+mode+'_'+width,{body:JSON.stringify(summary,null,2),contentType:'application/json'});
   await info.attach('batch02_b02_03_'+mode+'_'+width+'_screen',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
  }
 }
});

test('batch02 supplemental calendar typography, accessible dates and reduced motion',async({page},info)=>{
 await page.setViewportSize({width:390,height:850});await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/calendar?calDate=2026-12-31&calMode=month&calType=event');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const row=page.locator('.cal-entry').first();await expect(row).toBeVisible();
 await expect(row.locator('h3')).toHaveCSS('font-size','18px');
 await expect(row.locator('.cal-row-time').first()).toHaveCSS('font-size','13px');
 await expect(row.locator('.cal-entry-fee')).toHaveCSS('font-size','13px');
 await expect(row.locator('.cal-row-time span').first()).toHaveCSS('font-size','12px');
 expect(await page.locator('.cal-mode-note').first().evaluate(el=>parseFloat(getComputedStyle(el).lineHeight)/parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(1.6,4);
 const date=page.locator('[data-date="2026-12-31"]');await expect(date).toHaveAccessibleName(/2026-12-31，\d+ 個市集/);await expect(date).toHaveAttribute('aria-pressed','true');
 const list=page.locator('[data-calmode="list"]');await list.focus();await expect(list).toHaveCSS('transition-duration','0s');
 await page.keyboard.press('Tab');await expect(page.locator('#cal-date-picker')).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(list).toBeFocused();
 await info.attach('batch02_calendar_typography_reduced_motion',{body:await page.screenshot(),contentType:'image/png'});
});
test('legacy note cleanup is explicit and keeps structured plans',async({page})=>{
 await page.addInitScript(()=>{if(!localStorage.getItem('test:legacy')){localStorage.setItem('market-days:favorites',JSON.stringify(['circle-market-20261211']));localStorage.setItem('market-days:planning:v1',JSON.stringify([['circle-market-20261211',{stage:'applied',group:'priority',note:'legacy-only-private'}]]));localStorage.setItem('test:legacy','1')}});
 await page.goto('/favorites');await expect(page.locator('.saved-card')).toHaveCount(1);await expect(page.locator('main')).not.toContainText('legacy-only-private');
 await expect(page.getByRole('button',{name:'下載舊備註'})).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'下載舊備註'}).click()]);expect(download.suggestedFilename()).toBe('market-days-legacy-notes.json');
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'移除舊備註'}).click();await expect(page.getByRole('button',{name:'移除舊備註'})).toBeVisible();
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'移除舊備註'}).click();await expect(page.getByRole('button',{name:'移除舊備註'})).toHaveCount(0);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:planning:v1')))).toEqual([['circle-market-20261211',{stage:'applied',group:'priority'}]]);
 await expect(page.locator('.saved-card')).toContainText('已報名');
});

test('batch02 R07 computed contrast sample evidence on existing surfaces',async({page},info)=>{
 await page.setViewportSize({width:390,height:850});
 const checks=[
  ['/', [['.home-hero-copy h1','large text'],['.home-card-facts small','normal text'],['.home-snapshot .coverage-note','normal text'],['.home-search .btn','normal text']]],
  ['/markets',[['.market-sort>span','normal text'],['.listing-session strong','normal text'],['.listing-card .status','normal text'],['.listing-facts strong','normal text']]],
  ['/markets/circle-feast-on-wheels-20261231',[['.detail-decision a','normal text'],['.detail-session-info p','normal text'],['.detail-state','normal text']]],
  ['/calendar?calDate=2026-12-31',[['.cal-mode-note','normal text'],['.cal-grid button.day.selected .cal-day-number','normal text'],['.cal-entry-fee','normal text']]],
  ['/favorites',[['.saved-privacy','normal text'],['.saved-result strong','normal text']]]
 ];
 const rows=[];
 for(const [url,samples] of checks){
  await page.goto(url);await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
  for(const [selector,kind] of samples){
   const el=page.locator(selector).first();if(!(await el.count())){rows.push({url,selector,status:'not present'});continue}
   const m=await el.evaluate((el,kind)=>{
    const color=s=>{const n=s.match(/[\d.]+/g)?.map(Number);return n&&n.length>=3?[n[0],n[1],n[2],n[3]??1]:null};
    const blend=(f,b)=>f.slice(0,3).map((n,i)=>n*f[3]+b[i]*(1-f[3]));
    const lum=c=>c.slice(0,3).map(v=>v/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
    const lineage=[];for(let p=el;p;p=p.parentElement)lineage.unshift(p);
    let bg=[255,255,255],complexBackground=false,complexOpacity=false;
    for(const p of lineage){const s=getComputedStyle(p),c=color(s.backgroundColor);if(Number(s.opacity)!==1)complexOpacity=true;if(c){bg=blend(c,bg);if(c[3]===1)complexBackground=false}if(s.backgroundImage!=='none')complexBackground=true}
    const unsupported=complexBackground||complexOpacity;
    const s=getComputedStyle(el),fg=color(s.color);if(!fg||unsupported)return {status:'complex background or color; manual measurement required',color:s.color,background:s.backgroundColor};
    const rendered=blend(fg,bg),a=lum(rendered),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const size=parseFloat(s.fontSize),bold=Number(s.fontWeight)>=700,large=size>=24||(bold&&size>=18.6667),threshold=large?3:4.5;
    return {color:s.color,background:bg.map(x=>Math.round(x)),fontSize:size,fontWeight:s.fontWeight,ratio:Number(ratio.toFixed(3)),threshold,status:ratio>=threshold?'meets sample threshold':'below sample threshold'};
   },kind);
   rows.push({url,selector,kind,...m});
  }
 }
 // Inset sort-select focus indicator: compare its computed outline with the opaque control surface.
 await page.goto('/markets');await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 const sort=page.getByRole('combobox',{name:'排序',exact:true});await sort.focus();
 const focus=await sort.evaluate(el=>{
  const s=getComputedStyle(el),parse=x=>x.match(/[\d.]+/g)?.map(Number),fg=parse(s.outlineColor),bg=parse(s.backgroundColor);
  const lum=c=>c.slice(0,3).map(v=>v/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[0.2126,0.7152,0.0722][i],0);
  if(!fg||!bg||(fg[3]??1)!==1||(bg[3]??1)!==1||s.backgroundImage!=='none'||s.outlineStyle==='none'||parseFloat(s.outlineOffset)>=0)return {status:'manual measurement required',color:s.outlineColor,background:s.backgroundColor};
  const a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);return {color:s.outlineColor,background:s.backgroundColor,ratio:Number(ratio.toFixed(3)),threshold:3,status:ratio>=3?'meets sample threshold':'below sample threshold'};
 });
 rows.push({url:'/markets',selector:'.market-sort select:focus-visible',kind:'non-text focus indicator',...focus});
 // This records specific computed pairs, not a full WCAG audit. Unmeasurable or failing pairs remain visible in the evidence.
 expect(rows.some(x=>Number.isFinite(x.ratio))).toBeTruthy();
 console.log('R07 samples '+JSON.stringify({browser:info.project.name,rows}));
 await info.attach('batch02_r07_computed_text_contrast',{body:JSON.stringify({browser:info.project.name,rows},null,2),contentType:'application/json'});
});

test('Batch 02 FINAL candidate: ordinary deadline and waitlist opportunities stay distinct',async({page},info)=>{
 await page.clock.setFixedTime(new Date('2026-12-18T10:00:00+08:00'));
 await page.setViewportSize({width:390,height:850});
 await page.goto('/markets/g9-chiayi-2027-good-life');
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('.detail-cover-top .status').first()).toHaveText('候補');
 const cutoff=page.locator('.detail-decision>div').filter({hasText:'一般報名截止'});
 await expect(cutoff).toContainText('2026/12/13（時刻未公布）');
 await expect(page.locator('.detail-decision')).toContainText('一般招募 0 個場次・候補 2 個場次（推算）');
 await expect(page.locator('.detail-session-summary')).toContainText('一般招募 0 個場次・候補 2 個場次（推算）');
 await expect(page.locator('.detail-session .detail-state')).toHaveText(['候補','候補']);
 for(const entry of await page.locator('.detail-session-info p').all())await expect(entry).toContainText('一般報名期限：2026/12/13');
 await expect(page.locator('#detail-eligibility')).toContainText('2026-12-14');
 await expect(page.locator('.detail-action-note')).toContainText('是否仍受理請向主辦確認');
 await expect(page.locator('.detail-cover-actions').getByRole('link',{name:'查看候補資訊 ↗',exact:true})).toHaveAttribute('href','https://forms.gle/GX8gqhtdvcXphgw37');
 await expect(page.locator('.detail-action-panel').getByRole('link',{name:'前往報名 ↗',exact:true})).toHaveCount(0);
 await info.attach('batch02_final_waitlist_detail',{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 await page.clock.setFixedTime(new Date('2026-12-08T10:00:00+08:00'));
 await page.reload();
 await expect(page.locator('.detail-cover-top .status').first()).toHaveText('招募中（依查核）');
 await expect(page.locator('.detail-decision')).toContainText('2 個場次依查核仍招募');
 await expect(page.locator('.detail-decision')).not.toContainText('一般報名截止');
 await expect(page.locator('.detail-cover-actions').getByRole('link',{name:'前往報名（Google 表單） ↗',exact:true})).toBeVisible();
});

test('Batch 02 FINAL native confirm safely cancels automatically and respects explicit decisions across home and detail',async({page})=>{
 await page.goto('/');
 const original=page.locator('#home-recent .home-recent-row [data-fav]').first();
 await expect(original).toBeVisible();const id=await original.getAttribute('data-fav');
 const seed=async()=>page.evaluate(id=>{localStorage.setItem('market-days:favorites',JSON.stringify([id]));localStorage.setItem('market-days:planning:v1',JSON.stringify([[id,{stage:'applied',group:'priority',note:'測試限定備註'}]]))},id);
 const retained=async()=>expect(await page.evaluate(id=>({saved:JSON.parse(localStorage.getItem('market-days:favorites')).includes(id),plan:JSON.parse(localStorage.getItem('market-days:planning:v1'))}),id)).toEqual({saved:true,plan:[[id,{stage:'applied',group:'priority',note:'測試限定備註'}]]});
 for(const [url,selector] of [['/','#home-recent [data-fav="'+id+'"]'],['/markets/'+encodeURIComponent(id),'.detail-cover-actions [data-fav="'+id+'"]']]){
  await seed();await page.goto(url);const button=page.locator(selector).first();
  await expect(button).toHaveAttribute('aria-pressed','true');
  // Playwright automatically dismisses an unhandled native dialog. It must not delete private data.
  await button.click();await expect(button).toHaveAttribute('aria-pressed','true');await retained();
  let seen=0;page.once('dialog',async dialog=>{expect(dialog.type()).toBe('confirm');expect(dialog.message()).toContain('舊版備註');seen++;await dialog.dismiss()});
  await button.click();expect(seen).toBe(1);await retained();
  page.once('dialog',async dialog=>{expect(dialog.type()).toBe('confirm');seen++;await dialog.accept()});
  await button.click();expect(seen).toBe(2);await expect(button).toHaveAttribute('aria-pressed','false');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:planning:v1')))).toEqual([[id,{stage:'interested',group:'',note:'測試限定備註'}]]);
 }
});

test('Batch 02 perf candidate keeps initial loading footer outside viewport and preserves real result count',async({page},info)=>{
 await page.setViewportSize({width:1438,height:842});
 let release;const gate=new Promise(resolve=>{release=resolve});
 await page.route('**/data/markets.json',async route=>{await gate;await route.continue()});
 try{
  await page.goto('/markets',{waitUntil:'domcontentloaded'});
  await expect(page.locator('main')).toHaveAttribute('aria-busy','true');
  await expect(page.getByRole('status')).toContainText('正在載入市集資料');
  expect(await page.locator('.footer').evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(841);
  await info.attach('batch02_perf_loading_footer',{body:await page.screenshot(),contentType:'image/png'});
 }finally{release()}
 await expect(page.locator('main')).toHaveAttribute('aria-busy','false');
 await expect(page.locator('#market-result-count')).toBeVisible();
 await page.locator('.market-filter-open').click();
 const dialog=page.locator('#market-filter-dialog');
 await dialog.locator('[data-geo-region="south"]').check();
 const count=await dialog.locator('#draft-result-count').innerText();
 expect(count).toMatch(/（\d+ 個市集）/);
 await dialog.getByRole('button',{name:/套用篩選/}).click();
 await expect(page.locator('#market-result-count')).toHaveText(new RegExp('^'+count.match(/\d+/)[0]+' 個市集・共 \\d+ 個營業日$'));
 await expect(page.locator('.market-filter-open')).toBeFocused();
});

test('legacy-only favorite confirms cancellation and retains downloadable note',async({page})=>{
 const id='circle-market-20261211';await page.addInitScript(id=>{if(!localStorage.getItem('test:legacy-only')){localStorage.setItem('market-days:favorites',JSON.stringify([id]));localStorage.setItem('market-days:planning:v1',JSON.stringify([[id,{note:'legacy-only'}]]));localStorage.setItem('test:legacy-only','1')}},id);
 await page.goto('/favorites');const button=page.locator('.saved-card [data-fav]');
 page.once('dialog',d=>d.dismiss());await button.click();await expect(button).toBeVisible();
 page.once('dialog',d=>d.accept());await button.click();await expect(button).toHaveCount(0);await expect(page.getByRole('button',{name:'下載舊備註'})).toBeVisible();
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('market-days:planning:v1'))[0][1].note)).toBe('legacy-only');
});
