# Backend v0.6 — Supabase repository 與同源路由（尚未啟用）

## 狀態
v0.5 三組 GitHub CI 通過。v0.6 增加資料庫 repository、唯讀 Vercel Function 路由與受信任 DB 操作者的 staging CLI。現有網站仍為靜態 JSON；未設定真實金鑰、未套用 hosted migration、未部署驗證。SQL 001–004 為待轉正式 migration 的開發草案。不得盲目重跑既有資料庫。

## 讀取及安全
004_repository.sql 收回 public.market_snapshot 的 anon/authenticated 原始資料讀取權限；只允許 server-side service_role 呼叫 security invoker RPC public.market_read_bundle()，取得核准 current、前一發布版本、已知 ID 及必要發布識別。不回傳審核人、理由、候選資料。service_role 僅對該 schema 及必要欄位授權，仍須確認 market_private 未列為 exposed schemas；Supabase secret key 本身具高權限，禁止用於瀏覽器或公開程式碼。API 每次讀取過濾有效場次；只輸出公開欄位。RPC 未有正式發布時 API 503，不假造初始快照。

配置（僅於實際測試環境、經確認後）：
- SUPABASE_URL：HTTPS 專案 origin。
- SUPABASE_SECRET_KEY：sb_secret_ 開頭的伺服器金鑰；只存 Vercel/server runtime secret，不使用 NEXT_PUBLIC_。本版以 apikey header 呼叫 Data API，不把 secret 當 JWT。暫不支援 legacy key。
- MARKET_DATA_BACKEND=supabase：啟用 server-side API（預設關閉）。
- MARKET_SNAPSHOT_API=/api/v1/snapshot：build 時 opt-in 前端同源讀取（預設關閉）。
啟用前先完成隔離 Supabase migration、RLS/advisors 與實際測試，再設定環境變數；不需要把金鑰貼到聊天或 Git。

vercel.json 新增六個唯讀 API 路徑的 rewrite 及新活動詳情 shell fallback。既有靜態詳情優先，動態新 ID 以 client render（noindex）補足；正式動態 SEO/sitemap 尚未實作。未啟用 backend 時 API 回 503，前端正常使用靜態 JSON。Vercel 實際 routing 與部署未驗證。

## 受信任操作者寫入
已安裝 psql 並配置明確 PGHOST/PGUSER/PGDATABASE、PGPORT、PGSSLMODE=verify-full 及可信 CA（必要時 PGSSLROOTCERT）；使用安全環境變數或 .pgpass（不可提交 Git）。以可信 DB 操作者角色運行。CLI 預設唯讀預覽、與已核准資料比較、衝突拒絕，不寫入。顯式 --stage 才以單一交易建立 import batch、draft snapshot、穩定活動/場次 ID 與關聯投影；仍未核准或發布。首次建立可由經人工核對的完整候選初始化。

```sh
npm run data:stage -- candidate.json
npm run data:stage -- candidate.json --stage
```

審核後由可信資料庫操作者使用既有五參數 publish_reviewed_draft(draft_id,expected_version,expected_epoch,reviewer,reason)；保留 baseVersion/baseEpoch（首次 null）。不可將此函式暴露給 Data API；尚未提供正式遠端匯入、管理者登入或 publish HTTP endpoint，不要直接提供 DB 憑證給 ChatGPT 排程。v0.7 再整合安全收件與審核寫入。

## 有效資料保存
公開 working view 即時剔除失效場次；autoGate 的 20% 缺漏判定改用有效活動，而非累積歷史。CLI 預覽回傳 retiredMarkets/retiredSessions、activeEvents/activeSessions 和建議 recoveryWindowDays=7。這不是實體清理，也未建立七天自動刪除任務。核准歷史仍保留；下一階段需在確認可回復版本、外鍵、備份及稽核後實作有期限的工作集壓縮/清理交易。

## 驗收
新增 Node repository HTTP mock、staging preview、retention test，以及隔離 PostgreSQL 004 schema 測試。前者不等同真實 Supabase REST API。後者在舊 schema smoke tests 之後執行，驗證原始資料權限收回、未發布草稿不可讀與實際關聯投影。正式 Supabase、Vercel 部署不驗證。

官方文件：
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/api
- https://vercel.com/docs/project-configuration/vercel-json
