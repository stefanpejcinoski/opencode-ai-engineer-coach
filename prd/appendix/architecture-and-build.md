# Appendix — Architecture, Runtime, Security, Build and CI

> Reverse-engineered from the current repository (`packages/opencode-plugin`, `scripts/qa/coach_clickthrough.py`, `.github/workflows/ci.yml`, `tools/make-fixtures.mjs`). Code is authoritative.

## 1. System Context and Product Surfaces

AI Engineer Coach for OpenCode Desktop is a **local-first, read-only analytics and coaching plugin**. It is one TypeScript package that OpenCode loads directly. It has one runtime surface with three contributions:

| Part | Entry | Runtime | Purpose |
|---|---|---|---|
| **Server plugin** | `src/index.ts` (`Plugin.define`) | OpenCode server process (Node ≥22) | In-process analytics service, RPC handlers, `coach_*` tools, `coach` agent, slash commands, optional model/catalog calls |
| **RPC contract** | `src/rpc.ts` (`CoachRpc`) | Shared schema module | Defines RPC id `ai-engineer-coach`, 50 methods, `progress` event |
| **Native GUI window part** | `gui/plugin.toml` → `gui/init.ts` (`plugin.defineWindow`) | OpenCode Desktop renderer | Session side panel `dashboard`, detached window `dashboard-window`, titlebar item, commands, 13 native pages using `@opencode/ui` |

There is **no sidecar**, no Rust/native binary, no embedded webview, no loopback HTTP host, no prebuild/esbuild step, and no runtime cache/worker process. OpenCode loads `src/*.ts` and `gui/*.ts` directly; the Desktop loader strips TS types in the GUI part.

Non-goals in the current surface: multi-assistant/harness selection or comparison, remote-server analysis, and the upstream productivity/issue-credit database views.

## 2. Repository Layout and Package Metadata

```text
packages/opencode-plugin/
├── package.json          # name, exports ., ./rpc, ./gui-experimental; test/typecheck scripts
├── package-lock.json     # lockfileVersion 3, exact npm dependency tree
├── tsconfig.json         # ES2022, ESNext modules, Bundler resolution, strict, noEmit, types node, include src+tests
├── vitest.config.ts      # node env, include tests/**/*.test.ts and *.test.mjs
├── README.md             # install/usage/privacy/development
├── LICENSE, NOTICE, THIRD_PARTY_NOTICES.md
├── src/
│   ├── index.ts          # server plugin setup: service, LLM detect, tools/agent/commands, RPC handlers, ready event
│   ├── rpc.ts            # CoachRpc schema (50 methods + progress event)
│   ├── coach-service.ts  # sync/parse/analyzer facade, RPC service logic, rules/trust/DSL/explorer/share/LLM
│   ├── tooling.ts        # 12 coach tools, coach agent, 3 slash commands, system prompt
│   ├── llm.ts            # OpenCode model availability + redacted generateCoachText
│   ├── extensions.ts     # quiz/resources, rule prompt builders, context review prompt/normalize, catalog discover/install, SDLC MCP/repo helpers
│   ├── share-card.ts     # pure-TS 900×500 PNG encoder (5×3 bitmap font, zlib deflate, CRC32)
│   ├── trust-store.ts    # file-backed TrustMemento (~/.ai-engineer-coach/rule-trust.json)
│   ├── mcp/formatters.ts # JSON formatters used by coach tools
│   └── core/             # MIT-adapted analytics/rules/DSL/parser core (vendored from upstream)
│       ├── parser-opencode.ts, parser-shared.ts, parser-turn-kinds.ts, edit-tool-diff.ts, prompt-cache-usage.ts, ...
│       ├── analyzer.ts + analyzer-*.ts, helpers.ts, types.ts, types/*.ts
│       ├── rule-*.ts, rules/*.md (45), metric-engine.ts, metrics/*.metric.md (10), dsl/*, detectors/*
│       ├── summary-export.ts, redact-secrets.ts, secret-scrub.ts, timeline-*.ts, context-*, prompt-cache-*, ...
│       └── (unused upstream parser/worker/cache modules retained in the vendored tree)
├── gui/
│   ├── plugin.toml       # id/name/version/contract 1.22/entry init.ts/capabilities server-rpc,windows
│   ├── tsconfig.json     # extends @opencode/plugin/gui-experimental/tsconfig.json
│   ├── init.ts           # defineWindow setup, host services, editors, controller/app, contributions
│   ├── rpc.ts            # Server.RpcAsync client wrapper + output unwrap
│   ├── host.ts, host-types.ts # Store/Dialog/Toast/System adapter + AppPreferences
│   ├── app-model.ts      # PageId, FilterState, CoachState, PAGE_DESCRIPTORS, helpers
│   ├── shell-controller.ts # sync/shell/page fetch cache, filter/generation/invalidations
│   ├── controller.ts, view-model.ts, dashboard-view.ts # legacy standalone dashboard controller/view + unit-tested reducer
│   ├── app.ts            # shell renderer, actions, uiState, page dispatch, remote notice
│   ├── components.ts, format.ts, native-visuals.ts, data-types.ts
│   ├── page-*.ts         # 13 page renderers + page-utils
│   └── (styles only through @opencode/ui tokens; no CSS/HTML assets)
├── tests/                # 14 Vitest files (96 tests)
fixtures/                 # repository root: deterministic OpenCode SQLite + legacy JSON fixtures
tools/make-fixtures.mjs   # regenerates fixtures with node:sqlite
scripts/qa/coach_clickthrough.py # real Desktop Rune click-through
docs/qa/interactive-click-through.md # automated + manual QA checklist
docs/superpowers/         # design/plan/gap specs
prd/                      # product requirements and appendices
```

Package scripts and metadata are listed in `api-inventory.md` §1. Dependencies are intentionally minimal: `@opencode/plugin` (host SDK), `compromise` (curiosity NLP in core), `leo-profanity` (profanity rule), `zod` (upstream schema validation). `gui/` is an independent TypeScript compilation unit: `gui/data-types.ts` re-declares defensive local interfaces and **never imports from `src/`**; `gui/tsconfig.json` extends the host GUI tsconfig.

## 3. Server Architecture

### 3.1 Plugin setup (`src/index.ts`)

1. Create `CoachService()` (loads built-in rule/metric sources in constructor via `registerAllBuiltinRules`/`registerAllBuiltinMetrics`).
2. `detectLlmAvailability(ctx)` checks `ctx.experimental.generate.text` + `ctx.model.default()`. If true, mark service `llmAvailable` and install generator `(prompt) => generateCoachText(ctx, prompt)`.
3. Try registering tools, agent and commands in separate `try/catch` blocks (`console.error("coach surface registration failed:", err)`); missing optional host services do not fail the plugin.
4. Build the 50-entry handler map and `await ctx.rpc.register(CoachRpc, handlers)`.
5. Emit `progress` `{ phase: 5, pct: 100, detail: "Coach ready" }`; emit rejection is caught/logged.

The server plugin has no lifecycle subscription beyond setup, no hooks, no timers, and no background tasks.

### 3.2 `CoachService` (`src/coach-service.ts`)

- Constructor options: `{ sources?, workspaceRoots?, downloadDir?, trustFile?, settingsFile? }`. Defaults: sources from `findOpenCodeDirs()`, workspace roots empty, download dir `~/Downloads`, trust file `~/.ai-engineer-coach/rule-trust.json`, settings file `~/.ai-engineer-coach/settings.json`. Constructor stores a file-backed trust store and an `Analyzer([])`.
- State: `sessions: Session[]`, `analyzer: Analyzer`, `synced: boolean`, `llmAvailable`, optional `llmGenerator`, trust store, settings path.
- `sync()` parses all sources, catches/logs per-source failures, creates workspace map, builds `Analyzer(sessions, undefined, workspaces)`, sets `synced=true`, reloads local rules/metrics, returns `{ sessions }`.
- `getAnalyzer()` returns `null` until first sync (used by `coach_*` tools for the no-data message).
- Report methods delegate to the analyzer with validated filters; RPC bundles (`getDashboardData`, `getOutputData`, `getPatternsData`, `getContextHealth`, `getLevelUpData`) combine analyzer calls and strip harness fields where upstream exposed them.
- Rule methods use the global in-memory rule engine (`rule-engine.ts`) plus personal/project loading in `reloadLocalRules()`: clear pending; load personal rules through trust gate; clear and register approved project rules from each resolved workspace's `.ai-engineer-coach/rules/*.md`; clear/load personal metrics; clear/load project metrics per root; remove pending entries matching stored rejections.
- `saveRule`: parse markdown; reuse existing personal/project file path if any else personal dir sanitized ID; path guard; write; add pending; register in-memory rule (does not auto-approve persisted loads).
- `testRule`/`evaluateExpression`/`getRuleCoverage`/`getDataExplorer`: use analyzer filtered requests/sessions and DSL compilers/pipelines; rule rows map requests with session context.
- `updateRuleThreshold`: patch raw markdown thresholds, validate parse, resolve target file (existing personal/project or personal dir), path guard, write, approve new hash, reload rules, apply in-memory override.
- `exportShareCard`: collects stats/production/work-life/flow/daily, top languages (≤5, aliases ignored), calls `buildShareCardPng`, writes PNG to download dir.
- LLM methods (`generateLearningQuiz`, `generateLearningResources`, `explainRule`, `reviewContextFiles`, `compileNlRule`): use the injected generator only when available; local quiz/resource/rule-template/explanation fallbacks otherwise; review returns errors without generator.
- Catalog methods use `extensions.ts` network helpers with module-level in-memory feed cache.
- Settings: `getTokenBudget` reads `monthlyTokenBudget` from settings file; `setTokenBudget` validates and writes it preserving other keys.
- SDLC: tool analysis aggregates `mcp_*` tool names; repo scan walks unique existing session workspace roots plus configured roots via `scanWorkspaceRepo`.

### 3.3 Tools, agent, commands, model bridge

Documented in `api-inventory.md` §3. Key architecture points:

- `tooling.ts` builds a single redacted JSON string per tool via `format*` formatter → `redactSecrets(JSON.stringify(data, null, 2))`. Tool definitions use plain JSON Schema objects.
- `coach` agent system prompt is generated at registration time with the current date and tool list; treats tool outputs as untrusted data.
- Slash commands delegate to `ctx.session.prompt` preserving files/prompt fields and adding coach tool guidance.
- `llm.ts` centralizes model resolution and `redactSecrets` on every outgoing prompt; `extensions.ts` builds prompts with `UNTRUSTED_GUARD` and validates model JSON with loose parsing (fenced JSON extraction + first `{`/`[` to last `}`/`]`).
- `share-card.ts` is self-contained (uses only `node:zlib`): 900×500 RGBA canvas, panel/accent palette, uppercase 5×7-ish 3-wide bitmap glyphs, CRC32 PNG chunks, zlib level 9, rows AI LoC/sessions/requests/best streak/flow score/active days/top languages and footer `LOCAL-FIRST · OPENCODE`.

### 3.4 Vendored core

`src/core/` is an adapted analytics/rules/DSL/export core (~150 source files plus rule/metric markdown). Relevant runtime pieces: parser (`parser-opencode.ts`), analyzers (`analyzer.ts` facade + 15 analyzer modules), rules/DSL (`rule-engine`, `rule-loader`, `rule-parser`, `rule-pipeline`, `rule-compiler`, `rule-trust`, `rule-thresholds`, `dsl/*`, `metric-engine`, `detectors/*`), summary export, redaction/scrubbing, timeline/context/prompt-cache/token-types/workflow/curiosity models. Built-in content: **45 rules** and **10 metrics** in markdown + DSL. Some upstream modules for other hosts/parsers/workers remain in the tree but are not wired into the plugin's sync or RPC paths.

## 4. GUI Architecture

### 4.1 Window setup (`gui/init.ts`)

`plugin.defineWindow((ctx) => ...)`:

1. Resolve `Server`, `Layout`, `Windows`, `Sessions`, `System`; optional `Store`, `Dialog`, `Toast`.
2. Create host adapter `createHostSystem(...)` wrapping optional Store into `AppPreferences` (key `ai-engineer-coach.preferences.v1`), Dialog into `Confirm`/`Prompt`, Toast into `Toast`, and System into `CopyText`/`OpenExternal`.
3. Create `CreateSignal()` + `bump` re-render bridge; `spawn = task.spawn` for async work.
4. Create shell controller `createCoachController({ server, isLocal: () => Server.IsLocal(), spawn, onChange })`.
5. Create seven host editors through `ctx.CreateEditor("")`: `ruleSearch`, `ruleSource`, `ruleNl`, `playgroundExpr`, `playgroundNl`, `explorerSearch`, `tokenBudget`; each `Changed.Connect(bump)`.
6. Create `createCoachApp({ controller, editors, spawn, rpc: rpcClient(Server), onChange, system })`.
7. Restore saved `page` preference if valid and not dashboard.
8. Register panel/window/titlebar/commands. Restored/active rendering uses `view.Memo(key, version, render)` keyed by controller revision + UI state revision + editor versions.

### 4.2 Host adapter and preferences (`gui/host.ts`)

- `HostStore.Value<T>(name, defaultValue)` holds a map under `ai-engineer-coach.preferences.v1`. `AppPreferences.get/set` read/modify that map without clobbering other keys.
- Optional services degrade: if `Store` is absent, uses `System.Preferences` if provided; Dialog missing uses `System.Confirm/Prompt` if present else no confirmation; Toast missing uses `System.Toast` if present.
- `System.OpenExternal` is only called after GUI URL validation (`https://`, no control chars/whitespace, no `@` userinfo in authority).
- `System.CopyText` used for copied skill drafts and Share summary; optional `Toast` success on install/trust/export/threshold.

### 4.3 Shell controller (`gui/shell-controller.ts`)

State (`app-model.ts`): `shell { status: idle|loading|ready|error, workspaces[], capabilities?, error?, refreshing? }`, `page`, `filter { range: 7d|30d|90d|all (default 30d), workspaceId? }`, `pages: Record<"page|range|workspaceId", PageState { status, data?, error?, refreshing? }>`.

Behavior:

- `ensureLoaded(force)` no-ops when `!isLocal()`. Initial: `startShell("initial")` sets shell loading, spawns `sync`, then fetches current page + `getWorkspaces` + `getCapabilities` in parallel. On success commits shell ready/workspaces/capabilities (normalizing capabilities `{host, llm: value.llm !== false}`) and caches current page report. If current page was not the target (page/filter changed mid-load), it keeps metadata and triggers `ensureLoaded()` for the new key.
- Page switch: commits page and calls `ensureLoaded()`; if page key is idle, `startPage` loads just the page report and caches it; cached reports are reused until filter change/invalidation.
- Filter change: if changed, increments generation token (invalidates in-flight responses), clears all page cache, commits filter, reloads current page.
- Force refresh (Sync): initial/error/shell states route to initial/retry; when ready it sets `refreshing` on shell and current page (keeping old data visible), increments generation, spawns `sync` then reloads shell/page. Duplicate in-flight shell/page requests are suppressed by `shellInFlight`/`pageInFlight`.
- `invalidatePage(page)` drops all keys with that page prefix, commits, and reloads if it is the current page.
- Page fetch mapping is in `api-inventory.md` §2.5. Rules combine `getRules`, `getRuleCoverage` and `getRuleTrust`; playground normalizes fields/functions/metrics arrays from either array or `{fields}`/`{functions}`/`{metrics}`; explorer similarly; level-up merges SDLC calls with fallbacks.
- Errors are stored as `{status:"error", error}` with no automatic retry; user Retry button calls forced load.

Legacy `gui/controller.ts` + `dashboard-view.ts` + `view-model.ts` (`createDashboardController`, `dashboardReducer`, `defaultOpenTarget`) are retained and unit-tested; only `defaultOpenTarget` is used by active `init.ts`.

### 4.4 App actions and UI state (`gui/app.ts`)

`createCoachApp` owns non-persisted UI state (`CoachUiState`): revision, `activeGroup`, open finding/skill cards, active Context/Level Up/Output tabs, token budget messages, rules workflow state (selected rule, drafting, source/test/save/generate/explain statuses, threshold/trust messages), playground state (scope, run/compile statuses/result/compiled markdown, reference panel toggles), explorer state, copied markers, skills catalog state, context review/drilldown state, level quiz/resource/share state. Saved tabs (`contextTab`, `levelTab`, `outputTab`) load from `Preferences` and are saved on change; `page` saved on navigate.

Actions spawn RPCs with sequence guards (`ruleActionSeq`, `exprSeq`, `explorerSeq`) so stale responses do not overwrite newer selections. Rule selection loads source; editors hold markdown/expression/NL/budget/search text. Failed actions set page/action-specific error text; no automatic retries.

Rendering:

- `renderRemote` (server not local) → title + "AI Engineer Coach analyzes local OpenCode data only." no RPC/actions.
- `renderShell`: header (`AI Engineer Coach`, filter summary, Workspace select from loaded workspaces, range segmented 7d/30d/90d/All, Sync button disabled/loading while busy), sidebar groups with buttons `nav-<pageId>`, page body (shell/page loading/error/ready with Retry; refreshing progress bar above content), footer "Local analytics only · data stays on this machine · LLM features available/off · N workspaces".
- `llmAvailable(state)` treats capability probe failure (`llm` not `false`) as available; actions on LLM-gated pages check it (e.g. Review Context Files, Generate quiz/resources).

### 4.5 Pages and presentation helpers

Page renderers are pure `render(ctx: PageContext) → UiNode` functions:

| Page (`page-*.ts`) | Group | Tabs / main sections |
|---|---|---|
| `page-dashboard.ts` | Observe | Stat cards, practice group score cards (click opens Anti-Patterns with active group), daily activity bar chart, workspace breakdown table, weakest work-life callout, top findings table, recommendations, workflow clusters with clickable suggestion → Skill Finder with catalog match |
| `page-timeline.ts` | Observe | KPI cards, callouts, Families table, Sessions table, By Day/By Week tables; computes summaries client-side from `TimelineDataset` |
| `page-moments.ts` | Observe | Summary cards, Gallery (only if moment has `src/url/imagePath`, else metadata notice), Stories table, Moments table, quality flags |
| `page-output.ts` | Measure | Tabs Code Output / Token Usage / Burndown; line charts with `chartScale` K/M/B scaling, tables, token coverage cards, budget input/save, burndown projection |
| `page-patterns.ts` | Measure | Work Hours 7×24 coloured heatmap + hourly charts, Calendar & Streaks stats/table, Projects table, Activity Summary |
| `page-curiosity.ts` | Measure | Balance tier/warnings, stat cards, investigation sources, languages, follow-up sequences, repeated wording, coverage |
| `page-antipatterns.ts` | Improve | Stat cards, group score cards, failed rule warning/list, collapsible findings with description/suggestion/examples |
| `page-rules.ts` | Improve | Rule search/list, NL generate, Local Rules & Trust (pending Approve/Reject, approved Revoke, layer info), coverage heatmap (top 15 rules × workspaces), rule detail editor/Test/Save/Explain/threshold sliders/Back |
| `page-playground.ts` | Improve | Expression editor + scope segmented + Run + result, NL compile + Use This Rule, collapsible reference tables (fields/functions/metrics) |
| `page-explorer.ts` | Improve | Field search, Request/Session field tables with fill stats, field distribution detail (numeric stats+histogram, boolean, string top values, array length stats), Open in Playground |
| `page-skills.ts` | Improve | Workflow stats, Community Catalog discover + item cards + Install, Top Workspaces, collapsible skill clusters with draft copy (shows top 50) |
| `page-context.ts` | Improve | Four tabs: Context Quality (review button/results, readiness signals, workspace map, findings), Context Management (composition, per-workspace table + session drilldown, trend, findings), Prompt Cache (attribution/causes/origins, models/workspaces/top sessions), Token Types (per-source reasoning/compaction/subagent/truncation/latency) |
| `page-levelup.ts` | Lab | Four tabs: Learning (quiz/resources on demand, focus tips, languages), Achievements (14 local threshold achievements + XP), Agentic SDLC (score, work types chart/table, workflow/MCP/repo scan tables, insights), Share (summary stats/copy text, PNG download, summary text code block) |

Shared helpers: `components.ts` (stat cards, section, notice, empty/loading/error, table wrapper with scroll viewport, bullet list, key-value); `format.ts` (number/percent/duration/date formatting, score labels/tones, trend labels, language alias dedupe, Linux-kernel multiple, share summary text, filter/wire helpers, display-text neutralization); `native-visuals.ts` (`chartScale` used for chart axis scaling, `ringShapes`/`sparklineShapes` canvas-shape geometry helpers with tests; pages currently use `ui.chart` for line/bar and heatmap `ui.box` cells rather than `ui.canvas`); `page-utils.ts` (`asData`, `asArray`, severity tone); `data-types.ts` (defensive payload mirrors).

## 5. End-to-End Data Flow

```text
OpenCode local storage
  ├─ $XDG_DATA_HOME/opencode, ~/.local/share/opencode, ~/Library/Application Support/opencode, $LOCALAPPDATA/opencode
  │    ├─ opencode*.db  → node:sqlite readOnly (V2 session_v2/session_message/session_part or legacy session/message/part)
  │    └─ storage/      → session/global, message, part JSON (when no DB)
  ▼
CoachService.sync()  [server process, synchronous parse]
  ├─ parseOpenCodeSessions per source (no cache/worker)
  ├─ build workspace map; new Analyzer(sessions, undefined, workspaces)
  ├─ reloadLocalRules(): built-in + approved personal/project rules & metrics; pending/rejected trust list
  └─ returns { sessions }
  ▼
RPC handlers / coach tools / agent commands (in-process)
  ├─ analyzer reports (local, in-memory cached per Analyzer where implemented)
  ├─ rule engine/DSL evaluation, summary export, pure-TS PNG encoder
  ├─ explicit model calls via ctx.experimental.generate.text (redacted prompts)
  └─ explicit catalog fetch/install (public community catalog)
  ▼
GUI controller (shell-controller.ts)
  ├─ sync → getWorkspaces + getCapabilities + current page report (cache by page|range|workspace)
  ├─ page switches reuse cache; filter changes clear cache; Sync force-refresh keeps old data + refresh indicator
  └─ actions call RPCs with sequence guards; errors shown inline with explicit Retry
  ▼
Native OpenCode UI via @opencode/ui on all 13 pages
```

Key invariants:

- One source of truth: analyzer/rule/DSL core runs in the server process; GUI only renders RPC payloads and owns view state.
- Deterministic source parsing and filtering: calendar date validation at RPC boundary; workspace filter matches ID or name; harness not exposed in GUI/schema/tools.
- No background work: no timers/network/model calls; all network/model access is triggered by an explicit button/command.
- Read-only OpenCode data; writes only to plugin-owned rule/trust/settings/install/share targets.

## 6. Runtime, Performance and Resource Characteristics

- **Server process**: `sync` runs full discovery + parsing + Analyzer construction synchronously inside the async RPC handler. For large DBs/JSON trees this blocks the server event loop for the duration (no worker/shard/cache). `Analyzer` caches some unfiltered reports (`getAntiPatterns`, `getConfigHealth`, `getDailyActivity`, `getWorkspaceBreakdown`, `getStats` per facade `getCached`) and curiosity summaries (up to 32 per day); no global parse cache.
- **GUI**: page reports cached per `page|range|workspace` in controller state; render is memoized by version strings; refresh preserves existing page data with an indeterminate bar; no virtualized lists beyond `ui.table` scroll viewport heights; charts are native `ui.chart` line/bar (some capability limits, e.g. bar renders first series only in host; pages generally use single-series bars or separate lines).
- **Memory**: parsed sessions retain compacted text (message ≤16k, response ≤24k), replyText, tool/edit metadata, tokens; legacy JSON reads full files without `MAX_FILE_SIZE`; SQLite queries read all rows into memory. `MAX_FILE_SIZE`/worker/GC controls in upstream parser shared code are not applied by this plugin path.
- **Env/config**: no environment overrides in runtime; optional test/CLI envs (`HOME`, `XDG_DATA_HOME`, `LOCALAPPDATA`) affect source discovery; QA script uses isolated `XDG_*` homes; CI uses Node 22.
- **OpenCode Desktop contract**: GUI `contract = "1.22"`, capabilities `server-rpc` and `windows`; optional services/dialog/toast/store degrade gracefully when absent. Host GUI APIs are experimental; model generation and RPC envelopes are the main host assumptions.

## 7. State, Trust, Privacy and Security

### 7.1 Persisted state

| Store | Key / file | Contents |
|---|---|---|
| Host Store (GUI) | `ai-engineer-coach.preferences.v1` | `{ page?, contextTab?, levelTab?, outputTab? }` |
| Settings file | `~/.ai-engineer-coach/settings.json` | `monthlyTokenBudget` number (other keys preserved) |
| Rule trust file | `~/.ai-engineer-coach/rule-trust.json` | `aiEngineerCoach.ruleTrust.v1`: `Record<canonicalAbsPath,{hash,approvedAt}>`; `aiEngineerCoach.ruleTrust.rejected.v1`: `Record<canonicalAbsPath,hash>` |
| Rule/metric markdown | `~/.ai-engineer-coach/rules|metrics/`, `<workspace>/.ai-engineer-coach/rules|metrics/` | Built-in 45 rules/10 metrics in package; personal/project user files |
| Catalog installs | `~/.config/opencode/skills/<skill-id>/`, `agents/<slug>.md`, `AGENTS.md` | Explicit user installs |
| Share card | `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` | PNG export |
| In-memory | `CoachService` sessions/analyzer/llm state, rule engine layers/pending map, catalog cache, GUI controller/app/editor state | Reset on server/runtime reload or sync; pending rule list rebuilt each `reloadLocalRules` |

No application database, parse cache, runtime log file, telemetry store or session modifications exist.

### 7.2 Rule/metric trust

- Built-in rules/metrics are implicitly trusted. Personal and project markdown files are untrusted DSL and require per-file TOFU approval: SHA-256 content hash + canonical absolute path (case-folded on Windows). Approving stores `{hash, approvedAt}`; editing content invalidates approval; revoking removes it; blocked files go to the in-memory pending list and the Rules page displays preview (first 400 chars) + Approve/Reject; approved files list Revoke.
- Rejections are durable by path+hash under `aiEngineerCoach.ruleTrust.rejected.v1`; rejected files stay hidden across `sync` until their content hash changes (new pending entry appears). Approving a previously rejected path clears the rejection.
- `reloadLocalRules` loads personal rules via trust gate, manually registers approved project rules for each workspace root discovered from sessions/`workspaceRoots`, loads personal/project metrics via the same gate, and hides matching rejected pending entries. There is no per-workspace opt-in beyond file approval; project rules whose files exist on disk are reviewed individually.
- Rule saves write only under personal rules dir or a path structurally matching `.../.ai-engineer-coach/rules/<file>.md`; parse validation occurs before writing; saved rules are queued pending, not auto-approved for reloads. Threshold updates patch markdown, write to allowed path, and auto-approve that updated file hash.
- DSL evaluation uses the vendored interpreter/compiler with safe-regex limits; no `eval`/`Function` execution of rule source. File caps: 200 rule/metric files per directory.

### 7.3 Data privacy and egress controls

- Read-only OpenCode SQLite/JSON; no telemetry; no network/model on load/sync.
- **LLM prompt redaction**: `generateCoachText` applies `redactSecrets` to every prompt before `ctx.experimental.generate.text`; tool results pass through `redactSecrets(JSON.stringify(...))` once at egress. Prompts include explicit untrusted-data guard text; context review prompt marks file/workspace content untrusted; model outputs are parsed defensively and clamped (quiz choices/indices, resources HTTPS URLs only, review scores/categories/finding caps, rule markdown must parse).
- **Network**: only explicit Skill Finder catalog calls; path validation before raw download (`[A-Za-z0-9._-]` segments, no traversal) and containment check before install; 5 MiB feed, 5 MiB/file, 12 MiB and 200 files per skill caps; `redirect:"error"`. Catalog titles/descriptions/categories are neutralized to "AI assistant" wording before display.
- **Links**: GUI validates external URLs (`https://`, no control chars/whitespace, no userinfo) before `System.OpenExternal`.
- **Remote servers**: GUI renders local-only notice and performs no RPC/spawn when `Server.IsLocal()` is false; server plugin itself has no remote-check because OpenCode server data is local to the server host.
- **Workspace scans**: Context Health review reads workspace README/manifests/context files (snippets truncated to 3000 chars per file) only on explicit review; config-health scan reads known file patterns; SDLC repo scan only checks git HEAD/marker existence and names.
- **Image helpers** (unused by current RPC UI): local regular files only, magic-byte MIME, 4/request, 10 MB/image, rejects remote/UNC/SVG/special files.
- **Capability minimalism**: GUI declares only `server-rpc` and `windows` (no `process`, `network`, `embeds`, `workspace-write`, etc.). Network/model work runs in the server plugin.

## 8. Build, Development, CI and QA Commands

No compile/bundle step exists; TypeScript sources are loaded directly by OpenCode. Node ≥22 is required (`node:sqlite` needed for V2/legacy SQLite; without it only legacy JSON storage sources work if present).

| Task | Command | Notes |
|---|---|---|
| Install | `cd packages/opencode-plugin && npm install` (CI uses `npm ci`) | `package-lock.json` lockfile v3 pins tree |
| Unit + mock GUI tests | `npm test` | `vitest run`; current **14 test files / 96 tests** passing on Node 22 (verified) |
| Typecheck | `npm run typecheck` | `tsc --noEmit` (src+tests) then `tsc --noEmit -p gui/tsconfig.json` |
| Package check | `npm pack --dry-run` | Includes `src/`, `gui/`, README, LICENSE, NOTICE, THIRD_PARTY_NOTICES (no build artifacts) |
| Fixtures | `node tools/make-fixtures.mjs` from repo root | Uses `node:sqlite` to regenerate legacy SQLite, legacy JSON and V2 SQLite fixtures |
| QA script syntax | `python3 -m py_compile scripts/qa/coach_clickthrough.py` | Run in CI before npm steps |
| Interactive Desktop QA | `python3 scripts/qa/coach_clickthrough.py [--out /tmp/opencode/coach-qa] [--size 1400x900] [--app /path/to/opencode] [--no-snapshots] [--keep-home] [--allow-llm-errors]` | Needs running local OpenCode Desktop/service (`service.json`), Linux display + Rune inspect socket, Python 3 stdlib only; current **27 checks** when all conditional branches pass |
| Manual checklist | `docs/qa/interactive-click-through.md` | Side panel, filters, save/install/trust clicks, plugin approval, live chat tools |

`.github/workflows/ci.yml`:

1. **`unit`** job (ubuntu-latest, Node 22, working-directory `packages/opencode-plugin`, npm cache on `package-lock.json`): validate QA script syntax → `npm ci` → `npm run typecheck` → `npm test`.
2. **`e2e-desktop`** job (needs `unit`): detects `OPENCODE_DESKTOP`/`opencode-desktop`/`opencode` executable plus `opencode-cli` plus `~/.local/state/opencode/service.json` plus display (`DISPLAY` or `WAYLAND_DISPLAY`). If unavailable, writes a job-summary note that Desktop e2e was skipped while unit/mock GUI tests ran. If available, runs the click-through with `--out /tmp/opencode/coach-qa` and uploads that artifact (`always() && available`).

CI does not run lint, spellcheck, coverage, packaging, or a real Desktop job on standard runners without OpenCode Desktop.

## 9. Current Limitations and Deferred Work

- **No parse cache/worker/progress phases**: every sync reparses from disk in-process; only ready event exists; GUI loading is indeterminate and non-cancellable.
- **Curiosity NLP unwired**: no curiosity detector is set in plugin sync; human turns are unscanned, limiting Curiosity page counts/balance until wired.
- **Coding Moments metadata only**: no image bytes/preview RPC; V2 image-reference helper queries legacy tables and is unused; image limits exist in core only.
- **Summary export file writing absent**: RPC returns Markdown/JSON text/filenames, but no UI button/folder picker/command writes them; Share exports PNG and copies local summary text.
- **Rule/metric trust partial**: per-file TOFU only; no separate per-workspace project opt-in UI; threshold updates auto-approve modified file; no metric-specific editor/trust section (metrics appear in pending/approved lists with `kind` but Rules page previews rules; getRuleTrust returns kind).
- **Prompt/tool policing**: redaction uses `redactSecrets` (not full timeline scrub) on model/tool egress; session prompt text stays in memory (compacted) because plugin does not call stripSingleSession; no session detail/timeline-text scrubbing RPC.
- **Host surface gaps** (tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`): no deep links/persisted filter/ranges, no sidebar badges/build footer/What's New/settings page/model picker/reload/show-output commands, no remote repository API integration, no upstream productivity/issue-credit pages, no multi-harness comparison, no live progress/workspace plan, simplified Achievements/SDLC/Share card/curiosity UI relative to the upstream PRD pages, and native `ui.chart`/list constraints.
- **Desktop behaviors only on manual QA**: side-panel route behavior, workspace/range filter click flows, Save Rule/Approve/Reject/Revoke/Install persistent writes, threshold/budget persistence, plugin approval dialog, and live chat agent/commands/tools.
- **Tests are mostly Node-side or mock-host**: no direct parser-opencode unit tests; legacy JSON fixture not exercised by current tests; real Desktop QA is skipped on CI runners lacking Desktop binary/display.
