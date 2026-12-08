# MARKET DAYS Backend v1.0 — Release candidate / activation runbook

狀態：程式與隔離測試準備完成，不代表雲端已啟用。正式環境未連線、未執行 migration、未建立排程；不驗證 Vercel 部署。

## 1. 設定邊界

使用獨立 Supabase 開發專案先驗收，再規劃正式專案。market_private 不得列入 Data API exposed schemas。核對 RLS、物件 grants、service_role RPC 及 Supabase advisors；Supabase secret key 只存伺服器安全環境。單管理者 bearer token 不是個人帳號認證。正式服務必須設定 HTTPS、限流、監控、備份與權杖輪替。詳見 .env.example、REMOTE_INTAKE.md、ADMIN.md、OPERATIONS.md。不要把真實秘密貼入 Git 或聊天。

環境檢查：
```sh
npm run release:check
npm run release:check -- --database
```
第二個指令使用明確 PGHOST、PGUSER、PGDATABASE 與安全 TLS 連線；只查詢 schema/權限/初始化狀態。輸出不含秘密。檢查通過不等於實際 hosted 驗收或 Data API exposed schema 驗證，後者須在 Supabase 控制台確認。

## 2. 安裝包

```sh
npm run --silent schema:bundle -- --manifest
npm run --silent schema:bundle > market-schema.sql
```

按 001–008 順序輸出來源 SHA-256 清單及單一交易安裝包。僅限空白開發資料庫；拒絕既有 market_private 或 market_snapshot。應在指定的隔離 Supabase 開發環境先審查 SQL，再依官方 migration 流程產生正式 migration、驗證 advisors 與 migration list。不應直接重播到既有正式資料庫。本工具不連線或套用 SQL，也不會寫入 Supabase migration history。未建立正式 migration timestamp 檔案。CI 使用可拋棄 PostgreSQL 驗證安裝包與重播防護。

## 3. 首次匯入

先準備當日人工核對的 schema 1.0.0 JSON，不使用過期測試 fixture 作正式來源。操作端使用 psql 安全連線。
```sh
npm run data:bootstrap -- candidate.json
npm run data:bootstrap -- candidate.json --apply <confirmation> "已核對來源及有效場次"
```
預設唯讀，確認值為候選內容 hash。無有效市集拒絕初始化，已存在不同版本拒絕覆蓋；同一內容已發布則回傳既有版本。草稿、投影及首次發布在單一資料庫 statement 交易完成。後續更新用正常接收審核流程。

## 4. 啟用順序與驗收

1. 在指定測試專案安裝 schema，配置安全秘密，執行 preflight，初始化已核對資料。
2. 先啟用 MARKET_DATA_BACKEND=supabase；實測公開 API、合法空快照、過期場次、ETag、錯誤備援、權限。
3. 啟用 MARKET_REMOTE_INTAKE=true；確認獨立接收與管理權杖，實測管理中心手動上傳、重複接收、拒絕、發布、版本回復；排程不得讀管理 API。
4. 前端 build 設定 MARKET_SNAPSHOT_API=/api/v1/snapshot，確認新活動詳情動態路徑、收藏、行事曆及備援。正式網站原本靜態模式仍可用；必要時取消 opt-in 恢復靜態來源，但可能缺少最新資料。
5. 每日排程只使用接收 token；先確認 ChatGPT 或受控中介服務實際具有安全 HTTP POST 及秘密管理能力，再配置每日 Asia/Taipei 查詢與傳送。不能安全送出時，先產生 JSON 供人工上傳。未安裝排程。
6. 自動發布預設 false，僅在實測完成、管理者接受保守門檻後明確啟用。新增或實質異動仍須人工核准。

## 5. 每日維護

```sh
npm run data:maintain
# 只有在確認環境、資料保存及備份政策後，才由可信操作端明確啟用：
MARKET_MAINTENANCE_APPLY=true npm run data:maintain -- --apply
```
預設唯讀；執行模式需顯式 --apply、MARKET_MAINTENANCE_APPLY=true、PGSSLMODE=verify-full 及明確連線。依序有效工作集壓縮、七天接收副本清理、七天歷史清理，保留當前/最近回復版本與引用例外。每步獨立交易，不保證全批原子性；失敗退出非零，輸出已確認完成步驟，應查詢實際狀態再重試。預覽結果不等於後續執行結果，時間或版本變化可阻止操作。預覽中的歷史清單不含尚未清理接收副本後才可能符合的資料。

建議在核准發布後每日台灣時間 03:00 由可信 operator 環境執行，先以唯讀模式觀察，再明確啟用寫入；時間為建議而非使用者已指定。排程平台需防重疊、保護資料庫連線秘密、保存最小操作摘要、監控非零退出及異常資料量。不提供 operator 密碼給 ChatGPT 或公開 API。不在此版本安裝任何 Cron 或建立自動化。

## 6. 正式上線門檻

- [ ] 已指定 Supabase 開發/正式環境並確認 migration、備份與權限。
- [ ] 已設定秘密及 TLS、實際 Data API RPC 與 advisors 驗收。
- [ ] 已配置正式域名與實際應用層/平台限流、監控。
- [ ] 已首次匯入新鮮資料、測試完整手動與自動更新流程。
- [ ] 已驗證公開 API 資料期限、回復與備援。
- [ ] 已選擇安全排程傳送方案及維護環境。
- [ ] 已確認七天保存例外與外部備份政策。

完成以上後才標記 hosted production ready。此版只準備程式、工具與驗收文件，不承諾已部署成功。

## v1.1 自主營運增補

以 [AUTONOMOUS.md](backend/repository/AUTONOMOUS.md) 為新流程。安裝包含 009；dev 已套用增量 Migration 20261208172131，勿重播初始安裝。新增風險分級（保守仍預設）、首次初始化管理介面、接收權杖收件狀態查詢、隔離監控，以及未啟用的 dev 維護手動 dispatch。須完成初始 JSON、Preview 安全設定及實際 HTTP 整合驗收後才能切換。未建立 ChatGPT 排程或自動清理 cron、不驗證 Vercel 部署。
