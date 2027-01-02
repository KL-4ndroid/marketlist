# MD-QA acceptance matrix
All cases initially NOT RUN. Use localhost fixture (npm run dev:test), isolated profile and no production credentials. Verify exact local port from current serve configuration. For admin use isolated mock/DEV only, never publish or delete.
| Case | Expected behavior | Evidence |
|---|---|---|
| Home | Search and decision information accessible, no misleading statuses | screenshot + task trace |
| Search/filter | Draft cancel retains previous conditions; apply changes results; unknown fees not free | trace + regression |
| Detail | Dates, fees, source and availability truthful; return retains position | trace + screenshot |
| Calendar | Actual sessions and deadlines distinct; no inferred dates | trace + regression |
| Favorites/planning | Reload persists fixture data locally; no private data transmission | trace + network observation |
| Error/loading | Clear state and retry; no false success | controlled failure trace |
| Responsive | 320,390,430,768,1440 CSS px; no clipped tasks; keyboard and focus usable | screenshots + manual checks |
| Admin mock | Invalid upload reports failure; no production writes | isolated trace |
Record commit, tool version, environment, viewport, steps, expected/actual, evidence path, severity P0/P1/P2, status PASS/FAIL/BLOCKED/NOT RUN. Redact secrets and private records. P0/P1 unresolved blocks acceptance; P2 requires documented disposition. AI opinions are not test results. Existing CI remains unchanged. Independent review must be identified separately from self-review.
