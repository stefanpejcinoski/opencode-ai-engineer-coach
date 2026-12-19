# Appendix — Testing Strategy, CI Gates, Quality Checklist Validation and Gaps

> Reverse-engineered from `/tmp/opencode/ai-engineering-coach` (package `0.1.0`) at the same snapshot as the other appendices. Counts below are from the repository directly (`find`, `grep`, config files); PRD validation reflects the PRD set present under `prd/` when this appendix was written (README + pages 01, 08, 09, 20 + appendix `page-relationships.md`; the remaining pages/appendices were in progress in parallel).

---

## 1. Testing Strategy and Layers

The repo uses a three-layer test pyramid plus script tests and inline rule tests. `CONTRIBUTING.md` calls them "three complementary test layers":

| Layer | Command | Runner / config | What it verifies |
|---|---|---|---|
| **Unit + fixture + inline rule tests** | `npm test` (`vitest run`) | `vitest.config.mts`, Node environment, `setupFiles: ['src/test/hermetic-home.ts']`, `testTimeout: 15_000`, includes `src/**/*.test.ts`, `tests/vscode/**/*.test.ts`, `scripts/**/*.test.mjs` | Parsers, caching, rules/DSL, analyzer formulas, readers/redaction, webview helper logic, RPC validation, GitHub App SQL aggregation, build/changelog/packaging scripts |
| **Browser webview E2E** | `npm run build && npm run test:e2e` (`npx playwright test`) | `playwright.config.ts`; Chromium headless; `tests/e2e/*.spec.ts` against `tests/e2e/harness.html` served by `npx serve .` | Real `dist/webview/app.js` + `styles.css` driven against a mock VS Code host (`getMockData`) — UI interactions, loading, races, keyboard/a11y, escaping, late responses |
| **Packaged VSIX desktop tests** | `npm run test:vscode` (`npm run compile:test:vscode && node .vscode-test/tests/run.js`) | `tests/vscode/run.ts` with `vscode-extension-tester` (ExTester), `tests/vscode/tsconfig.build.json` | Installs the packaged VSIX into an isolated VS Code profile and verifies activation, workers, real webview messaging, synthetic fixtures, counts, reload, Timeline families, empty state, build stamp, snapshots |

Additional quality checks in the `check` gate:

| Command | Tool | Config | Notes |
|---|---|---|---|
| `npm run typecheck` | `tsc --noEmit` | `tsconfig.json` (strict, ES2022, includes `src` + `tests/vscode`) | |
| `npm run lint` | `eslint src/ tests/vscode/` | `eslint.config.mjs` | Flat config: `@eslint/js` recommended + `typescript-eslint` recommendedTypeChecked + `no-unsanitized`, `import-x`, `unicorn`. Errors: unused vars (`^_` allowed), `no-floating-promises`, `no-misused-promises`, `no-unsafe-*` (argument/assignment/member-access/call/return), `no-base-to-string`, `restrict-template-expressions`, `import-x/no-duplicates`. Warnings: `max-lines` 400 (skip blanks/comments), `max-lines-per-function` 50, `max-params` 4, `complexity` 20, `max-depth` 4, `no-unsanitized/property` + `no-unsanitized/method`, `import-x/no-cycle`, `import-x/order`, unicorn recommended picks, `no-restricted-imports` blocking `rawHtml` from `./shared` outside itself. Ignores `dist/ node_modules/ .vscode-test/ **/*.mjs tests/e2e/` |
| `npm run spellcheck` | `cspell "src/**/*.ts" "docs/**/*.md" "*.md"` | `cspell.json` | Min word length 5; custom word list; ignores code-like regexes, node_modules/dist/package-lock/vsix/.git/docs public/build-pdf; `useGitignore` |
| `npm run knip` | `knip` | `knip.json` | Entries: extension, canvas host, webview app, warm-up/parse/cache-write workers, parser bench, `tests/vscode/run.ts`, `tests/vscode/suite/**/*.spec.ts`; project `src/**/*.ts`, `tests/vscode/**/*.ts`; ignores `src/webview/page-insights.ts`, `page-rule-editor.ts`, `page-workflows.ts`, `vibe-roles.ts` (orphans); ignoreDependencies `lint-staged`, `serve`; ignoreBinaries `tsx`, `sqlite3`, `mkfifo`; rules exports/types/enumMembers off |
| `npm run lockfile-lint` | `lockfile-lint` | `.lockfile-lintrc.json` | `package-lock.json`, npm, only `https:`, allowedHosts `npm`, non-empty, integrity validated |
| `npm run test:coverage` | `vitest run --coverage` | `@vitest/coverage-v8` in `vitest.config.mts` | Coverage include `src/core/**/*.ts`, exclude `src/**/*.test.ts`, `src/webview/**`, `src/extension.ts`; thresholds **lines 70, functions 70, branches 60, statements 70**; reporters text + text-summary. Not run in `npm run check`/CI workflow steps (only `npm test` is in `check`), so thresholds are enforced only when run manually/if CI adds it |
| `npm run check` | sequence | | `typecheck && lint && spellcheck && knip && lockfile-lint && test` — CI step named "Check (typecheck + lint + spellcheck + knip + test)" (the workflow label omits lockfile-lint, the script includes it) |
| `npm run check-size` | `node scripts/check-bundle-size.mjs` | | `dist/extension.js ≤ 2 MB`; any root `*.vsix ≤ 5 MB`; exits 1 if `dist/extension.js` missing or over budget (CI runs after build+package) |
| `npm run compile:test:vscode` | `tsc -p tests/vscode/tsconfig.build.json` | | Compiles desktop tests |
| `npm run smoke-test` | `node scripts/smoke-test.mjs` | | Builds, imports `dist/extension.js`, asserts `activate` export, validates `package.json` fields, ≥1 command, activationEvents present |
| `npm run bench` | `vitest bench` | `src/core/parser.bench.ts` | Parser benchmark |

Git hooks: `prepare: husky`; `lint-staged` runs `eslint --fix` + `cspell --no-must-find-files` on staged `*.ts`, `cspell` on `*.md` (no `.husky` directory is committed in this snapshot — `[TBC]` hook content; `npm run prepare` would create it).

---

## 2. Unit and Fixture Suite Inventory

Totals: **190 `src/**/*.test.ts`** + **4 `scripts/*.test.mjs`** + **4 `tests/vscode/*.test.ts`** = **198 Vitest test files** (plus `src/core/parser.bench.ts` bench).

### 2.1 Core — parser, cache and harness sources (~65 files)

| Area | Test files |
|---|---|
| Shared parser helpers | `parser-shared.test.ts`, `parse-order.test.ts`, `parse-chunking.test.ts`, `parse-worker-stream.test.ts`, `parse-shard.test.ts`, `parser-worker-host.test.ts`, `parser-harnesses.test.ts`, `parser-main.test.ts`, `parser-load-progress.test.ts`, `parser-truncation.test.ts`, `parser-human-turns.test.ts`, `parser-turn-kinds.test.ts`, `parser-composition.test.ts` |
| VS Code / Copilot local agent | `parser-vscode.test.ts`, `parser-vscode-cli.test.ts`, `parser-vscode-files.test.ts`, `parser-vscode-instructions.test.ts` |
| Claude Code | `parser-claude.test.ts`, `parser-claude-compaction.test.ts`, `parser-claude-responses.test.ts`, `parser-claude-subagents.test.ts`, `parser-claude-usage.test.ts` |
| Codex CLI | `parser-codex.test.ts`, `parser-codex-extra.test.ts`, `parser-codex-compaction.test.ts`, `parser-codex-fork.test.ts`, `parser-codex-token-types.test.ts`, `parser-codex-turn-end.test.ts` |
| OpenCode | `parser-opencode.test.ts`, `parser-opencode-usage.test.ts` |
| Xcode | `parser-xcode.test.ts` |
| Copilot CLI / App per-call readers | `parser-cli-model-usage.test.ts`, `parser-cli-per-call.test.ts`, `parser-cli-token-types.test.ts`, `cli-model-calls.test.ts`, `cli-compaction.test.ts`, `cli-subagents.test.ts`, `cli-turn-context.test.ts`, `call-outputs.test.ts`, `call-timeline.test.ts` |
| Caching | `cache.test.ts`, `cache-persistence.test.ts`, `cache-hit-starvation-rule.test.ts` |
| Sessions/edits/turns/helpers | `edit-loc-diff.test.ts`, `edit-tool-diff.test.ts`, `human-turns.test.ts`, `fork-ownership.test.ts`, `session-totals.test.ts`, `session-labels.test.ts`, `session-image-loader.test.ts`, `session-images.test.ts`, `session-images-xcode.test.ts`, `image-data.test.ts`, `display-path.test.ts`, `helpers.test.ts`, `constants.test.ts`, `frontmatter-values.test.ts`, `redact-secrets.test.ts`, `spotlight.test.ts`, `profanity.test.ts`, `runtime-debug.test.ts`, `log.test.ts`, `worker-telemetry.test.ts`, `warm-up-worker-host.test.ts`, `build-info.test.ts`, `whats-new.test.ts`, `schemas.test.ts`, `token-usage-schemas.test.ts`, `vscode-model-limits.test.ts` |

What they cover: discovery roots per OS/temp home, log parsing for every harness (compaction, subagents, forks, token types, responses, human/non-human turns, instruction attachments, file edits), cache fingerprint/version/atomic writes/reload, chunked IPC + ack backpressure, sharding determinism, image extraction limits, redaction patterns, path display scrubbing.

### 2.2 Core — analytics (~50 files)

| Area | Test files |
|---|---|
| Analyzer facade/cache/warm-up | `analyzer.test.ts`, `analyzer-dashboard.test.ts`, `analyzer-dashboard-human-turns.test.ts`, `analyzer-patterns.test.ts`, `analyzer-insights.test.ts`, `analyzer-flow.test.ts`, `analyzer-timeline.test.ts`, `analyzer-workflows.test.ts`, `analyzer-curiosity.test.ts`, `analyzer-config.test.ts`, `analyzer-composition.test.ts`, `analyzer-prompt-cache.test.ts`, `analyzer-token-types.test.ts`, `analyzer-token-coverage.test.ts` |
| Anti-patterns end-to-end | `antipatterns-e2e.test.ts`, `detector-registry.test.ts`, `detectors/scoring.test.ts` |
| AI credits/billing | `ai-credits.test.ts` |
| Context management | `context-window.test.ts`, `context-management.test.ts`, `context-management-reported.test.ts`, `context-composition.test.ts` |
| Prompt cache / token types | `prompt-cache-cli.test.ts`, `prompt-cache-parsers.test.ts`, `prompt-cache-report.test.ts`, `token-types-rows.test.ts` |
| Curiosity | `curiosity.test.ts`, `curiosity-activity.test.ts`, `curiosity-patterns.test.ts` |
| Timeline | `timeline-model.test.ts`, `timeline-boundaries.test.ts`, `timeline-edges.test.ts`, `timeline-links.test.ts`, `timeline-relays.test.ts`, `timeline-range.test.ts`, `timeline-secrets.test.ts`, `timeline-text.test.ts` |
| Config health | `config-health-helpers.test.ts` |
| GitHub App | `github-app-analytics.test.ts`, `github-app-issue-credits.test.ts` |
| Summary export / MCP formatters | `summary-export.test.ts`, `mcp/formatters.test.ts` |

### 2.3 Core — rules, DSL, metrics (~22 files)

`rule-engine.test.ts`, `rule-engine-facade.test.ts`, `rule-engine-thresholds.test.ts`, `rule-inline-tests.test.ts`, `rule-template-thresholds.test.ts`, `rule-thresholds.test.ts`, `rule-thresholds-builtin.test.ts`, `rule-parser.test.ts`, `rule-pipeline.test.ts`, `rule-loader.test.ts`, `rule-trust.test.ts`, `rule-equivalence.test.ts`, `rule-harness-gating.test.ts`, `rule-human-turns.test.ts`, `rule-pattern-rules.test.ts`, `rule-rows.test.ts`, `rule-compiler.test.ts`, `metric-engine.test.ts`, `dsl/dsl.test.ts`, `dsl/interpreter.test.ts`, `dsl/interpreter-patterns.test.ts`, `dsl/safe-regex.test.ts`.

**Inline rule tests** (`rule-inline-tests.test.ts`, `rule-inline-tests.ts`): 11 built-in rules carry a `# Tests` block (as listed in `analytics-models.md` §1.7); the test file loads every rule, asserts the expected set of test-bearing ids is a subset, parses every line, runs each line through `runInlineTests` (relaxed JSON + `-> triggered|clean`), and additionally mutates each rule's `check:` to `false` to prove the test harness fails when detection is broken. Each line is expanded to 100 copies in separate sessions to clear sample thresholds; session-scoped fields go on the generated session; default timestamp is Wednesday noon; `humanTurn: false`/`nonHumanKind` supported. DSL reference/rules appendix covers the format.

### 2.4 Webview helpers and panels (~50 files)

| Area | Test files |
|---|---|
| Shared/render/RPC | `shared-rpc.test.ts`, `shared-chart.test.ts`, `shared-progress.test.ts`, `html-tag.test.ts`, `fetch-utils.test.ts`, `capabilities.test.ts`, `build-info-footer.test.ts`, `telemetry-strip.test.ts`, `skipped-banner.test.ts`, `turn-basis-note.test.ts`, `occurrence-explain.test.ts`, `dsl-cheatsheet.test.ts`, `panel-shared.test.ts`, `panel-progress-throttle.test.ts` |
| Host panel/RPC/service | `panel.test.ts`, `panel-rpc.test.ts`, `panel-rpc-rule-isolation.test.ts`, `panel-rpc-rule-summaries.test.ts`, `panel-rpc-thresholds.test.ts`, `panel-rpc-timeline-text.test.ts`, `panel-sidebar.test.ts`, `panel-catalog.test.ts`, `panel-llm.test.ts`, `panel-llm-call.test.ts` |
| Loading/UI components | `loading-model.test.ts`, `loading-screen.test.ts`, `loading-grid-model.test.ts`, `loading-grid-view.test.ts`, `loading?`, `timeline-date-picker.test.ts`, `curiosity-charts.test.ts`, `call-timeline-chart.test.ts`, `chart-guides.test.ts`, `context-mgmt-guides.test.ts`, `context-composition-view.test.ts`, `context-composition-drilldown.test.ts`, `context-session-timeline.test.ts`, `context-window-view.test.ts`, `prompt-cache-view.test.ts`, `prompt-cache-session.test.ts`, `rule-form-markdown.test.ts`, `token-types-view.test.ts` |
| Page-specific | `page-antipatterns-editor.test.ts`, `page-antipatterns-editor-form.test.ts`, `page-antipatterns-editor-wiring.test.ts`, `page-config.test.ts`, `page-github-app-issue-credits.test.ts`, `page-image-gallery.test.ts`, `page-learning-templates.test.ts`, `page-prompt-cache.test.ts`, `webview-smoke.test.ts` |
| Chat / canvas | `canvas/bridge-shim.test.ts`, `canvas/canvas-entry.test.ts`, `canvas/host.test.ts`; `mcp/formatters.test.ts`. **No direct test for `src/chat/participant.ts`, `src/chat/system-prompt.ts`, or `src/mcp/tools.ts`** (only formatters and core rule-harness gating tests). `PanelRequestService` custom handlers have no dedicated test file, and `panel.test.ts` replaces the service with a stub (`tryHandle() { return false; }`) |
| Repro/isolation | `src/test/hermetic-home.test.ts` (fails if any per-user root the code reads is not redirected), `build-info-footer.test.ts`, `whats-new-vscode.test.ts` |

### 2.5 Script and desktop-harness unit tests

- `scripts/build-info.test.mjs`, `scripts/build-changelog.test.mjs`, `scripts/changelog.test.mjs`, `scripts/package-readme-swap.test.mjs` (real git repo merge/squash dates, README/CHANGELOG swap restore on failure/interruption).
- `tests/vscode/dashboard.test.ts` (ExTester helper deadline/reload/frame-retry logic, screenshot settling, artifact isolation), `tests/vscode/e2e-harness-urls.test.ts` (specs must build harness URLs via `harnessUrl()`), `tests/vscode/fixtures.test.ts` (synthetic dataset exact counts, edit dedupe, seven days, timeline overlaps, three project summaries, family fixture parsing without modifying logs, published dataset export layout, isolated environment roots, VS Code version selection, suite discovery/empty-run rejection, installed build stamp), `tests/vscode/snapshots.test.ts` (PNG preservation, filename safety, offline gallery HTML, failed-suite reporting, missing PNG).

---

## 3. Browser E2E Harness

**Config (`playwright.config.ts`)**:
- `testDir: './tests/e2e'`; `outputDir: './test-results/browser'`; `globalSetup: './tests/e2e/global-setup.ts'`; `forbidOnly: !!process.env.CI`; `workers: CI ? 2 : undefined`; reporters list + HTML report `test-results/browser-report` (`open: 'never'`).
- Chromium headless; screenshot `only-on-failure`; trace `retain-on-failure`.
- `webServer`: `npx serve . --listen tcp://127.0.0.1:${port} --no-clipboard`; `port = E2E_PORT || 3999` (`harness-url.ts`; rejects non-numeric/out-of-range; IPv4 loopback only); `reuseExistingServer: !CI && E2E_REUSE === '1'`.
- `global-setup.ts`: fetches `tests/e2e/harness.html`, `dist/webview/app.js`, `dist/webview/styles.css` from the served origin `http://127.0.0.1:3999/` and compares SHA-256 digests (12 hex chars) with this checkout's files (10 s per request/body timeout); mismatches fail with a message naming mismatched files and how to choose `E2E_PORT`; missing local file tells you to run `npm run build`. Prevents testing another checkout's server.
- Specs must use `harnessUrl()` (enforced by `tests/vscode/e2e-harness-urls.test.ts`).

**Harness page (`tests/e2e/harness.html`, 1,118 lines)**: static HTML replica of the dashboard shell (with extra nav links for `burndown`, `data-explorer`, `rule-playground`, GitHub App items) + CSS var theme; `acquireVsCodeApi()` shim with `postMessage` → `getMockData(method, params)` resolved async (default 5 ms, optional `window.mockResponseDelay`), `getState/setState` persisted in `sessionStorage` per tab so each test starts empty. `getMockData` (line ~690) implements mock responses for the dashboard pages and records request log arrays on `window` (`workspaceSessionsRequests`, `promptCacheRequests`, `tokenTypesRequests`, etc., exposed as `window.getMockData`); tests can override `window.mockX` hooks / inspect delayed responses to exercise races (Output, Curiosity, Anti-Patterns, Prompt Cache, Skill Finder, etc.). Mocks cover curiosity sessions (with context tags/turns), context management/composition/prompt cache/token types, rules, GitHub App snapshots, etc.

**E2E spec inventory (20 specs; `test(` counts approximate):**

| Spec | Focus / notable cases |
|---|---|
| `dashboard.spec.ts` | Practice score cards, workspace/session/request stats, daily activity area, harness/workspace breakdowns, AI LoC, navigation to all pages, incomplete practice score when a rule failed |
| `patterns.spec.ts` | Heatmap grid, work-life balance score, labels, typed-only counts note for work hours/calendar, project typed prompts vs code from all turns |
| `navigation.spec.ts` | All nav links work, page content changes, no JS errors across navigation, badges populate |
| `loading.spec.ts` | Loading starts before progress, survives navigation, single progress screen across parse+analytics, forward-only percentage, CLI re-read naming on cached load, details drawer persistence/filtering, ready summary + page choice, badges during summary, sidebar appears at data ready, hidden sidebar out of tab order, reduced motion, 560 px fit |
| `telemetry.spec.ts` | Loading worker telemetry tiles (heap vs cap, CPU, RSS/buffer), health chip, stable card for long details |
| `build-info.spec.ts` | Sidebar footer build stamp |
| `output.spec.ts` | Code production summary, gross+net AI LoC, language breakdown chart, token usage tab mock, AI credits tab mock |
| `output-races.spec.ts` | Late range response cannot overwrite newer output, leaving Output preserves destination, no duplicate range handlers on return/harness change, duplicate dataReady doesn't restart load, reload discards pending load, stale RPC errors can't overwrite other page/newer mount, current error visible |
| `burndown.spec.ts` | Gated with `test.skip(!hasBurndown, 'Burndown is gated by FF_TOKEN_REPORTING_ENABLED')`; budget info, consumed, projected, status, current month (contains stale assertions per `constants.ts` comment) |
| `context-mgmt.spec.ts` | Context score, workspace table, compaction stats, drill-down, CLI sessions without per-request tokens vs with, chart guides (thresholds, compactions, todos), reported limits labeling, Copilot App timeline from composition list/workspace table, turn table, old CLI builds dash; Context Composition stacked bars, KPIs, text equivalents, partial coverage, coaching tips, weekly trend, workspace/session drill-down, VS Code vs Copilot CLI split, keyboard tables, sessions continuing past range, empty states |
| `prompt-cache.spec.ts` | Tabs next to Context Management, key figures/insights/harness separation, break causes/controls keyboard details, miss origins/cache lifetime, session timeline on demand, per-request timelines for other harnesses, workspace session list, GitHub guidance link, out-of-order range responses, error/empty/no-attribution/unlisted-breaks/returns-without-data cards, late context-tab responses, date cutoff (Context Quality cutoff applies, Prompt Cache not) |
| `token-types.spec.ts` | Fourth Context Health tab, five token types for Copilot App, latency by model keyboard expansion, harness switch/not-reported, empty range, failed load, All-time no cutoff, late response guard |
| `anti-patterns.spec.ts` | 4 practice cards, pattern list/counts/badges, curiosity under Prompt Quality (no separate tab, tiers), escaped repeated-wording examples, failed rule "Not evaluated"/group incomplete, threshold-edit refresh; "Why?" explanations (loading → text, unavailable state, capability live update, unsaved draft retained); Rule Editor (scope both form + `# Tests` preserved, threshold slider tuning, CRLF rule form/test, single editor after switching rules, stale source response ignored, save target rule) |
| `curiosity.spec.ts` | Very large spec (1,183 lines): compact overview/exact totals/SVGs, follow-up hover/keyboard previews, latest sampled follow-up per session, date buttons/bounds, chart measure persistence, explanation disclosure, prompt preview 80-char boundary reader, tied timestamps, neutral labels, viewport scrolling, errors/retries/truncated previews, late prompt responses, session-row prompts/Timeline link, Anti-Patterns card style parity, WoW/MoM "New"/missing/error handling, source hover previews, chart hover tooltips, Explore share overlay, gap handling, cursor/preview positioning, granularity selection, weekly scoped prompts RPC, late period responses, errors, language contexts/paging, filter pass-through, source-visible @unclassified, Prompt Quality links, keyboard previews, dashboard fit at viewports |
| `timeline.spec.ts` | Latest day KPIs/callouts/session tree, collapsed definitions/tooltips, session turns/family link, prompts & questions text on demand/masking/jump to wait, hatched question details/no leftover highlight, co-starting question targeting, lane re-read, harness turn hides prompt shows reply, wait after compaction wording, stale text read ignored, filters/Clear, day arrows/strip/week switch, masking names/branches/repos/search, Families verdicts/open on busiest day, keyboard rows/headers, drill-down to Context Health Prompt Cache, prompts off until enabled/persisted, Families navigation edge cases |
| `timeline-range.spec.ts` | Date picker calendar open/hover/arrows/Enter/Esc/focus trap/month nav, custom range sums days, range stepping + strip day opens Day view, opened parent active range, quick ranges/Today, click-outside focus behavior, picked date without activity persists, disabled month button focus, day strip placement/filter totals, range links/truncation/state restore, 560 px/light theme |
| `share.spec.ts` | Current streak from typed-prompt days (only test) |
| `skills.spec.ts` | Community match render/install, catalog count retention across navigation, scenario error reporting without caching or hiding custom opportunities, dashboard retries preserving custom opportunities, zero-match vs catalog failure distinction, stale scope results, Analyze disabled until both methods finish, newer success vs older failure |
| `image-gallery.spec.ts` | Loadable moments per harness with overlapping request IDs, missing image doesn't hide same-ID other session, unavailable-image state |
| `copilot-availability.spec.ts` | Dashboard Skill Finder card shows/hides in place, Review Context Files swapped for sign-in hint when Copilot unavailable |

No E2E specs exist for: `level-up` (Learning/Achievements/SDLC/Share rendering beyond streak), `github-app` and `github-app-issue-credits` pages, `rule-playground`, `data-explorer`, standalone `config-health` Context Quality tab (only copilot-availability context review hint), summary export UI, chat/LM tools, or canvas mode.

---

## 4. Packaged VS Code Desktop Suite

- **Runner (`tests/vscode/run.ts`)**: compiles nothing itself (npm script compiles `tests/vscode` first); accepts `--vsix <path>` (skip packaging) and `--vscode-version <minimum|latest|insiders|x.y.z>`; default target = `engines.vscode` minimum (`1.125.0`), rejects versions not satisfying `^major.minor.patch`; `vscodeRelease` maps `insiders` to quality insider/latest; discovers lowercase-hyphenated `*.spec.ts` under `tests/vscode/suite` (fails if none; rejects malformed names); each suite runs in its own child process with isolated temp home/profile/fixtures and no automatic retries; rejects focused/skipped/empty test selections and strips `MOCHA_GREP`/`MOCHA_INVERT`; when packaging, verifies VSIX SHA-256 unchanged, installed `dist` assets non-empty, build-info matches manifest version and `GITHUB_SHA` when set, packaged changelog has dated section; logs installed build line.
- **Fixtures (`tests/vscode/fixtures.ts`, `tests/vscode/data/projects.json`)**: synthetic deterministic dataset of 3 fictional projects (`inventory-api` TypeScript, `sensor-pipeline` Python, `release-worker` Go) materialized into real `chatSessions` and `chatEditingSessions` JSON in platform discovery layout inside a fresh temp home. Initial counts asserted: **21 sessions, 63 requests, 315 added lines, 294 net lines**, 7 active days (weekday/weekend/evening), each session has file creation, one-line correction, test creation with duplicate code in responses to test edit/code-block de-duplication; reload fixture adds one session → **22 sessions, 66 requests, 330 added lines** and a second reload adds no duplicates; an explicit `empty` scenario starts a separate process with no sources. Family fixture parses a Copilot App family with links/names/scrubbed branches without modifying logs. `isolatedEnvironment()` redirects HOME/AppData/Copilot/temp/driver/profile dirs. Only driver/editor archives are cached under `.vscode-test/cache`; diagnostics/screenshots under `test-results/vscode/<run>/` (gallery.html + snapshots.md).
- **Suites (3)**:
  - `populated.spec.ts` — install/activation, workers, real webview messaging, dashboard totals/activity, Timeline session details, Output by project, Patterns Work Hours/Projects, reload (counts + no duplicates), reopen, snapshots at milestones.
  - `families.spec.ts` — session family fixture assertions in real VS Code (link/names/branches, families view).
  - `empty.spec.ts` — no-data state (expected error/empty UI) without session sources.
- **Helper (`tests/vscode/dashboard.ts`)**: robust frame reacquisition across reload, readiness waits (no fixed sleeps), selectors centralised, snapshot helper waits for chart pixels to settle and writes named gallery milestones; failures preserve screenshots.

---

## 5. Hermetic Testing and Isolation

`src/test/hermetic-home.ts` (Vitest `setupFiles`, runs per test file) creates `mkdtempSync(os.tmpdir()/aec-test-home-)` and sets:
`HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `COPILOT_HOME`, `GH_CONFIG_DIR` into it; on Windows normalises `TEMP`/`TMP` to the real path (8.3 short-name issue for trusted-root checks). Variables are **not restored** after the file so in-flight async work can't write to the real home; the temp dir is removed in `afterAll` with retries. Paths resolve lazily (`cache-paths.ts` uses `process.env.HOME || USERPROFILE` at call time, not module load). `src/test/hermetic-home.test.ts` asserts every per-user root the code reads is redirected. Desktop fixtures apply the same idea via `isolatedEnvironment()`.

Synthetic fixtures and logs are checked-in/generated, not anonymized real data. Tests also verify that input log files remain byte-for-byte unchanged except explicit additions.

---

## 6. CI Gates and Thresholds

See `architecture-and-build.md` §10 for workflow details. Summary of gates:

| Gate | Where | Failure condition |
|---|---|---|
| `npm run check` | `ci.yml` job `verify` | Any typecheck/lint/spellcheck/knip/lockfile-lint/vitest failure |
| Build + Package | `ci.yml` | esbuild or vsce failure; README/CHANGELOG swap restores originals on failure |
| Bundle/VSIX size | `ci.yml` (`npm run check-size`) | `dist/extension.js > 2 MB` or `*.vsix > 5 MB` |
| Browser E2E | `ci.yml` via composite e2e action | Playwright failure (server/digest mismatch, spec failure) |
| Packaged VSIX smoke | `ci.yml` via composite action | ExTester failure, stamp/changelog/asset assertions, fixture count mismatch |
| Compatibility matrix | `vscode-compatibility.yml` | Ubuntu/Windows/macOS × min/latest failures; Insiders is early warning (`continue-on-error`) |
| CodeQL | `codeql.yml` | JS/TS + Actions findings (schedule weekly + main) |
| Dependency review | `dependency-review.yml` | High-severity vulnerability or GPL-3.0/AGPL-3.0 dependency |
| Coverage thresholds | `npm run test:coverage` only (not in CI workflow) | Lines <70, functions <70, branches <60, statements <70 on `src/core/**/*.ts` |
| Changelog integrity | `npm test` (`scripts/changelog.test.mjs`, `build-changelog.test.mjs`) | Invalid/duplicate/non-descending dates in `CHANGELOG.md`, unparseable fragment |
| Lockfile | `npm run lockfile-lint` | Non-https/non-npm host, integrity mismatch, empty lock |
| Spellcheck | `cspell` in check + lint-staged | Unknown word in `src/**/*.ts`, `docs/**/*.md`, root `*.md` |
| Knip | `npm run knip` | New unused file/export/dependency (except ignored orphans/deps) |
| Packaged artifact stamp | desktop runner | `dist/build-info.json` version ≠ manifest or commit mismatch with `GITHUB_SHA`, missing changelog dated section |

E2E diagnostics: action uploads `test-results/` (7 days) always, including browser HTML report/traces and desktop `snapshots.md`, `gallery.html`, screenshots, runtime/driver logs, package-hash summary; appends desktop snapshot report to GitHub job summary.

---

## 7. Feature / Page → Tests Mapping

| Page / Surface | Unit / integration tests | E2E | Desktop VSIX |
|---|---|---|---|
| Dashboard (`dashboard`) | `analyzer.test.ts`, `analyzer-dashboard*.test.ts`, `panel-rpc.test.ts`, `loading*` | `dashboard.spec.ts`, `navigation.spec.ts`, `loading.spec.ts`, `telemetry.spec.ts`, `copilot-availability.spec.ts` (Skill Finder preview), `skills.spec.ts` (dashboard skill flow) | `populated.spec.ts`, `empty.spec.ts` |
| Timeline | `analyzer-timeline.test.ts`, `timeline-*.test.ts`, `session-labels.test.ts`, `fork-ownership.test.ts`, `timeline-date-picker.test.ts`, `call-timeline-chart?`, `panel-rpc-timeline-text.test.ts`, `panel-rpc.test.ts` | `timeline.spec.ts`, `timeline-range.spec.ts` | `populated.spec.ts`, `families.spec.ts` |
| Coding Moments (`image-gallery`) | `analyzer` image coverage? `session-images*.test.ts`, `session-image-loader.test.ts`, `image-data.test.ts`, `page-image-gallery.test.ts` | `image-gallery.spec.ts` | — |
| Output (`output`) | `analyzer.test.ts` (production, net LoC), `analyzer-dashboard` etc, `ai-credits.test.ts`, `analyzer-token-coverage.test.ts`, `panel-rpc` gating | `output.spec.ts`, `output-races.spec.ts` | `populated.spec.ts` (Output by project) |
| Burndown (`burndown`, flag off) | No dedicated burndown unit test file; consumption/burndown code exercised in `analyzer.test.ts` and `ai-credits.test.ts` | `burndown.spec.ts` (skipped while flag off) | — |
| Patterns (`patterns`) | `analyzer-dashboard.test.ts` (hourly/heatmap/calendar/focus), `analyzer-patterns.test.ts` (project overview, recommendations), `analyzer-timeline.test.ts` (work-life balance), `turn-basis-note.test.ts` | `patterns.spec.ts` | `populated.spec.ts` (Work Hours, Projects) |
| Curiosity (`curiosity`) | `curiosity*.test.ts`, `analyzer-curiosity.test.ts`, `curiosity-charts.test.ts`, `parser-human-turns.test.ts` | `curiosity.spec.ts` | — |
| GitHub App Productivity | `github-app-analytics.test.ts` | — | — |
| GitHub App Issue credits | `github-app-issue-credits.test.ts`, `page-github-app-issue-credits.test.ts` | — | — |
| Anti-Patterns (`anti-patterns`, `rule-editor` alias) | `antipatterns-e2e.test.ts`, `detector-registry`, `rule-*`, `metric-engine`, `dsl/*`, `analyzer-patterns.test.ts`, `page-antipatterns-editor*.test.ts`, `rule-form-markdown.test.ts`, `panel-rpc-rule-*`, `panel-rpc-thresholds`, `rule-compiler.test.ts` | `antipatterns.spec.ts` | — |
| Rule Editor (Rules tab) | Above + `rule-inline-tests.test.ts` | `antipatterns.spec.ts` Rule Editor section | — |
| Rule Playground (`rule-playground`) | `dsl/*`, `metric-engine.test.ts`, `dsl-cheatsheet.test.ts`, `panel-rpc` evaluate/compile tests | — | — |
| Data Explorer (`data-explorer`) | `dsl/schema` via `panel-rpc.test.ts`? | — | — |
| Skill Finder (`skills`) | `panel-catalog.test.ts`, `panel-llm*.test.ts`, `analyzer-workflows.test.ts` | `skills.spec.ts` | — |
| Context Health (`config-health`, 4 tabs) | `analyzer-config.test.ts`, `config-health-helpers.test.ts`, `analyzer-context?` (context-management*.test.ts, context-window.test.ts, context-composition.test.ts), `analyzer-prompt-cache.test.ts`, `prompt-cache-*.test.ts`, `analyzer-token-types.test.ts`, `token-types-rows.test.ts`, `context-*-view`/`prompt-cache-*`/`token-types-view` tests, `page-config.test.ts`, `page-prompt-cache.test.ts`, `panel-rpc` tests | `context-mgmt.spec.ts`, `prompt-cache.spec.ts`, `token-types.spec.ts`, `copilot-availability.spec.ts` (review hint), `telemetry?` no | — |
| Learning Center (Level Up → Learning) | `page-learning-templates.test.ts`; no test for `page-learning.ts` gameplay/state transitions beyond templates | — | — |
| Achievements | No dedicated unit test for `page-achievements.ts`; depends on analyzers above | — (share spec only covers Share) | — |
| Agentic SDLC | No dedicated unit test for `page-sdlc.ts` or `getSdlcToolAnalysis`/`getSdlcRepoScan` (except `getCodeProduction`/work type helpers) | — | — |
| Share (`level-up` → Share) | No dedicated unit test for `page-peers.ts`/drawing; `summary-export.test.ts` covers export content | `share.spec.ts` (streak only) | — |
| App shell/loading/navigation/filters | `loading*.test.ts`, `panel.test.ts`, `panel-sidebar.test.ts`, `capabilities.test.ts`, `build-info-footer.test.ts`, `telemetry-strip.test.ts`, `skipped-banner.test.ts`, `panel-progress-throttle.test.ts`, `shared-*.test.ts`, `fetch-utils.test.ts`, `html-tag.test.ts` | `navigation.spec.ts`, `loading.spec.ts`, `telemetry.spec.ts`, `build-info.spec.ts`, `copilot-availability.spec.ts` | All 3 suites |
| Chat participant | None direct (`chat/participant.ts`, `chat/system-prompt.ts` untested); `rule-harness-gating.test.ts` mentions participant? (harness gating tests rule rows) | — | — |
| Language-model tools | `mcp/formatters.test.ts` (formatters), `rule-harness-gating.test.ts`, `panel-llm*.test.ts` (LLM call layer) | — | — |
| Commands/settings/What's New | `whats-new.test.ts`, `whats-new-vscode.test.ts`, `build-info.test.ts` | `build-info.spec.ts` | `populated.spec.ts` (activate/stamp) |
| Canvas host | `canvas/bridge-shim.test.ts`, `canvas/canvas-entry.test.ts`, `canvas/host.test.ts` | — | — |
| Summary export | `summary-export.test.ts` (JSON/Markdown content, autonomy section, filenames); no direct test for `PanelRequestService.handleExportSummary` or `summary-export-vscode.ts` | No E2E export-UI test (`share.spec.ts` covers only streak) | — |
| Rule/DSL extensibility | 22 rule/DSL tests + inline tests | — | — |
| Build/package/changelog/docs | script tests (`build-info`, `build-changelog`, `changelog`, `package-readme-swap`), `hermetic-home.test.ts` | `build-info.spec.ts` | runner assertions + fixture tests |
| Parsing/caching/workers | ~65 parser/cache/worker tests | — | `populated.spec.ts` / `empty.spec.ts` / `families.spec.ts` |

---

## 8. PRD Quality Checklist Validation

Checklist source: `/home/stefan/.config/opencode/skills/code-to-prd/references/prd-quality-checklist.md`. This section was re-validated after the full PRD set landed: `prd/README.md`, 25 page/surface PRDs in `prd/pages/`, and 8 appendices in `prd/appendix/`. Automated checks confirmed all expected files exist, every page PRD carries the required top-level sections, and all relative links resolve (0 broken links).

### 8.1 Completeness

| Checklist item | Status | Evidence / notes |
|---|---|---|
| Every route/page has a corresponding document | **Pass** | `README.md` inventories 25 surfaces mapping all 17 `app.ts` routes/aliases plus sub-tabs and platform surfaces. All 25 page files exist (01–25). Routes `burndown` (flag-off), `rule-editor` alias, `skills`/`level-up` (LLM gated) are documented with their gating. `data-explorer` and `rule-playground` are routed but unlinked from the shipped sidebar (documented in README, `page-relationships.md`, `architecture-and-build.md`). Unrouted modules (`page-insights`, `page-workflows`, `page-rule-editor`, `vibe-roles`) are explicitly listed as legacy/dead. |
| All form fields listed with type, required, validation, default | **Pass** | Every page PRD has a "Controls and Fields" table with control/field, type, default, options/validation, and behavior. Verified by section audit across 01–25 (e.g., rule editor form fields in 11, Skill Finder filters/buttons in 14, Context Health range/controls in 15, chat/tool inputs in 21–22, command/setting schema in 23). |
| All table columns listed with format/sortable/filterable | **Pass** | "Data Displayed" tables document columns, formats, sort/filter behavior and metric definitions on every data page (Timeline, Output, Patterns, Curiosity, GitHub App, Context Health, SDLC, Achievements, Issue credits, etc.). |
| All action buttons documented with visibility conditions | **Pass** | Each page's "Controls and Fields" / Actions table lists buttons with visibility gating (`llm-only`, `llm-unavailable`, GitHub App snapshot status, feature flag, permission/trust, empty-state conditions). |
| All API endpoints listed with method, path, trigger, params | **Pass** | `appendix/api-inventory.md` enumerates every method in `RpcMethodMap` and `ExtensionMethodMap`, host↔webview message protocol, VS Code contributions, 13 LM tools, external network endpoints/auth, file-system read/write locations, and canvas HTTP routes. Page PRDs include per-page "API and Data Dependencies" tables. |
| Mock vs integrated APIs clearly distinguished | **Pass** | `api-inventory.md` §9 and per-page dependency tables distinguish local log data from live LLM/network calls (awesome-copilot catalog, raw.githubusercontent skill installs, GitHub API/SDLC, GitHub avatars); canvas `AGENT_ONLY`/`HOST_STUBS` listed; no product mock APIs; E2E mock host is test-only. |
| All enums exhaustively listed with every value | **Pass** | `appendix/enum-dictionary.md` lists 20 sections: harness identities, practice groups, severities/penalties, rule scopes, non-human kinds, work types, context categories, curiosity signals/activities/tiers, verdicts/token types, prompt-cache causes, status values, date ranges, feature flags/env vars, config keys, model rates/credits, numeric thresholds, achievements, SDLC categories, timeline verdicts/constants, other maps. |
| Page load behavior documented for every page | **Pass** | Every page PRD has an Interactions → Page load subsection plus trigger/behavior/success/failure scenarios. App-wide loading/sync flow is in page 20. |
| Page relationships mapped (inbound/outbound/data coupling) | **Pass** | `appendix/page-relationships.md` covers sidebar nav/badges/gating, global filters, all page-to-page links and nav hints, shared/persisted state, analyzer-to-page data coupling, main user journeys, and now explicitly notes `data-explorer`/`rule-playground` are unlinked routes. |

### 8.2 Accuracy

| Item | Status | Notes |
|---|---|---|
| Route paths match actual code | **Pass** | All `data-page` values from `app.ts` recorded in README and `page-relationships.md`; `rule-editor` alias routes to `page-antipatterns.ts`; `image-gallery` route is labeled Coding Moments. |
| Field names match UI labels | **Pass (authors read source UI strings)** | Each page PRD cites source files/lines and uses labels from `page-*.ts` strings; code-vs-docs disagreements are flagged in-page and consolidated in §10. |
| Validation rules match actual code logic | **Pass** | RPC validation (`validateDateFilter`, `validateBurndownConfig`, `validateTimelineTextScope`, `safeJoinUnder`, `isSafeExternalHttpsUrl`), rule trust, image limits, LLM output validation documented from source in page PRDs and appendices. |
| Permission conditions match auth guards | **Pass** | Workspace Trust + TOFU rule trust, `llmAvailable()` capability gating, GitHub App snapshot-based nav visibility, canvas `AGENT_ONLY`/`HOST_STUBS`, sidebar command allowlist, `openExternal` HTTPS-only. No other auth/roles (local-only product). |
| API paths match actual service layer | **Pass** | RPC method names in `api-inventory.md` and `architecture-and-build.md` match `RpcMethodMap`/`ExtensionMethodMap`; external URLs from `panel-catalog.ts`, `panel-request-service.ts`. |
| Enum values match source constants (no fabrication) | **Pass** | All values read from source; discrepancies noted (5 contributed commands + runtime `showOutput`; 45 rules in 4 groups; native context-management checks). |
| Uncertain items marked `[TBC]` with explanation | **Pass** | 53 `[TBC]` occurrences remain across 15 docs (mostly host/runtime behaviors, external SQLite schema details, and untested UI edge cases); each states what was observed. |

### 8.3 Readability

| Item | Status | Notes |
|---|---|---|
| Business language used (not implementation details) | **Pass with technical appendices** | Page PRDs lead with product behavior and include source refs for recreation; appendices are intentionally technical (DSL/RPC/formulas). |
| Each page doc is self-contained | **Pass** | Each page PRD includes metadata (section/route/source/host availability), layout, fields, data definitions, interactions, APIs, relationships, rules, checklist, with relative links to related pages/appendices. |
| No component names used as page names | **Pass** | Product page names used throughout (Timeline, Coding Moments, Anti-Patterns, Context Health, etc.); renderer filenames appear only in source metadata. |
| Interactions described as user action → system response | **Pass** | Standard Trigger/Behavior/Success/Failure scenarios across page PRDs; modals/drawers/sub-tabs documented within their parent page. |
| Modals/drawers documented within their parent page | **Pass** | Rule Editor edit modal + DSL Reference modal in pages 10/11; trust review modal/QuickPick in 11/23; Share/Export/SDLC flows in 19/25; Context review & session timelines in 15; Timeline lane detail/text reveal in 02; catalog install/generate flows in 14; learning/snake flows in 16. |
| README system overview written for non-technical reader | **Pass** | README §1–§5 gives product overview, users, harnesses, modules, platforms, global rules, documentation map, recreation phases. |

### 8.4 Structure

| Checklist item | Status | Notes |
|---|---|---|
| `prd/README.md` exists with system overview + page inventory | **Pass** | Present; 25-entry inventory plus module overview and global notes. |
| `prd/pages/` contains numbered page files | **Pass** | 25 files, 01–25, all present. |
| `prd/appendix/enum-dictionary.md` exists | **Pass** | Present (550 lines). |
| `prd/appendix/api-inventory.md` exists | **Pass** | Present (281 lines). |
| `prd/appendix/page-relationships.md` exists | **Pass** | Present (179 lines). |
| Cross-references use relative links | **Pass** | Link audit found 0 broken relative links across README, pages and appendices. |

### 8.5 Backend/Platform-Specific Checks

| Item | Status | Notes |
|---|---|---|
| All controller/view endpoints documented with method, path, auth | **Pass** | Host RPC is message-based (`method` + params), not HTTP; canvas exposes HTTP routes (`api-inventory.md` §8). Auth: none for local RPC; canvas loopback/origin checks; GitHub API uses user OAuth token when requested. |
| DTO/serializer fields listed with type, required, validation | **Pass** | Page PRDs document params/return fields; `api-inventory.md` summarizes RPC/extension params/returns; `enum-dictionary.md` and `analytics-models.md` cover data schemas; deeper TypeScript shapes referenced to `src/core/types/*`. |
| Database model relationships mapped | **N/A (no app DB)** | Reads external SQLite (`~/.copilot/data.db`, `session-store.db`) read-only via `sqlite3` CLI; queries/derived joins documented in pages 08/09 and `analytics-models.md` §18. No migrations. |
| Django admin customizations | **N/A** | Not a Django app. |
| Background tasks with trigger/schedule | **Pass** | Workers (parse/warm-up/cache-write), sharding, async RPC, export command documented in `architecture-and-build.md` and `data-sources-and-parsers.md`. |
| Middleware pipeline (auth/logging/rate limiting) | **Pass** | No HTTP middleware in extension; canvas does content-type/method/origin checks; LLM wrapper has timeouts/retries; logging via `runtime.log`/Output channel; no telemetry. |
| Environment-dependent behavior (dev vs prod) | **Pass** | Build info stamp/dirty/commit, watch-mode restamping, canvas build detection/setup card, Node 22/24 PATH, env vars (`E2E_PORT`, `E2E_REUSE`, `AEC_PARSE_SHARDS`, `COPILOT_HOME`, `GH_CONFIG_DIR`, `XDG_*`), dev scripts, devcontainer. |
| Database migrations reviewed | **N/A** | External database schema not owned here; OpenCode/Xcode schema specifics partly `[TBC]`. |

### 8.6 Common Issues Watch

| Issue | Detected? | Details |
|---|---|---|
| Missing modal content | **No missing** | All known modals/drawers/sub-tabs are documented in their parent pages (list in §8.3). |
| Undocumented field linking | **Covered** | Conditional UI: feature-flag Burndown removal, LLM-only hiding/redirects, GitHub App nav visibility, workspace filter scoped by harness/reset, Timeline hash/state, Context Health range availability and `TOKEN_DATA_AVAILABLE_FROM` cutoff, Skill Finder cache isolation, Score-card nav hints. |
| Hidden permissions | **Covered** | Workspace Trust, rule trust approvals/revocation (personal and project), LLM capability gate, GitHub OAuth request flow, canvas origin restriction, safe path writes. |
| Stale mock data | **N/A** | No fake APIs in product; E2E harness mock is test-only; canvas stubs documented. |
| Missing error states | **Covered** | Error pages (no logs found, load error), RPC error envelopes, `withErrorBoundary`, per-page error/empty/loading states, Skipped banner, unavailable GitHub App states, "Not reported" harness states documented. |
| Unlinked pages | **Found and documented** | `data-explorer` and `rule-playground` are routed but have no nav/page links in the shipped shell; `page-insights`, `page-workflows`, `page-rule-editor`, `vibe-roles` are unrouted/unimported (see §11). |

---

## 9. Gaps in Test Coverage Observed from Source

1. **No tests for `PanelRequestService` directly**: the 18 custom handlers in `src/webview/panel-request-service.ts` (LLM quiz/code-comparison/did-you-know/resources/skill generation, catalog install path checks, skill/catalog triage, context review payload prompt building, workspace deps, SDLC repo scan/mcp analysis/GitHub fetch) have no `panel-request-service.test.ts`. Only `panel-llm*.test.ts` (LLM wrapper), `panel-catalog.test.ts` (feed parsing/cache), `panel-rpc*.test.ts` (rule RPCs) and E2E mock-host specs cover adjacent pieces. `safeJoinUnder` is tested via `panel-shared.test.ts`; `handleInstallCatalogItem` fetch/path logic and `handleReviewContextFiles` validation are untested.
2. **Chat participant and LM tools untested**: `src/chat/participant.ts` and `src/mcp/tools.ts` have no test files; only `mcp/formatters.test.ts` exists. Agentic loop max-round history trimming, slash default prompts, `credits` disabled notice, and tool registration are not covered.
3. **Level Up tabs mostly untested**: no unit tests for `page-achievements.ts` (unlock evaluation, estimateUnlockDate, cancelRate quirk), `page-sdlc.ts` (phase score, recommendations, repo scan/MCP server mapping), `page-peers.ts` (share card drawing, streak, X/LinkedIn text), `page-learning.ts` (quiz flow, difficulty adaptation, Leitner boxes, snake game), `page-experiments.ts` (tab state, experiment toggles). Only `page-learning-templates.test.ts` (template shapes), `share.spec.ts` (current streak), and `summary-export.test.ts` cover pieces.
4. **GitHub App pages**: `page-github-app.ts` has no test; `page-github-app-issue-credits.test.ts` covers the issue credits renderer; core aggregation tests are strong. SQL queries themselves are tested through fixtures with real `node:sqlite` and mocked query function for loader paths; no E2E specs.
5. **`data-explorer`, `rule-playground`, `level-up`, `github-app*`, summary-export UI** have no Playwright specs. `burndown.spec.ts` is skipped while the flag is off and known stale (comment in `constants.ts`: "contain stale assertions + an incomplete mock").
6. **Context Quality tab** has `page-config.test.ts` and helper tests but no dedicated E2E beyond copilot-availability hint and context-mgmt composition; `page-config.test.ts` is 1 test file — skimmed only.
7. **Canvas** host has three unit tests and `canvas-entry.test.ts`; no integration test driving real HTTP/SSE with parse workers (unit `host.test.ts` likely fakes dependencies — verify; the `bridge-shim` test checks shim behavior). `AGENT_ONLY`/`HOST_STUBS` drift from `RpcMethodMap` would not be caught by a type test.
8. **Docs build** is not tested or run in CI (no Hugo workflow); broken internal doc links aren't checked by `cspell`/tests. `docs/AUTHORING_RULES.md` examples are not executed except built-in rules' own `# Tests`.
9. **Coverage measurement excludes `src/webview/**`, `src/extension.ts`, `tests/`, `scripts/`** and is not run in CI `check`; threshold 60% branches on `src/core` only. Several core files have no direct test file (e.g., `analyzer-images.ts` is covered via `session-images` / `page-image-gallery` only; `analyzer-consumption.ts` covered via `ai-credits.test.ts`/`analyzer.test.ts`; `github-app-database.ts` path resolution partly via loader mocks).
10. **Rule coverage**: only 11/45 built-in rules ship inline `# Tests`; the rest rely on `rule-equivalence.test.ts`/`rule-pattern-rules`/`analyzer-patterns.test.ts` but many individual DSL reduces (e.g., `mdRatioByWorkspace`, `flowScoreStats`, `instructionBloatStats`, `langExplorationWeeks`, `autoApproveStats`, `yoloStats`, `adjacentPairCount`, `groupTopBySum`, `excessFileContextStats`, `reasoningEffortStats`, `modelStats`, `duplicateGroups`, `devcontainerStats`) may have only indirect coverage — `dsl/interpreter-patterns.test.ts` and `rule-*` suites likely cover them; verify per helper.
11. **Window/postMessage races**: heavily covered for Output/Curiosity/Anti-Patterns/Prompt Cache/Token Types/Timeline, less so for Dashboard/Patterns/Config Quality/Level Up tabs.
12. **`getSdlcGitHubData`** external fetch/auth flow untested.
13. **LLM timeout asymmetry**: only `generateRule`, `explainOccurrence`, `generateSkillContent` are in webview `LLM_METHODS` (300 s). `callLlmJson` used by the other LLM handlers lacks a deadline/per-attempt timeout, while their webview RPC timeout is 120 s — see `analytics-models.md` §20.1.
14. **E2E harness fidelity risk**: harness.html duplicates the shell HTML and mock data, so shell changes in `dashboard-shell.ts` can drift from the harness nav (harness already has links that the shipped shell lacks for Data Explorer/Rule Playground; and harness shows Burndown link unconditionally). Only `dist/webview` files are checksum-verified, not harness shell parity with `dashboard-shell.ts`.

---

## 10. Discrepancies Found (Code vs Docs)

| Claim in docs / PRD draft | Code reality | Source |
|---|---|---|
| Docs (`installation.md`): "Optional settings are available under `aiEngineerCoach.*` in VS Code settings to control cache behavior, date ranges, and workspace filtering." | Only one contributed setting exists: `aiEngineerCoach.showReleaseNotesAfterUpdate` (boolean). Workspace/date filters are in-webview UI state, not settings. | `package.json` `contributes.configuration` |
| `README.md` badge "VS Code 1.115+"; `README.extension.md` "VS Code 1.85+"; `AGENTS.md` / `skills/package-extension.md` say `engines.vscode ^1.120.0` and older dependency versions | `package.json`: `engines.vscode ^1.125.0`, `@types/vscode 1.125.0`, esbuild 0.28.2, vitest 4.1.11, Playwright 1.65.1, eslint 10.15.0 | `package.json`, `AGENTS.md` |
| Docs / initial PRD draft described "6 contributed commands + 1 setting" | `package.json` contributes **5** commands (`open, reload, exportSummary, reviewLocalRules, showReleaseNotes`); `aiEngineerCoach.showOutput` is registered at activation but not contributed (invoked by skipped-banner link). 6 registered in code; PRD README corrected to 5 contributed + hidden `showOutput` | `package.json`, `extension.ts` |
| Docs (`anti-patterns.md`): 45 rules "spanning … context-management"; lists Context Window Saturation/Compaction Storms/Runaway Growth among rules | 45 markdown rules are in 4 groups only; context-management findings are generated natively in `ContextAnalyzer` and appended; no context-management rule markdown files and no 5th score card | `src/core/rules/` count & groups; `analyzer-context.ts` |
| Docs (`burndown.md`): budgets $10/$39/$19/$39 credits, ideal-pace line from budget to zero, disabled pending GitHub billing validation | `SKU_BUDGETS` are weighted-request counts `300/1500/300/1000`; budget line is linear upward (`budget/daysInMonth*(i+1)`); `getAiCreditBurndown` sums **tokens**, not credits; `SKU_AI_CREDITS` ($0.01 units) unused | `analytics-types.ts`, `constants.ts`, `analyzer-consumption.ts` |
| Docs (`sdlc.md`): "Four summary metrics frame the analysis" | Page renders five stat tiles: Total Sessions, MCP Servers, Agentic Workflows, CI/CD Workflows, Context Configs | `page-sdlc.ts` |
| Docs (`timeline.md`) and README imply all sidebar pages reachable; PRD README lists Rule Editor/Rule Playground/Data Explorer as pages | Data Explorer and Rule Playground are routed in `app.ts` but absent from `dashboard-shell.ts` nav and no page links to them (only E2E harness has links); Rule Editor is an alias/tab inside Anti-Patterns | `dashboard-shell.ts`, `app.ts`, `page-data-explorer.ts` |
| `CHANGELOG.md` / fragments policy says dates from merge; `whats-new` tests | Code matches; `CHANGELOG.md` currently has dated sections and `changelog.d` has 3 unreleased fragments (`321.md`, `402.md`, `406.md`) | files |
| `CONTRIBUTING.md`: packaged VSIX suite requires `sqlite3` on PATH for database integration tests | The Vitest GitHub App tests use Node's `node:sqlite` `DatabaseSync`; the product runtime uses the `sqlite3` CLI (`github-app-database.ts`); tests with `github-app-database.ts` mocked query don't invoke CLI, but a test of `queryWithSqlite` would | `github-app-database.ts`, `github-app-analytics.test.ts` |
| `docs/content/improve/anti-patterns.md`/`rule-editor.md` imply Context Management rules are editable DSL | Native context checks are not editable markdown rules; only 45 markdown rules are editable via Rule Editor | `analyzer-context.ts`, `rule-loader.ts` |
| PRD README "Unrouted / legacy UI modules" mentions `page-insights`, `page-workflows`, `page-rule-editor`; knip also ignores `vibe-roles.ts` | `vibe-roles.ts` (95 lines) is also unrouted/unimported and ignored by knip | `knip.json` |
| `AGENTS.md` "45+ built-in rules and 10 built-in metrics" | Exact: 45 rule files, 10 metric files | `src/core/rules`, `src/core/metrics` |
| `constants.ts` comment: e2e burndown tests skipped and stale while flag off | Confirmed: `burndown.spec.ts` skips via `test.skip(!hasBurndown, …)` | `burndown.spec.ts`, `constants.ts` |
| E2E harness nav contains `data-explorer` and `rule-playground` links | Shipped shell does not | `harness.html` vs `dashboard-shell.ts` |

---

## 11. Orphan / Unrouted Modules and Coverage of Internal Modules

| Module | Lines | Routed? | Imported by | Tests | Where covered in PRD plan |
|---|---|---|---|---|---|
| `src/webview/page-insights.ts` | 482 | **No** (not in `app.ts`, no nav link) | Nothing (knip-ignored) | None | README explicitly flags as unrouted; `analytics-models.md` §7 documents the backing `getInsights` analyzer and §22 maps the `aiEngineerCoach_insights` chat tool. **Gap:** no page doc should treat it as a screen; if covered, only appendices. |
| `src/webview/page-workflows.ts` | 132 | **No** | Nothing (knip-ignored) | None | Backing analyzer is used by Skill Finder/Dashboard preview/`aiEngineerCoach_workflows`; README flags unrouted; `analytics-models.md` §9. |
| `src/webview/page-rule-editor.ts` | 631 | **No** (import removed; `rule-editor` route renders `page-antipatterns.ts`) | Nothing (knip-ignored) | None (no dedicated test file; editor tests target `page-antipatterns-editor*.ts`) | README says "`page-rule-editor.ts` is a legacy implementation superseded by Rules tab in `page-antipatterns.ts`". Ensure `pages/11-rule-editor.md` documents the current editor (`page-antipatterns-editor.ts`), not the legacy renderer. |
| `src/webview/vibe-roles.ts` | 95 | **No** | Nothing (knip-ignored) | None | Not mentioned in README's legacy note — **flag**: add to document/legacy list or ignore; no product surface exists. |
| `src/webview/page-learning-state.ts` | 265 | Internal module | `page-learning.ts`, `page-learning-templates.ts`, `page-learning-snake.ts`, tests | `page-learning-templates.test.ts` | Covered inside planned `pages/16-learning-center.md` (state persistence, skill tree, concept progression, caching keys) — `analytics-models.md` §16.3 summarizes. **Verify** page 16 documents the 14 concepts/prereqs, state keys/defaults, 15-entry learning-path cap, language aliasing/excluded langs, cache keys. |
| `src/webview/page-learning-snake.ts` | — (in `src/webview`, imported by `page-learning.ts`) | Internal module (mini-game UI) | `page-learning.ts` | None specific | Covered inside planned `pages/16-learning-center.md` ("Rewards … Snake game"); ensure it describes entry condition (`snakeUnlocked`, `snakeHighScore` state). |
| `src/webview/page-learning-templates.ts` | internal | Internal module | `page-learning.ts`, tests | `page-learning-templates.test.ts` | Inside page 16. |
| `src/webview/page-peers.ts` | internal renderer | Level Up → Share tab | `page-experiments.ts` | None direct (share e2e streak) | Planned `pages/19-share.md`; ensure card contents, PNG/clipboard, X/LinkedIn text, Refresh, Export Summary, streak formula documented (`analytics-models.md` §16.2). |
| `src/webview/page-achievements.ts` | 627 | Level Up → Achievements tab | `page-experiments.ts` | None direct | Planned `pages/17-achievements.md`; ensure all 17 achievements/XP/tiers/thresholds and the quirks (`uniqueTools = clusters`, `cancelRate = antiPatternOccurrences/requests`, `uniqueModels` 0 while token reporting off) are captured (`analytics-models.md` §16.1). |
| `src/webview/page-sdlc.ts` | 285 | Level Up → SDLC tab | `page-experiments.ts` | None direct | Planned `pages/18-agentic-sdlc.md`; score weights, MCP list, repo scan, recommendations in `analytics-models.md` §17. |
| `src/webview/page-dsl-reference.ts` | internal modal content | Modal in Anti-Patterns/Rule Playground | `page-antipatterns.ts` | `dsl-cheatsheet.test.ts`? (cheatsheet) | Covered in pages 11/12; parser coverage/preview RPCs documented in `analytics-models.md` §2. |
| `src/webview/page-config.ts` sub-tabs (`page-context-mgmt.ts`, `page-prompt-cache.ts`, `page-token-types.ts`) | internal | Context Health sub-tabs | `page-config.ts` | `page-config.test.ts`, `page-prompt-cache.test.ts`, view tests | Planned `pages/15-context-health.md`; detailed models in `analytics-models.md` §11–15. |
| `src/webview/page-image-gallery.ts` | routed `image-gallery` | Yes | `app.ts` | `page-image-gallery.test.ts`, e2e | Planned `pages/03-coding-moments.md`. |
| `src/webview/page-dsl-reference`/`page-experiments`/`page-peers` etc. | | | | | |

**Other internal modules with no dedicated test** (not orphans): `src/chat/*`, `src/mcp/tools.ts`, `src/webview/page-dashboard.ts`, `page-patterns.ts`, `page-output.ts`, `page-burndown.ts`, `page-curiosity.ts`, `page-timeline.ts`, `page-skills.ts`, `page-github-app.ts`, `page-rule-playground.ts`, `page-data-explorer.ts` (covered by E2E or helpers instead), `src/webview/panel-request-service.ts`.

---

## 12. Delivery Status and Residual Gaps

Resolved during integration of the PRD set:

1. All planned page files (01–25) and appendices (`enum-dictionary.md`, `api-inventory.md`, `data-sources-and-parsers.md`, `rule-dsl-and-rules.md`, `analytics-models.md`, `architecture-and-build.md`, `test-and-quality.md`, `page-relationships.md`) exist, follow the required section structure, and pass the relative-link check (0 broken links).
2. `page-relationships.md` and `README.md` now state that `data-explorer` and `rule-playground` are routed but unlinked from the shipped shell (and that the Data Explorer's Playground button is a no-op in the shipped shell); `vibe-roles.ts` is listed with the legacy/unrouted modules.
3. The relevant pages cover the requested details: page 16 covers learning state/snake/templates; page 11 documents the current editor (`page-antipatterns-editor.ts` + `rule-form-markdown.ts`) and marks legacy `page-rule-editor.ts` as not to recreate; page 17 documents achievement quirks (`uniqueModels` 0 while token reporting off, `uniqueTools` = workflow clusters, `cancelRate` = anti-pattern occurrences ratio); page 19 covers Share actions/social/export; page 03 covers image constraints; page 23 documents the runtime-only `showOutput` command and single real setting.
4. Disabled-feature behavior is documented: the credits LM tool's exact "Don't Panic…" notice including the `[INSTRUCTION]` relay block is quoted in page 22; `FF_TOKEN_REPORTING_ENABLED` effects on Burndown/Output/Achievements are captured in pages 04/05/17/22 and appendices.
5. Code-vs-docs discrepancies are recorded in the relevant page PRDs and consolidated in §10 above; PRDs follow code.

Residual gaps to keep in mind when building from this PRD set:

- 53 `[TBC]` markers remain across 15 files (host/runtime UI behavior, external SQLite schemas for OpenCode/Xcode details, some untested edge cases); these are marked inline with observed evidence.
- The PRD set is static analysis of the repo snapshot `f8117e9` (2026-12-01); no build, extension execution, or test suite was run.
- Test coverage gaps listed in §9 remain characteristics of the source project, not of the PRD set; a recreation should add tests for `PanelRequestService`, chat participant/LM tools, Level Up tabs, GitHub App pages, summary export UI, and unlinked routes.
- E2E harness duplicates shell HTML and mock data, so shipped shell/PRD navigation should be verified against `dashboard-shell.ts` rather than the harness.
