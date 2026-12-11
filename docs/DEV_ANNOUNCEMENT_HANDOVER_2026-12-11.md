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
