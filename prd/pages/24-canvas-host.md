# 24. Native OpenCode Desktop GUI Host

> **Section:** OpenCode Desktop native plugin host (server plugin + RPC contract + native GUI plugin half)
> **Route key / command / participant:** GUI plugin id `ai-engineer-coach`; panel id `dashboard` (title **Coach**); window id `dashboard-window` (title **AI Engineer Coach**); titlebar item `coach`; commands `open` (`/coach`) and `open-window`; RPC id `ai-engineer-coach`; plugin manifest `gui/plugin.toml` (contract `1.22`)
> **Source files:** `packages/opencode-plugin/gui/plugin.toml`, `gui/init.ts`, `gui/app.ts`, `gui/host.ts`, `gui/host-types.ts`, `gui/components.ts`, `gui/controller.ts`, `gui/shell-controller.ts`, `gui/app-model.ts`, `gui/view-model.ts`, `gui/rpc.ts`, `gui/page-*.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts`, `src/tooling.ts`, `src/llm.ts`, `package.json`, `README.md`, `packages/opencode-plugin/README.md`; tests `packages/opencode-plugin/tests/gui-init.test.mjs`, `tests/gui-host.test.ts`, `tests/gui-rpc.test.ts`, `tests/gui-shell-controller.test.ts`, `tests/gui-view-model.test.ts`, `tests/gui-pages.test.mjs`, `tests/gui-format.test.ts`, `tests/gui-native-visuals.test.ts`
> **Host availability:** OpenCode Desktop with native GUI plugin support (`@opencode/plugin` contract `1.22`) and OpenCode server plugin. Local server only for data; remote server shows a native notice and performs no data RPCs. **No sidecar, no webview, no canvas, no loopback HTTP/SSE server.**

## Overview

The OpenCode plugin is a single TypeScript package with three parts:

1. **Server plugin (`src/index.ts`, exported as `.`)** — `Plugin.define({ id: "ai-engineer-coach", setup(ctx) })` owns the in-process `CoachService`/`Analyzer`, parses local OpenCode sessions, registers `CoachRpc`, registers the 12 `coach_*` tools, the `coach` agent, and three slash commands, and emits a ready progress event.
2. **Typed RPC contract (`src/rpc.ts`, exported as `./rpc`)** — `Rpc.define({ id: "ai-engineer-coach", methods, events })` with JSON-like schemas for the 50 methods and `progress` event; shared by GUI and server.
3. **Native GUI plugin half (`gui/plugin.toml` + `gui/init.ts`, exported as `./gui-experimental`)** — `plugin.defineWindow(ctx => …)` registers a session side-panel tab, a detached dashboard window, a titlebar item, and two commands. All UI is built with native `@opencode/ui` nodes (frames, text, buttons, selects, segmented controls, tables, charts, fields, progress bars, etc.) and state is stored via OpenCode `Store` preferences. The GUI calls the server through `Server.RpcAsync("ai-engineer-coach", method, input)`.

OpenCode Desktop loads the TypeScript server and GUI parts directly; there is no build step, no bundled webview, no separate process, and no native binary. The delivered architecture is the single TypeScript plugin package (see accepted deviation in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`), not a Rust sidecar.

## Layout and Regions

```
packages/opencode-plugin
├── package.json          exports: "." → src/index.ts, "./rpc" → src/rpc.ts, "./gui-experimental" → gui/plugin.toml
├── src/                  server plugin, CoachService, RPC contract, tooling, LLM helper, vendored analytics core
└── gui/
    ├── plugin.toml       manifest: contract 1.22, entry init.ts, capabilities ["server-rpc", "windows"]
    ├── init.ts           defineWindow: host services, controller, editors, app, surface registrations
    ├── app.ts            native shell, header filters, sidebar, page switch, actions/state
    ├── host.ts           OpenCode Store preferences + System/Dialog/Toast adapter
    ├── rpc.ts            Server.RpcAsync envelope client
    ├── shell-controller.ts  shell/page loading, filtering, caching, refresh
    ├── components.ts     shared native UI components
    └── page-*.ts         native page renderers
```

### Plugin manifest (`gui/plugin.toml`)

| Field | Value |
|---|---|
| `id` | `ai-engineer-coach` |
| `name` | `AI Engineer Coach` |
| `version` | `0.1.0` |
| `contract` | `1.22` |
| `entry` | `init.ts` |
| `description` | `Local analytics and coaching dashboard for OpenCode sessions.` |
| `capabilities` | `["server-rpc", "windows"]` |

The GUI half needs `server-rpc` to call the server RPC and `windows` to register the detached dashboard window. Capabilities are default-deny and approved with the plugin in OpenCode **Settings → Extensions → Plugins**. The GUI declares no `network`, `process`, `terminal`, `workspace-write`, `secrets`, `embeds`, or filesystem capability; network/model actions occur in the server plugin only on explicit user actions.

### Registered GUI surfaces (`gui/init.ts`)

| API | ID | Properties | Behavior |
|---|---|---|---|
| `ctx.AddPanel` | `dashboard` | `title: "Coach"`, `render: (view, _props) => renderSurface(view)` | Session side-panel tab. Titlebar/command `openDefault` toggles this panel when a session is routed. |
| `ctx.AddWindow` | `dashboard-window` | `title: "AI Engineer Coach"`, `width: 1200`, `height: 820`, `minWidth: 720`, `minHeight: 480`, `render: (view) => renderSurface(view)` | Detached dashboard window. `open-window` always opens it; `openDefault` opens it when no session is routed. |
| `ctx.AddTitlebarItem` | `coach` | `alwaysInTitlebar: true`, `show()` returns `{ label: "Coach", title: "AI Engineer Coach", icon: "graduation-cap", busy: Server.IsLocal() && coachBusy(controller.state()) }`, `run: () => openDefault()` | Persistent titlebar entry with busy indicator while local data is loading/refreshing. |
| `ctx.AddCommand` | `open` | `title: "AI Engineer Coach: Open dashboard"`, `slash: { name: "coach" }`, `run: () => openDefault()` | Command palette entry and `/coach` slash command. |
| `ctx.AddCommand` | `open-window` | `title: "AI Engineer Coach: Open dashboard window"`, `run: () => Windows.Open("dashboard-window")` | Command palette entry that always opens the detached window. |

`openDefault()`: `defaultOpenTarget(Boolean(Sessions.Routed()))` returns `"panel"` if a session is routed (truthy) and `"window"` otherwise; `"panel"` calls `Layout.TogglePanel("dashboard")`, `"window"` calls `Windows.Open("dashboard-window")`.

### Shared native shell (`gui/app.ts` + `gui/components.ts`)

- **Header:** title `AI Engineer Coach`, filter summary (`Last 7/30/90 days`/`All time` · workspace name · optional `from YYYY-MM-DD`), workspace `<select>` (`All workspaces` + workspace names), range segmented control (`7d`, `30d`, `90d`, `all`), and **Sync** primary button with refresh icon (`disabled`/`loading` while busy).
- **Sidebar:** 13 pages grouped in `PAGE_DESCRIPTORS` — Observe: Dashboard, Timeline, Coding Moments; Measure: Output, Patterns, Curiosity; Improve: Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health; Lab: Level Up. Active item uses primary variant + `pressed`; width 188 (min 160), scrollable.
- **Page body:** loading view (`progressBar` indeterminate + `Loading…`), idle loading label, error view (error text + **Retry**), ready content; when refreshing an existing ready page, shows indeterminate `Refreshing {label}` bar above retained content.
- **Footer/status line:** `Local analytics only · data stays on this machine · LLM features {available|off} · {N} workspaces`.
- **Components (`components.ts`):** `statCard`, `pageHeader`, `section`, `emptyState`, `notice` (info/warning/danger/success tones), `loadingView`, `errorView`, `dataTable` (optional row selection/press handler, sticky header, compact rows, max-height scroll viewport), `bulletList`, `keyValue`, `divider`.
- **Remote state:** `renderSurface(view)` checks `Server.IsLocal()`; when false it returns `app.render(view, true)` → title `AI Engineer Coach`, centered notice `AI Engineer Coach analyzes local OpenCode data only.` with no controller load, no RPC, no spawned work, and titlebar busy false.
- **Editors created in `init.ts`:** `ruleSearch`, `ruleSource`, `ruleNl`, `playgroundExpr`, `playgroundNl`, `explorerSearch`, `tokenBudget`; every editor's `Changed` event calls `bump()` to re-render.

## Controls and Fields

### Host services used (`gui/init.ts` + `gui/host.ts`)

| Service | Required? | Use |
|---|---|---|
| `Server` | Required (`GetService("Server")`) | `IsLocal()`, `RpcAsync(rpcId, method, input)` via `gui/rpc.ts` |
| `Layout` | Required | `TogglePanel("dashboard")` for open-default/titlebar when routed |
| `Windows` | Required | `Open("dashboard-window")` for open-window/default-without-session |
| `Sessions` | Required | `Routed()` determines default open target |
| `System` | Required | `CopyText`, `OpenExternal` (plus fallback preferences/dialog/prompt/toast if specific services absent) |
| `Store` | Optional (caught) | Preferences storage key `ai-engineer-coach.preferences.v1` |
| `Dialog` | Optional (caught) | `ConfirmAsync`/`PromptAsync` mapped to app `Confirm`/`Prompt` |
| `Toast` | Optional (caught) | `Info`/`Success`/`Error` mapped to app `Toast` by tone |

Also created: `ctx.CreateSignal()` (revision bump to trigger re-render), `ctx.CreateEditor(initial)`, and global `task.spawn(run)` used for async RPC/actions.

### State and loading controllers

`createCoachController` (shell-controller) holds:

- `shell: { status: "idle" | "loading" | "ready" | "error", workspaces, capabilities?, error?, refreshing? }`
- `page: PageId` (default `dashboard`)
- `filter: { range: "7d" | "30d" | "90d" | "all", workspaceId? }` (default `range: "30d"`, no workspace)
- `pages: Record<"page|range|workspace", PageState>` cache with `{ status: "idle" | "loading" | "ready" | "error", data?, error?, refreshing? }`

`ensureLoaded(force?)` behavior:

| Condition | Behavior |
|---|---|
| Not local (`Server.IsLocal()` false) | Returns immediately; no state change/RPC |
| Idle shell | `startShell("initial")`: shell `loading`; spawn RPC `sync` → then `getWorkspaces`, `getCapabilities` (errors caught), and current page fetch; on success shell `ready` and page stored; failure shell `error` |
| Ready shell, current page cache idle | `startPage(page, filter)`: fetch page RPC, cache by page+filter, render loading/ready/error |
| `force=true`, shell idle/error/ready | Sync / refresh: ready shell sets `refreshing` and keeps prior page data while refetching; `getCapabilities` failure keeps previous capabilities; `sync` failure puts shell in error |
| While shell/page in flight | Re-entry guarded (`shellInFlight`, `pageInFlight`) |
| Filter action changed range/workspace | Clears `pages` cache, updates filter, reloads shell/page |
| Page navigation | `setPage` updates page; if cache ready no RPC; otherwise loads page |
| `invalidatePage(page)` | Removes all cache keys with `${page}|` prefix and reloads if needed |

Page RPC mapping (`fetchPage`):

| Page | RPC calls |
|---|---|
| Dashboard | `getDashboardData({ filter })` |
| Timeline | `getTimelineData({ filter })` |
| Coding Moments | `getImageGallery({ filter })` |
| Output | `getOutputData({ filter })` |
| Patterns | `getPatternsData({ filter })` |
| Curiosity | `getCuriosity({ filter })` |
| Anti-Patterns | `getAntiPatterns({ filter })` |
| Rules | `getRules({})`, `getRuleCoverage({ filter })` (catch → empty rules/workspaces/matrix), `getRuleTrust({})` (catch → empty pending/layers) in parallel |
| Rule Playground | `getFieldSchema({})`, `getFunctionCatalog({})`, `getMetricList({})` in parallel |
| Data Explorer | `getDataExplorerFields({ filter })` |
| Skill Finder | `getWorkflowOptimization({ filter })` |
| Context Health | `getContextHealth({ filter })` |
| Level Up | `getLevelUpData({ filter })`, `getSdlcToolAnalysis({ filter })` (catch → `{mcpServers:[]}`), `getSdlcRepoScan({})` (catch → `{repos:[]}`) in parallel |

Filter wire shape: `buildWireFilter(filter, now)` produces `{ fromDate?: YYYY-MM-DD, workspaceId? }`; `fromDate = local today - (range days - 1)` for `7d`/`30d`/`90d`, omitted for `all`; empty workspace omitted. Requests send `{ filter: wireFilter }` where the RPC expects an envelope; `getWorkspaces`, `sync`, `getCapabilities`, `getRules`, etc. send `{}`.

`ui` state (`CoachUiState`) holds `activeGroup` (currently unused by shell), open pattern/skill rows, `contextTab`/`levelTab`/`outputTab`, token-budget messages, rules/playground/explorer/skills/context/level status+data, copied flags, and `revision`. Page actions use monotonically increasing sequence counters (`ruleActionSeq`, `exprSeq`, `explorerSeq`) to ignore stale async responses.

### LLM capability behavior

- `getCapabilities()` from the server returns `{ host: "opencode", llm: boolean }` (boolean from `detectLlmAvailability(ctx)` at server setup).
- Shell `normalizeCapabilities` accepts `{ host?: string, llm?: unknown }` → host string or `"unknown"`, `llm = value.llm !== false`; missing/failed probe falls back to previous capabilities.
- App `llmAvailable(state)` = `state.shell.capabilities?.llm !== false` (comment: failed capability probe keeps LLM features available; initial fallback context is `{ host: "unknown", llm: true }`).
- Pages receive `ctx.capabilities` and `ctx.llm`; LLM-dependent actions still render their local data and show errors/fallbacks from RPCs when unavailable. Footer advertises `LLM features available|off`. There is no separate hidden/LLM-only page shell in the OpenCode native GUI.

### RPC client envelope (`gui/rpc.ts`)

`rpcClient(server)` calls `server.RpcAsync("ai-engineer-coach", method, input)`. Response is `{ ok: boolean, json?: unknown, error?: string }`. If `!ok`, throws `Error(res.error ?? "Request failed")`. If `res.json` is an object containing `"output"`, returns `json.output`; otherwise returns `json` as-is. Server RPC registration validates via `CoachRpc` schemas and returns handler results through OpenCode's RPC envelope (GUI tests use `{ ok: true, json: { output } }`).

## Data Displayed

### Page loading and error states

- **Initial loading:** shell `loading` → header + `Loading dashboard` progress view; page-specific `Loading {label}` for page fetches.
- **Retry:** error view displays `error ?? "Request failed"` and **Retry** button calling `ensureLoaded(true)`.
- **Sync / refresh:** **Sync** button shows loading/disabled and titlebar `busy` true; when shell already ready, preserves page content and shows indeterminate `Refreshing {label}` bar; on success updates shell/workspaces/capabilities and page.
- **Remote server:** native notice `AI Engineer Coach analyzes local OpenCode data only.` only; no error/retry/RPC.
- **Missing optional host services:** UI still renders; preferences/dialog/toast behaviors are skipped or omitted per `host.ts` degradation. For example, rejecting a rule without `Confirm` proceeds without confirmation; absent `Toast` leaves inline status messages.

### Server plugin setup and data

- `src/index.ts` `setup(ctx)`:
  1. `const service = new CoachService()` (loads built-in layers, sets file trust store and settings path).
  2. `detectLlmAvailability(ctx)`; if true set `llmAvailable` and `setLlmGenerator(prompt => generateCoachText(ctx, prompt))`.
  3. For `[registerCoachTools, registerCoachAgent, registerCoachCommands]` run sequentially in separate `try/catch`; log `coach surface registration failed:` on error.
  4. `const registration = await ctx.rpc.register(CoachRpc, handlers)`.
  5. Emit `progress` event `{ phase: 5, pct: 100, detail: "Coach ready" }`; emit failures log `coach progress emit failed:`.
- 50 RPC handlers in `src/index.ts`: `initialize`, `sync`, `getStats`, `getWorkspaces`, `getDashboardData`, `getOutputData`, `setTokenBudget`, `getPatternsData`, `getAntiPatterns`, `getRecommendations`, `getTimelineData`, `getCuriosity`, `getContextHealth`, `getWorkspaceContextSessions`, `getImageGallery`, `getInsights`, `getFlowState`, `getWorkflowOptimization`, `getSessions`, `getSessionDetail`, `getRules`, `getRuleSource`, `saveRule`, `testRule`, `evaluateExpression`, `getFieldSchema`, `getFunctionCatalog`, `getMetricPrimitives`, `getMetricList`, `getDataExplorerFields`, `getDataExplorer`, `getLevelUpData`, `getSummaryExport`, `exportShareCard`, `compileNlRule`, `generateLearningQuiz`, `generateLearningResources`, `explainRule`, `reviewContextFiles`, `discoverCatalog`, `installCatalogItem`, `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `updateRuleThreshold`, `getRuleCoverage`, `getSdlcToolAnalysis`, `getSdlcRepoScan`, `getCapabilities`.
- RPC input validation wraps filters/params in `CoachService` helpers (`validateDateFilter`, `validateCuriosityFilter`, `validateSessionsParams`): accepts `{ filter: {...} }` or flat params; validates `fromDate`/`toDate` as real `YYYY-MM-DD` calendar dates and throws `Invalid fromDate: …` / `Invalid toDate: …` on invalid; accepts `workspaceId` (or legacy `workspace` alias) string; ignores `harness`; sessions validates page integer ≥ 1, pageSize integer 1–100, search string; curiosity accepts optional language string.
- `initialize` → `{ protocolVersion: 1, engineVersion: "in-process" }`; `sync` parses OpenCode sources and returns `{ sessions }`; `getCapabilities` → `{ host: "opencode", llm }`.
- Source data: OpenCode SQLite databases (current `session_v2` / `session_message` / `session_part` schema and older `session` / `message` / `part` schema) plus legacy JSON storage under `~/.local/share/opencode/storage` and platform equivalents (README). All local, read-only; no cache or sidecar.

### Native UI page set

All 13 pages render natively with `@opencode/ui` (docs/screenshots show Dashboard, Output Token Usage/Burndown, Patterns, Skill Finder, Rules, Agentic SDLC). Page-specific layout/data behavior is covered by pages 1–20 and 23/25; this host page covers registration, transport, state, and host adaptation. OpenCode-only differences apply throughout: no multi-assistant selector/harness breakdowns; internal OpenCode tagging retained for rule/DSL semantics; GitHub App pages absent.

## Interactions

### Startup / resolution flow

1. OpenCode Desktop discovers the plugin package and reads `gui/plugin.toml` (contract `1.22`, entry `init.ts`, capabilities `server-rpc`, `windows`). User approves plugin in **Settings → Extensions → Plugins** if required.
2. OpenCode loads the GUI entry `plugin.defineWindow((ctx) => …)`. `init.ts` acquires required services and optional services (`Store`/`Dialog`/`Toast` wrapped in `optionalService` try/catch), builds `createHostSystem`, creates signal/bump, controller, editors, app; reads saved `page` preference.
3. `init.ts` registers panel `dashboard`, window `dashboard-window`, titlebar item `coach`, and commands `open`, `open-window`.
4. When a surface renders locally, `renderSurface` calls `controller.ensureLoaded()` and `app.render(view)`. First shell load spawns RPC `sync` then `getWorkspaces`, `getCapabilities`, and current page report.
5. When a surface renders remotely (`Server.IsLocal()` false), `renderSurface` calls `app.render(view, true)` and returns the remote-only notice without spawning/reaching the server.
6. Page interactions call RPC methods via `rpcClient`; action state updates call `bump()`/controller updates to re-render until `view.Memo` version changes (`controller.revision`, `uiState.revision`, editor versions; page titlebar/sidebar).

### Scenario table

| Scenario | Trigger | Behavior | Success | Failure / edge |
|---|---|---|---|---|
| Open via titlebar/`open` with a routed session | User clicks **Coach** / `/coach` / command `open`; `Sessions.Routed()` truthy | `Layout.TogglePanel("dashboard")` toggles session side-panel tab | Panel shows Coach shell | If already open, toggles closed |
| Open via titlebar/`open` with no routed session | `Sessions.Routed()` falsy | `Windows.Open("dashboard-window")` | Detached window opens | — |
| Open window directly | Command `open-window` | `Windows.Open("dashboard-window")` | Window opens regardless of routed session | — |
| Remote server | `Server.IsLocal()` false | Render remote notice, titlebar busy false | No local data shown | No RPC/spawn; remote analysis deferred |
| First local load | Local surface render | Controller loads shell: `sync` → `getWorkspaces`, `getCapabilities`, page RPC | Shell/page ready; Sync enabled/idle; titlebar busy false | `sync` or shell failure → error view with Retry; page fetch failure cached as page error |
| Sync after new sessions | Click **Sync** / header button | `ensureLoaded(true)` refresh: `sync`, re-fetch workspaces/capabilities/page; button disabled/loading; titlebar busy true; page shows refreshing bar | Updated data; cache current page updated | Failure shows shell error/retry or page error; previous capabilities retained if probe fails |
| Navigate pages | Sidebar item | If cached by `page|range|workspace`, immediate cached render (no RPC); else fetch page; Preferences `page` updated | Target page renders | Page error with Retry; navigating back uses cache |
| Change range/workspace | Header segmented/select | Clears page cache, updates filter, reloads shell/page with wire filter; test expects no empty keys or `harness` in wire filter | Filter summary and data update; `page` preference not changed | Workspace filter not persisted |
| Retry after error | Error view **Retry** | `ensureLoaded(true)` | Recovers | — |
| Missing optional services | Host lacks `Store`, `Dialog`, or `Toast` | Preferences omitted/fallback; Confirm/Prompt/Toast omitted | App works; actions skip confirm/toast | Inline status/error messages remain |
| Preferences restore | Saved `page` in Store and valid non-dashboard | `init.ts` calls `controller.setPage(savedPage)` before render; saved tab prefs restored in `createCoachApp` | Opens remembered page/tab | Invalid page/tab ignored → defaults |
| Editor change | User edits any of 7 editors | Editor `Changed` triggers `bump()`; Memo version includes editor versions | Re-render reflects text | — |
| `getCapabilities` probe fails | RPC rejects during shell load | Caught; previous capabilities retained; if no prior capabilities `llmAvailable` defaults true (`capabilities?.llm !== false`) | UI remains usable; LLM labels show available | Server capabilities still gate actual LLM RPC results |
| Secret/sensitive egress | Model-backed action in server plugin | `generateCoachText` redacts prompt centrally; tool egress redacts JSON (page 22) | Redacted `[REDACTED…]` markers | Best-effort only |
| Skinny/sparse page payload | Missing arrays/fields | Page renderers tolerate sparse data using `asArray`/`asFiniteNumber` etc. (mock sparse payload tests) | Empty/zero states render | — |
| Rapid actions/filter change | Async responses arrive out of order | Generation/sequence counters ignore stale page/action responses | Latest result shown | — |

### Not present (intentional host replacement)

| Removed / deferred surface | Current OpenCode-native implementation |
|---|---|
| Rust sidecar process / JSON-RPC over stdio | In-process TypeScript `CoachService` inside OpenCode server plugin; no child process or binary |
| Loopback HTTP server, `/status`, `/events` SSE, `POST /rpc` envelope over HTTP | Native OpenCode plugin RPC `Server.RpcAsync("ai-engineer-coach", method, input)` with `CoachRpc` schema validation; one `progress` plugin event emitted at setup |
| Build-required setup page + polling/reload | No build step; OpenCode loads TypeScript directly; plugin approval/reload via **Settings → Extensions → Plugins** |
| Bundled webview app (`app.js`/`styles.css`), CSP/theme CSS vars, webview API bridge shim, `localStorage` state key | Native `@opencode/ui` nodes rendered by OpenCode Desktop; state in component/ui state + OpenCode `Store` preferences (`ai-engineer-coach.preferences.v1`) |
| Canvas declaration / `createCanvas` / `joinSession` / app canvas URLs / deep link `?page=curiosity` | OpenCode Desktop panel/window/titlebar/command registrations in `gui/init.ts`; saved page preference instead of URL query |
| Node worker fork (`execPath: "node"`, `stdio`, IPC) and Node PATH/V8 format requirements | In-process parsing/analytics on OpenCode server's Node runtime (Node ≥ 22 per package engines) |
| LLM unavailable mode fixed `{host:'canvas', llm:false}` | Dynamic `{ host: "opencode", llm: boolean }` from server setup; GUI footer shows availability; pages degrade per action/RPC errors |
| Host-only stubs for export/budgets/rules | Real RPC handlers in server plugin: `exportShareCard`, `getSummaryExport`, `setTokenBudget`, `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `saveRule`, etc. |

## API and Data Dependencies

| OpenCode host API / plugin part / RPC | Trigger | Params | Returns / effect | Notes |
|---|---|---|---|---|
| `gui/plugin.toml` | OpenCode GUI plugin load | — | Manifest metadata + capabilities | `contract = "1.22"`, `entry = "init.ts"`, `capabilities = ["server-rpc", "windows"]` |
| `Plugin.defineWindow((ctx) => …)` | GUI plugin entry | ctx | Registrations | Loaded from `./gui-experimental` export |
| `ctx.AddPanel`, `ctx.AddWindow`, `ctx.AddTitlebarItem`, `ctx.AddCommand` | `init.ts` setup | specs above | Native surfaces | IDs/titles/dimensions detailed above |
| `ctx.GetService("Server"/"Layout"/"Windows"/"Sessions"/"System")` | `init.ts` setup | service name | host service | Required; optional Store/Dialog/Toast guarded |
| `Server.IsLocal()` | render/click | — | boolean | False → remote notice; no RPC/spawn |
| `Server.RpcAsync("ai-engineer-coach", method, input)` | GUI controller/actions | method, object | `{ ok, json?, error? }` | Client unwraps `json.output` if object has `output`; throws on `!ok` |
| `ctx.CreateSignal()` / `ctx.CreateEditor(initial)` / editor `.Changed.Connect` | `init.ts` setup | initial / callback | signal/editor | Drives native re-render/bump |
| `task.spawn(run)` | GUI actions/controller | async function | — | Fire-and-forget async work |
| `ctx.rpc.register(CoachRpc, handlers)` | Server setup | RPC contract + 50 handlers | registration with `events.emit` | Shared RPC id `ai-engineer-coach`; schemas from `src/rpc.ts` |
| `CoachRpc` | Server/GUI contract | 50 methods + `progress` event schema | typed RPC | Most outputs `object`/`anyObject`; `progress` requires phase/pct/detail |
| `CoachService.sync()` | RPC `sync` / controller initial/refresh | — | `{ sessions: number }` | Reads local OpenCode session sources; sets analyzer; reloads gated rules/metrics |
| `CoachService.getCapabilities()` | RPC `getCapabilities` | — | `{ host: "opencode", llm: boolean }` | `llm` from setup-time detection |
| `CoachService.getWorkspaces()/getStats/...` | Page RPCs / tools | validated filters/params | page data objects | Data shapes follow GUI `data-types.ts` / core analyzers |
| `CoachService.getSdlcToolAnalysis/getSdlcRepoScan` | Level Up page | filter / none | `{ mcpServers }` / `{ repos }` | Local MCP usage + repo scan; no remote GitHub integration |
| `CoachService` extension/catalog methods | Skill Finder/Learning/Rules/Context actions | validated inputs | action results | Explicit user actions only; no background network |
| Store preferences | `createPreferences` | key `ai-engineer-coach.preferences.v1` | persisted JSON object | page/contextTab/levelTab/outputTab |
| `createHostSystem` | `init.ts` setup | system/store/dialog/toast | AppSystem | Maps copy/open/preferences/dialog/toast with degradation |
| `CoachService.initialize()` | RPC `initialize` | — | `{ protocolVersion: 1, engineVersion: "in-process" }` | In-process engine marker |
| README install/dev | User/developer | — | Install commands | `opencode plugin add …` or `plugins` array; approve plugin; reload in Settings → Extensions → Plugins |

## Page Relationships

- **Native shell + pages:** all 13 page renderers (`gui/page-*.ts`) run inside this host; shell/navigation/filter behavior on page 20; page-specific content on pages 1–19 and 25.
- **Commands/settings/persistence:** titlebar, commands, Store preferences, settings/trust files, and trust UI on page 23; server slash commands and agent on page 21; tools on page 22.
- **RPC contract:** shared between server (`src/index.ts` handlers + `src/coach-service.ts`) and GUI (`gui/rpc.ts` + controllers/page actions); no HTTP transport.
- **Privacy boundary:** GUI declares no network/filesystem capabilities; local analysis and RPC use local server only; explicit model/catalog actions in server plugin; remote server blocked with notice.
- **Omitted features:** GitHub App Productivity/Issue Credits pages (pages 8–9) absent from navigation/RPC/UI; multi-harness selector/breakdowns absent; no What's New/settings page/build info/output channel yet; no sidecar/webview/canvas host.
- **Tests:** `gui-init.test.mjs` covers registration ids, titlebar/commands, remote notice, local load/cache/sync/busy, navigation/filter, rules/test/save, playground, share copy; `gui-host.test.ts` covers Store preferences + host adapter mappings/degradation; `gui-rpc.test.ts` covers envelope unwrap/error; `gui-shell-controller.test.ts` covers loading/caching/filter/error/refresh/invalidation; `gui-pages.test.mjs` covers every page/tab payload and actions; `gui-view-model.test.ts` covers reducers/default opening; `index.test.ts` covers server setup/handlers/capabilities; manual QA script `scripts/qa/coach_clickthrough.py` exercises the real Desktop window.

## Business Rules and Edge Cases

- **Single package, no sidecar:** package exports `.` server, `./rpc` contract, `./gui-experimental` manifest; all TypeScript loaded directly by OpenCode; requirements Node ≥ 22 + OpenCode Desktop contract `1.22`. No build step, no Rust binary, no fork/worker, no Node PATH calibration needed by plugin code.
- **Minimal GUI capabilities:** `server-rpc` and `windows` only; plugin approval lists these; no GUI `network` capability. Network LLM/catalog only in server plugin on explicit action; failures surface in UI and nothing retries in background.
- **Local-only data:** when `Server.IsLocal()` is false, no data RPC/spawn and remote notice only. No session data displayed from a remote server.
- **Default open behavior:** routed session → toggle `dashboard` panel; no routed session → open `dashboard-window`; `open-window` always opens window; titlebar busy only when local and shell/page loading/refreshing.
- **Loading/cache semantics:** shell sync happens on initial load; page reports cached by `page|range|workspaceId`; navigating back avoids RPC; filter changes clear all page cache and reload current page; **Sync** refreshes shell + current page and invalidates stale generation; errors are cached per page with Retry; previous capabilities retained when later probe fails; failed probe does not hide LLM UI by default (`llm !== false`).
- **Date filter wire:** range computes `fromDate` from local date (not UTC) as today − (days−1); `all` omits `fromDate`; `workspaceId` trimmed/omitted if empty; never sends `harness`/`toDate` unless set; RPC validation rejects invalid calendar dates/page sizes.
- **State robustness:** page renderers tolerate sparse/missing payloads (`asArray`/`asFiniteNumber`/defaults); async actions use sequence/generation counters to avoid stale updates; optional host services degrade without crashing; remote notice avoids editor/controller mutations.
- **Secret/privacy handling:** server LLM prompts pass through `redactSecrets` in `generateCoachText`; tool egress redacts JSON (page 22); timeline tool masks names; GUI `openExternal` allows only https URLs without credentials/control chars; read-only OpenCode session access; no telemetry/background network; local writes limited to documented settings/trust/rules/Downloads/catalog paths (page 23).
- **No host-only stubs:** shared host behavior includes real server implementations for summary export payload (`getSummaryExport`), share PNG (`exportShareCard`), token budget (`setTokenBudget`), rules trust actions, SDLC local tool/repo scans; no canvas-style stub shapes.
- **No webview/canvas remnants:** no loopback port/SSE/bridge shim/localStorage state/CSP/theme CSS/setup card; no `createCanvas`/`joinSession`; no deep-link `?page=` routing (page preference instead). Do not reintroduce these when recreating.
- **Limitations/deferred:** no settings page or model-choice UI; no What's New/release notes/build info/output/log channel/export summary folder command; no cross-window filter state synchronization guarantee beyond shared Store preferences; live side-panel session path, filter interactions, rule trust clicks, catalog install, plugin approval dialog, and live chat tools remain on the manual QA checklist; remaining PRD parity gaps are tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`.
- **Uncertainties / host-owned behavior:** exact OpenCode Desktop keybinding/shortcut presentation for `/coach` and command palette; physical location/format of `Store` data is host-owned; behavior of optional host services in specific Desktop builds beyond graceful degradation; plugin reload behavior for edited source depends on OpenCode (README notes the running server may keep the previously loaded module until restarted).

## Recreation Checklist

- [ ] Create a single TypeScript plugin package with `package.json` exports: `.` → server entry, `./rpc` → shared RPC contract, `./gui-experimental` → `gui/plugin.toml`; no build step/sidecar/webview/canvas/loopback server.
- [ ] Provide `plugin.toml` with id `ai-engineer-coach`, name `AI Engineer Coach`, version `0.1.0`, `contract = "1.22"`, `entry = "init.ts"`, description, and `capabilities = ["server-rpc", "windows"]`.
- [ ] Server `Plugin.define({ id: "ai-engineer-coach", setup(ctx) })`: create `CoachService`, detect LLM availability and wire generator, register tools (`coach` namespace, 12), agent (`coach` with exact prompt), commands (`coach-summary`, `coach-improve`, `coach-flow`) in independent `try/catch` blocks, register `CoachRpc` handlers (50 methods), emit `progress { phase: 5, pct: 100, detail: "Coach ready" }`.
- [ ] Define `CoachRpc` via `Rpc.define({ id: "ai-engineer-coach", methods, events: { progress } })`; validate filter/session/curiosity params in service; implement real handlers for data pages, tools/LLM actions, rules/trust, budget, exports, SDLC.
- [ ] GUI `plugin.defineWindow`: acquire required services `Server`, `Layout`, `Windows`, `Sessions`, `System`; optionally obtain `Store`, `Dialog`, `Toast` with error-catching access; build `createHostSystem` adapter; create signal/editors/app/controller; restore valid saved page preference.
- [ ] Register native surfaces with exact ids/titles: `AddPanel` `dashboard`/`Coach`; `AddWindow` `dashboard-window`/`AI Engineer Coach` 1200×820 min 720×480; `AddTitlebarItem` `coach` always-in-titlebar label `Coach` title `AI Engineer Coach` icon `graduation-cap` busy local&&coachBusy; `AddCommand` `open` (`AI Engineer Coach: Open dashboard`, slash `coach`) and `open-window` (`AI Engineer Coach: Open dashboard window`).
- [ ] Implement default open routing: routed session → `Layout.TogglePanel("dashboard")`; no session → `Windows.Open("dashboard-window")`; `open-window` always window.
- [ ] Implement remote guard: when `!Server.IsLocal()`, render only the native notice `AI Engineer Coach analyzes local OpenCode data only.` with no RPC/spawn/editor work and titlebar busy false.
- [ ] Implement RPC client over `Server.RpcAsync("ai-engineer-coach", method, input)` with `{ ok, json, error }` handling and `json.output` unwrap; shell controller sync-first loading, workspace/capabilities/page parallel load, page+filter cache, filter reset, Sync refresh, generation/sequence stale-response guards, error/retry/refreshing/loading states.
- [ ] Implement native shell header (title, filter summary, workspace select, range segmented 7d/30d/90d/all, Sync button) and 13-page sidebar groups/ids/icons; footer status line with LLM availability and workspace count; shared native components.
- [ ] Implement preferences via Store key `ai-engineer-coach.preferences.v1`, preserving unrelated keys, fallback/degradation, persisting only `page`/`contextTab`/`levelTab`/`outputTab`.
- [ ] Keep privacy/security: local-only data, no GUI network/process/filesystem capabilities, explicit server-side model/catalog actions only, central prompt redaction, HTTPS-only external URL validation, read-only session access, no telemetry.
- [ ] Do not add sidecar/Rust/stdio JSON-RPC, webview bundle/bridge/localStorage, canvas declaration/HTTP/SSE/setup card, or host stubs; keep real server implementations.
- [ ] Verify with GUI tests (`gui-init`, `gui-host`, `gui-rpc`, `gui-shell-controller`, `gui-view-model`, `gui-pages`, `gui-format`, `gui-native-visuals`), server tests (`index`, `coach-service`, `tooling`, `llm`), typecheck, and the real Desktop click-through QA when available.
