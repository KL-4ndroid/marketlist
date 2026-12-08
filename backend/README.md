# MARKET DAYS Backend v0.1 — 資料庫架構（尚未部署）

## 狀態與範圍

前端 v1.0 保持不變（正式資料仍讀 public/data/markets.json）。本階段提交 PostgreSQL schema 草案與隔離資料庫測試，不建立 Supabase 專案、不使用正式金鑰、不匯入正式資料、不開啟遠端 API。backend/sql/001_initial_schema.sql 是待驗證建表腳本，不是已執行的 Supabase migration；在指定專案及 CLI 確認後才建立正式 migration 並於測試環境執行。禁止對有既有資料的資料庫盲目重跑此腳本。

## 資料設計

| 表 | 用途 |
|---|---|
| market_private.import_batches | 候選 JSON、收集標籤、收到時間、雜湊、審查狀態／報告 |
| market_private.organizers | 可選擇經人工確認的主辦方 ID；不同名稱不自動合併 |
| market_private.markets | 永久活動 ID 與本站首次建立時間 |
| market_private.sessions | 永久場次 ID 及活動歸屬 |
| market_private.snapshot_versions | 完整 JSON、版本父系、審核人、審核時間 |
| market_private.market_revisions | 版本化活動及報名、地點、品類、費用摘要 |
| market_private.session_revisions | 版本化實際營業場次、獨立截止與跨午夜資訊 |
| market_private.fee_options | 費用方案、原始計價單位、排序位置 |
| market_private.source_revisions | 公開來源 URL、種類、可選公告與擷取時間 |
| market_private.market_changes | 變更類型、欄位路徑、前後值與證據 |
| market_private.publication_history | 發布／回復審計記錄 |
| public.market_snapshot | 單一正式快照；只提供已審核版本的完整 JSON |

既有 market/session ID 原樣使用（場次 ID 可含冒號）；organizer_id 先允許 null，原始 organizer_name 仍必須保留。完整快照為前端交換格式的權威值，關聯表為版本化查詢投影；保留 JSONB 原始資料避免轉換遺失欄位。初期接受重複儲存的成本；之後評估壓縮、保留政策、分頁 API。首次收錄時間為本站實際建檔時間，不冒充主辦公告時間。來源未提供公告或擷取時刻即 null；日期型期限存 date，不補 23:59；有時刻的期限存 timestamptz，原 JSON 保留原時區字串。費用未知為 null，免費為 0，單位不混算。場次組合不代表可單日報名。

## 權限

market_private 不列入 Supabase Data API exposed schemas，schema 與表均撤銷 PUBLIC、anon、authenticated、service_role 權限；內部表也開啟 RLS，未建立瀏覽器寫入政策。public.market_snapshot 僅授予 anon/authenticated SELECT 並開啟 RLS；沒有公開寫入權限。觸發器阻擋未核准版本、不同 payload 及核准版 payload 的改寫。使用 security invoker 而非 security definer；管理員仍須負責受控寫入。supabase 的高權限密鑰不得出現在前端、Git 或 public/，本版不授權 service_role 存取私有 schema；下一階段選擇最小權限的伺服器端 DB 角色、連線方式及受控匯入流程。

目前批准／發布守衛是基礎約束，未包含完整候選驗證、雜湊計算、版本投影一致性、核准凍結所有關聯列、發布鎖、交易化發布歷史及回復指令；這些屬 Backend v0.2。正式資料匯入與發布前必須補足。不要以手動 SQL 略過審核流程。

## 測試及連線

GitHub Backend schema checks 使用隔離 PostgreSQL 17 service，建立測試角色，套用 schema，使用固定 2026-12-07 fixture 驗證 35 活動、98 場次、費用、日期、跨午夜、發布守衛及匿名／登入角色的權限。交易回滾，無正式資料寫入。這是 PostgreSQL 層驗證，不取代實際 Supabase 的 RLS／Data API、advisors、migration 和前端 API 測試。正式專案版本、Data API 暴露設定與既有 schema 待確認。

後續只在指定開發專案透過 Supabase MCP 或 CLI 驗證。CLI 先執行 supabase --version、supabase migration --help，使用 supabase migration new 產生遷移檔後審查內容。連線設定由管理者在安全的環境變數或連線介面配置，不貼到聊天或 Git。SUPABASE_URL 與 publishable key 供未來公開讀取（本版未接）；DATABASE_URL 或最小權限 server credential 僅在伺服器端配置，勿把 secret/service_role 放入瀏覽器。本階段未使用任何正式金鑰。

## 下一階段

v0.2 先完成候選資料匯入、穩定 ID 比對、完整版本建構、重新查核與異動、缺漏保留、受控審核與原子發布／回復及交易測試。v0.3 再接公開 snapshot API 與前端回退，之後整合 ChatGPT 每日排程。會員、雲端收藏及通知暫不建表，保持現有本機功能。

官方參考：
- https://supabase.com/docs/guides/api/securing-your-api
- https://supabase.com/docs/guides/database/postgres/row-level-security

## v0.2 JSON 接收入口

v0.1 修正後 CI 已通過。新增 backend/intake/ 的共用驗證、保守增量預覽、本機權杖 API、手動上傳頁與本機收件紀錄。詳細用法見 intake/README.md。手動與自動接收均先待審核；正式自動發布、Supabase 持久化及遠端權限留待後續，不改公開前端。

## Backend v0.3 — 審核及發布

v0.2 三組 CI 已通過。本機 intake 支援管理權杖、核准、拒絕、保守且預設關閉的自動發布、基準版本衝突與發布 journal。SQL 草案 002_publication.sql 增加私有交易式發布函式與核准版投影凍結，並新增隔離測試。兩者尚未串接，正式 Supabase 仍無連線、無正式 migration；草稿投影產生、完整欄位級驗證、最小權限管理角色及回復需後續完成。前端與正式 JSON 維持不變。

## Backend v0.4 歷史、比較及回復

v0.3 三組 CI 均通過。新增本機完整版本、欄位差異、歷史下載、管理回復、回復後自動發布暫停及顯式恢復。操作序號避免相同內容雜湊的 ABA 衝突；舊 journal 需保有原始基準及收件才能重建。SQL 003_history.sql 新增交易式回復與 epoch-aware publish_reviewed_draft(draft_id,expected_version,expected_epoch,reviewer,reason)，內部舊函式仍僅可信 DB 操作者可執行，不供 API 呼叫。SQL 回復未接本機服務，雲端自動發布暫停／恢復需於正式 adapter 實作。未連線 Supabase、未執行正式 migration；完整欄位投影驗證、正式角色及後端 API 仍待開發。

## Backend v0.5 — 公開資料服務（本機）
上一版 v0.4.1 三組 CI 全通過。backend/public/api.mjs 掛於本機 intake HTTP server，匿名唯讀有效 snapshot、summary、markets、sessions、updates。只讀核准 current，不讀候選，明確公開欄位、動態有效性、ETag 與分頁 viewHash。API_SPEC.md 為已實作契約。前端可選同源 snapshot 並有 API 快取／靜態備援；預設靜態。正式 Supabase、正式同源路由、動態詳情路由與保留清理均待後續。未使用金鑰、不驗證 Vercel。
