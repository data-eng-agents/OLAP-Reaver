# Security, RLS & Authentication

## Mandatory Row-Level Security (`ADR-0001`)

Security predicate injection happens inside **`rolap-ir`**, **before** lowering to Relational IR and long before dialect SQL generation:

- Calculated members, ratios, YoY `offset` shorthands, PG-Wire, and Arrow Flight SQL queries lower through the governed pipeline and cannot bypass or infer values outside the authenticated role's slice.
- Multi-tier Moka query caches (`rolap-cache`, `ADR-0004`) isolate cached entries via `scoped_query_hash`, which hashes the namespace, schema fingerprint, catalog, normalized MDX, role scope, row limit, and sorted `$user.*` / `$session.*` attributes (`execute.rs`).

## Authentication & Secret Handling

| Surface | Mechanism | Notes |
|---|---|---|
| **Server Data & Control Plane** | HTTP Basic (`ROLAP_USERNAME`/`ROLAP_PASSWORD`, `ROLAP_USERS_JSON`, `[[users]]`), HS256 JWT (`ROLAP_JWT_SECRET`), and OIDC JWKS (`[oidc]` / `ROLAP_OIDC_*`) (`ADR-0011`, `ADR-0012`) | Returns `503 Server disabled` until at least one auth source is provisioned; comparisons use constant-time checks (`auth.rs`) |
| **Impersonation (`EffectiveUserName`)** | Restricted to `is_admin` principals or accounts listed in `ROLAP_TRUSTED_SERVICE_PRINCIPALS` (`trusted_service_principals`) | Unprivileged callers cannot switch roles via XMLA `EffectiveUserName` (`routes.rs`); `ROLAP_ALLOW_UNRESTRICTED_ADMIN=1` is an explicit opt-in override only |
| **Listener Bind Policy** | Loopback-or-TLS enforced by `bind_policy` (`runtime.rs`) | Governs HTTP/XMLA (`ROLAP_BIND`), PostgreSQL wire v3 (`ROLAP_PGWIRE_BIND`), and Arrow Flight SQL (`ROLAP_FLIGHT_BIND`); non-loopback binds require both `ROLAP_TLS_CERT` and `ROLAP_TLS_KEY` |
| **Desktop Passwords** | OS Keychain (`ADR-0014`) | Windows Credential Manager / macOS Keychain / Secret Service; explicit user opt-in required to write to YAML |
| **TLS Certificate Pinning** | Leaf SHA-256 pinning (`ADR-0015`) | Additional check alongside system CA trust store; changed fingerprints block cleanly with remediation |
| **Exports & Cancellation** | CSV formula neutralization & `KILL QUERY` token guards | CSV exports neutralize leading spreadsheet formula characters (`control.rs`, `csv.ts`), query-cancellation tokens are validated, and audit paths enforce UUID checks |
| **XMLA Client Strings & Browser Storage** | Zero-secret enforcement | Passwords/PWD/tokens are stripped on paste and never saved to `localStorage` or `.odc`/`.pbids` exports |

## Safe Fault Reporting

All user-facing errors map to structured `Fault` payloads (`code`, `message`, `remediation`, `detail`) with automatic credential masking via `rolap_logging::redact_secret` and `redact_connection_string`.

## Known Pending Hardening

The following open items are queued for the host Rust verification pass and are **not** yet closed:

- **`MDSCHEMA_MEMBERS` RLS & identifier quoting** (`crates/rolap-xmla/src/discover.rs:2421-2523`): runs `SELECT DISTINCT` without injecting the role's RLS predicate, emits MySQL time-part syntax on wildcard dialects, and interpolates table/column references unquoted.
- **HS256 JWT claim enforcement** (`crates/rolap-server/src/auth.rs:463-534`): `verify_hs256_jwt` currently treats `exp` as optional and skips `iss`/`aud` validation.
- **Desktop table preview quoting** (`crates/rolap-desktop/src/commands/mod.rs:2622-2651`): `preview_source_table` builds `catalog.schema.table` without dialect-specific identifier quoting.
- **Admin gate legacy fallback** (`crates/rolap-server/src/control.rs:438-441`): `gate_admin` currently allows any legacy authenticated user through when neither HS256 JWT nor OIDC is configured.

