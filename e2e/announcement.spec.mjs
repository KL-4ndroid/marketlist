import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { migrateDevBaseline } from '../backend/intake/announcement-intake.mjs';

const id = 'test-only-announcement-cross-year';
const name = '測試限定｜跨年長活動名稱 Handmade Design & Winter Market 週末手作與陶藝生活展';
const day = '2026-12-11';
const shell = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').replace('</head>', '<meta name="market-snapshot-api" content="/api/v1/snapshot"></head>');
const legacy = JSON.parse(readFileSync(new URL('../test/fixtures/markets-2026-12-07.json', import.meta.url), 'utf8'));
const snapshot = migrateDevBaseline(legacy);
const event = {
  id, name, organizer: '測試限定', categories: [], startsOn: '2026-12-31', endsOn: '2027-01-02',
  location: { region: 'south', city: '台南市', venue: '測試場地', address: null },
  application: { status: 'announced', url: null, checkedOn: null, evidence: null, deadlineDate: null, deadlineAt: null, waitlistFrom: null, method: null, loginProvider: null, deadlineType: 'unpublished', eligibleCategories: [] },
  announcement: { kind: 'organizer_announcement', verification: 'direct', url: 'https://example.com/fixture', checkedOn: day, summary: '合成公告', marketBasis: '瀏覽器測試資料' },
  fees: { currency: 'TWD', visibility: 'unpublished', options: [], depositTwd: null, depositRefundable: null, mandatoryExtraFees: null },
  sources: [{ kind: 'organizer_announcement', url: 'https://example.com/fixture' }],
  sessions: ['2026-12-31', '2027-01-02'].map((date, n) => ({
    id: id + '-' + n, date, startTime: null, endTime: null, endDayOffset: 0,
    applicationDeadlineAt: null, availability: 'not_reported', groupId: null
  }))
};
snapshot.asOfDate = day;
snapshot.events = [event, ...snapshot.events];
snapshot.coverage.eventCount = snapshot.events.length;
snapshot.coverage.sessionDateCount = snapshot.events.reduce((sum, item) => sum + item.sessions.length, 0);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(day + 'T12:00:00+08:00'));
  await page.route('**/api/v1/snapshot', route => route.fulfill({ json: snapshot }));
  await page.route(url => url.origin === 'http://127.0.0.1:3100' &&
    ['/', '/markets', '/markets/' + id, '/calendar', '/favorites'].includes(url.pathname),
  route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: shell }));
});

test('announcement task spans home, filtered directory, detail, calendar and saved planning', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto('/');
  const home = page.locator('#home-announced');
  await expect(home.getByRole('heading', { name: '未來市集預告' })).toBeVisible();
  await home.getByRole('link', { name: '查看全部 →' }).click();
  await expect(page).toHaveURL(/status=announced/);
  await expect(page.locator('.market')).toHaveCount(1);
  await page.getByRole('link', { name: '查看詳情' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(page.getByText('2026-12-31 至 2027-01-02')).toBeVisible();
  await expect(page.getByText('時間尚未取得', { exact: false })).toHaveCount(2);
  await expect(page.getByRole('link', { name: '查看主辦公告 ↗' })).toHaveAttribute('href', event.announcement.url);
  await expect(page.getByRole('link', { name: '官方報名 ↗' })).toHaveCount(0);
  await expect(page.getByText('尚未取得費用資訊', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '加入收藏 ' + name }).click();
  await page.getByRole('link', { name: /返回/ }).click();
  await expect(page).toHaveURL(/status=announced/);

  await page.goto('/calendar?calDate=2026-12-31&status=open');
  const toggle = page.getByRole('button', { name: '顯示活動預告' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.focus();
  await toggle.press('Enter');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-date="2026-12-31"]')).toHaveAccessibleName(/預告 1 個市集/);
  await page.getByRole('button', { name: '報名截止', exact: true }).click();
  await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);

  await page.evaluate(({ id }) => {
    localStorage.setItem('market-days:planning:v1', JSON.stringify([[id, { stage: 'reserved', group: 'priority', note: '測試私人備註' }]]));
  }, { id });
  await page.goto('/favorites');
  await expect(page.locator('.saved-card')).toContainText('預留日期／準備報名');
  await expect(page.locator('main')).not.toContainText('測試私人備註');
  await expect(page.getByRole('button', { name: '下載舊備註' })).toBeVisible();
  await expect(page.getByRole('button', { name: '移除舊備註' })).toBeVisible();
  const edit = page.getByRole('button', { name: '編輯出攤紀錄' });
  await edit.click();
  const dialog = page.getByRole('dialog', { name: '編輯出攤紀錄' });
  await expect(dialog.getByLabel('我的出攤進度')).toHaveValue('planning');
  await expect(dialog.locator('textarea')).toHaveCount(0);
  await dialog.getByRole('button', { name: '儲存紀錄' }).click();
  await expect(edit).toBeFocused();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('market-days:planning:v1')));
  expect(saved).toEqual([[id, { stage: 'planning', group: 'priority', note: '測試私人備註' }]]);
});

for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
  test('v1.1 long detail and calendar controls fit at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/markets/' + id);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    const cta = page.getByRole('link', { name: '查看主辦公告 ↗' });
    await expect(cta).toBeVisible();
    expect((await cta.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await cta.evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
    await page.goto('/calendar?calDate=2026-12-31&calAnnounced=1');
    const control = page.getByRole('button', { name: '顯示活動預告' });
    await expect(control).toBeVisible();
    expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
