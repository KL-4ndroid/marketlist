
# DEV Sender Worker

使用 Node 22+ 及與部署相同提交的程式碼。設定 `MARKET_DEV_PREVIEW_ORIGIN` 為授權的不可變 DEV Preview URL。Worker 只會在該部署摘要確認 DEV、risk-v1 `public-index-1` 與完整基準雜湊後，才把接收權杖用於送件或回執查詢。

1. 在可信環境讀取完整基準、當日候選、證據和 DEV 摘要。執行 `node scripts/sender-worker/prepare-ready.mjs BASE CANDIDATE EVIDENCE SUMMARY OUTPUT_DIR`。全部待套用活動都須有對應來源。待確認證據保留 `directVerified:false`、`checkedAt:null`、`status:"unverified"`、`evidence:null`、`id`、`url`、`facts`，後兩者須與同一項來源網址及招募摘要一致。已查核活動使用真實當日查核的證據。
2. 把四個檔案交由可信的本機資料夾供 Worker 讀取，最後加入 READY。狀態目錄位於資料夾之外並受執行帳戶保護。
3. 先執行 `node scripts/sender-worker/node-worker.mjs DRIVE_DIR BASE STATE_DIR`。獲准送件時才追加 `--send`，由可信執行環境注入 `MD_DEV_SEND=1`、`MD_DEV_INTAKE_TOKEN` 與短效 `VERCEL_OIDC_TOKEN`。若收到 `PENDING_STATUS`，以同一狀態目錄查回執。
