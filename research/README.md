# MARKET DAYS research workbench — DEV, manual only

This is an upstream research-leads tool, deliberately not an intake implementation.
Follows the project constitution and semi-auto operations v1.2 (2026-12-15).
No change to schema 1.0.0, authority engine, public UI, GAS, Drive, Vercel,
Supabase or scheduling. Production commissioning remains an independent gate.

## Run locally

Use Node 22 and Python 3.11+ in an isolated local environment. No installs are
needed for the standard HTML parser or report. Put all captures outside the
repository in an owner-only directory; never commit raw data or personal details.
Commands below are examples, not evidence that sources were accessed.

    node research/cli.mjs plan
    python research/capture.py --fixed-id fixed-02 --id first --method static-html --fetch-fixed --permitted --out /private/market-research

Only use --permitted after confirming source terms and authorization. Static
fetch is one fixed HTTPS URL, preceded by robots.txt, with public-IP pinned TLS,
no redirect, no retries, bounded response, delay. HTTP errors, missing robots,
unsupported encodings or inaccessible pages are blocked rather than bypassed.
Do not parallelize or loop this tool. A source capture is not evidence of
registration availability. No automated Meta scraping.

For approved HTML saved locally (UTF-8), select --method scrapling to use its
Selector for link extraction; text uses the standard HTML parser. Install
Scrapling in an isolated venv only after auditing and pinning package/version.
No stealth fetchers or anti-bot bypass. Optional dependency is not vendored.

Agent Browser: operator uses a clean isolated browser and permitted public URL,
reads page with snapshot (read-only), saves its text locally. Never click submit,
log in, reuse cookies, enable stealth or bypass access restrictions. Review each
destination separately, block internal destinations and downloads in the browser.
Import saved UTF-8 snapshot with --method agent-browser --input FILE
--observed-at ACTUAL_ISO_TIMESTAMP --url URL --id ID --permitted --out DIR.
For Google Forms read visible recruitment instructions only, not responses.
Agent Browser is operator-run; no automated browser subprocess here.

Crawl4AI: optional local HTML-to-Markdown workflow using approved HTML and
network-disabled isolated runtime. Use documented raw HTML mode; export
raw_markdown to a UTF-8 file and import as --method crawl4ai with original URL
and observation time. Never let untrusted HTML fetch subresources. No external
LLM API required. See https://docs.crawl4ai.com/core/local-files/ and
https://docs.crawl4ai.com/core/markdown-generation/. Optional runtime not installed.

Poster: local Tesseract with chi_tra+eng language packs, --method poster-ocr
--input IMAGE (max 10 MiB), original URL, observed timestamp, ID and output.
Use only authorized public posters, review extracted text against the original.
No OCR output is proof, no unknown dates or fees are filled in.

After captures:
    python research/collect-manifest.py /private/market-research
    node research/cli.mjs report /private/market-research/manifest.json /private/market-research/report.json

Optional third argument is a local schema 1.0.0 reference snapshot; the tool
does NOT authenticate it or consider it the approved base. It uses names only
for possible matches; no changes, merges, or deletions. Each captured text is
hashed, but these hashes are local artifact integrity, not source authenticity.
Report is not the official source-evidence or validation-report contract and
must never enter the intake folder. Same-day timestamp required; imports must
provide original observation time. Report creation is exclusive (no overwrite).
Query plan contains 440 city/keyword pairs plus discovery; record actual
executed searches independently, including no results/restricted/not checked.
Coverage counts unique fixed sources, not national coverage or success rate.
Only actual fixed URL captures count; linked pages are separate observations.

## Phase status and acceptance

1. Eleven SKILL.md workflow instructions: local source, not installed into ChatGPT.
2. 28-source registry + bounded manual static capture + optional Scrapling parser.
3. Link extraction and browser snapshot import; dynamic browser operation is manual.
4. Local OCR adapter; accuracy on Taiwanese posters needs actual evaluation.
5. Crawl4AI Markdown import; external conversion is manual.
6. Query planner for 22 cities and keyword discovery; search execution is manual.
7. Private report, coverage, hash and identity hints; no auto verification.

Run `node --test test/research.test.mjs`; optional tools and live sources require
separate smoke tests with permission. No scheduled or paid service is introduced.
Before any actual candidate is prepared, separately follow semi-auto v1.2:
read unique current GAS approved base, check raw/canonical hashes, pinned
authoritative Node risk preflight, round-specific approval and health. Never
write to Drive during research. No direct POST, no DB changes. If blocked,
report BLOCKED rather than claim NO_CHANGE or approval. Existing 401 is untouched.
