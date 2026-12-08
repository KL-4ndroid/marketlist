# Backend v0.2 — JSON 資料接收中心

## 實際使用方式（本機開發版）

Node.js 22，專案根目錄。設定至少 32 字元的隨機 INTAKE_TOKEN（不要貼到聊天或提交 Git），再執行：

```sh
export INTAKE_TOKEN="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')"
npm run intake:dev
```

服務只綁定 127.0.0.1:3200。管理者在本機瀏覽器開啟 http://127.0.0.1:3200，輸入權杖、選擇 JSON、接收並產生預覽，可檢視近期紀錄與下載整合後候選檔。權杖不寫入 LocalStorage。API 與手動頁共用 engine，接收權杖只是本機開發驗證，非正式管理登入。

自動接收（本機測試）：

```sh
curl --fail-with-body http://127.0.0.1:3200/api/v1/imports \
  -H "Authorization: Bearer $INTAKE_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'X-Intake-Mode: automatic' \
  --data-binary @candidate.json
```

POST /api/v1/imports 接收既有 schemaVersion 1.0.0 JSON（4 MiB 上限）。201 為新接收，200 為相同候選內容及基準快照的重送，401 未授權，400 JSON 無法解析，415 媒體類型錯誤，422 資料契約／更新錯誤。GET /api/v1/imports 回傳近期 30 筆；GET /api/v1/imports/{id} 為接收摘要；GET /api/v1/imports/{id}/preview 為整合預覽。所有 API 均要求權杖。X-Intake-Mode 為來源標籤，非可信身分證明。

## 更新規則

- 新 ID 新增；相同 ID 且較新查核的完整事件作為候選更新；未收錄的活動保留，不更新其查核日期、不推定取消。
- 已有場次缺漏、場次 ID 換活動、疑似 ID 變動（名稱／主辦／縣市＋重疊日期，或既有 review-data 提示）、較舊查核與同日內容差異皆暫緩整筆事件，保留舊資料並列待確認。不同梯次仍可新增；不做模糊自動合併。
- 同一候選及基準內容以 canonical JSON SHA-256 去重；相同候選在新的基準版本可重新比對。無法解析或不合契約的檔案只回錯誤，不保存原始拒絕檔。
- 整合後重算 coverage，保留穩定 ID、實際場次、費用單位、未知與免費、原始來源；差異報告為候選比較，applied 只表示納入預覽，非發布成功。新收錄、重新查核及內容差異均須另經審核。
- 基準固定為 INTAKE_BASE_FILE（預設 public/data/markets.json）；多筆候選各自獨立比對，不將未審核資料串接成下一版。
- 收件以本機 .intake-inbox/ 保存候選、預覽、報告及摘要，單檔原子建立避免半份資料，Git 忽略；不是 Supabase 持久化，也不是雲端備份。

## 上線規劃：接收方式與發布方式獨立

| 接收 | 發布 | 預定行為 |
|---|---|---|
| 手動上傳 | 手動審核發布（預設） | 管理頁預覽、審核、確認 |
| 排程 API | 手動審核發布（預設） | 自動收件、待審核佇列 |
| 手動上傳 | 自動發布（後續可選） | 只有通過安全門檻的資料，否則待審核 |
| 排程 API | 自動發布（後續可選） | 具審核規則及原子發布，不直接覆寫 |

目前只實作兩種接收與預覽，不提供正式發布按鈕，也沒有真正的自動更新正式網站。v0.3 實作交易式審核、版本凍結、發布／回復；自動發布預設關閉，啟用前需確認門檻、管理權限及金鑰。下一步將本機 inbox 替換成 Supabase 私有 import_batches 與版本資料，正式管理頁需登入／授權、獨立排程憑證、HTTPS、限流、稽核及持久化，不能把本機服務直接放到網路或 Vercel serverless 檔案系統。之後提供排程可呼叫的正式 HTTPS API；不假設 ChatGPT 排程目前可直接 POST 或保存秘密，屆時依實際整合能力選擇 webhook 或中介服務。前端正式 JSON 不變；不驗證 Vercel 部署。

## v0.3 本機審核與發布（取代上方「尚未實作發布」的本機說明）

仍只綁定 localhost，新增獨立 INTAKE_ADMIN_TOKEN（至少 32 字元，且不得等於 INTAKE_TOKEN）。不設定管理權杖時只允許接收。預設 INTAKE_AUTO_PUBLISH=false；若明確設定 true 並配置管理權杖，只有 automatic 接收模式可進入自動發布。管理頁輸入兩組權杖，填寫審核理由後可核准發布或拒絕。兩組權杖皆不寫入瀏覽器儲存。正式登入／排程身分仍待整合，來源標籤不是可信身分證明。

- POST /api/v1/imports/{id}/publish、/reject：管理權杖，JSON {"reason":"核對紀錄"}（1–500 字）。同一決策可重送；不同決策衝突回 409。已變更基準須重新匯入，待確認衝突須修正原候選，不提供強制覆蓋。
- GET /api/v1/publication、/snapshot：管理權杖，查詢本機版本、發布紀錄／快照。接收端不能直接審核發布。
- 自動發布僅允許當日快照、所有候選當日查核、至少一筆重新查核、無新增或實質異動、無待確認衝突、無標籤改變、缺漏不超過現有活動數的 20%。未通過仍保留待審核。手動上傳永遠先待審核。門檻是本階段保守預設，不代表已確認來源真實性。
- 本機發布以 .intake-inbox/publication-state.json 原子替換保存快照、決策與發布紀錄，單一 Node.js 行程序列化決策；重新啟動讀取本機版本，後續候選以該版為基準。原始 public/data/markets.json 不變。此機制不是多程序鎖、雲端持久化或斷電保證，不適用 Vercel serverless。不要手動改寫 journal。
- PostgreSQL 002_publication.sql 為獨立待驗證 SQL 草案，受信任資料庫操作端建立完整草稿後，檢查基準、投影完整性、凍結核准版與關聯列，再原子更新 public.market_snapshot 和 publication_history。尚未將本機服務接入 SQL，尚無 SQL 草稿匯入 adapter、正式授權、回復操作或完整欄位級投影驗證。不得直接對正式 Supabase 執行。

## v0.4 歷史版本與回復

本機 journal 增加 versions（內容 SHA-256 對應完整快照）、autoPaused 與操作序號 revision（歷史操作筆數）。v0.3 journal 以原始基準檔及已保存收件重建歷史，雜湊或來源不符時拒絕讀取，請先備份 inbox 及原始基準，不要刪除收件。舊未審核收件缺少操作序號時僅可視為初始序號；其餘重新接收。新收件識別含基準雜湊、候選雜湊及操作序號，避免回復到相同內容後沿用舊審核。歷史快照完整保存，不將首次收錄推定為公告日期。

管理權杖專用：
- GET /api/v1/versions：完整版本清單、目前操作序號。
- GET /api/v1/versions/{hash}：下載完整歷史快照。
- GET /api/v1/versions/compare?from={hash}&to={hash}：實際快照差異，活動增減、重新查核、欄位前後值、場次新增／移出／異動。移出不代表主辦取消。
- POST /api/v1/publication/rollback：JSON targetHash、expectedRevision、reason（1–500 字），回復既有歷史內容，新增操作紀錄、保留後續歷史並暫停自動發布。
- POST /api/v1/publication/resume：JSON expectedRevision、reason；僅原本啟用自動發布且暫停時可恢復。舊候選需重新接收。

管理頁可比較目前與選定版本、下載及回復。回復不更改舊資料日期或查核時間，不重新產生活動 ID。回復後自動發布持久暫停，管理者排除錯誤原因後明確恢復。手動審核仍可用。所有操作只影響單一 Node 行程的本機 journal，未更新正式網站。完整版本存在同一檔案會隨時間成長，正式環境需資料庫持久化、保留策略與備份。
