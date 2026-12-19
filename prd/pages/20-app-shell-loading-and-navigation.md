# 20. App Shell, Loading Screen and Navigation

> **Section:** Dashboard shell (all pages)
> **Route key / command / participant:** Webview root `#app`; panel view type `aiEngineerCoach`; activity-bar view `aiEngineerCoach.welcome`; deep-link query `?page=curiosity`; deep-link hash `#view=(day|week|range|families)&…`
> **Source files:** `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/panel-html.ts`, `src/webview/panel.ts`, `src/webview/panel-sidebar.ts`, `src/webview/panel-shared.ts`, `src/webview/panel-progress-throttle.ts`, `src/webview/loading-screen.ts`, `src/webview/loading-model.ts`, `src/webview/loading-markup.ts`, `src/webview/loading-activity-view.ts`, `src/webview/loading-grid-view.ts`, `src/webview/loading-grid-model.ts`, `src/webview/skipped-banner.ts`, `src/webview/build-info-footer.ts`, `src/webview/telemetry-strip.ts`, `src/webview/nav-hint.ts`, `src/webview/capabilities.ts`, `src/webview/shared.ts`, `src/webview/panel-cache.ts`, `src/webview/panel-catalog.ts`, `src/core/load-phases.ts`, `src/core/build-info.ts`, `src/core/display-path.ts`, `src/core/constants.ts`, `src/webview/styles-loading.css`, `src/webview/styles.css`
> **Host availability:** Full in the VS Code dashboard webview; the activity-bar view is VS Code-only; the canvas host serves the same shell with Skill Finder and Level Up omitted (`getDashboardShellHtml({ includeSkillFinder: false, includeLevelUp: false })`) and no activity-bar view.

## Overview

The app shell is the webview entry point for the whole dashboard. It renders the navigation sidebar, global Workspace and Harness filters, the build stamp, and the content host. On every fresh open or reload it first shows a full-screen loading experience driven by progress messages from the extension host (or the canvas host over SSE): a background tile field, a status card with a six-step progress bar and live counters, and an expandable details drawer with step timings, worker telemetry charts, and a per-folder activity table. Once the data is ready, a short ready summary is held for slow loads (a cache hit skips it) and then the requested page renders. Page changes are client-side via `[data-page]` links; all pages receive the same global `DateFilter` (`fromDate`, `toDate`, `workspaceId`, `harness` — only workspace and harness are set from the shell).

## Layout and Regions

### Dashboard shell (ready state)

```
+--------------------------------------------------------------+-----------------------------------------+
| #sidebar                                                     | #content (+ optional #skipped-banner    |
|  Observe                                                     |  inserted above it inside #content-col) |
|   [icon] Dashboard                 (active)                  |                                         |
|   ─      Timeline                  (badge-sessions)          |   Page rendered by active route         |
|   [icon] Coding Moments                                      |   (dashboard, timeline, output, …)      |
|  Measure                                                     |                                         |
|   [icon] Output                    (badge-output)            |                                         |
|   [icon] Burndown                  (only when FF on)         |                                         |
|   [icon] Patterns                                            |                                         |
|   ?      Curiosity                                           |                                         |
|  GitHub App (header + 2 items, hidden until snapshot ready)  |                                         |
|   [icon] Productivity              (badge-github-app)        |                                         |
|   [icon] Issue credits             (badge-github-app-issue-  |                                         |
|                                     credits)                 |                                         |
|  Improve                                                     |                                         |
|   ⚠ Anti-Patterns                  (badge-antipatterns)      |                                         |
|   [icon] Skill Finder              (llm-only, VS Code shell) |                                         |
|   [icon] Context Health                                      |                                         |
|   [icon] Level Up                  (llm-only, VS Code shell) |                                         |
|                                                              |                                         |
|  .sidebar-filters                                            |                                         |
|   Workspace                                                  |                                         |
|    [ Current ] [ All ]  (#ws-toggle)                         |                                         |
|    [ Search workspaces... ] (#ws-filter-input combobox)      |                                         |
|   Harness                                                    |                                         |
|    [ All Harnesses ▼ ] (#harness-filter)                     |                                         |
|                                                              |                                         |
|  footer#build-info (vX.Y.Z / commit · build time)            |                                         |
|  #build-info-status (hidden host notice slot)                |                                         |
+--------------------------------------------------------------+-----------------------------------------+
```

While loading, `#app` has class `loading-mode`: the sidebar is hidden (and out of the tab order) and `#content` shows the loading screen only.

### Loading screen

```
#content
└─ .loading-screen.load-index#load-index[data-state=loading|ready|error]
   ├─ #loading-tile-bg (.loading-tile-bg) → #loading-bg-grid (one tile per planned workspace; aria-hidden)
   ├─ .load-clearing (aria-hidden decorative animation layer)
   └─ .load-stage
      └─ section#loading-card.load-card[aria-labelledby=loading-phase-title]
         ├─ .load-head
         │  ├─ #loading-kicker ("✓ Building your activity index" / "Activity index ready" / "Loading stopped")
         │  ├─ h2#loading-phase-title (current phase name, CLI re-read title, ready title, or error title)
         │  └─ #loading-pct[role=progressbar][aria-valuenow] ("NN%")
         ├─ .load-progress
         │  ├─ ol#loading-stepper (6 segments, ids loading-step-0..5, fill loading-step-fill-N,
         │  │    hidden status loading-step-status-N, segment titles = LOAD_PHASES names)
         │  ├─ .load-now-line: #loading-phase-detail (now line) + #loading-time (elapsed · ETA)
         │  └─ p#loading-note (hidden unless phase 2 CLI-session re-read)
         ├─ #loading-found: label #loading-found-label ("Found so far"/"Found") + 5 stat cells
         │    (#loading-stat-sessions, -requests, -tools, -loc, -files)
         ├─ .load-foot: #loading-health chip + #loading-details-toggle ("Show details"/"Hide details")
         └─ #loading-details[hidden] (details drawer)
            ├─ .load-box (Steps): ul#loading-phase-list (rows loading-phase-row-0..5,
            │    time cells loading-phase-ms-0..5)
            │    + "Worker" header + #loading-telemetry (heap sparkline, throughput sparkline,
            │    4 tiles: Worker CPU, Process RSS, Session buffers, Skipped)
            └─ .load-box.load-activity
               ├─ "Activity" + filter buttons (.load-filter All/Slow/Skipped with counts
               │    loading-filter-count-all/slow/skipped, aria-pressed) + button#loading-copy
               ├─ #loading-copy-status (visually hidden aria-live=polite)
               └─ table.load-table: columns Elapsed | Folder | Sessions | Took | Status;
                    tbody#loading-activity; p#loading-activity-empty
```

### Exact error pages (replace the whole webview HTML)

- **No logs found** and **load error** use `getErrorHtml(message)` from `panel-html.ts`: a dark centered page (`#0d1117` background, `#e6edf3` text) with `<h2>Error</h2>` (`#f85149` red) and the escaped message paragraph, max width 500 px.
- **Page render error boundary** (any page renderer throws/rejects): replaces `#content` with `.error-boundary` reading “⚠️ Failed to render {PageName}”, the error message, and the hint “Try reloading the dashboard (Ctrl+Shift+P → "AI Engineer Coach: Reload Data")”.
- **Unknown route**: `#content` shows `<p>Unknown page</p>`.

### Activity-bar sidebar view (VS Code only)

```
AI Engineer Coach
┌─ .sidebar-card ───────────────────────────┐
│ DETECTED HARNESSES                         │
│ Claude · Codex · Local Agent · OpenCode    │   (sorted unique harness names joined by " · ")
│ Last synced 12/19/2026, 5:21:00 PM         │   (toLocaleString of savedAt)
└────────────────────────────────────────────┘
[ Explore AI Insights ]         primary button
[ Sync Sessions ]               secondary button
v0.1.0 · abc1234 · main · built 2026-10-31 11:15 UTC   (#build-info, tooltip = multi-line build tooltip)
What's new                      link-style button
```

When no stats file exists the card shows “No data yet — sync your sessions to get started.”

## Controls and Fields

### Navigation sidebar items (`dashboard-shell.ts`)

| Group | Label | `data-page` | Icon | Visibility condition | Badge element |
|---|---|---|---|---|---|
| Observe | Dashboard | `dashboard` | bar-chart SVG | Always; `class="active"` in static HTML | — |
| Observe | Timeline | `timeline` | `─` glyph | Always | `#badge-sessions` |
| Observe | Coding Moments | `image-gallery` | picture SVG | Always | — |
| Measure | Output | `output` | trend-line SVG | Always | `#badge-output` |
| Measure | Burndown | `burndown` | line SVG | Only rendered when `FF_TOKEN_REPORTING_ENABLED` is true (currently `false` in `src/core/constants.ts`) | `#badge-burndown` (no code sets it) |
| Measure | Patterns | `patterns` | 4-square grid SVG | Always | — |
| Measure | Curiosity | `curiosity` | `?` text glyph (`aria-hidden="true"`) | Always | — |
| Measure → GitHub App (group header) | GitHub App | — | — | `li.nav-group-header.github-app-nav-item[hidden]` until GitHub App snapshot `status !== 'absent'` | — |
| GitHub App | Productivity | `github-app` | circle-plus SVG | `li.github-app-nav-item` shown only when snapshot `status !== 'absent'` | `#badge-github-app` |
| GitHub App | Issue credits | `github-app-issue-credits` | dollar-circle SVG | Same as Productivity (uses its own snapshot for badge) | `#badge-github-app-issue-credits` |
| Improve | Anti-Patterns | `anti-patterns` | `⚠` glyph | Always | `#badge-antipatterns` |
| Improve | Skill Finder | `skills` | 3-node network SVG | Rendered when `includeSkillFinder !== false` (VS Code shell only); `<li class="llm-only">`, hidden by CSS when root has `.llm-unavailable` | `#badge-skills` |
| Improve | Context Health | `config-health` | hexagon-plus SVG | Always | — |
| Improve | Level Up | `level-up` | star SVG | Rendered when `includeLevelUp !== false` (VS Code shell only); `<li class="llm-only">` | — |

Routes without a sidebar link: `rule-editor`, `data-explorer`, `rule-playground` (reachable from in-page `[data-page]` links only).

### Global sidebar filters (`dashboard-shell.ts` + `app.ts`)

| Field | Type | Options / Default | Behavior |
|---|---|---|---|
| Workspace toggle `#ws-toggle` | Two buttons `.ws-toggle-btn` | `data-ws="current"` label “Current”; `data-ws="all"` label “All”. Static HTML marks Current active; after workspaces load, `updateToggleState` marks Current active only if `currentFilter.workspaceId === matchedWorkspaceId`, All active when no workspace filter is set | Clicking Current selects the workspace matched to the VS Code workspace name (`matchedWorkspaceId`); if none matched, clears selection. Clicking All clears the workspace filter |
| Workspace combobox input `#ws-filter-input` | Text input + `#ws-filter-list` dropdown; hidden `#ws-filter` | Placeholder “Search workspaces...”, `autocomplete="off"`. Default empty = All Workspaces | Focus/input opens dropdown; list is filtered by selected harness (`ws.harnesses?.includes(harness)`) then case-insensitive substring on name; renders max 100 items; with no query shows “Recent” header + recent items then “All Workspaces” header + the rest; with a query highlights the matched substring in `<mark>`; shows a disabled footer row “{N-100} more — keep typing to narrow” when >100 match; first row is always “All Workspaces” (`data-value=""`) |
| Harness select `#harness-filter` | `<select>` | First option “All Harnesses” (`value=""`); populated at `dataReady` from `getHarnesses` (native DOM append, one option per harness). Default all | Changing harness updates `currentFilter.harness`, resets the workspace selection to All Workspaces if the selected workspace does not list that harness, re-renders the current page and refreshes badges |

### Loading status card fields (`loading-markup.ts`, `loading-screen.ts`)

| Field / id | Content | Formatting / limits |
|---|---|---|
| `#loading-kicker-text` | “Building your activity index” / “Activity index ready” (ready) / “Loading stopped” (phase < 0) | Static strings |
| `#loading-phase-title` | Current `LOAD_PHASES[phase]`; during phase 2 CLI re-read “Re-reading Copilot CLI and App sessions”; on error “Could not load your sessions”; on ready “{N} sessions indexed in {S}s” when `totals.sessions` is truthy else “Activity index ready in {S}s” | Seconds = `(readyAt - startedAt)/1000` with 1 decimal; session count localized en-US via `plural` |
| `#loading-pct` / `#loading-pct-value` | Overall percentage, 0–100 | `role="progressbar"`, `aria-valuemin=0`, `aria-valuemax=100`, `aria-valuenow` updated; forward-only monotic clamp (`Math.round`, finite check → 0) |
| Six-step bar (`#loading-step-0..5`) | Labels: Discover, Cache, Parse logs, Other tools, Analyze, Ready (tooltip = full `LOAD_PHASES` names) | Each `li` has `data-state` `pending|active|done`; fill width = step fraction ×100%; visually hidden status text “{LOAD_PHASES[i]}: done / in progress, N% / not started”. `stepFractions`: earlier steps 1, active step = `phaseFraction(phase, pct)` (Ready step becomes 1 when pct ≥ 100), later steps 0 |
| `#loading-phase-detail` | Default “Preparing parser and workspace inventory.”; then progress `detail` string, or “Working through your session history.” when empty; during phase 2 with an item: “Workspace {index} of {total} · ” + bold folder name, or “Session {index} of {total} · ” + bold folder for `cli-session`; on ready “Opening your dashboard…” | Index/total `toLocaleString('en-US')`; folder name only on card (full display path in tooltip `title`) |
| `#loading-time` | `{elapsed} elapsed` once elapsed ≥ 1000 ms, plus ` · {time left}` once ETA exists and remaining > 0.5 s. Empty when ready or error | Elapsed `"{n}s"` (<60 s) or `"{m}m {ss}s"`; ETA “about N s left” (<10 s: nearest integer ≥1; 10–59 s: rounded up to nearest 5 ≥10; ≥60 s: “about N min left”) |
| `#loading-note` | “Cached sessions are loaded. Copilot CLI and App sessions are read again on every open.” | Shown only while phase 2 and current item kind is `cli-session` |
| `#loading-found-label` | “Found so far” while loading; “Found” when ready | — |
| `#loading-stat-sessions` / `-requests` / `-tools` / `-loc` / `-files` | Found-so-far sessions, prompts, tool calls, lines written, files touched | Show `—` until a progress message reports a number ≥ 0; reported 0 shows “0”; compact formatting: ≥1,000,000 → `1.2M`; ≥10,000 → `47K`; else `toLocaleString('en-US')` |
| `#loading-health` chip | Hidden until telemetry arrives. Text: `{label} · {used} of {limit} heap · {N} file(s) skipped` — labels “Healthy” (<65 %), “Memory high” (≥65 %), “Memory critical” (≥85 %); `data-level=ok|warn|crit` | Memory `fmtMem`: ≥1024 MB → GB (1 decimal, or 0 decimals if ≥10240 MB); else rounded MB |
| `#loading-details-toggle` | “Show details” / “Hide details” | `aria-expanded`, `aria-controls="loading-details"`; state persisted in webview state key `loadingDetailsOpen` |

### Details drawer fields (`loading-markup.ts`, `telemetry-strip.ts`, `loading-activity-view.ts`)

| Region | Field | Content / format |
|---|---|---|
| Steps | Row `#loading-phase-row-0..5` | Icon `✓` done / `●` active / `○` pending; label `LOAD_PHASES[i]`; duration `#loading-phase-ms-i`: “{n} ms” (<1 s) or “{s.s}s”, `—` if not reached or if final step ended with 0 ms while done; deterministic per-phase timestamps from `createPhaseTimer`; running phase updates every 1 s tick while drawer open |
| Worker | Heap sparkline (`#tg-heap-line`) | 240×34 SVG polyline; samples at most one per 500 ms, keeps 120 samples (~1 min); scaled to heap limit (or peak if limit ≤ 0); stroke color by pressure: blue default, amber ≥65 %, red ≥85 %; header value `#tg-mem-used` “of #tg-mem-limit cap” |
| Worker | Throughput sparkline (`#tg-rate-line`) | Per-second finished-item counts in 1 s buckets, max 60 buckets; value `#tg-rate` “{rate} {unit}/s” using recent 3 s average (1 decimal, or 0 decimals if ≥10); unit is `workspaces` normally, `sessions` during `cli-session` re-read (series restarts when unit switches after more than one completion); shows `—` when no rate |
| Worker | 4 tiles | “Worker CPU” `#tg-cpu-load` (rounded %, e.g. `80%`); “Process RSS” `#tg-rss` (`fmtMem`); “Session buffers” `#tg-buf` (`fmtMem`); “Skipped” `#tg-skipped` “{N} file(s)” or “{N} file(s) · {M} line(s)”; tile gets `tg-tile-warn` when skippedFiles > 0 |
| Activity header | Filter buttons `All`, `Slow`, `Skipped` | `data-filter=all|slow|skipped`, `aria-pressed`; counts appended as `" N"` when > 0; group `role="group" aria-label="Filter activity"` |
| Activity header | Button `#loading-copy` “Copy diagnostics” | Writes plain-text diagnostics to clipboard; on success label becomes “Copied”, on failure “Copy failed”; returns to “Copy diagnostics” after 1500 ms; also sets `#loading-copy-status` aria-live text “Diagnostics copied” / “Could not copy diagnostics” |
| Activity table | Columns: Elapsed (right, mono), Folder, Sessions (right), Took (right), Status | Row per finished workspace (`kind:workspace`) or CLI session (`kind:cli-session`), newest first; when filter = All and an item is currently reading, that “Reading” row is pinned first. Elapsed = time since load start (`formatElapsed`); Folder = dimmed directory prefix (`.load-path-dir`) + bold folder name (or whole display path if no folder suffix); cell `title` = full display path; Sessions = localized count or `—`; Took = duration or `—`; Status badge `Reading` / `Parsed` / `Slow` / `Skipped` (status set `data-status`); empty state text: “Folders appear here as they are read.” (All) or “No {filter} folders.” |
| Activity table limits | Max 200 finished rows in All; separate 200-row cap for flagged (slow + skipped) rows; each item keyed `kind:index/total` counted once even if resent | Slow = item took > 2000 ms (`SLOW_ITEM_MS`) |

## Data Displayed

- **Loading counters**: only progress telemetry fields present on a message update state; `sessions`, `requests`, `toolCalls`, `linesOfCode`, `filesEdited`. `imagesAnalyzed` is carried on progress messages/totals but is not in `STAT_FIELDS` (which lists sessions, requests, toolCalls, linesOfCode, filesEdited only) and is not rendered in the stat grid or copied diagnostics.
- **Copy diagnostics text format** (`buildDiagnostics`):
  ```
  AI Engineer Coach loading diagnostics
  Elapsed: {duration} · Progress: {pct}% · Step: {phase name | Ready | Stopped}
  {Workspace|Session} {index} of {total}            (only if an item exists)
  Phases: Discover {ms|—} · Cache … · Parse logs … · Other tools … · Analyze … · Ready …
          (running phase suffixed " (running)")
  Found: {sessions} sessions · {requests} prompts · {toolCalls} tool calls · {linesOfCode} lines written · {filesEdited} files touched   (— for unknown)
  Worker: heap {used} of {limit} (peak {peak}) · RSS {rss} · buffers {buf} · CPU {cpu}%[ · {rate} items/s]
  Skipped: {N} files · {M} lines
  Items finished: {done} · slow: {slow} · skipped: {skipped}
  Slow and skipped items:
    {status padded 7} {ms right 7}  {sessions} sessions  {display path}
  ```
  Never includes session content; paths are display paths (`~`-shortened, account names hidden as `…` upstream by `display-path.ts`).
- **Sidebar badges**:
  - `badge-sessions` = `getStats.totalSessions` (number).
  - `badge-antipatterns` = `getAntiPatterns.patterns.length`.
  - `badge-output` = `getCodeProduction.summary.totalAiLoc` formatted: ≥1,000,000 → `1.2M`; ≥1,000 → `1.2K` (<10,000 keeps 1 decimal) or `47K` (≥10,000, 0 decimals); else raw number.
  - Generic `setBadge` for numeric values > 9999 → `(n/1000).toFixed(1)k`; string values printed as-is. Badge shows by adding `.visible`; clearBadge empties text and removes `.visible`.
  - `badge-github-app` = `snapshot.metrics.delivery.totalProjectSessions` only when status `ready`; cleared otherwise.
  - `badge-github-app-issue-credits` = `snapshot.metrics.issues.length` only when status `ready`; cleared otherwise.
  - `badge-skills` set asynchronously by the Skill Finder page via `updateNavBadge('badge-skills', …)` (clusters/matches counts).
  - `badge-burndown` exists in markup (feature-flagged off) and is never populated.
- **Build footer**: line 1 `v{version}`; line 2 `{commit}[-dirty] · {YYYY-MM-DD HH:MM UTC}` (parts empty when missing, joined by ` · `); tooltip multi-line: `AI Engineer Coach {version}` / `Commit {commit}[ with uncommitted changes]` / `Branch {branch}` (if any) / `Built {time}` (if any). Unbundled placeholder: version `0.0.0`, commit `unknown`, no time → sidebar footer reads `v0.0.0 · unknown`.
- **Activity-bar sidebar build stamp**: `formatBuildDetails` one line (e.g. `v0.1.0 · abc1234-dirty · main · built 2026-10-31 11:15 UTC`) with `formatBuildTooltip` in `title`.
- **Skipped-history banner**: role `status`; text `Some history was skipped while parsing ({N} file(s)[, {M} line(s)]). Results may be incomplete.`; icon `⚠`; button “View details” calls RPC `showOutput`; button “×” with `aria-label="Dismiss"` removes it.

## Interactions

### Page load / invocation flow

1. User runs `aiEngineerCoach.open` (or the sidebar view exists; activation event) → extension `activate()` installs runtime hooks, creates output channel, loads rule/metric layers, registers chat/tools/whats-new.
2. `DashboardPanel.createOrShow` reuses an existing panel if open (`panel.reveal`; with `forceReload` also `reload(true)`), else creates a `vscode.window.createWebviewPanel('aiEngineerCoach', 'AI Engineer Coach', column, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [dist] })`. Column = active text editor's viewColumn or `ViewColumn.One`.
3. Constructor sets `webview.html = getDashboardHtml(...)`: CSP with nonce (`default-src 'none'`; styles from `webview.cspSource` with `'unsafe-inline'` for style attrs; `script-src 'nonce-…'`; images from cspSource, `data:`, `https://github.com`, `https://avatars.githubusercontent.com`; `require-trusted-types-for 'script'; trusted-types coach-html default`), stylesheet `dist/webview/styles.css`, shell from `getDashboardShellHtml()`, script `dist/webview/app.js`. Constructor registers `onDidReceiveMessage`, `vscode.lm.onDidChangeChatModels`, view-state debug logging, and starts `loadData(forceReload)` immediately.
4. `app.js` boots: feature-flag DOM cleanup removes the `burndown` nav item when `FF_TOKEN_REPORTING_ENABLED` is false; computes start page; mounts the build-info footer into `#sidebar`; calls `initMessageListener(...)` which attaches the message listener and posts `{ type: 'ready' }` in a microtask; calls `ensureLoadingUI()` to mount the loading screen immediately (so the screen is visible before any progress arrives).
5. Extension receives `ready`: marks `pageLoaded = true`; if an error page is pending, replaces HTML; else if `dataReady` already true, re-posts `dataReady` (with authoritative skipped counts); else if `lastProgress` exists, re-posts the latest progress (with carried totals). This supports a webview HTML reload while data is already loaded.
6. Cold load `loadData(true/false)` (throttled progress, 250 ms interval, structural messages immediate):
   - Phase 0: sends `{ phase: 0, detail: 'Discovering log directories', pct: 0 }`; `findLogsDirs()`; `hasExternalHarnessSources()`. If no dirs and no external harness sources → `showPage(getErrorHtml('No AI coding session logs found. Looked for VS Code, GitHub Copilot (CLI and Xcode), Claude Code, Codex, and OpenCode sessions.'))` and stops.
   - `parseAllLogsViaWorker(dirs, sendProgress)` emits phase 1–3 progress (cache check, parsing workspace folders, external harnesses; per-item progress, workspace plan/done, worker telemetry).
   - Phase 4: `{ phase: 4, detail: 'Building analyzer', pct: 90, sessions }`; builds `Analyzer`; `analyzer.warmUp(cb, fork)` reporting `{ phase: 4, detail, pct: 90 + pct/10, sessions }`; caches parse result/analyzer/analytics promise/totals in `panelCache`.
   - Phase 5: `{ phase: 5, detail: 'Ready', pct: 100, sessions }`; `publishReady()` updates sidebar stats (`saveSidebarStats({ harnesses: sorted unique session.harness, savedAt: Date.now() })`, refreshes activity-bar view), sets `dataReady = true`, posts `{ type: 'dataReady', currentWorkspace: vscode.workspace.name || '', skippedFiles, skippedLines }`, and replays any queued request messages that arrived before readiness.
   - Failure: logs `loadData-error`, clears `panelCache` if this analyzer was cached, and calls `showPage(getErrorHtml(error.message || 'Failed to load data'))`.
7. Webview `onDataReady(currentWorkspace, skipped)`:
   - Ignored if already ready. Sets `_dataIsReady = true`, cancels pending progress animation frame; adopts authoritative skipped counts (only overwrites when > 0; falls back to telemetry values).
   - `showLoadingReady()` returns 0 for fast loads (< 400 ms since mount) or error state, else marks ready state, stops clock, renders ready summary and returns `READY_HOLD_MS = 600` ms.
   - Immediately (does not wait for the hold): refreshes nav badges (`getStats`, `getAntiPatterns`, `getCodeProduction`), removes `loading-mode` from `#app` (sidebar becomes visible before charts draw), loads `getWorkspaces` (stores options; finds `matchedWorkspaceId` by case-insensitive `ws.name.includes(currentWorkspace)`; updates toggle), loads `getHarnesses` (if the `#harness-filter` element exists, resets its options to length 1 keeping “All Harnesses” and appends one `<option>` per harness via native DOM).
   - `Promise.allSettled([refreshGitHubAppSnapshot(), loadCapabilities(), holdDone])`: then if hold > 0 awaits `leaveLoadingScreen()` (adds `.is-leaving`, 180 ms fade; instant with reduced motion), `disposeLoadingScreen()`, `navigateTo(currentPage)`, adds `content-enter` class when hold > 0, and `maybeShowSkippedBanner()`.
8. **Cache-hit path** (`panelCache.analyzerInstance && panelCache.result`, e.g. panel reopened in same extension host): sends `{ phase: 4, detail: 'Computing analytics', pct: 90, ...totals }` (totals = cached parse totals + sessions count), awaits cached `analyticsReady`, sends `{ phase: 5, detail: 'Ready', pct: 100, ...totals }`, publishes `dataReady`. If this completes under 400 ms, webview shows no ready summary and goes straight to the page; if slower, the same 600 ms ready summary appears.
9. Reload (`aiEngineerCoach.reload` command or panel `reload(force)`): skipped while a load is running; watcher-triggered reloads within 10 s of a completed load are skipped unless `force`; with force, clears parse cache, catalog cache, and `panelCache`, resets state, reloads the webview HTML, and starts `loadData(true)`.

### Progress phase model (`LOAD_PHASES`, `phasePct`)

| Phase | Full name | Stepper label | Overall % band (`PHASE_STARTS` + `PHASE_WIDTHS`) | Typical detail / item messages |
|---|---|---|---|---|
| 0 | Discovering log directories | Discover | 0–2 % | panel sends `detail: 'Discovering log directories', pct: 0` |
| 1 | Checking cache | Cache | 2–10 % | cache load messages (e.g. “Loaded 520 cached sessions from disk”) |
| 2 | Parsing session logs | Parse logs | 10–75 % | workspace folders parse; card shows “Workspace N of T · folder”; on cached load CLI/App session re-read titled “Re-reading Copilot CLI and App sessions” with “Session N of T · folder” and note visible; `workspacePlan` / `workspaceDone` drive background tiles; telemetry snapshots; `item` updates the activity log |
| 3 | Scanning external harnesses | Other tools | 75–85 % | details such as “Waiting for Claude Code”; clears the last workspace item on the card |
| 4 | Preparing analytics | Analyze | 85–95 % | panel sends `Building analyzer` at 90 %, then warm-up callbacks mapped to `90 + pct/10`; cache-hit path sends `Computing analytics` at 90 % |
| 5 | Ready | Ready | 95–100 % | panel sends `detail: 'Ready', pct: 100` |
| −1 | (error) | — | — | canvas host failure: `{ phase: -1, pct: 0, detail: '<error>. Reload the canvas to retry.' }`; title “Could not load your sessions”, kicker “Loading stopped”, time blank, `data-state="error"` |

Progress throttling (`panel-progress-throttle.ts`): routine updates at most once per 250 ms (latest queued, not dropped); immediate send when phase changes, `workspacePlan` present, `workspaceDone` present, or `pct >= 100`; a queued update is flushed before the next immediate one. Panel keeps `lastProgress` merged with `pickProgressTotals` (sessions, linesOfCode, toolCalls, imagesAnalyzed, filesEdited, requests) so a replayed message or late-connecting webview retains found-so-far totals.

### Scenario table — loading screen

| Scenario | Trigger | Behavior | Success | Failure |
|---|---|---|---|---|
| First open, slow load | Panel loads data > 400 ms | Loading screen stays until `dataReady`, then shows ready summary for 600 ms, fades 180 ms, opens start page | Page renders with `.content-enter` fade; skipped banner if needed | Error page via `getErrorHtml` (waits for webview `ready` message or 10 s timeout before replacing HTML) |
| Cache hit / fast load | `dataReady` within < 400 ms of loading screen mount | `showLoadingReady()` returns 0; no ready summary; loading screen disposed and page rendered immediately; no `content-enter` class | Page opens directly | — |
| Page clicked during loading or ready hold | User clicks any `[data-page]` link | `navigateTo(page)` updates `currentPage` and normalizes; `renderPage` sees `!_dataIsReady || isLoadingScreenMounted()` and only keeps loading screen mounted | When load/hold finishes, the last-selected page renders once | — |
| Late/stale progress | Progress message arrives after `dataReady` or out of order | After `dataReady`, `handleProgress` returns immediately. Before, forward-only progress keeps phase/% from moving backward; late lower messages still update detail text/totals but not %/step | Display remains monotonic | — |
| No logs | No log dirs and no external harness sources | Extension replaces webview with error page: “No AI coding session logs found. Looked for VS Code, GitHub Copilot (CLI and Xcode), Claude Code, Codex, and OpenCode sessions.” | — | Error page replaces loading screen only after webview posts `ready` (or 10 s) |
| Load error | Parser/analyzer throws | Extension clears panel cache if applicable and replaces webview with error page containing `error.message` (or “Failed to load data”) | — | Same ready-or-10 s gating |
| Canvas load error | Canvas host parse/warm-up rejects | SSE progress `{ type:'progress', phase:-1, pct:0, detail:'<msg>. Reload the canvas to retry.' }`; no `dataReady` is ever sent; subsequent `/rpc` returns `{ error: '<message>' }` | — | Loading card shows error title/kicker; reload canvas to retry |
| Dismiss skipped banner | Banner “×” clicked | Banner element removed from DOM | — | Banner returns on next load if skippedFiles > 0 (only inserted once per webview lifetime; `maybeShowSkippedBanner` does nothing if `#skipped-banner` exists) |

### Scenario table — details drawer and controls

| Scenario | Trigger | Behavior | Success | Failure |
|---|---|---|---|---|
| Toggle details | Click `#loading-details-toggle` (or keyboard Enter/Space on focused button) | Flips `hidden` on `#loading-details`, toggles `details-open` on card, sets `aria-expanded` and label, saves `loadingDetailsOpen` to webview state, re-renders | Next mount (including HTML reload via `vscode.getState()`/canvas localStorage) restores open state | — |
| Filter activity | Click All/Slow/Skipped button | Sets `aria-pressed`, re-renders rows; counts shown in labels | Table filters; empty text “No slow folders.” etc | — |
| Copy diagnostics | Click “Copy diagnostics” | Uses `navigator.clipboard.writeText`; falls back to hidden readonly textarea + `document.execCommand('copy')` | Button “Copied” 1.5 s; live status “Diagnostics copied” | Button “Copy failed”; live status “Could not copy diagnostics” |
| Show output | Click “View details” in skipped banner | RPC `showOutput` → `aiEngineerCoach.showOutput` reveals the output channel (`show(true)`, preserveFocus) | Output channel opens | Sends `{ error }` if disposed/invalid |
| Workspace toggle | Click Current / All | Current: `setWsSelection(matchedWorkspaceId, ws.name)` if matched, else clears; All: clears selection | `currentFilter.workspaceId` updated; current page re-rendered; badges refreshed; toggle active state updated | If no matched workspace and no id, falls back to clearing |
| Pick workspace | Click combobox item (not pointer-events:none) | Sets hidden input value = id, input text = name (or empty for All Workspaces), closes dropdown, re-renders page/badges | Selected item gets `.selected` class on next open | Clicking elsewhere closes dropdown and restores display text to current selection |
| Search workspaces | Type / focus input | Renders filtered list scoped to harness; highlights query matches | — | Empty result shows only “All Workspaces” row |
| Keyboard combobox | Escape | Closes dropdown and blurs input | — | No arrow-key navigation implemented |
| Harness change | Change select | Updates `currentFilter.harness`; resets workspace selection if incompatible; re-renders page; refreshes badges | Workspace list next open is harness-scoped | — |
| Navigate (nav link or in-page link) | Click element with `[data-page]` (delegated on document) | `preventDefault`; if link has `data-nav-hint`, `setNavHint(hint)` for next page; `navigateTo(page)` | Active link class `.active`; body class `github-app-view` toggled for GitHub App pages; Timeline hash cleared when leaving timeline; page renderer runs under error boundary | Unknown page shows “Unknown page”; renderer error shows error boundary |
| GitHub App snapshot absent | Snapshot status `absent`/`unavailable` | GitHub App nav items stay hidden; if currently on `github-app` or `github-app-issue-credits`, redirect to `dashboard`; badge cleared | — | — |
| Copilot model unavailable | `getCapabilities` reports `llm:false` (or host pushes capability change) | Root gets `.llm-unavailable`; `.llm-only` controls/nav hidden; navigation to `skills` or `level-up` redirects to `dashboard`; `llm-fallback` controls shown disabled with note (VS Code: “Sign in to GitHub Copilot in VS Code to use this.”; canvas: “Open in VS Code with the local Copilot agent to use this.”) | Capability change updates CSS class in place without rebuilding page | Probe failure keeps default full capabilities `{ host:'vscode', llm:true }` |

## API and Data Dependencies

| Host RPC / VS Code API / analyzer method / HTTP route | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `vscode.window.createWebviewPanel` / `registerWebviewViewProvider('aiEngineerCoach.welcome')` | Open command / activation | viewType `aiEngineerCoach`; view id `aiEngineerCoach.welcome` | Webview panel / sidebar view | Sidebar provider only acquired after rule/metric `ready` resolves |
| postMessage webview → host `{ type:'ready' }` | `initMessageListener` microtask | — | Replays `dataReady` or last progress | Handshake used by both VS Code and canvas bridge shim |
| postMessage host → webview `{ type:'progress', phase, detail?, pct, sessions?, linesOfCode?, toolCalls?, imagesAnalyzed?, filesEdited?, requests?, workspacePlan?, workspaceDone?, item?, telemetry? }` | Panel `sendProgress` throttled / canvas SSE `/events` | — | Updates loading UI | Telemetry shape `WorkerTelemetry { rssMB, heapUsedMB, heapLimitMB, fileBufMB, cpuPct, skippedFiles?, skippedLines? }` |
| postMessage host → webview `{ type:'dataReady', currentWorkspace, skippedFiles, skippedLines }` | After analytics / canvas ready | — | Ends loading; triggers page render | Authoritative skipped counts |
| postMessage host → webview `{ type:'capabilities', host:'vscode', llm }` | `vscode.lm.onDidChangeChatModels` and probe flip | — | Updates `.llm-unavailable` | Only pushed after initial probe (`sentLlm !== undefined`) and only on actual flip |
| RPC `getCapabilities` | `loadCapabilities()` once per `onDataReady` | none | `{ host:'vscode', llm }` or `{ host:'canvas', llm:false }` | Answered before readiness check; probe timeout `CAPABILITY_PROBE_TIMEOUT_MS = 3000`; serialized `probeChain`; webview default timeout 120 s (method not in `LLM_METHODS`) |
| RPC `getStats` | `refreshNavBadges(filter)` at dataReady and on filter change | `DateFilter` | `StatsResult` | Updates `badge-sessions` |
| RPC `getAntiPatterns` | Same | `DateFilter` | `AntiPatternData` | Updates `badge-antipatterns` |
| RPC `getCodeProduction` | Same | `DateFilter` | `{ summary: { totalAiLoc } }` | Updates `badge-output` |
| RPC `getWorkspaces` | `onDataReady` | none | `{ id, name, recent?, harnesses? }[]` | Populates combobox; matches `currentWorkspace` |
| RPC `getHarnesses` | `onDataReady` | none | `string[]` | Fills `#harness-filter` options (native DOM) |
| RPC `getGitHubAppMetrics` | `refreshGitHubAppSnapshot()` at dataReady | none | `GitHubAppSnapshot` (`status: 'absent' \| 'unavailable' \| 'ready'`, metrics) | Failure mapped to `{ status:'unavailable' }`; shown when status !== 'absent'; badge on `ready` uses `metrics.delivery.totalProjectSessions` |
| RPC `getGitHubAppIssueCredits` | Same | none | `GitHubAppIssueCreditsSnapshot` | Failure mapped to `{ status:'unavailable' }`; badge on `ready` uses `metrics.issues.length` |
| RPC `showOutput` | Skipped banner “View details” | none | `{ ok:true }` | Executes `aiEngineerCoach.showOutput` |
| RPC `openExternal` | Page links (e.g. GitHub/catalog) | `{ url }` | `{ ok:true }` | Host validates https + no credentials/control chars; canvas shim intercepts and calls `window.open(..., '_blank', 'noopener')` |
| Webview request messages before `dataReady` | Any RPC except `openExternal`, `showOutput`, `saveModelBudgets`/`loadModelBudgets`, `getCapabilities`, and `PanelRequestService` custom methods | — | Queued in `pendingMessages` and replayed after `publishReady` | `getCapabilities`/budget/`showOutput`/request-service handled before readiness check |
| `panelCache` | Cache hit / store / force reload | in-memory | parsed result, analyzer, analytics promise, totals | Cleared on force reload and on load error |
| `vscode.workspace.name` | `publishReady` | — | string | Sent as `currentWorkspace` and used to match Current workspace |
| `findLogsDirs()`, `hasExternalHarnessSources()`, `parseAllLogsViaWorker()`, `Analyzer.warmUp()` | `loadData` | dirs, progress callback, fork | parse result / analytics | Warm-up timeout 120 s when forked (`forkWorker`), 30 s with worker_threads (`warm-up-worker-host.ts`) |
| `loadSidebarStats()` / `saveSidebarStats()` | Sidebar render / publishReady | cache dir `~/.copilot-analytics-cache/sidebar-stats.json` | `{ harnesses: string[], savedAt: number }` | Written mode 0600, dir 0700, best effort |
| Sidebar view postMessage `{ command }` | Button clicks in activity-bar view | command must be in `SIDEBAR_COMMANDS = { aiEngineerCoach.open, aiEngineerCoach.reload, aiEngineerCoach.showReleaseNotes }` | executes command | Everything else ignored |
| Canvas HTTP routes: `GET /`, `/index.html`, `/app.js`, `/app.js.map`, `/styles.css`, `GET /events` (SSE), `POST /rpc` | Canvas host | see page 24 | HTML/assets/SSE/JSON envelope `{ type:'response', id, data }` | Progress and `dataReady` replay from last state; bridge shim subscribes on `ready` |
| Webview RPC timeouts | `rpc()` in `shared.ts` | `RPC_TIMEOUT_MS = 120_000`; `RPC_LLM_TIMEOUT_MS = 300_000` for `generateRule`, `explainOccurrence`, `generateSkillContent` | rejects `Error('RPC timeout: {method}')` | Response with `data.error` rejects `Error(data.error)` |

## Page Relationships

- **Every page** is rendered into `#content` by `app.ts` and receives `currentFilter` (except GitHub App pages, which receive their snapshot).
- **Sidebar shell** is shared verbatim with the canvas host (`dashboard-shell.ts`), parameterized only by `includeSkillFinder` / `includeLevelUp`.
- **Activity-bar view** is separate from the dashboard webview; its buttons trigger the commands documented on page 23.
- **Build stamp** shown here is the same stamp described on page 23 (`dist/build-info.json`, `runtime.log`, sidebar).
- **Skipped banner** links to the output channel (`showOutput`, page 23) for the full per-file breakdown.
- **Capabilities** gate AI features documented on pages 21–24 and on the individual page docs.
- **Timeline deep links**: `navigateTo` clears the Timeline hash when leaving the Timeline (`history.replaceState`); the Timeline page itself reads `location.hash` (`#view=…`) or its saved state on first load (page for Timeline).
- **Nav hints** (`nav-hint.ts`): `setNavHint` on link click, `consumeNavHint()` by target page:
  - Dashboard practice-score cards → `anti-patterns` with hint = group id (e.g. `prompt-quality`).
  - Curiosity links → `anti-patterns` (`prompt-quality`) and `timeline` (date string).
  - Anti-Patterns occurrence “View example” → `timeline` with hint = last-seen date.
  - Timeline links → `config-health` with hints `prompt-cache` and (when token reporting on) `token-types`.
  - Timeline accepts a date (`YYYY-MM-DD`) or a view link `view=day|week|range|families&date=&from=&to=&session=&family=` (and `#`-prefixed hash form).

## Business Rules and Edge Cases

- **Feature flags**:
  - `FF_TOKEN_REPORTING_ENABLED = false` (`src/core/constants.ts`): the Burndown nav item is not emitted; `app.ts` also removes an existing `[data-page="burndown"]` nav item's parent at boot; `normalizePageForFeatureFlags` maps `burndown` → `dashboard`; `getConsumption` / `getAiCredits` / `getBurndown` / `getAiCreditBurndown` / `getTokenCoverage` RPCs return `errorResult('Token reporting is temporarily disabled')`. Timeline's Token Types link is also gated.
  - GitHub App nav group and items hidden until `getGitHubAppMetrics` resolves with status ≠ `absent`; navigating to either GitHub App page while absent redirects to `dashboard`.
  - LLM gating: root `llm-unavailable` class hides `.llm-only` and shows `.llm-fallback`; navigation to `skills`/`level-up` redirects to `dashboard` when `!llmAvailable()`; pages are never rebuilt on capability change (open editors/drafts survive).
- **Host gating**: canvas shell omits Skill Finder and Level Up nav items in markup; canvas reports `host:'canvas', llm:false`; note text differs for canvas vs VS Code. Canvas bridge shim uses `localStorage` key `ai-engineer-coach-canvas-state` for `getState/setState`, and intercepts `openExternal` locally; `showOutput` is not implemented by canvas host (`getRpcHandler('showOutput')` undefined → `{ error: 'Unknown method: showOutput' }`).
- **Loading progress rules**:
  - Forward-only phase (floored, clamped 0..5) and percent (rounded, clamped 0..100); negative phase passes through as error.
  - `handleProgress` ignores all progress after `dataReady`; rAF batching (at most one DOM render per animation frame).
  - Progress updates only record state when loading screen is mounted (`recordLoadingProgress` returns if no state or already ready).
  - Ready summary: shown only if `now - startedAt >= 400` (`FAST_LOAD_MS`) and not error and loading card exists (state exists; if `showLoadingReady` called with no state returns 0); hold 600 ms (`READY_HOLD_MS`); leave fade 180 ms (`LEAVE_MS`); reduced motion skips fade.
  - Title on ready: `{N} sessions indexed in {S}s` only if `totals.sessions` is truthy (0 or undefined → “Activity index ready in {S}s”).
  - ETA: time-weighted phase scale `PHASE_TIME_WEIGHTS = [1, 2, 86, 4, 7, 0]`; 15 s sliding window (samples at least 250 ms apart); minimum 3 s of data; smoothed 70/30; none once p >= 100 or when no progress; displayed as “about … left”.
  - Health thresholds 65 % amber / 85 % red match gauge thresholds; peak heap separately tracked across every telemetry snapshot including ones not rendered.
  - Stats: omitted counters remain `—`; a reported 0 is shown as 0.
  - Activity log: newest first; reading row pinned only in All; 200-row caps on all and flagged lists; each item counted once. A phase-2 progress message with a `detail` and no `item` clears the current item (`else if (msg.phase === 2 && msg.detail) s.item = undefined`) so the card switches from “Workspace N of T” back to the detail line (e.g. waiting for external source).
  - **Background tile grid**: one tile per entry in `workspacePlan` (JSON string `{ order, date?, wsId?, workspaceKey?, size? }` decodes to workspace label, fallback `Workspace N`). Grid dimension math: rows/cols proportional to viewport aspect, tile size = clamp(floor(stride × 0.34), 2..16) px, null when n=0 or viewport < 20 px either side; hides container when plan empty; tile intensity quartiles (q25/q50/q75) → opacity 0.45/0.62/0.8/1; title = `date — workspace — {KB} KB session` (or “session” when size 0); tiles flip from `.cal-workspace-pending` to `.cal-workspace-done` when `workspaceDone` matches (all slots for the workspace key), and the highlighted “now” tile (`.cal-workspace-now`) advances to the first pending slot. Grid is `aria-hidden="true"`.
  - **Doc discrepancy**: `docs/content/observe/dashboard.md` and `styles-loading.css` comment say “Each tile in the background is one session log”, while `loading-grid-view.ts`/`loading-grid-model.ts` implement one tile per planned workspace entry (keyed by `workspaceKey`, labelled with workspace name and session size in KB). Treat code as authoritative.
- **Path privacy**: loading screen card shows folder name only; item `path` is a display path produced upstream with `shortenHomePath` (`~` for home, whole-segment match), `hideAccountName` (account name segments ≥3 chars → `…`), and `displayFolderName`; activity table shows dimmed directory + bold folder with full display path only in tooltip; diagnostics include only counts, timings, and display paths; full paths are only in the “AI Engineer Coach” output channel.
- **Webview state persistence**: `vscode.setState` merges existing state (`loadingDetailsOpen`); operates in VS Code webview state and canvas localStorage.
- **Panel lifecycle**: panel singleton; `retainContextWhenHidden: true` (trade-off comment: ~10–20 MB when hidden); `reload()` ignores when loading; non-forced reloads suppressed within 10 s of completed load; disposed flag guards all posts; `pendingPage` error HTML waits for webview `ready` or 10 s timer (`pendingPageTimer`) so the dashboard's own load cannot overwrite it first; after replacement clears `pendingPage`.
- **Request/response protocol**: requests validated via `isRequestMessage` (`type:'request'`, string `id`/`method`, `params` undefined or plain object); unknown methods return `{ error: 'Unknown method: {method}' }`; async handler rejections return `{ error: message }`; `openExternal` rejects non-https, control chars, credentials in URL (`errorResult('Invalid external URL')`); `saveModelBudgets` persists in extension `globalState` key `modelBudgets` (error `'Failed to save budgets'`), `loadModelBudgets` returns stored map (default `{}`).
- **Security**: CSP restricts sources to webview cspSource/nonce and listed image hosts; Trusted Types required with policies `coach-html` and `default` (`shared.ts` policy escapes `<script` and `javascript:`/`vbscript:`/`data:` in innerHTML sink); all interpolations auto-escaped by `html` tagged template unless `rawHtml`; sidebar view escapes stats and tooltips with `escapeHtmlAttr`; sidebar command allowlist prevents arbitrary command execution; canvas RPC additionally validates JSON content type (415), `Host` header must be `127.0.0.1` (403 otherwise) and `Origin`, when present, must match Host; canvas binds `127.0.0.1` only.
- **Accessibility / keyboard**: loading card is a labelled `<section aria-labelledby>`; percentage has `role="progressbar"` with ARIA value attrs; stepper statuses are visually hidden text; drawer toggle is a button with `aria-expanded` / `aria-controls` (Enter/Space work natively; e2e tests focus + Enter); activity filter group has `role="group" aria-label="Filter activity"` and buttons use `aria-pressed`; copy status is `aria-live="polite"`; nav badges use `aria-live="polite" aria-atomic="true"` with `aria-label`s; skipped banner has `role="status"` and dismiss button has `aria-label="Dismiss"`; loading sidebar is hidden (not focusable) while `loading-mode`; workspace combobox supports Escape to close/blur only (no listbox roles/arrow-key navigation in code); no explicit focus-visible styling other than native button behavior.
- **Reduced motion**: `@media (prefers-reduced-motion: reduce)` disables all animations/transitions inside `.load-index` and `#content.content-enter`, removes the “now” tile glow (`box-shadow: none`) and clearing animation; `leaveLoadingScreen` returns immediately (no 180 ms fade).
- **Responsive**: loading card and drawer reflow at ≤760 px (drawer single column), ≤620 px (smaller padding/title/pct, hides step dots), ≤440 px (stat grid 3 columns); e2e verifies 560 px panel has no horizontal overflow and 390 px viewport works.
- **Empty/error states**: no workspace options → list shows only “All Workspaces”; no selected workspace shows placeholder empty; activity table empty states; loading health hidden before telemetry; sidebar view “No data yet — sync your sessions to get started.”; error boundary per page; unknown page text; RPC errors reject client promises (pages handle shown in their docs).
- **Initial filter state caveat**: static HTML marks “Current” active, but `currentFilter` starts `{}` (all workspaces) and after `getWorkspaces` resolves `updateToggleState` marks “All” active unless a workspace was selected; no automatic workspace restriction is applied from `currentWorkspace` (only `matchedWorkspaceId` is recorded so clicking Current works).
- **`recent` workspaces**: `getWorkspaces` may mark items `recent`; combobox shows a Recent section (only when no search query) before All Workspaces; “All Workspaces” row is apt to appear both as selectable item and section header.
- **Docs discrepancies**:
  - `README.extension.md` badge says “VS Code 1.85+”; `README.md` badge says “1.115+”; `package.json` engines require `^1.125.0` (trust code).
  - `docs/content/getting-started/installation.md` “Configuration” says optional settings under `aiEngineerCoach.*` control cache behavior, date ranges, and workspace filtering; `package.json` contributes only `aiEngineerCoach.showReleaseNotesAfterUpdate` (trust code).
  - Docs say the first progress screen spans parse + analytics and “If analytics fail, the dashboard shows the error”; code error path matches (panel error page / canvas phase −1).
  - Docs say details table lists “most recent 200 folders read”; code logs items of kind `workspace` or `cli-session` (rows can be CLI sessions during cached re-read).
- **Uncertainty**: `[TBC]` whether `imagesAnalyzed` is ever surfaced in UI — it is passed in progress messages/types and carried in totals but no loading-screen or diagnostics field renders it.

## Recreation Checklist

- [ ] Shell markup matches `getDashboardShellHtml()` ids/data-page values and nav order; `includeSkillFinder`/`includeLevelUp` options omit those `<li>`s for canvas.
- [ ] CSP with per-load nonce + Trusted Types policies; `getErrorHtml` escapes `& < >`.
- [ ] Panel singleton, `retainContextWhenHidden`, reveal/reload rules, `ready` handshake with `dataReady`/`lastProgress` replay, 10 s error-page gating.
- [ ] Cold load sequence phases 0–5, cache-hit path, `panelCache`, skipped counts with `dataReady`, pending request queueing, budget persistence, openExternal validation.
- [ ] Progress throttle (250 ms, immediate rules, queue carry of totals).
- [ ] Loading screen markup, all ids, forward-only progress, stepper fractions, ETA/weights, stats formatting, health thresholds, activity log caps/filters/row building via textContent, clipboard fallback, diagnostics text, ready summary (≥400 ms → 600 ms hold, 180 ms fade), reduced-motion CSS, persisted drawer state.
- [ ] Workspace tiles background grid layout/intensity/frontier updates.
- [ ] Route table including aliases (`rule-editor` → Anti-Patterns), hidden routes, default `dashboard`, `?page=curiosity` start, Timeline hash start and hash clearing, unknown page, feature-flag and capability normalization, nav hints.
- [ ] Global filter behavior and badge refresh/formatting, GitHub App conditional nav/badges, build footer, skipped banner insertion/removal.
- [ ] Activity-bar view provider with stats card, three allow-listed commands, build stamp tooltip, CSP and escaping.
- [ ] Accessibility attributes listed above; sidebar hidden from tab order during loading.
