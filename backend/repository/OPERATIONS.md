# Backend v0.9 — 安全驗收與資料生命週期

## 有效工作集

SQL 007 與 Node operator CLI 實作可信資料庫操作者的交易式壓縮。以實際 Asia/Taipei 時間重新計算公開有效場次，資料庫再獨立驗證投影；僅允許自然到期、已取消或依既有七天招募期限規則失效的場次退出。不修改原資料 asOfDate、checkedOn、穩定 ID 或有效內容。若有效資料為零，受控維護可發布空快照；一般候選空白仍拒絕。舊基準與預覽不一致時拒絕，避免覆蓋新資料。

```sh
npm run data:compact
npm run data:compact -- --apply <confirmation> "確認已失效場次"
```

上述指令預設唯讀，需指定 PGHOST、PGUSER、PGDATABASE 並安全配置 DB 連線。apply 需最新預覽 confirmation 及理由，操作仍須通過 SQL 版本與內容檢查。首次初始化、壓縮及歷史清理由可信資料庫操作者執行，不授予 Data API service_role 清理權限，不從一般管理頁執行。

## 七天完整資料保存

先完成 v0.7 收件副本清理，再預覽 SQL 008 歷史清理。完整舊版本符合以下全部條件才可清理：不是目前或上一操作的前一版本、最近七天未作為發布或回復的目標或前版、沒有未清理收件引用。保留最近可回復版本是明確例外，可能超過七天；未發布的草稿仍保留，需另行處理。清理把核准版完整 JSON 改成不可回復的識別摘要，移除其活動/場次/費用/來源/異動投影；沒有任何未清理版本引用的七天前原始批次清除 payload/report。保存必要的發布 ID、原雜湊、時間、操作稽核、穩定 ID、已發布市場 ID 索引與輕量關聯紀錄。歷史列表不顯示已清除版本，直接讀取與回復皆不可用。舊原始候選 hash 可重用既有清除批次 ID；相同已存在版本 hash 不重複建立，須重新確認基準和候選。資料庫物理磁碟回收由 PostgreSQL vacuum 管理；備份/PITR/外部匯出與原始 Git fixture 不會因此刪除。

```sh
npm run data:purge-history
npm run data:purge-history -- --apply <confirmation> "確認七天保存清單"
```

執行前確認備份策略、待審核狀態及保留範圍。SQL 在鎖定發布指標後重新計算清單，拒絕過時清單；保留清理稽核。不可恢復已清除 payload。未配置定時執行，不將維護金鑰交給 ChatGPT 排程。

## 正式啟用門檻（仍未完成）

- 在指定的獨立 Supabase 專案先完成正式 migration（SQL 001–008 目前仍為開發草案），驗證實際 Data API、RLS、角色 grants、advisors，private schema 不可暴露。Secret key 僅伺服器端使用。
- 完成實際 HTTPS、管理路徑與公開 API、權杖輪替、服務端限流/配額及監控；本版只有應用層 body/URI 限制、權限檢查、錯誤候選提前拒絕，非分散式限流。
- 初始化已審核快照，實測手動與排程接收、審核、發布、回復、過期清理與零場復原；確認備援資料不顯示過期場次。
- 確認正式備份與保存期限、設定受控維護排程；啟用自動發布前以實際資料驗證規則，預設仍關閉。
- 不要求在聊天中提供秘密。沒有連線正式 Supabase、沒有執行任何正式刪除、不驗證 Vercel 部署。

官方安全文件：https://supabase.com/docs/guides/api/securing-your-api
