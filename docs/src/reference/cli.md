# CLI Reference

The `rolap` binary (`crates/rolap-cli`) provides operational lifecycle, datasource, schema, and licensing commands (`T-CLI-SCOPE-01`).

## Subcommands Overview

```text
rolap <COMMAND>

Commands:
  init        Initialize starter configuration and workspace folders
  start       Launch local rolap-server instance
  stop        Stop a running PID/service instance cleanly
  status      Inspect server health, version, capabilities, and active port
  migrate     Apply control-plane metadata database migrations (Turso / Postgres)
  datasource  Manage analytical datasources (`add`, `list`, `test`)
  license     Manage Ed25519 entitlement tokens (`status`, `activate`, `request`, `import`)
```

## Common Examples

### Datasources

```bash
# Register a datasource
rolap datasource add prod_ch --kind clickhouse --url 127.0.0.1:9000 --database analytics

# List configured datasources
rolap datasource list

# Test live connectivity
rolap datasource test prod_ch
```

### Migrations & Health

```bash
rolap migrate
rolap status --url http://127.0.0.1:8081
```

## `rolap-server` Subcommands

`rolap-server` itself exposes focused daemon subcommands:

- `rolap-server run` (default bare invocation)
- `rolap-server init` — writes starter directories and commented `rolap.toml` if absent
- `rolap-server check-config --config <path>` — validates bind/TLS/config invariants (exit `2` on startup refusal)
- `rolap-server service` — Windows Service / systemd service entrypoint
