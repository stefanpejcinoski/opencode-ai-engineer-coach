# 07. Curiosity

> **Section:** Measure
> **Route key:** `curiosity` (sidebar `[data-page="curiosity"]`; address/Copilot app canvas opens with query `?page=curiosity`)
> **Source files:** `src/webview/page-curiosity.ts`, `src/webview/curiosity-charts.ts`, `src/webview/curiosity-icons.ts`, `src/webview/styles-pages.css` (`.curiosity-*`), `src/webview/render.ts` (`PctBadge`), `src/webview/panel-rpc.ts` (`getCuriosity`, `getSessionDetail`), `src/core/analyzer-curiosity.ts`, `src/core/curiosity.ts`, `src/core/curiosity-activity.ts`, `src/core/curiosity-balance.ts`, `src/core/curiosity-context.ts`, `src/core/curiosity-sequences.ts`, `src/core/curiosity-patterns.ts`, `src/core/types/curiosity-types.ts`, `src/core/types/session-types.ts`, `src/core/parser-shared.ts`, `src/core/analyzer-base.ts`, `src/core/analyzer.ts` (`getAntiPatterns`), `src/webview/page-antipatterns.ts`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/canvas/canvas-entry.test.ts`, `src/mcp/tools.ts` (`aiEngineerCoach_timeline` not used here), `docs/content/measure/curiosity.md`, `tests/e2e/curiosity.spec.ts`
> **Host availability:** Both (VS Code dashboard panel and GitHub Copilot app canvas — pure local RPCs `getCuriosity` and `getSessionDetail`; canvas entry point opens it at `/?page=curiosity`; neither RPC is agent-only).

## Overview

Curiosity observes **recorded conversation activity**, not a learning score. It shows:

- How many **sessions contain inquiry** (at least one unique, classified inquiry turn) versus all sessions with unique human turns, with WoW/MoM comparison badges.
- **Activity balance** over time: each classified human turn is sorted once into **Model knowledge inquiry** (`direct`), **Web-grounded inquiry** (`web`), **Program comprehension** (`repository`), or **Task execution** (`action`); **Explore** = the three inquiry categories; **Explore share** = Explore ÷ (Explore + Task execution).
- **How answers were grounded**: recorded web, repository and investigation-agent sources (overlapping, counted per human turn and per session).
- **Language context**: source-file languages touched per session (overlapping rows, clickable as a filter).
- **Follow-up sequences**: consecutive answered inquiry turns within a session (2+ turns; sustained = 3+).
- **Prompt previews and an on-demand reader** for any sampled prompt in previews and inspected lists; **recorded context tags** (web hosts / repository path areas).
- **Repeated inquiry wording** and balance/anti-pattern findings fed into **Anti-Patterns › Prompt Quality**.

The page explicitly states: "Curiosity shows recorded conversation activity, not a learning score. Task execution can involve thoughtful work too, and a low Explore share does not prove disengagement or lost understanding."

All analysis is local; it uses the MIT-licensed `compromise` NLP library in the parse worker, has no network calls, telemetry or model downloads, and does not modify logs.

---

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ .curiosity-page #curiosity-results (role=status while loading)                        │
│ ┌ .curiosity-frame ─────────────────────────────────────────────────────────────────┐ │
│ │ HEADER .curiosity-toolbar                                                          │ │
│ │  [☰ nav toggle] Curiosity          "What does Curiosity show?"      Curiosity checks│ │
│ │           (about panel #curiosity-about-panel when open)                           │ │
│ ├────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ RANGE BAR .cons-range-bar.curiosity-range role=group aria-label="Date range"       │ │
│ │  [Last 7 days][Last 4 weeks*][Last 3 months][Last 6 months][All time]              │ │
│ ├────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ SUMMARY <dl class="curiosity-summary" aria-label="Activity balance">               │ │
│ │  Sessions with inquiry   Recorded inquiries   Follow-up sequences                  │ │
│ │  N / M P%                N P% of classified    N (focusable preview)               │ │
│ │  [WoW badge][MoM badge]  [WoW][MoM]            N with 3+ turns  [WoW][MoM]         │ │
│ ├────────────────────────────────────────────────────────────────────────────────────┤ │
│ │ .curiosity-overview (3 regions side by side / responsive)                          │ │
│ │ ┌ .curiosity-trend (chart OR inspected sessions) ─┐ ┌ .curiosity-investigation ──┐ │ │
│ │ │ "Exploration over time"  [Explore|All turns]    │ │ "How your answers were     │ │ │
│ │ │  canvas #curiosityBalance (or empty state)      │ │  grounded" Includes Task  │ │ │
│ │ │  legend: 4 activities + Explore share            │ │  execution turns           │ │ │
│ │ │  OR heading/Back to chart + session list +       │ │  [Web sources] [Repository│ │ │
│ │ │  pagination                                      │ │  reads] [Investigation    │ │ │
│ │ │                                                  │ │  agents]                   │ │ │
│ │ └──────────────────────────────────────────────────┘ └────────────────────────────┘ │ │
│ │ ┌ .curiosity-languages ──────────────────────────────────────────────────────────┐ │ │
│ │ │ "Language context"  [Clear if filter active]  caption "Files touched in each…"  │ │ │
│ │ │  paginated row list (2 or 8 rows): language, % sessions with inquiry, bar, count│ │ │
│ │ │  [Previous languages] 1-8 of 11 [Next languages]                                │ │ │
│ │ └────────────────────────────────────────────────────────────────────────────────┘ │ │
│ └───────────────────────────────────────────────────────────────────────────────────┘ │
│ OVERLAY #curiosity-hover role=dialog (floating preview/list + prompt reader)          │
│ OVERLAY .curiosity-nav-shade (narrow viewport sidebar drawer)                          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

**Region list**

| Region | Element / class | Purpose |
|---|---|---|
| Loading shell | `#curiosity-results.curiosity-page[role=status]` | `Loading recorded activity...` while main RPC runs |
| Header | `.curiosity-toolbar`, `.curiosity-nav-toggle`, `h1 Curiosity`, `#curiosity-about`, `Curiosity checks` link | Navigation drawer toggle, title, explanation disclosure, link to Anti-Patterns |
| About panel | `#curiosity-about-panel` | Two-paragraph explanation, toggled by button |
| Range bar | `.cons-range-bar.curiosity-range` | Five date-range buttons |
| Summary | `dl.curiosity-summary` | Three headline metrics with WoW/MoM badges |
| Activity over time | `section.curiosity-trend` | Chart panel (default) or inspected-session list panel |
| Investigation sources | `section.curiosity-investigation` | Three source buttons with counts and bars |
| Language context | `section.curiosity-languages` | Paginated language rows, clickable filter |
| Hover preview | `#curiosity-hover` `role=dialog` | Floating recent-session samples, context tags, prompt readers, follow-up durations |
| Nav drawer shade | `.curiosity-nav-shade` | Clicking closes navigation drawer |
| Error fallback | `.error-boundary` | App-level `withErrorBoundary('Curiosity', …)` on rejected main/comparison requests |

---

## Controls and Fields

### Header

| Control | Type | Default | Options / Validation | Behavior / Notes |
|---|---|---|---|---|
| Toggle navigation (`.curiosity-nav-toggle`) | Button | Closed | `aria-label="Toggle navigation"`, `aria-expanded` | Visible on narrow viewports (CSS); toggles `.curiosity-nav-open` on frame; when opening focuses first `#sidebar a`; shows `.curiosity-nav-shade`. When open, Tab/Shift+Tab are trapped inside sidebar controls (`#sidebar a`, enabled button, input, select). |
| What does Curiosity show? | Text button | Closed | `aria-expanded`, `aria-controls="curiosity-about-panel"` | Toggles about panel. Clicking inside the panel keeps it open; clicking outside or Escape closes it and returns focus to the button. |
| Curiosity checks | Link `href="#"`, `data-page="anti-patterns"`, `data-nav-hint="prompt-quality"` | — | Title: `Open Curiosity findings under Prompt Quality using the dashboard filters, not this page's local date and language selections.` | Opens Anti-Patterns page with Prompt Quality group expanded/focused; uses global filters (not Curiosity's local range/language). Always visible, even when evidence insufficient. |

### Date Range Bar

| Button | `data-range` | Default | Date bounds sent (with `toDate` = sidebar end date or today) |
|---|---|---|---|
| Last 7 days | `7` | — | `fromDate = toDate − 6 days` |
| Last 4 weeks | `28` | **Selected by default** | `fromDate = toDate − 27 days` |
| Last 3 months | `90` | — | `fromDate = toDate − 89 days` |
| Last 6 months | `180` | — | `fromDate = toDate − 179 days` |
| All time | `0` | — | No local `fromDate` (sidebar `fromDate` applies if set) |

- `.active` class and `aria-pressed="true"` on the selected button; `role=group aria-label="Date range"`.
- Choosing a range sets module-level `rangeDays`, then reloads the whole page (`reload()`); local inspected panel, prompt readers, hover preview reset. **Local range is intersected with the sidebar's date filter**: if the sidebar has a `fromDate` later than the local start, the sidebar's `fromDate` wins; a sidebar `toDate` replaces today as the end date. `Last 4 weeks` and local `language` survive sidebar filter changes and page reloads within the same webview; range/language/measure are module variables.

### Summary Badges (WoW / MoM)

| Field | Type | Computation |
|---|---|---|
| Comparison period | Derived | `WoW`: latest 7 days (`toDate−6..toDate`) vs prior 7 (`toDate−13..toDate−7`). `MoM`: latest 28 days (`toDate−27..toDate`) vs prior 28 (`toDate−55..toDate−28`). Dates computed in UTC from `toDate`; same workspace/harness/language filter, dates overridden. |
| `PctBadge` | Span `.trend-badge` | If prior window has human activity and `prior` count > 0: rounded percentage change `Math.round((current − prior)/prior × 100)`. Positive → `.trend-improving` text `+N% WoW|MoM`; negative → `.trend-worsening` text `-N% WoW|MoM` (value already negative); zero → `.trend-stable` text `WoW|MoM 0%`. |
| `New` badge | Span `.trend-badge.trend-stable` | Prior window has human activity but count = 0 while current > 0 → `New WoW` / `New MoM` (never `Infinity`/`NaN`). |
| `--` badge | Span `.trend-badge.trend-stable` | Prior window has no human activity (`coverage.human` falsy) → `-- WoW` / `-- MoM`. |
| Title tooltip | `title` | `{label}: {recent} ({current.fromDate} to {current.toDate}) compared with {prior} ({previous.fromDate} to {previous.toDate}). {note}Recorded counts, not learning scores.` Notes: `No prior recorded activity. ` or `No percentage change from a zero count. ` |
| Look | Styling | Must match Anti-Patterns category-card `.ap-score-deltas .trend-badge` styles, bounds, gap and alignment (shared CSS classes/test). |

### Chart Measure Switch

| Control | Type | Default | Options | Behavior |
|---|---|---|---|---|
| Chart measure (`.curiosity-switch`, `aria-label="Chart measure"`) | Buttons | `Explore` (`inquiry`) | `Explore` (`inquiry`, bars show direct + web + repository; line = Explore share), `All turns` (`turns`, bars add Task execution) | `aria-pressed`; changing measure resets keyboard `chartPeriod` to −1 and redraws chart (no RPC). Selection persists across range/language/workspace/harness changes and page reloads in the same webview. Explore share line is identical in both modes (same fixed 0–100% right axis, tests assert identical point coordinates). |

### Activity Over Time Panel States

| State | Controls / content |
|---|---|
| Chart | Canvas `#curiosityBalance` (`role=img`, `tabindex=0`, `aria-describedby="curiosity-hover"`, aria-label `{Daily|Weekly|Monthly} {Explore turns | Explore and Task execution turns} with Explore share on a 0 to 100 percent scale`). No inline "turn share"/interval buttons/tabs. |
| No classified activity | `.curiosity-empty`: h3 `No classified activity in this range`, p `Recorded sources remain visible.` Legend and sources remain. |
| Inspected sessions | Heading `h2 {sessionTitle}` + button `Back to chart`; caption `.curiosity-caption {sessionDescription}`; loading/error/list/pagination/empty as below. |
| Session row | `promptReader(session,'sessions')`; `<small>{workspace} / {harness} / {date}</small>`; context tags; `Open in Timeline` link (`href="#"`, `data-page="timeline"`, `data-nav-hint={session.date}`, `title={session.name}`). |
| Source-inspect titles | Title = source label; description = `{source.description} {turns} recorded turns; {withinAction} during Task execution turns. Sources overlap.` |
| Period-inspect titles | Title = `{bucket.from} to {bucket.to}`; description = `Recent sessions in this period.` Loads via scoped `getCuriosity` with `fromDate: bucket.from, toDate: bucket.to`. |
| Pagination | `.curiosity-pagination` `aria-label="{Sessions|Languages} pages"`: `Previous sessions|Previous languages` (aria-label) disabled at page 0; text `{start}–{end} of {total}` or `0 recorded`; `Next sessions|Next languages` disabled at end. `sessionSize` = 1 when container width < 480 **or** height < 650, else 3. `languageSize` = 2 when width ≤ 760 **or** height < 650, else 8. |
| Period loading | `<p role="status">Loading sampled prompts...</p>` |
| Period error | `<p role="alert">Cannot load sessions: {error} <button>Retry</button></p>`; Retry only when a period was selected (re-runs `inspectPeriod`). |
| Period empty | `.curiosity-empty` `No sampled prompts recorded in this selection.` |
| Source empty | Uses same empty message when no samples. |

### Investigation Source Buttons

| Button | `data-short` | Icon | Description (used in inspected caption) | Displayed fields |
|---|---|---|---|---|
| Web sources (`web`) | Web | Globe | `Web search and fetch tools, including research during Task execution turns.` | `{sessions} sessions` (strong + small), `{percent(sessions, sessionCounts.human)} of sessions`, track bar width `sessions / sessionCounts.human × 100%` (0 if no human sessions), `--` percent when no human sessions. Colour `var(--curiosity-web)`. |
| Repository reads (`repository`) | Repository | Code brackets | `Recorded file reads and code search, including investigation during Task execution turns.` | Same; colour `var(--curiosity-repository)`. |
| Investigation agents (`delegated`) | Agents | Robot | `Explicit research or explore roles. A role does not establish which sources an agent used.` | Same; bar colour `var(--accent-orange)`. |

- Buttons support hover/focus preview (recent sample sessions + icon), ArrowDown when preview is open moves focus to the first expandable prompt toggle, and click opens the inspected session list.
- Each source row's `turns` increments once per unique selected human turn with that recorded capability; `withinAction` increments when the turn was analyzed and classified `action`; `sessions` counts distinct sessions in which that source evidence occurred (selected sessions). Sources overlap each other and activity categories.

### Language Context

| Control | Type | Default | Behavior / Notes |
|---|---|---|---|
| Language button (per row) | Button | No filter (`language = ''`) | `aria-pressed` when selected; hover/focus preview shows language name + sample sessions. Click selects that language → reloads page with `language` parameter (server selects sessions whose profile contains that language, or `'unrecorded'` if API passed and no profile); click again or `Clear` removes. Rows overlap (a session touching TS and Python appears in both). |
| Clear | Text button | Hidden unless filter active | Sets `language=''` and reloads. |
| Row contents | — | — | Language name (`.curiosity-language-name`), bold `{percent(inquirySessions, sessions)}`, stacked bar of non-action inquiry segments proportional to `counts[activity] / inquiryCount(counts)` using each activity colour (`direct`, `web`, `repository`), small `{inquirySessions} of {sessions} sessions with inquiry`. |
| Row order | — | — | Sorted server-side by total activity (`activityCount(counts)`) desc, then language name asc. |
| Pagination | `.curiosity-pagination` aria-label `Languages pages` | Page 0 | `Previous languages`, range text, `Next languages`; visible row count 8 (desktop) or 2 (compact). Language page index is clamped after re-render. |
| Empty | — | — | `.curiosity-empty` `No source-language paths recorded.` |
| Caption | — | — | `Files touched in each session` |

### Inspected Session List & Prompt Reader

| Element | Type | States / Behavior |
|---|---|---|
| Prompt preview (complete) | `<span class="curiosity-prompt-preview">` | Shown when `promptTruncated === false`. Text = `promptPreview || 'Recorded prompt'`. Not focusable/expandable; no RPC. |
| Prompt preview (truncated) | Button `.curiosity-prompt-preview.curiosity-prompt-toggle` | Shown when `promptTruncated === true`; `aria-expanded`, `aria-controls="curiosity-prompt-reader"`, title `Read recorded prompt` / `Collapse recorded prompt`; text `{promptPreview || 'Recorded prompt'}...`. Click toggles reader; only one prompt expanded at a time per page (key includes host `hover:` vs `sessions:` and session key + requestId). |
| Reader region | `#curiosity-prompt-reader.curiosity-prompt-reader[role=region][aria-label="Recorded prompt"]` | Loading: `<p role="status">Loading prompt...</p>`; error: `<p role="alert">Cannot read prompt: {message} <button class="curiosity-text-button">Retry</button></p>`; success: optional caption `<p class="curiosity-caption">Only a truncated stored preview is available.</p>` when `messageText.length < messageLength`; prompt text `<div class="curiosity-prompt-text" tabindex="0" aria-label="Prompt text">{text}</div>` (preserves line breaks, scrolls horizontally-contained/vertically within pane, rendered as text — untrusted HTML stays escaped). |
| Fetch rules | `getSessionDetail` RPC | Validate `detail.sessionId === session.sessionId`, `detail.harness === session.harness`, `detail.workspaceId === session.workspaceId`; find exactly one request with `requestId === session.requestId && timestamp === session.timestamp` with non-empty `messageText`; else error `The sampled session is unavailable.` / `The sampled prompt is unavailable.` (or RPC error message). Never substitutes the session's first prompt/name. Late responses ignored via prompt version token and page-version check. |
| Collapse / Escape | — | Escape order: navigation drawer → hover preview → expanded prompt (collapse, focus its toggle) → about panel (close, focus button). In inspected rows clicking toggle again collapses; focus returns to trigger on Escape. |
| Hover preview duration | `<small class="curiosity-hover-duration">` | Shown on hover-preview session rows only when a sampled follow-up exists for that session with `elapsedMs !== undefined`; text `{elapsedLabel(elapsedMs)} elapsed / {exchanges} inquiry turns`; title `First question to last recorded response in the latest sampled follow-up. Includes response time and pauses, not active learning time.`; latest sampled follow-up per session wins. |

**`elapsedLabel(ms)`**: `<60,000` → `<1 min`; `<60 min` → `~{round(min)} min`; else `~{floor(h)} h` + (` {min%60} min` if remainder).

### Hover Preview Overlay (`#curiosity-hover`)

| Aspect | Behavior |
|---|---|
| Role / label | `role="dialog"`, `aria-label="{preview.title}"` or `Activity preview`, `hidden` when none |
| Content | Heading icon (default chat icon), `h3 {title}`, `p {detail ?? 'Recent sessions'}`; list of up to 5 unique sessions (deduped by `[harness, workspace, sessionId]`, latest first): chat icon, `promptReader(session,'hover')`, `<small>{workspace}</small>`, context tags, optional follow-up duration; or `No recent sessions recorded.` |
| Triggers | Chart canvas hover (Chart.js external tooltip) and keyboard focus/arrows; legend activity spans; Explore share legend; Follow-up sequences count; research source buttons; language buttons. Each trigger carries `aria-describedby="curiosity-hover"`, `aria-haspopup="dialog"`. |
| Opening | Hover (`onMouseEnter`), focus (`onFocus`); chart opens via pointer position over bar/line point. Reopens suppressed after Escape until pointer moves or focus event occurs. `openPreview` slices to 5 sessions. |
| Staying open | 120 ms close delay on mouse leave/blur; cancelled while pointer/focus is inside overlay (`onMouseEnter`, `onFocusIn`) or while a `hover:`-host prompt is expanded. Moving within the same trigger keeps the overlay stable (no flicker; chart tooltip coords are stable). Clicking outside overlay hides it. |
| Positioning | Right of anchor +16 px if fits within viewport −12 px; else left of anchor − width −16 px if ≥12; else clamped `max(12, innerWidth − width − 12)`. Vertically below anchor +10 or above anchor − height −10, clamped to `[12, innerHeight − height − 12]`. For hover previews with >1 session and no expanded `hover:` prompt, if overlay exceeds viewport height or cannot fit beside/below/above, the last session is dropped and overlay re-rendered until it fits (tested ≤5 desktop, ≤3 at 390 px). |
| Keyboard | Focus trigger → preview opens; `ArrowDown` when preview open moves focus to first `.curiosity-prompt-toggle` inside overlay; Enter/Space expands prompt; `Escape` dismisses preview and restores focus to trigger. `Blur` to an element outside overlay closes after delay. Focus moving to unrelated control (e.g. chart measure button) hides preview. |
| Chart keyboard | On `#curiosityBalance`: ArrowLeft/ArrowRight cycle through buckets with any activity (wrapping; starting at last for Left, first for Right) and open preview `Recorded period` for that bucket (detail `{from} to {to}: {shareDetail}`, all bucket sessions, calendar icon, anchored to canvas bounds). Enter/Space inspects the currently selected bucket (or last bucket if none). Keys ignored when no available buckets. |
| Focus retention | Hiding preview with `restoreFocus` (Esc) returns focus to trigger if focus was inside overlay. Restoring focus does not re-open preview. |

### Context Tags

| Element | Content / Rules |
|---|---|
| Container | `.curiosity-context` `aria-label="Recorded session context"`; shown only if `session.context` non-empty (up to 4 tags: max 2 web + max 2 repository). |
| Tag | `.curiosity-context-tag` with title `{Source host | Repository path} recorded in {turns} selected turn(s). Session context, not a learning topic.`; icon (globe/code via `sourceIcon`), label, bold count `turns`. |
| Web tags | Hostnames only from explicit `http(s)` URL arguments (`url`, `uri`, `urls[]`) of recorded web tools; lowercased, trailing dot removed; no URL path, credentials, query or prompt keywords. |
| Repository tags | From structured tool arguments (`path`, `file_path`, `filePath`, `filename`, `uri`, `paths[]`; apply_patch file headers) of repository-capable tools; normalized relative to session workspace root; skips wildcards (`*?`), control chars, non-file schemes, `..`/escapes, root-level files and single-segment paths; returns first two path segments + `/`. |
| Counting | Each unique non-excluded turn (by `eventKey`) increments each distinct label once; tags sorted by turns desc then label asc; top 2 per kind. Uses all requests passed for the session (within RPC date/workspace/harness filter; not affected by selected language? — tags are built in `addSession` before language selection, so a language filter does not alter context tags). |

---

## Data Displayed

### Summary (`dl.curiosity-summary`)

| Block | Value | Subtext / secondary | Title tooltip |
|---|---|---|---|
| Sessions with inquiry | `data.sessionCounts.inquiry` (localised count) | `/ {human} {percent(inquiry, human)}` (one decimal max, or `--` when human = 0) | `{mixed} inquiry sessions also included Task execution turns; {inquiry − mixed} were inquiry-only.` |
| Recorded inquiries | `inquiryCount(counts)` = `direct + web + repository` | `{percent(inquiries, coverage.classified)} of classified turns` | — |
| Follow-up sequences | `data.chains.total` (focusable, `aria-label="Preview follow-up sequences"`, previews `data.chains.examples` sessions) | `{data.chains.sustained} with 3+ turns` | — |

Each block also carries its WoW and MoM badges (`dd.curiosity-summary-trends[aria-label="Count trends"]`), in order WoW then MoM, using `summaryCounts(data) = { sessions: sessionCounts.inquiry, inquiries: inquiryCount(counts), followups: chains.total }`.

### Activity Balance Chart (`#curiosityBalance`)

| Element | Definition |
|---|---|
| Activity dataset labels / colours | `ACTIVITIES`: `direct` "Model knowledge inquiry" (`--curiosity-direct`, blue accent), `web` "Web-grounded inquiry" (`--curiosity-web`, green accent), `repository` "Program comprehension" (`--curiosity-repository`), `action` "Task execution" (`--curiosity-action`). In `Explore` measure the `action` bars/legend? Legend still lists all 4 activities with counts; chart datasets exclude `action`. |
| Stacked bars | One bar per bucket (day/week/month); values = `bucket.counts[id]`; stacked `activity` on left y axis (`beginAtZero`, precision 0, locale-formatted ticks). |
| Explore share line | Dataset label `Explore share` on right axis `share` (min 0, max 100, tick step 50, `%` labels, no grid): `explorationShare(counts) = activityCount ? inquiryCount/activityCount × 100 : null` (null skipped visually with `spanGaps: true`; connecting line spans empty dates without adding points). Styled with `--curiosity-share`, 2 px monotone cubic line, points radius 2 (hover 4, hit 10). |
| Buckets | `activityBuckets(daily, interval)`: daily → each date; weekly → Monday-start key (ISO-style Monday via UTC date math), `from` = first day in bucket, `to` = last day; monthly → `YYYY-MM`, from/to first/last dates. Each bucket sums counts and merges session lists per activity (sorted timestamp desc, dedupe by harness/workspace/sessionId, cap 8 per activity). |
| Interval selection | `days = filter.fromDate ? max(1, floor((toDate − fromDate)/86400000) + 1) : data.daily.length`; `≤ 14` daily, `15–90` weekly, `> 90` monthly. |
| X-axis labels | Daily/weekly: local `{month short} {day}` (+ year if first bucket start year ≠ last bucket end year); monthly: `{month short}` (+ year if span crosses years). Max 7 ticks, first/last marked major, no rotation. |
| Chart identities | Bars/line keyed by bucket `from`; tooltip disabled; external tooltip drives `#curiosity-hover`; canvas cursor pointer over data, default otherwise; animation off; chart destroyed/recreated on redraw or page change. |
| Chart ARIA label | `{Daily|Weekly|Monthly} {Explore turns | Explore and Task execution turns} with Explore share on a 0 to 100 percent scale`. |
| Empty chart | When `coverage.classified === 0`: h3 `No classified activity in this range`, p `Recorded sources remain visible.` (sources and legend still shown). |

**Legend `.curiosity-legend`**

| Item | Text | Count | Preview / tooltip |
|---|---|---|---|
| Activity span ×4 | Icon + `Model knowledge inquiry` / `Web-grounded inquiry` / `Program comprehension` / `Task execution` | bold `data.counts[id]` | Hover/focus shows `data.evidence[id]` (up to 20 most recent sessions per activity) |
| Explore share span (`.curiosity-share-legend`) | Share icon + `Explore share` | bold `{percent(inquiries, activityCount(counts))}` | Title `Explore share = all inquiry turns / (all inquiry + Task execution turns). Unclassified turns are excluded. This is activity, not proof of learning.` Hover shows "Explore share" preview with all evidence sessions (all activities flat-mapped). |

**Chart hover detail**:
- Share line point: title `Explore share`, detail `` `${period}: ${shareDetail(bucket)}` `` where `period` = `{MMM d}` or `{MMM d} - {MMM d}`; `shareDetail` = `{percent(inquiry)} Explore / {percent(action)} Task execution; {inquiryCount} Explore + {action} Task execution turns` (`percent` uses `--` when total 0).
- Bar: title = activity label, sessions = bucket sessions for that activity, detail = period.

### Classified Activity Categories & Rules

| Classification | Label | Tooltip / meaning | Rule (evaluated in order in `classifyCuriosityActivity`) |
|---|---|---|---|
| `action` | Task execution | Edited files, write tools, or terminal tools (including PowerShell); a question is not necessary. Actions take precedence over inquiry. | `request.editedFiles.length > 0` OR a `toolsUsed` capability is `write` or `command` OR any `toolConfirmations[].isTerminal`. |
| (unclassified) `canceled` | — | Canceled or errored turn | `request.isCanceled` OR `request.endState === 'errored'`. |
| (unclassified) `clarification` | — | AI clarification gate (`ask_user`, `askuserquestion`, `vscode_askquestions`) | Any tool capability `clarification`. |
| (unclassified) `unknownTool` | — | Tool not in any known set | Any tool capability `unknown`. |
| (unclassified) `noQuestion` | — | Not an analyzed turn or no question sentence detected | `curiosity?.kind !== 'analyzed'` OR `features.question.count === 0`. |
| (unclassified) `noAnswer` | — | No sufficient answer evidence / still pending | `!answerEvidence || answerEvidence === 'missing' || endState === 'pending'`. |
| `repository` | Program comprehension | Answered question with repository reads, no project action | Any capability `repository` (takes precedence over web). |
| `web` | Web-grounded inquiry | Answered question with web research, no repository reads or project actions | Any capability `web`. |
| `direct` | Model knowledge inquiry | Answered question without research or action tools | None of the above (default inquiry). |

**Important precedence nuances (code truth):**
- An action is classified even if it is canceled/errored, contains unknown tools, or has no question/answer.
- Unknown tools block classification (why `unknownTool` sits before question check); neutral tools (`report_intent`, `skill`, `manage_todo_list`, `todowrite`, `todoread`, `rename_session`, `list_bash`, `list_powershell`, `task_complete`) do not.
- `toolIdentity(name)` = substring after last `.` lowercased (strips MCP server prefix).

**Exact tool capability sets** (`curiosity-activity.ts`)

| Capability | Exact tool IDs (after prefix strip, lowercase) |
|---|---|
| repository (`READ_TOOLS`) | `view`, `read`, `read_file`, `readfile`, `copilot_readfile`, `show_file`, `rg`, `grep`, `glob`, `ls`, `find`, `list_dir`, `list_directory`, `file_search`, `grep_search`, `semantic_search`, `codebase`, `get_errors`, `search_workspace_symbols`, `lexical_code_search` |
| web (`WEB_TOOLS`) | `web_search`, `web_fetch`, `websearch`, `webfetch`, `fetch_webpage`, `search_web`, `microsoft_docs_search`, `microsoft_docs_fetch`, `microsoft_code_sample_search` |
| write (`WRITE_TOOLS`) | `edit`, `create`, `write`, `edit_file`, `write_file`, `create_file`, `overwrite`, `multiedit`, `multiedittool`, `multi_edit`, `replace_string_in_file`, `insert_edit_into_file`, `apply_patch`, `apply_diff`, `patch` |
| command (`COMMAND_TOOLS`) | `bash`, `terminal`, `shell`, `shell_command`, `exec`, `exec_command`, `execute_command`, `run_command`, `run_in_terminal`, `run_terminal_command`, `execute`, `read_bash`, `read_process`, `get_terminal_output`, `stop_bash`, `powershell`, `read_powershell`, `stop_powershell` |
| neutral (`NEUTRAL_TOOLS`) | `report_intent`, `skill`, `manage_todo_list`, `todowrite`, `todoread`, `rename_session`, `list_bash`, `list_powershell`, `task_complete` |
| clarification (`CLARIFICATION_TOOLS`) | `ask_user`, `askuserquestion`, `vscode_askquestions` |
| investigation (`INVESTIGATION_TOOLS`) | `task`, `agent`, `spawn_agent` (used for explicit research/explore roles) |
| parallel wrapper | `multi_tool_use.parallel` expanded by `recordedTools` (up to 64 `tool_uses` entries with string `recipient_name`) for structured file/web extraction; unexpanded remains an unknown tool. |

- `hasRecordedToolEvidence(name)` true for read/web/write/investigation sets or exact `multi_tool_use.parallel`.
- `recordedInvestigation(name, args)`: only investigation tools; role from `args.agent_type ?? args.subagent_type`; lowercase `research` or `explore` → stored in `request.investigationDelegations`; other roles not recorded.
- `recordedWebDomains(name, args)`: web tools/parallel; `url`, `uri`, `urls[]`; only strings starting `http://` or `https://`; hostname lowercased without trailing dot.
- `recordedToolFiles(name, args)`: only write/repository tools; `apply_patch` string parsed from lines `*** (Add|Update|Delete) File:` / `*** Move to:`; other tools read object keys `path`, `file_path`, `filePath`, `filename`, `uri`, `paths[]`; edited for write tools, referenced for repository tools; never scans prompts or terminal commands. Paths containing `*`/`?` ignored for language/context.

### Question Detection & Parser Signal (`curiosity.ts`, `parser-shared.ts`)

| Aspect | Rule |
|---|---|
| Signal shape | `CuriositySignal`: `{kind:'excluded', excerpts}` (non-human turn, code-only/empty message, sidechain/meta/compact summary), `{kind:'unscanned', excerpts}` (too large), `{kind:'analyzed', features:{question:{count, excerpts(≤3, each ≤240 chars)}}, repeatedQuestions(≤3)}`. Computed from **raw** message before truncation/compaction. |
| Size limits | Message > 256,000 chars → `unscanned`. After cleaning: fast path if clean ≤ 32,000 chars, no potential question trigger and ≤256 sentence pieces → analyzed with 0 questions. Otherwise sentence split; >256 sentence lines or any sentence > 32,000 chars → `unscanned`. |
| Cleaning | If replayed transcript has `User:`/`Human:`/`Assistant:`/`AI:`/`Model:`/`Bot:`/`You:` role labels → keep only latest user/human turn. Remove `<tag>…</tag>` wrapper blocks (snake_case/kebab-case tags plus `context`, `instructions`, `attachments`) and leftover tag marks; remove fenced code blocks (``` or ~~~); drop lines that are only an inline code span; unwrap `` `identifier` `` inline identifiers in prose; strip blockquote lines, inline code spans, double-quoted text and `http(s)` URLs. Empty result → `excluded`. |
| Question detection | Native `compromise` (`nlp`) sentence `isQuestion()` (with fast ASCII pre-filter; trailing `?`/`？` or auxiliary/question-word rules). No keyword lists, topic classifiers or model calls. Sentences with ≥5 terms and text length <240 yield a normalised repeated-question candidate: `sentence.text('normal').replace(/[?!.]+$/,'').trim()`; recorded only when the cleaned message is ≤500 chars, max 3 per message. Inline identifiers remain distinct (`Map` ≠ `Set`). Excerpts: first 3 question sentences × 240 chars. |
| Answer evidence | Parser sets `answerEvidence: 'final'` (final answer message or successful task completion event), `'legacy'` (older logs, weaker), or `'missing'`. `legacyAnswers` coverage counter increments for analyzed legacy-answer turns that are not actions. Non-human turns (harness-marked: agent, relayed, subagent, autopilot, system, etc.) are `excluded`. |
| Session event identity | `eventKey = [source, userEventId, timestamp]` for Copilot App/CLI (`source='copilot'`) or `[source, userEventId, timestamp]` others with `userEventId`, else `[source, workspaceId, sessionId, index]`. Duplicate IDs increment `coverage.duplicates` and are skipped (counted once). Wording is absent from the key so genuine repeated questions remain distinct. |
| Coverage counters | `coverage`: `human` (unique non-excluded human turns in selection), `classified` (= activityCount(counts)), `excluded`, `unscanned`, `unclassified`, `duplicates`, `withoutLanguage` (human turns in sessions with no source-language files), `legacyAnswers`, `reasons {noQuestion, noAnswer, unknownTool, clarification, canceled}`. Page displays only `coverage.classified` (inquiries percentage / chart empty check) and uses `prior.coverage.human` for trend badges; other coverage fields are returned in `CuriosityData` for other consumers. |

### Investigation Sources Counting

| Source | Evidence condition on a unique non-excluded human turn | Turn / session accounting |
|---|---|---|
| Web sources (`web`) | `toolsUsed.map(toolCapability)` includes `web` | `research.web.turns++`, `sessions` set add, sample kept (latest 8), `withinAction++` if signal analyzed and activity `action` |
| Repository reads (`repository`) | Capability includes `repository` | Same |
| Investigation agents (`delegated`) | `request.investigationDelegations` non-empty (explicit research/explore role) | Same |

- A recorded tool request does not prove the tool succeeded (docs).
- Turns with web + edit are classified `action` but still increment web `turns` (`withinAction`).
- Source counts respect the date/workspace/harness **and** selected language filter (only selected sessions' turns are recorded via `recordUniqueTurn`).

### Language Context Counting

| Aspect | Rule |
|---|---|
| Files considered | `editedFiles` + `referencedFiles` of non-excluded requests; skip paths with `*`/`?`; path normalized (`\`→`/`); relative paths resolved against workspace root; Windows drive paths lowercased for dedupe. |
| Extension mapping (`techFromPath` + `EXT_TO_TECH`) | Dockerfile* → Docker; Makefile/GNUmakefile → Make; CMakeLists.txt → CMake; `py/pyx/pyi` Python; `js/mjs/cjs` JavaScript; `ts/tsx` TypeScript; `jsx` React → mapped to **JavaScript**; `java` Java; `cs/csx` C#; `go` Go; `rs` Rust; `rb` Ruby; `php` PHP; `swift` Swift; `kt/kts` Kotlin; `scala` Scala; `c/h` C; `cpp/cc/cxx/hpp` C++; `html/htm` HTML; `css/scss/sass/less` CSS; `sql` SQL; `sh/bash/zsh` Shell; `ps1/psm1` PowerShell; `tf/tfvars/hcl` Terraform; `bicep/bicepparam` Bicep; `r` R; `lua` Lua; `dart` Dart; `vue` Vue; `svelte` Svelte. |
| Retained languages (`SOURCE_LANGUAGES`, 27) | TypeScript, JavaScript, Python, Java, C#, Go, Rust, Ruby, PHP, Swift, Kotlin, Scala, C, C++, HTML, CSS, SQL, Shell, PowerShell, Terraform, Bicep, R, Lua, Dart, Vue, Svelte. Config/doc types (JSON, YAML, Markdown, etc.) excluded. |
| Row fields (server) | `language`, `sessions` (distinct sessions with ≥1 unique non-excluded turn touching that language), `inquirySessions` (sessions with ≥1 classified inquiry turn), `files` (distinct workspace-scoped files touched; returned but not displayed), `counts` (per activity deduped by event id), `sessionSamples` (latest 8 sessions), sorted by total activity desc then language asc. |
| Filtering nuance | `recordLanguages` runs for every request of filtered sessions **before** the `language` selection filter, so language rows and their stats are computed across the RPC's date/workspace/harness scope regardless of the currently selected language; the `language` parameter only narrows the session selection used for summary counts, chart, sources, sequences, etc. (`profile.has(language)` or special `'unrecorded'` when profile empty). |
| UI quantisation | Row percentage = `inquirySessions / sessions × 100` (0 decimals via `percent` helper; `--` if 0 sessions); bar segment widths = `counts[activity] / (direct+web+repository) × 100%`. Rows overlap and are not additive. |

### Follow-up Sequences

| Aspect | Rule |
|---|---|
| Definition | Two or more consecutive **answered classified inquiry** turns (direct/web/repository) in the same session, each within 24 hours (86,400,000 ms) of the previous inquiry turn. |
| Breaking events | Project actions (`action`), non-analyzed/unclassified turns, canceled/errored/pending turns, and AI clarification gates (`ask_user` etc.) finish the current run. `excluded` turns only break the run if they carry `toolsUsed` or `editedFiles`; otherwise ignored. Unknown tools, no-question, no-answer finish (not classified). |
| Sequence identity | Run stored in a prefix tree keyed by event IDs so identical ID sequences (copied histories) merge; leaf runs retained when length ≥2. |
| Output (`chains`) | `total` (runs ≥2), `sustained` (runs ≥3), `exchanges` (distinct event IDs across runs), `examples`: latest 8 runs by last question time desc, each `{exchanges (turn count), session (reference to first turn), elapsedMs?}`. `elapsedMs = max(responseEnd) − first turn timestamp` only if every turn had positive finite `totalElapsed`, last question > first timestamp and elapsed > 0; else omitted (no `~0 min`). |
| Session reference | `{sessionId, requestId, workspaceId, name (first non-excluded messageText, whitespace-normalised, 80 chars or 'Untitled session'), promptPreview (sampled turn message whitespace-normalised, 80 chars), promptTruncated (normalised > 80 chars OR stored messageText length < messageLength; parser truncates stored messages to 16,000 chars), date (local YYYY-MM-DD), timestamp, workspace (workspaceName), harness, context?}`. |
| Preview duration | Latest sampled follow-up per session only (`examples` sorted latest first, reversed map); elapsed label as above; title clarifies includes response time and pauses, not active learning time. |

### Repeated Wording

| Aspect | Rule |
|---|---|
| Candidate | Normalized question sentence (see above) from analyzed turns, not actions, ≥5 terms, sentence text < 240 chars, cleaned message ≤ 500 chars; up to 3 per message. |
| Grouping | Across selected sessions by exact normalized text; `count` = occurrences, `sessions` = distinct session count, `example` = latest occurrence's session reference + question text (excerpt[0] or messageText, 240 chars max). |
| Output (`repeated`) | Keep groups with `sessions > 1`; sort count desc, then example timestamp desc; take up to **8**. |
| Weekly tracking | For each ISO week, `repeatedGroups` = number of repeated groups with >1 distinct session in that week. Used for weekly anti-pattern observations and Prompt Quality trend. |
| Anti-pattern | `curiosity-repeated-wording`: name `Repeated inquiry wording`, severity `low`, group `prompt-quality`, occurrences = number of groups, aggregate; description `{N} recorded normalized question group(s) repeat across distinct sessions. This is exact wording reuse, not semantic similarity or proof of forgetting.`; suggestion `If retention is a goal, try answering the question yourself before asking again. Reuse can also be intentional.`; examples `{text} ({count} occurrences across {sessions} sessions)`; weeklyHist counts = repeatedGroups. Not shown on the Curiosity page UI itself (used by Anti-Patterns). |

### Balance Thresholds & Anti-Pattern Linkage

**Thresholds** (`CURIOSITY_BALANCE_THRESHOLDS`): `minTurns: 50`, `minDays: 7`, `minCoverage: 0.7`, `lowInquiry: 0.05`, `highInquiry: 0.95`, `suggestedLowInquiry: 0.1`, `suggestedHighInquiry: 0.5`, `minInquiries: 20`, `maxInvestigationShare: 0.8`, `strongInvestigationShare: 0.95`.

**Balance evaluation** (`curiosityBalance(counts, human, activeDays)`):

1. **Insufficient** → status/tier/workStatus/investigationStatus `insufficient`, no warnings, if `human <= 0` OR classified total < 50 OR activeDays < 7 OR `total / human < 0.7`. (activeDays = distinct dates with classified activity for range, or active dates in that week for weekly checks.)
2. **Work warnings** (first matching branch, at most one):
   - inquiry share `< 0.05` → `little-inquiry` "Little inquiry recorded" — rec: `If understanding is a goal, ask why a change works before accepting it. Learning during project work may not appear as inquiry.`
   - else `< 0.10` → `build-heavy` "Project work dominates" — rec: `For mixed coding work, consider asking how a change works before the next task execution. An implementation-only period can be intentional.`
   - else `> 0.95` → `little-execution` "Little execution recorded" — rec: `If application is a goal, try one explanation in a small task. A research-only period can be intentional.`
   - else `> 0.50` → `inquiry-heavy` "Inquiry outweighs project work" — rec: `For mixed coding work, try an explanation in a small implementation or test. A research-focused period can be intentional.`
   - `workStatus = warnings.length ? 'flagged' : 'clear'`.
3. **Investigation mix** (only if inquiries ≥ 20): for each of `direct`, `web`, `repository`, if `counts[activity] / inquiries > 0.80` → `investigation-concentrated` (with `activity`), title "One investigation type dominates"; recommendation:
   - direct: `For mixed coding work, check a model explanation against relevant documentation or code. Recorded sources do not prove an answer is correct.`
   - web: `For mixed coding work, connect external guidance to the code you are changing. Web research alone can be appropriate for a new topic.`
   - repository: `For mixed coding work, use external documentation when the code depends on unfamiliar APIs. Repository-only investigation can be appropriate.`
   - `investigationStatus` = `flagged` if any, else `clear`; if inquiries < 20 it stays `insufficient` (no investigation warnings).
4. `status = warnings.length ? 'flagged' : 'clear'`.
5. `stronglySkewed = share < 0.05 || share > 0.95 || (inquiries >= 20 && max(direct, web, repository) / inquiries > 0.95)`.
6. **Tier**: `strongly-skewed` if stronglySkewed; else `needs-review` if any warnings; else `insufficient` if investigationStatus === 'insufficient'; else `balanced`.

| Tier | Label (`CURIOSITY_TIER_LABELS`) | Docs meaning | Anti-pattern severity |
|---|---|---|---|
| `balanced` | `Balanced` | Inquiry share 10–50% and no inquiry type >80% (and ≥20 inquiry turns) | none |
| `needs-review` | `Needs review` | Inquiry share outside 10–50% or one inquiry type >80% | `medium` |
| `strongly-skewed` | `Strongly skewed` | Inquiry share <5% or >95% or one inquiry type >95% | `high` |
| `insufficient` | `More evidence needed` | Not enough evidence (<50 classified turns, <7 active dates, <70% classification coverage, or <20 inquiry turns for the mix check); no grade | none |

**Anti-pattern output** (`curiosityAntiPatterns`, merged into `Analyzer.getAntiPatterns`):
- `curiosity-balance` only when tier is `needs-review` (medium) or `strongly-skewed` (high): id `curiosity-balance`, name `Curiosity balance: {tier label}`, group `prompt-quality`, occurrences 1, aggregate true; description `{inquiries} inquiry / {action} Task execution turns ({inquiry %} / ({action %}). Inquiry mix: model knowledge {direct %}, web {web %}, repository {repo %}. {warning titles joined '; '}. Coaching ranges for mixed coding work: 10.0%-50.0% inquiry, with no single inquiry type above 80.0%. This measures activity balance, not question quality or learning.` (`percent` is 1-decimal or `not recorded` when denominator 0); suggestion = warning recommendations joined by space; examples up to **20** most recent unique sessions drawn from relevant evidence (warning activity; action for `little-inquiry`/`build-heavy`; all inquiry evidence otherwise), formatted `{date} / {workspace}: {name}`; details `{timestamp, workspace, sessionId, message: name, model: '', kind: 'session'}`; weeklyHist = weeks whose weekly balance has severity, counts 1.
- `curiosity-repeated-wording` when any repeated groups (as above).
- Weekly observations for Prompt Quality score: each week with balance severity → `{week, group:'prompt-quality', severity, occurrences: 1}`; repeatedGroups → `{week, group:'prompt-quality', severity:'low', occurrences: repeatedGroups}`.
- `Analyzer.getAntiPatterns` sets `data.curiosityTier = curiosity.balance.tier`. Prompt Quality category card displays `Curiosity: {tier label}` tip with title `Activity balance has three levels: Balanced, Needs review, Strongly skewed. This does not measure question quality or learning.` Penalty weights: low 3, medium 7, high 12. The Curiosity page itself has no local grade badge or guidance block — only the `Curiosity checks` link to Anti-Patterns.
- The Curiosity page itself only displays `data.balance` indirectly? — No: the page UI renders summary, chart, sources, languages and previews from `CuriosityData`; it does not render `data.balance` warnings directly. (The balance drives the linked anti-pattern findings.)

### Sampling, Limits & Privacy Rules

| Rule | Value / Behavior |
|---|---|
| Analysis location | Parse worker, local; `compromise` library; no network/telemetry/model calls; read-only logs. |
| Deduplication | Native `userEventId` + timestamp (source-scoped; Copilot App/CLI share source `copilot`) identify copied events; text similarity not used for duplicates. Sessions processed in deterministic order (creationDate asc, sessionId asc). |
| Sample limits | Per day/activity `keepSession` latest 8 (dedupe by sessionId+harness+workspace, keep newest); per activity evidence latest 20; per source/language latest 8; bucket sessions merged and capped 8 per activity; hover preview caps 5 sessions (may shrink to fit viewport); chains examples latest 8; repeated groups top 8; anti-pattern examples top 20. |
| Prompt previews | `promptPreview` = whitespace-normalised first 80 chars + `...` if truncated; `promptTruncated` when normalised length > 80 or stored message shorter than original (`messageLength`; stored messages capped at 16,000 chars). Complete ≤80-char previews are not expandable. |
| Prompt reader privacy | Loads prompt text locally **only when expanded**, via `getSessionDetail` for the exact sampled turn (`requestId` + `timestamp`), never substitutes session title/first prompt. Untrusted text rendered escaped (no HTML injection); long prompts scroll inside reader. |
| Context tag privacy | Web previews show hostnames only (no paths, credentials, query); repository tags relative path areas only; no prompt keywords or guessed topics. |
| Language privacy | Only file extensions from recorded paths; sessions do not inherit project languages; config/docs ignored; rows overlap. |
| Coverage display | Page shows `coverage.classified` percentage and prior-window `coverage.human` guards; other coverage counters returned for other views. English grammar detection can miss questions without punctuation/misspellings; other languages/pasted code/incomplete logs affect results (docs). |
| Cache | Main RPC response cached server-side (max 32 filter keys: fromDate, toDate, workspaceId, harness, language; cleared when local date changes). Each render issues 4 comparison RPCs (WoW current/previous, MoM current/previous) alongside the main call = 5 `getCuriosity` calls total. |
| No local persistence | Local range button, language filter and chart measure are in-memory module state only (reset on full webview reload; retained while switching pages inside the same webview and across sidebar filter refreshes). No URL/hash or panel-state persistence for Curiosity. |
| Error/stale guards | `renderVersion`, `requestVersion` (inspected panel), `promptVersion` guard late async responses after reload/leave/selection changes; stale errors after leaving page are ignored (no error boundary on Timeline). Comparison failure rejects main render into error boundary; period failure shows inline alert + Retry. |

---

## Interactions

### Page load

- **Trigger:** Sidebar click `[data-page="curiosity"]` or opening dashboard/ canvas with `?page=curiosity` (`app.ts startPage`).
- **Behavior:**
  1. `renderCuriosity(container, currentFilter)` increments `renderVersion`, destroys existing `curiosityBalance` chart, computes `filter = {...currentFilter, ...(language ? {language} : {})}`, `toDate = filter.toDate ?? today`; if `rangeDays > 0` sets `filter.fromDate = max(local start, sidebar fromDate)` (or local start when no sidebar fromDate).
  2. Renders loading markup `#curiosity-results[role=status]` text `Loading recorded activity...`.
  3. Calls `rpc('getCuriosity', {...filter})`; if still current, then calls comparison periods (WoW & MoM, each current & previous in parallel) with same filter and overridden dates. If not current (user navigated away/reloaded) results are ignored.
  4. Stores `followups` map (latest sample per session from `chains.examples`), computes `days` and chart interval, renders full page (summary, overview, sources, languages, hidden hover overlay).
  5. Schedules chart draw in `requestAnimationFrame` when panel = chart and `coverage.classified > 0`; scroll-free layout fits target viewport (no vertical/horizontal scrolling of `#content` at 1280×800, 1024×768, 760×900, 390×844; chart canvas height > 90).
- **Success:** Summary totals, chart (or no-classified empty state), sources, languages and previews render; first range `Last 4 weeks` active.
- **Failure:** Main or comparison RPC rejection → app error boundary: `⚠️ Failed to render Curiosity`, message, reload hint. If stale after leaving page, ignored.

### Changing local date range

- **Trigger:** Click any button in `.cons-range-bar.curiosity-range`.
- **Behavior:** Sets `rangeDays` (7/28/90/180/0), calls `reload()` → `withErrorBoundary('Curiosity', container, () => renderCuriosity(container, currentFilter))`; destroys chart, resets about/navigation/inspected panel/session list/page/preview/prompt reader, re-fetches main + 5 comparison responses. If sidebar `fromDate` is later than local start, sidebar date still bounds results.
- **Success:** Active button moves; all counts/chart/sources/languages/language rows recompute; chart measure remains as selected (Explore/All turns preserved).
- **Failure:** RPC error → error boundary.

### Chart measure toggle

- **Trigger:** Click `Explore` / `All turns` in `.curiosity-switch`.
- **Behavior:** Updates `measure`, resets `chartPeriod = -1`, re-renders current data with chart redraw (destroy + recreate in rAF); no RPC. Rapid toggles coalesced into one renderer (animation off, no page errors).
- **Success:** Heading changes (`Exploration over time` vs `Explore and Task execution over time`); bar datasets include/exclude `Task execution`; Explore share line identical; toolbar `aria-pressed` updates. Selection persists across range/language/sidebar filter changes.

### Hover / focus previews

- **Trigger:** Pointer hover, keyboard focus, or chart canvas hover/keyboard navigation over a bar/series point/legend/activity label/follow-up count/source button/language row; ArrowDown from source/label/trigger while preview open; ArrowLeft/Right on focused chart canvas.
- **Behavior:** Opens `#curiosity-hover` positioned beside anchor; shows up to 5 unique sessions with prompt previews, workspace, context tags and optional follow-up duration; chart uses external tooltip data (bar = that activity's sessions; line point = all sessions of bucket; keyboard = `Recorded period` preview); overlay retained while hovered/focused or expanded prompt open, 120 ms close delay otherwise; trims sessions to fit viewport; clicking outside hides it.
- **Success:** Preview stays visible without blinking while pointer moves within trigger/overlay; chart canvas cursor pointer; Escape hides preview and restores focus to trigger; focus on another control hides preview.
- **Failure:** No sampled sessions → `No recent sessions recorded.`; no overlap with trigger position when not expanded prompt; long previews wrap and stay within viewport (1280×800 and 390×844 tested).

### Expanding a prompt preview (hover and inspected rows)

- **Trigger:** Click truncated `.curiosity-prompt-toggle`, or focus trigger + Enter/Space (e.g. ArrowDown from preview trigger then Enter).
- **Behavior:** Sends `getSessionDetail`; shows `Loading prompt...`; validates session/harness/workspace/request id+timestamp; shows prompt text in scrollable reader (or caption if stored preview truncated); toggling again collapses; another expanded prompt replaces the previous; Esc collapses and focuses its toggle.
- **Success:** Reader shows the exact sampled prompt with preserved line breaks, escaped HTML, scrollable pane, reader positioned under toggle; only one `getSessionDetail` call per expansion; stays open while other previews open/close and retains scroll position.
- **Failure:** RPC rejection or validation failure → inline `role=alert` `Cannot read prompt: {message}` with `Retry`; missing/empty prompt or mismatched session shows `The sampled prompt is unavailable.` / `The sampled session is unavailable.`; never shows another prompt. Late responses after filter refresh/page leave are ignored.

### Inspecting a source or period

- **Trigger:** Click investigation source button; or click a chart bar / press Enter/Space on focused chart canvas.
- **Behavior:**
  - Source: no RPC; switches trend panel to session list with title = source label, description including turn and within-action counts and "Sources overlap."; lists unique `sessionSamples` with 3 or 1 per page.
  - Period (bar or keyboard Enter/Space): `requestVersion++`, resets prompt, title `{from} to {to}`, description `Recent sessions in this period.`, shows loading status, calls `getCuriosity` scoped to the bucket's `from..to` (whole week for a weekly bucket, whole month for monthly), derives sessions from daily buckets, shows list or error + Retry.
- **Success:** Session list shows `promptReader`, workspace/harness/date, context tags, `Open in Timeline` link; pagination works (`Previous sessions`/`Next sessions`, aria labels); `Back to chart` restores chart and previous measure; chart totals unchanged when inspecting (scoped RPC doesn't overwrite main data).
- **Failure:** Scoped RPC error → `Cannot load sessions: {error}` with Retry (only re-runs if a period was selected); late response from an older selection ignored via request token; empty list message.

### Language filter

- **Trigger:** Click a language row button (or `Clear`).
- **Behavior:** Toggles `language` module state (`''` or row language), calls `reload()` with `language` in RPC params for main and comparison calls; rows remain visible and selectable (overlapping); selected row has `aria-pressed=true`.
- **Success:** Summary, chart, sources, sequences, previews recompute for sessions containing that language (or no profile for `'unrecorded'`); `Clear` appears; clicking selected row again clears filter; selected chart measure preserved.
- **Failure:** RPC error → error boundary.

### Comparison badges

- **Trigger:** On every load/reload, 4 comparison RPC calls (`WoW` and `MoM` windows) firing in parallel with main call.
- **Behavior:** Computes `summaryCounts` for recent and prior windows; uses prior coverage guard; renders `PctBadge` (`trend-improving`/`trend-worsening`/`trend-stable`) or `New`/`--` badges with descriptive title.
- **Success:** Six badges (3 metrics × 2 periods) with correct signs/titles; no `Infinity`/`NaN`; `New` when prior human activity exists but count zero and current > 0.
- **Failure:** Any comparison request rejects → error boundary (no success-shaped comparison); stale comparison error after leaving Curiosity ignored.

### About disclosure and narrow navigation drawer

- **Trigger:** Click `What does Curiosity show?`, click outside/inside panel, press Escape; on narrow viewport click `.curiosity-nav-toggle` / shade / Escape / Tab.
- **Behavior:** About toggles `#curiosity-about-panel` with two paragraphs (no links); closes on outside click or Escape returning focus to button. Navigation drawer adds `.curiosity-nav-open`; focuses first sidebar link on open; Tab wraps within sidebar controls; shade button (`aria-label="Close navigation"`) and Escape close and restore focus to toggle.
- **Success:** Drawer does not consume dashboard width when closed; sidebar hidden at 390 px; focus management verified.
- **Failure:** None.

### Open in Timeline

- **Trigger:** Click `Open in Timeline` on an inspected session row.
- **Behavior:** Link `[data-page="timeline"]` with `data-nav-hint={session.date}` → app sets nav hint and navigates; Timeline applies hint as Day view date, selects lane if session matches (session id not passed, only date hint), clears Curiosity content from `#content`.
- **Success:** Timeline opens on the session's recorded day; no stale `#curiosity-results` DOM remains.
- **Failure:** None observed.

### Navigating to Curiosity checks (Anti-Patterns)

- **Trigger:** Click/focus+Enter `Curiosity checks` link.
- **Behavior:** App navigates to `anti-patterns` with `data-nav-hint="prompt-quality"`; Prompt Quality group opens in Anti-Patterns using dashboard global filters.
- **Success:** `.ap-group-details` first group open, `.ap-group-name` = `Prompt Quality`, tabs `Anti-Patterns` and `Rules`; no extra "Curiosity: label" tab/check view on Curiosity page.
- **Failure:** None.

---

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getCuriosity` RPC → `Analyzer.getCuriosity` (`CuriosityAnalyzer`) | Page load, range change, language filter change (main call + 4 comparison calls) | DateFilter keys + optional `language` string. RPC validates: if `language !== undefined` and not string → `errorResult('Invalid session language filter')`; `validateDateFilter(params)` accepts `fromDate`, `toDate`, `workspaceId`/`workspace`, `harness`; language forwarded only when string. | `CuriosityData` | Main call uses current filter + local `fromDate` (max with sidebar) and `toDate` (sidebar or today); comparison calls override `fromDate`/`toDate` per WoW/MoM windows keeping workspace/harness/language. Server result cached per analyzer (32 keys, daily reset). Full `CuriosityData` shape below. |
| `getSessionDetail` RPC → `Analyzer.getSessionDetail` (with disk reload + fork ownership) | Expanding a truncated prompt preview (hover or inspected row) | `{ sessionId: string }` | `Session \| null` | Page validates returned session's `sessionId`, `harness`, `workspaceId`, and finds exactly one request matching `requestId` + `timestamp`; reads `messageText`, compares `messageText.length < messageLength` for truncation caption. Only invoked on expansion (not on hover/focus alone). |
| `Analyzer.getAntiPatterns` (via `getAntiPatterns` RPC) | Anti-Patterns page load | DateFilter | AntiPatterns data incl. `curiosityTier` | Not called by Curiosity page directly; consumes `curiosityPatternContribution(getCuriosity(f))` — balance and repeated-wording patterns + weekly observations. |
| `curiosity` parser signal (`detectCuriosity`) | Parse worker while parsing logs | Raw message text; request metadata | `CuriositySignal` stored on `SessionRequest.curiosity`; tool evidence fields (`webDomains`, `investigationDelegations`, etc.) | Pure local NLP via `compromise`; size limits and cleaning as documented. |

**`CuriosityData` return shape**

| Field | Shape |
|---|---|
| `counts` | `Record<CuriosityActivity, number>` = `{direct, web, repository, action}` classified turn counts |
| `coverage` | `{human, classified, excluded, unscanned, unclassified, duplicates, withoutLanguage, legacyAnswers, reasons:{noQuestion,noAnswer,unknownTool,clarification,canceled}}` |
| `sessions` | number of sessions with any classified activity |
| `sessionCounts` | `{human, inquiry, action, mixed}` |
| `research` | `Record<'web'\|'repository'\|'delegated', {turns, sessions, withinAction, sessionSamples: CuriositySession[]}>` |
| `questionLedActions` | number of action turns with question count > 0 (returned, not rendered) |
| `daily` | `{date, counts, sessions?: Record<CuriosityActivity, CuriositySession[]>}[]` sorted ascending, gap-filled between anchor date and last active day when any daily data exists (anchor = `filter.fromDate` if before earliest key, else earliest key; empty daily when no data) |
| `languages` | `{language, sessions, inquirySessions, files, counts, sessionSamples}[]` sorted activity desc then language |
| `balance` | `CuriosityBalance` (`status`, `tier`, `workStatus`, `investigationStatus`, `activeDays`, `thresholds`, `warnings[]`) |
| `weeklyChecks` | `{week, balance, repeatedGroups}[]` sorted week asc |
| `chains` | `{total, sustained, exchanges, examples:[{exchanges, session, elapsedMs?}]}` |
| `evidence` | `Record<CuriosityActivity, CuriositySession[]>` latest 20 per activity |
| `repeated` | `{text, count, sessions, example: CuriosityExample}[]` top 8 groups with >1 session |

**`CuriositySession` fields**: `sessionId`, `requestId`, `workspaceId`, `name`, `promptPreview`, `promptTruncated`, `date`, `timestamp`, `workspace`, `harness`, `context?: {kind:'web'|'repository', label, turns}[]`.
**`CuriosityFilter`**: `DateFilter & {language?: string}`.

---

## Page Relationships

- **From**
  - Sidebar item `Curiosity` (`data-page="curiosity"`, icon `?`).
  - Address/Canvas URL `?page=curiosity` (`app.ts startPage`; Copilot app canvas entry expects URL `${plainUrl}/?page=curiosity`).
- **To**
  - `Curiosity checks` → Anti-Patterns (`data-page="anti-patterns"`, `data-nav-hint="prompt-quality"`), opening Prompt Quality group under global dashboard filters.
  - `Open in Timeline` in inspected session rows → Timeline (`data-page="timeline"`, `data-nav-hint={session.date}`).
  - No drill-down links to Config Health or other pages.
- **Data coupling**
  - Sidebar global filters (date range, workspace, harness) are passed as `currentFilter` and apply to all Curiosity RPCs, counts, evidence and comparison windows. Sidebar `fromDate` is intersected with (only narrows) Curiosity's local range start; sidebar `toDate` replaces today as comparison end.
  - Curiosity's local range (`rangeDays`), language filter and chart measure are page-local module state and do not change the sidebar or other pages; the `Curiosity checks` link explicitly uses dashboard filters, not Curiosity's local date/language selections.
  - `curiosityTier` and Curiosity anti-patterns/scores appear on the Anti-Patterns page (Prompt Quality), sharing the same analyzer computation.
  - No URL hash/state persistence for Curiosity; module state persists only while the webview bundle stays loaded.

---

## Business Rules and Edge Cases

### Thresholds & defaults (quick reference)

| Rule | Value |
|---|---|
| Default local range | `Last 4 weeks` (`rangeDays = 28`) |
| Range options | 7 / 28 / 90 / 180 / 0 (All time) days |
| Chart interval | daily ≤ 14 days; weekly 15–90 days; monthly > 90 days (days from filter span, or `data.daily.length` when no filter fromDate) |
| Chart axis / buckets | x labels max 7; Explore share right axis fixed 0–100% |
| Preview limit | 80 characters (`promptPreview`, truncated flag if normalized > 80 or stored < original) |
| Stored message cap | 16,000 characters (`MAX_STORED_MESSAGE_CHARS`; compacted head/tail with `[truncated N chars]` marker) |
| Question excerpt cap | 240 characters, max 3 excerpts |
| NLP size limits | Message > 256,000 chars unscanned; cleaned > 32,000 per sentence or > 256 sentence lines unscanned; repeated candidate sentence < 240 chars and ≥ 5 terms; cleaned message ≤ 500 chars for repeated candidates; max 3 repeated per message |
| Follow-up sequence | ≥ 2 consecutive answered inquiry turns, ≤ 24 h apart; sustained ≥ 3 |
| Repeated wording groups | > 1 distinct session, top 8 |
| Balance thresholds | minTurns 50, minDays 7, minCoverage 0.70, lowInquiry 5%, highInquiry 95%, suggestedLowInquiry 10%, suggestedHighInquiry 50%, minInquiries 20, maxInvestigationShare 80%, strongInvestigationShare 95% |
| Evidence limits | activity evidence 20; source/lang/bucket samples 8; chains examples 8; hover preview 5 (trim to fit); anti-pattern examples 20 |
| `unrecorded` language | Server supports special filter `language === 'unrecorded'` selecting sessions with no language profile; UI does not expose a button for it (only rows returned in `languages`). |
| Server cache | 32 entries keyed by JSON [fromDate, toDate, workspaceId, harness, language]; cleared when local date changes |
| Pagination sizes | Sessions: 3 (normal) / 1 (container width < 480 or height < 650); Languages: 8 (normal) / 2 (width ≤ 760 or height < 650) |

### Classifier & coverage edge cases

- Actions take precedence over inquiry, and also over canceled/unknown-tool/question checks (an edited file makes it `action` regardless).
- Repository reads take precedence over web research.
- Clarification tools (`ask_user`) are unclassified `clarification` — in follow-up sequences they break the run.
- Unknown tools are unclassified (`unknownTool`) and break sequences — not silently treated as neutral.
- Canceled/errored turns are unclassified (`canceled`); pending turns are `noAnswer`; missing answer evidence is `noAnswer`.
- Unclassified turns are excluded from Explore share denominator (`activityCount` = only classified).
- A classified human turn counts once even if it contains many questions.
- Activity counts are computed only for selected sessions after the language filter; language row counts are computed before language selection (still respecting date/workspace/harness filters).
- Excluded turns (cancelled, sidechain, meta, compaction summaries, non-human, code-only) do not increment `human` count, source counts, sequences, or chart.
- Duplicate event IDs (copied histories) counted once and increment `duplicates`; language row dedupe uses event ids.
- Sessions with inquiry count uses distinct sessions with ≥1 classified inquiry turn; denominator `sessionCounts.human` = sessions with ≥1 unique non-excluded human turn; `%` displays `--` if denominator 0.
- Mixed sessions (`mixed`) counted separately in title tooltip (`inquiry−mixed` inquiry-only).
- Summary trend comparisons always use trailing windows ending at `toDate` regardless of the selected local range; if no prior human activity show `--`; prior activity with zero count and current > 0 → `New`; both zero → `0%` stable.
- Anti-pattern tier is computed from the same filter (global filter for Anti-Patterns; local page filter for `data.balance` returned by Curiosity RPCs), and anti-pattern grade only appears where evidence thresholds are met (`insufficient` yields no finding).
- Weekly checks evaluate balance with that week's activity counts, human turns, and distinct active dates; repeatedGroups adds low-severity weekly occurrences.

### Interaction & layout edge cases

- Prompt preview at exactly 80 characters is **not** expandable; 81+ (or stored-truncated) adds `...` and becomes a toggle; preview strings escaped (XSS payloads tested).
- Prompt with absent preview text uses neutral label `Recorded prompt` (never session title); truncated flag with empty preview still expandable and shows exact prompt once loaded.
- Late `getSessionDetail` response after local/global filter refresh or leaving page is ignored; late period response after new selection ignored; late comparison error after leaving page ignored.
- Stale main/comparison render when navigated away ignored (`current()` checks target connected/id/version).
- Hover preview overlay never covers its trigger point and stays within viewport margins (12 px); trims samples to fit; long chat previews wrap; workspace names and prompt previews can wrap (tested at 1280×800 and 390×844).
- Clicking outside about panel closes it; clicking inside panel doesn't. Escape precedence: nav drawer → preview → expanded prompt → about panel.
- Focus preview on trigger opens overlay; blur to outside closes after 120 ms; focus preview with ArrowDown jumps to first expandable prompt; chart canvas keyboard ArrowLeft/Right wraps available buckets; Enter/Space inspects selected/last bucket.
- At 390 px width the sidebar is hidden and toggle drawer overlays; drawer focus trap cycles sidebar links/buttons/inputs/selects; closing returns focus to toggle.
- `#content:has(.curiosity-page)` flex layout fits without vertical/horizontal scrolling at 1280×800, 1024×768, 760×900, 390×844; chart canvas height > 90 px; no horizontal scroll in prompt reader panes (long lines wrap).
- Theme colors: chart axis text uses computed `--text` (theme foreground), series colors from CSS variables (`--curiosity-direct/web/repository/action/share`), active range button uses list-active foreground; charts destroyed on navigation/unmount (`destroyChartById`).
- Reduced motion media query disables transitions on source buttons/range buttons.

### Docs vs code notes

- Code and docs agree on thresholds, labels, limits, examples, cleaning, classification precedence, sequences, repeated wording, anti-pattern linkage, and privacy rules. Code adds exact UI behaviour (module-state persistence of range/language/measure, server-side 32-entry cache, `unrecorded` language option only via API, pagination sizes, hover/overlay geometry).
- **Docs wording vs code detail:** docs say "A repeated question does not prove…" and "at least five words" — code uses `sentence.terms().length >= 5` (compromise terms, not whitespace words) and sentence text length < 240; docs' "fewer than 240 characters" matches `< 240`. No material conflict.
- **Docs "sessions with inquiry" denominator** matches `sessionCounts.human` (unique non-excluded human turns). Docs don't mention that language rows are computed before language selection; code does — documented above.
- **Docs balance table** says Balanced requires share 10–50% and no type > 80%; code additionally returns `More evidence needed` when fewer than 20 inquiry turns even if no work warnings (`investigationStatus` insufficient), which docs cover under "The inquiry-type check also needs 20 inquiry turns". Consistent.
- `CuriosityData.balance`/`weeklyChecks` are returned to the page but the Curiosity page UI does not render warnings/grade; only Anti-Patterns uses them (tests assert no local guidance/grade on Curiosity).

---

## Recreation Checklist

- [ ] Page shell with loading status `Loading recorded activity...`, header (`Curiosity`, `What does Curiosity show?` disclosure, `Curiosity checks` link), CSS `.curiosity-page` flex fit, error boundary.
- [ ] Range bar with 5 buttons (7/28/90/180/0; labels Last 7 days / Last 4 weeks / Last 3 months / Last 6 months / All time; default 28), intersection with sidebar date filter, module persistence of range/language/measure.
- [ ] Filters sent to `getCuriosity`: main call with local/Sidebar from/to + workspace/harness/language; validation of language type in RPC; comparison windows WoW (7 vs prior 7) and MoM (28 vs prior 28) ending at `toDate` (sidebar toDate or today) in UTC.
- [ ] Summary three blocks with exact labels/subtexts/tooltips and six trend badges (`PctBadge` + `New`/`--` logic, titles, styles matching Anti-Patterns trend badges, no Infinity/NaN; comparison failure → error boundary; stale ignored).
- [ ] Activity over time panel: heading/measure switch (Explore default, All turns), Chart.js stacked bars + Explore share line on 0–100 right axis, daily/weekly/monthly bucket granularity, x-axis formatting, no animation, empty classified state, ARIA label, external tooltip previews, chart keyboard arrows/Enter/Space.
- [ ] Legend: 4 activity spans with counts + previews, Explore share span with title formula and all-evidence preview.
- [ ] Investigation sources: 3 buttons with icons/labels/data-short/descriptions, sessions count + percent + track bar, hover preview, click inspect list; scoped period inspection via `getCuriosity` with from/to and Retry on error.
- [ ] Inspected session panel: title/description, Back to chart, loading/error/empty/list/pagination (sizes 3/1), row workspace/harness/date, context tags (max 2 web + 2 repo with title), `Open in Timeline` nav hint date, uniqueSessions dedupe.
- [ ] Prompt previews & reader: 80-char truncation rule and `...`, complete spans vs toggle buttons, exact-request `getSessionDetail` validation, loading/error+Retry/truncated-caption/text states, escape text, scrollable pane, single expanded prompt, Escape collapse/focus, late response guards.
- [ ] Context tags builder: web hosts from explicit tool URL args; repository path areas from structured tool file args; counts unique turns; top 2 each sorted; hidden paths/credentials/wildcards; language filter independent.
- [ ] Language context: rows with percent, stacked inquiry bar, `N of M sessions with inquiry`, overlap & sorting, click filter + Clear, pagination (8/2 rows) with aria labels, empty state, footer caption.
- [ ] Follow-up sequences: server run detection (consecutive answered inquiry turns ≤24 h, break on action/unclassified/canceled/pending/clarification/excluded-with-tools, 2+ runs, sustained 3+, prefix-tree dedupe, deterministic order, latest 8 examples, elapsedMs timing-complete rule), hover count preview with latest sample per session and elapsed label/title.
- [ ] Hover overlay: role dialog, positioning algorithm, 120 ms close delay, click-outside hide, fit-trimming of sessions, pointer-dismissal rules, focus/ArrowDown/Escape precedence, no flicker, chart cursor.
- [ ] Narrow viewport navigation drawer with Toggle navigation, shade, focus trap, Escape/focus restore.
- [ ] Classification engine: precedence action > canceled > clarification > unknownTool > noQuestion > noAnswer > repository > web > direct; exact tool capability sets; toolIdentity MCP prefix strip; parallel expansion; recordedInvestigation roles; recorded web domains/tool files; parser `detectCuriosity` cleaning/size limits/compromise question detection/normalised repeated candidates/excerpts; answer evidence & legacy counter; event identity/dedupe.
- [ ] Balance thresholds/evaluator (`insufficient`, work warnings precedence, investigation warnings + recommendations, tier mapping, `strongly-skewed` rule) and `curiosityPatternContribution`/anti-patterns (`curiosity-balance`, `curiosity-repeated-wording`, weekly observations, examples/descriptions/suggestions, `curiosityTier` shown in Prompt Quality with tip).
- [ ] Server cache (32 entries, daily reset) and `getCuriosity` language validation; `CuriosityData` complete shape.
- [ ] Previews/sample limits (8/20/5/8/20/8) and privacy/read-only local processing guarantees.
- [ ] Tests mirrored: e2e curiosity.spec.ts cases (summary, chart/axes/share line, trend badges incl. zero/prior-missing/New, comparison failure/stale, sources hover/click, prompt reader boundaries 79/80/81 + errors/retry/truncation/escape/late, context/pagination/language filter, fit at viewports, nav drawer, anti-patterns link/tier, theme colors, rapid toggles, Open in Timeline).
