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
