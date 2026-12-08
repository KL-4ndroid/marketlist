# 開發計畫

Phase 1 初版：已提交設計樣式、響應式框架、首頁、搜尋篩選排序、活動詳情、場次、月/週/列表行事曆、LocalStorage 收藏、關於與本機回報草稿；所有項目尚待完整驗收。讀取靜態資料 adapter，未完成正式 API。暫定查核七天後標待確認。下一步：CI 結果、Playwright E2E、真機 Safari/Chrome、無障礙、SEO canonical/OG/sitemap/SSR、日曆/列表一致性與錯誤狀態、後端接入。P1/P2 尚未開始。回報尚無伺服器，首次收錄及異動無資料。不得將初版標記正式公開完成。

## 第二輪驗收強化

- 前一版本 GitHub Frontend checks 已確認成功（run 47888707693）。
- 修正有效場次日期篩選、日曆場次一致性、台／臺搜尋、篩選條件移除及窄螢幕樣式。
- 靜態建置提供可讀活動內容、獨立 OG 描述、BreadcrumbList；SITE_URL 設定後產生 canonical、sitemap，未設定時禁止索引。
- 新增 Playwright Chromium/WebKit 與七種寬度測試、截圖報告。新提交測試結果仍待確認。
- 尚待真機、無障礙評估、SEO 地區路徑、後端資料與正式部署。
