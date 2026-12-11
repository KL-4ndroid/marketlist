# Backend v0.7 — 遠端 JSON 接收及排程交換（未啟用）

## 啟用前提
v0.6 三組 CI 全通過。先在指定開發 Supabase 專案審查並套用正式 migrations（目前 backend/sql/001–005 均為開發草案）；確認 market_private 不在 Data API exposed schemas、RLS、RPC grants 與 advisors，初始化一份已審核快照。不得直接套到既有正式資料庫。未提供金鑰時維持靜態公開網站。

新增 server runtime 環境變數 MARKET_REMOTE_INTAKE=true（預設關閉）、INTAKE_TOKEN、INTAKE_ADMIN_TOKEN（兩組獨立隨機權杖，各至少 32 字元）、INTAKE_AUTO_PUBLISH=true（預設關閉）。沿用 SUPABASE_URL、SUPABASE_SECRET_KEY、MARKET_DATA_BACKEND=supabase；所有金鑰只存安全的伺服器／授權整合環境。排程只取得接收權杖，不取得 Supabase 或管理權杖。service_role 具必要私有 schema 讀寫 grants，RPC security invoker；不得向 anon/authenticated 授權，不可把私有 schema 暴露或將 secret key 放入前端。正式上線前仍需限流、權杖輪替與稽核確認。

## 接收與審核 API
正式 HTTPS origin 由管理者提供，以下僅為路徑，不是已上線網址。
- POST /api/v1/imports：完整 schemaVersion 1.0.0 候選 JSON；application/json，Bearer 接收權杖（自動）或管理權杖（手動）。最大 4 MiB。mode 由權杖決定，不信任自訂來源標籤。201 新收件、200 同基準重送，401 無權杖、403 非管理操作、409 基準衝突／未初始化、422 無效資料、503 尚未啟用或資料庫錯誤。
- GET /api/v1/imports：管理者近期 30 筆摘要；GET /api/v1/imports/{id}：摘要；GET /api/v1/imports/{id}/preview：完整整合預覽，清理後 410。
- POST /api/v1/imports/{id}/publish 或 /reject：管理權杖、JSON {"reason":"核對來源及決策理由"}；重算候選與預覽 hash、檢查原基準 version/epoch；核准後同一交易建立草稿、投影、發布及紀錄。重送同一決策可讀既有狀態。待確認衝突不允許強制發布。
- POST /api/v1/maintenance/receipts：管理權杖、JSON {"apply":false} 唯讀清理預覽，true 清除逾期接收副本。不得給排程接收權杖管理能力。

自動發布預設關閉。啟用後仍只允許自動接收的當日重新查核、無新增或實質異動、無衝突、有效活動缺漏不超過 20%，不改標籤。首次初始化須人工審核。資料庫歷史回復會暫停遠端自動發布；本版尚無遠端恢復控制，須由受信任 DB 操作者在確認後處理。自動發布未確認時回傳 publicationUnconfirmed=true，請管理者查詢收件，不宣稱發布成功。手動上傳永遠待審核。

## 排程資料交換
每日 Asia/Taipei 產生完整候選 JSON，使用既有穩定活動/場次 ID、來源 URL、查核日期、原始費用及期限語義。只收集仍有效場次，不收錄已確認結束或取消活動；未再次找到的有效活動不等於取消。禁止虛構公告時間、報名狀態及查核日期；來源不可驗證時標示未知。使用原本完整 schema/labels，不把錯誤或空白結果當成候選快照。每日接收與網站部署分離。

排程若具安全 HTTP POST 能力，使用：
```sh
curl --fail-with-body "$MARKET_ORIGIN/api/v1/imports" \
  -H "Authorization: Bearer $INTAKE_TOKEN" \
  -H "Content-Type: application/json" --data-binary @candidate.json
```
需先確認實際 ChatGPT 排程/中介服務具有安全傳輸及秘密管理能力；本版不建立排程，也不假定 ChatGPT 可以直接發送 API。不能傳送時，下載 JSON 並由管理者使用同一接收 API（管理 UI 在 v0.8 串接；本機 v0.4 UI 保持本機）。接收回傳 id、state、summary，201 不代表正式發布。網路錯誤或 503 不盲目重送：同基準與候選內容去重，基準已變更時重新比對，可能得到新的 id。保存每日結果的摘要供查核；不記錄金鑰。

## 七天保存的範圍
公開 API 仍即時過濾所有失效活動。遠端收件保留七天完整候選、預覽、差異報告，從接收時間或最後審核時間計算；超過七天的副本可由管理者明確執行清理，未審核收件變 expired，保留 ID、摘要與審核紀錄。這不等同清理已核准版本、原始 import_batches 或資料庫備份。已核准歷史及外鍵目前保持，實體工作集壓縮與完整七天歷史清除尚需獨立遷移。未安裝 Cron、未刪除任何正式資料。

## 驗收
新增隔離 PostgreSQL 005 與 HTTP mock 測試。實際 Supabase Data API、Vercel routing、正式管理者認證及排程傳輸仍待驗收；不驗證 Vercel 部署。

## v1.1 DEV 活動預告交付預審（尚未啟用）

沿用 POST /api/v1/imports 及既有接收權杖；ChatGPT 維持 RESEARCH_ONLY，GAS 才能依獨立授權發送。候選 schemaVersion 必須為 1.1.0，並明確帶 X-Intake-Preview: announcement-v1.1。伺服器僅在 MARKET_ANNOUNCEMENT_PREFLIGHT=1、VERCEL_ENV=preview 且 SUPABASE_URL 精確等於已核准 DEV origin 時接受預審。未啟用或錯誤目標 503；不相容標頭／契約 422；缺基準或已發布基準不合契約 409。任何帶預審標頭的舊版候選不得落入既有自動發布路徑。

HTTP 200 的 mode=preview、outcome=review_only、writes=false、published=false、receipt=null 表示唯讀預審，不能歸檔為已收件／發布或更新核准基準。stageEligible 只表示草稿可進下一步審查；confirmation 綁定 baseVersion、baseEpoch、baseHash、candidateHash、proposalHash。不可使用舊確認重送到變更後的基準。GAS 遇到 409 announcement_baseline_invalid 應停止並保留原候選及檢查點，不反覆重試或補造查核日期。預審無持久化收件，不能假稱具有無人值守交付或持久去重能力。

2026-12-11 實際查核：DEV 已發布版本與私人 Drive 核准基準 canonical SHA-256 一致，42 活動、117 場次，schema 1.0.0；其中 7 筆 unverified 的 application.checkedOn=null，不符合現行 validateCandidate。已用真實基準在本機重現 409，未修改資料。須逐筆依可追溯招募來源修復或進行明確版本化契約遷移，不得以快照日期冒充招募查核日，不得移除既有活動 ID 或自動降級安全規則。新版 GAS 實際送件及部署設定尚未啟用；原正式流程、發布鎖維持不變。

### 歷史未知值的獨立唯讀預審（DEV，尚未啟用／核准）

沿用同一 POST /api/v1/imports，僅 X-Intake-Preview: announcement-v1.1-retained-review 明確進入歷史保留預審；原 announcement-v1.1 模式仍嚴格拒絕不相容基準。既有 Preview/DEV origin/接收授權及預審環境閘門維持不變。伺服器固定核對已核准歷史基準 versionId=11、epoch=11、action=publish、完整 canonical SHA-256 與七筆逐筆雜湊（retained-review-policy.mjs），不接受候選提供的例外名單。任何不同基準或回復均回傳 409 retained_baseline_binding_mismatch，不自動更新名單。

完整新候選先走現行嚴格驗證；歷史 ID 更新（即使已取得證據）、跨 ID 場次歸屬衝突或相同正規化活動名稱／主辦／縣市均保留待操作員審查。原風險引擎處理非歷史未知的子集，再重新合併原樣保留的七筆，核對原 ID、套用內容、場次 ID 唯一及完整基準涵蓋率，保留原引擎的所有阻擋理由。子集風險門檻可能比全量更保守；此模式不代表已批准新資料契約。

回應固定 mode=preview、outcome=review_only、stageEligible=false、writes=false、published=false、receipt=null、confirmation=null；reviewBinding 僅供核對版本與雜湊，不能用於既有草稿／發布確認。reviewReady 只說明審查預覽未發現其他阻擋，仍帶 retained_contract_requires_operator_approval。不得用作 GAS 成功收件、更新基準或解除發布鎖的訊號。

本輪 Node.js 22 實際執行 retained-review-policy.test.mjs 11/11 通過，使用受控模擬引擎輸出；另用私人真實基準驗證 42 活動／117 場次／7 歷史活動／19 歷史場次原樣保留。沒有將私人 JSON 提交至 GitHub。真實引擎接合及六項新增整合測試已提交，但本機完整專案取回受 DNS 限制，尚未執行整合測試或雲端 HTTP 驗收。未修改資料庫、正式流程、GAS 或環境設定。

#### 2026-12-11 後續驗收與 Codex 交接狀態

GitHub clone 仍受本機 DNS 限制，但已逐檔取回接合所需原始碼並核對 Git blob hash，使用 Node.js v22.16.0 重新執行 retained-review-policy.test.mjs 與 retained-announcement-draft.test.mjs，17/17 全數通過（含原本未執行的六項真實引擎接合測試）。新增 scripts/verify-retained-baseline.mjs 可對私人核准基準重現原始事件內容雜湊不變、42 活動／117 場次、7 歷史活動／19 場次，以及真實 delivery 模組搭配模擬唯讀 RPC 的無異動預審、嚴格模式 409、舊序號 409、PROD 503、歷史空值候選 422。此腳本固定使用歷史重現日期，禁止用它當新研究或正式候選。

最新已驗證的動態 Preview 對應 d59eaee3b14ade8d8ab8bb64bf6a88213a3ce1e8，GET /api/v1/summary HTTP 200，schema 1.0.0，42/117，versionHash 與 DEV Supabase 版本 11、epoch 11 一致；release_enabled=false、v1.1 歷史版本 0。此證據不表示新版收件已啟用，不表示已進行實際 HTTP POST 或瀏覽器驗收。

仍待 Codex：完整 npm test/build 及瀏覽器回歸；正式版本化歷史保留、具可信授權與基準／雜湊核對的 DB 發布、回退及後續收件；GAS 原始碼／專案授權確認、DEV 唯讀 HTTP 實際交付、持久化收件、重複與不確定結果續接、完整基準交接及定時無人值守驗收。不得把 preview/review_only 當成功收件，不得放寬正式發布鎖，PROD 另行授權。
