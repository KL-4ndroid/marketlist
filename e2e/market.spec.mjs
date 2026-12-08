import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date('2026-12-08T10:00:00+08:00'))});
test('search, filter, detail and persistent favorite',async({page})=>{
 await page.goto('/');await expect(page.getByRole('heading',{level:1})).toContainText('市集日');
 await page.getByRole('searchbox',{name:'搜尋市集'}).fill('台南 趴兔');await page.getByRole('button',{name:'搜尋',exact:true}).click();
 await expect(page.locator('.market')).toHaveCount(1);await expect(page.locator('.market h3')).toContainText('西市趴兔');
 await page.getByRole('button',{name:/加入收藏/}).click();await expect(page.getByRole('button',{name:/取消收藏/})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('link',{name:'查看詳情'}).click();await expect(page.getByRole('heading',{level:1})).toContainText('西市趴兔');
 await expect(page.getByRole('heading',{name:'營業場次'})).toBeVisible();await expect(page.locator('.session')).toHaveCount(10);
 await expect(page.getByRole('link',{name:'官方報名 ↗'})).toHaveAttribute('href','https://forms.gle/eU9mVP9rWDjdoa1W6');
 await page.goto('/favorites');await expect(page.locator('.market')).toHaveCount(1);await page.reload();await expect(page.locator('.market')).toHaveCount(1);
});
test('actual session date, active filters and calendar',async({page})=>{
 await page.goto('/markets?status=all&from=2027-01-05&to=2027-01-05&q='+encodeURIComponent('西市趴兔'));
 await expect(page.getByText('0 筆結果')).toBeVisible();await expect(page.getByLabel('已套用篩選')).toBeVisible();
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
 test.setTimeout(120000);for(const width of [320,375,390,430,768,1024,1440]){await page.setViewportSize({width,height:850});for(const url of ['/','/markets?region=south','/markets/patwo-tainan-luck-too-2027','/calendar']){await page.goto(url);await expect(page.locator('main')).toHaveAttribute('aria-busy','false');expect(await page.evaluate(()=>document.documentElement.scrollWidth),url+' '+width).toBeLessThanOrEqual(width);if([390,1440].includes(width))await info.attach('preview-'+width+'-'+url.replace(/[^a-z0-9]/gi,'_'),{body:await page.screenshot({fullPage:true}),contentType:'image/png'})}}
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
 await expect(page.locator('#home-eligible .chip').first()).toHaveAttribute('href',/eligible=/);
 await expect(page.getByRole('heading',{name:'最新收錄與異動'})).toHaveCount(0);
});
