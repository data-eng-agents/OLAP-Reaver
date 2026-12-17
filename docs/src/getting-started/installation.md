# Installation & Prerequisites

## System Requirements

| Component | Minimum Requirement | Purpose |
|---|---|---|
| **Rust Toolchain** | Stable 1.80+ (`rustfmt`, `clippy`, `rustdoc`) | Compiling workspace crates & API docs |
| **C/C++ Compiler** | MSVC Build Tools / VS 2022 (`cl.exe`) on Windows, `gcc`/`clang` on Linux/macOS | Native crates (`turso`, `aws-lc-sys`, `zstd-sys`) |
| **Node.js** | 20+ (`npm`) | Desktop Studio frontend, unit tests, Playwright |
| **mdBook** *(optional)* | `mdbook` 0.4+ (`cargo install mdbook`) | Building the offline HTML documentation site |
| **Docker Compose** *(optional)* | Docker Desktop / Compose v2+ | Local compatibility test cluster (ClickHouse, Doris, eMondrian) |

## Windows MSVC Setup

Some server and desktop dependencies (`rolap-audit` → `turso`, `clickhouse-arrow` → `aws-lc-sys`) compile C code via `cc-rs`. Always invoke Cargo through the repository wrapper on Windows so MSVC `vcvarsall.bat` and `CC=cl`/`CXX=cl` match across builds:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/cargo.ps1 build -p rolap-server
```

Mixing shell environments (calling bare `cargo` after `scripts/cargo.ps1`) invalidates `cc-rs` caches and triggers full downstream relinks.

## Installing the Documentation Generator

```bash
# Install mdBook for building docs/src into target/book
cargo install mdbook --locked
```

Then build the complete HTML guide + `rustdoc` crate API documentation:

```powershell
# Windows PowerShell
powershell -ExecutionPolicy Bypass -File scripts/build-docs.ps1
```

```bash
# Linux / macOS / WSL
./scripts/build-docs.sh
```

## Excel Client Prerequisites (Windows Only)

The OLAP Reaver server has zero Windows/Office dependencies. To connect Microsoft Excel PivotTables locally over XMLA, ensure the **MSOLAP OLE DB provider** (`Provider=MSOLAP`) is registered:

```powershell
reg query "HKCR\MSOLAP\CLSID"
```

If Click-to-Run Office left `msolap.dll` unregistered, register it from an elevated prompt as described in [XMLA Endpoints & Connection Strings](../guide/xmla-endpoints-and-bi.md).
