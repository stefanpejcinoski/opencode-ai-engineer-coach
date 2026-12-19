# 06. Patterns (Activity Patterns)

> **Section:** Measure
> **Route key:** `patterns`
> **Source files:** `src/webview/page-patterns.ts`, `src/webview/turn-basis-note.ts`, `src/webview/shared.ts`, `src/webview/render.ts`, `src/core/analyzer-dashboard.ts` (heatmap, calendar), `src/core/analyzer-timeline.ts` (`getWorkLifeBalance`), `src/core/analyzer-patterns.ts` (`getProjectOverview`), `src/core/analyzer-base.ts`, `src/core/human-turns.ts`, `src/core/helpers.ts`, `src/core/types/analytics-types.ts`, `src/core/types/session-types.ts`, `src/webview/panel-rpc.ts`
> **Host availability:** Both (VS Code panel and Copilot app canvas); all data comes from pure analyzer RPCs.

## Overview
Activity Patterns shows **when**, **where**, and **how** the user works with AI coding assistants through three tabs:
1. **Work Hours** — a 7×24 flame-colored heatmap (day-of-week × hour) with per-cell prompt count and "focus" intensity, a Turn Basis note explaining which turns count, and (when there is typed activity) two charts: Hourly Activity and Weekly Trend (weekday vs weekend).
2. **Calendar** — a GitHub-style contribution heatmap of daily typed prompts with a focus score.
3. **Projects** — up to 20 project cards (one per workspace with at least one typed prompt) showing estimated hours, prompts typed, estimated LoC, work pattern, language tags, hot files, path, and an expandable "Explore more" detail.

A page-level time-range bar (Last 7 days, Last 4 weeks, Last 3 months, Last 6 months, All time) filters every tab. Only the Work Hours tab (a heatmap/metrics driven by human turns), the Calendar tab, and the typed-prompt measures of Projects exclude automated turns; code/output measures include every turn. This is explained in the Turn Basis note at the top of each tab.

## Layout and Regions

```
+-------------------------------------------------------------------------------------------+
| Activity Patterns                                                                         |
| [Last 7 days][Last 4 weeks][Last 3 months][Last 6 months][All time]                       |
| [Work Hours] [Calendar] [Projects]        <- .pattern-tabs                                |
|                                                                                           |
| WORK HOURS TAB                                                                            |
| TurnBasisNote: "Counts the N prompts you typed; M automated turns left out. (i)"          |
| +-------------------------------------------------------------------------------------+   |
| |     7  8  9 ... 23  0  1  2  3  4  5  6   (hour headers, 24 columns)                |   |
| | Sun [ ][ ][ ] ...                                                                   |   |
| | Mon ...                                                                             |   |
| | ... Sat                                                                             |   |
| | Less focus [ gradient bar ] Deep focus                                              |   |
| +-------------------------------------------------------------------------------------+   |
| +--------------------------------+  +--------------------------------+                     |
| | Hourly Activity (i)            |  | Weekly Trend (i)               |                     |
| | grouped bars weekday/weekend   |  | stacked bars + stats annotation|                     |
| | [wlbHoursChart, h=220]         |  | [wlbWeeklyChart, h=220]        |                     |
| +--------------------------------+  +--------------------------------+                     |
|                                                                                           |
| CALENDAR TAB                                                                              |
| TurnBasisNote                                                                             |
| +-------------------------------------------------------------------------------------+   |
| | Month labels; Mon/Wed/Fri labels; grid of rounded cells (SVG)                      |   |
| | Less [5 color swatches] More                                                        |   |
| +-------------------------------------------------------------------------------------+   |
|                                                                                           |
| PROJECTS TAB                                                                              |
| TurnBasisNote (adds "Lines of code, languages and hot files include every turn.")         |
| +-------------------------------------------------------------------------------------+   |
| | Project Name         12.5h  980 prompts  14.5K LoC  folder last2/segments          |   |
| | [========================= bar relative to max hours ========================]      |   |
| | [typescript] [python]  mostly weekdays, mornings                                    |   |
| | Hot files: file1.ts, file2.ts                                                       |   |
| | [Explore more]                                                                      |   |
| | (expanded) Tech Stack / Activity Summary table / Busiest Copilot Files              |   |
| +-------------------------------------------------------------------------------------+   |
+-------------------------------------------------------------------------------------------+
```

### Regions
1. **Heading** `<h1>Activity Patterns</h1>`.
2. **Range bar** `#patternsRange` (`.cons-range-bar`): five buttons, persisted module-level `activeRangeDays` default `0`.
3. **Tab bar** `#patternTabs` (`.pattern-tabs`): buttons `.pattern-tab` with `data-tab="hours" | "calendar" | "projects"`; persisted module-level `activePatternTab` default `'hours'`.
4. **Panels** `#tabHours`, `#tabCalendar`, `#tabProjects` (`.pattern-tab-panel`, `.active` for current). Only the active tab is rendered on initial load; Calendar/Projects render lazily on first click and cache in their panel (`calendarRendered`/`projectsRendered` flags).
5. Turn Basis note component `TurnBasisNote` at top of each tab.

## Controls and Fields

### Time range bar
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Range buttons (`.cons-range-btn` in `#patternsRange`) | Buttons `data-range` | `0` ("All time"); module-level, survives navigation/filter changes | `7` "Last 7 days", `28` "Last 4 weeks", `90` "Last 3 months", `180` "Last 6 months", `0` "All time" | No disabled states on this page. Clicking sets `activeRangeDays`, updates active class, resets `calendarRendered`/`projectsRendered` to false, and re-renders only the **currently active** tab (see edge cases for stale hidden tabs). Filter sent to RPCs = `{...currentFilter (workspaceId, harness)}` plus `fromDate = today minus N days` (`toISOString().slice(0,10)`) when N > 0; no `toDate`. |

### Tab bar
| Control | Panel | Behavior |
|---|---|---|
| `Work Hours` (`data-tab="hours"`, default) | `#tabHours` | Rendered immediately on page load/range change when active. |
| `Calendar` (`data-tab="calendar"`) | `#tabCalendar` | First click renders `renderCalendarTab()` (loading spinner → fetch → render); later clicks just toggle panels. |
| `Projects` (`data-tab="projects"`) | `#tabProjects` | First click renders `renderProjectsTab()`; later clicks toggle. |

### Work Hours tab controls
| Control | Behavior/Notes |
|---|---|
| Info icon on "Hourly Activity" (`tabindex="0"`, `role="button"`, `aria-label="Hourly activity info"`) | Popup text: "Compares the prompts you typed by hour of the day on weekdays vs. weekends. Helps identify your most productive coding hours." |
| Info icon on "Weekly Trend" (`aria-label="Weekly trend info"`, popup class `info-popup-right`) | Popup text: "Shows the prompts you typed each week, split by weekday and weekend. Useful for spotting changes in work cadence over time." |
| Turn Basis info icon (inside TurnBasisNote, only when automated turns > 0; `aria-label="Turns left out"`) | Popup begins "Left out: turns the harness logged as sent by something other than you. They show when your agents ran, not when you worked." then one `.turn-basis-kind` line per non-human kind with count > 0, sorted descending by count. Popup hidden until hover/focus (verified in e2e). |

### Calendar tab controls
| Control | Behavior/Notes |
|---|---|
| Day cell `<rect data-date="YYYY-MM-DD">` | Static SVG cell with `<title>` tooltip: `"{date}: {requests} prompts, {focusScore}% focus"` for days with data, else `"{date}: no activity"`. No click handler. |
| Legend | "Less" + 5 color swatches (`var(--surface-2,#161b22)`, `#6b2000`, `#b33a00`, `#e06010`, `#ffaa20`) + "More". |

### Projects tab controls
| Control | Behavior/Notes |
|---|---|
| `.proj-explore-btn` ("Explore more" / "Collapse") | Toggles the project's `.proj-explore-detail` (`#explore-{workspaceId}`, initially `display:none`). First expand renders the detail: Tech Stack, Activity Summary table, Busiest Copilot Files (if any), and changes label to "Collapse"; second click hides and restores label "Explore more". |

## Data Displayed

### Which turns count (Turn Basis)
- **Rule (`isHumanTurn`):** a turn counts as typed unless its parser recorded a `nonHumanKind`. A turn with `nonHumanKind == null` is human; any value marks it non-human.
- **Non-human kinds** (`NON_HUMAN_KINDS`, in dashboard order): `agent`, `relayed`, `subagent`, `skill`, `system`, `autopilot`, `meta`, `compaction`, `output`.
- **Display labels** (`turn-basis-note.ts`): `agent` → "Sent by another agent"; `relayed` → "Relayed from another session"; `subagent` → "Sub-agent prompts from a parent agent"; `skill` → "Skill instructions"; `system` → "Sent by the harness"; `autopilot` → "Autopilot continuations"; `meta` → "Context the harness added"; `compaction` → "Compaction summaries"; `output` → "Command output".
- **Note text:** `turnBasisSummary(basis)` → "Counts the {formatNum(N)} {prompt|prompts} you typed; {formatNum(M)} {automated turn|automated turns} left out." (or without the second clause when M = 0). TurnBasisNote renders nothing if `basis` is absent.
- **Where human turns are used:**
  - Work Hours heatmap counts (`getHeatmap`), focus heatmap, Hourly Activity, Weekly Trend and the Turn Basis counts (`getWorkLifeBalance` also uses human turns, but the page takes the note from `getHeatmap.turnBasis`).
  - Calendar day counts/focus (`getCalendarActivity`).
  - Projects: `totalRequests` ("prompts"), `estimatedHours`, `timePattern` and the card's inclusion (project omitted if zero typed turns). Turn Basis counts are over all requests in matching sessions in range (before per-project split).
- **Where every turn is included:** Projects `languages`, `topFiles`, `estimatedLoc` (the note adds "Lines of code, languages and hot files include every turn."). Dashboard, Timeline and Output count every turn (per docs; verified in their analyzers using `filter()` not `humanFilter()`).
- Per docs (`docs/content/measure/patterns.md`), a message that is only code, a URL, a quote or an attachment, or a slash command still counts as typed; only turns the harness explicitly logged as sent by something else are excluded.

### Work Hours tab
**Heatmap grid (`#heatmapGrid`)**
- 7 rows for weekdays in `DAY_NAMES` order: Sun, Mon, Tue, Wed, Thu, Fri, Sat (matches JS `getDay()` index).
- 24 columns rotated to start at `DAY_START = 7`: column i shows hour `h = (i + 7) % 24` (7, 8, …, 23, 0, 1, …, 6). Header cells display the bare hour number `7`…`6`.
- Cell value `v = heatmap[dow][hour]` = typed prompts in that weekday/hour; `focus = focusHeatmap[dow][hour]` = focus score 0–100.
- **Focus score computation (Minute Coverage):** for each (weekday, hour, week-instance) gather request timestamps; split the hour into 12 five-minute buckets; a bucket is active if ≥1 request falls in it; instance score = `activeBuckets / 12 * 100`; cell focus = rounded average across all week instances for that cell (0 if none).
- **Cell color:** `combined = (v / maxVal) * 0.5 + (focus / maxFocus) * 0.5`, where `maxVal = max(1, heapmap max)` and `maxFocus = max(1, focusHeatmap max)`. `flameColor(t)` maps 0 → `rgba(30,30,30,0.3)`; otherwise linear interpolation across 6 RGB stops: `[60,20,10]`, `[140,40,10]`, `[200,80,10]`, `[240,150,20]`, `[255,210,60]`, `[255,255,160]`. Text color black when `combined > 0.55`, else white. Cell text = `String(v)` when v > 0, else blank.
- **Cell tooltip:** `"{Day} {hour}:00 — {v} prompts, {focus}% focus"` (e.g. "Sun 7:00 — 3 prompts, 60% focus").
- **Legend:** `.heatmap-flame-legend` with text "Less focus" … gradient bar … "Deep focus".
- **Empty state:** Heatmap still renders a full 7×24 grid of zero-value cells when there is no data; WLB charts are omitted (see below).

**Hourly Activity chart (`#wlbHoursChart`, height 220)**
- Rendered only when `getWorkLifeBalance` returns non-null (requires ≥1 human turn in range); otherwise omitted along with Weekly Trend (just the heatmap + note remain).
- Chart title "Hourly Activity" + info icon; Chart.js grouped bar; labels rotated to start at 7: `"{hour}:00"` for hours 7..23, 0..6 (array rotated by 7).
- Datasets: `Weekday` (`weekdayHours`, blue `#58a6ff` with `80` alpha, border blue) and `Weekend` (`weekendHours`, red `#f85149` with `80` alpha, border red). Legend top; x ticks max 12; y beginAtZero.

**Weekly Trend chart (`#wlbWeeklyChart`, height 220)**
- Title "Weekly Trend" + info icon; stacked bar; labels = ISO week labels (`YYYY-Www`) sorted ascending; datasets `Weekday` (blue, borderRadius 2) and `Weekend` (red, borderRadius 2).
- Chart.js title (visible annotation, muted 11px): `"Weekday: {formatNum(weekdayReqs)} | Weekend: {formatNum(weekendReqs)} | Streak: {maxStreak}d | Break: {maxBreak}d"`.
- Legend top; x stacked ticks max 10; y stacked beginAtZero.
- Server fields `score`, `timeDistribution`, `hours`, `avgStartHour`, `avgEndHour`, `avgSpanHours`, `activeDays`, `weekendRatio`, `totalRequests` and `turnBasis` are computed and returned by `getWorkLifeBalance` but **not displayed** on the page (the e2e test named "shows work-life balance score" only checks that the page mentions Work Hours/day labels). Work-life balance score formula: starts at 100; −20 if weekend ratio > 0.2 else −10 if > 0.1; −20 if late-night (00:00–05:59) ratio > 0.1 else −10 if > 0.05; −15 if max streak > 14 days else −5 if > 7; −15 if average daily span > 12h else −5 if > 10h; clamped 0–100.
- Additional WLB definitions: weekday = Mon–Fri (`getDay()` not 0/6), weekend = Sat/Sun; max streak/break computed over distinct sorted days with timestamps; weekly volume buckets typed prompts by ISO week into weekday/weekend counts.

### Calendar tab
- **Data:** `getCalendarActivity` returns `days: {date, requests, focusScore, dow}[]`, `maxRequests`, `turnBasis` (typed prompts only). `getHeatmap` is fetched in parallel only to supply `focusHeatmap`, but `renderCalendarHeatmap(calendar, _focusHeatmap)` **ignores the heatmap argument**; coloring uses `calendar.days[].focusScore`.
- **Calendar day focus score:** for each day, sort prompt minutes-of-day; `spanStart`/`spanEnd` = first/last typed prompt of the day; `spanBuckets = max(1, floor((spanEnd - spanStart)/15) + 1)`; active 15-minute buckets = `floor((m - spanStart)/15)`; `focusScore = min(100, round(activeBuckets.size / spanBuckets * 100))`.
- **SVG grid:** first/last day padded to full weeks (Sunday start); `cellSize = 13`, `cellGap = 3`, `labelWidth = 30`, `monthLabelHeight = 18`; width = `30 + weeks*16`, height = `18 + 7*16`. Day-of-week labels only Mon, Wed, Fri at x=0. Month labels (Jan…Dec) printed at the top of the first week of each new month. Each cell is a rounded `<rect rx="2" ry="2" fill=... data-date="YYYY-MM-DD">` with a `<title>` tooltip (HTML-escaped).
- **Intensity:** for a day with data, `intensity = (requests / maxRequests) * 0.6 + (focusScore / 100) * 0.4`; otherwise 0. Color scale `calendarFlameColor`: `<=0` `var(--surface-2,#161b22)`; `<0.25` `#6b2000`; `<0.5` `#b33a00`; `<0.75` `#e06010`; else `#ffaa20`.
- **Empty state:** if `calendar.days.length === 0`, renders "No activity data available." (muted, padded) after the TurnBasisNote (which is still rendered).

### Projects tab
**Server (`getProjectOverview`)**
- Uses `filteredSessions(f)` (sessions whose `lastMessageDate || creationDate` falls in range, matching workspace/harness) and groups by `workspaceName` (entry id = first session's `workspaceId`).
- Requests inside each project are separately date-filtered by `fromDate`/`toDate` (excludes null timestamps) so sessions spanning the range boundary only count in-range requests.
- A project is included only if it has at least one typed (human) turn in range. Sorted by `estimatedHours` descending, sliced to top 20.
- `turnBasis` = splitHumanTurns over all filtered projects' requests (note in UI).
- Card model fields (`ProjectOverviewItem`): `workspaceName`, `workspaceId`, `totalRequests` (typed turns count), `estimatedHours` (typed turns; see formula), `languages` (all turns, max 6), `timePattern` (typed turns), `topFiles` (all turns, max 3 short paths), `estimatedLoc` (all turns), `gitPath` (`data.sessions[0]?.location || null`).

**Project card elements**
| Element | Class | Format / Definition |
|---|---|---|
| Project name | `.proj-name` | `workspaceName`. |
| Estimated hours | `.proj-hours` | `"{estimatedHours}h"`. **Formula:** group typed turns by day; if a day has 1 turn add 5 minutes; else add `min(lastTs - firstTs in minutes, 12*60)` (capped 12h/day); sum across days, convert to hours, round to 1 decimal. |
| Prompts | `.proj-requests` | `"{formatNum(totalRequests)} prompts"` — count of typed turns. |
| Estimated LoC | `.proj-loc` (only if `estimatedLoc > 0`) | `"{formatNum(estimatedLoc)} LoC"` — sum of `requestLoc` over every request (exact edit-added lines if edit telemetry exists, else AI code block lines). |
| Git path | `.proj-git` (only if `gitPath`) | Folder emoji `📁` + last 2 `/`-separated segments of `gitPath`; hover title = full `gitPath`. |
| Relative hours bar | `.proj-bar-track` > `.proj-bar-fill` | Width = `round(estimatedHours / maxHours * 100)%` where `maxHours = max(1, max estimatedHours across projects)`. |
| Language tags | `.proj-tags` > `.lang-tag` | Up to 6 languages, sorted by weight descending. Weight: sum of `loc` per lowercase `codeBlock.language` across `[...aiCode, ...userCode]` for every request, plus +1 per edited file mapped via extension (`extToLang`). Colors from `LANG_COLORS` (typescript, javascript, python, rust, go, java, c#, c++, c, swift, kotlin, ruby, php, html, css, scss, vue, svelte, shell, sql, dart, scala, markdown, json, yaml, toml, terraform, bicep, docker, lua, r; fallback `#6e7681`). Tag shows raw lowercase language string. |
| Work pattern tag | `.proj-time-tag` | `timePattern` from typed turns: weekend ratio (Sat/Sun) `>0.4` → "mostly weekends", `>0.2` → "weekends + weekdays", else "mostly weekdays"; then if evening (hour ≥18 or <6) ratio >0.4 append ", evenings", else if morning (6 ≤ hour < 12) ratio >0.4 append ", mornings". |
| Hot files | `.proj-top-files` ("Hot files:" + comma-separated `<code>` items) | Up to 3 most frequently edited files (by count of appearance in `editedFiles` across every request in the project), each shortened to last 2 path segments; omitted if empty. |
| Explore button | `.proj-explore-btn` | "Explore more" ↔ "Collapse". |
| Explore detail | `.proj-explore-detail#explore-{workspaceId}` | Hidden by default; renders: **Tech Stack** heading with language tags (or "No language data"), **Activity Summary** compact table (rows: Estimated Hours, Prompts You Typed, Estimated LoC, Work Pattern, optional Path full `gitPath` in code style), and if hot files exist **Busiest Copilot Files** ordered list of the same hot files (up to 3). |

**Empty state:** if `overview.projects.length === 0`, renders TurnBasisNote + "No project data available." (muted, padded).

## Interactions

### Page load
- **Trigger:** Navigate to Patterns (sidebar) or workspace/harness filter change.
- **Behavior:** Renders heading, range bar (active range), tabs, and empty panels; renders the persisted active tab: hours (default) calls `getHeatmap(filter)` and `getWorkLifeBalance(filter)` in parallel via `Promise.all` after a spinner; calendar calls `getCalendarActivity(filter)` + `getHeatmap(filter)`; projects calls `getProjectOverview(filter)`. Panels for inactive tabs remain empty (no fetch) until clicked.
- **Success:** Heatmap + note (+ WLB charts when WLB non-null) render; tabs switch instantly once cached.
- **Failure:** A rejected RPC during the initial render rejects the `renderPatterns` promise and triggers the page error boundary ("⚠️ Failed to render Patterns" + message + reload hint). There are no per-tab fallbacks. Lazy tab renders triggered from click handlers run in un-caught async IIFEs (`void (async () => {...})()`), so a failure there is an unhandled rejection (spinner stays; no boundary UI) — observed in code.

### Switch tab
- **Trigger:** Click Work Hours / Calendar / Projects.
- **Behavior:** Removes active class from all tabs/panels, activates clicked tab and its panel, sets `activePatternTab`. If Calendar/Projects not yet rendered for the current range, sets its rendered flag and awaits its renderer (spinner shown inside panel).
- **Success:** Panel content appears; switching back preserves previously rendered content without refetch.
- **Failure:** Lazy tab render rejection is an unhandled promise rejection (spinner remains; no boundary UI) — observed in code.

### Change time range
- **Trigger:** Click a range button.
- **Behavior:** Updates `activeRangeDays` and active class; resets `calendarRendered = false`, `projectsRendered = false`; re-renders only the currently active tab with a new `fromDate`.
- **Success:** Active tab's data updates to the new range; future switches to Calendar/Projects re-fetch with the new range.
- **Failure:** Range-change click runs an un-caught async IIFE; RPC rejection is an unhandled promise rejection (spinner remains; no boundary UI) — observed in code.
- **Observed edge case:** If the active tab is Calendar or Projects when the range changes, the hidden Work Hours panel is not re-rendered (and tab click does not re-render hours), so returning to Work Hours shows stale heatmap/WLB data from the old range until page reload or filter change.

### Expand project details
- **Trigger:** Click "Explore more" on a project card.
- **Behavior:** Shows `#explore-{workspaceId}` (or hides if visible), toggles button text between "Collapse" and "Explore more"; renders Tech Stack / Activity Summary / Busiest Copilot Files on first expand using the already-fetched overview.
- **Success:** Detail panel visible; collapse hides without refetch.
- **Failure:** If project not found in overview (shouldn't occur), renders "No data".

### Hover/focus info popups and heatmap tooltips
- **Trigger:** Hover/focus info icons; hover heatmap cell or calendar cell.
- **Behavior:** CSS-driven info popup visibility (test asserts hidden until `.info-icon` focused, then visible); native `title` tooltips for heatmap cells and `<title>` for calendar rects.
- **Success:** Explanatory text/tooltip shown.
- **Failure:** None.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getHeatmap` → `DashboardAnalyzer.getHeatmap` | Work Hours tab render; Calendar tab render (parallel, result unused for color) | Flat `DateFilter` (`fromDate`, `workspaceId`, `harness`) | `HeatmapData { heatmap: number[7][24], byType: Record<WorkType, number[7][24]>, focusHeatmap: number[7][24], turnBasis }` | Typed prompts only (`humanFilter`). `byType` returned but not rendered on this page. |
| `getWorkLifeBalance` → `TimelineAnalyzer.getWorkLifeBalance` | Work Hours tab render | `DateFilter` | `WorkLifeBalanceResult \| null` | `null` when no typed prompts in range (charts omitted). Typed prompts only. |
| `getCalendarActivity` → `DashboardAnalyzer.getCalendarActivity` | Calendar tab render | `DateFilter` | `CalendarActivityData { days[{date, requests, focusScore, dow}], maxRequests, turnBasis }` | Typed prompts only. Days sorted by date. |
| `getProjectOverview` → `PatternsAnalyzer.getProjectOverview` | Projects tab render | `DateFilter` | `ProjectOverviewData { projects: ProjectOverviewItem[], turnBasis }` | Typed turns for hours/prompts/work pattern/inclusion; all turns for languages/hot files/estimated LoC. Top 20 projects by estimated hours. |

No feature flags affect this page. All four RPCs are enabled in both hosts.

## Page Relationships
- **From:** Sidebar "Patterns" link under Measure (between Burndown [flag] and Curiosity).
- **To:** No outbound page links on this page (tabs are in-page). Sidebar navigation remains available.
- **Data coupling:** Shares global `currentFilter` (workspace/harness). Shares analyzer human-turn semantics with other pages that display TurnBasis notes (e.g. Dashboard/Timeline/Output count every turn, per docs; Patterns counts only human turns for activity measures), and shares `getHeatmap` with the Anti-Patterns work-hours rule (`workHoursPenalty` penalizes turns at hour <5 or weekends on typed turns) and `getWorkLifeBalance` with Timeline's work-life analysis (returned data reused elsewhere per analyzer). `requestLoc` matches Dashboard AI LoC and Output Code Output.

## Business Rules and Edge Cases
- **Turn filtering is the defining rule:** All Work Hours counts, focus scoring, Calendar counts/focus, and Projects hours/prompts/time pattern count only `isHumanTurn(request)` (no `nonHumanKind`). Automated turns still contribute to Turn Basis "left out" counts and to Projects languages/hot files/estimated LoC. A project with zero typed prompts in range is not listed even if automated turns exist.
- **Range semantics:** `fromDate` only; inclusive date comparison against local `toDateStr(timestamp)`. Heatmap/calendar include requests with timestamps in range matching workspace/harness. Sessions for Projects are pre-filtered by last activity date, then requests are filtered again by timestamp, so a session whose last message is in range but whose earlier requests are before `fromDate` contributes only in-range requests.
- **Heatmap rotation and labels:** Columns start at 7:00 and wrap to 06:00; rows are Sun–Sat by JS local day; times use the browser local timezone.
- **Focus definitions differ by tab:** Work Hours focus = average over week-instances of 5-minute bucket coverage within each hour (max 12 buckets → 100). Calendar focus = 15-minute bucket coverage across each day's first-to-last typed prompt span (a single-prompt day yields 1/1 = 100%).
- **Heatmap combined intensity:** 50% normalized prompt count + 50% normalized focus; max normalization is per-page max across the 7×24 grid (or 1 if all zero).
- **WLB missing state:** Charts are omitted when no typed turns in range (WLB returns null); heatmap and TurnBasisNote still render ("Counts the 0 prompts you typed...").
- **Calendar empty state:** "No activity data available." when `days` empty.
- **Projects empty state:** "No project data available." when no project has typed turns in range; TurnBasisNote still shown above it.
- **Projects detail terminology mismatch:** Card label is "Hot files:" while expanded section heading is "Busiest Copilot Files" (even for non-Copilot harnesses; copy only).
- **Projects path label:** `gitPath` shown as last two path segments on card, full path in explore detail table row "Path"; title attribute carries full path. Value comes from `Session.location` of the first session in the workspace group, not a stored git remote.
- **Language tag colors:** Raw lowercase language strings from code blocks or extension mapping; unknown extensions fall back to grey tag.
- **Stale hidden tab edge case:** Range changes re-render only the active tab; other tabs' rendered flags are reset so Calendar/Projects reload on next visit, but Work Hours has no such flag and can show previous range data when you switch back after changing the range on another tab.
- **Docs discrepancies:**
  - `docs/content/measure/patterns.md` says the Work Hours heatmap "color intensity indicates how many focused prompts you typed" — code combines normalized prompt count 50/50 with a separate focus score (5-minute bucket coverage).
  - Docs describe the Weekly chart as "Weekly volume — the prompts you typed per week, split by weekday vs weekend", matching code; docs do not mention the WLB score (also not displayed).
  - Docs describe "Activity summary table with key metrics" (matches explore detail) but do not list the exact rows or the relative-hours bar.
  - Docs Project bullet order differs slightly (cards show hours, prompts, LoC, path, bar, tags, hot files; estimated LoC is "generated, by every turn" — matches code).
- **Docs confirm:** "A note at the top of each tab says how many prompts it counts and how many turns it left out; hover the ⓘ to see them by kind." Code matches (`TurnBasisNote` rendered in all three tabs; Projects adds the detail sentence).
- **Accessibility:** Info icons are focusable with `role="button"` and `aria-label`; heatmap cells use `title` only (no keyboard focus); calendar cells use SVG `<title>`; project expand buttons are native buttons; tab buttons lack `role="tab"`/`aria-selected` attributes.

## Recreation Checklist
- [ ] Route key `patterns`, page heading "Activity Patterns", sidebar label "Patterns" under Measure.
- [ ] Range bar with 7/28/90/180/0 labels, module-level persistence, `fromDate`-only filter using today minus days.
- [ ] Tabs Work Hours / Calendar / Projects with module-level persistence and lazy render of Calendar/Projects.
- [ ] Turn Basis note component: summary sentence, ⓘ popup only when automated > 0, labels and ordering for all nine `NonHumanKind` values, `detail` sentence on Projects tab.
- [ ] Work Hours heatmap: 7×24 rotated from 7:00, combined prompt+focus flame color, black/white text threshold, cell count text, exact tooltip format, "Less focus"/"Deep focus" legend, stats header.
- [ ] Hourly Activity grouped bar (rotated labels 7:00→6:00, Weekday blue / Weekend red, info popup); Weekly Trend stacked bar with title annotation `Weekday: … | Weekend: … | Streak: Nd | Break: Nd` and info popup; both omitted when WLB null.
- [ ] Calendar SVG heatmap: week padding Sunday start, 13 px cells, Mon/Wed/Fri labels, month labels, intensity 60/40 with calendar day focus score, 5-color scale, tooltips, legend, empty message.
- [ ] Projects: top 20 by estimated hours, inclusion only with typed prompts; card fields and formats (hours 1 decimal, prompts `formatNum`, LoC if >0, last-2 path segments with full title, relative bar width, up to 6 language tags with color map, work pattern thresholds, up to 3 hot files); Explore/Collapse detail with Tech Stack, Activity Summary rows, Busiest Copilot Files; empty message.
- [ ] Exact server formulas: heatmap counts/focus, calendar focus, balance score (returned but not shown), estimated hours (5 min single, capped 12h/day span), work pattern thresholds, language weighting (+1 per edited file via extension map), top files last-2-segments frequency.
- [ ] Human-turn filtering only for activity measures; every-turn inclusion for project code/languages/hot files; note reflects this.
- [ ] Error boundary on RPC failures; loading spinners per tab.
