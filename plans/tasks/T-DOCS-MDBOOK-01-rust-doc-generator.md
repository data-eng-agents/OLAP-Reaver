# T-DOCS-MDBOOK-01 — Modern Rust Documentation Generator (`mdBook` + `rustdoc`) & Mandatory Doc Sync

- **Status:** `[~]` In progress
- **Owner area:** `/docs/` (`docs/book.toml`, `docs/src/**`, `docs/index.md`), `/scripts/build-docs.{ps1,sh}`, `/scripts/check-docs.mjs`, `/.github/workflows/ci.yml`, `/AGENTS.md`, `/README.md`
- **Normative specs / ADRs:** [`AGENTS.md`](../../AGENTS.md), [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md)

## Goal
Establish a unified, modern Rust documentation site combining **`mdBook`** (user-facing and architectural documentation with standard menus: Quick Start, Installation, User Guide, Operations & Governance, Reference, Development) and **`cargo doc` / `rustdoc`** (crate API documentation mounted under `/api/`), together with automated validation scripts and a **mandatory `AGENTS.md` rule** requiring contributors and AI agents to update documentation whenever features are added or modified.

## Scope / Out of Scope
- **In scope:**
  - `docs/book.toml` (`src = "src"`, `build-dir = "../target/book"`, HTML search/copy/fold-chapters enabled, GitHub edit links).
  - Complete `docs/src/SUMMARY.md` tree and authored chapters covering:
    - Introduction
    - Getting Started: Quick Start, Installation & Prerequisites, Architecture Overview
    - User Guide: Connecting Analytical Databases, Semantic Modeling & Cube YAML, MDX Query Console & Autocomplete, XMLA Endpoints & Connection Strings, Browser Pivot & Exports, Visual Cube Designer & Profiler
    - Operations & Governance: Deployment Guide, Configuration Reference, Security / RLS / Auth, Observability & Audit Logs, Editions & Licensing
    - Reference: CLI Reference, MDX Language & Functions, XMLA Rowsets & Protocols, Analytical Engines & SQL Dialects, Rust API Reference (`rustdoc`)
    - Development: Testing & Compatibility Corpus, Architecture Decision Records, Documentation Authoring Guide, Changelog & Releases
  - Cross-platform documentation build scripts (`scripts/build-docs.ps1`, `scripts/build-docs.sh`) combining `mdbook build docs` + `cargo doc --workspace --no-deps --exclude rolap-test-harness` + copying `target/doc` → `target/book/api`.
  - Fast Node.js structural doc verifier (`scripts/check-docs.mjs`) checking `book.toml`, every `SUMMARY.md` link target exists, and all internal relative markdown links resolve cleanly (runs in CI and on containers without Rust/mdBook installed).
  - GitHub Actions CI `docs` job (`/.github/workflows/ci.yml`) running `node scripts/check-docs.mjs`, pinned `mdBook` build, and `cargo doc`.
  - Mandatory **Documentation Maintenance (`mdBook` + `rustdoc`)** policy in `/AGENTS.md` and script catalog entries in `/README.md` + `/docs/index.md`.
- **Out of scope:**
  - Deleting or moving existing root `docs/*.md` or `docs/adr/*.md` normative documents referenced across codebase/ADRs (preserve existing paths and integrate cleanly).
  - Using unpinned `curl | sh` installers in CI workflows.

## Stage 1 — UI/UX Design (Docs Portal Structure)
- Standard searchable sidebar menu organized by user journey (`Introduction` → `Getting Started` → `User Guide` → `Operations & Governance` → `Reference` → `Development`), code-block copy buttons, collapsible chapter groups (`foldable = true`, `level = 1`), light/navy/ayu/coal theme support in `mdBook`, and direct navigation into `/api/` `rustdoc` crate reference.

## Stage 2 — Database & Persistence Design
- **Explicit "No DB tables or config schema changes" declaration:** Static Markdown + Rust doc-comment build outputs (`target/book`) only; no application database, YAML runtime config, or `localStorage` changes.

## Stage 3 — Central Event Dispatcher & Audit Log Dispatch
- **No runtime event changes:** Pure build-time documentation generation and validation.

## Stage 4 — Test Design
- **Structural validation (`node scripts/check-docs.mjs`):**
  - Parses `docs/book.toml` and verifies `docs/src/SUMMARY.md` exists.
  - Verifies every chapter link in `docs/src/SUMMARY.md` points to an existing `.md` file inside `docs/src/`.
  - Verifies every relative Markdown link inside `docs/src/**/*.md` resolves to an existing file on disk (ignoring external `http(s)://` URLs and build-time `../api/` `rustdoc` mount path).
  - Exits non-zero on any missing chapter or broken relative link.
- **Host / CI Full Build Verification:**
  - `scripts/build-docs.ps1` / `scripts/build-docs.sh`: builds `target/book` (`mdbook`) + `target/doc` (`cargo doc --workspace --no-deps --exclude rolap-test-harness`) with `RUSTDOCFLAGS="-D warnings"`.

## Acceptance Criteria & Risks
- **Verification commands (container):** `node scripts/check-docs.mjs` passes cleanly with zero broken chapters or internal links.
- **Verification commands (host/CI):** `powershell -ExecutionPolicy Bypass -File scripts/build-docs.ps1` (or `./scripts/build-docs.sh`).
- **Risk & Mitigation:** Existing root `/docs/*.md` files contain relative links into `../crates/...` or `./adr/...` that break if blindly `{{#include}}`'d from `docs/src/`. *Mitigation:* Author dedicated, cleanly cross-linked `docs/src/` chapters anchored on current repo capabilities rather than raw `{{#include}}`, and validate every link via `scripts/check-docs.mjs`.
