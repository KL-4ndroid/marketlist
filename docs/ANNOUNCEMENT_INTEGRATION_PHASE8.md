# MARKET DAYS v1.1 integration branch — Phase 8

Base: d355af491bbd1f2d76dfacdc6a6d9cc883df42a2 (DEV stability branch; do not merge to main before reconciling the production fixes).

Source-only integration of the tested Phase 7 modules, with 201/201 Node regression checks on the verified subset on 2026-12-15 (198 without the optional historical approved base). The historical private base and credentials are not committed. The synthetic SQLite rehearsal is test-only. Run `node --test test/announcement-integrated/*.test.mjs` on Node 22; `MD_TEST_SAVED_BASE` is optional and must point to an authorized historical V18 file, never add it to Git.

No production or DEV deployment, migration, receipt, or publication is authorized by this branch. The integrated HTTP adapter and GAS packet helper remain review-only and are not registered in Vercel or the scheduled worker. Existing bound-3 and 010–012 release gates stay intact. Indexed announcements are research-only; public validation continues to require direct evidence. PostgreSQL native transaction/role checks, full repository tests/build, cloud end-to-end, browser accessibility and per-batch approval remain required. Do not replay 010–012; live DEV previously contained the associated objects. Do not commit private data or tokens. Per semi-auto operations v1.2: manual search, explicit batch approval, GAS safe publication; research schedules remain disabled. Production 401 has not been rechecked.

Next: design the operator-only native PostgreSQL receipt binding raw candidate/evidence/delta/proposal and current version/epoch; integrate disabled-by-default review route and verify read-only server behavior. No SQLite runtime dependency, no paid resources.
