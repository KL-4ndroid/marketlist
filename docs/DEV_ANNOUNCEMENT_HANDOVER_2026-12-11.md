# MARKET DAYS v1.1 DEV — 實測交接與復原點

日期：2026-12-11（Asia/Taipei）。本文件記錄實際證據，不是正式發布授權。

## 已完成的真實手動唯讀預審

- 13:10：舊 mdBundle 拒絕 v1.1 報告，DRIVE_REPORT_CONTRACT。
- 13:21：獨立手動交付入口通過 Drive 讀取、檔案雜湊與契約，POST 回 503。
- 13:35：GAS allowlist 診斷確認 announcement_preview_disabled。原 DEV 部署建立早於分支環境設定；QA 分支亦沒有專用預審設定。
- 重新從 feat/market-days-v1.1-announced-dev 的 895170eb94e5978cd580f16fa0d2419f04f8bcbf 建立 DEV Preview；Vercel READY，dpl_2581X3GKo5Bbf6gBrhs3WYG8cbFP，marketlist-1mjewgwqo-milubanban.vercel.app。未修改 Production 或資料庫。
- 13:37:50–13:37:57：操作者提供真實 GAS 執行記錄：
  - MANUAL_DEV_HANDOFF_VERIFIED
  - ANNOUNCEMENT_DEV_REVIEW_ONLY，reviewReady=false，blockers=[no_safe_change, retained_contract_requires_operator_approval]，counts={applied:0,held:0,retainedMissing:7,retained:7}，receipt=null，writes=false，published=false。
- 手動入口固定本次日期、私人資料夾、檔案 ID 與雜湊，完整比對 server reviewBinding（含 proposalHash）。候選 35 活動／98 場，原基準 42／117；未新增直接查核資料。不是正式收件、發布或自動化驗收。私人檔案與身分資料不提交 GitHub。

## 固定 Origin

Vercel alias API 已核對 marketlist-git-feat-market-days-v11-announced-dev-milubanban.vercel.app 指向上述已驗收部署，project marketlist。此為分支 alias，不是 Production；可能隨分支部署更新。GAS 對 alias 的實際 OIDC GET／POST 尚未驗收；目前保留成功的固定部署 URL。不得將憑證送往任意 Origin。更新分支前須核對 Preview、DEV database、預審閘門及自動發布 false；保持已驗收 URL 作回退。

## 後續任務與權限

1. 新增獨立 v1.1 Drive 交付讀取器及 fail-closed 測試，保留舊 mdBundle、runMarketDays。不能將 RESEARCH_ONLY 改成已送件，不降低舊版 policyRevision 驗證。
2. 實際 GAS 安裝、alias 驗證及不同日交付實測。現行 GAS source 尚無直接寫入工具；需要操作者執行最終整合。
3. 真實新增活動需直接來源，禁止以 fixture 或索引假造。維持原查核時間，未知不改零值。
4. 持久收件、重送、續接、回退：須在受授權 DEV 操作者環境實測 011/012，不由 ChatGPT RESEARCH_ONLY 直接 POST 或修改 DB。review_only 不得寫 receipt 或更新 approved base。
5. 完成前不動既有排程、不切 PROD、不新增付費資源。Production 另行授權。

本文件不含私人 Drive IDs、OAuth、Bearer、Supabase secret、原始候選 JSON。

## 13:38 後的獨立開發

- 新增 backend/gas/AnnouncementPinnedHandoffDev.gs：獨立 v1.1 讀取器，既有 GAS 函式及排程不變。支援操作者明確 pin（report ID + raw SHA-256）以及唯讀每日發現（私人資料夾、當日 dev-v11 命名、唯一 report、Drive sha256Checksum、完整 listing）；非完整、重複、跨日期、錯誤 hash／父資料夾、錯誤版本或 proposal binding 均拒絕。使用 ScriptLock 避免同時執行，不註冊 trigger，不寫 receipt、不更新基準。仍固定歷史 version/epoch 11/11 的受控預審，基準變更需重新核准。
- 實際 Google Drive metadata readback：原 DEV 資料夾 shared=false，單一 owner；當日 report 有 SHA-256，與本機原始 bytes 一致。未修改私人檔案。
- Node 22.16.0：11 項新 reader/discovery 測試及先前 5 項 sender binding 測試，16/16 通過。GitHub blobs 分別 2722ebe2df160d74904fe15b67e0f7d1ceefe8b6、b9b2762595328ea6e7f242ae4eb31bf36d8d8bf7，與本機測試副本一致。另以原始 12/11 三件式交付 bytes、模擬 Drive API metadata 和原預審回應測試每日入口及鎖釋放，通過。不是新雲端 POST 或完整 CI。
- Browser connector 實際讀到現行 GAS 專案已儲存狀態、四個 GS/manifest 檔案及 13:37:57 成功記錄；無編輯/點擊或 Apps Script API 執行工具。已備妥私人單檔安裝包，沿用成功 Origin，僅新增一個非秘密的 DEV folder 設定，需一次人工貼入與手動執行 verifyMarketDaysDailyHandoffToday。安裝包包含私人資料夾 ID，不提交 GitHub。尚未安裝／雲端驗收，不建立觸發器。
- 每日發現只用於 review_only；Drive 自身 checksum 不是獨立研究授權。未來持久收件需要獨立授權、權威引擎與原子提交／回復測試。未核准寫入或發布不轉移 receipt 或 checkpoint。
