# 開發交接

儲存庫 KL-4ndroid/marketlist，分支 feat/frontend-phase1。啟動 npm run dev；產出 npm run build；測試 npm test。Node 22，無第三方執行依賴。初版採原生 ES modules + 靜態多路徑建置，並非先前建議的 Next.js；後續可依 SEO/SSR 與團隊需求評估遷移，資料層可獨立保留。最新 commit 以分支 HEAD 為準。未部署，未合併，未完成實機驗收。已知限制：JSON 只有單次快照，無首次收錄/異動、完整設備、個別名額；回報只產生草稿，SEO 僅基礎標題/描述；無 P1/P2。下一步完成驗收及後端 API 契約。

## 第二輪交接

前版 CI 成功。第二輪增加資料判定修正、篩選提示、SEO 靜態內容與瀏覽器測試，最新 commit 以 PR #1 HEAD 為準。Browser acceptance 的報告與截圖由 GitHub Actions artifacts 提供。正式網域尚未決定，使用 SITE_URL=https://實際正式網域 npm run build 產生 canonical/sitemap；未設定時 robots 禁止索引。未部署、未合併、未實機驗收；待確認新 CI 結果後再處理問題。安裝瀏覽器測試依賴：npm install --no-save --package-lock=false @playwright/test@1.51.1；npx playwright install chromium webkit；npx playwright test。

## v0.2 交接

使用者確認上一版可正常操作，要求文創市集風格，已更新全站視覺。原始資料與功能契約不變。後續不驗證 Vercel 部署是否成功，只確認可用的 GitHub 測試與建置，並由使用者檢視實際網站。最新 commit 以 main HEAD 為準；新版視覺尚未完成實機驗收。

## v0.3 交接

使用者確認森系生活小鎮風格，不要太童趣。新增 public/village.css 與 public/art/village-market.svg，首頁使用 village-hero、village-board。原資料層與功能不變，最新 commit 以 main HEAD 為準。待使用者確認實機視覺；不檢查 Vercel 部署狀態。

## v0.4 交接

使用者已確認 v0.3 UI，僅調整首頁資訊架構。新增 public/home-data.js、public/home.css 與 test/home-data.test.mjs，首頁 period 切換只更新局部列表，收藏沿用既有事件委派。日期以 Asia/Taipei，截止日差 0–3，30 日含今日；無急件隱藏，不展示未提供的異動。原始 JSON、data.js、API 與 Vercel 設定未改。實機結果與新增 CI 需確認；不驗證 Vercel。

## v0.5 交接

找市集改用 public/list-data.js、public/market-list.css 與 app.js 的 marketFilters/listingCard/markets；原本 filterForm 仍供行事曆使用。篩選草稿透過原生 dialog 管理，URL 保留正式條件。現有資料 schema、資料讀取層與後端契約未改。瀏覽器測試及實機畫面待驗收；不驗證 Vercel。

## v0.6 交接

詳情頁使用 public/detail-data.js、public/market-detail.css 與 app.js 的 detail()；維持原始資料、永久路徑、收藏與分享。沒有後端、付款或名額驗證。單元測試及 E2E 新增，完整 CI 和實機待確認；不驗證 Vercel 部署。下一步為行事曆的日期導航、場次／報名期限區分及行程規劃。

## v0.7 交接

行事曆使用 public/calendar-data.js、public/market-calendar.css 與 app.js 的 calendar()。URL 使用 calDate、calMode、calType、calSaved；日期篩選仍指營業日期。行事曆按實際場次狀態，列表按活動狀態。收藏使用原 LocalStorage；無後端、通知或外部行事曆同步。完整 CI 與手機實機驗收待確認，不驗證 Vercel。下一階段收藏管理。

## v0.8 交接

public/favorites-data.js、public/market-favorites.css 與 app.js 的 favoritesPage/openSavedPlan。舊 market-days:favorites ID 陣列保持不變；market-days:planning:v1 儲存 [id, plan] 陣列。私人進度、分類、備註與官方狀態分開。取消收藏會移除私人紀錄；本機儲存失敗提示。完整瀏覽器驗收仍待確認，不驗證 Vercel。下一階段 v0.9 全站回歸。


## v0.9 交接

修正 v0.8 瀏覽器回歸問題；私人表單 marketId 避免遮蔽 form.id。新增 validateSnapshot() 共用讀取邊界，資料格式仍為 1.0.0；使用者收藏仍本機保存。來源頁返回使用 sessionStorage，只接受站內四個來源路徑。quality.css 為共用小幅修整，保留原森系視覺。新版 GitHub CI 尚須確認，未執行 Vercel 驗證；無後端或跨裝置同步。

## v1.0 前端交接

核心前端版本 1.0.0；v0.9 CI 已確認 31 單元、32 瀏覽器、41 路徑。正式 JSON 維持原契約，固定測試 fixture 與正式資料隔離。npm run data:review -- candidate.json 是唯讀差異報告，無合併與自動發布。下一階段依 DATA_UPDATE_WORKFLOW.md 設計候選區、審核、歷史、發布、公開 snapshot API；未新增後端或跨裝置同步。SITE_URL 由管理者設定，未設定維持禁止索引。完整真機與無障礙／效能量測仍未執行，不驗證 Vercel。新版 CI 結果以實際執行為準。

## Backend v0.1 交接

參考 backend/README.md。使用 PostgreSQL 私有候選與版本表、穩定活動／場次 ID、版本化關聯投影、僅讀公開快照。新增 CI 隔離資料庫角色測試；不部署 Supabase，不取得正式金鑰，不改 Vercel／前端讀取。建表腳本並非已套用 migration。正式發布須先完成 v0.2 驗證及原子發布服務。

## Backend v0.3 交接
v0.2 CI 全通過。backend/intake/publication.mjs 管理本機發布；INTAKE_ADMIN_TOKEN 獨立設定，INTAKE_AUTO_PUBLISH 預設 false。資料仍只寫本機 inbox，單一行程；正式網站未受影響。backend/sql/002_publication.sql 是隔離 PostgreSQL 草案，尚未套用 Supabase；SQL 草稿匯入 adapter 與回復留待後續。新增 HTTP 及 SQL 測試，結果以實際 CI 為準。不驗證 Vercel。

## Backend v0.4 交接
本機 history.mjs、publication.mjs 及管理頁提供歷史與回復，版本保留原始查核日期；先備份原 inbox 與基準檔。新 receipt 以操作序號識別。SQL 依 001、002、003 順序於隔離資料庫驗證，正式 adapter 改用五參數發布函式及歷史 epoch；自動暫停為本機已實作，雲端尚待串接。公開網站與 JSON 不變，不驗證 Vercel。

## Backend v0.6 交接

見 backend/repository/README.md。SQL 004 及隔離測試、同源讀取路由和 staging CLI 已提交；正式金鑰後補，不啟用正式 backend、不驗證 Vercel。無遠端寫入管理 API，資料庫核准與發布仍由可信操作者處理。短期保留只完成有效工作集與退役預覽，不宣稱七天自動清除。

## Backend v0.7 交接

見 backend/repository/REMOTE_INTAKE.md。遠端接收預設關閉，SQL 005 為開發草案；管理端仍待正式 UI 串接。新增 service_role 必要寫入 grants，務必保持 market_private 不暴露 Data API，正式環境驗證權限及 advisors。只清理七天逾期接收副本，不刪核准歷史。無正式連線、無實際排程，不驗證 Vercel。

## Backend v0.8 交接

詳見 backend/repository/ADMIN.md。/admin/ 僅為靜態殼，不含秘密；所有管理資料透過獨立 bearer token 管理 API。SQL 006 開發草案，不是正式 migration。回復會暫停自動發布；設定及審核保留原因。未連線正式 Supabase、未建立實際排程，未清除核准歷史；不驗證 Vercel。

## Backend v0.9 交接

詳見 backend/repository/OPERATIONS.md。SQL 007/008 為開發草案，新增受控 operator 壓縮/清理 CLI，七天舊資料清理保留當前及上一可回復版本與引用例外，未發布草稿及備份另行管理。實際 Supabase migration/權限/advisors、限流、排程及正式資料流仍待 v1.0 驗收；不驗證 Vercel。

## Backend v1.0 RC 交接

由 BACKEND_RELEASE.md 開始。現有靜態網站不變；待指定 Supabase 專案、安全配置、正式 migrations、限流及實際 API/排程驗收後才能切換。不得在 Git 或聊天放入真實秘密。不驗證 Vercel 部署。

## v1.1 自主營運交接

讀 backend/repository/AUTONOMOUS.md。dev project cfmheaxlhyelkedafmul 已套用 20261208172131_market_days_admin_bootstrap；實際交易回滾測試通過，無測試快照保留。不得重播初始 migration。新政策 INTAKE_AUTO_POLICY=risk-v1 可選擇性發布，保守預設；INTAKE_BOOTSTRAP_ENABLED=true 僅首次管理初始化。尚未啟用正式 Vercel 環境或排程，秘密不應貼聊天。正式實際資料匯入與 HTTP 驗收待完成。

## 自主營運最終整合

API 模式建置不公開舊快照，開啟頁面定時重新取資料，失敗顯示暫不可用，保留收藏。管理介面顯示 36 小時未更新等營運警示；新增 `npm run data:send` 外部傳輸工具與狀態查詢。維護未確認立即停止後續清除。詳見 AUTONOMOUS.md。尚缺當期已驗證 JSON、首次初始化、實際 Data API HTTP 金鑰驗收、正式限流及維護秘密設定。不要重播 Migration 或直接使用 fixture 作為真實資料。ChatGPT 排程稍後另建，不驗證 Vercel 部署。

## 第二階段離站備份交接

GitHub Actions 備份憑證、通知、復原及排程驗證見 backend/repository/hosted-maintenance/OFFSITE_BACKUP.md。切換 Vercel 正式網站前須完成受保護 DEV 驗收。


## v1.1 活動預告 DEV 接續

候選與驗收證據見 [DEV 集中驗收](docs/DEV_ANNOUNCEMENT_ACCEPTANCE.md)。使用者須另行核准資料契約與發布。現行 GAS 原始碼及私人 DEV 基準需有授權存取，DEV 持久化收件、私人基準交接及正式定時證據仍待完成。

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


## 2027-01-01 — 攤費公開篩選

- 基底 main `04be179`。`public/data.js` 的 `fee=published` 改比對 `e.fees.visibility`，讓每日、整檔、每攤等已公開單位都符合「攤費已公開」；`dailyMin`、每日排序與自訂每日預算語意不變。
- 新增 `test/list-data.test.mjs` 資料回歸與 `e2e/market.spec.mjs` 快速條件案例。當日 Node 26.13.0，`npm ci`、`npm test` 366/366、正式建置 25 路由、fixture 建置 41 路由通過；Chromium 與 WebKit 以 Playwright 1.51.1 直接操作 fixture，兩者皆看到 13 個市集並可載入更多找到整檔費活動。本機未以官方 runner 重跑全套；GitHub Actions 對程式提交 `e2ae1dc` 的 `check` 與 `browser` 工作均通過。真機、完整無障礙與視覺驗收仍屬另行驗收範圍。
- 未修改資料快照、schema、API、後端或部署設定；未檢查或驗證 Vercel。儲存庫的 `public/data/markets.json` 是靜態建置與回歸用途，其 `asOfDate` 不能用來判斷 Beta 即時資料是否新鮮。


## 2027-01-01 — Beta 營運環境

- 使用者確認目前網站運行於 https://marketlist-beta.vercel.app/ ，並由使用者每日進入後台更新資料。此為專案現行營運分工，不表示本機提交已自動上線。
- 即時模式由建置設定 `MARKET_SNAPSHOT_API=/api/v1/snapshot`，前端讀取後台發布的同源公開 API；`requireLive` 模式不因 API 失敗而顯示舊版市集。儲存庫內的 `public/data/markets.json` 只供靜態建置、fallback 測試與固定 fixture 使用，不應為模擬每日更新而手工改動。
- 後續以前台共用程式、後台更新流程與公開 API 的實際行為為準；本文件不作部署成功或正式資料新鮮度判定。


## 2027-01-01 — UIUX 操作複雜度簡化

- 分支 feat/uiux-simplify-20270101，接續 #40 的攤費修正。public/list-data.js 新增狀態查詢純函式，找市集預設「目前可看」、有效招募、待確認、已截止、即將截止、候補與全部含已過期都由同一套規則計算。舊網址只有 status=all 時會如實選取「全部（含已過期）」。
- public/app.js 重整找市集、篩選、卡片、詳情摘要、首頁統計、行事曆日程與日期輸入事件；CSS 僅追加本次範圍覆蓋，沒有重建 v0.3 視覺或更改資料契約。縣市大區、縣市展開與搜尋、更多條件、卡片三項決策與行事曆展開後完整清單均有 Chromium／WebKit 行為測試。
- Node 22.23.1：node --test 367/367；正式建置 25 路由、fixture 建置 41 路由。Playwright 1.51.1 官方 runner：e2e/market.spec.mjs 在 Chromium 與 WebKit 共 74/74 通過，涵蓋 320/375/390/430/768/1024/1440 排版、焦點、對比抽樣、行事曆、收藏與日期輸入；SITE_URL 未設定。
- 完整本地 106 項套件曾見兩個未涉及本分支的 WebKit 環境失敗：管理 API credentials:omit 回傳 200 而非 403，以及首頁既有 Shift+Tab 焦點斷言；隔離重跑仍重現，未在本次修改，不能宣稱全套 106/106。實際 CI 以推送後結果為準；真機、完整讀屏、200% 縮放與視覺人工驗收仍待進行。
- 未修改公開資料、schema、API、後端、秘密或部署設定；未檢查或驗證 Vercel。Beta 仍由使用者每日後台發布，本機提交不等於已上線。
- CI 結果：推送後 GitHub Actions 對程式提交 2bebceb 的 check 與完整 browser 工作均 success；Linux Chromium／WebKit 共 106 項通過，本機兩個 WebKit 環境差異未在 CI 重現。正式結果以 GitHub Actions 為準，仍不代表真機或人工視覺驗收已完成。


## 2027-01-01 — Indexed 候選預檢

- 分支 fix/indexed-candidate-preflight。新增 scripts/preflight-candidate.mjs、backend/intake/indexed-preflight.mjs、test/indexed-preflight.test.mjs；package.json 新增 data:preflight。engine.mjs 匯出 changedPaths，validateIndexedProposal 僅改善錯誤為 indexed_existing_unknown_changed:<id>:<路徑>，政策不變；risk-policy.mjs 僅匯出唯讀 indexedRiskReasons。
- 命令：npm run data:preflight -- candidate.json [--base exact-bundle.json]。未指定 base 時只讀公開 Beta snapshot，標示 public-projection；sources.recruitmentSummary 等私人欄位會被公開投影移除，結果不能用來宣稱上傳就緒。精確模式不改輸入檔。
- 對 MARKET_DAYS_2026-12-25_to_2027-01-01_IMPORT_CANDIDATE.json 的公開重播：73 個不可變紀錄阻擋（70 verified/open或closed 被降為 unverified/null、3 個既有 unknown 有公開可見費用備註差異），20 個僅 recruitmentSummary 的投影敏感差異；還原不可變紀錄後新 18 筆中 10 安全、8 隔離（3 重複 identity/ID、3 venue null、1 公開貼文誤標 organizer_status 且已過期、1 舊查核日期），gate active_coverage_drop。未修改附件、資料庫、API 金鑰或部署。
- 完整驗證：Node 22.23.1 node --test 371/371、正式建置 25 路由；定點後台 intake/remote/risk 與 preflight 測試 37/37。使用者原始附件未改；另在不覆寫下產生 MARKET_DAYS_2026-12-25_to_2027-01-01_IMPORT_CANDIDATE_PREFLIGHT_SAFE.json，只保留公開基準下可安全新增的 10 筆 indexed 待確認紀錄。公開診斷為 manual-review-only、gate active_coverage_drop（局部批次）；仍須授權操作者用完整正式 bundle 預檢並人工審核，未上傳或發布。


## MD-QA foundation — 2027-01-02

獨立分支 feat/md-qa-foundation；基準 9ae1bfcc。新增 docs/md-qa 來源鎖定、執行安全規範及驗收矩陣。僅文件基礎，外部工具尚未安裝、相依性安全審查未完成、實際驗收 NOT RUN。維持既有 CI、核心憲法、安全契約及正式部署限制；後續須在隔離 fixture 環境驗證，未核准不得合併或部署。


### MD-QA source review and guideline integration

Vendored MIT Vercel guidelines at 434b7f9 with original license; source and bundled reference have identical Git blob SHA. Added REVIEW_PROTOCOL and updated source lock. Impeccable 4.13.24 and Agent Browser 0.45.1 manifests and Apache-2.0 licenses reviewed; native artifact and lifecycle audit incomplete. No CLI installation or browser acceptance; runtime tests NOT RUN. No production change.
