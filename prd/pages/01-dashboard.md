# 01. Dashboard

> **Section:** Observe (default landing page)
> **Route key:** `dashboard` (native OpenCode Desktop GUI page)
> **Source files:** `packages/opencode-plugin/gui/page-dashboard.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `gui/page-utils.ts`, `gui/data-types.ts`, `gui/init.ts`, `src/rpc.ts`, `src/index.ts`, `src/coach-service.ts`, `src/core/analyzer-dashboard.ts`, `src/core/analyzer-patterns.ts`, `src/core/analyzer-workflows.ts`, `src/core/analyzer.ts`, `src/core/detectors/scoring.ts`
> **Host availability:** Local OpenCode Desktop only. Non-local sessions render a static remote notice (see page 20) and make no Dashboard RPCs.

## Overview
The Dashboard is the default landing page of the AI Engineer Coach native OpenCode panel/window. It summarizes local OpenCode session analytics for the global Workspace + Date Range filter: headline counts, practice-group scores, top anti-pattern findings, recommendations, a single daily-activity bar chart, a workspace request breakdown table, repeated-workflow suggestions linked to Skill Finder, and a one-line Work-Life Balance summary.

It receives one aggregate payload, `getDashboardData`, instead of calling six separate RPCs. The page has no local controls other than clickable cards and navigation links; global Workspace and Date Range filters live in the app header (page 20). There is no hero score ring, language pills, feature-flag banner, Skill Finder inline scan, daily metric tabs, donut charts, or workspace modal in the current version.

## Route and Entry
- Sidebar entry: group `Observe`, label `Dashboard`, icon `window-analytics` (`PAGE_DESCRIPTORS` in `gui/app-model.ts`).
- Default `state.page` is `"dashboard"`; a saved `page` preference may restore another page on startup.
- Loaded by `shell-controller.ts` via `rpc("getDashboardData", { filter: buildWireFilter(filter, nowMs) })` on first local render or when the cached page for the current filter is idle.
- Global filter default: `range: "30d"`, no `workspaceId`.

## Layout and Regions
Rendered top-to-bottom inside the scrollable content column:

```
pageHeader "Dashboard"
  subtitle: "Overview for the current filter" [+ " · average practice score {scoreAvg}/100"]
[ StatCard: Sessions ][ StatCard: Requests ][ StatCard: Workspaces ][ StatCard: AI LoC ]

Section "Practice Scores"
  horizontal wrap of practice score cards (one per groupScores entry) OR empty state
  row: [View all anti-patterns] [Open Rules]

Section "Top Anti-Pattern Findings"
  table (Finding | Practice | Severity | Occurrences) up to 6 rows
  text: "Total occurrences: {formatNum(totalOccurrences)}"

Section "Recommendations"
  up to 4 recommendation cards OR empty state

Section "Daily Activity"
  bar chart (height 170) of daily requests OR empty state
  text: "Total requests: N · AI LoC: N · Active days: N"

Section "Breakdowns"
  "Top Workspaces by Requests" + two-column table (Workspace | Requests)

Section "Workflow & Skill Suggestions"  [action: Open Skill Finder]
  summary line + up to 3 clickable workflow cluster cards + optional "+N more in Skill Finder"

Section "Work-Life Balance"
  single summary text
```

Shared primitives from `gui/components.ts`: `pageHeader`, `statCard`, `section`, `emptyState`, `dataTable`. Native OpenCode UI nodes (`ui.frame`, `ui.row`, `ui.col`, `ui.text`, `ui.badge`, `ui.button`, `ui.chart`, `ui.table`).

## Controls and Fields
| Control | Where | Behavior |
|---|---|---|
| Practice score card | `Practice Scores` | Frame key `score-{group.group}`, `cursor: "pointer"`. `onPress` calls `actions.navigate("anti-patterns", group.group)`: sets `uiState.activeGroup` and opens the Anti-Patterns page. The Anti-Patterns page currently does not consume `activeGroup` (selection/scroll is a no-op). |
| `View all anti-patterns` | `Practice Scores` footer | Ghost small button; `actions.navigate("anti-patterns")` with no group. |
| `Open Rules` | `Practice Scores` footer | Ghost small button; `actions.navigate("rules")`. |
| `Open Skill Finder` | `Workflow & Skill Suggestions` section action | Ghost small button; `actions.navigate("skills")`. |
| Workflow cluster card | `Workflow & Skill Suggestions` | Frame key `wf-{id}`, `cursor: "pointer"`. `onPress` calls `actions.openSkillSuggestion(id, query)`: sets `uiState.openSkills[id] = true`, navigates to `skills`, then calls `discoverCatalog` with `{ filter: wire(), query }`. `id = String(cluster.id ?? cluster.label ?? "cluster-{index}")`; `query = cluster.label ?? cluster.canonicalPrompt ?? cluster.examples?.[0] ?? ""`. |
| Workspace filter | Global header | `<select key="filter-workspace">` with options `All workspaces` (`""`) and `{ id, name }` workspace rows; calls `actions.setWorkspace(value || undefined)`. |
| Date range filter | Global header | Segmented control `key="filter-range"`, label `Date range`, items `7d`, `30d`, `90d`, `all`; calls `actions.setRange(normalizeRange(value))`. |
| `Sync` | Global header | Primary button, icon `refresh`; disabled + loading while `coachBusy(state)`; calls `actions.sync()` → `controller.ensureLoaded(true)`. |

No page-local input fields, tabs, search boxes, dropdowns, date pickers, or toggles exist on Dashboard.

## Data Received and Displayed
### RPC response (`DashboardData`)
`getDashboardData({ filter })` returns:
```ts
{
  stats: { totalSessions, totalWorkspaces, totalRequests },          // StatsResult
  antiPatterns: AntiPatternData,                                     // patterns, totalOccurrences, groupScores, failedRules, weeklyTrend, weeklyScores, curiosityTier
  recommendations: RecommendationResult[],                           // checkId?, name?, category?, score?, status?, finding?, recommendation?
  dailyActivity: DailyActivity,                                      // labels?, values?, loc?, sessions?, workspaces? (byHarness stripped)
  workspaceBreakdown: { labels?: string[], values?: number[] },      // top 20 workspaces by requests
  workLifeBalance: WorkLifeBalanceResult | null,
  workflows: WorkflowOptimizationData                                // clusters?, totalRepetitions?, estimatedTimeSavedMins?, topWorkspaces?
}
```
`src/coach-service.ts` builds it by calling `analyzer.getStats`, `getAntiPatterns`, `getRecommendations`, `getDailyActivity` wrapped in `withoutDailyHarness` (removes `byHarness`), `getWorkspaceBreakdown`, `getWorkLifeBalance`, and `getWorkflowOptimization`.

### Exact page calculations
- **Fallbacks:** `stats` defaults to zeros; `patterns = asArray(d.antiPatterns?.patterns)`; `groupScores = d.antiPatterns?.groupScores ?? []`; recommendations via `asArray`; `daily`, `workspaceBreakdown`, `workLifeBalance` used defensively.
- **`scoreAvg`:** `groupScores.length ? Math.round(sum(group.score) / groupScores.length) : 0`. Subtitle suffix ` · average practice score ${scoreAvg}/100` only when `groupScores.length > 0`.
- **Stat cards:**
  - `Sessions` = `formatNum(stats.totalSessions)`.
  - `Requests` = `formatNum(stats.totalRequests)`.
  - `Workspaces` = `formatNum(stats.totalWorkspaces)`.
  - `AI LoC` = `formatNum(sum(daily.loc))` (per-day AI LoC summed; each day's LoC is exact edit-added lines when edit telemetry exists, else AI code-block LoC).
- **`formatNum`** (`gui/format.ts`): negative → rounded string; ≥1B → `x.xB`; ≥1M → `x.xM`; ≥1K → `x.xK`; else rounded integer.
- **Practice card contents** (per `GroupScore`):
  - Score: `String(Math.round(asFiniteNumber(group.score)))`, `/100`, colored with `scoreTone` (`>=80 status-success`; `>=60 status-warning`; `>=40 status-warning`; else `status-danger`).
  - Group name via `practiceGroupLabel(group.group)`: `prompt-quality` → Prompt Quality, `session-hygiene` → Session Hygiene, `code-review` → Code Review, `tool-mastery` → Tool Mastery, `context-management` → Context Management; unknown/empty → raw group or `Other`.
  - Label via `scoreLabel`: `>=80` Excellent, `>=60` Good, `>=40` Needs Work, else Critical (colored by `scoreTone`).
  - Trend badges via `trendLabel(pct, name)`: `Math.round(asFiniteNumber(pct))`; 0 → `WoW 0%` / `MoM 0%`; positive → `+N% WoW` / `+N% MoM`; negative → `-N% WoW` / `-N% MoM`. `variant: "subtle"`.
  - Incomplete line when `failedRules.length > 0`: `Incomplete: {N} rule(s) not evaluated ({ruleName ?? ruleId ?? "rule"}, ...)` (singular `rule` for one, plural `rules` otherwise), `color: status-warning`.
  - Insight (first matching): first two `improvements` joined with a space → else `topIssue` (if truthy) → else `${patternCount} finding(s)` when `patternCount > 0` → else `""` (renders nothing) when `failedRules.length > 0` → else `No issues detected`. Displayed with `maxLines: 3`.
- **Server practice-score formula** (`src/core/analyzer-patterns.ts`): `allGroups = ['prompt-quality','session-hygiene','code-review','tool-mastery']` (four cards only; Context Management is not scored here). `penalty = Σ SEVERITY_PENALTIES[severity]` (`high=12`, `medium=7`, `low=3`); `maxDetectors` = active evaluated detectors for the group minus failed rules (fallback 8); `maxPenalty = maxDetectors * 12`; `score = max(0, Math.round(100 * (1 - penalty / maxPenalty)))`. `wowPct` from `weeklyScores.series` last vs previous when `prev > 0`; `momPct` averages last 4 vs previous 4 weekly scores when ≥5 exist and `avgPrev > 0`. `improvements` include `Score improved N% this week.` (`wowPct > 5`), `Score up N% compared to last month.` (`momPct > 5`), and `All checks passing -- no anti-patterns detected.` when no patterns and no failed rules. `topIssue` is the group's first pattern `suggestion`. `failedRules` contains `{ ruleId, ruleName, group, error }`. `Analyzer.getAntiPatterns` later appends curiosity/config-health/context-management patterns to `patterns` and sets `curiosityTier`, but `groupScores` are already built.
- **Top Anti-Pattern Findings:** patterns sorted by `occurrences` descending, sliced to 6. Columns: `Finding` (`name ?? id ?? "Finding"`, width `full`), `Practice` (`practiceGroupLabel(group)`, width 140), `Severity` (`severity ?? "low"`, width 80), `Occurrences` (`asFiniteNumber(occurrences)`, width 90, align end). Empty: `No anti-pattern findings for this filter.` Footer text uses `formatNum(d.antiPatterns?.totalOccurrences)` (missing → `0`).
- **Recommendations:** first 4 items. Card key `rec-{checkId ?? index}`; title `name ?? checkId ?? "Recommendation"`; badge `status ?? "info"` with variant `critical → danger`, `good → success`, otherwise `warning`; optional `{round(score)}/100`; optional `finding`; optional `recommendation`. Empty: `No recommendations for this filter.`
- **Daily Activity:** if `labels.length === 0 || values.length === 0` → `emptyState("No daily activity in this range.")`. Otherwise `ui.chart({ kind: "bar", labels, series: [{ name: "Requests", values, color: "accent" }], height: 170 })` and text `Total requests: {formatNum(sum(values))} · AI LoC: {formatNum(sum(daily.loc))} · Active days: {labels.length}`. `loc`, `sessions`, `workspaces` arrays are not charted.
- **Breakdowns:** one table from `workspaceBreakdown.labels`/`values`: rows `{ id: "workspace-{i}", workspace: label, requests: asFiniteNumber(values[i]) }`; columns `Workspace` (`full`) and `Requests` (90, end). Empty: `No workspace breakdown available.` Harness breakdown is not present.
- **Workflow preview:** `workflowPreview` accepts either an array (treated as clusters) or object (`clusters`, `totalRepetitions`, `estimatedTimeSavedMins`); missing → empty clusters. Empty: `No repeated workflow suggestions yet.` Summary text `{clusters.length} cluster(s) · {formatNum(totalRepetitions)} repetitions` plus ` · est. {Math.round(savedMins)} min saved` when `savedMins != null`. Top 3 cluster cards show title `label ?? id ?? "Workflow cluster"`, line `{occurrences ?? 0} repetitions · {sessions ?? 0} sessions` plus ` · {cancelRate}% cancelled` when `cancelRate` truthy, optional `e.g. {examples[0]}` truncated, and hint `Find & install in Skill Finder →`. Extra line `+{N} more in Skill Finder` when more than 3 clusters.
- **Work-Life Balance:** if `workLifeBalance` null/undefined → `No work-life balance data.`; else `Score {round(score)} · longest streak {maxStreak ?? 0}d · weekend share {weekendRatio != null ? "${round(weekendRatio * 100)}%" : "—"}`.

### Server field definitions used
- `getStats(f)`: `totalSessions` = filtered session count; `totalWorkspaces` = distinct `workspaceName`; `totalRequests` = sum of session `requestCount`.
- `getDailyActivity(f)`: groups filtered requests by `toDateStr(timestamp)` (local date); `labels` ascending; `values` request counts; `loc` sum of `requestLoc`; `sessions` distinct session IDs per day; `workspaces` distinct workspace names per day; `byHarness` computed then stripped by the service.
- `getWorkspaceBreakdown(f)`: request counts by session `workspaceName`, sorted descending, top 20.
- `getWorkflowOptimization(f)`: prompt clusters from filtered sessions (prompts ≥15 chars, non-noise, ≥2 tokens; fingerprint = sorted first 4 tokens joined; ≥3 occurrences; max 200 clusters; label truncated to 80 chars).

## Interactions and RPC Calls
- **Initial load / Sync refresh / filter change:** handled by shell controller (page 20). Dashboard RPC is `getDashboardData` with `{ filter: { fromDate?, workspaceId? } }`. `fromDate` is `localDateString(nowMs - (days - 1) * 86_400_000)` for 7d/30d/90d and omitted for `all`; `workspaceId` only when non-empty.
- **Navigation:** clicking a practice card or link uses `actions.navigate`, persists `page` preference, and loads the target page if not cached. Navigation between cached pages does not refetch.
- **Workflow cluster click:** navigates to `skills` and calls `discoverCatalog` with `{ filter, query }` (Skill Finder page state). This is an explicit, user-initiated network request in the server's `discoverCatalog` handler.
- **Retry:** page error state shows `Retry` → `actions.retry()` → `controller.ensureLoaded(true)`. With shell ready this resyncs (`sync`), refreshes workspaces/capabilities, and refetches the current page. Failed responses are not retried automatically.
- **No other page actions:** no scan button, no metric tab, no modal, no chart click.

## States
| State | Condition | Rendering |
|---|---|---|
| Shell loading | `state.shell.status` `idle` or `loading` | Header + `loadingView("Loading dashboard")` (indeterminate progress bar + `Loading…`). |
| Shell error | `sync`/metadata load throws | Header + `errorView(error, retry)`: error text (or `Request failed`) + `Retry` button. |
| Page loading | current page cache entry `status: "loading"` | `loadingView("Loading Dashboard")`. |
| Page idle | no cache entry | `loadingView("Dashboard")`. |
| Page error | `getDashboardData` rejects | `errorView(error, retry)` with `Retry`. |
| Refreshing | Sync while shell ready | Indeterminate progress bar labeled `Refreshing Dashboard` above page content; previous data stays visible if present. |
| Practice scores empty | `groupScores.length === 0` | `emptyState("No practice scores yet for this filter.")`. |
| Findings empty | no patterns | Table empty state `No anti-pattern findings for this filter.` |
| Recommendations empty | none | `emptyState("No recommendations for this filter.")` |
| Daily activity empty | empty `labels` or `values` | `emptyState("No daily activity in this range.")` |
| Workspace breakdown empty | empty labels | `emptyState("No workspace breakdown available.")` |
| Workflows empty | no clusters | `emptyState("No repeated workflow suggestions yet.")` |
| Work-life missing | null/undefined | `No work-life balance data.` |

## Persistence and Preferences
- No Dashboard-specific persistence. Module-level active chart tab/score state does not exist.
- Global preferences live in `host.ts` Store key `ai-engineer-coach.preferences.v1`; only `page`, `contextTab`, `levelTab`, `outputTab` are stored by the app. Workspace filter, date range, and page caches are in-memory shell state and reset when the plugin instance restarts.
- Page reports cache by `${page}|${range}|${workspaceId ?? ""}` while the plugin runs; filter changes clear the cache; navigation back to a cached report does not refetch.

## Privacy, LLM, and Network Behavior
- Dashboard rendering reads only local server-side analysis built from parsed local OpenCode session data. No telemetry, no background network calls, no LLM call on the Dashboard.
- The only Dashboard-triggered outbound action is a user click on a workflow cluster card, which triggers Skill Finder's `discoverCatalog` (public catalog fetch handled by the server) and navigates to Skill Finder. Page-load rendering itself makes no network request.
- `getCapabilities` supplies `{ host: "opencode", llm }`; the shell footer reports `LLM features available|off`. Dashboard does not hide or alter its local-only content when LLM is off.
- No prompt text is shown on Dashboard; anti-pattern and workflow labels/examples come from local analyzer payloads.

## Current Limitations / Deferred (NOT part of current version)
- Not implemented: hero score ring, fun score label, variety/identity subtitle, tech-stack language pills, harness tags, `FF_TOKEN_REPORTING_ENABLED` info banner, inline Skill Finder scan/triage/cache on Dashboard, daily metric tabs (Requests/Sessions/LoC/Workspaces), stacked harness bars, Top Workspaces doughnut/modal, Requests by Harness doughnut, `getHarnessBreakdown` call, per-region error messages, and group-scoped Anti-Patterns deep-link behavior (`activeGroup` is set but never read).
- No date-range selector local to Dashboard, no arbitrary date picker, no to-date filter, no harness filter (OpenCode-only surface).
- Existing upstream-only concepts such as multi-harness comparison, activity-bar views, and feature-flagged Burndown nav are not present in this OpenCode GUI.

## Page Relationships
- **From:** default landing page; sidebar Dashboard entry; shell initial load or saved-page override.
- **To:** `anti-patterns` (View all / score cards), `rules` (Open Rules), `skills` (Open Skill Finder / workflow cluster cards, the latter with catalog query), plus all sidebar routes.
- **Shared state:** global `FilterState` and page cache from `shell-controller.ts`. Clicking a workflow card populates Skill Finder's `openSkills` UI state and triggers its catalog loading.

## Recreation Checklist and File Map
- [ ] Register page `{ id: "dashboard", label: "Dashboard", group: "Observe", icon: "window-analytics" }`; default page `dashboard`.
- [ ] Fetch one `getDashboardData` RPC with `{ filter: buildWireFilter(filter, now) }`; cache per page+range+workspace.
- [ ] Header subtitle with average practice score; four stat cards from `stats` + `sum(dailyActivity.loc)`.
- [ ] Practice score cards with exact score/label/trend/incomplete/insight rules and click to `anti-patterns` with group.
- [ ] "View all anti-patterns" and "Open Rules" buttons.
- [ ] Top 6 findings table sorted by occurrences with `Total occurrences` footer.
- [ ] Up to 4 recommendation cards with status badge, score, finding, recommendation.
- [ ] Daily requests-only bar chart height 170 + summary line; empty state.
- [ ] Workspace breakdown table from top-20 labels/values.
- [ ] Workflow summary + top 3 clickable cluster cards + `+N more` + Skill Finder navigation/catalog query; empty state.
- [ ] Work-Life Balance one-line summary; empty state.
- [ ] Shell loading/error/refreshing/retry states wired through `shell-controller.ts`.
- **File map:** `gui/page-dashboard.ts` (render + calculations), `gui/format.ts` (`formatNum`, `scoreLabel`, `scoreTone`, `trendLabel`, `practiceGroupLabel`, `sum`), `gui/components.ts`, `gui/page-utils.ts`, `gui/app.ts` (actions/navigation), `gui/app-model.ts` (route/filter/cache), `gui/shell-controller.ts` (RPC/cache/refresh), `gui/data-types.ts` (payload mirrors), `src/coach-service.ts` (`getDashboardData`), `src/core/analyzer-dashboard.ts`, `src/core/analyzer-patterns.ts`, `src/core/analyzer-workflows.ts`.
- **Tests:** `tests/gui-pages.test.mjs` (dashboard cards, chart, workflow, sparse/error/Retry), `tests/gui-init.test.mjs` (load/cache/filter/navigation), `tests/gui-shell-controller.test.ts` (load/error/refresh), `tests/gui-format.test.ts`.
