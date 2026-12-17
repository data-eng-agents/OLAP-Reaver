# Configuration Reference

## Server Configuration (`rolap.toml` + Environment Variables)

Non-secret server configuration lives in `rolap.toml` (template at `packaging/rolap.toml.example`). Credentials and secrets are supplied strictly via environment variables or service environment stores:

| Variable | Purpose | Default / Example |
|---|---|---|
| `ROLAP_BIND` | Full HTTP/XMLA bind address | `127.0.0.1:8081` |
| `ROLAP_TLS_CERT` / `ROLAP_TLS_KEY` | PEM certificate & key paths (required off loopback) | `/etc/rolap/cert.pem` |
| `ROLAP_USERNAME` / `ROLAP_PASSWORD` | Control-plane + XMLA HTTP Basic credentials (`503` if unset) | `studio` / `<secret>` |
| `ROLAP_SCHEMA` | Path to cube YAML file or schemas directory | `schemas/examples/foodmart_cube.yaml` |
| `ROLAP_CLICKHOUSE_ENDPOINT` | Native ClickHouse host:port (use `127.0.0.1:9000` on Windows) | `127.0.0.1:9000` |
| `ROLAP_PGWIRE_BIND` | Optional PostgreSQL wire v3 listener address | `127.0.0.1:5433` |
| `ROLAP_FLIGHT_BIND` | Optional Arrow Flight SQL bind address | `127.0.0.1:8815` |
| `ROLAP_XMLA_TABULAR` | Advertise Tabular Level 3 metadata (`TMSCHEMA_*`/`CSDL`) | `true` |
| `ROLAP_LOG_DIR` | Override server JSONL log output folder | `/var/log/rolap` / `%ProgramData%\rolap\logs` |

Validate config prior to starting the server:

```bash
rolap-server check-config --config rolap.toml
```

## Desktop Studio Configuration (`OlapAssist.yaml`)

Desktop Studio reads non-secret workspace and server profiles from `OlapAssist.yaml` (override path with `ROLAP_ASSIST_CONFIG`, e.g. `OlapAssist.local.yaml` during development so tracked templates stay clean):

- `server.profiles[]`: Named remote server targets; passwords reside in OS Keychain (`credential_ref`) with optional explicit fallback (`ADR-0014`), and leaf SHA-256 certificates can be pinned (`ADR-0015`).
- `workspace`: Persisted Query Console tabs, active tab, and saved MDX queries (`get_workspace` / `save_workspace`).
- `logging.dir`: Custom desktop operational log folder (`~/OlapAssistant/logs` default).
