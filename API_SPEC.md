# 未來 API 契約（草案，尚未實作）

目前 public/data.js 的 loadSnapshot(url, fetcher) 是替換邊界，讀取同源公開 JSON；無後端服務。未來 GET /api/v1/markets 應接受 q、region[]、city[]、category[]、eligible[]、status、from、to、fee、max、days、sort、cursor、limit，回傳 items、total、nextCursor、publishedAt、schemaVersion；GET /api/v1/markets/:id 回傳單一活動與場次，GET /api/v1/summary 回傳實際統計，GET /api/v1/updates 回傳異動，POST /api/v1/feedback 需驗證輸入與限制流量。正式切換時由 repository adapter 改接分頁 API，UI 不直接接資料庫。原始 status 與 derived status 分開；查核時間及發布時間分開；更新失敗保留前一有效版。不得在前端放管理金鑰。API 端點與分頁格式待後端設計確認。


## v1.0 後端交接補充（設計，非已存在端點）

第一階段建議 GET /api/v1/snapshot 回傳完整且與目前 schemaVersion 1.0.0 相容的公開快照，以 loadSnapshot(url,fetcher) 接入；不得將目前尚未支援的分頁 API 當成直接可替換的 JSON。未來採分頁時需額外 repository adapter 與頁面資料流重構。正式 API 可提供 ETag、版本識別與 publishedAt；304 及快取行為需由下一階段實作。資料交換為台灣日期及明確時區的 timestamp。已審核資料、候選資料、管理寫入及私人資料權限分離；更新原子發布。穩定 market/session ID 不隨每日快照重建，首次收錄與內容異動由真實歷史推導。詳細每日流程見 DATA_UPDATE_WORKFLOW.md。
