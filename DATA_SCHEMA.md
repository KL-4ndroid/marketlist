# 資料交換格式

原始 schemaVersion 1.0.0 保留於 public/data/markets.json。頂層含 locale、timezone、asOfDate、coverage、labels、events。Event: id/name/organizer/categories/location/startsOn/endsOn/sessions/application/fees/sources。Session: id/date/startTime/endTime/endDayOffset/applicationDeadlineAt/availability/groupId。Application: status/url/method/loginProvider/deadlineType/deadlineDate/deadlineAt/waitlistFrom/eligibleCategories/eligibilityNote/checkedOn/evidence/notes。Fees: visibility/options（label/amountTwd/unit）/depositTwd/depositRefundable/mandatoryExtraFees/notes。null 不代表 0；單日、整檔、每攤費用不混算。日期採 Asia/Taipei；日期型截止不假造時刻。groupId 不表示單日可報。現有資料缺首次收錄、異動歷史、精確座標及結構化設備欄位，未來 API 應新增並版本化。

## v1.0 更新邊界

資料契約維持 1.0.0；市場與場次 ID 唯一且穩定。正式資料公佈前透過 validateSnapshot 與 data:review 審查，不將缺漏當作取消，不以快照日期冒充首次收錄或公告日期。測試 fixture 不是新資料來源。來源欄位與費用語義保持原樣；未來加入發布版本與歷史資料需經 schema 版本管理。

## v1.1.0 活動預告契約（DEV 草稿）

announced 為活動公告已取得、正式招募資訊尚未取得，不等同 upcoming 或 unverified。labels.statuses.announced 固定為「活動預告」，透過明確遷移建立，不由候選資料改標籤。Event.announcement 含 kind、verification（direct）、url、checkedOn、summary、marketBasis；與 sources 的直接 HTTPS 公告相符，非獨立真實性驗證。application 的招募網址、方式、登入平台、查核日、證據、期限及候補日期保留 null，deadlineType 為 unpublished，eligibleCategories 為空陣列；實際場次日期必須存在，未取得時間為 null，availability 為 not_reported。費用未知不可當作零元。原 event/session ID 延續，缺漏不代表取消。

舊 validateSnapshot、validateCandidate 仍拒絕新版；validateDisplaySnapshot 為明確讀取模式，API 伺服器須啟用 MARKET_ANNOUNCEMENT_READ=1 才接受新版已發布快照。DEV migration 010 僅允許私有草稿／拒絕狀態，現行 public.market_snapshot 仍只允許 1.0.0。無自動發布、GAS 或排程切換。fixture 只用於測試，不是發布資料。

### 歷史待確認紀錄相容遷移預審（DEV，尚未核准）

2026-12-11 核對私人 DEV 核准基準（42 活動、117 場次，canonical SHA-256 74e6869b083d05aabae4a7bce91ae222d1a5572831df7f91a35607ba0c8f7943）後，確認七筆 unverified／checkedOn=null／evidence=null 共 19 場次是歷史未知值，不得以快照日期或搜尋日期冒充直接查核。前次私人 source-evidence 檔涵蓋其中六筆，均記錄為 public_search_index、directVerified=false、checkedAt=null；另一筆未找到直接查核證據。本日搜尋索引可辨識原招募線索，但直接原文／表單存取失敗，未將任何一筆升級為 open 或 announced。

新增 previewBaselineMigration(base,expectedHash) 為離線唯讀操作員預審。使用獨立歷史驗證入口，只接受 unverified、查核及證據明確為 null、無已知截止／候補時間且場次名額為 not_reported 的歷史未知值，其他既有驗證仍適用。不得提供給候選資料驗證、risk-v1、HTTP 收件、一般草稿儲存或發布。核對原始快照雜湊，保留全部活動內容、場次、原快照日、coverage，只加入 v1.1.0 schema 與固定預告標籤；輸出 retained IDs 及逐筆內容雜湊。真實基準預審產生 proposalHash 7567d80f0fc7c3e50c50a223627d6cfdd5fd483b9da8dabee6e80b937b22ee8c；未發布、未寫入任何資料庫或更新 Drive 核准基準。此雜湊不是直接來源查核證明。

後續若核准版本化保留歷史未知值契約，須在 DEV 對已核准基準綁定不可變版本及逐筆 hash，只允許原樣保留；新候選不得使用歷史例外，變更或升級仍須現行來源證據及風險審查，不得因資料缺漏刪除歷史 ID。先驗證保留、更新、回退、GAS 確認與資料庫端閘門，再決定是否啟用。現行 validateCandidate、正常公告預審及發布鎖未放寬，previewBaselineMigration 一律 stageEligible=false / publishable=false / writes=false。此為相容方案提議，並非已修復或發布七筆紀錄。
