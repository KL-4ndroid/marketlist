# 資料交換格式

原始 schemaVersion 1.0.0 保留於 public/data/markets.json。頂層含 locale、timezone、asOfDate、coverage、labels、events。Event: id/name/organizer/categories/location/startsOn/endsOn/sessions/application/fees/sources。Session: id/date/startTime/endTime/endDayOffset/applicationDeadlineAt/availability/groupId。Application: status/url/method/loginProvider/deadlineType/deadlineDate/deadlineAt/waitlistFrom/eligibleCategories/eligibilityNote/checkedOn/evidence/notes。Fees: visibility/options（label/amountTwd/unit）/depositTwd/depositRefundable/mandatoryExtraFees/notes。null 不代表 0；單日、整檔、每攤費用不混算。日期採 Asia/Taipei；日期型截止不假造時刻。groupId 不表示單日可報。現有資料缺首次收錄、異動歷史、精確座標及結構化設備欄位，未來 API 應新增並版本化。

## v1.0 更新邊界

資料契約維持 1.0.0；市場與場次 ID 唯一且穩定。正式資料公佈前透過 validateSnapshot 與 data:review 審查，不將缺漏當作取消，不以快照日期冒充首次收錄或公告日期。測試 fixture 不是新資料來源。來源欄位與費用語義保持原樣；未來加入發布版本與歷史資料需經 schema 版本管理。

## 公開招募資訊索引

`schemaVersion` 繼續使用 `1.0.0`。待確認項目使用 `application.status="unverified"`、`checkedOn=null`、`evidence=null`、`waitlistFrom=null`，場次 `availability="not_reported"`。`asOfDate` 是候選編製日，與個別招募狀態查核日分開。

可追溯的主辦公告、主辦刊登或公開招募列表可以提供 `sources[].recruitmentSummary`（最多 500 字，對應同一 `url` 的活動及招募內容）。來源與報名連結分開留存。未公告的欄位保留未知，特別是報名截止、名額及日期時間。既有版本可繼續讀取及回滾。
