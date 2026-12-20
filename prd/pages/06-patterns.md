# 06. Patterns (Activity Patterns)

> **Section:** Measure
> **Route key:** `patterns` (native OpenCode Desktop sidebar item `Patterns`, group Measure, icon `grid-plus`; no URL/deep-link route)
> **Source files:** `packages/opencode-plugin/gui/page-patterns.ts`, `gui/app-model.ts`, `gui/app.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `gui/data-types.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts` (`getPatternsData`), `src/core/analyzer-dashboard.ts` (`getHourlyDistribution`, `getHeatmap`, `getCalendarActivity`, `computeFocusHeatmap`, `computeCalendarActivity`), `src/core/analyzer-timeline.ts` (`getWorkLifeBalance`, `computeTimeDistribution`, `computeStreaks`, `computeDaySpans`, `computeWeeklyVolume`, `computeBalanceScore`), `src/core/analyzer-patterns.ts` (`getProjectOverview`, project helpers), `src/core/analyzer-base.ts`, `src/core/human-turns.ts` (`isHumanTurn`, `splitHumanTurns`), `src/core/helpers.ts`, `tests/gui-pages.test.mjs`, `scripts/qa/coach_clickthrough.py`
> **Host availability:** Native OpenCode Desktop panel and detached window, local RPC only. Page is always enabled; no feature flags or disabled states. Remote server shows the local-only notice instead of data.

## Overview
Patterns is a single native, read-only page rendered from one `getPatternsData` RPC bundle. It has **no page-local tabs, range bar, filters, charts toggles, expandable cards, or clickable rows**. All sections are visible at once, scrolling vertically:
1. **Work Hours** — optional work-life stat cards, a 7×24 flame-colored prompt heatmap (hours 7→6, rows Sun–Sat), and up to two bar charts (prompts by hour; weekday vs weekend by hour).
2. **Calendar & Streaks** — calendar summary stat cards and a 21-row table of recent active days.
3. **Projects** — a table of up to 20 workspace projects (the server limits to 20), or an empty-state card.
4. **Activity Summary** — one sentence summarizing work-life balance fields plus optional earliest calendar date line.

Human-turn filtering applies to prompt/time measures (Work Hours, Calendar, Projects hours/prompts/work pattern/inclusion); project code measures (languages, hot files, LoC) count every turn. The page does **not** render a Turn Basis note, although server responses include `turnBasis` on heatmap/calendar/projectOverview and WLB.

## Layout and Regions
```text
+----------------------------------------------------------------------------------+
| Patterns                                                                          |
| Work hours, calendar and projects · N calendar day(s) · M project(s)              |
|----------------------------------------------------------------------------------|
| Section "Work Hours"                                                              |
|   [Work-life score][Longest streak][Longest break][Weekend share][Avg day span]   |
|   "Work Hours heatmap (prompts you typed; rows Sun–Sat, hours 7→6)"              |
|   +----------------------------------------------------------------------------+  |
|   | (blank) 7 8 9 ... 23 0 1 2 3 4 5 6  (24 hour headers, w=20, 9px)           |  |
|   | Sun [20x18 box per hour: count text if >0, flame fill, help tooltip]       |  |
|   | Mon ...                                                                    |  |
|   | ... Sat                                                                    |  |
|   +----------------------------------------------------------------------------+  |
|   "Flame colour combines prompt volume and focus score."                          |
|   bar chart "Prompts by hour" (if hours array non-empty, height 150)              |
|   grouped bar chart Weekday/Weekend by hour (if WLB present with arrays, h=150)   |
|----------------------------------------------------------------------------------|
| Section "Calendar & Streaks"                                                      |
|   [Active days][Prompts in calendar][Max prompts / day][Busiest day]              |
|   [Avg focus][Longest streak][Longest break]                                      |
|   table: Date | Prompts | Focus score  (newest first, max 21 rows)                |
|----------------------------------------------------------------------------------|
| Section "Projects"                                                                |
|   table: Project | Hours | Prompts | LoC | Work pattern | Tech stack | Hot files  |
|   (or empty card "No project data available in this range.")                     |
|----------------------------------------------------------------------------------|
| Section "Activity Summary"                                                        |
|   "Work-life balance score X/100 · weekend requests N · weekday requests M ·      |
|    active span D"                                                                 |
|   "Latest calendar day: YYYY-MM-DD" (when calendarActivity.days[0].date exists)   |
+----------------------------------------------------------------------------------+
```

## Controls and Fields
- Page-local controls: **none**. No range buttons, tabs, filters, selects, buttons, inputs, row press, hover popovers (except native `ui.box.help` tooltip on heatmap cells), or pagination.
- Global shell controls apply to all pages:
  - Workspace select (`filter-workspace`) sends `workspaceId` in `filter`; changing clears all cached page reports and re-fetches Patterns. The server matches a session when `session.workspaceId === workspaceId` or `session.workspaceName === workspaceId`.
  - Range segmented control (`filter-range`) `7d` → `fromDate = local today − 6d`, `30d` → `−29d`, `90d` → `−89d`, `all` → no `fromDate`; no `toDate` is sent.
  - `Sync` runs `sync`, re-parses local OpenCode data, re-fetches shell metadata + Patterns with `Refreshing Patterns` progress bar while keeping prior content.
- Page state inherited from shell: loading shows `loadingView("Loading Patterns")`; error shows error text (or `Request failed`) + `Retry` (`actions.retry()` → forced refresh, no auto-retry); page result cached by key `patterns|<range>|<workspaceId>`.
- Heatmap cell `help`: `${dayName} ${hour}:00 — ${v} prompt(s), ${Math.round(f)}% focus` (e.g. `Mon 10:00 — 4 prompt(s), 60% focus`).

## Data Displayed

### Formatting helpers used
- `formatNum`: `0` for non-finite; negative rounded raw; ≥1e9 `x.xB`; ≥1e6 `x.xM`; ≥1e3 `x.xK`; otherwise rounded integer.
- `formatPct(n)`: `—` if non-finite; ≥100 integer rounded + `%`; else 1-decimal rounded + `%` (trailing zero dropped by Number formatting).
- `formatDuration(ms)`: non-finite/negative → `—`; `<1000` → `N ms`; `<60s` → `N.N s`; `<1h` → `N.N min`; else `N.N h`.
- Native `ui.chart`: only `line`/`bar`/`sparkline`, no axis formatters/stacking/dual axes/tooltip config. Documentation of the host notes **bar charts render only the first series**; the page still passes both weekday/weekend series in the chart payload (tests assert both survive in payload).

### Work Hours section
| Element | Exact rendering / source |
|---|---|
| WLB stat cards | Rendered only when `d.workLifeBalance` is non-null. `Work-life score`: `Math.round(wlb.score)`; `Longest streak`: `${wlb.maxStreak ?? 0}d`; `Longest break`: `${wlb.maxBreak ?? 0}d`; `Weekend share`: `formatPct((wlb.weekendRatio ?? 0) × 100)`; `Avg day span`: `${(wlb.avgSpanHours ?? 0).toFixed(1)}h` with sub `${(wlb.avgStartHour ?? 0).toFixed(1)}h → ${(wlb.avgEndHour ?? 0).toFixed(1)}h`. |
| Caption | `Work Hours heatmap (prompts you typed; rows Sun–Sat, hours 7→6)` (12px `text-weak`). |
| Hour header | `ui.row` gap 2: blank text width 34, then 24 `ui.text` cells width 20, size 9, `text-weaker`, centered; column `i` displays hour `(i + 7) % 24` → `7,8,…,23,0,1,…,6`. |
| Heatmap rows | `DAY_NAMES = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]`; each row gap 2 with day label width 34 size 10 `text-weak` then 24 `ui.box` cells. Cell key `cell-${dow}-${hour}`, `w:20`, `h:18`, `center:true`, `radius:2`, `fill:flameColor(combined)`, `help` above. Cell child: `ui.text(v > 0 ? String(v) : "", {size:9, color:"#ffffff"})` (text is always white when non-empty; no dark-text threshold). Reversed? No: cells are placed in rotated hour order `i=0..23`, value read from `heatmap[dow][hour]` and `focusHeatmap[dow][hour]`. |
| Heatmap values | `v = heatmap[dow][hour]` (typed prompt count); `focus = focusHeatmap[dow][hour]` (0–100). `maxVal = max(1, max over 7×24 heatmap)`; `maxFocus = max(1, max over 7×24 focusHeatmap)`; `combined = (v / maxVal) * 0.5 + (focus / maxFocus) * 0.5`. |
| Flame color | `flameColor(t)`: `t <= 0` → `#1e1e1e`; otherwise clamp 0..1, scale to `t * 5`, linear interpolate between 6 RGB stops `[60,20,10]`→`#3c140a`, `[140,40,10]`→`#8c280a`, `[200,80,10]`→`#c8500a`, `[240,150,20]`→`#f09614`, `[255,210,60]`→`#ffd23c`, `[255,255,160]`→`#ffffa0`; each channel rounded/clamped and hex-padded. |
| Scroll frame | `ui.frame({direction:"col", gap:2, scrollX:true})` containing header + 7 rows. |
| Legend text | `Flame colour combines prompt volume and focus score.` (11px `text-weaker`). No gradient legend bar. |
| Hourly bar chart | `hours = d.hourlyDistribution?.hours ?? d.wlb?.hours ?? []`; if `hours.length > 0`: `ui.chart` kind `bar`, height 150, labels 24 rotated `(i + 7) % 24` + `:00`, one series `Prompts by hour` color `accent`, values `hours[(i + 7) % 24]`. No title, legend config, or info icon. |
| Weekday/Weekend chart | Rendered only if `wlb` truthy AND (`wlb.weekdayHours?.length` OR `wlb.weekendHours?.length`). `ui.chart` kind `bar`, height 150, same rotated hour labels, series `Weekday` (`accent`, `weekdayHours[(i+7)%24]`) and `Weekend` (`status-danger`, `weekendHours[(i+7)%24]`). No legend/info copy; host bar limitation applies visually. |

### Calendar & Streaks section
- Inputs: `days = calendarActivity.days` filtered to non-null objects; `wlb` optional.
- Stat cards:
  - `Active days` = `formatNum(days.length)`
  - `Prompts in calendar` = `formatNum(sum(days[].requests))`
  - `Max prompts / day` = `formatNum(calendarActivity.maxRequests)`
  - `Busiest day` = `${busiest.date} (${busiest.requests})` where busiest = copy of days sorted by requests descending first element, or `—`; min width 170
  - `Avg focus` = `${Math.round(sum(days[].focusScore) / days.length)}%` or `0%` when no days
  - `Longest streak` = `${wlb?.maxStreak ?? 0}d`
  - `Longest break` = `${wlb?.maxBreak ?? 0}d`
- Table: rows sorted by `date` descending, take first 21: `{id: date, date, requests: asFiniteNumber(day.requests), focus: Math.round(focusScore) + "%"}`. Columns: `Date` full, `Prompts` 90 end, `Focus score` 100 end. Empty table displays `No calendar activity in this range.` (there is no calendar heatmap grid, legend, SVG, or per-day tooltip).

### Projects section
- Inputs: `projectOverview.projects` filtered to non-null objects (server already returned top 20 by `estimatedHours` descending).
- If rows length 0: `emptyState("No project data available in this range.")`; no page-level project header controls.
- Row mapping:
  - `id`: `${workspaceId ?? workspaceName ?? "project"}-${i}`
  - `name`: `workspaceName || "—"`
  - `hours`: `${asFiniteNumber(estimatedHours).toFixed(1)}h`
  - `prompts`: `formatNum(totalRequests)` — human-typed turns
  - `loc`: `formatNum(estimatedLoc)` — rendered for all projects (including zero), no conditional
  - `pattern`: `timePattern || "—"`
  - `stack`: `(languages ?? []).join(", ") || "—"` (raw lowercase labels from server)
  - `hotFiles`: `(topFiles ?? []).join(", ") || "—"`
  - `path`: `gitPath || ""` — computed but **not rendered in any column**
- Table columns: `Project` width 180, `Hours` 70 end, `Prompts` 80 end, `LoC` 80 end, `Work pattern` 150, `Tech stack` 160, `Hot files` full. Table defaults: sticky header, compact rows, `rowKey="id"`, no row-press handler. Empty message `No project data available in this range.`.

### Activity Summary section
- Main text (12px `text-weak`):
  `Work-life balance score ${Math.round(wlb?.score ?? 0)}/100 · weekend requests ${formatNum(wlb?.weekendReqs)} · weekday requests ${formatNum(wlb?.weekdayReqs)} · active span ${formatDuration((wlb?.avgSpanHours ?? 0) * 3_600_000)}`.
  With no WLB data this renders `0/100`, `0`, `0`, and `0 ms`.
- Secondary line (11px `text-weaker`), only when `calendarActivity.days[0]?.date` exists:
  `Latest calendar day: ${calendarActivity.days[0].date}`. Server sorts `days` ascending by date, so this is actually the **earliest** calendar day returned; label is current copy.

## Server Data and Calculations (`src/coach-service.ts`, core analyzers)

### RPC
- `getPatternsData` (`filterMethod` any object input/output). GUI calls `rpc("getPatternsData", { filter: buildWireFilter(filter, now) })`. `validateDateFilter` accepts wrapped `{filter}` or flat, validates `fromDate`/`toDate` as real `YYYY-MM-DD` calendar dates, trims `workspaceId` string, ignores other/source-tag keys, returns `undefined` if empty, throws on invalid values.
- Response bundle:
```
getPatternsData(f) => {
  hourlyDistribution: analyzer.getHourlyDistribution(f),
  heatmap: analyzer.getHeatmap(f),
  calendarActivity: analyzer.getCalendarActivity(f),
  projectOverview: analyzer.getProjectOverview(f),
  workLifeBalance: analyzer.getWorkLifeBalance(f)
}
```
No separate RPCs for these five methods are registered. All use `AnalyzerBase.filter`/`humanFilter` with local date comparisons: request timestamp must exist and `> 0`; `fromDate`/`toDate` compared against local `toDateStr(timestamp)` (`YYYY-MM-DD`). Filters never send `toDate` from the GUI.

### Turn basis (server)
- `isHumanTurn(request)` is `request.nonHumanKind == null`; any non-null kind marks an automated turn. `splitHumanTurns` returns human turns plus `turnBasis { humanTurns, automatedTurns, automatedByKind }` using `NON_HUMAN_KINDS = agent, relayed, subagent, skill, system, autopilot, meta, compaction, output`.
- `humanFilter(f)` = `splitHumanTurns(filter(f))`; used by hourly distribution, heatmap, calendar, WLB, and project typed measures. Project languages/top files/LoC use all in-range turns. `turnBasis` is returned on `heatmap`, `calendarActivity`, `projectOverview`, and `workLifeBalance` but not displayed.

### Work Hours / hourly / heatmap
- `getHourlyDistribution(f)`: `humanFilter(f).reqs`; `hours[24]` increments at local `getHours()`; also builds `byType[workType][hour]` using `request.workType || classifyWorkType(messageText)`. GUI only reads `hours`; `byType` unused.
- `getHeatmap(f)`: `humanFilter(f).reqs`; `heatmap[7][24]` increments at local `dow = getDay()`, `hour = getHours()`; `byType` per work type; `focusHeatmap = computeFocusHeatmap(reqs)`; returns `{heatmap, byType, focusHeatmap, turnBasis}`.
- **Heatmap focus**: for each request with timestamp, group by `(dow, hour, weekKey)` where `weekKey` is Sunday-start local date of `d` (`date - dayOfWeek`). For each week instance: active 5-minute buckets = `Set(floor(minute / 5))` (12 buckets per hour); instance score = `activeBuckets.size / 12 * 100`; cell focus = rounded average over all week instances for that `(dow, hour)` or 0 if none.
- **Heatmap combined color**: 50% normalized prompt count + 50% normalized focus, each normalized by page max (min 1), as above.

### Calendar
- `getCalendarActivity(f)`: `humanFilter(f).reqs`; `computeCalendarActivity(reqs)` groups by local date string; per day `{date, requests: count, focusScore, dow}` sorted ascending by date; `maxRequests` max count; returns with `turnBasis`.
- **Calendar focus score**: per day, sorted minute-of-day (`hours*60+minutes`); `spanStart`/`spanEnd` first/last; `spanBuckets = max(1, floor((spanEnd − spanStart)/15) + 1)`; active buckets = `Set(floor((m − spanStart)/15))`; `focusScore = min(100, round(activeBuckets.size / spanBuckets * 100))`. A single-prompt day → 100%. No `spanStart` when day absent (days only exist for active dates).

### Work-Life Balance
- `getWorkLifeBalance(f)`: `humanFilter(f)`; returns `null` when no human turns. Otherwise:
  - `computeTimeDistribution`: increments `hours[h]`, `weekdayHours[h]` vs `weekendHours[h]` (weekend = Sat/Sun via `getDay() === 0 || 6`), `weekdayReqs`/`weekendReqs`; `timeDistribution` buckets: lateNight `0–5`, earlyMorning `6–8`, workHours `9–17`, evening otherwise; `weekendRatio = weekendReqs / reqs.length`; `lateRatio = lateNight / reqs.length`; `sortedDays` distinct local date keys sorted.
  - `computeStreaks(sortedDays)`: max consecutive-day run (`gap === 1`); for non-consecutive gaps update `maxBreak = max(maxBreak, gap − 1)` and reset streak; single day → maxStreak 1, maxBreak 0.
  - `computeDaySpans(reqs)`: per date collect hour+minute/60; `avgStart` average first, `avgEnd` average last (defaults 9/17); `avgSpan = avgEnd − avgStart`.
  - `computeWeeklyVolume(reqs)`: ISO week labels sorted with weekday/weekend counts (`weeklyTrend`), returned but unused by page.
  - `computeBalanceScore`: start 100; `weekendRatio > 0.2` −20 else `> 0.1` −10; `lateRatio > 0.1` −20 else `> 0.05` −10; `maxStreak > 14` −15 else `> 7` −5; `avgSpan > 12` −15 else `> 10` −5; clamp 0..100.
  - Returned fields: `score, totalRequests, weekdayReqs, weekendReqs, weekendRatio, timeDistribution, hours, weekdayHours, weekendHours, avgStartHour, avgEndHour, avgSpanHours, maxStreak, maxBreak, activeDays, weeklyTrend, turnBasis`. Page uses score, maxStreak, maxBreak, weekendRatio, avgSpanHours, avgStartHour, avgEndHour, weekendReqs, weekdayReqs, hours fallback, weekdayHours/weekendHours.

### Projects (`getProjectOverview`)
- `filteredSessions(f)`: sessions matching workspace filter and `(lastMessageDate || creationDate)` inside date range (timestamp must exist/positive). Groups by `workspaceName`; entry id = first session's `workspaceId`; requests inside group are independently date-filtered by `fromDate`/`toDate` (skipping null timestamps) so boundary-spanning sessions contribute only in-range requests.
- Per workspace: `typed = reqs.filter(isHumanTurn)`; project omitted if `typed.length === 0`. Fields:
  - `workspaceName`, `workspaceId`, `totalRequests = typed.length`.
  - `estimatedHours`: group typed timestamps by local day; single turn day adds 5 minutes; multi-turn day adds `min(last − first ms / 60000, 720)` (12h cap); total minutes / 60 rounded to 1 decimal.
  - `languages` (all turns): weight per lowercase `codeBlock.language` summed over `[...aiCode, ...userCode].loc`; plus +1 per `editedFiles` entry whose lowercase extension maps through `extToLang`; sort weight desc, take 6, return lowercase labels.
  - `timePattern` (typed turns): weekend ratio (Sat/Sun) `> 0.4` → `mostly weekends`, `> 0.2` → `weekends + weekdays`, else `mostly weekdays`; then if evening ratio (`hour ≥ 18 || hour < 6`) `> 0.4` append `, evenings`, else if morning ratio (`6 ≤ hour < 12`) `> 0.4` append `, mornings`.
  - `topFiles` (all turns): count occurrences in `editedFiles` after shortening each path to last 2 `/`-separated segments; sort count desc, take 3.
  - `estimatedLoc` (all turns): sum `requestLoc(r)` = edit-telemetry added lines when request has exact edit index entry, else sum `aiCode[].loc`.
  - `gitPath`: `data.sessions[0]?.location || null`.
- Projects sorted by `estimatedHours` desc, sliced top 20. `turnBasis` = `splitHumanTurns(all requests across grouped workspaces).basis` (not rendered).

## Interactions and States
- **Load/navigation**: sidebar `Patterns` (`nav-patterns`) or restored `page` preference. On shell start, only first load runs `sync`; shell metadata + current Patterns payload fetched in parallel. Loading view as above. Cached result reused when revisiting page with same `range|workspaceId`.
- **Filter change**: global workspace/range change clears `state.pages`, increments generation, ensures current page loads again; previous in-flight results ignored by generation check; loading view shown because cache was cleared.
- **Sync/refresh**: re-syncs sessions and refreshes current page; existing page stays visible with `Refreshing Patterns` indeterminate bar; errors transition to error view with Retry.
- **Data refresh after external change**: only Sync, filter change, or page navigation when cache missing triggers re-fetch; there is no polling or background refresh.
- **Interactions within page**: none (no buttons, inputs, tabs, clickable rows, expandables, or popovers except native heatmap cell `help`; browser/OS tooltip behavior depends on host). Native charts may support host-level hover only if host provides it; page sets no tooltip handlers.
- **Empty/sparse payload**: sparse `{}` bundle still renders header + all sections; WLB cards omitted; heatmap 7×24 zero cells (`#1e1e1e`, empty text); hour chart omitted when `hourlyDistribution.hours` undefined (in real server response `hours` is always a 24-zero array, so chart renders with zeros); weekday/weekend chart omitted when WLB null; calendar stats all zeros/`—`/`0%`, table empty message; Projects empty card; Activity summary `0/100 · 0 · 0 · 0 ms`.

## API and Data Dependencies
| RPC | Input | Output fields | Notes |
|---|---|---|---|
| `getPatternsData` | `{filter: {fromDate?, workspaceId?}}`; `validateDateFilter` accepts flat too, rejects invalid dates/types, ignores unknown/source-tag keys | `{ hourlyDistribution: {hours:number[24], byType:Record<string,number[24]>}, heatmap: {heatmap:number[7][24], byType:Record<string,number[7][24]>, focusHeatmap:number[7][24], turnBasis}, calendarActivity: {days:{date,requests,focusScore,dow}[], maxRequests, turnBasis}, projectOverview: {projects: ProjectOverviewItem[], turnBasis}, workLifeBalance: WorkLifeBalanceResult \| null }` | Single RPC; all local; data-types mirror defines optional defensive shapes. |

`ProjectOverviewItem` fields: `workspaceName?, workspaceId?, totalRequests?, estimatedHours?, languages?, timePattern?, topFiles?, estimatedLoc?, gitPath?`. `WorkLifeBalanceResult` fields: `score?, totalRequests?, weekdayReqs?, weekendReqs?, weekendRatio?, timeDistribution?, hours?, weekdayHours?, weekendHours?, avgStartHour?, avgEndHour?, avgSpanHours?, maxStreak?, maxBreak?, activeDays?, weeklyTrend?`.

## Page Relationships, Privacy and Limitations
- **From:** sidebar Measure group `Patterns`; persisted page preference.
- **To:** no links or navigation actions on page.
- **Coupling:** global filter (`range`, `workspaceId`) applies to all five server methods; `hourlyDistribution`/`heatmap`/`calendarActivity`/`workLifeBalance` use human-turn filtering and share semantics with other human-turn measures; project `estimatedLoc` uses same `requestLoc` definition as Output/Code Output and Dashboard.
- **Privacy/network/LLM:** read-only local OpenCode session data parsed during `sync`; all analytics in-process; no network, telemetry, LLM, or file writes from this page. Remote rendering shows local-only notice.
- **Current limitations / deferred (upstream PRD items not implemented):**
  - No page-local range bar (7/28/90/180/All) or tab bar; uses global `7d/30d/90d/All` and all sections render together.
  - No Turn Basis note or info popups; server `turnBasis`/`byType` ignored.
  - No interactive 7×24 flame cells beyond static boxes/help; no gradient legend bar; heatmap text always white; columns scroll horizontally via `scrollX` frame.
  - No separate Hourly Activity title/info popup; chart rendered without title. Weekday/Weekend chart is a two-series bar payload but host bar limitation renders only first series; upstream fix (two mini-charts/combined series) not implemented.
  - No Weekly Trend stacked chart or title annotation (weekday/weekend/streak/break); only the WLB stat cards show streak/break/weekend share/day span.
  - Calendar is a stat row + 21-row table only: no contribution SVG grid, focus intensity colors, cell tooltips, legend, month/day labels, or lazy tab loading.
  - Projects only a table: no cards, relative-hours bar, conditional LoC hiding, colored language tags, path display (though `gitPath` is computed), hot-file heading, or expandable Explore detail with Tech Stack/Activity Summary.
  - No hover previews, per-project drilldowns, pagination, or clickable rows; no multi-source filter or breakdowns (OpenCode-only surface).

## Recreation Checklist and File Map
- [ ] `PAGE_DESCRIPTORS` entry `{id:"patterns", label:"Patterns", group:"Measure", icon:"grid-plus"}`; `renderPatternsPage(ctx)` renders header + 4 sections in order.
- [ ] Shell integration: cached `getPatternsData({filter})` page load, filter clearing, loading/error/Retry/refresh, preference restore.
- [ ] Work Hours: WLB stat cards with exact labels/fallbacks; heatmap header 7→6, Sun–Sat rows, 20×18 rotated boxes, 50/50 combined intensity, 6-stop flame interpolation, `#1e1e1e` empty, white count text, exact help tooltip, caption/legend text; hourly bar chart and two-series Weekday/Weekend bar chart conditions/heights/colors.
- [ ] Calendar & Streaks: 7 stat cards, 21-row date-desc table, empty message, focus %.
- [ ] Projects: empty card; table columns/widths/values; `id`, fallbacks (`—`, `0.0h`), no path column; empty message.
- [ ] Activity Summary: summary line with `formatDuration` active span; earliest-day line labeled `Latest calendar day` (preserve or fix with test).
- [ ] Server: `getPatternsData` bundle; `validateDateFilter`; human-turn filtering and exact heatmap/calendar/WLB/project formulas; `turnBasis` generation; top-20 project slice; sorting/rounding.
- [ ] Tests/QA mirror: `gui-pages.test.mjs` sparse render expects `Projects`; populated asserts `Work Hours`, `Calendar & Streaks`, `Project A`, `mostly weekdays`, `TypeScript, Rust`, heatmap key `cell-1-10` contains `4`, two charts with hourly series `Prompts by hour` value `4` at index 3 and Weekday/Weekend payload `[3,1]` at index 3 and index 4 `1`; `scripts/qa/coach_clickthrough.py` checks `Work Hours` and `Work hours, calendar and projects`.
- [ ] File map: `gui/page-patterns.ts` (all views + flame color), `gui/format.ts`, `gui/data-types.ts` (`PatternsData`, `HeatmapData`, `CalendarActivityData`, `ProjectOverviewItem`, `WorkLifeBalanceResult`), `gui/shell-controller.ts` (`fetchPage("patterns")`), `src/coach-service.ts` (`getPatternsData`), `src/core/analyzer-dashboard.ts`, `src/core/analyzer-timeline.ts`, `src/core/analyzer-patterns.ts`, `src/core/human-turns.ts`, `src/core/analyzer-base.ts`.
