# Backend v0.8 — 管理中心（待正式連線）

管理中心位於 /admin/。延續森系 UI，與公開市集網站獨立；不列入 sitemap，noindex/nofollow、同源 CSP、禁止嵌入。頁面本身為不含資料與秘密的靜態殼；所有管理資料均須經伺服器驗證管理權杖後取得。正式服務未啟用時不能登入，沒有虛構統計或假資料。

## 使用方式

先完成 backend/repository/REMOTE_INTAKE.md 與 SQL 001–006 的開發環境驗證及初始化。後續在指定 Supabase 開發專案建立正式 migration，配置 MARKET_DATA_BACKEND=supabase、MARKET_REMOTE_INTAKE=true、SUPABASE_URL、SUPABASE_SECRET_KEY、INTAKE_TOKEN 與獨立 INTAKE_ADMIN_TOKEN。自動發布預設關閉。管理權杖至少 32 字元，由管理者經安全方式配置；不提供給排程。瀏覽器只在當次管理頁記憶體保存管理權杖，清除輸入框、不存 LocalStorage、SessionStorage 或 cookie，離開或登出時清空資料並中止等待請求。已送達伺服器的寫入不保證能中止；請重新查詢狀態。此為單管理者 bearer token 方案，非 Supabase Auth 帳號、個人身分稽核或正式多使用者登入，正式上線前需確認限流、權杖輪替及安全存取。

## 工作區

- 總覽：當下有效活動/場次、目前版本及發布時間、待審核與舊基準數量。
- 接收：人工 JSON 上傳，使用管理權杖辨識 manual；最多 4 MiB。排程仍用獨立權杖。重複收件沿用原狀態。
- 審核：最近 30 筆接收紀錄及狀態篩選。依原基準與實際整合預覽比較，顯示新增、移出、異動、重新查核與待確認、完整前後值；下載 JSON，填寫理由並確認核准／拒絕。無實際更新或有衝突不能發布。舊基準須重新接收。
- 版本：最近 30 個曾發布版本、目前版本比較、歷史 JSON 下載、回復與操作理由；回復保留歷史且暫停自動發布，驗證 publication epoch。
- 清理：以實際時間計算已退出有效集合的活動及場次；七天收件副本先預覽再確認執行。並未刪除核准版本、原始 import_batches 或備份，未建立定時清理。
- 設定：顯示環境自動發布是否啟用；管理者可暫停或恢復，須填寫理由並驗證 publication epoch 和 controlRevision，另存控制操作歷史。環境未啟用時不可從 UI 開啟自動發布。門檻沿用 v0.7，不從 UI 修改。

## 新增管理 API（均需管理權杖）

GET /api/v1/admin/status：真實總覽、有效資料清理預覽、版本、發布及控制歷史，不回傳完整快照。
GET /api/v1/imports/{id}/review：原基準及預覽的真實差異（已清理則 410）。
GET /api/v1/admin/versions/{id}：已發布歷史 JSON。
GET /api/v1/admin/versions/compare?from=1&to=2：真實差異。
POST /api/v1/admin/rollback：targetVersion、expectedVersion、expectedEpoch（十進位字串）、reason。
POST /api/v1/admin/pause：paused（boolean）、expectedEpoch、expectedControl（十進位字串，初始 0）、reason。
寫入理由 1–500 字。競爭版本回 409，需重新整理。SQL 006 使用 security invoker、明確 grants、私有 schema 不得暴露；只授權 service_role RPC。控制紀錄與資料版本記錄分離，回復仍由交易處理。

## 驗收

v0.7 三組 CI 通過。v0.8 新增 PostgreSQL admin smoke、管理 API 測試及手機寬度 Chromium/WebKit 瀏覽器模擬 API 測試。隔離測試不等同正式 Supabase 或 Vercel 路由驗收。未設定實際金鑰、不執行 hosted migration、不驗證 Vercel 部署。後續 v0.9 優先安全與整合驗收、有效工作集實體壓縮及歷史保留策略；正式自動排程仍需安全傳送介面配置。
