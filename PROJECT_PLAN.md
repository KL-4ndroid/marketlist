# 開發計畫

Phase 1 初版：已提交設計樣式、響應式框架、首頁、搜尋篩選排序、活動詳情、場次、月/週/列表行事曆、LocalStorage 收藏、關於與本機回報草稿；所有項目尚待完整驗收。讀取靜態資料 adapter，未完成正式 API。暫定查核七天後標待確認。下一步：CI 結果、Playwright E2E、真機 Safari/Chrome、無障礙、SEO canonical/OG/sitemap/SSR、日曆/列表一致性與錯誤狀態、後端接入。P1/P2 尚未開始。回報尚無伺服器，首次收錄及異動無資料。不得將初版標記正式公開完成。

## 第二輪驗收強化

- 前一版本 GitHub Frontend checks 已確認成功（run 47888707693）。
- 修正有效場次日期篩選、日曆場次一致性、台／臺搜尋、篩選條件移除及窄螢幕樣式。
- 靜態建置提供可讀活動內容、獨立 OG 描述、BreadcrumbList；SITE_URL 設定後產生 canonical、sitemap，未設定時禁止索引。
- 新增 Playwright Chromium/WebKit 與七種寬度測試、截圖報告。新提交測試結果仍待確認。
- 尚待真機、無障礙評估、SEO 地區路徑、後端資料與正式部署。

## v0.2 文創視覺重塑

使用者已確認上一版網站可正常操作，要求去除工程儀表板感。已修改首頁構圖、原創線畫、統計列、品牌標識、地區索引、卡片及全站色彩與字體。保留前端資料與功能。Vercel 部署驗證不在後續工作範圍；視覺實機結果待使用者確認。

## v0.3 森系市集生活風

使用者確認更接近動物森友會的成熟森系氛圍。加入原創小鎮風景、公告欄首頁、暖木色卡片、柔和導覽及統一色彩；搜尋、場次、收藏與資料讀取契約未改。實際畫面驗收待使用者確認，不驗證 Vercel 部署。

## v0.4 首頁 UX

已實作確認的首頁資訊架構，增加獨立 home-data.js 衍生選取邏輯與 home.css 範圍樣式，維持其他頁面與原始資料。增加日期切換、去重、品類及截止日期測試。新增異動需等未來後端提供歷史資料；實機與 CI 結果待確認。

## v0.5 列表 UX

新增獨立 list-data.js 與 market-list.css，完成找市集搜尋、快捷狀態、草稿篩選、結果數、精簡卡片及攤費比較。原始資料、首頁、行事曆與後端契約保持不變；完整瀏覽器與實機驗收待確認。下一階段為活動詳情頁的資訊層級與報名決策。

## v0.6 詳情 UX

新增 detail-data.js、market-detail.css；完成首屏決策摘要、錨點、資格、費用、場次、位置、來源與固定報名收藏操作。原始 JSON、首頁、列表及 API 契約未變。新增單元與 E2E 測試，完整瀏覽器與手機實機驗收待確認。下一階段 v0.7 行事曆 UX。

## v0.7 行事曆 UX

新增 calendar-data.js 與 market-calendar.css，完成活動／報名截止、月／週／日期列表、今日導航、日期明細、期間統計、收藏標記與只看收藏，沿用篩選面板及 URL 狀態。保留原始 JSON 和 API 契約；新增單元與 E2E 測試，完整瀏覽器與實機驗收待確認。下一階段 v0.8 收藏管理 UX。

## v0.8 收藏管理 UX

新增 favorites-data.js、market-favorites.css 與本機出攤紀錄編輯，支援個人進度、分類、備註、急件、搜尋排序及收藏行事曆。新增測試，下一階段 v0.9 全站一致性與功能驗收；不新增後端。


## v0.9 全站整合

v0.8 GitHub Frontend checks 成功，Browser acceptance 22/26 通過；兩種引擎各有詳情測試預期錯誤及私人紀錄保存失敗。已修正並新增資料驗證、返回動線、反向日期及快取錯誤回歸測試。新版 CI 結果須依實際執行確認。v1.0 前仍需驗收與後端契約對照，不宣稱已正式公開。


## v1.0 前端定版

v0.9 實際 CI 全通過。核心前端功能定版，加入網站識別、SEO、測試資料隔離與資料審查工具。後續重心：資料採集與審核、歷史與異動、原子發布、後端 snapshot API、再逐步支援分頁及使用者服務。完整真機、無障礙與效能測量仍待驗收；P1/P2 不視為已完成。

## Backend v0.1 — 資料庫基礎

v1.0 實際 CI：37/37 單元、32/32 瀏覽器、41 路徑。新增 backend/sql/001_initial_schema.sql、隔離 PostgreSQL smoke test 與 backend/README.md。尚未套用 Supabase，無正式金鑰，前端持續靜態 JSON。下一步 v0.2 匯入／去重／歷史／審查與原子發布引擎；正式 migration、Supabase advisors 與連線測試待指定專案。

## Backend v0.2 — 統一 JSON 接收入口

手動上傳及排程 API 共用驗證、去重、保留缺漏、衝突提示及預覽；本機持久化收件，正式資料未變。接收與發布模式獨立；v0.3 先實作受控手動發布與回復，後續允許明確啟用自動發布安全門檻。正式 Supabase／HTTPS 接入待金鑰與專案。v0.1 PostgreSQL CI 已通過。

## Backend v0.3 — 審核發布
新增本機審核、拒絕、預設關閉的自動發布、版本衝突保護及原子本機快照。資料庫另有私有交易發布草案與隔離測試；未串接正式 Supabase。下一階段 v0.4 版本歷史、異動比較與安全回復，之後建立正式 API adapter。自動發布目前僅允許當日重新查核，缺漏上限 20%，其他異動待人工審核。

## Backend v0.4 — 版本與回復
本機保存完整已發布版本及差異，管理端可比較、下載、回復並顯式恢復自動發布；回復不刪除歷史，序號防止舊候選重播。SQL 交易回復及 epoch 保護另行驗證；尚未接正式 Supabase。下一步 v0.5 公開快照及異動 API，提供真實歷史、明確版本與快取策略，不能把回復或重新查核冒充首次公告。

## Backend v0.4.1 — 有效資料滾動窗口

公開資料統一依當下、今天及未來有效場次過濾，結束／取消立即移出，已知截止超過七天且無有效候補則移出。正式建置只輸出有效資料，匯入允許已失效場次自然省略。原始資料及歷史不做永久刪除；後續 v0.5 API 共用 publicSnapshot，正式工作集壓縮與短期回復／清理依 RETENTION_POLICY.md 實作。

## Backend v0.5 — 公開 API
新增本機公開有效快照、查詢及分頁、活動及場次、統計、最新真實異動與條件式快取。前端 opt-in 同源 API 與備援，預設不切換。下一階段 v0.6 正式資料庫 repository、前端路由與 API 串接；金鑰未提供時先用隔離測試。仍需短期回復及永久清理策略；公開過期過濾已生效，不代表後端物理刪除。

## Backend v0.6 — Supabase repository 與同源路由準備

v0.5 CI 全通過。新增 server-side read bundle、唯讀 API 同源路由、動態新 ID 詳情 shell、可信 DB staging CLI 與隔離測試；保留靜態預設，未連線 Supabase。有效資料缺漏門檻改以公開有效工作集計算，新增清理預覽；七天物理清理未實作。v0.7 需接正式受控接收/發布 adapter 與排程，並完成保存清理策略；正式切換須待金鑰及驗收。

## Backend v0.7 — 遠端資料接收及排程交換

v0.6 CI 全通過。新增受保護遠端 intake、資料庫交易審核發布、七天收件副本清理及排程交換規格，預設關閉；未建立 ChatGPT 排程、不提供未驗證遠端網址、不連線正式 Supabase。下一階段 v0.8 串接正式管理中心、審核操作及狀態顯示；需補足遠端自動發布恢復、有效工作集壓縮及核准歷史保留策略。金鑰後補，不驗證 Vercel。

## Backend v0.8 — 管理後台

v0.7 三組 CI 通過。新增 /admin/、權杖驗證、有效總覽、手動上傳、審核、歷史比較／回復、清理及自動發布暫停／恢復；已新增隔離 PostgreSQL、HTTP 和瀏覽器測試。下一步 v0.9 安全及整合驗收、實體工作集壓縮與歷史保留策略。正式 Supabase 金鑰、實際排程及多使用者身分驗證尚待處理，不驗證 Vercel。

## Backend v0.9 — 安全驗收與維護

新增有效工作集壓縮、七天歷史 payload 清理（保護當前與最近可回復版本）、零場基準復原、URI 及無效候選提前拒絕、隔離回歸測試。正式資料庫連線、Data API 驗收、限流、備份與實際維護排程仍為 v1.0 啟用門檻。見 backend/repository/OPERATIONS.md；不驗證 Vercel。

## Backend v1.0 — Release candidate

新增 .env.example、release:check、schema:bundle、data:bootstrap、data:maintain 與從全新 PostgreSQL 初始化的 CI 驗收。程式啟用準備完成；正式 Supabase migration/金鑰、實際限流及監控、每日排程、正式切換與 hosted 整合驗收仍待配置。詳見 BACKEND_RELEASE.md，不驗證 Vercel。

## Backend v1.1 自主營運集中驗收

詳見 backend/repository/AUTONOMOUS.md。風險分級、部分正常發布、同源管理入口、接收狀態與未初始化管理流程已完成程式與測試；正式 dev 009 Migration 已套用，交易測試後仍空白。後續正式啟用須設定安全 Preview、匯入新鮮資料、驗收真正 Data API 與限流、完成維護環境。ChatGPT 排程由使用者稍後另建；不驗證 Vercel 部署。

## 第二階段每日離站備份

GitHub Actions 使用 Supabase Session pooler 與私人 Google Drive。首輪手動成功後再開啟排程，並以首輪實際 schedule 成功確認。先驗證保留試算。詳見 backend/repository/hosted-maintenance/OFFSITE_BACKUP.md。


## v1.1 活動預告 DEV 集中驗收

Node 22、雙瀏覽器及獨立 PostgreSQL 回歸進展見 [DEV 集中驗收](docs/DEV_ANNOUNCEMENT_ACCEPTANCE.md)。可信歷史保留及操作員發布候選已完成隔離演練。線上發布鎖維持。待核准契約及取得現行 GAS／Drive 後，補 DEV 持久收件、基準交接及一次實際定時觸發。

## STATE 04B — local draft, 2026-12-20
- Archive baseline 6e19b86; local advertising API exact bound-3 review gate; 320 Node tests passed (mocked remote operations).
- Sharp registry DNS unavailable; dependency and lockfile unresolved. No remote changes, deployment or browser acceptance. Existing privacy regression remains unresolved.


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


## 2026-12-30 — Browser CI contract repair

- Branch `fix/browser-ci-contract-20261230`; test-only changes through `ef5648f` (count terminology, city draft, 12h cache, expired/NEW visibility, WebKit URL wait).
- Baseline Browser acceptance #175: 71 passed / 27 failed; Frontend checks #216 succeeded. Branch push did not trigger workflows; Draft PR authorized solely for pull_request CI.
- Acceptance pending: no new passing results verified. Remaining items CI-01C/D/E/F and governance evidence closure (5). No merge, deployment, workflow or production frontend changes authorized. Backlog remains paused.
- Diagnostic follow-up (owner-authorized 2026-12-30): Browser #176 95 passed/5 failed, #177 99 passed/1 failed (WebKit budget dialog stays open after apply; value and checkValidity passed). Added temporary BUDGET_DIAG event/validity snapshots to the budget test only to identify submit/validation root cause via CI. No production, workflow, merge or deployment change; acceptance still pending, remaining 4.
- WebKit budget fix (owner-authorized 2026-12-30): diagnostic CI #178 (99 passed/1 failed) showed mousedown/change/blur/mouseup with no click/submit in WebKit while validity was valid; refreshMarketDraft rewrote unchanged draft count/error text during blur. Guarded draft-result-count, draft-error and geo-count text writes to only write on change, removed BUDGET_DIAG diagnostics. CI verification pending; no merge/deployment authorized.
- CI verification result (2026-12-30): head 4317b68 Frontend checks success, Browser acceptance success (run 52637627663), Vercel Preview Comments success. WebKit budget dialog fix verified by CI. PR #22 remains Draft; merge and formal deployment still require separate owner authorization. Remaining: owner merge/deploy decision only for CI-01 closure.
- Brand-owner UX batch (2026-12-30, branch fix/brand-owner-ux-20261230, base 58b7a16): home CTA by actual counts (no dead open/soon links, eligible fallback to all), detail raw-enum/humanize + fee public-range + apply CTA in cover, merged city/date filter chips, empty-result synonym/relax suggestions, region zero marking, date badge nowrap, favorite toast. Unaccepted; awaiting CI and owner review, target brand-owner score 93+.
- Brand-owner UX round 2 (2026-12-30): date badge overlap fix, detail CTA fold, merged budget chips, short city chip, hideExpired chip removed, info-complete card badge. Re-acceptance score pending; data completeness remains main gap to 93.
- Brand-owner UX round 3 (2026-12-30): detail first-fold slimming (cache banner + cover). Score 77; interface ceiling ~82-84 without data completeness.
- Brand-owner UX round 4 (2026-12-30): status counts same口徑 as list; completeness sort option. Score 79; remaining gap mostly data.


## 2027-01-01 — 「攤費已公開」語意修正

- 以 main `04be179` 為基準；列表的「只看攤費已公開」與攤費選項改以來源 `fees.visibility === 'published'` 判斷，涵蓋每日、整檔、每攤等已公開單位。沒有每日金額的已公開方案仍不納入每日攤費排序或預算比較。
- 新增資料層與瀏覽器回歸案例。當日 Node 26.13.0：`npm test` 366/366 通過；正式建置 25 條路由、fixture 建置 41 條路由。Chromium 與 WebKit 的定時 fixture 互動檢查均顯示 13 個市集，且載入更多後保留只有整檔費的活動。本機未以官方 runner 重跑全套；GitHub Actions 對程式提交 `e2ae1dc` 的 `check` 與 `browser` 工作均通過。未修改資料、schema、API、後端或部署設定。
- 使用者確認 Beta 目前運行於 https://marketlist-beta.vercel.app/ ，每日資料由後台更新；即時前台讀取已發布的公開 API。上述 25 路由是本機未設定即時 API 的靜態建置結果，儲存庫靜態快照日期不代表 Beta 資料狀態。


## 2027-01-01 — UIUX 操作複雜度簡化

- 依使用者核准的介面檢視實作：找市集改為四個目前條件入口與單一招募狀態選單；狀態計數與結果共用 marketStatusParams，預設「目前可看」與「全部（含已過期）」分開。篩選只先列日期、地區、費用，其餘收於更多條件；縣市改大區快捷加可搜尋的收合清單。
- 列表卡片由九種重複訊號收斂為名稱、地點、日期、費用、截止、資格，移除卡片內重複期限徽章、場次摺疊、排序註解與分享。詳情由五格改四格；首頁統計由六項改三項；行事曆單日先四筆再展開全部，日期列表仍完整。保留來源、推算、未知值、費用單位、完整清單與既有路徑。
- Chromium 以 Beta 即時公開快照在本機注入：390×844 第一張結果由 872px 提前至 595px，首卡由 469px 降至 290px；預設與選單同為 281，另列全部含已過期 301。篩選可捲內容由 2000px 降至 840px，縣市與更多條件初始收合；定點量測不是部署驗證。正式站仍以使用者每日後台發布資料為準。
- 推送後正式 GitHub Actions 對 2bebceb 的 check 與完整 browser 工作通過；Linux Chromium／WebKit 共 106 項。此結果取代先前本機 WebKit 環境差異作為 CI 依據，但不取代真機與人工驗收。


## 2027-01-01 — Indexed 候選預檢與防降級診斷

- 新增 backend/intake/indexed-preflight.mjs、scripts/preflight-candidate.mjs 與 npm run data:preflight。預檢唯讀輸出不可變紀錄阻擋、投影敏感欄位、每筆新紀錄的 indexed/risk 結果與 gate；精確模式接受授權操作者匯出的完整 bundle，公開模式只作診斷，不宣稱可上傳。
- validateIndexedProposal 錯誤現在附活動 ID、巢狀差異路徑及截斷數量；risk-policy 僅新增唯讀 indexedRiskReasons，不放寬既有驗證、合併或發布閘門。研究交接文件加入完整基準起步、禁止 verified→unverified 降級、日期與新索引證據規則。
- 對使用者提供的 196 筆候選以公開 Beta 快照重播：70 筆既有已查核紀錄被降為未查核、23 筆既有待確認被改寫（至少 3 筆費用備註為公開欄位可確認差異）；修正不可變紀錄後，18 筆新 ID 中 10 筆安全、8 筆隔離，partial coverage 仍使自動 gate 為 active_coverage_drop。未改動使用者檔案、正式資料庫或發布狀態。
- 未覆寫原附件；衍生 PREFLIGHT_SAFE 子檔只保留 10 筆新增且安全索引，仍保留所有既有正式活動由後端原樣保留。此子檔走人工 indexed review，不是自動發布候選，也不是完整全量替換快照。


## MD-QA foundation — 2027-01-02

獨立分支 feat/md-qa-foundation；基準 9ae1bfcc。新增 docs/md-qa 來源鎖定、執行安全規範及驗收矩陣。僅文件基礎，外部工具尚未安裝、相依性安全審查未完成、實際驗收 NOT RUN。維持既有 CI、核心憲法、安全契約及正式部署限制；後續須在隔離 fixture 環境驗證，未核准不得合併或部署。


### MD-QA source review and guideline integration

Vendored MIT Vercel guidelines at 434b7f9 with original license; source and bundled reference have identical Git blob SHA. Added REVIEW_PROTOCOL and updated source lock. Impeccable 4.13.24 and Agent Browser 0.45.1 manifests and Apache-2.0 licenses reviewed; native artifact and lifecycle audit incomplete. No CLI installation or browser acceptance; runtime tests NOT RUN. No production change.
