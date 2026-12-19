# 19. Share

> **Section:** Level Up → Share tab
> **Route key:** `level-up` (Level Up shell tab id `share`, experiment key `shareCard`)
> **Source files:** `src/webview/page-peers.ts`, `src/webview/page-experiments.ts`, `src/webview/app.ts`, `src/webview/capabilities.ts`, `src/webview/shared.ts` (`rpc`, `formatNum`), `src/webview/panel.ts` (`openExternal`), `src/webview/panel-shared.ts` (`isSafeExternalHttpsUrl`), `src/core/analyzer-dashboard.ts` (`getCalendarActivity`), `src/core/analyzer-timeline.ts` (`getWorkLifeBalance`), `src/core/analyzer-flow.ts` (`getFlowState`), `src/core/analyzer-production.ts` (`getCodeProduction`), `tests/e2e/share.spec.ts`, `docs/content/level-up/share.md`
> **Host availability:** VS Code webview only; part of Level Up, gated on host capability `llm: true` (nav hidden and route redirected when `llm` false; canvas hides Level Up and has stub `exportSummary: () => ({ok:false,cancelled:true})`). The Share card itself uses only local analyzer RPCs and no LLM; the Export Summary action writes local files via native dialog. Social buttons open external https URLs through the host.

## Overview

The Share tab generates a visual, canvas-rendered stats card ("Agentic Engineering Stats") summarizing local AI coding activity for the current sidebar filter. Users can download the card as PNG, copy it to the clipboard, export a Markdown + JSON summary, and open prefilled social-share intents for X, LinkedIn, Reddit, and Hacker News.

Level Up shell context: tabs Learning / Achievements / SDLC / Share; persisted `activeLabTab`; experiment flags `achievements`, `learning`, `sdlc`, `shareCard` default true; Share has no numeric badge; disabled tab shows enable card + OFF badge.

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  ┌────────────────────────────────────────────────────────┐                  │
│  │  Agentic Engineering Stats   [🔥 12d]                  │  (canvas 600×280)│
│  │  Since 2026-01-04 · 42 active days                     │                  │
│  │  AI Lines of Code   Sessions   Flow Score              │                  │
│  │  Requests           Best Streak Active Days            │                  │
│  │  Top Languages  [TypeScript] [Python] [Shell] ...      │                  │
│  │  ai-engineer-coach  github.com/microsoft/...  2026-…   │                  │
│  └────────────────────────────────────────────────────────┘                  │
│                                                                              │
│  [↗ Download PNG]  [📋 Copy]  [↗ Export Summary]                             │
│                                                                              │
│  [𝕏 Post]  [in LinkedIn]  [Reddit]  [Y Hacker News]                          │
│                                                                              │
│  (toast message, hidden by default, shown ~2.5 s)                            │
└──────────────────────────────────────────────────────────────────────────────┘
```

Regions:
1. **Card canvas** (`#share-card-canvas`) inside `.share-card-wrap`; CSS width 600px, height 280px, backing store 1200×560 (2× DPR).
2. **Actions row** (`.share-actions`): Download PNG, Copy, Export Summary.
3. **Social row** (`.share-social`): X, LinkedIn, Reddit, Hacker News buttons.
4. **Toast** (`#share-toast`, class `share-hint`, `display:none` initially), single shared element with text.

## Controls and Fields

No input fields. Page reads global sidebar filters (workspace, harness, date range) and renders read-only output.

| Control (UI label) | Element id / class | Type | Default | Behavior / Notes |
|---|---|---|---|---|
| Download PNG | `#share-download-btn` (primary, share icon) | Button | Enabled | Creates `<a download="agentic-engineering-stats-{UTC YYYY-MM-DD}.png" href=canvas.toDataURL('image/png')>`, clicks it; toast **"Downloaded! Now share it."** |
| Copy | `#share-copy-btn` (secondary, clipboard icon) | Button | Enabled | `canvas.toBlob(..., 'image/png')` → `navigator.clipboard.write([new ClipboardItem({'image/png': blob})])`; success toast **"Copied! Paste it anywhere."**; failure toast **"Copy failed — try downloading instead"** |
| Export Summary | `#share-export-summary-btn` (secondary, share icon) | Button | Enabled | Calls RPC `exportSummary` with `{ filter: currentFilter }`. If result `cancelled` → silently returns (no toast). If `ok` true → toast **"Summary exported."**; if `ok` false → toast **"Export cancelled."**; on RPC throw → toast **"Export failed."** Host opens native folder picker and writes `.md` + `.json` (see [25-summary-export.md](./25-summary-export.md)) |
| 𝕏 Post | `#share-x` (`.btn-social-x`) | Button | Enabled | Opens X intent URL via `rpc('openExternal', {url})`; failure toast **"Unable to open link right now."** |
| in LinkedIn | `#share-linkedin` (`.btn-social-linkedin`) | Button | Enabled | First attempts to copy card PNG to clipboard (success toast **"Image copied! Paste it in your LinkedIn post."**; clipboard errors ignored), then opens LinkedIn share URL (failure toast as above) |
| Reddit | `#share-reddit` (`.btn-social-reddit`) | Button | Enabled | Opens Reddit submit URL via `openExternal` |
| Y Hacker News | `#share-hn` (`.btn-social-hn`) | Button | Enabled | Opens Hacker News submitlink URL via `openExternal` |
| Card canvas | `#share-card-canvas` | Canvas | — | Drawn on load and on tab re-render; not keyboard focusable, no ARIA label/role/fallback text |

## Data Displayed

### Inputs fetched (all with `filter`)
`Promise.all` of 8 RPCs:
1. `getStats(filter)` → `totalSessions`, `totalRequests`
2. `getCodeProduction(filter)` → `summary.totalAiLoc`
3. `getWorkLifeBalance(filter)` → `maxStreak` (nullable)
4. `getFlowState(filter)` → `overallFlowScore`
5. `getCodeProduction(filter)` again → `byLanguage.labels` (separate call, same data)
6. `getDailyActivity(filter)` → `labels`, `values`
7. `getAntiPatterns(filter)` → `patterns` (only count computed)
8. `getCalendarActivity(filter)` → `days: [{date, requests, focusScore, dow}]`

### Derived values

| Value | Formula | Notes |
|---|---|---|
| `totalLoc` | `codeProduction.summary.totalAiLoc` | Displayed `formatNum` (`>=1e6` → `X.XM`, `>=1e3` → `X.XK`, else rounded) |
| `totalSessions` | `stats.totalSessions` | `formatNum` on card/social |
| `totalRequests` | `stats.totalRequests` | `formatNum` on card; not in social text |
| `currentStreak` | `computeCurrentStreak(calendar.days.map(date), calendar.days.map(requests))` | Counts calendar days with ≥1 **human-typed** prompt (Calendar uses `humanFilter`). Empty days/values → 0. Uses UTC day numbers: if gap between today (UTC) and last activity day > 1 → 0; then walks backward from last entry stopping when `values[i] <= 0` or calendar-day gap between consecutive labels ≠ 1; counts streak length. |
| `bestStreak` (card data) | `Math.max(balance?.maxStreak ?? 0, currentStreak)` | `WorkLifeBalanceResult.maxStreak` counts human-typed prompts. |
| `flowScore` | `flowState.overallFlowScore` | 0–100 average daily flow score from typed prompts. |
| `activeDays` | `dailyActivity.values.filter(v => v > 0).length` | Based on **daily activity** (all turns), not calendar human-only data. |
| `firstDay` | `dailyActivity.labels[0] ?? 'Unknown'` | First active day label in the filtered range (YYYY-MM-DD), not all-time necessarily. |
| `topLanguages` | `deduplicateLanguages(codeByLang.byLanguage.labels).slice(0, 5)` | Dedup aliases preserving first-seen original casing: `py→python`, `ts→typescript`, `js→javascript`, `rb→ruby`, `rs→rust`, `cs→csharp`, `sh/bash/zsh→shell`, `yml→yaml`; comparison lowercased; output keeps original label string. |
| `antiPatternCount` | `antiPatterns.patterns.length` | Computed and stored in ShareContext/cardData but **not displayed** on card or in share text/URLs. |
| `dailyQuality` | `{labels:[], values:[]}` | Dead field in CardData, never drawn. |

### Card rendering (`drawShareCard`)

Logical size W=600, H=280; canvas backing `canvas.width = 1200`, `canvas.height = 560`; CSS width `600px`, height `280px`; context scaled `2×`.

- Background: linear gradient `#0d1117` → `#161b22` from (0,0) to (W,H), roundRect radius 16.
- Border: stroke `#30363d`, lineWidth 1, roundRect inset 0.5 radius 16.
- Accent bar: 24 px inset left/right, 4 px tall at top, horizontal gradient `#58a6ff` → `#3fb950` → `#bc8cff` (stops 0, 0.5, 1).
- Title: bold 20px system sans, color `#e6edf3`, text **"Agentic Engineering Stats"** at (28, 36).
- Streak badge (only if `currentStreak >= 7`): text `🔥 {currentStreak}d`; color `#ff4500` if ≥100, `#f85149` if ≥30, `#d29922` otherwise; pill at x = 28 + titleWidth + 10, y 22, height 20, radius 10, background color + `20` alpha; bold 12px text.
- Subtitle: 12px `#8b949e`: `Since {firstDay} · {activeDays} active days` at (28, 56).
- Stats grid (2 rows × 3 columns; colW = (W − 56)/3; rowH = 56; startY 72; value bold 26px at y+22, label 11px `#8b949e` at y+38):
  | Position | Label | Value | Color |
  |---|---|---|---|
  | row 0 col 0 | AI Lines of Code | `formatNum(totalLoc)` | `#3fb950` |
  | row 0 col 1 | Sessions | `formatNum(totalSessions)` | `#e6edf3` |
  | row 0 col 2 | Flow Score | `String(flowScore)` | `#58a6ff` |
  | row 1 col 0 | Requests | `formatNum(totalRequests)` | `#bc8cff` |
  | row 1 col 1 | Best Streak | `{bestStreak}d` | `#d29922` |
  | row 1 col 2 | Active Days | `String(activeDays)` | `#8b949e` |
- Top Languages: label "Top Languages" 11px `#8b949e` at (28, langY+14) where `langY = startY + 2*rowH + 8`; pills starting x=126, y=langY+2, height 20, radius 10, text bold 10px, colors cycle `['#58a6ff','#3fb950','#d29922','#bc8cff','#f85149']` with `22` alpha background; pill width = textWidth + 14, gap 5; up to 5 languages (no wrap/clip if long). Note canvas font state for measuring language widths comes from the preceding label font (11px), then set bold 10px for drawing (minor width mismatch possible).
- Footer (y = H − 14, 10px): left `#484f58` **"ai-engineer-coach"** at x=28; right `#484f58` current UTC date `new Date().toISOString().slice(0,10)` right-aligned at W−28; center `#58a6ff` **"github.com/microsoft/AI-Engineering-Coach"** centered.

### Social share text and exact URLs

`REPO_URL = 'https://github.com/microsoft/AI-Engineering-Coach'`.

| Target | Exact URL template (opened via `rpc('openExternal', {url})`) | Text content |
|---|---|---|
| X | `https://x.com/intent/tweet?text=${encodeURIComponent(text)}` | `My AI coding stats: ${formatNum(totalLoc)} lines of code, ${currentStreak}-day streak, Flow Score ${flowScore}. Track yours with AI Engineer Coach 👇\n\nhttps://github.com/microsoft/AI-Engineering-Coach` |
| LinkedIn | `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}` | `My AI coding stats:\n🔥 ${currentStreak}-day streak\n💻 ${formatNum(totalLoc)} AI lines of code\n⚡ Flow Score ${flowScore}\n\nTrack yours → https://github.com/microsoft/AI-Engineering-Coach\n\n#AI #CodingStats #GitHub #Copilot` (copies PNG to clipboard first; ignores clipboard errors) |
| Reddit | `https://www.reddit.com/submit?url=${encodeURIComponent(REPO_URL)}&title=${encodeURIComponent(title)}` | title: `My AI coding stats: ${formatNum(totalLoc)} lines, ${currentStreak}-day streak (AI Engineer Coach)` |
| Hacker News | `https://news.ycombinator.com/submitlink?u=${encodeURIComponent(REPO_URL)}&t=${encodeURIComponent('AI Engineer Coach - Local analytics for AI coding sessions')}` | fixed title `AI Engineer Coach - Local analytics for AI coding sessions` |

`openExternal` host behavior: accepts only https URLs with no control characters, valid URL, non-empty hostname, no username/password (`isSafeExternalHttpsUrl`); calls `vscode.env.openExternal`; otherwise responds with error `Invalid external URL` → webview rpc rejects → toast "Unable to open link right now."

Toast: `showToast(msg)` writes `#share-toast` text, `display:block`, hides after 2500 ms (no clearTimeout of prior timers).

## Interactions

### Page load
- **Trigger:** Click Level Up → Share.
- **Behavior:** `renderShareCard(container, filter)` renders `LoadingScreen` **"Generating share card..."**; awaits 8 RPCs in parallel; computes card data; renders canvas + buttons + toast; draws card synchronously; wires handlers.
- **Failure:** Any RPC rejection rejects render → `withErrorBoundary('Level Up', …)` fallback ("⚠️ Failed to render Level Up / {message} / Try reloading…").
- **No refresh button:** Re-rendering happens on tab switch/reload/filter change. (Docs mention Refresh; code has none.)

### Download PNG
- **Trigger:** Click **Download PNG**.
- **Behavior:** `link.download = "agentic-engineering-stats-" + new Date().toISOString().slice(0,10) + ".png"`; `link.href = canvas.toDataURL('image/png')`; `link.click()`; toast "Downloaded! Now share it." No try/catch around `toDataURL`/click; a toDataURL SecurityError (canvas taint; not expected since only shapes/text are drawn) would be uncaught.

### Copy image to clipboard
- **Trigger:** Click **Copy**.
- **Behavior:** Async: `canvas.toBlob(resolve, 'image/png')`; `ClipboardItem({'image/png': blob})`; `navigator.clipboard.write([...])`; success toast "Copied! Paste it anywhere."; any error (clipboard permission/API unavailable, null blob) caught → toast "Copy failed — try downloading instead". Note if `toBlob` yields null, non-null assertion passes null into ClipboardItem → throws → caught.

### Export Summary
- **Trigger:** Click **Export Summary**.
- **Behavior:** Async RPC `exportSummary({ filter: currentFilter })`. Host opens native folder picker (title "Choose a folder for the AI Engineer Coach summary", open label "Export Summary", default first workspace folder, folders only, single select). If user cancels, host returns `{ok:false, cancelled:true}` and UI shows no toast. On success host writes Markdown and JSON files and shows an info notification with "Open Folder"; UI toast "Summary exported.". If result `ok:false` without cancelled → toast "Export cancelled.". RPC error (e.g., analyzer not ready, write failure) → toast "Export failed.".
- **Full report/file details:** see [25-summary-export.md](./25-summary-export.md).

### Social share
- **Trigger:** Click X / LinkedIn / Reddit / Hacker News.
- **Behavior:** Builds URL from `shareCtx` (includes totalLoc, totalSessions, totalRequests, currentStreak, bestStreak, flowScore, antiPatternCount, topLanguages, activeDays — only totalLoc/currentStreak/flowScore used in texts). Calls `rpc('openExternal', {url})`; error → toast "Unable to open link right now.".
- **LinkedIn special:** Before opening, copies card PNG via same `toBlob` + clipboard write; success toast "Image copied! Paste it in your LinkedIn post."; clipboard errors swallowed (`catch {}`), then opens URL regardless.

### Filter change
- **Trigger:** Workspace/harness/date filter changed in sidebar while Share tab active.
- **Behavior:** `app.ts` re-renders Level Up → Share reloads with loading screen and recomputes everything from new filter. Note "Since {firstDay}" and activeDays reflect the filtered range; current streak uses calendar days in range (if `fromDate` excludes today's activity? Calendar days only include days with requests in range).

### Enable feature (if `shareCard` disabled)
- Tab shows enable card with checkbox "Disabled"; checking sets `experiments.shareCard = true`, removes OFF badge, renders Share.

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns (used fields) | Notes |
|---|---|---|---|---|
| `getStats` → `DashboardAnalyzer.getStats` | Load | `DateFilter` | `{totalSessions,totalRequests,totalWorkspaces}` | `filteredSessions` by last activity/creation date; `totalRequests` sums session requestCount (all turns). |
| `getCodeProduction` → `ProductionAnalyzer.getCodeProduction` (×2) | Load | `DateFilter` | `{summary:{totalAiLoc,…}, byLanguage:{labels,aiLoc,userLoc}}` | Top 15 languages sorted AI LoC desc; totalAiLoc over all turns in range. |
| `getWorkLifeBalance` → `TimelineAnalyzer.getWorkLifeBalance` | Load | `DateFilter` | `{maxStreak,…} \| null` | Human-typed turns only; maxStreak consecutive calendar days with typed prompt. |
| `getFlowState` → `FlowAnalyzer.getFlowState` | Load | `DateFilter` | `{overallFlowScore,…}` | Typed prompts, sessions with ≥3 timed typed requests; day average rounded. |
| `getDailyActivity` → `DashboardAnalyzer.getDailyActivity` | Load | `DateFilter` | `{labels, values, loc, sessions,…}` | Days with any request; values = all turns count. Used for activeDays/firstDay. |
| `getAntiPatterns` → `PatternsAnalyzer.getAntiPatterns` | Load | `DateFilter` | `{patterns:[{id,…}],…}` | Only `.patterns.length` stored; not displayed. |
| `getCalendarActivity` → `DashboardAnalyzer.getCalendarActivity` | Load | `DateFilter` | `{days:[{date,requests,focusScore,dow}], maxRequests, turnBasis}` | Human-typed prompts only; used for current streak. E2E test `tests/e2e/share.spec.ts` mocks daily activity all turns (5 days) vs calendar typed prompts (last 2 days) and verifies X text contains "2-day streak, Flow Score 61." |
| `exportSummary` → `PanelRequestService.handleExportSummary` → `exportSummaryFiles` | Export Summary click | `{filter: DateFilter}` | `{ok, cancelled?, folder?, markdownPath?, jsonPath?}` | Requires analyzer ready else error "Dashboard data is still loading. Try again once the dashboard is ready." Writes files via native dialog; see page 25. |
| `openExternal` → `panel.ts handleOpenExternal` | Social clicks | `{url}` | `{ok:true}` or error `Invalid external URL` | Validates https (no credentials/control chars) before `vscode.env.openExternal`. |
| Browser canvas APIs `toDataURL`, `toBlob`, `navigator.clipboard.write`, `ClipboardItem`, anchor download | Download/Copy/LinkedIn | — | PNG data / blob | No network. Clipboard requires secure context/permission; failures handled only for Copy (toast) and ignored for LinkedIn copy. |
| External sites opened in browser | X, LinkedIn, Reddit, Hacker News | encoded text/url/title | — | Only repo URL + generated stats text are included; no personal data beyond stats. |

## Page Relationships

- **From:** Sidebar Level Up → Share tab; persisted `activeLabTab === 'share'`.
- **To:** Other Level Up tabs; external social sites via `openExternal`; native folder picker + Markdown/JSON files via `exportSummary` ([25-summary-export.md](./25-summary-export.md)).
- **Data coupling:** Shares `getCodeProduction`, `getStats`, `getWorkLifeBalance`, `getFlowState`, `getDailyActivity`, `getAntiPatterns` with Dashboard/Achievements/Learning; `getCalendarActivity` is Calendar's data source. `getWorkflowOptimization`/`getInsights` power orphan pages `page-workflows.ts`/`page-insights.ts` (not routed in `app.ts`; exposed through chat tools `aiEngineerCoach_workflows`/`aiEngineerCoach_insights` and RPC). No local persistence beyond webview state flags.

## Business Rules and Edge Cases

- **LLM gate:** Share tab reachable only while Level Up is reachable (`llm: true`); if `llm` flips false (e.g., sign out), nav hides and navigating to `level-up` redirects to dashboard. Canvas excludes Level Up.
- **Streak semantics:** `currentStreak` counts consecutive UTC calendar days with typed prompts up to today/yesterday (gap >1 from today → 0); `bestStreak = max(workLifeBalance.maxStreak, currentStreak)` so best is never lower than current even with differing data sources/fallbacks. E2E test guards this behavior.
- **Streak badge threshold:** Only shown on card when `currentStreak >= 7`; color tiers 7–29 `#d29922`, 30–99 `#f85149`, ≥100 `#ff4500`. Current streak is not one of the 6 grid stats.
- **Canvas limits/errors:** Fixed 600×280 logical size at 2×; no text wrapping/truncation for titles/languages/facts; 5 language pills can overflow right edge for long language names; no fallback if canvas 2d context unavailable (`getContext('2d')!`). Download uses UTC date filename; card footer date also UTC. `toDataURL` not wrapped in try/catch. Clipboard copy errors caught for Copy button and ignored for LinkedIn image copy.
- **Toast behavior:** Single toast element; auto-hide after 2500 ms; overlapping toasts can be hidden early by an earlier timer (no timer clear). Export cancel produces no toast.
- **Export result handling:** `{cancelled:true}` → silent; `{ok:true}` → "Summary exported."; `{ok:false}` without cancelled → "Export cancelled."; rejected RPC (analyzer not ready/write failure) → "Export failed.".
- **Social links:** All open via host RPC (window.open doesn't work in webviews, per comment). URLs encode text via `encodeURIComponent`. Error toast "Unable to open link right now." on host rejection. LinkedIn copies image first and shows separate toast but still opens link if copy fails.
- **Empty/sparse data:** Zero stats render zeros; `firstDay` falls back to `"Unknown"`; no separate empty state; canvas still draws; `title` in card remains. If all RPCs fail, error boundary replaces page. Loading screen before data.
- **Global filter:** All 8 RPCs receive the current filter object (`currentFilter` in app.ts, including workspaceId, harness, fromDate/toDate when set). `firstDay`/activeDays depend on filter range. Dates/labels in daily activity/calendar use local-date strings from analyzer while streak math converts label parts to UTC day numbers (Date.UTC) and compares with UTC today.
- **Docs discrepancies (`docs/content/level-up/share.md`):**
  - Docs stat contents list **Current Streak** and **Active workspace**; code card grid shows **Active Days** (not Active workspace) and shows current streak only as a conditional badge ≥7d (not a grid stat). There is no workspace shown anywhere on the card.
  - Docs list a **Refresh** action; code has only Download PNG, Copy, Export Summary and no Refresh button.
  - Docs do not mention the four social share buttons/intents.
  - Docs say "date at the bottom" (matches UTC date in footer, alongside app name and repo URL).
- **Privacy:** No network calls from the page except user-clicked external site openings (`openExternal` with GitHub repo URL + stats text). Data stays local; PNG/clipboard/export are user initiated. Export writes only to user-chosen folder. No personal identifiers in card/social text.
- **Accessibility:** Native `<button>` elements for all actions (keyboard focusable, Enter/Space activate). Canvas card has no `aria-label`, `role="img"`, or text alternative; screen readers cannot read the card contents (text is only painted pixels). Toast is not a live region (`aria-live` absent), so success/failure messages may not be announced. Social buttons rely on text labels (including Unicode 𝕏 and "in"/"Y" prefixes). No keyboard shortcuts.
- **Dead fields:** `antiPatternCount` and `dailyQuality` unused in rendering/social text. `ShareContext.antiPatternCount` likewise unused.

## Recreation Checklist

1. Add `level-up` Share tab (`data-lab-tab="share"`, experiment `shareCard`) with persisted tab, enable card/OFF badge, LLM gating inherited from Level Up.
2. On render show `LoadingScreen("Generating share card...")`, fetch 8 RPCs with current filter, compute derived values exactly (currentStreak UTC algorithm over calendar human days; bestStreak max; activeDays from dailyActivity; dedup languages; etc.).
3. Draw canvas card at 600×280 logical, 1200×560 backing, with exact gradients, title, streak badge (≥7, color tiers), subtitle, 6-stat grid, top 5 language pills, footer app/repo/UTC date.
4. Render actions (Download PNG, Copy, Export Summary) and social buttons (X, LinkedIn, Reddit, HN) with exact labels/icons and toast element.
5. Wire Download (UTC date filename), Copy (ClipboardItem, success/fail toasts), Export Summary (cancelled/ok/fail toasts), and social URLs with exact texts and `openExternal`; LinkedIn pre-copies image with toast and ignored error.
6. Implement host `openExternal` https validation and host `exportSummary` flow.
7. Handle loading, fatal error boundary, empty data, filter re-render, toast timer behavior.
8. Verify with e2e `tests/e2e/share.spec.ts` (typed-prompt current streak vs all-turn daily activity; X URL text `2-day streak, Flow Score 61.`).
