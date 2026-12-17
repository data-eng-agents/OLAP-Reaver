# Security, RLS & Authentication

## Mandatory Row-Level Security (`ADR-0001`)

Security predicate injection happens inside **`rolap-ir`**, **before** lowering to Relational IR and long before dialect SQL generation:

- Calculated members, ratios, YoY `offset` shorthands, and MCP/PG-wire queries cannot bypass or infer values outside the authenticated role's slice.
- Multi-tier Moka query caches (`rolap-cache`, `ADR-0004`) isolate cached entries by security principal/role key.

## Authentication & Secret Handling

| Surface | Mechanism | Notes |
|---|---|---|
| **Server Data & Control Plane** | HTTP Basic / OIDC claims (`ADR-0011`, `ADR-0012`) | Returns `503 Server disabled` until credentials are provisioned |
| **Desktop Passwords** | OS Keychain (`ADR-0014`) | Windows Credential Manager / macOS Keychain / Secret Service; explicit user opt-in required to write to YAML |
| **TLS Certificate Pinning** | Leaf SHA-256 pinning (`ADR-0015`) | Additional check alongside system CA trust store; changed fingerprints block cleanly with remediation |
| **XMLA Client Strings & Browser Storage** | Zero-secret enforcement | Passwords/PWD/tokens are stripped on paste and never saved to `localStorage` or `.odc`/`.pbids` exports |

## Safe Fault Reporting

All user-facing errors map to structured `Fault` payloads (`code`, `message`, `remediation`, `detail`) with automatic credential masking via `rolap_logging::redact_secret` and `redact_connection_string`.
