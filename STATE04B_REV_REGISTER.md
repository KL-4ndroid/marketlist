# STATE 04B REV 登錄（本機，未部署）

基準 ZIP：6e19b86b1df158cc8e7f5d78af65efc684cb7de9；獨立本機 Git 基準。STATE 04C HOLD。

| REV | 狀態 |
|---|---|
| 01–02 | 前輪本機修復，回歸通過 |
| 03 | Sharp BLOCKED，依賴與 lockfile 未改 |
| 04–07 | 私人備註僅登錄及規劃，產品語義未改 |
| 08 | 本機完成：先讀最新 revision；衝突拒絕，不覆寫 |
| 09 | 本機完成：設定與實際投放分離 |
| 10–11 | 本機完成：同源設定每 60 秒查核、10 秒逾時、台灣日期邊界撤除；瀏覽器待驗收 |
| 12 | 本機確認機制完成；外部目的地可信度及瀏覽器待驗收 |
| 13 | 移除前端 Google loader；靜態測試通過，瀏覽器未驗收 |
| 14–15 | SQL 驗收／回復規劃，未修改 schema |
| 16 | 本機 Handler 拒絕歧義參數及路徑衝突；實際 Rewrite 待 DEV |
| 17 | 本機完成：目前與未來廣告行為分離；私人備註不改 |
| 18 | Batch 01 路由零 IO、Batch 02 停用與生命週期單元測試通過；E2E、SQL、Sharp 未驗收 |

本批 16 個拒絕情境共用 RPC、Storage、fetcher trap，呼叫數為零；另測四組 canonical/rewritten 路由回應一致。Google 測試為靜態來源檢查，不是瀏覽器注入測試。未改私人備註、環境、SQL、部署或權限。未推送、合併、解除 HOLD。下一批建議 REV-08/10/11，須維持授權範圍。

## Batch 02

328/328 Node 測試通過，33 路由建置成功。新增四組測試：最新 revision、衝突／失敗、查核節流與恢復、台灣午夜 Banner／合作連結、隱藏頁面與逾時。可見頁面查核週期 60 秒（請求完成後計時），逾時 10 秒；隱藏頁面撤除並取消請求，返回重新驗證。無第三方追蹤或曝光 API。瀏覽器計時節流、DOM、焦點、實際 Rewrite 待驗收。私人備註不改，Sharp BLOCKED，04C HOLD。

## Batch 03

330/330 Node 測試通過，33 路由建置成功。新增兩組測試：目的地解析與拒絕條件、管理及隱私文案與確認流程靜態檢查。沿用原生確認視窗，不新增白名單、不連線外部網址、不驗證轉址或可信度。瀏覽器互動及長網址可讀性待驗收。Sharp BLOCKED；私人備註僅規劃；04C HOLD。

## Final Review
本輪清空繼承環境後 npm test 330/330、build 33 routes、git diff --check 通過。Chromium/Python Playwright 存在，但模擬網域與 loopback 導覽皆 ERR_BLOCKED_BY_ADMINISTRATOR；未完成 E2E，不繞過政策。
- REV-14：SQL 靜態最小權限、invoker、revision、交易一致性設計已核對；service_role 直接 RPC 仍可繞過 JS 業務驗證，實際角色及交易測試待另行授權。
- REV-15：稽核非快照，人工回復程序見 Final Review 報告，未實作回復或 schema。
- REV-18：330 項本機 Node 測試通過；實際 Rewrite、七寬度、焦點、DOM、SQL、Sharp 未驗收。
- REV-19（P1，待修正）：adsProjection 只傳 activeBanners，未開始的 Banner 無法由客戶端日期計時器預先得知，開始後須等下次設定查核；到期撤除不受此限制。屬行為限制，需明確驗收，不擴大公開投影。
- REV-20（P1，待驗收）：撤除聚焦的商業連結可能使鍵盤焦點遺失，插入／撤除 Banner 可能造成版面位移；未實測。
- REV-21（P1，待補）：現有 e2e/admin.spec.mjs 僅加入廣告模組資源，未實際操作廣告管理；market.spec.mjs 未測廣告生命週期。
- REV-22（P2，待修正）：MONETIZATION_OPERATIONS.md 仍只描述伺服器 Google 阻擋，未記錄前端移除 loader 及新查核週期。
私人備註僅規劃，Sharp BLOCKED；全部 PR 差異完整獨立審查仍未結案。NO-GO / 04C HOLD。無遠端寫入、部署、Migration 或權限異動。

## Owner decision / Muse handoff (2026-12-20)
Supersedes earlier pending entries: REV-04/06/07 owner accepts retirement; local spec/privacy/test aligned; REV-05 legacy-only confirmation added, cancellation preserves note. Local closure of 04–07, browser verification pending. REV-03 exact sharp 0.35.6 declared; Muse reports registry integrity and Node 24.22.1 linux-x64 native smoke success; not independently reproduced here. Lockfile absent; request Muse lockfile and actual candidate canonicalImage tests. REV-18/21 delegated to Muse, not passed. 331/331 local Node tests, 33 routes build. REV-12/14/15/16 deployment/18/19/20/21 remain pending evidence; full PR review and source tree verification pending. REV-22 manual updated. NO-GO / HOLD unchanged.

## Muse evidence / REV-20 follow-up (2026-12-20)
User-reported external evidence, raw attachments unavailable: Node 24.22.1 linux-x64, Playwright 1.66.1, Chromium 158; existing 48 PASS/1 BLOCKED_ENV, mock 18 PASS/1 FAIL, zero real network via route fulfillment. WebKit blocked. Prior 331/331 is authoritative; prior 332 claim unsupported. New local test adds one: 332/332, build 33 routes, Node 22.16.0.
- REV-03: Muse reports npm ci and canonicalImage PNG/JPEG/WebP, dimension, rotation, animation, invalid bytes, size and pixel limits PASS. Exact sharp 0.35.6; engines >=20.9.0 now declared. Lockfile held by Muse, reported SHA256 8b22bc18a3a76a671b9cdc3172c71cfe0e6eaeda3759f45f7758c8ea8192f737; bytes unavailable, root engines metadata must be regenerated/checked and new hash supplied. Integration evidence accepted, reproducible artifact pending.
- REV-04–07: owner confirmed semantics; Muse reports mock browser PASS; no automatic expiry, no upload, no deletion on unfavorite.
- REV-12: confirmation mock PASS; external destination trust pending.
- REV-18/21: partial external browser evidence accepted; one failure REV-20, cookie gate and WebKit blocked; raw scripts/traces unavailable; rerun changed candidate required.
- REV-19: external mock PASS for next successful poll; no early projection.
- REV-20: external FAIL focus BODY, scrollY 280 unchanged, CLS 0.124. Local fix transfers owned focus before removal to adjacent heading or main, preventScroll, temporary tabindex cleanup; reserves image ratio during load only. No permanent empty slots; insertion/removal CLS remains to measure. Local simulated DOM test PASS, browser retest pending.
- NO-GO: priority 1 REV-20 retest and lockfile root metadata/hash; 2 WebKit/cookie gate and full source/PR review; 3 Preview isolation and target verification; 4 separately authorized DEV SQL/Storage/Rewrite/HTTP and recovery rehearsal; external destination trust and real-device checks pending. 04C/Production HOLD; no remote writes or unlocks.

## Muse final recheck / evidence reconciliation (2026-12-20)
Supersedes historical status entries above. Original tested patch remains immutable: 106928 bytes, SHA256 79b784a3e8b82e025cb27fbb0afe202dcac007bfd5aebcb2c87671cd009184d1, 24 files, base 6e19b86b. Local log and Muse agree 332/332 (previous 331/331 + one focus test), build 33 routes. Unsupported 107642 bytes and 333/333 withdrawn. No new test execution this round.
- REV-03 CLOSED for local dependency delivery: uploaded original lockfile SHA256 8b22bc18a3a76a671b9cdc3172c71cfe0e6eaeda3759f45f7758c8ea8192f737 (19444 bytes); root engines only added, reconstructed 19499 bytes SHA256 acfd8729ec2d5b353069242990e59f6db8ae50118f1fa70d4271534ba236dad5 exactly matches Muse regenerated version. Root metadata matches package.json, sharp 0.35.6, platform packages 0.35.6, libvips 1.3.5. Adopted locally. npm ci and native integration PASS are Muse evidence, not rerun locally.
- REV-20 CLOSED focus: Muse reports A -> H2 依地區探索, tabindex=-1, scrollY 280 unchanged. P3 residual CLS 0.114 focused removal vs 0.124 prior, unfocused 0.016; no permanent blank slot. Track residual separately, no further product changes authorized here.
- REV-18/21 PARTIAL: prior Chromium mock evidence and focused recheck accepted as user-reported; WebKit BLOCKED_ENV, cookie gate untested, raw scripts/traces unavailable. No full suite rerun count inferred from focused recheck. REV-19 mock PASS retained.
- REV-22 local manual changes exist; final operational manual reconciliation remains open per owner. Full PR #17 diff/source review open.
- NO-GO: 1 full PR/source review and operational manual reconciliation; 2 WebKit/cookie gate and raw evidence; 3 Preview isolation/actual DB target read-only verification before any DEV writes; 4 separately authorized DEV SQL role/transaction, Storage, Rewrite/HTTP and recovery rehearsal; 5 external destination trust and real device checks; P3 CLS tracked. 04C/Production HOLD, Google lock and all security constraints unchanged. No remote operations, installs, or product logic changes this round.

## Final Closure Review（2026-12-20）
REV-22 CLOSED（本機文件）：營運手冊補齊查核、停用、Google、備註、回復、依賴及證據限制。REV-03/20 結案不變，P3 CLS 0.114 保留。REV-18/21 partial；WebKit BLOCKED_ENV、cookie gate 未驗、原始 E2E 證據未取得。既有 332/332、33 routes，不重跑。
PR #17 open，head 6e19b86b1df158cc8e7f5d78af65efc684cb7de9，base b84b61fcceb1b17c5d21fd3498618cc326ac9288；30 份 patch 清單已取得，本輪補查營運、RPC allowlist、HTML、Rewrite、Banner 契約與素材 adapter。未完成全量獨立逐行審查。GitHub connector 不提供 tree 讀取且 commit 回傳無 tree；本機基準 208 檔與原 ZIP 位元組一致，不等同遠端 tree 證明。原 Muse patch 106928 bytes，24 檔，套用成功；除已更新 REV 文件外一致。lockfile 根 metadata 一致，SHA256 acfd8729ec2d5b353069242990e59f6db8ae50118f1fa70d4271534ba236dad5。
P0 Preview generic remote intake=true、auto publish=true，無通用 review 設定，URL sensitive 未解密；舊 stability branch auto=true。PROD review/auto=false/SEO=0，URL 符合 PROD；兩 Supabase 專案健康且分離，但實際 runtime target 未驗。第二 Vercel 專案相關設定未見，角色未明。NO-GO / 04C HOLD / Production HOLD。無產品邏輯修改、遠端寫入、解密、部署或 Migration。
