# 驗收計畫

執行 npm test 與 npm run build。單元測試涵蓋快照、日期空值、跨午夜、個別期限、未公開費用、實際場次篩選、候補及資料過期。CI 工作流已配置但結果需確認。待執行 Playwright E2E：搜尋、複選篩選、網址、返回捲動、收藏持久化、行事曆模式、分享、外部連結、錯誤恢復、回報草稿、320/375/390/430/768/1024/1440 寬度，鍵盤與讀屏、iOS/Android 真機。Core Web Vitals 需部署後真實評估。尚未宣稱通過。

## 第二輪

前一提交 db03a9f5338ae7c8e322efc02ec4eda5d1293527 的 Frontend checks 成功。新增 e2e/market.spec.mjs、playwright.config.mjs 與 Browser acceptance workflow；CI 使用固定測試時鐘 2026-12-08 以免資料過期造成測試不穩定。測試查詢、收藏、跨日、日曆、資料錯誤恢復與七種寬度，390/1440px 截圖附在報告。新提交結果需實際確認，不代表手機實機驗收。
