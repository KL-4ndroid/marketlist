# MARKET DAYS v1.1 — Phase 9 DEV review route and private native receipt candidate

基準：`eb1c1fa3392d10dd9072eca9a3872844c99b5c0e`。遵循 UI/UX 核心憲法 C01–C13 及半自動營運 v1.2。現行 bound-3、GAS 定時入口、Production 及原有前端皆不改；研究排程不啟用。無新服務、付費資源或資料交付。

## 已實作、尚未部署
- `api/market-announcement-review.js`：獨立 DEV review-only endpoint，`MARKET_INTEGRATED_REVIEW_DEV=1` 才啟用，另核對 VERCEL_ENV=preview、固定 DEV Supabase origin、target、bound-3、不同的既有 admin/receiver token。只有 admin token 可用，不允許 sender token。Vercel Deployment Protection 不移除。未設定 flag，直接 fail closed 503。正常 API 路由、worker 和資料庫完全不受影響。沒有新增環境變數實際設定。
- 固定 DB read RPC `market_read_bundle`，拒絕 rollback、非 schema 1.0.0、無效 base，前後兩次讀回核對。支援 Node request stream 及 Vercel 已解析 body；內層 candidate/evidence 原始 bytes SHA-256 一致。外層已解析 JSON 的原始排版不能復原；仍驗證重新序列化大小、內層原始 bytes 與輸入欄位。回傳 `baselineSource=server-reconstructed-db-envelope` 和 `databaseRead=true`；`baseRawSha256` 是伺服器重建封包，不是 Drive approved-base 原始檔雜湊；原 `network=false` 意指引擎不查網路來源，不代表 API 未讀資料庫。無 receipt/confirmation/stage/publish；不回傳原始快照。來源證據仍是提交者提供的主張，不是伺服器獨立實地查核。
- GAS helper 只組合手動 review request/response，不調用 UrlFetch、讀 Drive、建立 COMPLETE、觸發器或儲存憑證。日後須由可信操作員先固定真正的 DEV deployment origin（兩參數比對不是部署身分驗證），在 GAS 環境取得既有管理及 OIDC 身分；不得把 header/token 寫入日誌、前端或檔案。正式 GAS 401 尚未修復，本次未重新查核。
- `announcement-native-receipt.mjs` 從原始 bytes 重新執行嚴格預審，產生獨立 base/candidate/evidence/delta/proposal/manifest 六份 bytes；拒絕 hypothetical/indirect/lifecycle，plan hash 綁定原始檔案雜湊。只提供序列化，不傳送 SQL、不賦權。
- `013_announcement_native_review_receipt.sql` 是新 candidate，**尚未執行或做 PostgreSQL 語法／交易驗收**，不列入 schema bundle，不重播 010–012。私有 RLS table、no grants、owner-only invoker function；原始 bytes SHA-256、日期、同 run 重試、現行鎖定版本/epoch/hash、完整 baseline、保留 ID、嚴格異動及 exact merge。仍需要可信 Node canonical digest/證據重驗，SQL 不冒稱重現 JS canonical digest。此表不得由 API/sender/service_role/anon 寫入。未建立正式 receipt、未授權或呼叫 stage/publish/rollback，未改公開資料指標。

## 實測
本機 Node 22.16，原已驗證 subset 加上 18 個新測試，含 stream/parsed-body HTTP 迴路測試、注入唯讀 RPC 回應、DEV gate、admin/receiver 隔離、stale base、GAS VM request/response、native receipt bytes。總計 219/219（含 3 個需私人歷史 V18 檔的測試）；不提供歷史檔時 216 項預期。不是整個 repository build、雲端 RPC、PostgreSQL migration、實際 GAS 或瀏覽器驗收。沒有將歷史檔或測試資料上傳到收件資料夾。

## 仍須完成
1. 隔離 PostgreSQL 驗證 013、角色權限、唯一鍵、同時送件、跨日及 epoch 回退；核對現行 010–012 實際定義及 V18/E19 retention binding，不能重播或跳過。設定原始 dossier 私有保留/清理規範（目前未啟用、未定稿）。
2. 設計 owner-only approval/atomic stage+publish bridge：獨立人工核准綁定 receipt plan、重新核對六份 bytes、當日及最新 base；以 strict delta 呼叫既有 010 staging 並通過 011/012，不能把完整候選交給 012、不能改寫舊 report 或把 rehearsal 的 false 改 true 冒充核准。重用版本回復，提升 epoch。未完成且不得用 service role 代替 operator。
3. 新版真實 v1.1 baseline 與公開間接預告仍未解鎖；目前 route 僅初次 v1.0→v1.1 預審。實際 DEV/GAS E2E、全站 build、Jakub 瀏覽器與無障礙驗收、正式發布仍待完成。
