# 02. Timeline

> **Section:** Observe
> **Route key:** `timeline` (sidebar `[data-page="timeline"]`; browser address `#view=day|week|range|families&…`; nav-hint `YYYY-MM-DD` or `view=…&date=…&session=…&family=…`)
> **Source files:** `src/webview/page-timeline.ts`, `src/webview/timeline-date-picker.ts`, `src/webview/styles-timeline.css`, `src/core/timeline-model.ts`, `src/core/timeline-range.ts`, `src/core/timeline-text.ts`, `src/core/timeline-links.ts`, `src/core/analyzer-timeline.ts`, `src/core/types/timeline-types.ts`, `src/core/types/session-timeline-types.ts`, `src/core/types/call-timeline-types.ts`, `src/core/fork-ownership.ts`, `src/core/codex-fork-usage.ts`, `src/core/session-workspace-meta.ts`, `src/core/session-labels.ts`, `src/core/secret-scrub.ts`, `src/core/cache.ts` (`loadTimelineTextFromDisk`), `src/webview/panel-rpc.ts`, `src/webview/app.ts`, `src/core/analyzer.ts` (`getSessionTimeline`), `src/core/call-timeline.ts`, `src/core/call-timeline-chart.ts`, `src/core/context-timeline.ts`, `src/core/cli-turn-context.ts`, `src/core/agent-compaction.ts`, `docs/content/observe/timeline.md`, `tests/e2e/timeline.spec.ts`, `tests/e2e/timeline-range.spec.ts`, `tests/vscode/suite/families.spec.ts`
> **Host availability:** Both (VS Code dashboard panel and GitHub Copilot app canvas — the page renders from the shared webview bundle and depends only on pure RPC handlers `getTimelineData` / `getTimelineSessionText`, which the canvas host answers from the same `panel-rpc.ts` dispatch; neither is agent-only).

## Overview

The Timeline visualises **when agents worked, when they waited on the user, who sent each turn, and how delegated work (session families) went**. It shows the loaded date range as lanes (one per session) in four views:

- **Day** — one local calendar day.
- **Week** — a Monday-to-Sunday week.
- **Range** — a user-picked span of whole local days, both ends included, maximum **92 days**.
- **Families** — a range-wide view of each delegation (a coordinator session plus every session it started, directly or through children) judged as a whole: cost, whether the user stepped in, and fan-out.

Every sentence states only what the logs show; it never guesses cause. The page loads counts and timings only (no prompt/response text). Prompt, question and permission text is read again from the local log **on demand** for one lane at a time ("Show prompts and questions"), scrubbed, and never leaves the local page.

The page is fed by the sidebar's global filters (date range, workspace, harness). Its own controls (view, group, colour, lane filters, mask, family filters, local date/navigation) are page-local and recomputed in the webview from the one `getTimelineData` response.

---

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ h1 "Timeline"                                                                         │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ TOOLBAR  #tlx-root .tlx-bar                                                           │
│  [‹] [Apr 30, 2026 ▾] [›]   [Day|Week|Range|Families]  Group [Session tree|Flat]      │
│  Color [Family|Harness]  ☐ Mask names                                                 │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ RANGE NOTE (Range view only, when capped and/or > 31 days)  #tlxRangeNote            │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ FILTER BAR (Day/Week/Range only)  .tlx-filters role=search                            │
│  Filter [All harnesses ▾] [Repository or model…]                                     │
│  ☐ only session families ☐ you typed in it ☐ waited on you ☐ used sub-agents         │
│  ☐ hide one-turn sessions  [Clear]   "6 of 6 sessions shown [· KPIs, callouts…]"     │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ DAY STRIP  #tlxStrip                                                                  │
│  "Pick a day · Turns per day · you vs automated · 2026-05-01 → 2026-05-31" [Turns|     │
│   Agent hours]                                                                        │
│  ▁ ▃ █ ▅ …   (one bar button per loaded active day; selected/highlighted)            │
│  legend + "Selected day 2026-05-03: 5 typed · 6 automated · 3.9 agent-hours"          │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ CALLOUTS  #tlxInsights role=note  "What happened on 2026-05-03"                      │
│  • bullet 1 (unattended)  • bullet 2 (credits)  • bullet 3 (waiting on you)           │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ KPI CARDS  #tlxKpis  (6 cards)                                                        │
│  Agent time | Turns you typed | Agent time per prompt | Longest unattended |          │
│  Waiting on you | Peak parallel sessions                                              │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ LEGEND  .tlx-legend                                                                   │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ LANES  #tlxLanes tabindex=0                                                           │
│  ▾ Family header  Coordinator · repo · 5 sessions shown  | 5 you · 1 automated | …    │
│    └─ ● Coordinator  [Copilot App] [gpt-5.4]  coordinator · 3 children · …   ▮▮─▮ ●◆  │
│       └─ ● Child    …                                                        ┆       │
│  axis ticks …                                                     fork note .tlx-fork │
├───────────────────────────────────────┬──────────────────────────────────────────────┤
│ IMPACT BY SESSION FAMILY  #tlxImpact  │ DETAIL PANEL  #tlxDetail aria-live=polite     │
│ table: Family | You/auto | Agent time │  name + selected chip                          │
│ | Unattended | Credits | Share        │  role · repo · branch                          │
│ (clickable rows)                      │  harness · model · first–last · origin · fork  │
│ footer: Child sessions: …             │  4 mini KPIs (you/auto, agent time, cr, subs)  │
│                                       │  turns table OR no-turn note                   │
│                                       │  show prompts and questions section #tlxText   │
│                                       │  links: parent / fork source / child / family  │
│                                       │         / Context Health › Prompt Cache etc.   │
├───────────────────────────────────────┴──────────────────────────────────────────────┤
│ <details id="tlxHow"> "How these numbers are measured" (collapsed)                    │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ CALENDAR DIALOG #tlxCal (overlay under the date button, only when open)               │
│  [A day | A range] [✕]                                                                │
│  [‹] May 2026 [›]                                                                     │
│  Mo Tu We Th Fr Sa Su  ×6 weeks (activity dots, disabled outside loaded range)        │
│  status line #tlxCalStatus        [Today] [Last 7 days] [Last 30 days] [This month]   │
│  key hint: turns that day · ← → ↑ ↓ day or week · Page Up/Down month · Enter · Esc    │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**Region list**

| Region | Element IDs / classes | Shown when | Purpose |
|---|---|---|---|
| Page title | `<h1>Timeline</h1>` | Always (initial shell) | Page heading |
| Toolbar | `.tlx-bar`, `#tlxPrev`, `#tlxNext`, `#tlxDateLabel` / `#tlxCal`, `#tlxView`, `#tlxGroup`, `#tlxColor`, `#tlxMask` | After data load | Date navigation, view/group/colour switches, name masking |
| Range note | `#tlxRangeNote` | Range view when capped and/or > 31 days | Explains 92-day cut and density warning |
| Filter bar | `.tlx-filters` | Day/Week/Range only (hidden in Families) | Lane filters and shown-count |
| Calendar | `#tlxCal` | While date picker is open (non-Families) | Pick a day or range, quick ranges, keyboard calendar |
| Day strip | `#tlxStrip` | Day/Week/Range when at least one lane matches; also rendered above the "no matches" empty state | Pick a day, per-day turns/agent-hours bars |
| Callouts | `#tlxInsights` | When lanes exist | Three log-based findings |
| KPI cards | `#tlxKpis` | When lanes exist | Six summary metrics |
| Legend | `.tlx-legend` | When lanes exist | Bar, marker, connector meanings and keyboard hint |
| Lanes | `#tlxLanes` | When lanes exist | Session lanes in tree or flat grouping; family headers; connectors; axis; fork note |
| Impact table | `#tlxImpact` | When lanes exist | Families ranked by credits with bars and share |
| Detail panel | `#tlxDetail`, `#tlxText` | When lanes exist | Selected lane's facts, turns table, prompts/questions reader, links |
| How-measured disclosure | `details#tlxHow` | Always once sessions exist (all views) | Collapsed metric definitions |
| Families header/how-to | `.howto` | Families view with ≥1 family | Explanation of family, verdicts and reading order |
| Families insights | `#tlxFamilyInsights` | Families view with ≥1 family | "What your families show" bullets |
| Families KPIs | `#tlxFamilyKpis` | Families view with ≥1 family | Six range-wide family metrics |
| Verdict chips | `.vfs` | Families view with ≥1 family | Filter families by verdict |
| Families filters | `.tlx-filters` (no role=search) with `#tlxFamilyQuery`, `#tlxFamilySort`, `#tlxFamilyMin`, `#tlxFamilyCount` | Families view with ≥1 family | Search/sort/min-size/count |
| Families list | `.flist#tlxFamilyList` | Families view with ≥1 family | Ranked family rows |
| Families aside | `#tlxFamilyDetail` | Families view with ≥1 family | Selected family's verdict, KPIs, tree table, "Open on the Timeline" |
| No-families state | `#tlxNoFamilies` | Families view when no family exists | Explains what a family is |
| Empty state | `.tlx-empty` | No sessions at all; no session in period; no lane matches filters | Guidance / Clear filters |
| Loading | `.loading-spinner` inside `#tlx-root` | Initial RPC | Loading indicator |
| Error | `.error-boundary` | RPC/render failure (app-level `withErrorBoundary('Timeline', …)`) | Error message + reload hint |

---

## Controls and Fields

### Toolbar

| Control | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Previous `‹` (`#tlxPrev`) | Button | — | Disabled when `stepped(..., -1)` is null | Aria-label `Previous day` / `Previous week` / `Previous range`. Moves to previous active day/week, or shifts a range by its own length. Hidden semantics in Families: label still "day" but button disabled. |
| Next `›` (`#tlxNext`) | Button | — | Disabled when `stepped(..., +1)` is null | Aria-label `Next day|week|range`. |
| Date label (`#tlxDateLabel`) | Button opening dialog | Current date/view label | Non-Families only | `aria-haspopup="dialog"`, `aria-expanded`, `aria-controls="tlxCal"` when open; title "Choose a day, a week or a range of days"; shows `label ▾` |
| Families date label (`#tlxDateLabel` as `<span>`) | Static text | — | Families only | Text `All families · {first active day short} – {last active day short with year}` |
| View segmented control (`#tlxView`) | Button group (`role=group`) | `Day` | `day` Day, `week` Week, `range` Range, `families` Families | `aria-pressed`; switching to Range initialises a default range if none; closes picker; resets `rangeCapped`. |
| "Group" label + segmented (`#tlxGroup`) | Button group | `Session tree` | `tree` Session tree, `flat` Flat | Disabled in Families (`.disabled` label + disabled buttons). |
| "Color" label + segmented (`#tlxColor`) | Button group | `Family` | `family` Family, `harness` Harness | Disabled in Families. |
| Mask names (`#tlxMask`) | Checkbox in `<label class="tlx-mask">` | **Unchecked** | On/off | Title + hidden help `#tlxMaskHelp` via `aria-describedby`. See masking rules below. |

**Date labels by view** (`toolbar` in `page-timeline.ts`)

| View | Label format |
|---|---|
| Day | Localised `weekday, day month year` (e.g. `Sunday, May 3, 2026`) |
| Week | `{Mon d MMM} – {Sun d MMMM yyyy}` for the Monday–Sunday week holding the date |
| Range | `{from d MMM yyyy?} – {to d MMM yyyy} · N day(s)` (from-date omits year when same year as `to`; omitted entirely when `from === to`) |
| Families | `All families · {first active day d MMM} – {last active day d MMM yyyy}` |

### Calendar Dialog (`#tlxCal`)

| Control | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Mode segment (`#tlxCalMode`) | Buttons | `A day` unless opened in Range view (`A range`) | `A day`, `A range` | Changing mode clears anchor. |
| Close (`#tlxCalClose`) | Button `✕` | — | `aria-label="Close"` | Closes, focus returns to date button. |
| Month nav (`#tlxCalPrev`, `#tlxCalNext`) | Buttons `‹` `›` | Month of focused day | `Prev` disabled when month ≤ loaded first month; `Next` disabled at loaded last month | `#tlxCalMonth` shows localised `Month YYYY`. |
| Calendar grid | Table `role=grid`, 6 weeks × 7 days, Monday–Sunday (headers Mo–Su) | — | Only days within loaded `lo..hi` are enabled; other-month days shown with `.other`; today cell `.today`; highlighted shown day/week/range `.in`/`.end`; activity level classes `a0` (no activity), `a1`–`a3` (dot sizes); disabled days titled/aria-labelled `outside the loaded range`; enabled day aria-label `{Weekday, D Month YYYY}, {activity text}` | Each cell button has `data-date="YYYY-MM-DD"`, single roving `tabindex=0` (focused day if selectable in month else month's first selectable day). |
| Day activity tooltip / aria text | Derived | — | No totals for day → `no activity` (level 0). With totals: `{turns} turn(s) ({typed} typed) · {agentMs/3.6e6 toFixed(1)} agent-hours`. Level: if turns = 0 → 1; else ≤ ⅓ of busiest day → 1; ≤ ⅔ → 2; else 3. | Uses filter-aware day totals. |
| Status (`#tlxCalStatus`, aria-live polite) | Text | — | Date mode: `Pick a day: its week opens.` (Week view) or `Pick a day.` Range mode: `From {d Mon}: now pick the last day.` or `Pick the first day, then the last (up to 92 days).` | — |
| Today (`#tlxCalToday`) | Button | — | Disabled if today outside `lo..hi`; title `Today is outside the loaded range` | Date mode: picks today. Range mode: focuses today's month/day to start/end a range. |
| Quick ranges (`data-quick=last7|last30|month`) | Buttons `Last 7 days`, `Last 30 days`, `This month` | — | Disabled when clamp to loaded days yields null; title `{d Mon} – {d Mon}` or `No loaded day in it` | Applies clamped range, switches to Range view, marks `capped` if clipped; focus returns to date button. |
| Key hint | Static text | — | `turns that day · ← → ↑ ↓ day or week · Page Up/Down month · Enter picks · Esc closes` | — |

### Lane Filter Bar (Day / Week / Range)

| Field | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Harness (`#tlxHarness`) | Select, `aria-label="Harness"` | `""` → `All harnesses` | All harnesses + distinct harness labels present in active sessions (`p.harnesses`, sorted) | Exact match on lane session harness. |
| Query (`#tlxQuery`) | Search input, `aria-label="Repository or model"` | `""` | Placeholder `Repository or model…`; when masked: placeholder `Search is off while names are masked`, disabled, value cleared | Case-insensitive substring of **shown** (masked or not) repository label OR raw model. |
| only session families (`#tlxOnlyFamilies`) | Checkbox | Off | — | Keeps lanes whose family size in the dataset > 1 (counts context members too). |
| you typed in it (`#tlxYouTyped`) | Checkbox | Off | — | Lane `typed > 0` (typed turns that started in the window). |
| waited on you (`#tlxWaited`) | Checkbox | Off | — | Lane `waitMs > 0` (waiting time inside the window > 0). |
| used sub-agents (`#tlxSubagents`) | Checkbox | Off | — | Lane `subagents > 0` (sum of sub-agent launches in window turns). |
| hide one-turn sessions (`#tlxHideOneTurn`) | Checkbox | Off | — | Lane `turns.length > 1`. |
| Clear (`#tlxClear`) | Quiet button | — | Disabled when no lane filter active | Resets all lane filters to `NO_LANE_FILTERS`. |
| Shown count (`#tlxCount`) | Text | — | `{shown} of {all} sessions shown` (+ ` · KPIs, callouts and the impact table use the shown sessions` when filtered) | `all` = lanes in window before filters. |

### Day Strip

| Control | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Strip mode (`#tlxStripMode`) | Segmented buttons | `Turns` | `turns` Turns, `hours` Agent hours | Switches bar metric and legend. |
| Day bars (`.d`) | Button per loaded active day | Selected day `.sel`; days within shown week/range `.inwk` | `data-day="YYYY-MM-DD"`; title/aria-label tooltip; bars max 64 px | Turns mode: stacked `prompts you typed` and `automated`; hours mode: agent working hours. Click: in Range view opens that day in **Day** view; otherwise selects that day (keeps current Day/Week view). |

### Callouts, KPIs and Lane Interactions

| Control | Type | Default | Behavior / Notes |
|---|---|---|---|
| Callout bullets (`#tlxInsights`) | 3 text bullets | — | Unattended stretch, credits, waiting on you (see Data Displayed). |
| Lane row (`.tlx-lane`) | Clickable div, `data-lane`, `data-session`, `aria-current="true"` when selected | Auto-selected best lane | Click selects lane, clears text highlight, focuses `#tlxLanes` (`preventScroll`). |
| Lane label (`.tlx-lbl`) | Tooltip via `title` (sessionTip) | — | Clicking label bubbles to lane select. |
| Hatched wait element (`.wait`, `.wait.ask`) | `role="button"` `tabindex="0"` | — | Click or Enter/Space opens that lane and, if Show prompts is on and names unmasked, highlights the matching wait item in `#tlxText`. `data-wait` kind, `data-wait-at` key. |
| Family header (`.tlx-fam`) | Clickable, `role=button`, `tabindex=0` only when >1 lane, `aria-expanded` | Expanded | Click/Enter/Space collapses/expands multi-lane family. |
| Session tree connectors (`.conn`) | Decorative `aria-hidden` line | — | From parent row centre to child row, x at `pct(track, max(r0, created ?? first))`, coloured like child lane. |
| Impact row (tr.click) | `tabindex=0` | — | Click/Enter/Space selects family's coordinator lane (or top shown lane by credits then index), expands family, scrolls selection into view. |
| Family row (`.frow`) | `role=listitem` `tabindex=0`, `aria-current` if selected | First shown family auto-selected | Click/Enter/Space selects family. |
| Family session row (`.ftable tr.click`) | `tabindex=0`; `ctx` rows not interactive | — | Click/Enter/Space opens session on the Timeline. |
| "Open on the Timeline, {date} ›" (`#tlxOpenFamilyDay`) | Button | — | Opens family's `busiest` day in Day view, tree grouping, selected focus lane, lane filters reset, family expanded. |

### Detail Panel Controls

| Control | Type | Default | Visibility | Behavior / Notes |
|---|---|---|---|---|
| Show prompts and questions (`#tlxShowText`) | Checkbox in `.tlx-text-toggle` | **Off**; persisted in panel state key `timelineShowText` | Always shown in detail panel; disabled while masked | Title + hidden help `#tlxShowTextHelp`. Turning on triggers on-demand read of lane text via RPC. |
| Open parent session › (`#tlxOpenParent`) | Link (`href="#"`) | — | Parent exists and not a `ctx` record | Opens parent session on the Timeline. |
| parent outside note | Muted text | — | Parent exists but is a context record | `parent outside this range or the sidebar selection` |
| Open fork source › (`#tlxOpenForkSource`) | Link | — | `fork !== undefined && fork >= 0` | Opens the fork's source session. |
| Open first child › (`#tlxOpenChild`) | Link | — | A non-context child exists | Opens earliest child (by first turn `all[0].t`). |
| Show family in Families › (`#tlxShowFamily`) | Link | — | Family size (`familySize`) > 1 | Switches to Families view with that coordinator selected, verdict `all`, min 2, query empty; scrolls selection into view. |
| Context Health › Prompt Cache › | Link `data-page="config-health"` `data-nav-hint="prompt-cache"` | — | Always | Navigates to Config Health → Prompt Cache. |
| Token Types › | Link `data-page="config-health"` `data-nav-hint="token-types"` | — | Only when `FF_TOKEN_REPORTING_ENABLED` is true | Navigates to Config Health → Token Types. |

### Families View Controls

| Field / Control | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Verdict chips (`.vf`) | Buttons in `role=group aria-label="Filter by verdict"`, `data-verdict`, `aria-pressed` | `all` (`All families`) | `all` All families; `alone` No input in children; `needed` You stepped in; `wide` Wide fan-out | Each shows label + `{n} family/families · {share}% of credits` (or `— of credits` when no credits logged). `wide` filters `f.wide`; `alone`/`needed` filter `f.verdict`. |
| Family search (`#tlxFamilyQuery`) | Search input, `aria-label="Search families"` | `""` | Placeholder `Search session name or repository…`; masked → `Search is off while names are masked`, disabled, cleared | Matches any node's **shown** repo or name (case-insensitive). |
| Sort (`#tlxFamilySort`) | Select | `credits` | `credits` Credits; `children` Child sessions; `agentMs` Agent time; `childTyped` Prompts into children; `perChild` Credits per child; `recent` Most recent | Descending by value; `recent` sorts by family `to` date desc then credits desc; ties broken by `rank` asc. |
| Min sessions (`#tlxFamilyMin`) | Select | `2` | `2`, `3`, `5`, `10` | Keeps families whose `members` (all family nodes including out-of-range/context members) ≥ minimum. Resetting from deep-link sets 2. |
| Families count (`#tlxFamilyCount`) | Text | — | `{shown} of {total} families` (+ ` · {sum of shown creditShare}% of all credits` when credits > 0) | — |
| Running total | Small text under credits bar | — | Shown only when credits > 0, sort = Credits, verdict = All, no search text, Min = 2 | Cumulative credit share of shown rows (`running total N%`, 0 decimals). |
| Session context tags (`.curiosity-context` in Curiosity only — not on Timeline) | — | — | — | — |

---

## Data Displayed

### Metric Definitions and Thresholds (shared model `timeline-model.ts`)

| Metric | Definition |
|---|---|
| **Your input** | A prompt you typed, or your answer to a question or permission prompt (dated at the time you answered: Copilot's own answer record `human_response.recorded` when logged, else the question's result). A turn counts as typed by you when the harness marked it as neither automated nor sent by another session. A relayed answer paired with the child's own record counts once, in the child. |
| **Blocked / Stopped for you** | A turn stopped on a question or permission prompt (`TimelineTurnWait`), answered or not. Not agent work. A `relay` wait is a child's question relayed to you. Permission prompts count as yours only when a person decided them (`host_policy` / `unattended_fallback` not a request to you; older Copilot builds with no decision source stop the agent but aren't counted as an answer). |
| **Agent time** | Per session: union of each turn's span (`d = totalElapsed`, 0 when not logged) minus the merged time blocked on questions/permissions; turns overlap counted once. Turns with no logged duration (`noDuration`) add nothing. Clipped to day/week/range. |
| **Waiting on you** | Per session: (a) gaps from end of work to next typed prompt of **2–120 min inclusive** (`WAIT_MIN_MS` 2 min, `WAIT_MAX_MS` 120 min) — inferred waits (`kind: 'idle'`), with `after` the turn that ended last; gaps > 2 h are **time away** (not counted as waiting); (b) every question/permission prompt you answered, request→result (`s..e`) when `a` and `e > s` and answer not recorded before the request; unioned per session, then summed over sessions (session-minutes; coordinator + child both waiting on one question both count). Waits are counted on the day they **start**; their time is apportioned across days they cover. An answer is a point in time (active day even alone; at midnight counts on its day). Waits started before a range but running into it show in `waitMs` but not in "waits started". |
| **Longest unattended** | Per family: from each of your inputs anywhere in the family (prompts + counted answers; relays already paired excluded), for as long as the family's merged agent work kept running — starts within ≤ 2 min pause of the reach so far (`WAIT_MIN_MS`) — until work stopped or your next input anywhere in the family, whichever first. All members count, including context/filtered/hidden members. `unattendedMs` clipped to the window. Callout threshold: stretches **< 5 min** (`UNATTENDED_CALLOUT_MS`) are not called out (reported as "No measured stretch … more than 5 min"). |
| **Peak parallel sessions** | Maximum number of sessions doing agent work at the same instant (sweep over lane work segments; `peak.at` is the first instant that maximum was reached). |
| **Turns** | Turns that started inside the window; `typed` = sender `you`; `automated` = all others (`agent`, `autopilot`, `compaction`, `other`). |
| **Agent time per prompt** | `agentMs / typed` (ms); null/`—` when no typed prompt. |
| **Credits** | `aiCredits` logged per turn; **only Copilot App and Copilot CLI log credits**; others 0. Formatted as whole number with `en-US` separators (`formatCredits`). Shares show `—` when total credits = 0. |
| **Tokens** | Sum of turn `tok` (logged tokens else prompt+completion). `formatTokens`: `no tokens logged` (≤0), `N token(s)` (<1000), `Nk tokens` (<100 000, rounded thousands), `X.XM tokens` (≥100 000). |
| **Sub-agent launches** | Per turn: Copilot sub-agent runs count, or Claude Code `Agent`/`Task` tool uses, or Codex `spawn_agent` tool uses. |
| **Long waits** | Waits that **started** in window with `end - start >= 30 min` (`LONG_WAIT_MS`). |
| **Away** | Gaps > 120 min before one of your prompts in the window; counted as time away, not waiting. |
| **Family** | A coordinator session (a session with no parent link in the dataset) plus every session it started, directly or through children, per linkage rules. A lone session is a "family" of 1 in lanes view (colour slot −1, grey `#8b949e`) but is **not** listed in Families view. |
| **Child session** | A session with a linked parent in the family. |
| **You stepped into a child** (`neededYou`) | The user typed ≥ 1 prompt into that child (`typed > 0`) or answered ≥ 1 of its questions/permission prompts (`answered > 0`). Marked ✋ in Families. |
| **Wide fan-out** | Family has **≥ 8** child sessions (`WIDE_FAN_OUT = 8`, depth > 0 counted non-ctx) at any depth. Shown on top of the `alone`/`needed` verdict. |
| **Session counts** | In a lane: `first`/`last` = min/max of turn starts, work segment edges, waiting edges and counted answer times in window. |

**Formatting helpers** (`timeline-model.ts`)

| Helper | Output |
|---|---|
| `formatDuration(ms)` | `{h} h {mm} m` (minutes rounded; ≥60 min), `<1 min` (0 < ms < 1 min), `{m} min` |
| `formatHours(ms)` | `<60 min`: `{m} min`; else `{h} h` with 1 decimal (0 decimals when ≥ 600 min) |
| `formatWhen(ts, view)` | Day: `H:MM` (24h local clock, minutes padded); Week: `{short weekday} H:MM`; Range: `{short weekday d Mon} H:MM` |
| `formatCount(n)` / `formatCredits(n)` | `en-US` grouping; credits rounded to whole numbers |
| `shortDate(date, year?)` | localised `d MMM` or `d MMM yyyy` |

### Day Strip

- Header: `Pick a day · Turns per day · you vs automated · {first loaded day} → {last loaded day}` (Turns) or `Pick a day · Agent hours per day · agent working time · …` (Agent hours); suffix ` · only sessions your filters show` when lane filters are active.
- Loaded days (`p.days`) are days with activity from any active session in the loaded dataset range: a turn, agent work, waiting on you, or a counted answer (even if only an answer at midnight). Order ascending.
- With lane filters on, per-day totals are recomputed (`filteredDayTotals`): a session counts on a day when its lane **that day** passes the filters (same as the Day view); days left with no matching sessions keep their place with an empty bar.
- Bar tooltip: `{date}: {typed} typed · {automated} automated · {X.X} agent-hours · {formatDuration(waitMs)} waiting on you` or `{date}: no session your filters show`.
- Strip footer (`.tlx-lg-end`): `{Range from → to | Selected day YYYY-MM-DD}: {typed} typed · {automated} automated · {X.X} agent-hours`. Day and Range totals are over shown lanes; Week footer is the selected day's totals. Matches the KPIs of the day/range shown.
- Clicking a day in Range view opens that day in Day view; otherwise selects the day in the current view.
- `inwk` highlight covers days of the shown week or range.

### Callouts (`#tlxInsights`)

Title: `What happened this week` / `What happened from {from} to {to}` (Range) / `What happened on {date}` (Day). Exactly three bullets (`viewInsights`), in order:

1. **Unattended work**
   - If top family unattended < 5 min: `No measured stretch of agent work ran more than 5 min after one of your prompts or answers {on this day|this week|in this range} before it paused or met your next input.` + when any shown turn has `noDuration`: `{N} turn(s) has/have no logged duration, so its/their work isn't measured.`
   - Else: `The longest unattended stretch {when} was {duration}, in {who}: agent work kept running after one of your prompts or answers, with no pause over 2 min, until it stopped or you gave your next prompt or answer anywhere in the family.`
     - `who`: lone family with root lane → `your session “{name}”`; family with root lane → `the family of your coordinator “{name}” ({shown} of {size} sessions shown)`; root not shown → `the family of “{name}”, whose coordinator isn't shown here ({shown})`; else `a family whose coordinator isn't shown here ({shown})`.
2. **Where credits went**
   - No credits: `No AI credits were logged {when}. Only Copilot logs credits; other harnesses show time and turns.`
   - No child lanes: `None of the {N} sessions shown has a linked parent session, so none of the credits went to child sessions.`
   - Child credits ≤ 0: `The {N} child session(s) shown logged no AI credits {when}.`
   - Else: `Child sessions used {X.X}% of the credits shown. The child “{name}” used {rounded}%[; you typed {N} prompt(s) into it [and answered {M} question(s) or permission prompt(s) in it] {when} | ; no prompt or answer from you was recorded in it {when}].`
3. **Waiting on you**
   - If total waiting time ≤ 0: `No time waiting on you was measured {when}: no gap of 2–120 min before your next prompt[, and you answered {N} question(s) or permission prompt(s)]{detail}.` Detail among: `{n} took no measurable time`, `{n} ended a wait that began earlier`, `{n} had no waiting time measured in this period` (joined `, and ` when >1, or ` that …` when 1). If `away > 0`: + ` {N} longer gap(s) before your next prompt counts/count as time away, not waiting.`
   - If total > 0 but no waits started in window: `Only waits that started earlier ran into this period: {duration} of waiting on you.` + ` You answered {N} … {when}.` when answered > 0.
   - Else: `Waiting on you {when}: {idle gaps of 2–120 min before your next prompt (inferred waits) [and] {asked stops on a question or permission prompt you answered}, {duration} in total[; {N} wait(s) lasted 30 min or more. Answering from the session list, or letting autopilot carry on with routine steps, could shorten such waits. | .]` + ` You answered {N} … {when}.` when `answered !== asked`.

### KPI Cards (`#tlxKpis`)

| Label | Value | Subtext |
|---|---|---|
| Agent time | `{agentMs/3.6e6 toFixed(1)} h` | `over {N} session(s) · questions and permissions left out` |
| Turns you typed | `{typed} of {turns}` or `—` when 0 turns | `{round(100*typed/turns)}% from you · {N} automated` or `no turn started here` |
| Agent time per prompt | `{round(agentMsPerPrompt/60000)} min` or `—` | `{agentHours toFixed(1)} h ÷ {N} typed prompt(s)` |
| Longest unattended | `formatDuration(kpis.unattendedMs)` | `in one family, from one of your inputs until its work stopped or your next input` |
| Waiting on you | `formatDuration(kpis.waitMs)` | `{N} waits started[( {M} on a question or permission) when asked>0] · {N} of 30 min or more` |
| Peak parallel sessions | `{peak.count}` | `doing agent work at {formatWhen(peak.at, view)}` or `—` when count 0/no time |

KPI scope = **shown lanes** (after lane filters). Longest unattended still follows the whole family's stretches (all members, clipped to window). `answered` (questions/permissions answered) is tracked in `kpis` but only shown in callouts and detail.

### Legend (`.tlx-legend`)

| Swatch | Label |
|---|---|
| `.sw.work` | `agent working` |
| `.sw.wait` | `waiting for your next prompt` (light hatching) |
| `.sw.wait.ask` | `waiting for your answer` (dense hatching) |
| `.mk.you` | `you typed` (●) |
| `.mk.agent` | `sent by an agent or session` (◆) |
| `.mk.autopilot` | `autopilot` (○) |
| `.mk.other` | `system / compaction` (■) |
| `<b class="sub">n</b>` | `sub-agent launches in the turn` |
| `.conn-sw` | `linked child session (drawn from when its parent requested it, when logged, else its first activity shown)` |
| End hint | `click a lane for details · click a family header to collapse · ← → change {day|week|range} · ↑ ↓ change lane (lanes focused)` |

### Lanes

**Lane label line** (`.tlx-lbl`): tree prefix (`└─ ` indented `(depth-1) × 3 spaces` only in Session tree and depth > 0) · coloured dot · name · harness chip · model chip (or `—`) · small detail text:
`{roleOf} · {repo}[ · started by relay][ · parentNote][ · forkNote] · {typed} you · {automated} automated · {formatDuration(agentMs)}`.

`roleOf`: no parent → `coordinator · N child/children` if it has children else `session`; depth 1 → `child`; depth 2 → `grandchild`; deeper → `descendant · depth N`.
`roleWithParent` (detail/tooltip): no parent → capitalised role; depth 1 → `Child of “{parent}”`; else `{Capitalised role} · parent “{parent}”`.

**Lane `title` tooltip** (`sessionTip`, newline-separated):
name · roleWithParent · `repo[ · branch X]` · `harness[ · model]` · (`not counted under the current range or sidebar selection` for ctx records, else `turns in range {first when} → {last when}`, else `no turn started in range`) · `{typed} typed · {automated} automated · {formatHours(agent)} agent in range` · `{credits} credits in range` · `started by a relayed message` when `via === 'relay'`.

**Track drawing** (`trackRange`):

| View / condition | Track window (`r0..r1`) | Ticks |
|---|---|---|
| Range with span > 26 h | Whole range window `[rangeWindow.from, rangeWindow.to)` | `rangeTicks`: ≤ 3 days → every 6 h plus each day's start named `short weekday d`; ≤ 14 days → each day `short weekday d`; ≤ 31 days → every other day `d Mon`; > 31 days → each Monday `d Mon` |
| Week | Whole Monday–Sunday window | Each day tick, localised `short weekday d` |
| Day with no lanes | Whole day | No ticks |
| Day with lanes | Local hours around first/last lane activity, padded 1 h each side, clamped to day; expand 1 h each side (up to day bounds) until span ≥ 4 h; tick step 2 h when span > 12 h else 1 h | Local full-hour ticks `H:00` (DST-aware clock hours) |

**Track elements**

| Element | Visual / data | Tooltip (`title`) |
|---|---|---|
| Work segments (`.seg`) | Coloured blocks clipped to plot range `[max(l.win[0], r0), min(l.win[1], r1)]`; background = lane colour | `Agent working {duration} (bars are at least 1 px wide, so a very short one can look longer)` |
| Waits (`.wait` idle light hatch / `.wait.ask` dense hatch) | Spans clipped to plot range; `role=button tabindex=0`; key `i:{start}` (idle) or `w:{kind}:{start}` | `Waiting on you {for your next prompt | on a question you answered | on a child session's question it relayed to you | on a permission prompt you answered}: {whole duration}[, {inside duration} of it {this day/this week/in this range}]` + optional `\nClick to read it in the details` when Show prompts is on and not masked |
| Turn markers (`.mk.you|.mk.agent|.mk.autopilot|.mk.other`) | Positioned at `pct(t.t)`; compaction & other both render `.mk.other`; `data-sender` = raw kind | Line 1: `{formatWhen} · {SENDER_LABEL}` where labels are `you typed`, `sent by an agent or session`, `autopilot continuation`, `compaction`, `system or harness`. Line 2: `{repo} · {harness}`. Line 3: `Agent worked {duration} in this turn` or `Agent time not logged`. Line 4 (if waits): `Stopped {duration} on N question(s) or permission prompt(s)`. Line 5 (if sub>0): `{N} sub-agent launch(es) recorded`. Line 6 (if comp): `context compacted`. |
| Sub-agent badge (`.sub`) | Number rendered at turn time when `t.sub > 0` | `{N} sub-agent launch(es) recorded in the turn that started here` |

**Parent note** (`parentNote`, only in Session tree when direct parent isn't drawn above lane):
- parent hidden by filter (parent is in window but filtered out) → `parent hidden by a filter`
- parent exists but `ctx` → `parent outside this range or the sidebar selection`
- else → `parent not active this day` / `this week` / `in this range`
- if lane is re-parented to nearest shown ancestor (`visibleParent >= 0`): append ` · linked to its nearest shown ancestor`.

**Fork note** (`forkNote`):
- If `inheritedTurns > 0`: ` · {N} copied turn(s) {counted in the source | counted in the sessions that hold them | left out}` (ambiguous / missing sources respectively).
- `fork >= 0` → `fork of “{source name}”{copied}`
- `forkSource === 'ambiguous'` → `fork: its source can't be told from these logs, as several sessions hold its copied history{copied}`
- `forkSource === 'missing'` → `fork of a session not in these logs{copied}`
- else (loaded source outside range/ctx) → `fork of a session outside this range{copied}`

**Lanes panel footer (`.tlx-fork`)**:
- Linked forks: `{N} session(s) in range is/are fork(s) of another session, marked “fork of” on the lane: Codex logs a fork's source, and Claude Code forks are found from the turns they copied. Copied turns count once, in the source, and a fork isn't part of a family.` or `No fork was found in range: Codex logs a fork's source, and Claude Code forks are found from the turns they copy.`
- Copilot forks: `{N} Copilot session(s) report(s) forks (fork_count), but their logs name no source session, so they aren't linked.` or `Copilot logs only a fork count, with no source session, so Copilot forks aren't linked.`

**Grouping & colours**

| Mode | Behavior |
|---|---|
| Session tree | Groups lanes by family (root coordinator), families ordered by first activity then root index. Family header `.tlx-fam` shown for every family including lone sessions (lone headers non-clickable, no caret). Lanes ordered depth-first: top-level by `first` asc then index asc. Connectors `.conn` drawn for lanes with `visibleParent >= 0`. |
| Flat | All lanes sorted by `first` asc (stable? sort by `a.first - b.first`), depth 0, no family headers and no connectors. |
| Colour: Family | Family colour palette `FAMILY_COLORS = ['#3794ff','#2ea043','#14a38b','#bf8700','#db61a2','#a371f7','#0969da','#d18616']` by family colour slot (`color >= 0`, assigned sequentially to families with >1 member in order of first activity). Lone families / unknown → `#8b949e`. |
| Colour: Harness | `Copilot App #3794ff`, `Copilot CLI #0969da`, `Claude Code #da7756`, `Local Agent #2ea043`, `Local Agent (Insiders) #14a38b`, `OpenCode #db61a2`, `Codex #bf8700`, `Xcode #147efb`; other → `#8b949e`. |

**Family header content**: caret (`▾` expanded / `▸` collapsed, only multi-lane) · coordinator name · ` · {repo} · {N} session(s) shown` · if family size > shown lanes: ` ({size} in family)`; right roll-up: `{typed} you · {automated} automated` · `{duration} agent` · `{credits} cr` · if any family in view has credits > 0: coloured share bar (width `share * 1.6px`) + `{share.toFixed(1)}% of credits shown`; else `— of credits`.

**Selection rule** (`viewContext`): a lane with `focusId` (deep link or "open session/child/family" link) becomes selected, its family is expanded, and the lane scrolls into view. Otherwise, if the current selection is not among visible rows (filtered out, not in view, or inside a collapsed family with >1 lane), selection moves to the highest-credit visible lane (tie: agentMs desc, index asc), or `null` if no lanes. With no selection, detail panel shows `Select a lane to see its turns.`

### Impact by Session Family (`#tlxImpact`)

Heading: `Impact by session family`. Note: `A coordinator and the sessions it started, {date | this week | in this range}. Credits are logged AI credits; bars compare each family with the largest. Click a row to select the coordinator, or the family's top session shown when the coordinator isn't.`

Columns:

| Column | Format / definition |
|---|---|
| Family | Colour dot + coordinator name; small text `{N} sessions · {M} with a parent session` (when >1 lane) or `1 session` |
| You / auto (`num`) | `f.typed / f.automated` |
| Agent time (`num`) | `formatDuration(f.agentMs)` |
| Unattended (`num`) | `formatDuration(f.unattendedMs)` or `—` when 0 |
| Credits (`num`) | `formatCredits(f.credits)` |
| Share | If any row has credits > 0: coloured bar width `share / maxShare * 110 px` (when share > 0) + `{share.toFixed(1)}%`; else `—` |

Rows sorted by credits desc, then agentMs desc, then root index asc. Share = % of credits of shown lanes. Footer: `Child sessions: {childLanes} of {laneCount} lanes{, childShare.toFixed(1)}% of the credits | , no credits logged}. Unattended = the family's longest stretch of agent work after one of your prompts or answers, until the work stopped or your next input anywhere in the family.`

### Detail Panel (`#tlxDetail`)

**Header**
- Name `#tlxDetailName`; chip `selected`.
- Role line: `roleWithParent · repo[ · branch X]`.
- Meta line: `{harness} · {model or 'model not logged'} · {when(first)} – {when(last)}{origin}{ · fork}` where `when` = localised `short weekday d MMM HH:MM`, `origin` = ` · started by a relayed message` (`via === 'relay'`), ` · started by its parent agent` (`via === 'harness'`), ` · created by its parent` (other parent), else blank; fork note as above.

**Mini KPIs (`.dr-kpis`, 4 cells)**

| Value | Label |
|---|---|
| `{typed} / {automated}` | `you / automated` |
| `formatDuration(l.agentMs)` | `agent time {this day|this week|in this range}` |
| `{formatCredits(l.credits)} cr` | `{share.toFixed(1)}% of the {range|day|week}` if the shown lanes have any credits, else `no credits logged` |
| `{l.subagents}` | `sub-agent launches` |

**Turns table** (`.dr-turns`, shown when `l.turns.length > 0`)

| Column | Content |
|---|---|
| Time | `formatWhen(t.t, view)` |
| Sent by | `SENDER_SHORT`: `● you`, `◆ agent / session`, `○ autopilot`, `■ compaction`, `■ system` (class `who-you|agent|autopilot|other`; compaction maps to who-other) + chip `compaction` when `t.comp` |
| Agent worked (`num`) | `—` when `noDuration`, else `formatDuration(turnTimes(t).workMs)` (whole turn, not clipped) |
| Stopped for you (`num`) | `formatDuration(turnTimes(t).blockedMs)` when the turn has waits, else blank |
| Sub-agents (`num`) | `t.sub` or blank |

**No-turn lane note** (`noTurnNote`, when `l.turns.length === 0`): builds parts from agent work in window (+ ` from a turn that began earlier` when `s.work` has an interval starting before window and ending after window start), waiting time in window (+ ` that began earlier` when wait started before window), and answered question/permission count (`N question(s) or permission prompt(s) you answered`). Shows `This session logged no turn, only stops for you: the lane shows {parts}.` when `s.all.length === 0` (session logged no turn at all), else `No turn started {thisPeriod}: the lane shows {parts}.`; if no parts → `nothing was measured in it`.

**Footer note**: `{N} turn(s) started {thisPeriod} · {formatTokens(l.tokens)} · rows are whole turns, the cards above only {thisPeriod}`.

### Prompts and Questions Section (`#tlxText`)

**Toggle and state machine**

| State | Displayed |
|---|---|
| Masked | Toggle checked=false disabled; `Hidden while names are masked.` |
| Off (default) | Toggle unchecked; `.tx-off#tlxTextOff`: `Off: turn it on to read this lane’s prompts, questions and answers from its log.` No RPC issued. |
| Loading | `Reading this session’s log…` |
| Missing / failed read | `This session’s log couldn’t be read again, so its text isn’t available.` |
| Too many turns | `This lane lists {N} turns here, more than the {50,000} whose text can be read at once. Pick fewer days to read its prompts and questions.` (no RPC issued) |
| Ready | Summary note: `{P} prompt(s)[ and {Q} question(s) or permission prompt(s)] {thisPeriod}, read again from the session’s log on this machine. Links, email addresses, secret-like tokens, your home folder and your names are replaced; long text is cut.` followed by `.tx-list` of time-sorted items (or no list when empty). |

- Read is cached per page load and per `sessionId|winStart|winEnd` key; a `{superseded:true}` response deletes the entry and re-requests only if that lane is still displayed; errors resolve to `missing`.
- Scope sent: `{ from: win[0], to: win[1], turns: [{t, id?}] }` for the lane's window turns plus each idle wait's `after` turn, deduplicated by `t|id`; rejected client-side if `scope.turns.length > MAX_TEXT_SCOPE_TURNS (50,000)`.

**Item types and `data-text-at` keys**

| Item | Key | Head line | Body |
|---|---|---|---|
| Turn | `t:{t}` or `t:{t}:{id}` | `{formatWhen(t.t, view)} · {TURN_TITLE[t.k]}`: `You typed`, `Sent by an agent or session`, `Autopilot continuation`, `Compaction`, `System or harness message` | Prompt quote (`.tx-body`) or note: hidden kinds (`compaction`/`other`) → `The message that started it isn’t shown: it is a summary or a harness message, not an instruction.`; otherwise `No message text was logged.`. Then collapsed `<details>` `End of the agent’s reply in this turn` with reply text. |
| Question / relayed question | `w:{question|relay}:{s}` | `{textTime} · {The agent asked you | A child session’s question, relayed to you} · {you answered after {d} | before the request was logged | not answered: interrupted, or no answer logged}` | `<details open>` `What the agent said before it asked` (agent message tail, if any; when focused via wait click it is open); question quote or `The question’s text wasn’t logged.`; `<ul class="tx-choices">` of choices; `<div class="tx-answer"><b>Your answer|Your reply</b> {answer}</div>` (`Your reply` for relay) |
| Permission prompt | `w:permission:{s}` | `{textTime} · Permission prompt · {decided by you after {d} | before the request was logged | no record that you decided it}` | `Requested · {tool}` meta (if logged); code-styled request quote (`ask`); `The agent’s reason: {intention}` meta (if logged); decision line `<b>Decision</b> {DECISIONS[answer] ?? answer}` (map: `approved` → `approved`; `approved-for-location` → `approved for this location`; `approved-for-session` → `approved for the session`; `denied-interactively-by-user` → `denied by you`; `denied-no-approval-rule-and-could-not-request-from-user` → `denied: no rule allowed it and you couldn’t be asked`) |
| Wait for next prompt | `i:{start}` | `{textTime} · Waited {formatDuration(end-start)} for your next prompt` | If followed turn is compaction → note `It followed a compaction, whose summary isn’t shown.`; else `<details open>` `End of the agent’s reply before the wait` with reply, or `No agent reply was logged before it.` |

- `textTime`: `formatWhen(t, view)` when inside lane window, otherwise localised `short weekday d MMM HH:MM` (e.g. a wait that began earlier).
- Highlight `.tx-item.focus`: set by clicking/activating a lane wait when Show prompts is on and not masked; keyed by wait kind+start and disambiguated by `textFocusEnd` (when two questions began together, prefers the one whose end equals clicked wait's end; otherwise all with same kind+start); cleared on page load and whenever the lane is opened another way (`update` resets unless `textFocus` explicitly set), and never retained if clicked while masked/off.
- Focus scroll: when a wait is activated with text on, the focused item scrolls into view (`block: 'nearest'`).
- Turn text resync (`textTurnFinder`): join text turn to lane turn by request `id`; without id only when exactly one text turn shares that timestamp; never arbitrarily between two turns at the same time.

### Families View Displays

**How-to card (`.howto`)**: title `How to read Families`; body: `A family is a coordinator session plus the child sessions it started, directly or through its children, as linked in your logs. Each row is one family, so you can look at a delegation as a whole instead of {t.sessionsInFamilies} separate sessions.` Three numbered cards:
1. `1 · What did it cost?` — `Rows are ranked by logged AI credits. The bar compares the family with the top one; the number is its share of all your credits. Together these families used {share}%.`
2. `2 · Did you step in?` — badge `No input in children` `no prompt or answer from you was recorded in any child.` badge `You stepped in` `you typed into a child, or answered its question or permission prompt.`
3. `3 · How wide was it?` — badge `Wide fan-out` `8 or more child sessions at any depth, shown on top of the other verdict. Compare credits per child.`
Closing line: `Select a family to see each session by name, what the logs show about it and one habit to consider. Click a session to open it on the Timeline.`

**Empty state (`#tlxNoFamilies`)**: title `No session families in this range`; `A family is a coordinator session and the child sessions it started for you, for example with create_session in the Copilot App, or sub-agent threads in Codex and OpenCode. No parent–child link was found among the {N} session(s) in this range.` (singular `1 session` when N=1). Toolbar and how-measured still render.

**Insights (`#tlxFamilyInsights`)** — title `What your families show`; bullets from `familiesInsights(totals)` (empty when 0 families):
1. Step-in balance:
   - If no `needed` families: `No prompt or answer from you was recorded in a child session of {the family | any of the N families}.` + (` It/They used {alone.creditShare.toFixed(0)}% of all credits.` when credits > 0, else ` No AI credits were logged: only Copilot logs credits.`)
   - Else if no credits: `You stepped into a child session in {N} famil(ies); {M} had no input from you in their children. No AI credits were logged: only Copilot logs credits.`
   - Else: `Families where you stepped into a child used {needed.creditShare.toFixed(0)}% of all credits ({N} famil(ies), {avgCredits} credit(s) on average)`; when some are `alone`: `; the {M} with no input in its/their children used {alone.creditShare.toFixed(0)}% ({alone.avgCredits} on average).`; when none: `; every family had input from you in at least one child.`
2. Child input: if some children needed you: `{N} of {M} child session(s) got input from you: you typed {P} prompt(s) into them and/or answered {Q} question(s) or permission prompt(s) in them. Show “You stepped in” and open the ✋ children to see where.`; else singular/plural `No prompt or answer from you was recorded in the child session / any of the N child sessions.`
3. Wide fan-out: `{N} family/families started 8 or more child sessions at any depth (wide fan-out)[ and used {share.toFixed(0)}% of all credits].` or `No family started 8 or more children.`

**Family KPI cards (`#tlxFamilyKpis`)**

| Label | Value | Subtext | Accent |
|---|---|---|---|
| Session families | `{t.families}` | `{sessionsInFamilies} of {sessions} sessions belong to one` | `#3794ff` |
| Child sessions | `{t.children}` | `{children - childrenNeedingYou} with no prompt or answer from you` | `#b180d7` |
| Of all AI credits | `shareText(t.creditShare, credits)` (0 dec; `—` when 0 credits) | `{round(childCreditShare)}% in the child sessions alone` or `no credits logged: only Copilot logs them` | `#cf222e` |
| Agent time | `formatHours(t.agentMs)` | `{round(agentShare)}% of all agent time` when total agent time > 0 else `no agent time measured` | `#f0883e` |
| Prompts you typed into children | `{t.childTyped}` | `out of {t.typed} you typed in families[, plus {childAnswered} answer(s) in children]` | `#d29922` |
| Credits in the top {top} | `shareText(t.top3Share, credits)`; `top = min(3, families)` | `of {families} family/families, by credits` | `#8b949e` |

**Verdict definitions** (`VERDICTS`)

| Internal | Label | Meaning | "Something to try" habit |
|---|---|---|---|
| `alone` | `No input in children` | `steppedInto === 0` (no prompt or answer from you recorded in any child in range) | `If this delegation went the way you wanted, its opening prompt could become a prompt file or skill, so the next one starts the same way.` |
| `needed` | `You stepped in` | `steppedInto > 0` (you typed into a child or answered its question/permission prompt) | `Open the child sessions marked ✋ to see what you typed or answered there. If the coordinator could have passed that on, you might add it to its brief next time.` |
| `wide` (flag) | `Wide fan-out` | `children >= 8` (all depth>0 non-ctx counted), layered on top of `alone`/`needed` | `You could check whether the child sessions overlap, and whether each one needs its own scope and model.` |
| Colours | — | alone `#3fb950`, needed `#d29922`, wide `#f778ba` | — |

**Verdict wording** (`verdictText(f)`):
- Coordinator sentence: if coordinator inactive (`ctx`) → `The coordinator has no activity in this range.`; else if `coordinatorTyped > 0` → `You typed {N} prompt(s) into the coordinator.`; else `You typed no prompt into the coordinator in this range.`
- Base: alone → `No prompt or answer from you was recorded in {any child session | the child session | the N child sessions} in this range. {coordinator}`. needed → `{steppedInto} of {N child session(s)} (marked ✋) got input from you: you typed {P} prompt(s) into it/them[ and answered {Q} question(s) or permission prompt(s) in it/them]. {coordinator}`.
- If wide: append ` It started {N} children` + (if childCredits > 0: `, {formatCredits(perChild)} credits each on average.` else `.`).

**Family list rows (`.frow`)**

| Part | Content |
|---|---|
| Rank | `#{rank}` (1 = highest credits; sorted by credits desc, agentMs desc, sessions desc, root index asc) |
| Name | Coordinator display name (masked if on) |
| Sub line | `{familyRepos} · {from d MMM}[-{to d MMM}] · {children} child session(s)` where `familyRepos = {repo of repoSession}{ + N more repository/ies if repos > 1}` and `repoSession` = coordinator if active in range else first active counted member (tree order) |
| Biggest children | Up to 3 non-ctx children (depth > 0) sorted credits desc then index: `↳ {name}`; class `kt` + title `you typed into this child or answered its question or permission prompt` when `neededYou`; `+{kids-3} more` when more than 3 |
| Verdict cell | Verdict badge + wide badge if wide; small `you stepped into {steppedInto} of {children}` or `no input in children recorded` |
| Agent | `formatHours(agentMs)` + small `agent time` |
| Credits | `{formatCredits(credits)} cr` + `{shareText(creditShare, totalCredits, 1)}` (1 decimal, `—` if no credits); bar width `creditShare / topShare * 100%` (topShare = `o.families[0].creditShare`, 0 if none); optional `running total {N}%` |

**Selected family aside (`#tlxFamilyDetail`)**

| Region | Content |
|---|---|
| Rank line | `#{rank} of {N} by credits` |
| Title | Coordinator name (`h2`) |
| Meta | `{familyRepos}[ · branch {branch} when repoSession is coordinator and branch exists] · {from d MMM}[–{to d MMM}] · {harnesses joined ', '}` |
| Verdict block | Verdict badge(s) (needed/alone + wide), `verdictText(f)`, habit paragraph `<b>Something to try:</b> {habit}{ wide habit}` |
| KPI cell 1 | `{formatCredits(credits)}` / `credits · {share 1 dec} of all` (`—` when no credits) |
| KPI cell 2 | `formatHours(agentMs)` / `agent time` |
| KPI cell 3 | `{typed} / {automated}` / `you typed / automated` |
| KPI cell 4 | `formatCredits(perChild)` / `credits per child · {round(childShare)}% in children` or `no credits logged` |
| Open button | `Open on the Timeline, {d MMM} ›` + muted caption `the day with most of its turns` when any counted member has a turn on `busiest`, else `its first day with work, waiting or an answer in this range` |

**Family sessions table (`.ftable`)** — head: `Session · {f.sessions} in range` | `You typed` (num) | `Agent` (num) | `Credits` (num). Nodes in tree order (coordinator then children oldest first by `all[0].t` then index), depth-indented `depth*16px`; `└ ` tree glyph for depth > 0.

| Column | Content |
|---|---|
| Session | Name; small: `{nodeRole}` + repo if different from family repo + (` · not in this range or sidebar selection` for `ctx`; else ` · {when(first)}` localised `d MMM HH:MM`) + ` · started by relay` when via relay. `nodeRole`: depth 0 `coordinator`; 1 `child`; 2 `grandchild`; else `descendant · depth N`. |
| You typed | For depth > 0 and `neededYou`: `✋ {typed}` with title `you typed {P} prompt(s) and answered {Q} question(s) or permission prompt(s)`; otherwise `{typed}`. Small: `{answered} answered · ` (if any) + `{automated} auto`. |
| Agent | `formatHours(agentMs)` |
| Credits | `formatCredits(credits)` + mini bar `.mbar` width `100 * credits / f.credits` |

Rows with `ctx` render `class="ctx"` (italic, dashed rule/inset mark per docs/tests), have no tabindex, no click handler, and are not counted in totals. Footer note: `✋ = you typed into this child or answered its question or permission prompt · click a session to open it on the Timeline`.

### "How these numbers are measured" Disclosure (`#tlxHow`)

Collapsed `<details>` with `<summary>How these numbers are measured</summary>` and exactly 6 bullets:
1. `Agent time: from each prompt to the agent’s last activity in that turn, less the time it was stopped on a question or a permission prompt; turns that overlap count once.`
2. `Waiting on you: gaps of 2 to 120 min before your next prompt, plus the questions and permission prompts you answered; permissions a policy decided aren’t counted.`
3. `A range is its whole days added up.`
4. `A turn is yours unless the harness marked it as automated or another session sent it.`
5. `Credits are logged by Copilot only; other harnesses show time and turns.`
6. `A child session is linked when its parent started it (create session, open PR or open issue), Codex or OpenCode logged its parent, or the parent relayed its first message.`
Closing paragraph: `Session names are the ones you gave, never automatic titles or a name that repeats your first prompt. Full definitions: the Timeline page of the AI Engineer Coach docs, under Definitions.`
Open state persists across in-page redraws (native `<details>` untouched by re-render unless page reloads).

---

## Interactions

### Page load

- **Trigger:** Navigating to Timeline (sidebar link `[data-page="timeline"]`, a `#view=…` address link, or nav hint).
- **Behavior:**
  1. `renderTimeline(container, currentFilter)` renders `<h1>Timeline</h1>` + `#tlx-root` with `.loading-spinner`, then calls `rpc('getTimelineData', { filter: currentFilter })`.
  2. On response, builds `prepareTimeline(dataset)` (sessions linked into families, work intervals, waits, answers, unattended stretches, per-day totals, selectable bounds); clears cached texts and text highlight; closes picker.
  3. Restores `showText` from panel state `timelineShowText` (default false), then runs `applyNavHint(consumeNavHint() ?? firstLoadLink(), prepared)` for the first load (only once per webview load).
  4. Ensures `state.date` is a valid date within selectable bounds; if not, picks nearest active day (latest active day ≤ requested date, else first active day; with no active days, range start or today). Clamps/initialises `state.range` when needed.
  5. Draws full page, persists view (`timelineView` state key + `#view=…` hash via `history.replaceState`; failures ignored), scrolls to selected lane if requested.
- **Success:** Day/Week/Range shows lanes, strip, callouts, KPIs, legend, impact, detail; Families shows range-wide families. Default initial Day view shows the latest active day of the loaded range.
- **Failure:** RPC rejection is caught by `withErrorBoundary('Timeline', …)`, replacing content with `⚠️ Failed to render Timeline`, error message, and `Try reloading the dashboard (Ctrl+Shift+P → "AI Engineer Coach: Reload Data")`. No sessions in loaded range → `.tlx-empty`: `No sessions in this range. Pick a longer range, or another workspace or harness.` (toolbar/filters not rendered).

### Switching views

- **Trigger:** Click a button in `#tlxView`.
- **Behavior:** Sets `view`; if entering Range with no range, initialises default range (week view → current week Mon–Sun; otherwise last 7 days ending `state.date`), clamped to selectable bounds; closes calendar; clears `rangeCapped`. Families reuses loaded `p.dayTotals` for its toolbar and hides filters/day strip/etc.
- **Success:** Lanes/KPIs/callouts/impact/strip recomputed from the view window; URL hash updated (`view=day&date=…`, `view=week&date=…`, `view=range&from=…&to=…`, `view=families`) and saved to panel state.
- **Failure:** None specific; selecting Range when no date is loaded falls back to bounds/first active day.

### Previous / Next navigation

- **Trigger:** `#tlxPrev`/`#tlxNext` click or unmodified ArrowLeft/ArrowRight while Timeline has focus (not inside INPUT/SELECT/TEXTAREA/BUTTON/A/contentEditable and picker closed).
- **Behavior:**
  - Day: previous/next **active** day in `p.days` (or nearest around non-active picked date).
  - Week: previous/next active day before week start / at or after week end (so each step lands on a week with activity); if date is non-active, steps relative to date.
  - Range: shifts range by its own length (`stepRange`), stops at loaded edge keeping length where it fits; at edge button disabled / no-op.
  - Families: navigation ignored (`stepped` returns null, buttons disabled).
- **Success:** Date/range changes, all panels redraw, URL updated.
- **Failure:** At boundary no change; buttons disabled.

### Calendar date picking

- **Trigger:** Click `#tlxDateLabel` (non-Families).
- **Modal content:** `#tlxCal` dialog (`role=dialog aria-modal=true aria-label="Choose dates"`), mode segment, close, month nav, 6-week grid, status, quick buttons, key hint. Opens in mode matching view (`range` view → `A range`, else `A day`), focused on current range start or date clamped to bounds; month set to focused month; focus moves to focused day (or first selectable day).
- **Date-mode picking:** Clicking an enabled day (or Today) closes dialog, returns focus to `#tlxDateLabel`, calls `pickDate`: in Week view date moves to that day (week label updates to week holding it); in Day view opens that day; in Range view picking a day switches to **Day** view for that date.
- **Range-mode picking:** First click sets anchor (`From {d Mon}: now pick the last day.`); second click clamps `[first, last]` in either order to `lo..hi` and cuts from first day to max 92 days (`capped`), closes dialog and calls `pickRange`: switches to Range view, sets `date = range.to`; if range lies outside loaded days (clamp null) stays open/redraws. Same day twice yields a 1-day range.
- **Quick ranges:** `Last 7 days` (today−6..today), `Last 30 days` (today−29..today), `This month` (1st..today); each clamped/cut to loaded days; disabled if no loaded day in it. Switching to Range view.
- **Failure:** Clicking disabled outside-range days does nothing.
- **Keyboard:** Focus trap inside dialog (Tab/Shift+Tab cycle enabled buttons with tabindex≠−1); ←/→ ±1 day, ↑/↓ ±7 days, PageUp/PageDown ±1 month (clamped day of month), Home → week's Monday, End → week's Sunday (all clamped to `lo..hi` via `within`); Enter/Space activates focused button (pick); Esc closes and returns focus to date button; focus stays in calendar if a control becomes disabled (moves to month's tabbable day); clicking outside closes (returns focus to date button only if focus was in picker and click didn't focus another control); calendar repositions left on narrow panels to stay in viewport (8 px margin).
- **Persistence:** Picked date stays even with no activity as long as within loaded days and is restored when returning to the Timeline; Range `state.range` survives view changes and reloads of other date ranges (kept by dates, re-clamped).

### Step date persistence / deep links & address state

- **Trigger:** Address link `#view=…` on first webview load, or nav hint (`data-nav-hint` from another page), or reload.
- **Behavior:** Nav hint formats accepted: `YYYY-MM-DD` (treated as `date=YYYY-MM-DD`, view defaults Day) or query-like string `view=day|week|range|families&date=YYYY-MM-DD&from=YYYY-MM-DD&to=YYYY-MM-DD&session=<id>&family=<id>`. Invalid view → Day. Range link: real dates required and clamped to loaded bounds; no loaded day in range → falls back to Day view. `date` applied if valid `YYYY-MM-DD`. `session=<id>` matches a non-ctx session → sets focus (select + expand + scroll) and, if no `date`, opens its busiest day. `family=<id>` matches any session → selects its coordinator family, resets `verdict='all'`, `familyMin=2`, `familyQuery=''`. If session or family given, lane filters reset to default. On first load only (per webview instance): `location.hash` starting `#view=` wins over stored `timelineView`; otherwise stored view is restored; otherwise default Day.
- **Success:** View/date/selection restored and hash rewritten by `saveView`. On leaving Timeline to another page, app removes a `#view=…` hash with `replaceState` so reloads don't reopen Timeline.
- **Failure:** `history.replaceState` rejected by host → view kept in panel state only. Range with no loaded day → Day view.

### Date navigation and strip

- **Trigger:** Click strip day; click `‹`/`›`; arrow keys in timeline.
- **Behavior:** Day strip click in Range view opens Day view for that date; otherwise sets `state.date`. `#tlxStripMode` toggles Turns/Agent hours. Filtered strip recomputes per-day totals (cached by filter+mask signature) and uses those for bars, tooltips, calendar dots, and (Week) footer.
- **Success:** Selected day highlight, calendar highlight, strip footer and KPIs consistent.
- **Failure:** None.

### Filtering lanes

- **Trigger:** Change `#tlxHarness`, type in `#tlxQuery`, toggle any checkbox, click `Clear`.
- **Behavior:** Updates `state.filters`; `viewContext` recomputes lanes via `filterLanes`, view families, impact rows, KPIs, callouts, strip day totals, calendar activity. Selection falls back to best visible lane when the selected lane is filtered out; collapsed state preserved. `#tlxCount` updates and adds the explanatory suffix when filtered.
- **Success:** Only matching sessions counted in KPIs, callouts, impact table, strip and calendar; longest unattended still reflects whole family stretches.
- **Failure:** No matching lanes → day strip still shown (empty bars where filtered out), then `.tlx-empty`: `No session matches these filters.` with `Clear filters` button (resets filters). No sessions in period at all → `No sessions in this {view}.`

### Mask names

- **Trigger:** Toggle `#tlxMask`.
- **Behavior:** On: sets `masked=true`, clears lane query and family query, disables both search boxes and `#tlxShowText`, hides text section, re-renders names/repos/branches/models using `createNamer(p, true)`; on-page only (sidebar, export and chat tool unaffected). Off: restores real display names and text section state (showText preference preserved).
- **Success:** Masked names: top-level sessions `Session {index+1}`, child sessions `Child session {index+1}` (dataset index, 1-based); repositories `Repository A`, `Repository B`, … mapped in order of total credits desc then raw repo name asc, fallback `Repository`; branches blank; distinct non-empty models `Model A`, `Model B`, … in alphabetical order (empty stays empty/`—`), including custom deployment names. No pre-existing masked strings remain in `#tlx-root`; queries cleared so typed names don't persist.
- **Failure:** None.

### Group / colour changes

- **Trigger:** Click `#tlxGroup` or `#tlxColor`.
- **Behavior:** Re-renders lanes/connectors/family headers or lane colours. Collapse state keyed by coordinator ID remains; selection kept if visible, else recalculated.
- **Success:** Flat removes `.tlx-fam` headers and `.conn` connectors. Harness colours switch dot/segments/connectors.
- **Failure:** Disabled in Families view.

### Selecting a lane and keyboard navigation

- **Trigger:** Click lane (or label); Enter/Space on waits; ArrowUp/ArrowDown when focus is inside `#tlxLanes` or `#tlxFamilyList`.
- **Behavior:** Clicking a lane updates `selected` (clears text highlight) and focuses `#tlxLanes` without scrolling. ArrowUp/ArrowDown moves selection to previous/next visible lane (clamped) and scrolls it into view (`block: 'nearest'`), no wrap in lanes; in Families moves selected family up/down (clamped) and focuses `.frow.sel`. Arrow keys ignored when a form control/button/link has focus or calendar open; ArrowLeft/Right only when Timeline/body/root has focus. Shift/Ctrl/Alt/Meta modifier combinations ignored.
- **Success:** Detail panel updates (`aria-live=polite`), selection highlight follows.
- **Failure:** At list ends stays put.

### Family header collapse

- **Trigger:** Click `.tlx-fam` or Enter/Space when focused (multi-lane only).
- **Behavior:** Toggles coordinator ID in `state.collapsed`; sets `aria-expanded`. Collapsed family hides its lanes (and connectors). If selected lane becomes hidden, selection falls back to highest-credit visible lane.
- **Success:** Caret toggles `▾`/`▸`, rolling totals unchanged; non-multi headers are not interactive.
- **Failure:** None.

### Impact row click

- **Trigger:** Click or Enter/Space on `#tlxImpact tbody tr`.
- **Behavior:** Chooses coordinator lane if shown in family, else top shown lane by credits then index; removes family from collapsed set; sets `scrollToSelected`; selects lane; detail updates and front lane scrolls to centre (`block: 'center'`).
- **Success:** Selected lane and detail align with clicked family.
- **Failure:** No rows when no lanes.

### Prompts and questions

- **Trigger:** Enable `#tlxShowText` or open a different lane while enabled.
- **Behavior:** Sends `getTimelineSessionText` for that lane's window scope (once per load per lane/window; cached). Shows loading, then summary + items; if `superseded`, retries. Masking hides and disables; turning off returns to off text. Turning on persists `timelineShowText=true` in panel state; off persists false.
- **Success:** Prompt, reply tail, questions/answers, permission decisions and waits displayed in time order with scrub markers/cuts applied server-side.
- **Failure:** Missing log → `couldn’t be read again`; > 50,000 scope turns → too-many note, no read; RPC error → missing note.

### Clicking a hatched wait

- **Trigger:** Click `.wait` or focus + Enter/Space.
- **Behavior:** Selects that lane (clearing previous highlight unless this call sets it); if Show prompts is on and not masked, sets `textFocus` key and `textFocusEnd`, scrolls focused text item into view. If text is off/masked, selects lane but leaves no highlight. Highlight persists until lane opened another way, page reload, or masking/off toggle (no stale highlight appears later).
- **Success:** Detail panel shows the lane with the matching wait/question item highlighted/opened; clicking a question highlights only the matching question (or the one with same end when two started together).
- **Failure:** None.

### Opening linked sessions / family

- **Trigger:** Click detail links or a non-ctx family table row.
- **Behavior:** `openSession(index)`:
  - ctx session: no-op.
  - Range view with a range: if date given and inside range, sets `state.date` (keeps Range); keep Range if `date` given lies in range or (no date) session is active in the range; otherwise switch to Day view on `date ?? busiestDay(s)`.
  - Other views: if date given set date; else if Families view or session not active in current window, set date to its `busiestDay`; if Families view, switch to Day view.
  - Sets focusId, resets lane filters, redraws and scrolls selected lane into view.
- **Success:** Target lane visible and selected on the appropriate day/range; Families link opens the family with its coordinator selected.
- **Failure:** Context records and links hidden when not applicable (`parent outside…`, no fork source, no child, family size 1).

### Opening a family on the Timeline

- **Trigger:** Click `#tlxOpenFamilyDay`.
- **Behavior:** Clears family collapse, switches to Day view on `f.busiest`, grouping `Session tree`, focus lane = coordinator if active that day else shown member with most turns that day (tie index asc), resets lane filters.
- **Success:** Day view opens with that lane selected and scrolled into view. If no member has activity in range (`busiest` empty/no focus) button is not rendered.

### Families filtering, searching, sorting

- **Trigger:** Click verdict chip, type search, change sort or min sessions.
- **Behavior:** `shownFamilies` filters by query (any node's shown repo/name), `members >= familyMin`, verdict (`wide` checks flag; others verdict equality), sorts as selected. If current selected family is no longer shown, selects first shown or none.
- **Success:** List, count, aside and remaining running total update; verdict chip `aria-pressed` updates; selection follows filter.
- **Failure:** Empty list shows `No family matches these filters.` and aside `Select a family to see its sessions.`

### Navigating to Context Health

- **Trigger:** Click `Context Health › Prompt Cache ›` or `Token Types ›` in detail panel.
- **Behavior:** App-level `[data-page]` handler navigates to `config-health` with nav hint `prompt-cache` or `token-types`.
- **Success:** Config Health opens on that sub-tab (`#ctxSubTabCache` active for Prompt Cache).
- **Failure:** Token Types link absent when `FF_TOKEN_REPORTING_ENABLED` false.

---

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getTimelineData` RPC → `Analyzer.getTimelineData` (`TimelineAnalyzer`) | Page load; sidebar filter change (re-render) | `{ filter: DateFilter }` — `validateDateFilter` accepts string `fromDate`, `toDate`, `workspaceId`/`workspace`, `harness`; omitted if none | `TimelineDataset` | Pure local computation. `{sessions: TimelineSessionRecord[], forkedSessions: number, from?: ms, to?: ms}`; `from`/`to` are local midnights of first requested day and day after last day. Sessions sorted oldest first (active first, then context records). Includes full family members as context records (`ctx: true`) even with no activity in range or hidden by sidebar filters. `name`, `branch`, `repo`, `model` are scrubbed in the analyzer. No prompt/response text. Relay answer pairing computed once over the whole log per analyzer (`pairedRelays`). |
| `getTimelineSessionText` RPC → `loadTimelineTextFromDisk` | Show prompts turned on for a lane, or lane/window changes while on | `{ sessionId: string, scope: TimelineTextScope }`; scope validated: finite numbers, `to > from`, `turns` array ≤ 50,000 of `{t: finite number, id?: string}` | `TimelineSessionText \| TimelineTextSuperseded \| null` | Returns `null` on invalid params, unknown session, missing source, read error, or scope > limit. Reads the full session from its log in the parse worker, filters to scope turns (matched by turn identity, else a time only one turn has) and waits overlapping/asked/answered in the scope window, scrubs (secrets, links, emails, home, names) and cuts text (MAX_TEXT 4000 prompt/ask/answer/intention; MAX_REPLY 1500 reply/before; tool 40; max 20 choices × 300). For forks with `inheritedTurns`, `kept` = fork's own request identities so copied turns aren't shown/read from the fork. Worker returns `{superseded:true}` if a newer text request replaced this one before it ran. Only this RPC carries text; dataset, chat tool and export never do. |
| `TimelineAnalyzer.getSessionDetail` (via `getSessionDetail` RPC when opening session detail from other pages) | Not called directly by Timeline render; shared session detail path | `{sessionId}` | `Session` (analyzed turns wrapped with fork ownership) | Listed because Timeline session links/other pages rely on the same session IDs. Timeline page itself does not call `getSessionDetail`. |
| `getSessionTimeline` RPC → `Analyzer.getSessionTimeline` | Lazy drilldowns (Context Health / Prompt Cache / context timeline); not fetched by Timeline page itself | `{ sessionId }` | `SessionTimelineData \| null` = `{sessionId, harness, unit: 'calls' \| 'requests', timeline: CallTimeline \| null, cache: SessionCacheLayer \| null, context: SessionContextLayer \| null}` | Shared timeline primitives: `call-timeline.ts` (`CallTimelineBuilder`, `MAX_TIMELINE_BUCKETS = 120`, `CallTimeline`, `CallTimelineBucket`), `call-timeline-chart.ts` (layered Chart.js chart, `MAX_MARKER_LABELS = 12`, `callTimelineTable` text table), `context-timeline.ts` (`MAX_TIMELINE_COMPACTIONS = 100`, `buildContextLayer`), `cli-turn-context.ts` (`TurnContextAccumulator`), `agent-compaction.ts` (`readClaudeCompaction`, `codexCompaction`, `requestCompactionFields`), `codex-fork-usage.ts` (Codex fork own-token accounting), `fork-ownership.ts` (Claude fork copy ownership). `TimelineCompaction`: callIndex, requestIndex, tokensBefore, tokensAfter\|null, tokenLimit\|null, trigger automatic/manual/other\|null, failed. |
| MCP tool `aiEngineerCoach_timeline` | Chat model invocation (`@aicoach`) | `{date?: 'YYYY-MM-DD', ...DateFilter}` | JSON summary from `formatTimeline` | Uses same `prepareTimeline`/`buildLanes`/`buildViewFamilies`/`timelineKpis`/`viewInsights`/`buildFamilies`/`familiesInsights` rules with `createNamer(p, true)` (names/repos always masked, branches blank); validates civil dates and reports requested vs observed range; no text. |
| Summary export (`summary-export.ts`) | User exports summary | Date filter | Markdown section `## Autonomy and Delegation (Timeline)` | Counts only: typed/automated turns, agent hours, waits started (and on question/permission), waiting hours, answered Q/P, families, child sessions, child input, family credit share, no-input/stepped-in/wide counts. Not masked (export is local) and contains no text. |

---

## Page Relationships

- **From**
  - Sidebar navigation item `Timeline` (`data-page="timeline"`, `#badge-sessions` badge labelled "Timeline sessions").
  - Address/URL hash link: `#view=day|week|range|families&…` (opens Timeline directly on load; `#view=` regex in `app.ts` `startPage`).
  - Nav hint from Curiosity "Open in Timeline" link (`data-page="timeline"` `data-nav-hint="{session.date}"`).
  - Nav hint from Anti-Patterns aggregate example link ("View example", `data-nav-hint="{toDateStr(lastTs)}"`).
- **To**
  - Config Health → Prompt Cache (`data-page="config-health"` `data-nav-hint="prompt-cache"`), and Config Health → Token Types (`data-nav-hint="token-types"`, only when token reporting feature flag is on).
  - Same page: Families view (via `Show family in Families ›` or view toggle), Day view from Range strip click / family "Open on the Timeline".
  - Links to parent session, fork source, first child, first child in same dataset (in-page selection, not route).
- **Data coupling**
  - Sidebar **date range, workspace and harness** filters (`currentFilter`) are passed to `getTimelineData`; changing them reloads the whole Timeline (and other pages).
  - Timeline's local filters, view, mask, showText, collapse, family filters are page-local and do not affect other pages, the sidebar, the export, or chat tools.
  - View selection/date persisted in webview state (`timelineView`) and browser hash; hash cleared when navigating away from Timeline.
  - `showText` preference persisted in webview state (`timelineShowText`).
  - The chat tool `aiEngineerCoach_timeline` and summary export share the same `timeline-model.ts` metrics/families but always mask names (chat) / include counts only (export).

---

## Business Rules and Edge Cases

### Session linkage rules (`timeline-links.ts` + `analyzer-timeline.ts`)

A session's parent is found only from logged evidence, never from message wording. Sessions matched by ID case-insensitively. First link wins; self-links skipped.

1. **`create` links (Copilot App / Copilot CLI):** a session whose ID appears in another session's `create_session`, `open_pr_session` or `open_issue_session` result is that session's child.
   - `create_session` result (`childSessionCreatedAt`) is proof of birth and always wins over any other session's call regardless of ages.
   - `open_pr_session` / `open_issue_session` (`childSessionOpenedAt`) can open an existing session: skipped if the child's own `creationDate` is **more than 5,000 ms (`OPENED_BEFORE_MS`)** before the open call. Otherwise the earliest session that reports starting a child is its parent.
   - `created` timestamp on the child = earlier of parent's two logged records of its `create_session` call (tool start or app request); connector starts there, else at child's first shown activity.
2. **`harness` links (Codex / OpenCode):** the parent thread/session the harness recorded (`parentSessionId`: Codex `parent_thread_id`, OpenCode `parentID`).
3. **`relay` links:** otherwise, the session that relayed the child's **first** message (`relaySenderId`) — later relayed reports from children never count.
4. **Cycles dropped:** for each loop, drop all `relay` links on the loop; if none, drop the oldest session's link.
5. **Claude Code sub-agents** are part of their parent session's lane, not separate family nodes.
6. **Forks are not family links** (Codex `forked_from_id`; Claude Code `--fork-session`). Copilot App/CLI log only `fork_count` (no source) so their forks aren't linked (`forkedSessions` count reported in fork note).

### Forks and copied turns (`fork-ownership.ts`, `codex-fork-usage.ts`, docs)

- **Codex:** fork logs source thread (`forked_from_id`). Fork's own tokens only: usage Codex logged per response (by thread/response ID), or in older builds token counts less the inherited part of the first count.
- **Claude Code (`--fork-session`):** fork starts with source messages copied with same IDs and original older times. A message also held by another session, or more than **1 second (`COPY_LEAD_MS`)** older than the fork's first line, is a copy: counted once, in the session that owns it, on every tab and in the export. Fork source = session holding the latest copied message. When opening lines are missing, transcripts starting with same prompts in same order as another that logged them live (`loggedLive`) infer a fork; if two sessions hold the copied history equally (tie) the fork is linked to neither and says source can't be told; copied prompts still count once, sub-agent turns stay with the fork. Otherwise nothing says which copied, so neither is taken for a fork and both keep shared turns. When source not in loaded logs: `fork of a session not in these logs`. `inheritedTurns` not included in `turns` and `committed` text reads (kept set).

### Names, branches, repositories, privacy and credits

- **Display names:** Copilot App/CLI `workspace.yaml` names are shown **only** when `user_named: true`, and **not** when they repeat the first prompt or its first words (case/whitespace/punctuation-normalised `isPromptText`; a name ending inside a word of the prompt doesn't count as repeating). Automatic titles and unknown-origin names read `Untitled {harness} session {N}[ · {d Mon}]`. Names > 90 chars truncated with `…`. Other harnesses: empty name → Untitled format.
- **Repository:** repository/folder name only (last segment), never a path. Xcode logs none (workspace name is conversation title) so empty → displayed `no repository` when unmasked. Repository named only after the user reads `personal repository`.
- **Scrubbing before display (analyzer/parse worker):** links (`https://…`) → `[link]`; email addresses → `[email]`; quoted/unquoted drive, UNC and absolute POSIX paths → `[path]`; home directory → `~`; OS account names/signed-in GitHub handles (≥ 3 chars, excluding generic names `vscode`, `codespace(s)`, `node`, `root`, `runner`, `ubuntu`, `user`, `users`, `admin`, `administrator`, `developer`, `default`, `guest`, `vagrant`, `azureuser`, `docker`, `app`, `coder`, `gitpod`, `test`, `owner`, `home`) removed from labels; in branches OS account name becomes `[name]` and signed-in handle first word (`handle/`, `handle-`, `handle_`) stripped even if short. Branch max 60 chars. Docs note this isn't a guarantee for free text typed into a name.
- **Client label:** Copilot App vs Copilot CLI from `workspace.yaml` `client_name`; without it, labelled `Copilot App` (docs/content/observe/timeline.md). Harness label shortening: `GitHub Copilot App` → `Copilot App`, `GitHub Copilot CLI` → `Copilot CLI`, `Claude` → `Claude Code`.
- **Model** = most frequent `modelId` among the session's turns in range (or context when no turns), ignoring placeholder IDs starting with `<`; empty if none logged.
- **Credits** only from Copilot App/CLI `aiCredits`; others show time and turns. `formatCredits` rounds to whole number.
- **Mask names** scope = Timeline page only. Sidebar still shows picker/workspace; summary export not masked; chat tool always masked independently. Mask clears both search boxes and turns off/hides prompts text (toggle disabled) while on. Hidden help text is exposed via `aria-describedby` for both Mask names and Show prompts.
- **Prompt text privacy:** Timeline dataset carries no prompt/response text; the `@aicoach` chat tool and summary export never receive it. Text read only when user enables Show prompts for a lane; background parse worker reads the log fresh, filters to requested scope turns/waits, scrubs credentials (`[secret]`: private keys, well-known token formats, JWTs, Authorization headers, connection-string secrets, env/JSON/YAML/query `key=value` with names like password/secret/token/API key, credential flags, long random/hex keys, prose password, lone-word reply right after a request for a credential, long letter+digit runs on lines mentioning a credential), links, emails, home folder (`~`), user names (`[name]`), and cuts long text (4000 head / 1500 reply tail / 40 tool / 20×300 choices); answers to questions that ask for a secret (`asksForSecret` regex) forced to `[secret]`; a lone word ≤200 chars with no whitespace sent right after a reply asking for a credential is also replaced. Compaction turns: no prompt, no reply (summary not shown). Harness/system turns: prompt hidden, reply shown. Not a guarantee (docs); Mask names is the hard hide.

### Questions, waits, relays, edge rules

- Questions = Copilot `ask_user`, coordinator-relayed child questions, Claude Code `AskUserQuestion`.
- An answer counts when logged (result from user, even same ms as question). Interrupted question stops agent but isn't an answer. An unanswered question/permission stops the agent until next logged harness event, unless `human_response.recorded` says answered later (then stops until that record and counts answered then).
- Answer time = recorded answer time when logged, else result time; can precede the question's own log entry. A question answered before its request was logged has no measurable wait start: answer counts, no waiting time.
- Permission prompts count as requests to user only when a person decided (`host_policy`, `unattended_fallback` not counted). Older Copilot logs with no decision source: prompt stops agent but isn't counted as answer.
- Relayed question counted once: in child that asked it when a session the relaying session started (directly/descendant) logged its own answer; else in relayer. Pairs found once over whole log: by shared `request_id` first, else nearest answer within **10 s (`RELAY_MATCH_MS`)** not known to be for another request. A paired relay is no answer/input/activity of relaying session on any day, but its blocked time still counts as that session's waiting.
- Answers are points in time; active days include days holding only an answer (at midnight counts on its day). A Copilot session whose only logged activity is an answer to a permission prompt has no turn; Timeline shows it as a lane with that wait; other tabs don't count it.
- A day wholly inside an unanswered stop is not an active day for the session even if the turn continues after it.
- Wait quoted with `(N on a question or permission)` = started waits minus idle waits.
- Weeks are Monday–Sunday local dates; day/week/range windows are half-open `[start midnight, next midnight)`; DST days have 23 or 25 hours; dates parsed as local `YYYY-MM-DD` and validated real calendar dates (`isDate`).

### Range rules (`timeline-range.ts`)

- Range = whole local days both included; `MAX_RANGE_DAYS = 92`. `clampRange(a, b, lo, hi)`: orders dates either way, clips to loaded days, cuts from first day to 92 days with `capped=true`, returns null when no overlap with loaded days.
- `stepRange`: move by range length; at edge keeps length where fits; null at edge already reached.
- Quick ranges: `last7` = today−6..today; `last30` = today−29..today; `month` = 1st of today's month..today; always clamped to loaded days.
- `shiftDateByMonths`: 31 Jan + 1 month → 28/29 Feb; month grid = 42 days starting Monday on/before the 1st.
- Range note text: capped → `Ranges are cut to 92 days, so this one ends on {to}.`; >31 days → `Over {n} days the lanes are dense: pick fewer days to tell single turns apart.` (both joined by space if both apply).

### Empty / loading / error / edge states

- No non-context sessions in loaded range → page-level empty message only (no toolbar).
- No lanes in period → strip + `No sessions in this {view}.`; with active sessions but none matching filters → strip + `No session matches these filters.` + `Clear filters` button.
- Detail panel with no selection → `Select a lane to see its turns.`
- Family view no families → `#tlxNoFamilies` explanation card; toolbar + how-measured still present; filter chips/list/aside omitted.
- Family list filtered empty → `No family matches these filters.`, aside prompt.
- Session with no turns but work/waiting/answers in window: turn table omitted, no-turn note; lane still drawn.
- Session with no turn in `s.turns` but activity (`ctx: false`) still has lane; lane edges derived from work/waiting/answers.
- Peak parallel 0 → subtext `—`; agent time per prompt with 0 typed prompts → `—`; family credit share with 0 credits → `—`; family with 0 credits alongside credited family shows `0.0%` (known share 0).
- Families with 100% of sessions but 0 agent time → `0% of all agent time` (share of zero is real when denominator > 0).
- Missing `agentMs`/credits display formatting for CN? No — en-US counts.
- Feature flag: `FF_TOKEN_REPORTING_ENABLED` gates only the `Token Types ›` link (and unrelated token pages); Timeline otherwise unaffected.
- Host gating: none for Timeline; chat tool `aiEngineerCoach_timeline` requires VS Code LM registration and loaded analyzer.
- Keyboard accessibility: see scenarios; `#tlxLanes` tabindex=0 with aria-label; wait elements role=button; clickable rows tabindex=0 + Enter/Space; `#tlxDetail`/`#tlxFamilyDetail` aria-live polite; calendar dialog focus trap and Esc; hidden help spans referenced by `aria-describedby`; native `<details>`/`<summary>` for How measured and before/reply disclosures; Chart/table alternatives are not on Timeline (lane elements carry titles and ARIA roles). Day strip buttons have `title` and `aria-label`.
- Focus/scroll: selecting lane focuses `#tlxLanes`; deep-link focus scrolls lane/family row to centre; wait highlight scrolls text item to nearest; calendar keeps focus inside and restores to date button.
- Persistence & stale responses: text reads keyed by session+window; stale results dropped if map entry replaced or Timeline reloaded; superseded responses retried if still shown. Calendar pointer-outside listener closes only when open; redraw keeps focus if element disappears/disabled.
- `showText` starts off each new webview unless state holds `timelineShowText: true`; wait clicks leave no stale highlight across mask/off/reload.
- Day/week/range consistency: every interval is built over whole log then clipped to date range, then to view window, so Range view equals its days summed for times/counts (peaks, longest stretches, distinct sessions and percentages don't add up per docs).

### Docs vs code notes

- Code and docs agree on thresholds, labels, verdicts, masking and linkage. Code adds exact microcopy documented above (docs summarise). `docs/content/observe/timeline.md` mentions Copilot `client_name` default label; code path is in `session-workspace-meta.ts`/parser. No conflicts found; code is authoritative.

---

## Recreation Checklist

- [ ] Page shell `<h1>Timeline</h1>` + `#tlx-root.tlx` spinner; fetch `getTimelineData` with `{filter: currentFilter}`.
- [ ] Build shared model (`prepareTimeline`): linkage rules (create/harness/relay, 5 s open tolerance, cycle drop), forks & copied-turn removal, waits (2–120 min idle gaps, 30 min long, answered Q/P), unattended stretches (≤2 min pauses, whole family), day totals.
- [ ] Toolbar with Day/Week/Range/Families segment, Session tree/Flat, Family/Harness colour, Mask names, prev/next active-day/week/range navigation, date label formats.
- [ ] Calendar dialog: A day / A range modes, 6-week Monday grid, activity dots a0–a3 with thresholds, disabled outside loaded range, hover/aria turn + agent-hours text, Today & quick ranges clamped, status text, focus trap, arrow/PageUp/Down/Home/End/Esc keyboard, outside-click close, narrow panel reposition, focus return.
- [ ] Range view: default range, 92-day cap with note, >31-day density note, step by length, clipped to loaded days, per-length axis ticks (6 h / day / every other day / Mondays).
- [ ] Day strip with Turns/Agent hours toggle, stacked typed/automated bars, tooltips, filtered per-day totals and empty-bar behaviour, selected/highlight states, footer totals matching KPIs, click-to-open-day in Range.
- [ ] Callouts (three exact findings + edge wording), six KPI cards with exact labels/subtexts and values.
- [ ] Legend with all symbols and view-specific hint.
- [ ] Filter bar with harness select, repo/model search (masking disables/clears), 5 checkboxes, Clear, shown count and filter suffix; filtered KPIs/callouts/impact/strip/calendar; empty-filter state with Clear filters.
- [ ] Lanes: tree/flat ordering, family headers with collapse, connectors from `created ?? first`, lane colours, per-lane label, tooltips, work segments, idle/ask hatched waits as keyboard-operable buttons, sender markers (you/agent/autopilot/other), sub-agent badges, parent/fork notes, fork footer paragraph.
- [ ] Detail panel: header facts/origin/fork, 4 mini KPIs, turns table, no-turn note, token/duration footer, links (parent, fork source, first child, family, Prompt Cache, gated Token Types).
- [ ] Prompts and questions: off by default, persisted preference, masked/off/loading/missing/too-many/ready states, 50,000-turn scope guard, one RPC per lane+window, superseded retry, turn/question/permission/wait item structures, decision map, time formatting, wait-click highlight with tie-break by end and clearing rules.
- [ ] Families view: how-to card, empty card, insights bullets, 6 KPIs, 4 verdict chips, search/sort/min/count, ranked rows with biggest children/✋/verdict/bars/running total, aside with verdict text/habit/KPIs/Open-on-Timeline/tree table with context rows, row click opens session, selection follows filters.
- [ ] Masking: Session/Child session N, Repository A/B…, Model A/B…, branch hidden, searches cleared/disabled, Show prompts hidden/disabled, page-only scope; display-name rules (`user_named`, prompt-repeat suppression, Untitled format); analyzer scrubbing of labels/branches/repos.
- [ ] Host privacy: dataset never carries text; `getTimelineSessionText` validates scope, reads log fresh in worker, filters to scope/kept, scrubs secrets/links/emails/home/names, cuts lengths, returns superseded/null; never used by chat tool/export.
- [ ] URL/hash + panel-state persistence (`timelineView`, `timelineShowText`), deep-link formats (`YYYY-MM-DD`, view/date/from/to/session/family), nav hints, hash cleared when leaving Timeline, first-load precedence hash over saved view.
- [ ] Global keyboard handler with modifier/form-control/calendar guards, ←/→ view stepping, ↑/↓ lane/family navigation only when list focused, Enter/Space activation, focus restoration.
- [ ] How-measured collapsed disclosure with 6 bullets + closing line, state survives redraws.
- [ ] Loaded-range bounds and nearest active day logic, picked-date-without-activity retention, load/error/empty states.
- [ ] Tests mirrored: synthetic family fixture (6 lanes, 5 sessions in family, 2 waits ask, connectors 4, relay lane, masked screenshot, Family details), day/week/range/calendar/strip/mask/text/families/deep-link/keyboard e2e groups.
