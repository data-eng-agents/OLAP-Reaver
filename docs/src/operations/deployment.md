# Deployment Guide

`rolap-server` is designed as a single static binary deployable on Linux (`systemd`) or Windows Services (`sc.exe`), binding cleanly behind HTTPS/TLS or a trusted reverse proxy.

## Bind Policy & TLS Enforcement (`ADR-0013`)

- **Default bind:** `127.0.0.1:8081` (loopback cleartext is allowed for local development).
- **Non-loopback bind (`ROLAP_BIND=0.0.0.0:8081`):** Refuses to start unless **both** `ROLAP_TLS_CERT` and `ROLAP_TLS_KEY` PEM paths are configured.
- Setting `ROLAP_TRUST_PROXY=1` trusts forwarded headers behind a local TLS terminator, **never** bypassing the non-loopback TLS startup guard.

Generate development SAN certificates with:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/gen-dev-cert.ps1
```

## Service Installation

### Linux (`systemd`)

1. Install using `packaging/rolap-server.service` (`User=rolap`, `ProtectSystem=strict`, `NoNewPrivileges`, `ExecStartPre=... check-config`).
2. Validate locally using the reproducible WSL test installer (`scripts/install-rolap-wsl.sh`).

### Windows Service

Run from an elevated PowerShell session:

```powershell
powershell -ExecutionPolicy Bypass -File packaging/install-windows-service.ps1 `
  -Config C:\ProgramData\rolap\rolap.toml `
  -EnvPath C:\ProgramData\rolap\rolap.env
```

Use `-Uninstall` to cleanly remove the Windows service.

## Packaging & Release Bundles

Build checksummed release archives (server binary, CLI, `rolap-mcp-stdio`, web SPA, Power BI `.mez`, and optional Tauri installers):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/release-bundle.ps1
```

```bash
./scripts/release-bundle.sh
```
