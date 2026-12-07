# MARKET DAYS｜市集日和

台灣市集攤商招募資訊平台。Mobile First、繁體中文、Asia/Taipei、TWD。

## 本機啟動

需要 Node.js 22。此初版沒有第三方執行依賴。

```sh
npm run dev
# http://localhost:3000
npm test
npm run build
```

`dist/` 可供靜態網站託管。`vercel.json` 已準備靜態建置設定，尚未部署。

## 架構

- `public/data/markets.json`：2026-12-07 的原始快照（35 活動、98 場次），非即時名額或全台完整清冊。
- `public/data.js`：資料讀取、狀態判定與篩選，後續接正式 API。
- `public/app.js` / `styles.css`：Mobile First 核心介面。
- `scripts/build.mjs`：靜態永久活動路徑生成。
- `test/data.test.mjs`：資料邏輯測試。

依 FRONTEND_SPEC.md V1.0.0 與 Taste Skill Anti-Slop Design 原則開發。正式 API、會員、通知、資料更新與完整 SEO/實機驗收尚未完成。回報僅下載本機草稿。七天過期門檻為暫定政策。

## 瀏覽器測試與 SEO

```sh
npm install --no-save --package-lock=false @playwright/test@1.51.1
npx playwright install chromium webkit
npx playwright test
```

瀏覽器測試與截圖報告由 GitHub Actions 的 Browser acceptance 工作流產生。靜態活動頁已有可閱讀的基本資料；正式上線須將 `SITE_URL` 設為實際 HTTPS 網域，才會生成 canonical、sitemap 與允許索引的 robots.txt。未設定時禁止索引。
