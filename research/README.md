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
For a fresh local isolated session, after confirming permission, use the upstream
CLI's domain allowlist and content boundaries; for example:

    agent-browser --session md-research-unique --allowed-domains APPROVED_HOST --content-boundaries open APPROVED_HTTPS_URL
    agent-browser --session md-research-unique --allowed-domains APPROVED_HOST --content-boundaries snapshot > /private/market-research/snapshot.txt
    agent-browser --session md-research-unique close

Use a unique session name each run, no persistent profiles, credentials or cookies.
Browser host allowlists alone are not a complete security boundary; require local
public-only egress isolation and source permission. A redirect to another host or
blocked page is not a reason to relax restrictions. Import only the actual saved
snapshot and its actual observation time. CLI compatibility requires live testing.
See https://agent-browser.dev/security and https://agent-browser.dev/commands.

Crawl4AI: use --method crawl4ai --convert-html --input SAVED_HTML with original
URL and actual observation time, in a network-disabled isolated runtime. Uses
DefaultMarkdownGenerator directly without launching a browser. Or import an
existing raw_markdown UTF-8 file without --convert-html. No external LLM API.
See https://docs.crawl4ai.com/core/markdown-generation/ and upstream
crawl4ai/markdown_generation_strategy.py. Optional dependency not installed.

Poster: local Tesseract with chi_tra+eng language packs, --method poster-ocr
--input IMAGE (max 10 MiB), original URL, observed timestamp, ID and output.
Use only authorized public posters, review extracted text against the original.
No OCR output is proof, no unknown dates or fees are filled in.

After captures:
    python research/collect-manifest.py /private/market-research
    node research/cli.mjs report /private/market-research/manifest.json /private/market-research/report.json

Optional --base FILE is a local schema 1.0.0 reference snapshot; the tool
does NOT authenticate it or consider it the approved base. It uses names only
for possible matches; no changes, merges, or deletions. Captured text and the
original bytes are stored separately and SHA-256 checked. These hashes are
local artifact integrity, not source authenticity.
Report is not the official source-evidence or validation-report contract and
must never enter the intake folder. Same-day timestamp required; imports must
provide original observation time. Report creation is exclusive (no overwrite).
Query plan contains 440 city/keyword pairs plus six discovery queries. Optional
--queries FILE imports an operator-maintained JSON array, one item per actual
search with query (exact planned string), engine, observedAt (actual timestamp),
state (results/no-results/restricted/failed), resultUrls (nonempty public HTTPS
array for results, otherwise empty). Do not write records for unexecuted queries.
Report counts attempted and completed distinct queries per city, leaves all
unattempted queries explicit. Query logs are self-reported, not verification.
Coverage counts unique fixed sources, not national coverage or success rate.
Only actual fixed URL captures count; linked pages are separate observations.

## Phase status and acceptance

1. Eleven SKILL.md workflow instructions: local source, not installed into ChatGPT.
2. 28-source registry + bounded manual static capture + optional Scrapling parser.
3. Link extraction and browser snapshot import; dynamic browser operation is manual.
4. Local OCR adapter; accuracy on Taiwanese posters needs actual evaluation.
5. Optional offline Crawl4AI generator and Markdown import.
6. Query planner and search log for 22 cities and keyword discovery; search execution is manual.
7. Private report, coverage, hash and identity hints; no auto verification.

Run `node --test test/research.test.mjs` (also runs Python fixture tests when
Python 3 is available; missing Python fails in CI) or
`python3 -m unittest discover -s research -p 'test_*.py'`; optional tools and live sources require
separate smoke tests with permission. No scheduled or paid service is introduced.
Before any actual candidate is prepared, separately follow semi-auto v1.2:
read unique current GAS approved base, check raw/canonical hashes, pinned
authoritative Node risk preflight, round-specific approval and health. Never
write to Drive during research. No direct POST, no DB changes. If blocked,
report BLOCKED rather than claim NO_CHANGE or approval. Existing 401 is untouched.
