# Muse 隔離驗收交接 — STATE 04B
基準 6e19b86b1df158cc8e7f5d78af65efc684cb7de9（原 ZIP，未逐檔核對遠端）。NO-GO / 04C HOLD。禁止正式服務、部署、Migration、遠端寫入。使用無憑證隔離環境、假 token、假素材與 mock API；阻擋所有非 loopback 網路（套件安裝另行在可信環境完成）。

## 啟動
Node >=20.9.0；建議 Muse 已驗證的 24.22.1。先提供與 package.json 相符的實際 package-lock.json，核對 sharp 0.35.6、registry tarball、integrity、平台 optional dependencies，再 npm ci。現有 package.json 未宣告 Playwright；在獨立測試工具環境安裝可信 @playwright/test 並提供可解析模組及 Chromium/WebKit，記錄版本；不要假稱 npm ci 自帶瀏覽器。npm test；npm run build；npm run dev:test（fixture loopback 3100）；完整既有 E2E 使用 npx playwright test（先停止手動 dev:test，config 自啟服務）。廣告專屬測試需 Muse 新增 mock route/fixture，不是現有套件已覆蓋。禁止使用真實 API 或正式環境變數。

## 驗收清單（均待 Muse）
- [ ] Sharp lockfile 核對及 npm ci；原生 PNG/JPEG/WebP、canonicalImage >=320x80、旋轉/縮放、拒絕動畫/過大/無效圖；記錄版本與平台。
- [ ] 管理登入、讀取、儲存、目的地確認（長網址、Punycode、取消零 POST）、登出清理及未授權零 IO；假素材預覽及 blob 釋放。
- [ ] 緊急停用最新 revision、409 不覆寫、已停用零 POST、讀取失敗零 POST。
- [ ] 公開設定 disabled/error/timeout、60 秒查核（完成後計時）、10 秒逾時、隱藏撤除、返回重新驗證、舊回應不得覆蓋；不變設定不重掛 DOM。
- [ ] 台灣午夜到期撤除；REV-19 未開始素材不公開，開始後下一次成功查核顯示（正常約 60 秒加請求時間，休眠不保證）；記錄實際延遲。
- [ ] REV-20 聚焦廣告撤除時焦點不遺失、Tab 順序可預測；量測 CLS、捲動位置、列表操作不跳動；失敗登錄，不自行擴功能。
- [ ] 320/375/390/430/768/1024/1440px、200% 放大、44px 操作、對比、鍵盤、reduced motion、長網址確認視窗；Chromium/WebKit。
- [ ] Google 設定注入仍零第三方 script/network；收藏/管理/回報不顯示廣告；同源圖片、sponsored/noopener/noreferrer。
- [ ] 舊備註不顯示/搜尋/編輯；僅舊備註取消收藏也確認，取消不改資料，確認保留可下載舊備註；獨立刪除確認保留分類進度；無私人資料網路傳送。
- [ ] 既有地區篩選、返回位置、行事曆、手動上傳 mock 回歸。
- [ ] 提交測試版本、環境、每項 pass/fail/blocked、trace、截圖、網路攔截紀錄、CLS、lockfile SHA256；不得把 mock Rewrite/SQL 當真實 DEV 驗收。

## 未結案
REV-03 lockfile 與候選原生驗收；REV-04–07 本機結案但瀏覽器待驗收；REV-12 外部可信度；REV-14 SQL 實際權限/交易；REV-15 回復演練；REV-16 真實 Rewrite；REV-18/19/20/21 E2E；完整 PR 差異及來源核對；Preview 環境隔離、SQL011、Storage、正式 HTTP、私人資料隔離與既有安全阻塞。NO-GO，04C HOLD。

## Follow-up candidate
Apply the new cumulative patch to original base, not on top of the old patch. Node engines >=20.9.0 added; regenerate lockfile metadata in Muse and report new SHA256, verify npm ci and exact sharp integrity. Retest focused banner and partner removal on disable, expiry, failure, hidden tab, replacement and image error; verify adjacent heading or main focus, no unrelated focus stealing, no navigation, tabindex cleanup, scrollY and CLS before/after at seven widths. Measure insertion and removal separately, including mobile image ratio; no permanent empty slot when disabled. Report residual CLS rather than assuming improvement. Prior 331 tests; new local 332. WebKit and cookie gate remain blocked unless authorized environment supports them. No real network or production credentials.
