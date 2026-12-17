# 未來 API 契約（草案，尚未實作）

目前 public/data.js 的 loadSnapshot(url, fetcher) 是替換邊界，讀取同源公開 JSON；無後端服務。未來 GET /api/v1/markets 應接受 q、region[]、city[]、category[]、eligible[]、status、from、to、fee、max、days、sort、cursor、limit，回傳 items、total、nextCursor、publishedAt、schemaVersion；GET /api/v1/markets/:id 回傳單一活動與場次，GET /api/v1/summary 回傳實際統計，GET /api/v1/updates 回傳異動，POST /api/v1/feedback 需驗證輸入與限制流量。正式切換時由 repository adapter 改接分頁 API，UI 不直接接資料庫。原始 status 與 derived status 分開；查核時間及發布時間分開；更新失敗保留前一有效版。不得在前端放管理金鑰。API 端點與分頁格式待後端設計確認。


## v1.0 後端交接補充（設計，非已存在端點）

第一階段建議 GET /api/v1/snapshot 回傳完整且與目前 schemaVersion 1.0.0 相容的公開快照，以 loadSnapshot(url,fetcher) 接入；不得將目前尚未支援的分頁 API 當成直接可替換的 JSON。未來採分頁時需額外 repository adapter 與頁面資料流重構。正式 API 可提供 ETag、版本識別與 publishedAt；304 及快取行為需由下一階段實作。資料交換為台灣日期及明確時區的 timestamp。已審核資料、候選資料、管理寫入及私人資料權限分離；更新原子發布。穩定 market/session ID 不隨每日快照重建，首次收錄與內容異動由真實歷史推導。詳細每日流程見 DATA_UPDATE_WORKFLOW.md。

## Backend v0.5 已實作：本機公開資料 API
本機 intake server (127.0.0.1:3200) 提供匿名 GET/HEAD；不需公開讀取權杖，管理與候選端點仍驗證權限。讀取已發布 journal 的 current（未發布時使用初始正式基準），每次依 Asia/Taipei 的實際時間執行 publicSnapshot；只輸出 schema 1.0.0 的明確公開欄位。初始發布時間未知則 null，不將 asOfDate 當發布時間。
- GET /api/v1/snapshot：完整有效快照，可為空。保持前端契約。
- GET /api/v1/summary：schemaVersion、asOfDate、versionHash、publishedAt、viewHash、coverage。
- GET /api/v1/markets：沿用前端 q、region、city、category、eligible（重複 query key）、status、from、to、days、fee、max、sort；status 預設 all（全部有效狀態）。limit 預設 50、上限 100；offset 預設 0；回傳 items（item、derivedStatus、nextDeadline、matchingSessionIds）、total、nextOffset 及 metadata。後續頁可傳 view=前頁 viewHash，變更時 409，重新查第一頁。不是 cursor 分頁。
- GET /api/v1/markets/{id}：有效活動、derivedStatus、nextDeadline；失效或不存在 404。
- GET /api/v1/markets/{id}/sessions：有效實際場次及 derivedStatus。
- GET /api/v1/updates：目前最近一次實質發布的仍有效活動新增、重新進入或內容異動摘要，僅公開 ID、名稱、類型、發布時間、公開欄位路徑；不含舊值、管理理由、候選檔、單純重新查核、自然到期或回復。初始版本及回復後為空。不聲稱是主辦公告時間，不提供歷史市集列表。
200 回應 ETag 依實際 body 計算、Cache-Control: public, no-cache, must-revalidate；If-None-Match 可 304。X-Market-Version 為已發布快照內容雜湊，X-Market-View 為有效資料與當下狀態／台灣日期的雜湊；即使發布版本不變，場次過期仍重新驗證。錯誤 no-store。未啟用跨來源 CORS。
前端新增 loadMarketSnapshot，可由正式 build 環境 MARKET_SNAPSHOT_API=/api/v1/snapshot 啟用同源 API（預設關閉）。成功空快照不得回退；失敗優先最近 API 快取，否則靜態備援，UI 標示來源並再過濾過期場次。固定 fixture build 維持靜態模式。v0.6 需接正式同源路由、動態新 ID 詳情路由與 Supabase repository，未完成前不要啟用正式設定。管理端永久清理未實作。

## Backend v0.6 同源串接準備

server-side Supabase repository 透過 service-only market_read_bundle RPC 讀核准版本，公開 API 保留 v0.5 契約。004 撤銷匿名原始快照讀取；API 路由與新 ID 詳情 shell 已配置，預設後端未啟用。環境變數與操作流程見 backend/repository/README.md。可信 DB operator staging CLI 預設 preview，--stage 才建立草稿，未提供遠端管理寫入。實際 hosted migration、權限及同源 routing 待測試。

## Backend v0.7 遠端接收

新增同源受權限保護的 POST /api/v1/imports、管理者 GET 收件及 preview、POST publish/reject 與 POST /api/v1/maintenance/receipts。詳細契約與排程交換見 backend/repository/REMOTE_INTAKE.md。遠端接收與自動發布預設關閉；以不同權杖決定 manual/automatic，接收權杖不可審核或清理。資料庫核准發布與版本更新為同一交易。未連線正式 Supabase。

## Backend v0.8 管理工作區

/admin/ 透過獨立管理權杖呼叫 admin/status、imports/{id}/review、admin/versions/{id}、admin/versions/compare、admin/rollback、admin/pause；其餘沿用 v0.7 接收及清理 API。詳見 backend/repository/ADMIN.md。SQL 006 為開發草案，管理 RPC 僅 service_role；回復與控制版本衝突保護。正式後端未啟用。


## v1.3 公開顯示規則

公開 snapshot 保留尚未結束且未取消的場次，報名過期不單獨退出公開集合。GET /api/v1/markets 沿用 status=all，可加 hideExpired=1 排除明確過期場次，保留混合活動其他符合條件場次。報名過期及未知期限為讀取端衍生語義，不新增 schema 或儲存狀態。
