# AI Engineer Coach — OpenCode Desktop Plugin PRD Set

> **Target:** current OpenCode Desktop plugin in this repository (`packages/opencode-plugin`)
> **Plugin contract:** `1.22` (`@opencode/plugin` / `@opencode/ui`)
> **Updated:** 2026-12-20
> **Purpose:** Recreate the current plugin version from product requirements without access to the source.
> **Upstream origin:** adapted from the AI Engineer Coach analytics/rules core (MIT); see `LICENSE` and `THIRD_PARTY_NOTICES.md`.

This PRD set describes the **current OpenCode Desktop plugin** — not the earlier multi-assistant/editor-extension prototype. Where an upstream feature is not implemented in this version, it is listed under **Deferred / upstream-only** and tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`.

---

## 1. System Overview

**AI Engineer Coach** is a local-first analytics, coaching, and rule-engine plugin for **OpenCode Desktop**. It reads local OpenCode session data, runs the bundled TypeScript analytics/rules core in-process, and renders native reports, practice scores, findings, rules, and recommendations in OpenCode's plugin UI. Session data is opened read-only; telemetry is zero; model and network calls happen only after explicit user action.

The product follows a continuous improvement loop:

| Area | Question it answers |
|---|---|
| **Observe** | What did I do, when, in which sessions, and how much did my agents work autonomously? |
| **Measure** | How much code did AI produce, how much context/token budget did I use, when do I work, and how curious/investigative am I? |
| **Improve** | What habits are holding me back, and how do I configure rules, context, and reusable skills better? |
| **Level Up** | How do I practice, progress, analyze my SDLC, and share what I learned? |

Three invariants shape every requirement:

1. **Local and read-only** — parsing/analysis run locally; session logs are never modified; no telemetry; no background network/LLM calls.
2. **Explicit network/LLM only** — model calls and community catalog fetches happen only on button/action; outgoing model prompts are secret-redacted; external links require validated HTTPS URLs.
3. **Extensible, trusted detection** — 45 built-in rules + 10 metrics in markdown + YAML + a small pipeline DSL, editable in-app with live test, layered personal/project rules and metrics behind an explicit approval / rejection / revocation trust gate.

### 1.1 Primary Users

- OpenCode Desktop users who want local analytics and coaching from their own OpenCode sessions.
- Developers who want to inspect/tune detection rules and context quality without a server or account.
- Rule authors writing markdown + DSL rules safely against local data.

### 1.2 Supported Data Sources

The current plugin is **OpenCode-only**:

- OpenCode SQLite V2 schema: `session_v2` / `session_message` / `session_part` under `~/.local/share/opencode` (and OS equivalents).
- Legacy OpenCode SQLite schema: `session` / `message` / `part`.
- Legacy OpenCode JSON storage: `storage/{session/global,message,part}`.

No other assistant parsers or multi-assistant selector/comparison UI exist in this version. The analytics core internally tags sessions as OpenCode for rule/DSL compatibility.

---

## 2. Package and Plugin Surfaces

One TypeScript package, `packages/opencode-plugin`, exposes three OpenCode plugin parts:

| Export | Path | Responsibility |
|---|---|---|
| `.` | `src/index.ts` | Server plugin: in-process `CoachService`/`Analyzer`, sync, RPC handlers, tools, agent, slash commands, model helper |
| `./rpc` | `src/rpc.ts` | Shared typed RPC contract (`ai-engineer-coach`) |
| `./gui-experimental` | `gui/plugin.toml` | Native OpenCode Desktop window half: panel, detached window, titlebar item, commands, filters, all pages, native host services |

Plugin manifest (`gui/plugin.toml`):

- `id = "ai-engineer-coach"`, `name = "AI Engineer Coach"`, `version = "0.1.0"`
- `contract = "1.22"`, `entry = "init.ts"`
- `capabilities = ["server-rpc", "windows"]`

Runtime behavior:

- No build step: OpenCode loads TypeScript server and GUI parts directly.
- No Rust sidecar, native binary, webview, or canvas-host server.
- Native window half checks `Server.IsLocal()`: remote servers show a blocking local-only notice and do not display/parse session data.
- Titlebar item (`graduation-cap` icon) and command/slash `/coach` open the session side panel when a session is routed, otherwise the detached `AI Engineer Coach` dashboard window (`AI Engineer Coach: Open dashboard` / `Open dashboard window`).
- The shell and pages use only `ui.*` native nodes, declarative `ui.canvas` helpers, and OpenCode host services (`Server`, `Layout`, `Windows`, `Sessions`, `System`, optional `Store`, `Dialog`, `Toast`).

---

## 3. Module Overview

| Module | Surfaces | Core functionality |
|---|---|---|
| **Observe** | Dashboard, Timeline, Coding Moments | Practice scores/trends/findings, daily activity, session/family tables, image moments/stories/quality flags |
| **Measure** | Output (Code Output, Token Usage, Burndown), Patterns, Curiosity | AI vs user LoC, token usage/credits/coverage, monthly budget burndown, work-hours heatmap/calendar/projects, inquiry/source/language/sequence analysis |
| **Improve** | Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health | Scored findings, markdown+DSL rule editing/live test/explain/thresholds/trust/coverage, DSL REPL, field explorer, workflow clusters + community catalog install, context quality/management/cache/token-types |
| **Level Up** | Learning, Achievements, Agentic SDLC, Share | Local focus tips + on-demand quiz/resources + clickable links, XP achievements, SDLC work types/MCP/repo scan/insights, summary copy + PNG card export |
| **Coaching surface** | `coach` agent, `coach_*` tools, slash commands | 12 read-only redacted tools, 3 commands, agent prompt |
| **Platform** | Native shell, preferences/trust, CI/QA | OpenCode-native host, workspace/date filters, Sync, persisted view prefs, rule trust/settings files, tests and click-through QA |

---

## 4. Page and Surface Inventory

| # | Surface | Entry | Status/Notes | PRD |
|---|---|---|---|---|
| 01 | Dashboard | `dashboard` (default) | Implemented: stats, 4 practice cards, findings table, recommendations, daily activity, breakdowns, workflow suggestions, work-life balance | [pages/01-dashboard.md](./pages/01-dashboard.md) |
| 02 | Timeline | `timeline` | Implemented: totals/callouts, families/sessions tables, by-day/by-week tables (native lane view is deferred) | [pages/02-timeline.md](./pages/02-timeline.md) |
| 03 | Coding Moments | `moments` | Implemented: image moment summary/stories/moments/quality flags; preview image payloads are deferred | [pages/03-coding-moments.md](./pages/03-coding-moments.md) |
| 04 | Output | `output` | Implemented: Code Output + Token Usage tabs | [pages/04-output.md](./pages/04-output.md) |
| 05 | Burndown | Output → Burndown tab | Implemented inside Output (no separate route): monthly budget, cumulative/projected/budget chart, warnings, coverage | [pages/05-burndown.md](./pages/05-burndown.md) |
| 06 | Patterns | `patterns` | Implemented: work-hours heatmap, hourly charts, calendar/streak cards + day table, project table | [pages/06-patterns.md](./pages/06-patterns.md) |
| 07 | Curiosity | `curiosity` | Implemented: summary/balance cards, investigation/language/follow-up/repeated tables, coverage | [pages/07-curiosity.md](./pages/07-curiosity.md) |
| 08 | App Productivity | — | Intentionally omitted (OpenCode-only; local app DB not parsed; no page/RPC) | [pages/08-github-app-productivity.md](./pages/08-github-app-productivity.md) |
| 09 | App Issue Credits | — | Intentionally omitted (same) | [pages/09-github-app-issue-credits.md](./pages/09-github-app-issue-credits.md) |
| 10 | Anti-Patterns | `anti-patterns` | Implemented: severity/occurrence cards, collapsed findings with examples, failed-rule warning | [pages/10-anti-patterns.md](./pages/10-anti-patterns.md) |
| 11 | Rules | `rules` | Implemented as own sidebar page: search, NL draft, source editor, test, save, explain, threshold sliders, trust approvals/rejections/revocations, coverage heatmap | [pages/11-rule-editor.md](./pages/11-rule-editor.md) |
| 12 | Rule Playground | `playground` | Implemented: expression run, NL compile, reference panels, save compiled rule | [pages/12-rule-playground.md](./pages/12-rule-playground.md) |
| 13 | Data Explorer | `explorer` | Implemented: request/session fields, fill rate, distributions/charts; Open in Playground | [pages/13-data-explorer.md](./pages/13-data-explorer.md) |
| 14 | Skill Finder | `skills` | Implemented: workflow clusters, on-demand community catalog discover/install (and clickable dashboard suggestion → filtered matches) | [pages/14-skill-finder.md](./pages/14-skill-finder.md) |
| 15 | Context Health | `context-health` | Implemented 4 tabs: Context Quality (+ AI review), Context Management (+ workspace session drilldown), Prompt Cache, Token Types | [pages/15-context-health.md](./pages/15-context-health.md) |
| 16 | Learning Center | `level-up` → Learning | Implemented: focus tips, quiz/resources with LLM + local fallback, clickable resource cards | [pages/16-learning-center.md](./pages/16-learning-center.md) |
| 17 | Achievements | `level-up` → Achievements | Implemented: 14 achievement definitions, progress/XP cards | [pages/17-achievements.md](./pages/17-achievements.md) |
| 18 | Agentic SDLC | `level-up` → Agentic SDLC | Implemented: simplified score, work-type chart/table, workflow/MCP/repository tables, SDLC insights | [pages/18-agentic-sdlc.md](./pages/18-agentic-sdlc.md) |
| 19 | Share | `level-up` → Share | Implemented: stats card, copy summary, PNG export to Downloads | [pages/19-share.md](./pages/19-share.md) |
| 20 | App shell/navigation/filters | all pages | Native shell, header filters (workspace + 7d/30d/90d/All), Sync, persisted prefs, loading/error/retry | [pages/20-app-shell-loading-and-navigation.md](./pages/20-app-shell-loading-and-navigation.md) |
| 21 | Coach agent / commands | `coach` agent, `/coach-*` | OpenCode-native replacement for chat participant | [pages/21-chat-participant.md](./pages/21-chat-participant.md) |
| 22 | Language-model tools | 12 `coach_*` tools | Read-only redacted tools; `credits` enabled; timeline names masked | [pages/22-language-model-tools.md](./pages/22-language-model-tools.md) |
| 23 | Commands/settings/persistence | titlebar, commands, files | Titlebar/commands/Store prefs + `~/.ai-engineer-coach` files | [pages/23-commands-settings-and-whats-new.md](./pages/23-commands-settings-and-whats-new.md) |
| 24 | Native GUI host | OpenCode Desktop 1.22 | Panel, window, titlebar, commands; no canvas host/webview | [pages/24-canvas-host.md](./pages/24-canvas-host.md) |
| 25 | Summary export | RPC `getSummaryExport` | Backend Markdown/JSON report implemented; Share GUI export button/file picker deferred | [pages/25-summary-export.md](./pages/25-summary-export.md) |

---

## 5. Platforms, Installation, and Compatibility

- **Host:** OpenCode Desktop with native GUI plugin support (`@opencode/plugin` / `@opencode/ui` contract `1.22`), Node.js ≥ 22.
- **Install:** `opencode plugin add 'github:stefanpejcinoski/opencode-ai-engineer-coach#main::path:packages/opencode-plugin'` or add the absolute plugin path to `plugins` in `opencode.json(c)`; approve `server-rpc` and `windows` in Settings → Extensions → Plugins.
- **No build step:** OpenCode loads `src/index.ts`, `src/rpc.ts`, and `gui/plugin.toml` + TS GUI files directly.
- **Reload semantics:** generated code/plugin updates require reload/restart; server module may stay on previously loaded code until server restart.
- **Remote servers:** `Server.IsLocal()` false renders a local-only notice and blocks analysis/RPC usage.

---

## 6. Global Notes

### 6.1 Filters, Sync, and View State

- Header global filters: Workspace select (`All workspaces` + workspaces from `getWorkspaces`) and date range segmented control (`7d`, `30d`, `90d`, `All`; default `30d`). Wire filters send `fromDate` computed from local date; `workspaceId` when selected.
- Changing workspace/range clears cached pages and reloads the current page; `Sync` re-syncs source data and reloads.
- Per-page cache key: `${page}|${range}|${workspaceId}`; shell caches page states until filter change/refresh.
- Persisted GUI preferences via host `Store` (`ai-engineer-coach.preferences.v1`): active page, context/level/output tab selections. Falls back safely when `Store` is unavailable.
- Tool output/state only reads loaded analyzer after sync; running tools before Sync returns the no-data message.

### 6.2 Native UI and Visual Rules

- Pages use `ui.col/row/frame/text/button/field/tabs/collapsible/table/chart/progressBar` and semantic color tokens.
- Sections and headers do **not** use `grow` in vertical stacks; page roots may grow to fill viewport; test snapshots include full-screen spacing.
- `ui.chart` supports line/bar/sparkline; bar plots only its first series and has no axis formatter. Token/LoC charts scale values via `gui/native-visuals.ts` (`chartScale`/`scaleChartValue`, K/M/B) with units in titles/legend.
- Ring/sparkline native canvas shape helpers exist in `gui/native-visuals.ts`; custom canvas visuals are paired with tables/text fallbacks.
- Standard states: shell/page loading indicator, inline error with Retry, empty-state copy, disabled/loading buttons for async actions.
- External links (`openExternal`): only trimmed `https://` URLs without control characters or credentials (`@` in authority); opened via host `System.OpenExternal`.

### 6.3 Privacy, Security, and Trust

- Read-only OpenCode data; no telemetry; no background network calls.
- Model calls use OpenCode's configured model through `ctx.experimental.generate.text`; `generateCoachText` redacts secrets in prompts before egress. LLM capability probed at server setup (`getCapabilities`); unavailable model paths disable AI buttons or return explicit errors/local fallbacks.
- Skill Finder catalog fetch/install only on explicit action from public community feeds; displayed item text is provider-neutralized; installs validate relative path, https GitHub raw source, 1 MB content cap, and write only under `~/.config/opencode/{skills,agents,instructions}` with path traversal checks.
- Rule trust: built-in rules/metrics trusted; personal (`~/.ai-engineer-coach/rules|metrics`) and project (`<workspace>/.ai-engineer-coach/rules|metrics`) files require SHA-256 TOFU approval stored in `~/.ai-engineer-coach/rule-trust.json`. Pending files block loading; edits produce new hash and re-enter pending; rejections persist by canonical path+hash across sync; approvals can be revoked via `revokeRuleFile`; rejected/applied metric files follow same gate. Project-layer trust requires explicit workspace opt-in in later hardening slice (current code scans configured session workspace roots).
- LLM model-supplied content is wrapped with untrusted-output guard in prompts; LM tool output passes through `redactSecrets`; timeline tool always masks session/repo names.
- Image safety (core): local regular files only, no remote URLs/network shares/SVG, 10 MB/image, 4 images/turn, trusted roots/path checks.
- Local files written: rules/metrics, trust JSON, settings JSON, Downloads PNG export, catalog installs.

### 6.4 Analytics/Core and Feature Flags

- Core `Analyzer` runs in-process over parsed sessions; `FF_TOKEN_REPORTING_ENABLED = true` enables `coach_credits` and token reporting UI; `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'` constant exists.
- 45 built-in rules + 10 metrics with pipeline DSL (`scan`, `match`, `aggregate`, `check`), markdown parsing, templates, inline `# Tests`, coverage evaluation, and rule thresholds.
- Practice groups scored: prompt-quality, session-hygiene, code-review, tool-mastery (plus context-management findings merged into anti-patterns in backend/UI where produced).
- Token Usage/Burndown are local estimates from session token records, not billing-grade, with explicit approximation notices.
- Context Health: quality, agentic readiness, context management, prompt cache, token types, AI context review; `getWorkspaceContextSessions` returns real session drilldown data.
- SDLC: work-type counts from requests, simplified score (`code review`, `test`, `docs`, `config`, diversity, cluster bonuses), MCP server tool-call analysis, read-only repo scan, embedded insights.
- Neutral provider wording: server catalog + GUI rendering ignore/neutralize provider-branded strings; no assistant/harness selection or per-assistant breakdowns in user-facing UI/RPC/tools.

---

## 7. Recreation Order (from scratch)

1. **Package + host scaffold:** `package.json` exports/files, `gui/plugin.toml`, server plugin + RPC register, GUI panel/window/titlebar/commands, `Server.IsLocal()` guard.
2. **Parser/model + core:** OpenCode data discovery, SQLite V2/legacy + legacy JSON parsers, normalized `Session`/`SessionRequest`, edit/token/image extraction, analyzer modules, 45 rules/10 metrics, DSL, summary export.
3. **Service + RPC + trust/storage:** `CoachService` sync/filter validation, all RPC methods, trust store + approvals/rejections/revocations + metric loaders, settings/token budget, catalog/install, LLM helper + redaction, share PNG encoder.
4. **Tools/agent/commands:** 12 `coach_*` tools, `coach` agent, `/coach-summary|improve|flow`, redaction/privacy.
5. **GUI shell:** shell controller cache/race guards, header filters/Sync, sidebar nav, host adapter (`Store`/`Dialog`/`Toast`/`System`), loading/error/empty primitives, formatting/native visual helpers.
6. **Pages:** implement in module order — Dashboard/Timeline/Coding Moments, Output+Token+Burndown/Patterns/Curiosity, Anti-Patterns/Rules/Playground/Explorer/Skill Finder/Context Health, Level Up tabs — each with exact RPC/data mapping in its page PRD.
7. **Verification:** unit tests for core/service/RPC/trust/catalog/LLM/GUI controllers/pages/visual helpers; mock-data GUI e2e covering every graph/action; seeded/real Desktop click-through; CI workflow.

---

## 8. Document Map

| Document | Contents |
|---|---|
| [pages/01-dashboard.md](./pages/01-dashboard.md) … [pages/25-summary-export.md](./pages/25-summary-export.md) | Page/surface PRDs updated to current plugin behavior |
| [appendix/api-inventory.md](./appendix/api-inventory.md) | Current RPC contract, server handlers, tools/commands, host contributions, network/local files |
| [appendix/data-sources-and-parsers.md](./appendix/data-sources-and-parsers.md) | OpenCode V2/legacy SQLite + JSON formats, normalized fields, limits/scrubbing |
| [appendix/analytics-models.md](./appendix/analytics-models.md) | Metric/formula/surfacing definitions for current analyzers |
| [appendix/rule-dsl-and-rules.md](./appendix/rule-dsl-and-rules.md) | Rule/metric markdown + DSL, trust model, 45 built-in rules/10 metrics |
| [appendix/enum-dictionary.md](./appendix/enum-dictionary.md) | Current enums/tokens/constants/statuses |
| [appendix/page-relationships.md](./appendix/page-relationships.md) | Navigation, links/cross-page actions, shared state/filter coupling |
| [appendix/architecture-and-build.md](./appendix/architecture-and-build.md) | Package/module map, runtime/state/privacy, dev/test/CI/packaging |
| [appendix/test-and-quality.md](./appendix/test-and-quality.md) | Test suites, fixtures, mock/e2e/QA coverage, manual checklist |

Deferred/upstream-only features and their future spec are tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`; native implementation design is in `docs/superpowers/specs/2026-12-20-native-gap-implementation-design.md`.
