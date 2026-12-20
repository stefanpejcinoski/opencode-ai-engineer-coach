# Native OpenCode Gap Implementation — Design

**Date:** 2026-12-20  
**Status:** Approved; Slice 0 implemented (see §5.7)
**Implements:** `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md` (S1–S16)  
**Approach chosen:** Native foundation + vertical slices (option 1).

## 1. Intent and why

Close the remaining PRD parity gaps in the OpenCode Desktop plugin using only native `ui.*` primitives, declarative `ui.canvas`, and OpenCode host services. No embedded webview, no browser-side dashboard, and no Copilot/other-provider wording anywhere in the user-facing surface.

The audit showed most analytics already exist in the vendored core and backend. The main work is:
1. reusable native presentation/interaction primitives the host UI currently lacks;
2. exposing a small set of missing data/action RPCs;
3. hardening privacy/trust edge cases;
4. wiring page flows and proving them with mock-data e2e + real Desktop QA.

## 2. Goals, non-goals, anti-goals

**Goals**
- Native parity on OpenCode data for all 13 pages/tabs and platform contributions.
- Every graph/view backed by real data and verified against source values with mock fixtures.
- Persistent view state, deep links, loading progress, native dialogs/toasts/settings/commands.
- Neutral OpenCode vocabulary everywhere visible.

**Non-goals / accepted deviations**
- No multi-harness selection/comparison/columns (OpenCode-only).
- No GitHub App Productivity / Issue Credits pages.
- No VS Code canvas/webview/loopback host; native OpenCode panel/window only.
- No URL-hash deep links if host lacks routes; persisted view state + commands/nav actions replace them (document as deviation).
- No Copilot references in UI copy, labels, docs, RPC names, or catalog text.

**Anti-goals**
- No background network/LLM calls; all network/LLM actions explicit.
- No embedded HTML/JS dashboard.
- No provider-branded third-party catalog content rendered verbatim.
- No changes to read-only session sources.

## 3. Constraints from the host API

- `ui.chart` supports only line/bar/sparkline; bar renders only the first series; no axis formatter or stacked/dual-axis support.
- `ui.canvas` supports declarative shapes (line/polyline/polygon/rect/circle/arc/path, gradients, dashes, pointer events) with limits: 2,048 ops and 16,384 complexity units; SVG path strings cap at 32 KiB.
- `ui.table` gives rows/sort/row-press, not rich cells.
- Native services available: `Store` (persistent/memory values), `Dialog` (confirm/alert/prompt/select), `Toast`, `Popover`, `System` (copy/open external), `Windows`, `Links`, `AddSettingsPage`, `AddCommand`, `AddTitlebarItem`, `AddPanel`, `AddWindow`; server plugin has RPC + events (`progress`).
- Contract 1.22 APIs are experimental; keep optional capability guards.

## 4. Approaches considered

1. **Native foundation + vertical slices (chosen)** — build shared visual/host primitives first, then close pages in slices with tests each slice. Reuses one consistent interaction model; moderate effort; manages canvas/testing risk.
2. **Full per-page native rebuild** — rewrite each page directly against PRD. Faster visually per page, but duplicates layout/chart/table/detail logic and increases regression risk.
3. **Server/RPC-first, native UI second** — complete all backend methods/tests before UI. Lowest analytics risk but delays visible progress and still needs the same visual kit.

Option 1 was selected by the owner.

## 5. Design

### 5.1 Native visual kit (`gui/native-visuals.ts` + focused helpers)

Build a small pure helper layer that returns `UiNode`s and testable geometry; pair every canvas visual with an accessible table/text summary so values remain inspectable and testable.

- **Canvas charts**: line/area, grouped/stacked bars, combined bars+line, horizontal bars; top-N + Other aggregation; explicit legend; K/M/B scaling and unit labels; deterministic colors from existing semantic tokens.
- **Rings/donuts/gauges**: score rings, workspace breakdown donut/horizontal fallback.
- **Heatmaps/calendars**: 7×24 work-hours grid (existing), calendar contribution month grid, coverage strips (token/burndown).
- **Timeline lanes**: session/family tracks with work/wait spans, turn markers, subagent badges, connectors; pointer hit-testing selects a session; row list/details remain native controls.
- **Treemap fallback**: workspace context map rendered as proportional canvas tiles or ranked table+cells where op budget is exceeded.
- **Geometry tests**: pure functions compute bounds/scales/paths; tests assert shape counts stay within canvas caps and fixture data maps to expected coordinates/labels.
- **Fallback policy**: if data exceeds op budget, aggregate/paginate (top‑N + Other) and render a table/ranked bar instead of truncating silently.

### 5.2 Native interaction layer

- **Host adapter** in `gui/init.ts` / `AppSystem`: expose `Store.Value/Memory`, `Dialog.ConfirmAsync/PromptAsync/SelectAsync`, `Toast.Success/Error/Info`, `System.OpenExternal` (HTTPS-only, already hardened), `Console` optional; keep mocks in tests.
- **Persistence**: `Store.Value("ai-engineer-coach.view", …)` for active page/tab/local range/open filters/mask toggle/dismissed items; `Memory` for transient expansion/hover selection where appropriate.
- **Range/tab toolbar**: reusable local range segmented control (7/28/90/180/All) with page defaults and disabled-state support (Token Usage cutoff); keep global header filters.
- **Drilldowns/overlays**: inline collapsibles/detail panels for tables; host `Dialog` for prompt viewers, confirmations, forms, and large lists; `Toast` for export/install/save results. No custom webview overlays.
- **Progress subscription**: server emits real phases (`progress` event) and GUI renders phase/percent/detail with retry; reusable `loadingView` upgrade.

### 5.3 Neutral vocabulary and catalog handling

- Central `neutralizeProviderText` in `src/extensions.ts` (server) and `gui/format.ts` (defense in depth): replace `GitHub Copilot`, `Copilot`, and provider-branded URL copy with neutral terms (`AI assistant`, `companion tools`) in displayed strings; never render source URLs or internal feed paths.
- Skill Finder catalog items: sanitize title/description/category before return; drop items whose title remains provider-branded; keep feed URLs/paths server-side only.
- All new labels/docs/tests/specs use OpenCode terms: sessions, workspaces, AGENTS.md/instructions, skills/agents, MCP, local model. PRD/historical docs remain untouched.

### 5.4 Backend/RPC work

Add only methods needed by native UI; validate at boundaries; keep session reads read-only.
- `getTimelineData`: include server-computed `kpis`, `insights`, family verdicts from `src/core/timeline-model.ts` (single source of truth); raw session/turn data for lanes.
- `getTimelineSessionText`: on-demand scrubbed prompt text, per-page cache, 50k cap; `getSessionImages`: safe local image metadata/bytes via core limits (10 MB/image, 4/turn, no SVG/remote), `Images.FromEncoded` or safe local path for `ui.image`.
- `getRulePreviewPreviewStats`/`getRulePreview` (rule triggers + history), `explainOccurrence`; extend `saveRule` validation (`hasDetectionLogic`), preview thresholds vs persisted thresholds separation.
- `getSessionTimeline` and `getPromptCacheSessions` for Context Health drilldowns; expose `contextProvisionByHarness`/`rangeAvailability` typing; keep fixed `getWorkspaceContextSessions`.
- `exportSummary`: write Markdown + JSON to `~/Downloads` (or configured downloadDir) with confirmation/toast; returns paths; command `Export Summary` uses all-data filter.
- Token/burndown: per-model budget settings + month param; single source `getAiCreditBurndown`; per-model budget discovery via 4 months of existing `getAiCredits`.
- AI actions: `triageSkills`/`generateSkillContent`/`installSkill` (explicit confirm, allowed path only), `triageCatalog` (LLM-ranked with keyword fallback), `generateDidYouKnow`, `generateCodeComparison`; wire `redactSecrets`/`scrubSecrets` centrally before any model call; keep fallbacks when model unavailable.
- Rule trust hardening: persist rejections by path+hash, revoke approved rules, load personal/project metric layers through gate, require project explicit opt-in; no workspace implicit trust.
- Progress: emit discovery/parse/analyze/rules progress events during sync (worker/cache optional later; incremental measurement first).

### 5.5 Implementation slices

Each slice ships tests + mock-fixture coverage + Desktop snapshots/checks.

**Slice 0 — Foundation & trust/privacy**
- Visual kit primitives + geometry tests; host adapter (`Store`/`Dialog`/`Toast`); neutral text sanitizer; local range/tab toolbar; progress event plumbing foundation.
- Trust fixes: durable reject, revoke, metric layers, preview-vs-save thresholds; prompt secret scrub across all LLM paths; HTTPS-only links; catalog sanitization tests.
- Exit: mock tests for sanitizer/kit; trust tests; Desktop QA still passes.

**Slice 1 — Observe**
- Dashboard: hero ring/labels/language pills, daily metric tabs, workspace breakdown detail, working `activeGroup` deep link, dashboard Skill Finder preview (explicit action).
- Timeline: use core timeline KPIs/insights/families; toolbar/Day-Week-Families views, lanes canvas + list, filters, session/family detail, on-demand prompt reader, mask toggle.
- Coding Moments: local range/workspace pills, story list/player, safe image gallery with lazy/load states.
- Loading screen upgrade driven by real progress events.

**Slice 2 — Measure**
- Output: local range + token cutoff logic; gross/net per-model/workspace charts (canvas/table fallback); language/workspace bars.
- Token Usage: coverage badges, three empty-state variants, stacked model chart + cumulative line, workspace/harness breakdowns, model harness/source/cache/missing table, top-request full-prompt dialog.
- Burndown: month nav, model filter, per-model budget editor (discovery/auto-fill/clear/apply), stacked per-model cumulative chart + projected + budget, status/overage/coverage badges, settings persistence.
- Patterns: local range/tabs, Turn Basis, Weekly Trend, calendar heat grid, fixed weekday/weekend visualization, projects cards/expand.
- Curiosity: local range, WoW/MoM badges, exploration chart, source/language/follow-up selection + inspected session panel, prompt preview/reader, about/disclaimer, Timeline link.

**Slice 3 — Improve**
- Anti-Patterns: per-group collapsible cards/rings/sparkline, occurrence details/weekly histogram/aggregate example/Why explain.
- Rules: preview stats/history; Form+Source editor modal/sync; live-test threshold overrides; DSL Reference modal; trust approve/reject/revoke UI; coverage legend/scale.
- Playground: Cmd/Ctrl+Enter, reference search + click-to-insert, Save as Rule, heuristic template `detect` block.
- Skill Finder: AI triage/custom skill generate+install flow, neutralized catalog, per-item states/progress, query field.
- Context Health: range availability/review count; quality provision table + review category bars; management composition bars/weekly/trend + workspace/session details; prompt cache KPIs/weekly/cause expand/session timeline; token-types cards/picker/effort bars/matrix/insights; context map canvas/table fallback.

**Slice 4 — Level Up & platform**
- Learning: interactive quiz flow (answer/score/streak/best/persist), Did You Know, code comparison, richer context inputs, caching.
- Achievements: 17 definitions/XP thresholds, unlock-date persistence, showcase/filter/share.
- SDLC: full score formula, MCP relevance filtering, expanded repo scan (`.github/*`, remote, recency, top‑20), recommendations.
- Share: card preview parity, PNG image copy fallback, Export Summary action/command with file writes, social HTTPS intents, current-streak calc.
- Platform: settings page (model choice documented, budget/settings), export/reload commands, What's New/build info if host supports; sidebar badges/build footer; workspace selector search/recent/current; persisted view state.

**Slice 5 — Final parity**
- Re-run PRD gap matrix; update gap spec statuses; expand mock e2e to every new view/graph/action; full Desktop QA at default/full-screen; document remaining accepted deviations.

### 5.6 Testing strategy

- **Pure unit tests**: canvas geometry/aggregation/scaling; neutralizer; preferences/store adapters; new RPC validators.
- **Mock GUI e2e** (`tests/gui-pages.test.mjs`): expanded rich fixture with every response; traverse every page/tab/graph; assert values equal payload; exercise every action and error state.
- **Server/core tests**: each new RPC and metric parity (timeline KPI vs `timeline-model.ts`, token/burndown, trust durability, export files, scrubbing).
- **Desktop QA**: extend `scripts/qa/coach_clickthrough.py` per slice (graph/data presence, drilldowns, settings persistence, file export verification, no provider wording across plugin-authored UI).
- **Guardrails**: generated PNG/JSON files validated; paths stay under allowed directories; no network before click.

## 5.7 Implementation progress

- **Slice 0 — complete (2026-12-20):** native visual geometry helpers (`chartScale`, ring/sparkline shapes) with unit tests; provider wording neutralization in server catalog + GUI rendering (QA Copilot wording check now enforced on Skill Finder); host-services adapter (`Store` preferences, `Dialog` confirm/prompt, `Toast`, HTTPS-only external links) with persisted page/tab state and rule-trust confirmations/toasts; durable rule-trust rejections by path+hash across sync, approved-rule list + revocation RPC/UI, and personal/project metric-file trust loading. Project-workspace explicit opt-in moved to Slice 3 (Rules trust UI).
- **Verification:** `npm run typecheck`, `npm test` (14 files / 96 tests), Desktop QA (27 checks) all pass.

## 6. What is left to the builder

- Exact file/function decomposition for the visual kit and host adapter.
- Detailed schemas for new RPCs and settings keys.
- Exact canvas op budgets per visual and fallback thresholds.
- Per-slice task breakdown/estimate (next step: writing-plans).
- Final decision on catalog sanitization mapping (neutral terms vs item filtering) during Slice 3.

## 7. Risks

- Canvas visuals need accessibility/text alternatives and op-budget tuning; complex timelines/heatmaps may need pagination/top-N.
- Contract 1.22 UI/service APIs are experimental; guard optional methods.
- Host lacks URL routing/file folder picker: use persisted navigation and Downloads-with-confirmation as documented deviations.
- Sanitizing third-party catalog copy may reduce available items; verify still-useful results in QA.
- Progress/worker refactor touches sync lifecycle; keep synchronous fallback.
