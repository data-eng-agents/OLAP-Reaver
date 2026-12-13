# T-CLI-SCOPE-01 — Resolve Unimplemented `rolap` CLI Subcommands

- **Status:** `[~]` Code & docs complete — awaiting Windows MSVC host `cargo test -p rolap-cli` verification
- **Owner area:** `crates/rolap-cli/src/main.rs`, `docs/CLI.md`, `docs/RELEASE-AUDIT.md`, `CHANGELOG.md`
- **Normative specs / ADRs:** [`docs/CLI.md`](../../docs/CLI.md), [`docs/RELEASE-AUDIT.md`](../../docs/RELEASE-AUDIT.md) §1 & §4.4, [`docs/LICENSING.md`](../../docs/LICENSING.md)

## Goal

Eliminate the `"not yet implemented"` runtime bail stubs in `crates/rolap-cli/src/main.rs:227-235` (`init`, `start`, `stop`, `status`, `migrate`, `datasource`, `license`) so every command advertised by `rolap --help` in release binaries is either genuinely implemented or explicitly routed/removed before a GA release tag.

## Scope / Out of Scope

- **In scope:**
  - `rolap init`: generate starter `rolap.toml` + `schemas/foodmart.yaml` non-destructively (`--force` to overwrite).
  - `rolap status`: query control-plane `/healthz` + `/server/info` (and exit non-zero when offline), supporting `--server` & `-o json`.
  - `rolap start` / `rolap stop`: delegate/explain systemd / Windows SCM / `rolap-server` foreground execution cleanly rather than panicking `"not yet implemented"`.
  - `rolap migrate`: invoke/run Turso or Postgres audit schema initialization idempotently via `rolap-audit`.
  - `rolap datasource list|probe`: inspect `rolap.toml` `[[datasources]]` (redacting secrets) and test live connectivity.
  - `rolap license status|activate|import|request`: wire `rolap_license` offline Ed25519 verification & server `/license` endpoints.
- **Out of scope:** Duplicating Windows SCM service installer logic already handled by `packaging/install-windows-service.ps1`.

## Stage 1 — UI/UX Design

CLI terminal / JSON interface (`-o text|json`) matching existing `rolap cube validate` and `rolap doctor` output shapes (`{ ok, ... }` JSON envelope + crisp exit codes `0` / `1` / `2`).

## Stage 2 — Database & Persistence Design

- **No new DB tables or config schema changes.** `rolap migrate` runs existing `TursoSink` / `PostgresSink` DDL (`rolap-audit`); `rolap license` writes only to the standard server license path or OS keychain / `OlapAssist.yaml` without logging raw secrets.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch

- Server-targeted subcommands (`status`, `datasource probe` against `/datasources`, `license activate`) trigger normal server-side `EventDispatcher::dispatch_and_persist` entries (`ConnectionProbed`, `LicenseUpdated`).
- Local CLI commands emit structured `tracing` events without secrets.

## Stage 4 — Test Design

- Add CLI unit & integration tests in `crates/rolap-cli/tests/` covering `init`, `status`, `datasource list`, `license status`, JSON output schema, and secret redaction.
- Verify `scripts/cargo.ps1 test -p rolap-cli` and `scripts/cargo.ps1 clippy -p rolap-cli --all-targets -- -D warnings`.

## Acceptance Criteria & Risks

- Zero `"not yet implemented"` bail branches remain in `crates/rolap-cli/src/main.rs`.
- `docs/CLI.md` and `docs/RELEASE-AUDIT.md` updated to reflect live CLI parity.
