# MARKET DAYS v1.1 DEV 集中驗收

基準為 `faf63caabffd3bbbc39ea7508a2374bc7a09d709`。工作分支為 `feat/market-days-v1.1-announced-dev`。本輪資料契約為待核准候選，既有線上預審保持唯讀。

| 範圍 | 證據 | 結果 |
| --- | --- | --- |
| 全量 Node 22 基準 | `npm test`、`npm run build` | 226/226 通過，靜態建置 41 routes |
| 候選 Node 22 | `npm test`、靜態／API 模式 `npm run build` | 230/230 通過，靜態 41 routes、API 6 routes。API 建置無舊靜態快照 |
| 預審 HTTP | `node --test test/announcement-http.test.mjs` | loopback 實際 HTTP 驗證兩標頭的授權、方法、格式、大小、409/422/503、重試與無寫入。RPC transport 受限於 fixture。固定歷史保留標頭以不同基準驗 409，原私人基準正向證據沿用交接包 |
| 010 及 011 | `node scripts/verify-retained-release-db.mjs /local/pglite/dist/index.js` | 獨立 PostgreSQL 18.6 通過草稿鎖、權限、投影、運作中版本不可變、舊 epoch、回退及演練還原 |
| 012 候選 | 同上 | 驗證私有綁定、候選嚴格驗證、覆蓋率、精確保留、綁定錯誤、v1.0→v1.1→下一筆 v1.1→v1.0 回退。演練資料庫位於本機記憶體 |
| 瀏覽器 | `npx playwright test e2e/market.spec.mjs e2e/announcement.spec.mjs` | Chromium／WebKit 共 48 通過。涵蓋五頁、七寬度、長名稱、跨年多場次、公告／招募分離、鍵盤焦點、44 px、reduced motion、reserved 轉回 planning、裝置端收藏及回到篩選後清單 |
| 無障礙抽樣 | Chromium＋axe-core 4.10.3，390／1440 px，各五頁 | 修正首頁快照及詳情小字的對比不足。重測 10 個頁面組合未回報 automated violation，仍有人工覆核項。真實手機、讀屏、瀏覽器縮放及全站 WCAG AA 待驗 |
| GAS／Drive／定時 | 實際 DEV Apps Script | BLOCKED_ENV。已在私人 DEV 收件資料夾確認核准基準、來源證據與 REVIEW-ONLY 檢查點。現行 Apps Script 專案與原始碼尚無可用存取。未修改 GAS、檢查點、排程或 Drive |

基準 browser 有兩個失敗，同一手帳案例使用已改名的欄位和舊收藏行事曆網址。更新成現行 UI 預期後兩引擎通過。HTTP 專項發現預審標頭可落入其餘路由的普通處理，現於同一授權檢查後、建立 RPC 前，以 405 擋住非 imports POST。既有未帶預審標頭的收件和管理路徑維持原有語義。對應 C03、C08、C09、C10、C11、C13。

## 契約候選及核准差異

- 既有發布版本和全域 epoch 是當前授權基準。新私有資料表另保存原始核准 version、epoch、canon SHA-256 及逐筆雜湊。操作員規劃器對照原固定審查證據，公開候選或收件者沒有提供例外的介面。
- 新候選仍全份嚴格驗證，未核實的新紀錄仍拒絕。僅保留原樣歷史列。舊 ID 更新、跨 ID 重複、場次歸屬與完整覆蓋率依既有 hold／risk 規則。歷史異動需要真實證據與獨立人工核准流程，本候選未開放更新歷史保留列。
- 經過操作員確認的草稿仍使用 010 諸項檢查。發布交易核對 provenance 與候選／提案雜湊，接著重用 011 核對版本、投影和原子更新，同一交易延續可信原始綁定。退回 v1.0 後舊 epoch 失效。重啟收件與重新綁定須重新確認。
- 012 僅置於候選資料夾，未進一般 schema bundle。線上保留預審仍為 `review_only`、`receipt=null`、`confirmation=null`。DEV 011、012 套用與公開 v1.1 尚未核准。
- 核准前需選定維運者、確認資料保留策略及現行私人 DEV 基準，審核原始 hash。先保留 010 鎖，核對已找到的現行 GAS 原始碼及 checkpoint。再按 011、012 的相依性安排隔離寫入／發布及回退演練。GAS 持久 receipt、GAS retry 與狀態輪詢、私人 Drive 原子交接及排程都須有獨立 DEV 實測證據。正式契約與正式站另行核准。

## DEV Sender 實證

既有 Apps Script 專案保留一個 runMarketDays 時間驅動觸發器。新增的手動探針來源保存在 backend/gas/AnnouncementPreviewDev.gs，沿用既有 DEV 身分、Drive 唯讀範圍與受保護 Preview。實跑得到 ANNOUNCEMENT_DEV_GET_VERIFIED，其後實跑預審入口得到 ANNOUNCEMENT_DEV_NO_COMPLETE_HANDOFF。沒有發送 POST，原有排程入口與 checkpoint 未改。最近一次全量測試曾遇 loopback HTTP socket 連線錯誤，停用短命 fixture 的 socket 重用後，兩組 HTTP 13/13 及完整清單 230/230 通過。
