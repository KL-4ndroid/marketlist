# 資料交換格式

原始 schemaVersion 1.0.0 保留於 public/data/markets.json。頂層含 locale、timezone、asOfDate、coverage、labels、events。Event: id/name/organizer/categories/location/startsOn/endsOn/sessions/application/fees/sources。Session: id/date/startTime/endTime/endDayOffset/applicationDeadlineAt/availability/groupId。Application: status/url/method/loginProvider/deadlineType/deadlineDate/deadlineAt/waitlistFrom/eligibleCategories/eligibilityNote/checkedOn/evidence/notes。Fees: visibility/options（label/amountTwd/unit）/depositTwd/depositRefundable/mandatoryExtraFees/notes。null 不代表 0；單日、整檔、每攤費用不混算。日期採 Asia/Taipei；日期型截止不假造時刻。groupId 不表示單日可報。現有資料缺首次收錄、異動歷史、精確座標及結構化設備欄位，未來 API 應新增並版本化。

## v1.0 更新邊界

資料契約維持 1.0.0；市場與場次 ID 唯一且穩定。正式資料公佈前透過 validateSnapshot 與 data:review 審查，不將缺漏當作取消，不以快照日期冒充首次收錄或公告日期。測試 fixture 不是新資料來源。來源欄位與費用語義保持原樣；未來加入發布版本與歷史資料需經 schema 版本管理。

## v1.1.0 活動預告契約（DEV 草稿）

announced 為活動公告已取得、正式招募資訊尚未取得，不等同 upcoming 或 unverified。labels.statuses.announced 固定為「活動預告」，透過明確遷移建立，不由候選資料改標籤。Event.announcement 含 kind、verification（direct）、url、checkedOn、summary、marketBasis；與 sources 的直接 HTTPS 公告相符，非獨立真實性驗證。application 的招募網址、方式、登入平台、查核日、證據、期限及候補日期保留 null，deadlineType 為 unpublished，eligibleCategories 為空陣列；實際場次日期必須存在，未取得時間為 null，availability 為 not_reported。費用未知不可當作零元。原 event/session ID 延續，缺漏不代表取消。

舊 validateSnapshot、validateCandidate 仍拒絕新版；validateDisplaySnapshot 為明確讀取模式，API 伺服器須啟用 MARKET_ANNOUNCEMENT_READ=1 才接受新版已發布快照。DEV migration 010 僅允許私有草稿／拒絕狀態，現行 public.market_snapshot 仍只允許 1.0.0。無自動發布、GAS 或排程切換。fixture 只用於測試，不是發布資料。
