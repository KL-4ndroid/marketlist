# MARKET DAYS｜SEO 與自然搜尋優化計畫

日期：2026-12-18。範圍：使用者新增 SEO 授權；沿用核心憲法 v1.1、營運規範 v2.0、現有 Vercel、公開資料契約與人工發布。未核准對外開放前，不移除索引鎖，不變更權限，不新增付費資源。

## 1. 現況與根因

- Production 原有即時 API 模式建置不產生活動靜態頁，通用詳情初始 HTML 帶 noindex；即使 JS 能渲染內容，也不等於可索引。
- 原有 SITE_URL 控制 canonical/robots/sitemap，現有可見 Production 環境清單未見 SITE_URL；實際正式站 HTTP、Google 索引及排名仍待查證。Search Console 現有連線未找到對應此網域的資源。
- 先前實驗室量測已有互動 P75 32/48/48ms、首頁 LCP P75 1.756s、找市集 CLS 0（原 Production 00fc0d3）；SEO 新路由可能增加唯讀請求及初始 HTML 體積，需在實際部署後複測，非 field 指標。

## 2. 第一批：技術 SEO（候選）

- 路由專屬繁中 title / description / OG，首頁 WebSite JSON-LD；活動詳情以同一公開白名單資料模型產生真實名稱、城市、場地、實際日期、費用、狀態、來源、查核日期，並產生 canonical 及 BreadcrumbList。
- Vercel /markets/:id 與 /sitemap.xml 唯讀 adapter 取自既有公開資料模型；每次人工核准之後自然反映新公開快照，不使用過時 Git 副本，不新建資料庫、排程或公開寫入 API。既有前端互動繼續使用 /api/v1/snapshot；初始 HTML 與前端是同一資料契約。有效頁 200，未知/已退出 ID 404，暫時讀取失敗 503，不能把失敗誤報為空清單或 404。
- Sitemap 只列首頁、找市集、行事曆、關於及目前公開有效活動永久網址；不列私人收藏、回報、管理、任意篩選網址。不填虛構 lastmod；活動資料不足時不產生 Event/Offer 結構化資料。攤位費不是消費者入場門票。
- 即時索引需 Production 環境、正式 HTTPS SITE_URL、MARKET_SEO_INDEX=1；動態詳情另外檢查實際 host 是否 canonical。未啟用時 robots 禁止爬取、初始 HTML noindex；Preview 維持不索引。robots/noindex 不是存取控制，不降低 Deployment Protection。
- 既有 sitemap 的靜態建置用途與 fixture 隔離維持；API-only 建置不得包含 stale public/data/markets.json 或測試活動。正式環境需查核實際 rewrite、HTTP 與效能；僅以 CI 不代表已部署或已索引。

## 3. 搜尋意圖與內容路線（待後續實作，不是已驗證搜尋量）

| 意圖 | 建議目標查詢 | 頁面方向 |
|---|---|---|
| 高意圖找機會 | 市集招募、攤商招募、市集擺攤報名、攤位報名 | 首頁、找市集 |
| 地區 | 台南市集招募、高雄市集招募、台中市集擺攤、台北市集報名 | 待建有內容差異的縣市入口，使用既有公開資料、原始來源與篩選 |
| 時間 | 本週末市集招募、2027年1月市集報名、市集行事曆 | 現有行事曆與未來可索引月份入口；過期依資料規則更新 |
| 活動長尾 | 具體活動名稱＋報名、活動名稱＋攤位費 | 唯一活動詳情永久 ID |
| 新手決策 | 第一次擺市集怎麼報名、攤位費怎麼比較、市集報名截止怎麼看 | 實用原創指南與資料查核說明，連到相關工具 |

目前搜尋結果可見「擺個市集」「Loolii 市集」「集時通」等同類工具；不宣稱特定 Google 名次、搜尋量或難度。優先競爭明確攤商需求與地區長尾；避免模仿主辦方、複製他站文章、大量生成薄內容或無資料縣市/月份頁。未來地區頁須具真實、可閱讀的活動內容、獨立 URL 與內部連結，不將無限組合篩選網址逐個索引。

## 4. 正式開放前驗收

1. 完整既有 CI 與新增 SEO handler/launch gate 測試通過；確認原卡片 PR 與公開流程無回歸。
2. Production 實測首頁/找市集/行事曆及代表性活動（未知費用、候補、過期報名、跨日、多場次）、不存在 ID、資料失敗；核對原始 HTML、實際瀏覽畫面、HTTP 200/404/503、canonical、robots、sitemap、JSON-LD。檢查 /admin/、收藏、回報、preview 不索引，無 fixture/憑證/私人資料。
3. 開放時由使用者確認長期正式網址（現有 marketlist-beta.vercel.app 可作候選，不擅自購買網域），明確核准開放索引，設定正式 Production SITE_URL 與 MARKET_SEO_INDEX=1 並重新部署；驗證 robots/sitemap 與單一 canonical。
4. 在 Google Search Console 建立/驗證該 URL-prefix 或自有網域資源；提交 sitemap，使用 URL Inspection / Rich Results Test 抽驗。一般市集頁不使用只適用特定內容的 Indexing API。
5. 維持原資料人工審核；變更活動不必每次重新部署，只由已核准公開快照更新 sitemap/詳情。

## 5. 排名監測

開放後以 Search Console 的實際查詢與頁面資料建立基準：有效索引數/排除原因、曝光、點擊、CTR、平均排名、核心地區與活動長尾。採 28 日與前 28 日同條件比較；另紀錄快照量與季節、裝置、地區差異。排名變動不能承諾固定名次或時程。依實測修正高曝光低 CTR 的 title/description、已探索未索引的頁面、資料品質與內部連結，避免買連結、假評論及關鍵字堆砌。Google 的 sitemap 提交是發現提示，非收錄或排名保證。

官方依據：
- https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
- https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap
- https://developers.google.com/search/docs/appearance/structured-data/event
- https://developers.google.com/search/docs/monitor-debug/search-console-start/
