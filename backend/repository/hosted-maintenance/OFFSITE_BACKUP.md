> **2026-12-10 migration notice — owner-approved:** The Google Drive/rclone daily workflow is being retired. The initial private Drive archives and restore procedure remain unchanged. Future automated exports will run only inside the dedicated private repository `KL-4ndroid/market-days-backup` using its own GitHub Actions token and private Release assets, with isolated restore and full SHA-256 readback. The new repository must be created as private, with an owner-only repository secret, main-only workflow guards, and a free-usage budget (GitHub Free private repositories do not support environment secrets; restrict collaborator and app write access), and the first manual run verified before enabling its schedule. Never store production dumps or backup credentials in this public repository. The instructions below are retained for historical reference, **not for new setup**. Do not provision OAuth or rclone credentials.

# MARKET DAYS 每日離站備份

GitHub Actions 在公開儲存庫 `KL-4ndroid/marketlist` 的標準 Ubuntu runner 執行。每日台北時間 04:35 對應 UTC `35 20 * * *`，也可以手動執行。GitHub 可能延後排程。

## 首次啟用

1. 在 [GitHub Environment](https://github.com/KL-4ndroid/marketlist/settings/environments) 選擇 `market-prod-backup`，只允許 `main`。新增 Environment Secrets `MARKET_PROD_DB_PASSWORD`（既有 market-days-prod PostgreSQL 密碼，適用於 Session pooler）及 `MARKET_BACKUP_RCLONE_CONFIG`（下列單一 rclone remote 的完整設定）。資料庫帳號固定為 `postgres.fvdufmvoaiypgaxnuixz`，host 固定為 `aws-1-ap-northeast-1.pooler.supabase.com:5432`。連線採 `verify-full`，runner 下載官方 CA 並核對預期 SHA-256。此流程使用資料庫密碼，請在 GitHub Environment 的 Secret 欄位輸入。
2. 在可信本機建立專用的 rclone 設定檔，例如以 `rclone --config "<專用路徑>" config` 建立名為 `market-backup` 的 `drive` remote。使用 [自有免費 Google Desktop OAuth client](https://rclone.org/drive/#making-your-own-client-id)，在 Google Cloud 啟用 Google Drive API，外部 OAuth 同意畫面切換至 Production 後再授權，避免 Testing 模式的週期性到期。選 `drive` scope 以存取既有資料夾和初始備份，在本機瀏覽器使用有寫入權的 Google 帳號同意。rclone 可能在設定畫面顯示權杖，請在私人終端操作。此 scope 涵蓋授權帳號的 Drive，workflow 的操作路徑固定在 [MARKET DAYS Backups](https://drive.google.com/drive/folders/18oSUvYCURPlSTJ0EcKVrQC3Wipc4IpeL)。
3. 在 Windows PowerShell 可用 `Get-Content -LiteralPath "<專用路徑>" -Raw | gh secret set MARKET_BACKUP_RCLONE_CONFIG --repo KL-4ndroid/marketlist --env market-prod-backup`，直接把專用設定檔送進 Secret，無需印出內容。
4. 在 [Actions](https://github.com/KL-4ndroid/marketlist/actions/workflows/market-prod-backup.yml) 對 `main` 執行 **Run workflow**。確認隔離復原、大小、SHA-256 完整讀回及伴隨校驗檔均成功，並在私人 Drive 檢視 ZIP 與同名 `.sha256`。
5. 實測成功後，將 [Repository Actions variable](https://github.com/KL-4ndroid/marketlist/settings/variables/actions) `MARKET_BACKUP_SCHEDULE_ENABLED` 設為 `true`。下一個 04:35 觀察實際 `schedule` 次數、結果及 Drive 新檔。只有手動執行成功時，自動排程驗收仍待完成。

## 例行檢查

- 每次匯出以匯出前後的版本、epoch、快照摘要、計數及遷移紀錄比對來源，並還原至無外部網路的隔離 PostgreSQL，驗證 ACL 和服務角色讀取。維護排程參考與復原步驟隨檔封存。真實備份只上傳到私人 Drive。詳見 [復原程序](../../../scripts/market-backup/RESTORE.md)。
- Drive 操作設定三輪重試，每輪最多五次低階重試。Actions 失敗會有錯誤摘要，排程擁有者可在 [GitHub 通知設定](https://github.com/settings/notifications) 的 Actions 啟用失敗通知。[通知接收規則](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)
- 公開儲存庫達 60 天無活動時，GitHub 可能自動停用排程。維護人員每月在 Drive 或 Actions 查最後成功日期，這個檢查獨立於排程。若已停用，從 Actions 點 **Enable workflow**，手動確認一次並再核對後續自動執行。[GitHub 排程規則](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
- 保留試算採台北曆日、ISO 週及月份，取每段最新已驗證檔，每日 30 份、每週 12 份、每月 12 份並取聯集。試算會排除缺少校驗檔、同名衝突及不符命名的檔案。初始已驗證 ZIP 及初始快照列為固定保留，先觀察報表和 Drive 剩餘容量。試算不刪除任何檔案。
- 此次維護分支與 `main` 的 Vercel Git 自動部署在 `vercel.json` 內關閉。正式上線依 DEV 驗收門檻手動切換及測試回滾。

## 驗收紀錄 2026-12-09

- GitHub [Browser acceptance](https://github.com/KL-4ndroid/marketlist/actions/runs/48239953418) 的 Chromium 與 WebKit 各 19 項，共 38 項，在標準逾時、雙 worker、零重試下通過。[Backend schema checks](https://github.com/KL-4ndroid/marketlist/actions/runs/48239953423) 與 [Frontend checks](https://github.com/KL-4ndroid/marketlist/actions/runs/48239953496) 亦通過。同一工作分支本機 Node 測試通過 90 項。
- 使用受保護 Vercel Preview 讀取 DEV，首頁、summary、snapshot、列表、詳情及場次均為 HTTP 200，回傳時間與 DEV 版本 3、epoch 3 比對一致。無權杖管理／收件回 401，未知活動及舊靜態 JSON 回 404。Hosted 受權收件、發布及真實預覽環境 ETag 重驗待驗收。
- 沿用第一份經復原驗證的 PROD 壓縮檔，確認新驗證 SQL 可在隔離復原庫核對 35 個活動、98 個場次、3 筆遷移、快照摘要及 ACL。保留試算以 370 天樣本核對台北日期邊界、固定保留、重複及未驗證檔。
- 查核時 12/10 03:05 的 DEV/PROD 壓縮及 03:15 的 DEV 清理尚未到期。PROD 永久清理仍停用。首次 Actions 手動及自動備份待憑證與後續實際紀錄。
