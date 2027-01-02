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


## 2026-12-20 核准修訂（STATE 04B，未部署）
使用者接受自由文字備註功能退化；本條優先於前文歷史備註功能規格／測試。C09/C10 保留舊資料與使用者控制：停止新增、編輯、顯示、搜尋，舊備註本機唯讀保存及 JSON 下載，獨立確認才永久移除。取消收藏若有分類、進度或僅舊備註均須確認；取消收藏不刪舊備註。保留結構化進度、分類、ID、儲存鍵；不得上傳。驗收須覆蓋取消／確認、下載、獨立移除及無編輯入口；瀏覽器證據待 Muse。其他安全條款不變。


## MD-FILTER-01 — 2026-12-20 DEV 驗收交接

- 基底 main `beb62f8fd572d891806fb0de1f9b142d71c6cc3c`；原始開發版本 `bc40f60565f3d53cf7ddd79b5a5ebf043f67d7b7`。修正與測試提交 `9d5d1f33d2be172e680ce58cba34cc3edbf68751`；交接以分支最新 HEAD 為準。
- 固定 22 縣市、跨區複選、共用列表與行事曆；R01 排除地理 checkbox 重複 refresh；R02 保留舊網址交集並提示勾選僅供參考，修改後使用新縣市條件。新增兩項草稿相容性測試。
- 隔離 ZIP 修正版：Node v22.16.0，npm test 351/351，失敗、取消、跳過皆 0；node --check public/app.js 通過；npm run build 33 路由，node scripts/build.mjs --fixture 41 路由。SITE_URL 未設定，canonical/sitemap 未啟用。
- R01/R02 靜態與資料邏輯檢查完成，實際 DOM 事件與畫面仍待 Muse；R03/R04 瀏覽器互動、七種寬度、鍵盤、焦點、部分選取與輔助技術待 Muse 以交接 HEAD 驗收。完整 DEV VERIFY 未完成，不標記完成。
- 不驗證 Vercel 部署；不修改資料庫、API、安全設定；PROD 合併與發布須另行核准。IDEF Lite Rev.013 專案內嵌，外部補充模組未核實。


## MD-UX-02 P0 — 2026-12-20 DEV interim
Owner approved P0 only. Base 9f47becb248eaa334b3273b4d7f33292940e01eb. Decision reasons, pending entry, offline diagnostic and initial static-route/loading shell committed through a9ed4ab8591193b67e6c122f0c62171c83a2f1a7. Seven-day policy unchanged. Production snapshot and publication history unavailable; diagnostics BLOCKED_DATA. Runtime tests/build/browser review NOT RUN; no acceptance claimed. Verify status equivalence, diagnostic counts, static routes with API unavailable, loading/error states, filter/favorites regression, responsive and accessibility. P1–P3 deferred; no main merge, PROD deployment or security/data changes.


## MD-UX-02 P0 — second TEST, 2026-12-20
Tested uploaded archive commit 6075150b469007334f279416a6c97b63278fe383 (ZIP SHA256 e709f7e1331b63db1083b3b7292f6e03a01b8681c85c134dd900783320a3577c; archive comment matches, not full remote blob verification). Node v22.16.0: syntax PASS app/data/diagnostic; npm test 353/353 PASS; build 33 routes, fixture 41 routes PASS (SITE_URL unset). Old/new sessionState comparison 3624/3624. Snapshot 2026-12-19 SHA256 a66a2ae3dcb28c6f682e6ea59206700937cd044f257ac29810bd8d83d6162706: 138 events, 604 sessions, 113 missing check, 25 stale, open events 0/23/23 for 7/14/30 days; 138 unique diagnostic IDs per scenario. Seven-day policy unchanged. Self-review finds R02 loading GET form loses existing filters and async redraw may lose draft/focus; HOLD pending correction. Independent REVIEW not performed. DEV browser VERIFY BLOCKED_ENV: Playwright expected Chromium executable missing; local HTTP 200 observed but server identity not confirmed. Publication history BLOCKED_DATA. No PROD merge/deploy or Vercel deployment verification; P1–P3 deferred. NO-GO.


## MD-UX-02 P0 — third TEST and handoff
2026-12-20: uploaded e7ee334f6dbf6f636bc29583a3bacf6a9335b685 archive SHA256 031b2244b50ddc5ded44e2fff3745d9a49bc3b2f4e6f5be14ebca07107b0d005; local added test/loading-search.test.mjs committed abbcb8a7fad873d0ef716f5382ecfff0f51873ba. Node 22.16.0 existing dependencies: syntax PASS, two VM regression tests PASS (repeated query parameters and simulated draft/focus restoration), npm test 355/355 PASS 16.38s, build 33 routes and fixture 41 routes PASS; SITE_URL unset. Not clean lockfile install or browser E2E. Same snapshot SHA256 a66a2ae3dcb28c6f682e6ea59206700937cd044f257ac29810bd8d83d6162706: 7/14/30-day open events 0/23/23, open sessions 0/77/77. 25 source-open events include one deadline-passed and one waitlist-started event; 25 is not effective open count. Seven-day policy unchanged. R02 browser review remains HOLD: IME composition, failure draft loss, focus and actual form submission not verified. Muse independent REVIEW and DEV browser VERIFY pending; test slow API, failure, static pages, search/filter preservation, focus/IME, 22 cities, detail state, calendar/favorites, mobile widths and accessibility. Publication history BLOCKED_DATA. No PROD merge/deploy or Vercel deployment verification. P1–P3 deferred. NO-GO.


## MD-UX-02 P0 — Muse P2 follow-up
Owner reports independent Muse review at cf7055b: clean npm ci Sharp 0.35.6, 355/355 tests, build 33/fixture 41, 5184 state comparisons zero differences; browser BLOCKED_ENV, no P0/P1, two P2 and five P3. DEV conditional code GO only. P2 fixes committed 23c486d80b73df39b7575e47ffb3eda6a07a0e16: retain loading search form across failure/retry and wait for composition end before initial render; guard background refresh during transition. Two VM tests added ce04ce1d4b73ac5781dcf3482f8f6bff2a338e67, NOT RUN. Review risks: DOM detach may lose focus; composition cancellation/blur and indefinite wait, retry races and actual browser submission require verification. New HEAD requires clean npm ci/test/build and independent browser tests of failure/retry, draft/filter preservation, IME success/failure/cancel/blur, background refresh, stale response and previous R02 regression. No claim of P2 closure. Seven-day policy unchanged; P3 and other batches deferred; no PROD merge/deploy. NO-GO.


## MD-UX-02 P0 — bounded IME follow-up
Owner reports Muse f82d168 recheck: 357/357, build 33/fixture 41, diagnostics unchanged, prohibited areas untouched. P2-01 closed at code level; residual focus P3 deferred. P2-02 conditional closure pending bounded wait. Commit 37d0b0b4484223d85df87b2698d2ffcacc29239d adds 5000ms deadline and scoped capture blur reset; commit 4ca678941fbfdb637fb6762f22db8790e2f729a5 adds two VM tests for timeout and blur. New tests NOT RUN; expected 359 total. Browser scheduling may delay timeout; forced render after deadline can interrupt ongoing composition. Verify normal composition, missing compositionend, blur, unrelated blur, API success/failure, retry and background refresh in DEV. Browser VERIFY pending. Seven-day policy unchanged; no PROD merge/deploy; P3 deferred. NO-GO.


## MD-UX-03-A — Muse independent review follow-up (2026-12-20)
DEV branch fix/md-ux-03-a; base main c2acc61fe7610e21ad4fb6d56464e78ae61d3aaf. Owner reports Muse review of 72ddb87: npm test 360/361, rolling-data.test.mjs obsolete default expectation 3 vs 2; DEV NO-GO. Functional PASS: distinct counts, filtered population, default 137 / hideExpired=0 138 / closed 1, closed entry, conservative waitlist handling. Build 32 (date-dependent), fixture 41. A-05 remains blocked for explicit waitlist deadline evidence; no inferred expiry or schema change. Follow-up b303919 updates the existing assertion and covers explicit all/0/closed; d8054d2 clarifies homepage recruitment-only vs list including announcements and market count units. New HEAD tests/build/browser NOT RUN by author; expected 361 tests, require clean npm ci, npm test 361/361, production and fixture builds, desktop/mobile label and navigation recheck by Muse. Do not treat previous evidence as new HEAD verification. Seven-day policy, raw data, IDs, security and backend unchanged. Batch B–E and DATA-01 deferred. No main merge, no Vercel operations, PROD requires separate approval. Status: DEV NO-GO pending recheck.

## 2027-01-01 — 攤費公開篩選回歸

- 重現：fixture 中已公開但沒有 `per_day` 金額的活動被 `fee=published` 排除；新增斷言先失敗，再以 `fees.visibility === 'published'` 修正為通過。測試同時確認每日排序與每日預算只使用 `dailyMin`。
- 環境 Node 26.13.0／npm 11.20.0；乾淨 `npm ci` 成功。`npm test` 366/366、失敗／取消／跳過 0；`npm run build` 25 路由、`node scripts/build.mjs --fixture` 41 路由；SITE_URL 未設定，canonical／sitemap 維持關閉。
- Chromium、WebKit 以 fixture 與固定時鐘直接驗證：點擊「只看攤費已公開」後均顯示「13 個市集・共 38 個營業日」，包含只有每攤費的 `newactive-taipei-yang-2027`，按載入更多後包含只有整檔費的 `sukilane-taipei-spring-2027`。
- 本機完成單元與定點互動驗收；GitHub Actions 對程式提交 `e2ae1dc` 的 `check` 與 `browser` 工作均通過，補足官方 runner 的 Chromium／WebKit 全套回歸。真機、完整無障礙與視覺驗收仍待另行執行；不驗證部署。


## 2027-01-01 — UIUX 操作複雜度簡化驗收

- 重現與修正：預設結果 281 與「全部狀態 301」不同口徑；以 marketStatusParams、marketStatusOptions、marketStatusState 共用查詢，單元測試驗證七個選項等於各自查詢結果，且舊 status=all 明確成為含已過期。已公開但無每日金額的整檔／每攤活動仍由費率回歸覆蓋。
- Node 22.23.1：單元測試 367/367、失敗／取消／跳過 0；正式建置 25 路由、fixture 建置 41 路由，SITE_URL 未設定。Playwright 1.51.1 官方 runner 的 e2e/market.spec.mjs：Chromium＋WebKit 74/74 通過（3.0 分）。新增案例涵蓋狀態選單、四條件入口、篩選定位、縣市搜尋、卡片精簡、詳情四格、首屏內容位置、行事曆四筆預覽與完整展開、Safari 日期 input/change。
- 以 Beta 即時快照注入本機預覽的 Chromium 量測：390×844 結果卡 top 872→595px、卡高 469→290px；即時資料預設與選單均 281，全部含已過期另列 301；篩選捲動內容 2000→840px。修改後 fixture 詳情主要內容 top 為 765px（小於 844px 首屏）；修改前 Beta 另一筆資料為 964px，僅作方向參考。以上為 UI 幾何量測，不是使用時間或 field INP。
- 完整本地 106 項跨 browser 套件另有兩個未修改範圍的 WebKit 失敗（管理 API cookie 隔離、首頁既有鍵盤焦點），隔離可重現，未標記通過。真機、完整讀屏、200% 縮放、人工視覺與部署未驗收。
- 推送後正式 CI：GitHub Actions 對程式提交 2bebceb 的 check 與完整 browser 工作均 success，Linux Chromium／WebKit 共 106 項通過；本機先前兩個 WebKit 環境差異未在 CI 重現。CI 通過僅涵蓋自動化案例，真機、完整讀屏、200% 縮放、人工視覺與部署仍未驗收。


## 2027-01-01 — Indexed 候選預檢

- 新增 changedPaths 與 indexed preflight 單元測試：巢狀差異含 fees.notes、sources[i].recruitmentSummary；既有 unknown 修改列為阻擋；既有 verified open 降為 unverified/null 列 verified_downgraded_to_unknown；公開投影缺少隱藏 summary 時標 needs-exact-base，不誤稱精確；精確模式還原不可變紀錄後仍能診斷新 indexed lead 的 index_evidence_insufficient 與安全新增。
- 定點執行 test/indexed-preflight.test.mjs、test/remote-intake.test.mjs、test/intake.test.mjs：37/37 通過。對使用者附件執行 CLI 為唯讀，回傳 blocked；沒有發出後台 POST、寫入 receipt、修改 JSON 或發布資料。
- 完整 Node 22.23.1：371/371 通過、失敗／取消／跳過 0；正式建置 25 路由。CLI 對原始附件與衍生的 PREFLIGHT_SAFE 子檔均唯讀執行；後者 10 筆新 indexed 均風險分級安全、0 隔離，公開投影為 manual-review-only，自動 gate 因局部覆蓋為 active_coverage_drop，未操作正式後台。


## MD-QA foundation — 2027-01-02

獨立分支 feat/md-qa-foundation；基準 9ae1bfcc。新增 docs/md-qa 來源鎖定、執行安全規範及驗收矩陣。僅文件基礎，外部工具尚未安裝、相依性安全審查未完成、實際驗收 NOT RUN。維持既有 CI、核心憲法、安全契約及正式部署限制；後續須在隔離 fixture 環境驗證，未核准不得合併或部署。


### MD-QA source review and guideline integration

Vendored MIT Vercel guidelines at 434b7f9 with original license; source and bundled reference have identical Git blob SHA. Added REVIEW_PROTOCOL and updated source lock. Impeccable 4.13.24 and Agent Browser 0.45.1 manifests and Apache-2.0 licenses reviewed; native artifact and lifecycle audit incomplete. No CLI installation or browser acceptance; runtime tests NOT RUN. No production change.
