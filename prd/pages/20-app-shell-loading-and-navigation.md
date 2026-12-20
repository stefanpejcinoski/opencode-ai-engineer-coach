# 20. App Shell, Loading, and Navigation

> **Section:** Shell for all pages
> **Route key / registration:** Native OpenCode Desktop GUI plugin `ai-engineer-coach` (`contract = "1.22"`, `entry = "init.ts"`, capabilities `server-rpc`, `windows`); panel id `dashboard` (title `Coach`); window id `dashboard-window`; titlebar item id `coach`; commands `open` (slash `/coach`) and `open-window`; RPC id `ai-engineer-coach`
> **Source files:** `packages/opencode-plugin/gui/plugin.toml`, `gui/init.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/host.ts`, `gui/host-types.ts`, `gui/rpc.ts`, `gui/components.ts`, `gui/format.ts`, `gui/data-types.ts`, `gui/view-model.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts`
> **Host availability:** Local OpenCode Desktop only. When `Server.IsLocal()` is false the surface renders a static remote notice and makes no RPC calls.

## Overview
The app shell is the native OpenCode Desktop UI for AI Engineer Coach. It provides:
- plugin registration (session side-panel tab, detached window, titlebar button, commands),
- a shell controller that syncs local OpenCode session data and loads page reports with per-page/filter caching,
- a compact header with the plugin title, active filter summary, Workspace selector, Date Range segmented control, and Sync button,
- a left sidebar listing all 13 pages grouped into Observe / Measure / Improve / Lab,
- page-body loading, error, and refreshing states with Retry,
- a footer line stating local-only analytics + LLM availability + workspace count.

There is no multi-phase loading screen, progress/telemetry UI, sidebar badges, build footer, activity-bar view, deep links, or persisted filter state in the current implementation.

## Entry, Windows, and Commands (`gui/init.ts`, `gui/plugin.toml`)
- `plugin.defineWindow((ctx) => ...)` registers the GUI.
- Services obtained: required `Server`, `Layout`, `Windows`, `Sessions`, `System`; optional `Store`, `Dialog`, `Toast` via `optionalService` (try/catch returns undefined).
- Host adapters via `createHostSystem` (`gui/host.ts`).
- Seven editors are created: `ruleSearch`, `ruleSource`, `ruleNl`, `playgroundExpr`, `playgroundNl`, `explorerSearch`, `tokenBudget`; each `Changed` event calls `bump()`.
- Controller created with `{ server: Server, isLocal: () => Server.IsLocal(), spawn: task.spawn, onChange: bump }`; app created with the controller, editors, spawn, `rpcClient(Server)`, onChange, host system.
- Saved page restore: reads preference `page` (default `"dashboard"`); if `isCoachPage(savedPage)` and not `"dashboard"`, calls `controller.setPage(savedPage)` before first render.
- **Registration:**
  - Panel: `id: "dashboard"`, `title: "Coach"`, `render: (view) => renderSurface(view)`.
  - Window: `id: "dashboard-window"`, `title: "AI Engineer Coach"`, `width: 1200`, `height: 820`, `minWidth: 720`, `minHeight: 480`, same render surface.
  - Titlebar item: `id: "coach"`, `alwaysInTitlebar: true`; `show()` returns `{ label: "Coach", title: "AI Engineer Coach", icon: "graduation-cap", busy: Server.IsLocal() && coachBusy(controller.state()) }`; `run()` calls `openDefault()`.
  - Command `open`: title `AI Engineer Coach: Open dashboard`, `slash: { name: "coach" }`, runs `openDefault()`.
  - Command `open-window`: title `AI Engineer Coach: Open dashboard window`, runs `Windows.Open("dashboard-window")`.
- **`openDefault()`:** uses `defaultOpenTarget(Boolean(Sessions.Routed()))` (`gui/view-model.ts`): if a session is routed/open → `Layout.TogglePanel("dashboard")`; otherwise → `Windows.Open("dashboard-window")`.
- **`renderSurface(view)`:** if `!Server.IsLocal()` → `app.render(view, true)` (remote notice); else calls `controller.ensureLoaded()` then `app.render(view)`.

## Routes and Sidebar
`PAGE_DESCRIPTORS` (`gui/app-model.ts`), rendered in order with a group heading whenever the group changes:

| Group | Label | `id` | Icon |
|---|---|---|---|
| Observe | Dashboard | `dashboard` | `window-analytics` |
| Observe | Timeline | `timeline` | `clock` |
| Observe | Coding Moments | `moments` | `photo` |
| Measure | Output | `output` | `code` |
| Measure | Patterns | `patterns` | `grid-plus` |
| Measure | Curiosity | `curiosity` | `help` |
| Improve | Anti-Patterns | `anti-patterns` | `warning` |
| Improve | Rules | `rules` | `review` |
| Improve | Rule Playground | `playground` | `flask` |
| Improve | Data Explorer | `explorer` | `selector` |
| Improve | Skill Finder | `skills` | `post-skill` |
| Improve | Context Health | `context-health` | `shield` |
| Lab | Level Up | `level-up` | `graduation-cap` |

- All 13 pages are always listed; no feature-flag, LLM, or snapshot gating hides routes. `isCoachPage(value)` validates membership.
- Sidebar frame: column, width 188, minWidth 160, gap 2, pad 8, fill `bg-weak`, border `border-weak`, vertical scroll. Group headings: text size 10, semibold, color `text-weaker`, padding top 6/bottom 2.
- Nav button per page: key `nav-{id}`, text `label`, icon, `variant: active ? "primary" : "ghost"`, `pressed: active`, `size: "small"`, `w: "full"`, `onPress: () => actions.navigate(page.id)`.
- `normalizeRange(value)` returns `7d | 30d | 90d | all`, defaulting anything else to `30d`.

## Layout and Regions (Ready State)
```
ui.frame col, fill bg-base
├─ renderHeader(state, busy)
│  [ "AI Engineer Coach" ] [ filterSummary (grow, truncate) ]
│  when shell ready: [Workspace select] [segmented 7d | 30d | 90d | All]
│  [ Sync button (refresh icon) ]
├─ body:
│  shell idle/loading → loadingView("Loading dashboard")
│  shell error        → errorView(shell.error, retry)
│  shell ready        → ui.row (grow, stretch, minH 0)
│     ├─ renderSidebar(state)                 (width 188)
│     └─ ui.col grow, pad 16, gap 12, scrollY, minW 0
│        ├─ renderPageBody(state, pageState)
│        └─ footer text (size 11, text-weaker, pt 8)
```

- **Header frame:** row, gap 10, align center, wrap, pad 12, fill `surface-1`, border `border-weak`.
  - Title text: `AI Engineer Coach` (size 18, semibold, `text-strong`).
  - Filter summary text from `filterSummary(filter, workspaces, now)`: parts joined by ` · `: `RANGE_LABELS[range]` (`Last 7 days` / `Last 30 days` / `Last 90 days` / `All time`), `workspaceLabel` (`All workspaces` or workspace `name` matching id else id), and `from {fromDate}` when the wire filter has `fromDate`. Size 12, `text-weak`, grow 1, truncate.
  - When `state.shell.status === "ready"`: `Workspace` label + `ui.select({ key: "filter-workspace", label: "Workspace", value: filter.workspaceId ?? "", options: [{value:"",label:"All workspaces"}, ...workspace {value:id,label:name}], minW: 150, onChange: setWorkspace(value || undefined) })`; `ui.segmented({ key: "filter-range", label: "Date range", items: 7d/30d/90d/All, value: filter.range, showLabels: true, onChange: normalizeRange(value) })`.
  - `Sync` button: key `sync-button`, icon `refresh`, variant `primary`, `disabled: busy`, `loading: busy`, `onPress: actions.sync()`.
- **Footer**: ``Local analytics only · data stays on this machine · LLM features ${llmAvailable(state) ? "available" : "off"} · ${workspaces.length} workspaces``. `llmAvailable` is `capabilities?.llm !== false` (missing/failed capability probe keeps LLM marked available).
- **Remote view** (`renderRemote`): frame with heading `AI Engineer Coach` and centered text `AI Engineer Coach analyzes local OpenCode data only.` No controller load, no RPC, titlebar `busy` false.

## Controls and Fields
| Control | Key/Type | Behavior |
|---|---|---|
| Workspace select | `filter-workspace` `<select>` | Options from `shell.workspaces` (`WorkspaceInfo { id, name, recent? }`) plus `All workspaces`. Change → `actions.setWorkspace(value || undefined)` → filter change. |
| Date range segmented | `filter-range` | Items `7d`, `30d`, `90d`, `all`; change → `actions.setRange(normalizeRange(value))` → filter change. |
| `Sync` button | `sync-button` button | Disabled/loading while `coachBusy(state)` is true. Press → `actions.sync()` → `controller.ensureLoaded(true)`. |
| Sidebar nav button | `nav-{page.id}` | `actions.navigate(page.id)` (optional group arg only used by in-page links). Persists `page`; updates current page; loads page report if not cached. |
| `Retry` | `errorView` button | Page/shell error only. Calls `actions.retry()` → `controller.ensureLoaded(true)`. No automatic retry. |
| No retry loop | — | Failed shell stays `error`; redraws and normal `ensureLoaded()` do nothing until explicit Retry/Sync. |

Global filter change side effects (`actions.setRange` / `actions.setWorkspace`): resets Playground expression result and Data Explorer detail state, increments UI revision, calls controller filter change, notifies after. Controller clears page caches and fetches current page for the new key.

## State Model (`gui/app-model.ts`)
```ts
type RangeKey = "7d" | "30d" | "90d" | "all";
type PageId = "dashboard" | "timeline" | "moments" | "output" | "patterns" | "curiosity"
  | "anti-patterns" | "rules" | "playground" | "explorer" | "skills" | "context-health" | "level-up";
interface FilterState { range: RangeKey; workspaceId?: string }
interface WireFilter { fromDate?: string; toDate?: string; workspaceId?: string }
interface ShellState { status: "idle"|"loading"|"ready"|"error"; workspaces: WorkspaceInfo[]; capabilities?: HostCapabilities; error?: string; refreshing?: boolean }
interface PageState { status: "idle"|"loading"|"ready"|"error"; data?: unknown; error?: string; refreshing?: boolean }
interface CoachState { shell: ShellState; page: PageId; filter: FilterState; pages: Record<string, PageState> }
```
- Initial state: `shell.status = "idle"`, workspaces `[]`, page `"dashboard"`, filter `{ range: "30d" }`, pages `{}`.
- Cache keys: `filterKey = "{range}|{workspaceId ?? ""}"`; `pageCacheKey = "{page}|{filterKey}"`.
- `currentPageState(state)` returns cached page or `{ status: "idle" }`.
- `coachBusy(state)` = shell loading OR shell refreshing OR current page loading OR current page refreshing.
- `PageContext` passed to page renderers: `{ state, data, filter, capabilities: shell.capabilities ?? { host: "unknown", llm: true }, llm: llmAvailable(state), actions, editors, system, ui, nowMs }`.

## Wire Filter and Formatting
- `buildWireFilter(filter, nowMs)` (`gui/format.ts`): `fromDate = rangeFromDate(range, nowMs)` = `localDateString(nowMs - (days - 1) * 86_400_000)` with `RANGE_DAYS = { "7d": 7, "30d": 30, "90d": 90, all: 0 }` (omitted for `all`); `workspaceId = filter.workspaceId?.trim()` only when non-empty. `toDate` is never sent by the GUI.
- Filtered RPC calls use `{ filter: wire }`.
- `localDateString(ms)` formats local `YYYY-MM-DD`.
- `normalizeCapabilities(value)`: if non-object → undefined; else `{ host: typeof host === "string" ? host : "unknown", llm: value.llm !== false }`.
- `rpcClient` (`gui/rpc.ts`): calls `server.RpcAsync("ai-engineer-coach", method, input)`; `!res.ok` throws `Error(res.error ?? "Request failed")`; if `res.json` is a plain object with own `"output"` returns `.output`, else returns `res.json`.

## Controller Flow and RPC Calls (`gui/shell-controller.ts`)
### `ensureLoaded(force = false)`
- Returns immediately if `!isLocal()` or `shellInFlight`.
- **Non-force:** shell `idle` → `startShell("initial")`; shell `ready` and current page `idle` → `startPage(page, filter)`.
- **Force:** shell `idle` → `startShell("initial")`; shell `error` → `startShell("retry")`; shell `ready` and current page not `loading`/in-flight → `startShell("refresh")`; otherwise return.

### `startShell(mode)` — initial / retry / refresh
- `initial`: sets shell `{ status: "loading", error: undefined }` (no `onChange`).
- `retry`: clears `refreshing`, sets shell `loading`, calls `onChange`.
- `refresh`: increments `generation`; if current page cached ready, keeps data with `{ ...prev, refreshing: true }`, else `{ status: "loading", data: prev?.data }`; sets shell `{ status: "ready", refreshing: true, error: undefined }`; calls `onChange`.
- Async work:
  1. `rpc("sync", {})` (server re-parses local OpenCode session sources and rebuilds Analyzer/rules; returned `{ sessions }` ignored here).
  2. In parallel: `rpc("getWorkspaces", {})`, `rpc("getCapabilities", {})` (failure caught → `undefined`), and `fetchPage(currentPage, currentFilter, now)`.
  3. If `generation` changed during load: keep fresh workspaces/capabilities, clear refreshing, mark shell ready, and schedule `ensureLoaded()` for the new filter/page.
  4. Else store page outcome as `{ status: "ready", data }` or `{ status: "error", error }` under its cache key; mark shell ready with workspaces/capabilities; if current page still missing/idle schedule `ensureLoaded()`.
  5. Any thrown error (e.g. `sync` fails, `getWorkspaces` rejects) sets shell `{ status: "error", error }`.
  6. `finally`: `shellInFlight = false`, `onChange`, optional `ensureLoaded()`.

### `startPage(page, filter)`
- Returns if `!isLocal()` or same key already in flight. Sets cache entry `{ status: "loading" }`, spawns fetch, stores outcome if generation token still matches, deletes in-flight marker and calls `onChange` in `finally`.

### `fetchPage` RPC mapping
All calls use `rpcClient`; filtered pages send `{ filter: wire }`:
| Page | RPC(s) | Notes |
|---|---|---|
| `dashboard` | `getDashboardData` | Returns `DashboardData`. |
| `timeline` | `getTimelineData` | Returns `TimelineDataset`. |
| `moments` | `getImageGallery` | Returns `ImageGalleryData`. |
| `output` | `getOutputData` | Returns `OutputData`. |
| `patterns` | `getPatternsData` | Returns `PatternsData`. |
| `curiosity` | `getCuriosity` | Returns `CuriosityData`. |
| `anti-patterns` | `getAntiPatterns` | Returns `AntiPatternData`. |
| `rules` | `getRules {}`, `getRuleCoverage {filter}`, `getRuleTrust {}` in parallel | Coverage catches to `{ rules: [], workspaces: [], matrix: {} }`; trust catches to `{ pending: [], layers: [] }`; returns `{ rules, coverage, trust }`. |
| `playground` | `getFieldSchema {}`, `getFunctionCatalog {}`, `getMetricList {}` in parallel | Normalizes arrays into `{ fields, functions, metrics }`. |
| `explorer` | `getDataExplorerFields {filter}` | Normalizes array/object to `{ fields, requestCount?, sessionCount? }`. |
| `skills` | `getWorkflowOptimization` | Returns `WorkflowOptimizationData`. |
| `context-health` | `getContextHealth` | Returns `ContextHealthData`. |
| `level-up` | `getLevelUpData {filter}`, `getSdlcToolAnalysis {filter}`, `getSdlcRepoScan {}` in parallel | Tool analysis catches to `{ mcpServers: [] }`, repo scan to `{ repos: [] }`; merges arrays into Level Up data. |

### Other controller methods
- `setPage(page)`: no-op if same; commits `page`, `onChange`, `ensureLoaded()` (cached pages need no RPC).
- `setRange(range)` / `setWorkspace(workspaceId)`: `publishFilterChange`; no-op if unchanged; cleans filter (omits empty `workspaceId`); increments `generation`; clears **all** pages; `onChange`; `ensureLoaded()` (does **not** rerun `sync` or refresh workspaces/capabilities).
- `invalidatePage(page)`: removes cache entries whose key starts `{page}|`; commits, `onChange`, `ensureLoaded()`.
- `refresh()` = `ensureLoaded(true)`.

### Server RPC contract (`src/rpc.ts`, `src/index.ts`, `src/coach-service.ts`)
- `CoachRpc` defined with `id: "ai-engineer-coach"`; inputs are permissive objects (`anyInput`/`emptyInput`), outputs validated by schema where declared; `events.progress` schema `{ phase, pct, detail }`.
- Server `setup`: instantiates `CoachService`, probes LLM (`detectLlmAvailability`), sets generator if available, registers tools/agent/commands (errors logged), registers handlers for all contract methods, emits progress `{ phase: 5, pct: 100, detail: "Coach ready" }` once. The GUI does not subscribe to progress events.
- `sync()`: reads configured/found OpenCode sources via `parseOpenCodeSessions`, builds `Analyzer` with workspace map, reloads local rules, returns `{ sessions: count }`.
- `validateDateFilter`: accepts `{ filter: {...} }` or flat input; validates `fromDate`/`toDate` as real `YYYY-MM-DD`; accepts `workspaceId` (or legacy `workspace`) non-empty string; empty filter → `undefined`.
- `getCapabilities()` returns `{ host: "opencode", llm: llmAvailable }`.
- `getWorkspaces()` returns `analyzer.getWorkspaces()` mapped to `{ id, name, recent? }` (recent = top 5 by last activity, then alphabetical; server-side workspaces computed from sessions).

## States
| State | Condition | Rendering |
|---|---|---|
| Remote / non-local | `Server.IsLocal()` false | Static remote notice; no RPC/spawn; titlebar not busy. |
| Initial shell loading | first local render | Header (Sync disabled/loading) + `loadingView("Loading dashboard")`: indeterminate progress bar + `Loading…`. No `onChange` until work completes. |
| Shell error | sync/workspaces throw | Header + error text (`error` or `Request failed`) + `Retry`. Stays until explicit Retry/Sync. |
| Page loading | page cache `loading` | `loadingView("Loading {label}")`. |
| Page idle | no cache entry | `loadingView("{label}")`. |
| Page error | page fetch rejects | `errorView(page.error, retry)` with `Retry`. |
| Refreshing | Sync/force refresh while ready | Shell `refreshing: true`; current page gets `refreshing: true`; old content shown under indeterminate `Refreshing {label}` bar; Sync/titlebar busy. |
| Busy indicator | `coachBusy` | Sync button disabled + loading; titlebar `show().busy` true when local and busy. |
| Capability probe failure | `getCapabilities` rejects | `capabilities` remains previous/undefined; `llmAvailable` stays true; shell still ready if sync succeeds. |

## Persistence and Preferences
- `createHostSystem` (`gui/host.ts`) wraps optional OpenCode `Store` via `store.Value<Record<string, unknown>>("ai-engineer-coach.preferences.v1", {})` into `AppPreferences.get(name, fallback)` / `set(name, next)` (read-modify-write merge). If no Store, falls back to `system.Preferences` if the host provides it; otherwise preferences are absent.
- Persisted keys written by the app/init:
  - `page`: saved in `actions.navigate(page, group)`.
  - `contextTab` (validated against `["quality","management","cache","token-types"]`), `levelTab` (`["learning","achievements","sdlc","share"]`), `outputTab` (`["code","tokens","burndown"]`), read at app creation and written on tab actions.
- Page restore on startup reads `page`; valid non-dashboard page is applied with `controller.setPage` (no preference rewrite).
- **Not persisted:** global Workspace filter, Date Range, page caches, open rules/skills/pattern expanders, copy-state, on-demand action results; all live in the `createCoachApp` closure and reset on plugin reload/restart.
- Dialog/Toast adapters: `Confirm` maps to `Dialog.ConfirmAsync({ title, body, confirmLabel })` (or system `Confirm`); `Prompt` maps to `Dialog.PromptAsync({ title, body, placeholder })` returning `null` when cancelled (or system `Prompt`); `Toast` maps `success`/`error`/other to `Toast.Success`/`Error`/`Info` (or system `Toast`). `CopyText` and `OpenExternal` forward to the host System service.

## Privacy, LLM, and Network Behavior
- Shell loads only local OpenCode data through the local server (`Server.IsLocal()` gating); no telemetry and no hidden background network calls. `sync` reads local session sources; RPC calls go to the local in-process server.
- `openExternal` action (`gui/app.ts`) validates target: must start `https://`, no whitespace before host, no control characters `\u0000-\u001f`, authority must exist and contain no `@` (credentials); otherwise silently ignored.
- Shell itself makes no LLM or network calls. Network/model access occurs only from explicit page actions (e.g. Skill Finder catalog discover/install, Learning quiz/resources, Rules NL/explain, Context Health review).
- LLM availability display only: footer says `LLM features available` or `off` from `getCapabilities`; all pages remain navigable regardless (`llm: false` does not hide routes or controls in this shell).
- No prompt or session text is rendered by the shell; data passes to page renderers as defensive `unknown` payloads with `asData`/`asArray` guards.

## Current Limitations / Deferred (NOT part of current version)
- **Not implemented:** multi-phase loading screen with phase/%/detail/ETA/found counters, worker telemetry/heap/throughput, activity table, details drawer, skipped-history banner, global progress event consumption, sidebar badges (sessions/findings/output/skills), build/version footer, active-page/tabs/filters persistence beyond the keys above, deep links (`?page=`, timeline hash/nav hints), workspace "Current/All" toggle + searchable combobox (recent/alphabetical/100 cap), harness filter/selector, arbitrary date picker/to-date, per-page local range bars, refresh/reload/output commands, What's New/release notes, output channel, model selection/settings page, plugin settings window, sidebar activity view, activity tracking, alternate embedded HTTP+SSE host, external-app integrations, LLM gating/hiding of Skill Finder or Level Up, feature-flag Burndown gating.
- Sidebar lists all pages unconditionally and has no collapse/pinned state; no "current workspace" auto-selection exists (only global workspace dropdown).
- `gui/controller.ts` and `gui/dashboard-view.ts` are legacy/standalone helpers not wired into `init.ts`/`app.ts` (only `gui/native-visuals.ts` is used by Output charts).
- Remaining upstream parity gaps are tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md` and are not current requirements.

## Page Relationships
- Every page is rendered by `renderPageBody` into the content column and receives `PageContext` with the global `filter` (except pages whose RPCs ignore it, e.g. rules list, playground catalogs, SDLC repo scan).
- Navigation state, filter state, page cache, and shell errors are shared across pages through one `CoachController`.
- Page invalidation (`invalidatePage(page)`) is used after mutations (save rule, token budget, catalog updates, etc.) so the next visit refetches.
- Titlebar busy state mirrors `coachBusy` (shell or current page loading/refreshing).

## Recreation Checklist and File Map
- [ ] `plugin.toml` with id `ai-engineer-coach`, contract `1.22`, entry `init.ts`, capabilities `server-rpc`, `windows`.
- [ ] `init.ts`: obtain services + optional Store/Dialog/Toast; build host system; create 7 editors with `Changed` bump; create controller/app; restore valid saved `page`; register panel `dashboard` (`Coach`), window `dashboard-window` (1200×820, min 720×480), titlebar item `coach` (icon `graduation-cap`, busy), commands `open` (`/coach`) and `open-window`; open session side panel when `Sessions.Routed()` else window; remote non-local notice with zero RPC.
- [ ] `app-model.ts`: PageId list (13), PAGE_DESCRIPTORS with groups/icons, RangeKey, FilterState/WireFilter, initial state (`30d`, dashboard), cache key, busy, llmAvailable fallback, normalizeRange.
- [ ] `shell-controller.ts`: sync-first startShell; parallel getWorkspaces + getCapabilities(catch) + current page fetch; generation guard; per-page/filter cache; page switch lazy load; filter change clears cache and fetches current page without sync; force refresh; invalidation; error persistence with explicit Retry only.
- [ ] `rpc.ts` client: RPC id `ai-engineer-coach`, throw on `!ok` with `error`, unwrap `.output`.
- [ ] `gui/rpc.ts` server contract id/methods/events; `src/index.ts` handler wiring; `src/coach-service.ts` validateDateFilter + sync/getWorkspaces/getCapabilities.
- [ ] Header: title, filter summary (`range · workspace [· from date]`), Workspace select, 7d/30d/90d/All segmented, Sync busy button.
- [ ] Sidebar grouped descriptors, active primary button, `nav-{id}` keys, width 188.
- [ ] Page body loading/idle/error/refreshing (`Refreshing {label}` bar) and Retry → `ensureLoaded(true)`.
- [ ] Footer local-only/LLM/workspace count line.
- [ ] Host preferences Store key `ai-engineer-coach.preferences.v1`; persist/read `page`, `contextTab`, `levelTab`, `outputTab`.
- **File map:** `gui/plugin.toml`, `gui/init.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/host.ts`, `gui/host-types.ts`, `gui/rpc.ts`, `gui/view-model.ts` (`defaultOpenTarget`, dashboard reducer helpers), `gui/components.ts` (`loadingView`, `errorView`), `gui/format.ts`, `gui/data-types.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts`.
- **Tests:** `tests/gui-init.test.mjs` (registration, remote notice, load/sync/busy, navigation/cache/filter), `tests/gui-shell-controller.test.ts` (sync-first load, cache, filter clearing, errors/no auto-retry, refresh, invalidation, capability fallback, remote gating), `tests/gui-view-model.test.ts` (definition-driven state helpers), `tests/gui-host.test.ts` (host adapters/preferences), `tests/gui-pages.test.mjs` (sparse/error/retry shell rendering across pages).
