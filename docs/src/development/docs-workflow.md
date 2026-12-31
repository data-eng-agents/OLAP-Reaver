# Documentation Authoring Guide (`mdBook` + `rustdoc`)

OLAP Reaver maintains a single unified documentation portal built from `docs/book.toml` (`mdBook`) and workspace Rust doc comments (`cargo doc` / `rustdoc`).

## Mandatory 7-Stage Doc & Pricing Sync Rule (`AGENTS.md`)

Whenever you add, change, or deprecate a user-facing feature, CLI command, API type, configuration option, XMLA capability, or keyboard shortcut (following the **Mandatory 7-Stage Feature Delivery Flow** in `AGENTS.md` Stage 5):

1. **Edition & Pricing Check:** Classify the feature (`Community` / `Pro` / `Enterprise`), keep core local reading and safety/redaction controls free, and keep licensing docs (`docs/src/operations/licensing.md` / `src/pages/Plans.vue`) in sync.
2. **Honesty-Gated Landing & `README.md`:** Update `README.md` and landing copy only once the runtime feature actually ships.
3. **Update `docs/src/` (`mdBook`):** Update the relevant chapter, shortcuts, error codes, and `development/changelog.md` (and register new chapters in `docs/src/SUMMARY.md`).
4. **Update Rust Doc Comments (`///` / `//!`):** Keep public crate/module/function rustdoc comments synchronized so `cargo doc` stays accurate with zero warnings (`RUSTDOCFLAGS="-D warnings"`).
5. **Update Task Specs & `Task-List.md`:** Keep `plans/tasks/<TASK-ID>-*.md` aligned with implementation reality.

## Local Authoring Commands

```bash
# Structural check (fast, runs without Rust or mdBook installed)
node scripts/check-docs.mjs

# Full HTML mdBook + cargo doc build (into target/book/ & target/book/api/)
./scripts/build-docs.sh
```

```powershell
# Windows full docs build (uses scripts/cargo.ps1 MSVC env + mdbook)
powershell -ExecutionPolicy Bypass -File scripts/build-docs.ps1
```

## Live Preview While Editing

```bash
mdbook serve docs --open
```

When adding links inside `docs/src/**/*.md`, always link relative to the current chapter directory and re-run `node scripts/check-docs.mjs` so broken relative links fail fast locally and in CI.
