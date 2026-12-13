# T-DBSCHEMA-COLS-01 — `DBSCHEMA_COLUMNS` eMondrian Oracle Reconciliation

- **Status:** `[~]` Code complete — awaiting Windows MSVC host `cargo test -p rolap-xmla` & live `rowset-diff.ps1` verification
- **Owner area:** `crates/rolap-xmla/src/discover.rs`, `docs/EMONDRIAN-XMLA-ROWSET-REFERENCE.md`
- **Normative specs / ADRs:** [`docs/EMONDRIAN-XMLA-ROWSET-REFERENCE.md`](../../docs/EMONDRIAN-XMLA-ROWSET-REFERENCE.md), [`docs/TESTING.md`](../../docs/TESTING.md)

## Goal

Reconcile OLAP Reaver's `DBSCHEMA_COLUMNS` rowset schema (`28` OLE DB columns today) with the eMondrian oracle (`13` columns, spelling `COLUMN_HASDEFAULT` as `COLUMN_HAS_DEFAULT`) so clients querying `DBSCHEMA_COLUMNS` receive byte-shape XSD column declarations matching the oracle in exact declaration order.

## Scope / Out of Scope

- **In scope:** Align `DBSCHEMA_COLUMNS_XSD` and `rowset_columns("DBSCHEMA_COLUMNS")` in `crates/rolap-xmla/src/discover.rs`, regenerate oracle capture docs if needed, and update `test-workspace/scripts/rowset-diff.ps1` verification so 17/17 rowsets report `MATCH`.
- **Out of scope:** Altering populated `MDSCHEMA_*` or `TMSCHEMA_*` rowsets already validated against Excel and Power BI.

## Stage 1 — UI/UX Design

Backend XMLA protocol change only — zero direct UI surface change. Server schema mismatch faults continue to surface through `DiscoverPanel.vue` and `Logs.vue`.

## Stage 2 — Database & Persistence Design

**No new DB tables or config schema changes.** `DBSCHEMA_COLUMNS` XSD metadata is compiled statically inside `crates/rolap-xmla/src/discover.rs`.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

Reuses existing XMLA Discover `EventDispatcher` spans and `query_log` / tracing correlation (`crates/rolap-xmla/src/routes.rs`).

## Stage 4 — Test Design

- Update/add Rust unit assertions in `crates/rolap-xmla/src/discover.rs` (`every_served_rowset_emits_its_columns_in_xsd_order`, `advertised_rowsets_are_exactly_answerable_rowsets`).
- Run `test-workspace/scripts/rowset-diff.ps1` against live eMondrian + `rolap-server` on the Windows test cluster expecting `17/17 MATCH`.

## Acceptance Criteria & Risks

- `scripts/cargo.ps1 test -p rolap-xmla` passes on Windows MSVC host.
- `test-workspace/scripts/rowset-diff.ps1` reports `MATCH` on `DBSCHEMA_COLUMNS` without regressing Excel MSOLAP handshakes (`test-workspace/scripts/excel-probe.ps1`).
