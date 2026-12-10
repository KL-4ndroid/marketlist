# 驗收計畫

執行 npm test 與 npm run build。單元測試涵蓋快照、日期空值、跨午夜、個別期限、未公開費用、實際場次篩選、候補及資料過期。CI 工作流已配置但結果需確認。待執行 Playwright E2E：搜尋、複選篩選、網址、返回捲動、收藏持久化、行事曆模式、分享、外部連結、錯誤恢復、回報草稿、320/375/390/430/768/1024/1440 寬度，鍵盤與讀屏、iOS/Android 真機。Core Web Vitals 需部署後真實評估。尚未宣稱通過。

## 第二輪

前一提交 db03a9f5338ae7c8e322efc02ec4eda5d1293527 的 Frontend checks 成功。新增 e2e/market.spec.mjs、playwright.config.mjs 與 Browser acceptance workflow；CI 使用固定測試時鐘 2026-12-08 以免資料過期造成測試不穩定。測試查詢、收藏、跨日、日曆、資料錯誤恢復與七種寬度，390/1440px 截圖附在報告。新提交結果需實際確認，不代表手機實機驗收。

## v0.2 視覺改版

驗證首頁、市集卡片、導覽圖示、統計列及 320–1440px 排版。保留既有功能測試；實機視覺由使用者檢視。不驗證 Vercel 部署狀態。

## v0.3 視覺驗收

沿用既有建置與功能測試，新增視覺檢核：320–1440px 首頁公告卡、插圖比例、四個日期入口、統計列、活動卡片、導覽可讀性及觸控區。實機由使用者確認；不驗證 Vercel 部署。

## v0.4 首頁驗收

新增 home-data 單元測試：台灣日期、期限日差、有效場次排序、日期清單一致性、急件去重與明確品類。新增 Playwright：手機首屏搜尋、區塊順序、日期切換、全部清單參數、去重與品類連結、異動隱藏；沿用七種寬度回歸。Browser acceptance 亦於 main 推送觸發。結果須待實際測試，未驗證 Vercel。

## v0.5 列表驗收

新增 test/list-data.test.mjs：符合場次、每日費用排序、草稿保留條件、零元預算與來源標籤。新增 E2E：手機篩選取消與套用、即時結果數、日期快捷、URL、列表模式、自訂預算。七寬度回歸沿用；實機待使用者確認，不驗證 Vercel 部署。

## v0.6 詳情驗收

新增 test/detail-data.test.mjs：全部原始場次保留、分組、跨午夜、個別期限、未知／零費用與 CTA 狀態。E2E 新增詳情順序、區塊跳轉、固定動作列、收藏及已截止 CTA；沿用七寬度回歸。完整 CI、瀏覽器及手機實機結果需實際驗收，不驗證 Vercel。

## v0.7 行事曆驗收

新增 test/calendar-data.test.mjs，涵蓋台灣日期、閏年、跨月週、原場次、跨午夜、截止去重、未知期限、收藏與期間統計。新增 Playwright：選日、收藏、只看收藏、切換日期類型與週曆、重新載入保留狀態、篩選草稿。沿用七寬度回歸。完整 CI 與實機結果需確認；不驗證 Vercel。

## v0.8 收藏驗收

新增 favorites-data.test.mjs：舊收藏相容、資料暫缺、私人紀錄序列化與限制、急件、分類、搜尋、排序。新增 E2E：編輯、重新載入、取消、確認移除、暫缺及行事曆連結；既有收藏測試改用新版卡片選擇器。完整 CI 及實機需實際驗收，不驗證 Vercel。


## v0.9 回歸驗收

v0.8 基線：Frontend checks 成功，Browser acceptance 22/26（run 47981043534）。修正場次數斷言及私人紀錄表單；新增真實 LocalStorage 斷言、私人備註不進 URL、返回行事曆、反向日期、損毀快取重試。七寬度回歸涵蓋首頁、列表、詳情、行事曆、收藏、關於及回報。新版 CI 及實機結果以實際測試為準，不驗證 Vercel。

## v1.0 發布驗收

v0.9 基線 CI：Frontend checks 31/31 (47981858681)、Browser acceptance 32/32 (47981858605)，41 路徑。v1.0 固定 2026-12-07 fixture，瀏覽器使用 dist-test 與 port 3100；正式資料另驗證並建置。新增候選差異審查、SEO canonical/sitemap/noindex 安全預設、favicon、靜態路徑及壓縮估算預算（固定快照與初始資源 160 KiB 上限），不將此預算視為真實網路速度或 Core Web Vitals。實際新版 CI、真機及無障礙驗收另記；不驗證 Vercel。

## 公共招募資訊索引 DEV 驗收

2026-12-10，受保護 Preview `marketlist-490qo8qn3-milubanban.vercel.app`（54b08a5）使用新版 risk-v1 和 Node Sender Worker，由主辦公開招募公告建立一則待確認索引。Worker 實際取得 HTTP 201 及 published 收件，API 與 DEV Supabase 的 SHA-256 一致。DEV 版本 10、epoch 10，36 場、102 個場次，較原基準新增 1 場、4 個場次。Chromium 390 px 驗證關鍵字、待確認篩選、有效招募排除、詳情狀態以及公開來源與報名連結。Node 91 項通過，正式部署維持原版。
