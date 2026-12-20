# 02. Timeline

> **Section:** Observe
> **Route key:** `timeline` (native OpenCode Desktop GUI page)
> **Source files:** `packages/opencode-plugin/gui/page-timeline.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `gui/page-utils.ts`, `gui/data-types.ts`, `src/rpc.ts`, `src/index.ts`, `src/coach-service.ts`, `src/core/analyzer-timeline.ts`, `src/core/analyzer.ts`
> **Host availability:** Local OpenCode Desktop only. Non-local sessions render the static remote notice (page 20).

## Overview
Timeline summarizes local OpenCode sessions and session families for the current global Workspace + Date Range filter. It is a read-only, table-and-card report showing:
- nine headline KPI cards (sessions, families, turns, typed prompts, agent time, waiting time, sub-agents, compactions, tokens),
- short log-based callouts,
- a Families table,
- a Sessions table,
- a By Day table (most recent 31 days),
- a By Week table (ISO weeks).

The current page has **no timeline visualization**: no toolbar, date navigator, calendar dialog, day week/range/families views, day strip, lane/tree drawing, filters, detail panel, prompt reader, family verdicts, or name-mask toggle. It does not call any prompt-text RPC; it only consumes counts and timings from `getTimelineData`.

## Route and Entry
- Sidebar entry: group `Observe`, label `Timeline`, icon `clock` (`PAGE_DESCRIPTORS` in `gui/app-model.ts`).
- Loaded via `shell-controller.ts` `fetchPage("timeline", filter, now)` → `rpc("getTimelineData", { filter: buildWireFilter(filter, nowMs) })`.
- Uses the global filter only: `range` (`7d` / `30d` / `90d` / `all`, default `30d`) and optional `workspaceId`. No page-local controls.

## Layout and Regions
Rendered top-to-bottom in the scrollable content column:

```
pageHeader "Timeline"
  subtitle: "Sessions, families, turns and agent time · {rangeText}"
[ StatCard: Sessions ][ Families ][ Turns ][ Prompts you typed ][ Agent time ]
[ Waiting on you ][ Sub-agents ][ Compactions ][ Tokens ]

Section "Callouts"
  bullet text lines (at least one; fallback "No special callouts for this range.")

Section "Families"
  table: Family | Sessions | Turns | Typed | Agent | Waiting | Tokens | Span

Section "Sessions"
  table: Session | Repo | Model | Turns | Typed | Agent | Waits | Tokens

Section "By Day"
  table: Day | Sessions | Turns | Typed | Agent | Tokens

Section "By Week"
  table: Week | Sessions | Turns | Typed | Agent | Tokens
```

If there are no active (non-context) sessions, the page renders only `pageHeader` and `emptyState("No timeline sessions in this range. Try widening the date range or relaxing filters.")`.

Shared components from `gui/components.ts`: `pageHeader`, `statCard`, `section`, `emptyState`, `dataTable` (native `ui.table`, sticky header, compact rows). There are no charts or clickable rows.

## Controls and Fields
| Control | Where | Behavior |
|---|---|---|
| Workspace filter | Global header (page 20) | `select` `filter-workspace`; changing clears page cache and refetches `getTimelineData` with `workspaceId`. |
| Date range filter | Global header (page 20) | Segmented `filter-range` with `7d`, `30d`, `90d`, `all`; refetches with new `fromDate`. |
| `Sync` | Global header (page 20) | Calls `sync` then reloads shell metadata and the current page; busy state disables/loads button and sets titlebar busy. |
| Sidebar navigation | App shell | Client-side page switch; cached page data re-used when available. |
| `Retry` | Page error state | Calls `actions.retry()` → forced shell refresh. |

No page-local forms, buttons, filters, tabs, row selection handlers, or keyboard interactions exist.

## Data Received and Displayed
### RPC payload (`TimelineDataset`)
`getTimelineData({ filter })` returns:
```ts
{
  sessions?: TimelineSessionRecord[],   // shown sessions (active) plus context family members
  forkedSessions?: number,
  from?: number,                        // range start ms
  to?: number                           // range end ms
}
```
`TimelineSessionRecord`: `id`, optional `name`, `branch`, `repo`, `model`, `parent` (index into `sessions`), `via`, `created`, `turns?: TimelineTurn[]`, `context?: TimelineTurn[]`, `stops?: TimelineTurnWait[]`, `ctx?: boolean`.

`TimelineTurn`: `t` (start ms), optional `d` (duration ms), `k` (sender: `"you" | "agent" | "autopilot" | "compaction" | "other"`), `sub` (sub-agent launches), `comp` (compaction boolean), `cr` (credits), `tok` (tokens), `id`, `noDuration`, `w?: TimelineTurnWait[]`.

`TimelineTurnWait`: `s`, `e`, optional `k`, `a`, `at` (and server variants `rid`, `pr`).

The page consumes only `sessions`, `forkedSessions`, `from`, `to`. It ignores `record.branch`, `record.via`, `record.created`, `record.context`, `record.stops`, turn `workspaceId`/`cr`/`id`/`noDuration`, and wait `k`/`a`/`at`.

### Server behavior (`TimelineAnalyzer.getTimelineData`)
`src/core/analyzer-timeline.ts` filters sessions by workspace and optional harness, splits each session's turns by local-day range bounds (`fromDate`/`toDate`), emits a record only when the session has activity in range (`active`), includes out-of-range context turns in `record.context`, and appends other family members as context records (`ctx: true`). Turn fields are counts/timings only: `t` timestamp, `d = max(0, totalElapsed ?? 0)`, `k` sender marker, `sub` sub-agent launches, `comp` compaction flag, `cr` credits, `tok` logged tokens or prompt+completion tokens, `w` waits. No prompt/response text is included.

### Exact page calculations (`page-timeline.ts`)
**Per-session summary (`summarizeSessions`)** — maps every raw `d.sessions` entry by index:
- If the entry is not an object: `record = { id: "session-{index}" }`, no turns, all zeros, `root = index`, `ctx = true`.
- `turns = asArray(record.turns).filter(object)`.
- Wait aggregation: for every turn, for each `wait` in `asArray(turn.w)`: `waitCount += 1`; `span = asFiniteNumber(wait.e) - asFiniteNumber(wait.s)`; if `span > 0`, `waitMs += span`.
- `root`: follow `sessions[current].parent` indices up to 64 steps; stop on `<0`, out of range, missing/non-object parent, or cycle; start seen set with current index.
- `typedCount = turns.filter(t => t.k === "you").length` (only exact `"you"`; agent/autopilot/compaction/other are not typed).
- `agentMs = sum(max(0, asFiniteNumber(t.d)))`.
- `subagents = sum(max(0, asFiniteNumber(t.sub)))`.
- `compactions = turns.filter(t => t.comp === true).length`.
- `tokens = sum(max(0, asFiniteNumber(t.tok)))`.
- `first = min(turn.t)` over turns with `t > 0`, else undefined; `last = max(turn.t + turn.d)` over turns with `t + d > 0`, else undefined.
- `ctx = record.ctx === true`.

**Top-level empty check:** `active = summaries.filter(s => !s.ctx)`. If `active.length === 0`, show header + empty state; no tables/cards.

**Header range text:** if `d.from != null || d.to != null`: `Range: {from != null ? localDateString(from) : "open"} → {to != null ? localDateString(to) : "open"}`; else `Range: current filter`. Subtitle = `Sessions, families, turns and agent time · {rangeText}`.

**KPI cards:**
- `Sessions` = `formatNum(active.length)` (non-context only).
- `Families` = `formatNum(families.length)`.
- `Turns` = `formatNum(totalTurns)`.
- `Prompts you typed` = `formatNum(totalTyped)`.
- `Agent time` = `formatDuration(totalAgent)`.
- `Waiting on you` = `formatDuration(totalWait)`.
- `Sub-agents` = `formatNum(totalSub)`.
- `Compactions` = `formatNum(totalComp)`.
- `Tokens` = `formatNum(totalTokens)`.

All totals except `Sessions` are summed over **all summaries including `ctx` records** (not only active): `totalTurns`, `totalTyped`, `totalAgent`, `totalWait`, `totalSub`, `totalComp`, `totalTokens`. This is current behavior even though context sessions are labeled separately in the Sessions table.

**Families:** group all summaries by `summary.root` into a `Map`; each family entry:
- `id = "family-{root}"`, `root`, `name = summaries[root].record.name || record.repo || record.id || "Session {root + 1}"`.
- `members = group.length`; `activeMembers = group.filter(!ctx).length`.
- `turns`, `typed`, `agentMs`, `waitMs`, `tokens` = sums over all members (including ctx); `first = min(member.first)`, `last = max(member.last)`.

**Day and week aggregation:** iterate every summary (including ctx) and every turn with `t > 0`:
- `date = localDateString(t)`; `week = isoWeek(t)`.
- `isoWeek`: take local calendar year/month/day, construct `Date.UTC(y, m, d)`, move to Thursday (`dayNum = getUTCDay() || 7`, `+4 - dayNum`), compute week number from UTC Jan 1.
- Per bucket: `turns += 1`; `typed += 1` if `turn.k === "you"`; add `summary.index` to a `Set` for distinct `sessions`; `agentMs += max(0, t.d)`; `tokens += max(0, t.tok)`.
- `By Day` rows sorted date descending, sliced to 31; `By Week` rows sorted week descending (all weeks).

**Formatting helpers (`gui/format.ts`):** `formatNum` (`x.xK/M/B`, rounded integer below 1000); `formatDuration` (`<1000` → `N ms`; `<60s` → `x.x s`; `<1h` → `x.x min`; else `x.x h`; invalid/negative → `—`); `localDateString(ms)` returns local `YYYY-MM-DD`.

**Callouts (in order, bullet `•`):**
1. If any family has `members >= 8`: `{N} wide session famil{y|ies} (8+ family members).`
2. If any family has `members > 1`: `{N} famil{y links|ies link} several sessions.`
3. Busiest session = summary with max `turnCount` (ties keep first): if `turnCount > 0`, `Busiest session: {name || repo || id} ({turnCount} turns).`
4. If `totalWait > 0`: `{formatDuration(totalWait)} spent waiting on your answers across {sum(waitCount over all summaries)} wait(s).`
5. If `d.forkedSessions` truthy: `{forkedSessions} forked session(s) counted without a logged source.`
6. If none added: `No special callouts for this range.`

**Families table:** columns `Family` (`full`), `Sessions` (80, end), `Turns` (70, end), `Typed` (70, end), `Agent` (90, end), `Waiting` (90, end), `Tokens` (80, end), `Span` (190). Row values: `family: f.name`; `sessions: "{activeMembers}"` or `"{activeMembers} / {members}"` when members differ; `turns`, `typed` raw numbers; `agent: formatDuration(agentMs)`; `waiting: formatDuration(waitMs)`; `tokens: formatNum(tokens)`; `span: "{localDateString(first) || '—'} → {localDateString(last) || '—'}"`. Empty text (unreachable when active sessions exist because each active session forms a family): `No session families in this range.`

**Sessions table:** includes all summaries (active and context), in dataset order. Columns `Session` (`full`), `Repo` (120), `Model` (120), `Turns` (60, end), `Typed` (60, end), `Agent` (90, end), `Waits` (60, end), `Tokens` (80, end). Row: `session: "{record.name || '(unnamed)'}{ctx ? ' (context)' : record.parent != null && record.parent >= 0 ? ' ↳ child' : ''}"`; `repo: record.repo || "—"`; `model: record.model || "—"`; `turns: turnCount`; `typed: typedCount`; `agent: formatDuration(agentMs)`; `waits: waitCount`; `tokens: formatNum(tokens)`. Empty: `No sessions in this range.`

**By Day table:** columns `Day` (`full`), `Sessions` (80, end), `Turns` (70, end), `Typed` (70, end), `Agent` (90, end), `Tokens` (80, end). Row: `date`, `sessions: day.sessions.size`, `turns`, `typed`, `agent: formatDuration(day.agentMs)`, `tokens: formatNum(day.tokens)`. Empty: `No dated turns in this range.`

**By Week table:** same columns with `Week` header and `week` id/key; empty: `No weekly turns in this range.`

## Interactions and RPC Calls
- **Navigation to Timeline:** `setPage("timeline")` commits page state, persists `page` preference at action layer, and calls `ensureLoaded()`. If `timeline|range|workspaceId` is cached as `ready`, no RPC is made. Otherwise `getTimelineData` is called once with the current wire filter.
- **Filter change:** `setRange`/`setWorkspace` clear all page caches, increment the controller generation, and reload only the current page report. They do not resync sessions or reload workspaces/capabilities.
- **Sync:** forces `sync` + `getWorkspaces` + `getCapabilities` + current `getTimelineData`; old page content stays visible with a `Refreshing Timeline` progress bar when the page was already ready.
- **Retry:** only available from error UI; triggers `ensureLoaded(true)` (full refresh sequence).
- **No row clicks:** `dataTable` is called without `onRowPress`; there is no detail panel, session selection, or on-demand prompt fetch.
- **No nested or parallel RPCs** on Timeline.

## States
| State | Condition | Rendering |
|---|---|---|
| Shell loading | shell `idle`/`loading` | Header + loading view. |
| Shell error | sync/metadata error | Error text + `Retry`. |
| Page loading/idle | no ready cache | `loadingView("Loading Timeline")` or `loadingView("Timeline")`. |
| Page error | `getTimelineData` rejects | Error text + `Retry`. |
| Refreshing | forced refresh while ready | `Refreshing Timeline` indeterminate bar above retained content. |
| No active sessions | `active.length === 0` (including empty `sessions`) | Header + `emptyState("No timeline sessions in this range. Try widening the date range or relaxing filters.")`; no KPI cards/tables. |
| Context-only sessions | sessions exist but all have `ctx: true` | Treated as no active sessions → same empty state. |
| No dated turns | sessions exist but all turns have `t <= 0` | Cards/tables render with zero-value stats; By Day/By Week show their empty messages. |
| Malformed records | non-object session entries | Defensive zero summaries with `ctx: true`; cannot crash rendering. |

## Persistence and Preferences
- No page-local persisted state (no selected session, view mode, or filters).
- Only the global `page` preference (`ai-engineer-coach.preferences.v1` via host Store) is saved on navigation; global range/workspace filter is in-memory only and resets on restart.
- Page result is cached in memory keyed `timeline|{range}|{workspaceId ?? ""}` until filter change, invalidation, or plugin reload.

## Privacy, LLM, and Network Behavior
- Timeline reads only locally computed aggregate timings/counts from `getTimelineData`; no prompt, response, branch, or path text is rendered (session name/repo/model come from the scrubbed server labels).
- No LLM calls, no network calls, no telemetry. Page is unaffected by `llm: false`; the shell footer only reflects LLM capability status.
- Non-local sessions render nothing from local data and make no RPC calls (remote notice shell).

## Current Limitations / Deferred (NOT part of current version)
- **Not implemented:** Day/Week/Range/Families view switch, previous/next date navigation, date label/calendar dialog, range note, lane/tree drawing, day strip bars, legend, filter bar (query/typed/waited/subagents/one-turn/family), family query/sort/min/count, verdict chips, family insights/aside, session detail panel, turn table, prompt-reader RPC (`getTimelineSessionText`), keyboard navigation, name-mask toggle, Context Health links, `timeline-model.ts` integration in the GUI.
- **Current calculation limitation:** GUI recomputes KPIs from raw dataset turns rather than `prepareTimeline`/`timelineKpis`; totals include `ctx` context-family records while the `Sessions` card counts only non-context sessions. Day/week buckets also include ctx turns. `waits` counts all waits, including zero/negative-span waits not added to wait time. `record.context` turns are ignored.
- No harness breakdown/selector (OpenCode-only surface).

## Page Relationships
- **From:** sidebar Observe → Timeline.
- **To:** none (no outbound links or clickable rows).
- **Shared state:** global filter + page cache; Sync/Retry handled by shell.
- **Server coupling:** `getTimelineData` in `CoachService` → `Analyzer.getTimelineData` → `TimelineAnalyzer.getTimelineData` (`src/core/analyzer-timeline.ts`).

## Recreation Checklist and File Map
- [ ] Register page `{ id: "timeline", label: "Timeline", group: "Observe", icon: "clock" }`.
- [ ] Fetch `getTimelineData` with `{ filter: buildWireFilter(filter, now) }`; cache per page+range+workspace.
- [ ] Summarize sessions: turn/typed/agentMs/waitMs/waitCount/subagents/compactions/tokens/first/last/ctx/root (parent loop capped at 64 with cycle guard).
- [ ] Empty state when no non-context sessions, with exact copy and subtitle.
- [ ] Nine stat cards with exact values/sums (note totals include ctx records) and formatting.
- [ ] Callouts with exact wording/order including wide families (≥8), multi-session families (>1), busiest session, waiting time, forked sessions fallback.
- [ ] Families table with active/total session notation, sums, span; Sessions table with context/child suffixes and repo/model/waits; By Day (desc, max 31) and By Week (ISO week, desc) tables.
- [ ] Error/loading/refreshing/Retry via shell controller; no automatic retry.
- **File map:** `gui/page-timeline.ts` (all rendering/calculations), `gui/format.ts` (`formatNum`, `formatDuration`, `localDateString`, `sum`), `gui/components.ts`, `gui/app-model.ts`, `gui/shell-controller.ts` (`getTimelineData` dispatch/cache), `gui/data-types.ts` (`TimelineDataset`, `TimelineSessionRecord`, `TimelineTurn`, `TimelineTurnWait`), `src/coach-service.ts` (`getTimelineData`), `src/core/analyzer-timeline.ts`.
- **Tests:** `tests/gui-pages.test.mjs` (populated sessions/families/days/weeks, sparse empty state, error/retry), `tests/gui-init.test.mjs` (navigation fetch/cache), `tests/gui-shell-controller.test.ts` (page load/cache/filter/refresh).
