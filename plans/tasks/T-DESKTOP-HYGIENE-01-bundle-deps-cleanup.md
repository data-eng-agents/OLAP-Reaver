# T-DESKTOP-HYGIENE-01 — Desktop Dependency Cleanup, Route/Vendor Chunk Splitting & Docs Sync

- **Status:** `[~]` In progress (desktop verification in container; host Playwright gate pending)
- **Owner area:** `crates/rolap-desktop/apps/desktop` (`package.json`, `vite.config.ts`, `src/router/index.ts`), `docs/src/`
- **Normative specs / ADRs:** [`plans/DESKTOP-UI-SPEC.md`](../DESKTOP-UI-SPEC.md), [`docs/RELEASE-AUDIT.md`](../../docs/RELEASE-AUDIT.md)

## Goal
Trim unused duplicate desktop dependencies, upgrade `monaco-editor` to the latest release (`0.58.0`), eliminate the monolithic `5.5 MB` main Vite JS bundle via lazy route imports and vendor `manualChunks`, and synchronize the repository docs under the Mandatory 7-Stage Feature Delivery Flow.

## Scope / Out of Scope
- **In scope:**
  - Remove unused duplicate `lucide-vue-next` from `crates/rolap-desktop/apps/desktop/package.json` (0 imports vs. 50 imports of `@lucide/vue`).
  - Upgrade `monaco-editor` from `^0.57.0` to `^0.58.0` and run install/lockfile sync.
  - Convert non-landing route components in `src/router/index.ts` to dynamic `() => import(...)` imports while keeping `DefaultLayout` and `Index.vue` static for fast initial paint and keeping all `path:` literals intact for `J3.0` (`navigation.spec.ts`).
  - Configure `build.rollupOptions.output.manualChunks` in `vite.config.ts` for `monaco-editor`, `@vue-flow/*`, `@tanstack/*`, and core Vue/UI vendors.
  - Sync `docs/src/development/changelog.md` and `docs/src/development/docs-workflow.md` and `Task-List.md`.
- **Out of scope:**
  - Modifying Rust crates (`cargo`/`rustc` is unavailable in this container).
  - Forcing incompatible major overrides on transitive `dompurify` (`monaco-editor@0.58.0` pins `dompurify@3.4.17`).

## Stage 1 — UI/UX Design
- **Shell & Viewport Budget:** No visual layout or shell geometry change (`44 px` header + `32 px` trail + `26 px` status bar at `1440×900` and `900×640`).
- **≤3-Click Happy Path + Smart Defaults:** All routes remain navigable via sidebar, tabs, and `Ctrl+K`; lazy route chunks load transparently on navigation.
- **6-State Matrix:**
  - Default / Empty / Loading / Degraded / Error / Community Locked: Unchanged across pages (no UI regression).
- **Keyboard & Engineer Hand-offs:** Unchanged.
- **Design-System Check:** Zero CSS/color/token changes (`tokens-hardcoded.test.ts` remains green).

## Stage 2 — Database & Persistence Design
- **No new DB tables or config schema changes.** Pure desktop packaging, bundler chunking, and documentation maintenance task.
- Privacy, secret redaction, and `ADR-0001` RLS invariants are unchanged.

## Stage 3 — Central Event Center & Audit Log Dispatch
- No new events required; existing `emitWorkspaceEvent(...)` and `ClientEventDispatcher` pipelines are untouched.

## Stage 4 — Test Design
- Unit & pure logic: `npm test --workspace=@rolap/desktop` (292/292 tests including `tokens-hardcoded.test.ts` and `contrast.test.ts`).
- Type safety: `npm run lint --workspace=@rolap/desktop` (`vue-tsc --noEmit`).
- Bundle verification: `npm run build --workspace=@rolap/desktop` — verify main entry chunk drops dramatically from `5,566 kB` and Monaco/VueFlow emit dedicated chunks.
- Docs integrity: `node scripts/check-docs.mjs`.
- Host E2E follow-up: `e2e/journeys/navigation.spec.ts` (`J3.0`) verifying every lazy route renders inside the app shell.

## Stage 5 — Pricing, Edition, Landing & Docs Check
- **Edition & Free/Paid Gate:** **Community** (free core desktop app optimization; no Rust `Feature` enum gate). Core local reading and all safety/redaction controls remain Free.
- **Pricing & Plans Sync:** `"No pricing/plan change"` — no changes required to `plans/10`, `planMatrix.ts`, `src/pages/Plans.vue`, or `docs/src/operations/licensing.md`.
- **Landing Page & `README.md` Impact (Honesty-Gated):** No marketing/feature claims changed on `src/pages/Index.vue`, `README.md`, or `shared/file-formats.json`.
- **Docs Sync Map:**
  - `docs/src/development/docs-workflow.md`: reference the upgraded 7-Stage Feature Delivery Flow and Stage 5 honesty-gated docs/pricing check.
  - `docs/src/development/changelog.md`: note `T-DESKTOP-HYGIENE-01` bundle splitting, duplicate icon removal, and `monaco-editor` bump + canonical `CacheStatsSnapshot` / `BigInt` export hardening.
  - No keyboard shortcut or `Fault` error-code changes.

## Stage 6 — Acceptance Criteria & Risks
- Registered in `Task-List.md` and `plans/tasks/README.md`.
- **Risk:** `J3.0` (`navigation.spec.ts`) parses `router/index.ts` for `path:` strings — mitigated by keeping every route object literal identical and only changing `component:` to `() => import(...)`.
- **Risk:** `manualChunks` circular vendor imports — mitigated by keeping Vue core together and isolating only leaf/heavy libraries (`monaco-editor`, `@vue-flow`, `@tanstack`).
- **Risk:** `monaco-editor@0.58.0` upstream still pins `dompurify@3.4.17` (not `>=3.5.0`) — documented honestly; app never invokes `DOMPurify`, `v-html`, or `innerHTML`.

## Stage 7 — Implementation, Copy/Pricing Sync & Verification Notes
- Removed unused `lucide-vue-next` and bumped `monaco-editor` to `^0.58.0` in `crates/rolap-desktop/apps/desktop/package.json`.
  - **Upstream note:** `monaco-editor@0.58.0` still pins `dompurify@3.4.17` (latest upstream `dompurify` is `3.5.3`); the app does not invoke `DOMPurify`, `v-html`, or `innerHTML`.
- Converted non-landing routes in `src/router/index.ts` to dynamic imports (keeping exact `path:` literals intact for `J3.0`) and added `manualChunks` in `vite.config.ts`.
  - **Main entry chunk:** dropped from `5,566.29 kB` (`1,524.18 kB` gzip) to **`353.39 kB` (`110.97 kB` gzip)** — **-93.6%** — with isolated chunks for `vendor-vue` (`365.00 kB`), `vendor-ui` (`144.01 kB`), `vendor-tanstack` (`93.39 kB`), `vendor-vue-flow` (`220.50 kB`), and `vendor-monaco` (`3,723.01 kB`).
- Synced `docs/src/development/docs-workflow.md`, `docs/src/development/changelog.md`, `Task-List.md`, and `plans/tasks/README.md`.
- **Verification run (all exit code `0`):**
  - `npm run lint --workspace=@rolap/desktop` (`vue-tsc --noEmit`)
  - `npm test --workspace=@rolap/desktop` (**292/292 passing**)
  - `npm run build --workspace=@rolap/desktop` (`vue-tsc -b && vite build`)
  - `node scripts/check-docs.mjs`
- **Remaining host gate:** Run Playwright `e2e/journeys/navigation.spec.ts` (`J3.0`) before changing status from `[~]` to `[x]`.
