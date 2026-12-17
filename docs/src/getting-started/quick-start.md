# Quick Start

Follow this guide to run a local OLAP Reaver server and Desktop Studio against a live dataset in a few minutes.

## 1. Initialize Workspace Configuration

Generate non-secret starter configuration files and verify your environment:

```powershell
# Using the CLI crate
cargo run -p rolap-cli -- init
cargo run -p rolap-server -- init
```

Validate any server config before launching:

```powershell
cargo run -p rolap-server -- check-config --config rolap.toml
```

## 2. Start the Local OLAP Server (Loopback)

Set server authentication credentials and target analytical engine environment variables, then launch `rolap-server`:

```powershell
# On Windows, prefer scripts/cargo.ps1 for MSVC C-crate env setup
$env:ROLAP_USERNAME = "studio"
$env:ROLAP_PASSWORD = "s3cret"
$env:ROLAP_SCHEMA = "schemas/examples/foodmart_cube.yaml"
$env:ROLAP_CLICKHOUSE_ENDPOINT = "127.0.0.1:9000"
$env:ROLAP_CLICKHOUSE_USER = "rolap"
$env:ROLAP_CLICKHOUSE_PASSWORD = "rolap"
$env:ROLAP_CLICKHOUSE_DATABASE = "foodmart"

powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 run -p rolap-server
```

> **Note:** `rolap-server` binds cleanly to loopback (`127.0.0.1:8081`) by default. Non-loopback binds (`ROLAP_BIND=0.0.0.0:8081`) require `ROLAP_TLS_CERT` and `ROLAP_TLS_KEY` per [Security, RLS & Authentication](../operations/security-rls-auth.md).

## 3. Launch Desktop Studio

In a second terminal, launch the Vue + Tauri Studio (or use the unified dev launcher `scripts/rolap-start.ps1`):

```bash
cd crates/rolap-desktop/apps/desktop
npm install
npm run dev
```

```powershell
# Launch Tauri desktop shell (after Vite dev server is running on port 1420)
powershell -ExecutionPolicy Bypass -File crates/rolap-desktop/scripts/run-desktop.ps1
```

## 4. Run Your First Query

1. Open **Query Console** (`Ctrl+K` → `Query Console`).
2. Select a cube from the schema explorer or starter template (`SELECT {[Measures].[Unit Sales]} ON COLUMNS, NON EMPTY {[Product].[Brand].Members} ON ROWS FROM [Sales]`).
3. Press **`Ctrl+Enter`** to execute over `/xmla` and inspect results in the grid or switch to **Pivot Builder**.

## Next Steps

- Connect external BI tools via [XMLA Endpoints & Connection Strings](../guide/xmla-endpoints-and-bi.md).
- Inspect supported databases in [Connecting Analytical Databases](../guide/connecting-databases.md).
