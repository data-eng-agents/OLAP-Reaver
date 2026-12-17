# Observability & Audit Logs

OLAP Reaver separates **operational logs** (`rolap_logging`, JSON lines) from **control-plane audit records** (`rolap-audit`, `EventDispatcher` + `CentralAuditManager`) so verbose debugging never distorts audit trails (`ADR-0019`, `ADR-0022`).

## Operational JSONL Logs (`app.log` & `rolap-server.log`)

- **Separate file prefixes:** `rolap-desktop` writes `app.log.<YYYY-MM-DD>`; `rolap-server` writes `rolap-server.log.<YYYY-MM-DD>` so log retention sweeps never clash.
- **Rotation:** Daily rolling files + opt-in per-day size cap on the server (`100 MB` → `.1`, `.2`) with 30-day retention sweep on startup.
- **Secret Redaction:** `redact_secret` masks values for keys like `password`, `pwd`, `token`, `api_key`, `authorization` in place while preserving readable error descriptions.

## Central Event Dispatcher & Audit Storage

1. **Frontend Bus (`src/lib/events.ts`):** Domain actions emit strongly typed envelopes (`query:executed`, `connection:probed`, `schema:saved`, `pivot:exported`) with canonical `eventId` and `requestId` correlation, mirrored into `ClientEventDispatcher` and bridged to `log_frontend_event`.
2. **Backend Dispatcher (`crates/rolap-audit`):** Non-blocking ring buffer + `broadcast` fan-out (`GET /logs/events/stream` SSE) + async persistence to `TursoSink` (libSQL default) or `PostgresSink` (HA, `ADR-0003`):
   - `query_log`: All MDX, PG-wire, MCP, and HTTP semantic queries with compiled SQL, latency, row count, and principal.
   - `system_events`: Lifecycle, connection, schema, export, and security fault events.

## Viewing Logs Remotely

Inside Desktop Studio's **Logs & Audit** (`/logs`), switch cleanly between `This machine` (local `app.log.*`) and the configured remote server (`GET /logs/app`, paged & filtered server-side with zero shared filesystems).
