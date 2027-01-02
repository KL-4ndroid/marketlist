# Changelog

## 0.1.0 — 初版開發分支

- 加入原始規格與 35 活動、98 場次快照。
- 實作 P0 核心頁面及靜態公開資料 adapter。
- 回報改為本機草稿（無後端）；保留來源狀態與推算狀態。
- 新增測試與 CI 設定；驗收、正式 API 及部署未完成。

## 0.1.1 — 驗收強化

- 修正已截止場次日期篩選與行事曆一致性。
- 台／臺及多詞搜尋、可移除篩選、窄螢幕樣式。
- SEO 靜態內容、OG、正式網域設定及 sitemap。
- 增加 Playwright Chromium/WebKit 瀏覽器測試與截圖報告；結果待確認。

## 0.2.0 — 文創刊物視覺

- 紙色、墨綠、陶土及襯線標題，原創市集攤位線畫。
- 首頁小報統計列、近期市集優先、編輯式卡片與索引。
- 新品牌標識、線形導覽圖示；不增加外部資源或後端。
- 不再驗證 Vercel 部署狀態（使用者指定）。

## 0.3.0 — 森系市集生活風

- 原創小鎮市集風景插圖、公告欄式搜尋入口及日期快捷篩選。
- 苔綠、奶油米、木色與低飽和陶土色，溫潤字體、卡片與導覽。
- 保持所有既有資料與功能，不使用遊戲官方素材，不增加後端或外部資源。

## 0.4.0 — 首頁 UX 與資訊架構

- 縮短首屏插畫與 Header，四個快捷入口；急件置前、統計置底。
- 首頁精簡截止卡、日期切換及近期列表；實際可報名場次排序，急件去重。
- 依明確可報名商品類型探索，隱藏尚無資料的異動區。
- 維持 v0.3 森系風格、原資料及既有路徑；新增單元與瀏覽器測試。

## 0.5.0 — 找市集 UX

- 搜尋置頂、常用招募狀態快捷入口、可移除篩選及清楚排序。
- 行動版篩選底部面板、桌面置中面板；草稿結果數、取消及套用。
- 依匹配場次顯示日期、攤費比較依據、精簡列表及空狀態。
- 新增資料呈現單元測試與瀏覽器測試；保留原資料與森系視覺。

## 0.6.0 — 市集詳情 UX

- 活動摘要四項決策資訊、快捷區塊導覽。
- 資格、費用與保證金、實際場次及來源查核重新排序。
- 手機固定報名收藏、桌面 sticky 操作欄；依狀態調整官方入口。
- 新增詳情資料測試與 E2E；保留既有資料和森系 UI。

## 0.7.0 — 市集行事曆 UX

- 森系出攤手帳，活動日期與報名截止雙模式、月曆／週曆／日期列表。
- 日期去重市集數、收藏標記、期間統計、實際場次與期限明細。
- 只看收藏、搜尋篩選、URL 保存日曆狀態；未知期限另提示。
- 新增日曆資料單元測試與 E2E；維持原始資料和 API 契約。

## 0.8.0 — 收藏與出攤手帳

- 收藏摘要、報名進度、分類、備註與搜尋排序。
- 有效期限急件、收藏行事曆、資料暫缺保留紀錄。
- 舊收藏相容、私人紀錄本機保存、取消收藏前確認。
- 新增單元及 E2E 測試；不增加後端及通知。


## 0.9.0 — 全站整合與品質驗收

- 修正私人紀錄表單命名衝突，使用 dialog 表單避免意外 GET；強化實際儲存及重新載入測試。
- 修正詳情場次測試預期（原始資料為四筆）；保留全部場次。
- 詳情返回來源頁、列表載入筆數及捲動恢復；返回快取頁時重讀收藏。
- 網路、快取、靜態建置共用資料結構驗證；錯誤可重試。
- 改善日期篩選驗證、觸控尺寸、焦點與固定操作列；擴充全站七種寬度測試。


## 1.0.0 — 核心前端定版

- v0.9 已確認 31/31 單元及 32/32 瀏覽器測試通過，41 靜態路徑建置成功。
- Favicon、網站及頁面 metadata、分享文字與 modulepreload；保留正式網域未設定時的索引保護。
- 固定回歸 fixture、獨立 dist-test 與 port 3100；正式快照驗證保持獨立。
- 唯讀候選資料審查指令與每日更新規範、後端交接；沒有自動發布或資料庫。
- 新增 SEO、建置、資料更新與壓縮資源預算測試；v1.0 CI 以實際執行結果為準。

## Backend 0.1.0 — Schema 基礎（未部署）

- 私有候選、版本、活動／場次、費用／來源、異動及發布歷史資料表。
- RLS、明確 grants、核准版本及公開 payload 守衛。
- PostgreSQL 隔離測試 workflow，保留前端 v1.0 與正式 JSON。

## Backend 0.2.0 — JSON 接收與增量預覽（本機版）

- 手動上傳頁、權杖 API、相同候選與基準去重、原子保存本機待審核紀錄。
- 驗證期限、費用、來源、場次，保留暫缺活動，疑似衝突暫緩，重算完整快照預覽。
- 新增 HTTP 與資料引擎測試；不發布正式 JSON、不連線 Supabase。

## Backend 0.3.0 — 審核與發布（本機及 SQL 草案）
- 接收／管理權杖分離、手動核准及拒絕、可選保守自動發布。
- 基準版本衝突保護、原子本機 journal、後續更新依本機最新版本。
- 私有 PostgreSQL 交易發布函式、核准投影凍結及隔離測試；尚未接正式資料庫。

## Backend 0.4.0 — 歷史、比較、回復
- 完整快照雜湊保存、舊 journal 可驗證重建、欄位及場次差異。
- 管理專用歷史 API、比較下載、回復與自動發布暫停／恢復。
- 操作序號防止回復後舊收件發布；SQL epoch 與交易回復草案、隔離測試。

## Backend 0.4.1 — 滾動有效資料

- 公開資料依時間及招募期限清理，跨午夜依實際結束時間，統計重算。
- 全站及正式靜態建置共用有效快照；保留私人收藏紀錄。
- 匯入允許省略已失效舊場次，仍保護有效場次；原始及歷史資料不永久刪除。

## Backend 0.5.0 — 公開 API（本機）
- 匿名唯讀 snapshot、summary、markets、sessions、updates，動態排除失效場次。
- ETag、版本及有效 view hash、查詢分頁衝突保護、公開欄位白名單。
- 前端可選同源 API，失敗使用最近 API 快取或靜態備援；有效空快照不回退。
- 新增 HTTP 和 loader 測試；正式 Supabase 及部署未執行。

## Backend 0.6.0 — Repository 與路由準備（未啟用）

- Supabase server-side 讀取、原始快照匿名存取撤回、RPC 權限隔離。
- 同源唯讀 API rewrite、新活動詳情備援 shell，維持靜態預設。
- 可信 operator SQL staging 與 dry-run CLI、有效缺漏門檻、清理預覽。
- 新增隔離 SQL 和 HTTP mock 測試；無 hosted migration、遠端管理發布或永久刪除。

## Backend 0.7.0 — 遠端接收與更新（未啟用）

- 收件及管理權杖分離、遠端 JSON 接收與預覽、資料庫交易式核准／拒絕。
- 保守 opt-in 自動發布、回復後暫停、基準 epoch 衝突保護。
- 七天遠端接收副本清理預覽與執行端點，保留審計摘要及核准版本。
- 排程交換文件、SQL 005 及 HTTP 測試；未部署正式服務或建立排程。

## Backend 0.8.0 — 管理工作區（待啟用）

- 獨立森系管理頁、管理權杖只存記憶體，登出清空資料。
- 真實總覽、上傳、審核差異、發布／拒絕、歷史比較、回復、控制操作與七天收件清理。
- SQL 006 私有管理權限與控制稽核；隔離 PostgreSQL、HTTP 和瀏覽器測試。

## Backend 0.9.0 — 安全與有效資料維護（開發版）

- SQL 007/008 有效工作集壓縮及七天歷史內容清理、版本確認、保留回復與稽核。
- operator CLI 預設預覽，合法零場快照可接收後續候選，超長 URI 與無效候選提前拒絕。
- PostgreSQL、Node 回歸測試；未連線 hosted Supabase、未排程或刪除正式資料。

## Backend 1.0.0-rc — 啟用準備

- 安全環境設定範本、唯讀 preflight、八份 SQL 可重現安裝包及重播保護。
- 首次快照人工確認後交易式初始化，拒絕覆蓋既有版本。
- 每日維護入口預設預覽；寫入需顯式 opt-in 與 TLS，未設定定期排程。
- 新增 Node 及隔離 PostgreSQL 驗收，無正式 hosted migration 或上線。

## Backend v1.1 — Autonomous operation candidate

- 新增 opt-in risk-v1 自動新增／異動、隔離、部分發布、正常無異動收件終結、同基準重試與 sender status。
- 管理中心支援未初始化登入、首次預覽及確認、隔離查詢、最近自動接收。新增 SQL 009 及 dev Migration，已以交易回滾方式驗證。
- 維護手動 dispatch 待安全設定，無排程；來源證據為收集端聲明，未獨立驗證。正式 HTTP、初始真實 JSON 與正式環境仍待驗收。

## 第二階段離站備份

- 新增 Ubuntu 定時及手動備份工作、隔離復原檢查、私人 Drive 完整讀回與保留試算。
- 正式排程以手動驗收及後續實際 schedule 記錄為準。


## v1.1 DEV — 預審與操作員候選

- 預審標頭只進 imports POST，保留普通收件行為。
- 新增可信歷史保留綁定與操作員草稿／發布候選。現行預審與一般 schema bundle 維持。
- 修正手帳回歸的過時欄位名稱及網址，補活動預告的雙瀏覽器五頁與七寬度測試。

- 加深首頁快照與詳情小字的既有色系。Chromium 在兩種寬度、五頁共十個組合驗證對比修正。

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

## 2027-01-01 — 攤費公開篩選修正

- 「只看攤費已公開」與攤費選項改依來源公開狀態，不再限定必須有每日單價；整檔、每攤等已公開費用不再被排除。
- 每日攤費排序與自訂每日預算仍只比較每日金額，不換算其他單位；新增資料層與 Chromium／WebKit 互動回歸。
- Pull request #40 的程式提交 `e2ae1dc`：GitHub Actions `check` 與 `browser` 工作通過。


## 2027-01-01 — UIUX 操作複雜度簡化

- 找市集：單一招募狀態選單統一數字口徑；四個目前條件入口；核心篩選優先、更多條件收合、縣市可搜尋；精簡卡片與主要動作。
- 詳情首屏收斂為四項決策值；首頁統計改三項；行事曆忙碌日漸進展開；Safari 日期選擇器同時處理 input 與 change。
- 保留原始資料、完整場次、費用單位、來源與推算分離、收藏、URL 與既有頁面；新增跨瀏覽器回歸案例。
- Pull request #41 程式提交 2bebceb：GitHub Actions check 與完整 browser 工作通過（Linux Chromium／WebKit 106 項）。


## 2027-01-01 — Indexed 候選預檢

- 新增 data:preflight 唯讀 CLI 與可測試模組，逐筆指出既有已查核降級、既有待確認改寫、投影敏感欄位、新索引證據不足、重複 ID、日期失效及 risk gate。
- indexed_existing_unknown_changed 錯誤加入活動 ID 與差異路徑；未放寬後台驗證或自動發布政策。


## MD-QA foundation — 2027-01-02

獨立分支 feat/md-qa-foundation；基準 9ae1bfcc。新增 docs/md-qa 來源鎖定、執行安全規範及驗收矩陣。僅文件基礎，外部工具尚未安裝、相依性安全審查未完成、實際驗收 NOT RUN。維持既有 CI、核心憲法、安全契約及正式部署限制；後續須在隔離 fixture 環境驗證，未核准不得合併或部署。


### MD-QA source review and guideline integration

Vendored MIT Vercel guidelines at 434b7f9 with original license; source and bundled reference have identical Git blob SHA. Added REVIEW_PROTOCOL and updated source lock. Impeccable 4.13.24 and Agent Browser 0.45.1 manifests and Apache-2.0 licenses reviewed; native artifact and lifecycle audit incomplete. No CLI installation or browser acceptance; runtime tests NOT RUN. No production change.
