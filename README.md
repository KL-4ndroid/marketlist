# MARKET DAYS｜市集日和

台灣市集攤商招募資訊平台，前端 v1.0。Mobile First、繁體中文、Asia/Taipei、TWD。延續已確認的成熟森系生活風。

## 本機開發（Node.js 22）

```sh
npm run dev
# http://localhost:3000
npm test
npm run build
```

正式建置使用 public/data/markets.json，輸出 dist/。前端無第三方執行依賴。瀏覽器測試使用獨立固定快照與 dist-test/（port 3100），不會將 fixture 發布到正式 dist/。

```sh
npm install --no-save --package-lock=false @playwright/test@1.51.1
npx playwright install chromium webkit
npx playwright test
npm run data:review -- path/to/candidate.json
```

## 核心功能與架構

首頁、找市集、活動詳情、活動／截止行事曆、收藏及本機出攤手帳、資料說明、回報草稿。public/data.js 為公開資料讀取與驗證邊界，各頁面資料模組獨立。資料來源非即時名額，也非全台完整清冊；七天查核期限為暫定政策。收藏與私人紀錄只存本機，資訊回報只下載草稿。

## 發布與 SEO

SEO 技術規格與開放檢查見 [SEO_PLAN.md](SEO_PLAN.md)。靜態頁有永久路徑、專屬標題/描述、canonical 及分享 metadata。即時公開 API 模式以既有公開白名單資料模型產生唯讀詳情 HTML 與即時 sitemap；不依 Git 靜態活動副本。正式對外開放前保持禁止索引。即時索引需 Production 環境、管理者確認正式 HTTPS `SITE_URL` 並明確設定 `MARKET_SEO_INDEX=1`；Preview 及非 canonical 動態詳情不索引。收藏、回報、管理頁不列入 sitemap。404 與 503 分開處理。此為候選實作，須通過 CI、實際 Vercel 讀回與開放核准，不能把 sitemap 或結構化資料視為已收錄或排名保證。

## 資料更新與交接

- DATA_UPDATE_WORKFLOW.md：候選 JSON、差異審查、穩定 ID、審核發布與回復。
- DATA_SCHEMA.md：現行資料契約；API_SPEC.md：未來後端草案。
- DESIGN.md、TEST_PLAN.md、HANDOVER.md：UI、測試與交接規則。
- FRONTEND_SPEC.md：原始需求；目前 v1.0 定義為核心前端版本，不代表所有 P1/P2 或後端功能完成。

v0.9 GitHub CI 已確認 31/31 單元測試、32/32 瀏覽器測試通過。v1.0 新增測試與建置以本次 GitHub Actions 結果為準；真機、完整無障礙與現場效能仍待驗收。


後台上傳前可用 npm run data:preflight -- candidate.json 做唯讀診斷；公開快照模式只用於欄位與新增紀錄檢查，精確的不可變紀錄雜湊比對須由授權操作者以 --base 指定完整 bundle。詳見 backend/gas/INDEXED_RESEARCH_HANDOFF.md。
