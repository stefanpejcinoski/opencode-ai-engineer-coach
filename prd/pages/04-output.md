# 04. Output

> **Section:** Measure
> **Route key:** `output`
> **Source files:** `src/webview/page-output.ts`, `src/webview/shared.ts`, `src/webview/render.ts`, `src/webview/app.ts`, `src/core/analyzer-production.ts`, `src/core/analyzer-consumption.ts`, `src/core/analyzer-base.ts`, `src/core/edit-loc-diff.ts`, `src/core/constants.ts`, `src/core/helpers.ts`, `src/core/types/analytics-types.ts`, `src/webview/panel-rpc.ts`, `src/canvas/host.ts`
> **Host availability:** Both (VS Code panel and Copilot app canvas). Token Usage tab is unavailable in both because `FF_TOKEN_REPORTING_ENABLED = false`.

## Overview
The Output page merges code-production and token-consumption reporting into one tabbed view. The visible **Code Output** tab shows how many lines of code AI assistants added and removed, with gross ("AI-Generated LoC") and net ("Net AI LoC") summaries, daily/weekly/monthly output charts broken down by model, workspace and harness, net output charts (added vs removed vs net), and by-language/by-workspace totals. A second **Token Usage** tab exists in code but is **hidden in the UI and its RPCs are disabled** while `FF_TOKEN_REPORTING_ENABLED` is `false` (the committed value). The page has its own time-range bar (Last 7 days, Last 4 weeks, Last 3 months, Last 6 months, All time) and respects the global sidebar Workspace and Harness filters.

## Layout and Regions

```
+-------------------------------------------------------------------------------------------+
| Output                                                                                    |
| [Last 7 days][Last 4 weeks][Last 3 months][Last 6 months][All time]                        |
| +-----------------+  (Token Usage button only when FF_TOKEN_REPORTING_ENABLED=true)        |
| | Code Output     | | Token Usage |                                                        |
| +-----------------+                                                                            |
|                                                                                           |
| CODE OUTPUT TAB (default)                                                                 |
| +---------------------------+  +---------------------------+                              |
| | AI-Generated LoC          |  | Net AI LoC                |                              |
| | 14.5K                     |  | 12.3K                     |                              |
| +---------------------------+  +---------------------------+                              |
| [Code Output][Output by Workspace][Output by Harness]   <- chart-tabs (data-prod-tab)     |
| +-------------------------------------------------------------------------------------+   |
| | Daily|Weekly|Monthly AI Code Output (i)  [canvas prodModelChart]                    |   |
| +-------------------------------------------------------------------------------------+   |
| [Net Code Output][Net by Model][Net by Workspace][Net by Harness]  <- data-net-tab        |
| +-------------------------------------------------------------------------------------+   |
| | Daily|Weekly|Monthly Net AI Code Output (i)  [canvas netTotalChart]                 |   |
| +-------------------------------------------------------------------------------------+   |
| +-----------------------------------+  +-----------------------------------+              |
| | By Language (horizontal bar)      |  | By Workspace (horizontal bar)     |              |
| | [canvas prodLangChart]            |  | [canvas prodWsChart]              |              |
| +-----------------------------------+  +-----------------------------------+              |
+-------------------------------------------------------------------------------------------+

TOKEN USAGE TAB (hidden while FF_TOKEN_REPORTING_ENABLED=false; shown when true)
+-------------------------------------------------------------------------------------------+
| [Approximation only. Token usage is estimated from the session data this extension ...]   |
| +-------------------+ +-------------------+ +-------------------+                         |
| | Total Tokens      | | Input Tokens      | | Output Tokens     |                         |
| +-------------------+ +-------------------+ +-------------------+                         |
| Totals reflect X of Y finalizable requests ... [missing N%][+partial][+pending][+no-data] |
| [Token Consumption][Tokens by Workspace][Tokens by Harness]  <- chart-tabs                 |
| +-------------------------------------------------------------------------------------+   |
| | Daily|Weekly Token Consumption — <range>  [canvas creditWeeklyChart]                |   |
| +-------------------------------------------------------------------------------------+   |
| Token Breakdown (i)  [canvas creditTokenPie — rendered as a BAR chart]                     |
| Model Token Breakdown  [table]                                                            |
| Top Requests by Token Usage  [table]  (Prompt click -> Full Prompt modal)                  |
+-------------------------------------------------------------------------------------------+
```

### Regions
1. **Page header**: `<h1>Output</h1>`.
2. **Range bar** `#outputRange` (`.cons-range-bar`): five range buttons; disabled state depends on active tab.
3. **Main tab bar** `#output-tabs` (`.tab-bar`): **Code Output** always; **Token Usage** conditional on `FF_TOKEN_REPORTING_ENABLED`.
4. **Tab content** `#output-tab-content`: replaced when range/tab changes.
5. Code Output tab: stat grid, gross chart tabs, net chart tabs, language/workspace bar charts.
6. Token Usage tab (feature-gated): notice, stat grid, coverage note with popup badges, token chart tabs, token breakdown bar, model table, top requests table, prompt modal.
7. Prompt popup overlay `.prompt-popup-overlay` injected into `document.body`.

## Controls and Fields

### Time Range Bar
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Range buttons (`.cons-range-btn` in `#outputRange`) | Buttons `data-range` | `0` ("All time") at module load; persists for the session across navigation/filter changes | `7` "Last 7 days", `28` "Last 4 weeks", `90` "Last 3 months", `180` "Last 6 months", `0` "All time" | On Code Output tab all ranges enabled. On Token Usage tab a range is disabled when its nominal start date is before `TOKEN_DATA_AVAILABLE_FROM = "2026-04-01"` (`rangeStartDate(0)` is `"0001-01-01"`, so All time is always disabled on Token Usage). Disabled buttons are `disabled`, `aria-disabled="true"`, opacity 0.4, cursor not-allowed, with tooltip: "Sessions before 2026-04-01 did not capture per-request token data, so this range can’t show meaningful coverage. It will become available again once enough recent data falls within the range." Clicking ignores disabled buttons; otherwise sets range, refreshes bar, re-renders active tab. |

Filter construction (`buildRangeFilter`): starts from `currentFilter` (`workspaceId`, `harness`), adds `fromDate = YYYY-MM-DD` computed as today minus N days (UTC date slice via `toISOString`) when N > 0, no `toDate`. On Token Usage tab, if `fromDate` missing or earlier than `2026-04-01`, it is clamped to `2026-04-01`.

Aggregation level (`aggregationLevel(rangeDays)`): `0` → month; `>= 180` → week; otherwise day. So 7/28/90 are daily, 180 weekly, 0 monthly. (Token Consumption chart has its own split: `useDaily = activeRangeDays > 0 && activeRangeDays <= 28`; other ranges use weekly series.)

### Main Tabs
| Control | Visibility | Behavior |
|---|---|---|
| `Code Output` tab | Always | Sets `activeTab='production'`, refreshes range bar, re-renders. |
| `Token Usage` tab | Only when `FF_TOKEN_REPORTING_ENABLED === true` | Sets `activeTab='token-usage'`; calls `snapActiveRangeIfDisabled()` (if current range is disabled on token tab, picks the longest enabled range); refreshes bar; re-renders. Click handler also no-ops if flag false. |

Module-level persisted state: `activeRangeDays = 0`, `activeTab = 'production'`. On render, if flag false and `activeTab === 'token-usage'`, it resets to `production`. A `renderGeneration` counter + `target.isConnected` check discards stale responses (see Interactions) so a late response or error cannot overwrite a newer mount or another page.

### Code Output Tab — Chart Tabs
| Control | Panel | Behavior |
|---|---|---|
| `Code Output` (default active) | `#prodTabModel` | Stacked bar `#prodModelChart` (height 300) titled "Daily\|Weekly\|Monthly AI Code Output" + info icon popup. |
| `Output by Workspace` | `#prodTabWorkspace` | Stacked bar `#prodDailyChart` (height 300), title same as chartTitle without info icon. |
| `Output by Harness` | `#prodTabHarness` | Stacked bar `#prodHarnessChart` (height 300), title same as chartTitle. |
| `Net Code Output` (default active) | `#netTabTotal` | Mixed bar+line `#netTotalChart` (height 300) titled "Daily\|Weekly\|Monthly Net AI Code Output" + info popup. |
| `Net by Model` | `#netTabModel` | Stacked net bar `#netModelChart` (height 300). |
| `Net by Workspace` | `#netTabWorkspace` | Stacked net bar `#netWorkspaceChart` (height 300). |
| `Net by Harness` | `#netTabHarness` | Stacked net bar `#netHarnessChart` (height 300). |

Tabs switch `.chart-tab-panel.active` visibility only; all eight canvases and charts are created during the tab render regardless of visibility.

Info popups:
- **AI code output info** (`aria-label="AI code output info"`): "Counts the net new lines of code the AI assistant actually wrote, aggregated per {day|week|month}. Each edit is compared against the previous version of the file, so only added lines are counted — re-saving an unchanged file or rewriting the same lines is not double-counted. Taller bars mean more AI-authored code in that period; hover a bar to see the exact line count, and use the tabs below to split output by model, workspace, or harness."
- **Net AI code output info** (`aria-label="Net AI code output info"`): "Net AI LoC is lines the AI added minus lines the AI removed, aggregated per {day|week|month}. A {day|week|month} where the assistant deleted or rewrote more than it added shows a bar below zero. This reflects the lasting footprint of AI edits on your files, not just gross output."

### Token Usage Tab (gated by `FF_TOKEN_REPORTING_ENABLED`; currently hidden)
| Control | Visibility | Behavior |
|---|---|---|
| Approximation notice | Top of tab and empty state | Text: "**Approximation only.** Token usage is estimated from the session data this extension can read on your machine. It shows token consumption across all harnesses and may not be fully accurate — it cannot reflect activity on other devices, cloud-hosted agents, or harnesses this extension doesn't ingest. Use it as a workflow optimization signal, not as a billing reference." |
| Chart tabs: `Token Consumption` (default), `Tokens by Workspace`, `Tokens by Harness` | When data is not empty-state | Toggle `#chartTabCredits` / `#chartTabTokensWs` / `#chartTabTokensHarness`. |
| Coverage badges (`.badge-popup-trigger`, `tabindex="0"`) | Conditionally in coverage note and model table | Hover/focus popup positioned `position:fixed` on `mouseenter` (capture), width clamped to 280 px and padded 8 px from viewport edges; flips below trigger if it would overflow top. |
| Prompt preview cell `.prompt-preview-trigger` | Every row of Top Requests table | Shows `preview.slice(0, 50) + "…"`; click opens Full Prompt modal. |
| Full Prompt modal `.prompt-popup-overlay` / `.prompt-popup` | On prompt click | Header "Full Prompt" with close `×`; body renders `fullPrompt` as plain text; closes on × click, overlay backdrop click, or Escape key (keydown listener removed on close). Only one popup exists at a time. |

## Data Displayed

### Code Output tab
**Summary stat cards**
| Card | Value | Accent | Definition |
|---|---|---|---|
| AI-Generated LoC | `formatNum(summary.totalAiLoc)` | blue | Gross lines added by AI. For a request with exact edit telemetry (`editLocIndex` entry), uses the sum of `added` lines from per-file diff-vs-previous-version counting (edited lines only, no double counting re-saves). For requests without edit telemetry, sums `aiCode[].loc` code-block lines. Requests with edit telemetry are skipped in the code-block pass so the same edit isn't counted twice. |
| Net AI LoC | `formatNum(summary.totalNetAiLoc)` | green | Gross added minus removed lines (`totalAiLoc - totalRemovedAiLoc`). Removed lines come only from requests with exact edit telemetry (per-file `removed` lines). Can be negative. |

Notes: `formatNum` abbreviates ≥1,000,000 to `x.xM` and ≥1,000 to `x.xK`; values below 1,000 are `Math.round(n)` (negative values are not abbreviated). Server also returns `totalUserLoc` (always 0), `totalLoc` (= totalAiLoc), `totalRemovedAiLoc`, `aiBlocks`, `userBlocks` (0), `aiRatio` (1), `locCost2010` (= totalAiLoc × `LOC_COST_2010` of 20), `costPerLoc` — none of these are shown on the page.

**Gross output charts (by aggregation bucket)**
- **Code Output / by model (`#prodModelChart`)**: stacked bars per bucket; models sorted by total gross LoC over the aggregated series descending; top 8 models + `Other (N)` (muted `#8b949e` + alpha) if more. If no model series exist, falls back to a single `AI LoC` dataset from aggregated `dailyTimeline.aiLoc`. Y-axis "LoC/day" | "LoC/week" | "LoC/month", x-ticks max 15, stacked, legend top.
- **Output by Workspace (`#prodDailyChart`)**: stacked bars; top 15 workspaces by gross LoC descending + `Other (N)`; palette colors per workspace; legend shown only when >1 dataset (bottom, boxWidth 12, padding 8); fallback single `AI LoC` dataset if no workspace series. Y-axis same as above.
- **Output by Harness (`#prodHarnessChart`)**: stacked bars; all harnesses sorted by gross LoC descending (no "Other" cap); harness colors (`HARNESS_COLORS` map, fallback `#6b7280`); chart only created if at least one harness dataset exists. Y-axis same.
- Bucket labels: daily = `YYYY-MM-DD`; weekly = ISO week `YYYY-Www`; monthly = `YYYY-MM`. Aggregation sums the daily series into sorted bucket keys.

**Net output charts**
- **Net Code Output (`#netTotalChart`)**: diverging stacked bars + net line. Datasets: `Added` (green, positive bucket totals of `aiLoc`), `Removed` (red, negative bucket totals of `removedLoc`), line `Net` (blue, `added - removed`). X stacked, y stacked beginAtZero false, y title same yLabel, legend top. This is the only net chart using the added/removed columns; the per-dimension net tabs show only net values.
- **Net by Model / Workspace / Harness**: for each dimension, per-bucket net = gross bucket − removed bucket (removed missing treated as 0); sorted by total net descending; caps: model top 8 (rest `Other (N)`), workspace top 15 (+Other), harness top 12 (+Other); stacked bars stack `net`, colors palette / workspace palette / harness colors; legend top; y stacked beginAtZero false with yLabel.

**Sidebar charts (both always visible below net tabs)**
- **By Language (`#prodLangChart`)**: horizontal bar (`indexAxis: 'y'`), single dataset `AI LoC`, labels from `byLanguage.labels` (top 15 languages sorted by gross AI LoC descending, language inferred from file extension for edit-telemetry edits or from code block language), no legend, x beginAtZero.
- **By Workspace (`#prodWsChart`)**: horizontal bar, single dataset `AI LoC`, top 15 workspaces by gross added LoC descending, palette colors per bar, no legend, x beginAtZero.

**Empty state**: no dedicated empty component. With no data, stat cards show `0` and charts render with empty datasets/labels (server anchors the daily timeline to `fromDate` when a range is applied).

### Token Usage tab (hidden while flag false)
**Empty state** (`renderAiCreditsEmptyState`): shown only when `countedRequests === 0` AND `totalRequests > 0`. Renders approximation notice + `.empty-state` heading and body:
- If `pendingRequests > 0`: heading "No finalized billing data yet"; body "All N request(s) in this period are still pending or were aborted before any model output. Token data may yet arrive once sessions finalize."
- Else if `noDataRequests === totalRequests`: heading "No token-bearing requests in this period"; body "All N request(s) are from sources that don't record token usage (e.g. Xcode), so token usage cannot be computed."
- Else: heading "No native token data available"; body "None of the N request(s) in this period have both input and output token counts reported by the harness, so token usage cannot be computed."
When `totalRequests === 0`, the empty state does NOT trigger; the tab renders zeros and empty charts.

**Stat cards**
| Card | Value | Definition |
|---|---|---|
| Total Tokens | `formatNum(totalInputTokens + totalOutputTokens)` | Rounded totals across `complete` (counted) requests with token data. |
| Input Tokens | `formatNum(totalInputTokens)` | Total input tokens for complete requests (includes cached read/write as reported by harness). |
| Output Tokens | `formatNum(totalOutputTokens)` | Output tokens for complete requests. |

**Coverage note**: "Totals reflect `{countedRequests}` of `{finalizableRequests}` finalizable requests with token data. Code completions are free and not counted." followed by badges:
- `missing {missingPct}%` badge (shown when `finalizableRequests > 0 && missingPct > 0`), popup title "Missing ({missingPct}%)" and body "`{trulyMissing}` of `{finalizableRequests}` finalizable requests have no token data (neither input nor output tokens recorded). These requests are excluded from totals." where `trulyMissing = finalizableRequests - countedRequests - partialRequests`.
- `no finalizable requests` badge when `finalizableRequests === 0 && totalRequests > 0`, popup "No finalizable requests — All requests in this period are either still pending (active/aborted sessions) or from sources that don't record token usage. No token totals can be computed yet."
- `+{N} partial` when `partialRequests > 0`, popup "Partial (N requests) — These requests captured output tokens but not input tokens — cost cannot be estimated exactly. The output token cost is still included in totals, but input cost is unknown. This is common with VS Code Copilot auto-completions and inline suggestions." (Code discrepancy: `tallyAiCreditTotals` only adds tokens for `complete` requests, so partial output is shown in the model table and top requests but is not included in `totalOutputTokens`/Total Tokens.)
- `+{N} pending` when `pendingRequests > 0`, popup "Pending (N requests) — Requests in active or aborted sessions where token data was never finalized. These are excluded from the missing % calculation because they may still receive data when sessions close. Common with long-running or interrupted agentic sessions."
- `+{N} no-data` when `noDataRequests > 0`, popup "No Data (N requests) — Requests where the harness or source does not record token usage at all (e.g. Xcode, CLI turns aborted before any model output). This is permanent and expected — these are excluded from the missing % calculation."

**Charts**
- **Token Consumption (`#creditWeeklyChart`, height 300)**: title `"{Daily|Weekly} Token Consumption — {rangeLabel}"` where granularity is Daily when `0 < activeRangeDays <= 28`, else Weekly (so All time, 90, 180 show "Weekly ... — {label}"). Series: uses `data.daily` when `useDaily`, otherwise `data.weekly`. Stacked bars by model (top 12 models by total tokens descending + `Other (N)`) plus a yellow `Cumulative` line on right axis `y1`; left y-axis stacked, beginAtZero, title "Tokens/day" when daily else "Tokens/week"; right y-axis "Cumulative" grid off; x max ticks 15; legend top.
- **Tokens by Workspace (`#creditTokenByWsChart`, height 350)**: title `"{Daily|Weekly|Monthly} Token Consumption by Workspace — {rangeLabel}"` using `aggregationLevel(activeRangeDays)`. Aggregates `dailyTokensByWorkspace` at that level; top 20 workspaces by total tokens descending + `Other (N)`; stacked bars; y-axis title "Tokens/day" | "Tokens/week" | "Tokens/month", ticks formatted with `formatNum`; tooltip "`{label}: {formatNum(raw)} tokens`"; legend top.
- **Tokens by Harness (`#creditTokenByHarnessChart`, height 350)**: title `"{Daily|Weekly|Monthly} Token Consumption by Harness — {rangeLabel}"`; all harnesses sorted by total tokens descending, harness colors; stacked bars; same y-axis/tooltip config; chart only created if datasets exist.
- **Token Breakdown (`#creditTokenPie`, rendered as a bar chart despite the id, height 250)**: title "Token Breakdown" + info popup: "Cache token breakdown (cache read / cache write) is only available for harnesses that report it natively, such as Claude Code and Copilot CLI. VS Code Copilot chat sessions report a single aggregated input token count and do not break out cached vs. uncached tokens — this is a limitation of the upstream data format, not a bug." When `totalCacheReadTokens + totalCacheWriteTokens > 0`: bars `Input (uncached)` (`max(0, input - cacheRead - cacheWrite)`), `Cache Read`, `Cache Write`, `Output`. Otherwise bars `Input`, `Output`. Colors palette; no legend; tooltip "`{label}: {formatNum(raw)}`"; y ticks `formatNum`.

**Model Token Breakdown table** (`#creditModelTable`)
Visible rows: `costByModel` entries with `countedRequests > 0 || partialRequests > 0`, sorted by `inputTokens + outputTokens` descending. Hidden entries count noted below table.

| Column | Content / format |
|---|---|
| Model | Normalized model name (deduped via `normalizeModel`: strips `copilot/`, `github.copilot-chat/`, `github/`, `-thought`, `-preview`, `-latest`, normalizes Claude versions/dates/effort suffixes). |
| Source | One `.harness-badge` per harness in `info.harnesses` (sorted), colored via harness color, tooltip = harness name. |
| Requests | `formatNum(info.requests)` — all requests for this model incl. pending/no-data/partial. |
| Input Tokens | `formatNum(info.inputTokens)` — complete requests only (uncached + cached). |
| Cached | Column present only when at least one visible model has `cacheReadTokens + cacheWriteTokens > 0`; header tooltip "Cached input tokens (read + write)."; cell = `formatNum(read + write)` or em-dash badge if 0. |
| Output Tokens | `formatNum(info.outputTokens)` — complete output plus partial output tokens. |
| Data | Status tag: if `finalizableRequests === 0 && requests > 0` → `N/A` badge (title "No finalizable requests for this model — all are pending or from a source that doesn't record tokens."); else if `missingPct > 0` → `missing {pct}%` badge (title "{pct}% of finalizable requests for this model have no token data"); else `✓`. Followed by optional badges: `+{N} partial` (title "{N} output-only requests (input not captured) — output tokens shown but credits cannot be billed."), `+{N} pending` (title "{N} requests in active/aborted sessions (excluded from missing %)"), `+{N} no-data` (title "{N} requests where the harness/source did not record token data (excluded from missing %)"). |

Footer (if hidden models): "`{N}` model(s) hidden (no token data)" with title "Models hidden because every request is pending or from a source that doesn't record token data — there's nothing to display in the cost columns."

**Top Requests by Token Usage table** (`#topRequestsTable`)
Backend sorts all requests by `inputTokens + outputTokens` descending and keeps the top 10 (`topRequests.splice(10)`).

| Column | Content / format |
|---|---|
| Date | `new Date(timestamp).toLocaleDateString()` (browser locale default). |
| Workspace | `req.workspace`, or `unknown` badge when empty. |
| Source | Harness badge (colored, title = harness) or blank when empty. |
| Model | Normalized model name. |
| Total Tokens | If status `complete`: `formatNum(inputTokens + outputTokens)`; if `aggregationKind === 'session-aggregated'`: prefixed `~` inside `.aggregated-badge` with title "Estimated share of session-level totals reported by the harness — exact per-request input is not available." Status otherwise renders a `.missing-badge`: `pending` (title "Token data not yet finalized."), `no-data` (title "Source structurally does not record token counts."), `partial` (title "Only output captured — total incomplete."), `missing` (title "No native token count."). |
| Prompt | Clickable `.prompt-preview-trigger` text = `preview.slice(0, 50) + "…"` (preview = first 80 chars of message text); opens Full Prompt modal with full prompt text. |

Footer shown only if any row is session-aggregated: `~value` badge + "= derived share of session-level totals (per-request data not reported by harness)."

### Token usage metric definitions (server)
- Request billing classification (`RequestBilling.status`):
  - `complete`: both input and output token counts known (per-request, or session-aggregated share from session shutdown `modelUsage`).
  - `partial`: output tokens captured but input not (e.g. VS Code top-level `completionTokens` without prompt tokens).
  - `pending`: request in active/aborted session (or `endState` pending/errored), or session-aggregated harness (GitHub Copilot CLI, GitHub Copilot App, Codex) active session without shutdown totals.
  - `no-data`: finalized request where harness/source structurally records no token data (Xcode, some VS Code requests).
  - `missing`: no token data and not otherwise excused.
- `finalizableRequests = totalRequests - pendingRequests - noDataRequests`.
- `missingPct = round(missing / denominator * 100)` where `denominator = totalRequests - pendingRequests - noDataRequests`, `missing = denominator - counted - partial`; returns 0 when denominator ≤ 0.
- Session-level attribution (`attributeSessionLevel`): for each model in the session, requests are weighted by `completionTokens` (fallback equal share when total weight 0); tokens split by share across input/output/cache read/cache write; status `complete`, kind `session-aggregated`. Models absent from shutdown totals fall back to per-request attribution.
- Model entries accumulate: `complete` adds input/output/cache/credits; `partial` adds `partialOutput` to output tokens; pending/no-data/missing incremented separately. Partial and pending requests contribute series points only when partial (total tokens = partial output); missing/pending contribute none.
- `avgCreditsPerRequest`, `avgCreditsPerDay`, `totalCredits`, `credits` per model are returned by the analyzer but **not rendered** on the page (older tests reference "Total AI Credits" only when flag is toggled on; UI has no credits card).

## Interactions

### Page load
- **Trigger:** Navigate to `output` from sidebar (or re-render due to workspace/harness filter change).
- **Behavior:** Renders heading, range bar, tabs; initializes generation counter; shows loading spinner in `#output-tab-content`; calls `renderActiveTab()` for the persisted `activeTab` (forced to `production` if flag false). Production calls `getCodeProduction(buildRangeFilter())`; Token Usage calls `getAiCredits(buildRangeFilter())`. On response (only if generation matches current render and target is still connected), renders markup and builds all charts; wires tab handlers. Then attaches viewport-aware badge popup positioning, range-bar click handler, and main tab click handler.
- **Success:** Charts, stats, and tables render; range bar reflects active/disabled states.
- **Failure:** If the initial request rejects (e.g. RPC error payload `{error}`), the awaited `renderOutput` promise rejects and the page error boundary shows "⚠️ Failed to render Output" + message + reload hint. Errors from stale/superseded renders are ignored and logged as a warning. (Range/tab click handlers start `void renderActiveTab()` without a catch, so a current-mount failure after initial load is an unhandled rejection with the spinner remaining — observed in code; only the initial load is awaited by the boundary.) If the canvas is missing, `createChart` warns and returns null.

### Change time range
- **Trigger:** Click an enabled range button.
- **Behavior:** Sets `activeRangeDays`, refreshes range bar active class, calls `renderActiveTab()` (spinner replaces tab content; single RPC with new `fromDate`). Disabled buttons are ignored (`disabled` attribute and `isRangeDisabled` re-check).
- **Success:** Only the latest request's response renders; stat cards/chart titles/aggregation update (e.g. 180 days switches to weekly, All time to monthly).
- **Failure:** The e2e test "a current RPC error remains visible" verifies the error message appears when the current mount's initial request fails (error boundary). A failure on a range click after initial load becomes an unhandled rejection with the spinner left in place (observed in click handler). Older responses/errors arriving after the newer one are ignored (verified by `tests/e2e/output-races.spec.ts`: "a late range response cannot overwrite newer output", "a stale RPC error cannot overwrite a newer Output mount", "a current RPC error remains visible", "a stale RPC error cannot overwrite a different page").

### Switch main tab (Code Output ↔ Token Usage)
- **Trigger:** Click a tab button in `#output-tabs`.
- **Behavior:** Active class updates; if flag false and tab is `token-usage` returns; otherwise sets `activeTab`, snaps range to longest enabled if current range disabled for the new tab, refreshes range bar (disabled states/tooltip), re-renders active tab with spinner.
- **Success:** Tab content reloads; on Token Usage, disabled ranges (nominal start before `2026-04-01`) are greyed and active selection snapped.
- **Failure:** As noted above, a failure from a tab-click render is an unhandled rejection (spinner remains; no boundary UI) because the click handler does not await/catch it (observed). With flag false the Token Usage button does not exist in the DOM; its RPCs also return `{ error: 'Token reporting is temporarily disabled' }`.

### Switch Code Output sub-tabs (gross / net)
- **Trigger:** Click any `.chart-tab[data-prod-tab]` or `.chart-tab[data-net-tab]`.
- **Behavior:** Toggles active class within its group and shows the matching panel; no RPC or chart rebuild.
- **Success:** Corresponding chart becomes visible.
- **Failure:** None (DOM-only).

### Open Full Prompt modal
- **Trigger:** Click a prompt cell in Top Requests table.
- **Behavior:** Removes any existing popup, creates overlay + popup in `document.body` with header "Full Prompt", close `×`, body = `fullPrompt`; adds Escape key listener; overlay click closes only when clicking backdrop.
- **Success:** Modal displays full prompt; closes via ×, backdrop, or Escape.
- **Failure:** None evidenced.

### Navigate away / return / change sidebar filter while loading
- **Trigger:** Click another page, change Workspace/Harness filter, or receive duplicate `dataReady`.
- **Behavior:** Each render increments `renderGeneration`; `isCurrentRender(gen)` requires both matching generation and `target.isConnected`. Stale responses (success or error) are discarded; a pending duplicate `dataReady` does not restart a load (`output-races.spec.ts`). Returning to Output or changing harness re-renders with fresh handlers on the new mount.
- **Success:** Destination page remains intact; no duplicate range handlers; late result/error cannot overwrite another page.
- **Failure:** Stale error is logged via `console.warn` only.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getCodeProduction` → `ProductionAnalyzer.getCodeProduction` | Code Output tab render, range change | Flat `DateFilter` (`fromDate`, `workspaceId`, `harness`; `toDate` accepted by validator) | `CodeProductionData` | Always available (not flag-gated). Requires request timestamps; filters all turns (not human-turn filtered). Uses `editLocIndex` to prefer exact added/removed over AI code-block `loc`. Fills missing days between first and last (anchored to `fromDate`). |
| `getAiCredits` → `ConsumptionAnalyzer.getAiCredits` | Token Usage tab render, range change | Flat `DateFilter` | `AiCreditData` (client interface `AiCreditRpcData`) | **Flag-gated**: returns `{ error: 'Token reporting is temporarily disabled' }` while `FF_TOKEN_REPORTING_ENABLED = false` (`panel-rpc.ts`). |
| `getConsumption` (related, not called by Output page) | — | `DateFilter` | `ConsumptionData` | Flag-gated in `panel-rpc.ts`; used by other/legacy surfaces. |
| `getBurndown`, `getAiCreditBurndown`, `getTokenCoverage` (related) | Burndown/coverage | see Burndown page | — | Still gated by the same flag; `getTokenCoverage` also returns the disabled error. |

Feature flag: `FF_TOKEN_REPORTING_ENABLED` (`src/core/constants.ts`, currently `false`) hides the Token Usage tab, forces persisted token tab to Code Output, and disables token-related RPCs. `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'` drives disabled range logic on Token Usage.

## Page Relationships
- **From:** Sidebar "Output" link under Measure. Also referenced by dashboard/sidebar output badge (shows AI LoC) and `docs/content/measure/output.md`.
- **To:** No outbound page links inside the page (tabs stay on page). Sidebar navigation remains available.
- **Data coupling:** Global `currentFilter` (workspace/harness) is sent with every `getCodeProduction`/`getAiCredits` call and also refreshes all sidebar badges (Output badge = `getCodeProduction.summary.totalAiLoc`). `activeRangeDays` and `activeTab` are module-level and survive filter changes and page navigation for the webview lifetime. Code Output's AI LoC uses the same exact-edit-or-block definition as Dashboard `AI LoC`, Patterns project `estimatedLoc`, and Timeline request LoC (`getRequestLoc`).

## Business Rules and Edge Cases
- **Net vs gross LoC:** Gross (`AI-Generated LoC`) counts added lines; net (`Net AI LoC`) subtracts removed lines. Removed lines only exist for requests with exact VS Code edit telemetry; code-block-only requests (e.g. many CLI harnesses when no edit timeline data) contribute gross but no removals, so net equals gross for them. Negative net values are possible when removals exceed additions. `totalAiLoc` excludes requests that have edit telemetry from the block pass to avoid double counting.
- **Aggregation ranges:** 7/28/90 days → daily buckets; 180 days → weekly (ISO week); All time (0) → monthly (`YYYY-MM`). Token Usage's main chart uses daily only for 1–28 days and weekly for everything else (including 90 days and All time), while Token by Workspace/Harness follow `aggregationLevel` (90 days daily, 180 weekly, All time monthly).
- **Token coverage semantics:** pending (active/aborted sessions) and no-data (structurally untracked sources) are excluded from the missing % denominator; partial counts toward coverage numerator but is flagged separately. `missingPct` is computed on finalizable requests only; when finalizable is 0 the UI shows "N/A" per model / "no finalizable requests" overall.
- **Session-aggregated data:** Harnesses GitHub Copilot CLI, GitHub Copilot App and Codex report session-level `modelUsage`; values are allocated to requests by output-token weight (equal fallback) and marked with `~` in Top Requests. If an active/aborted session of those harnesses has no shutdown totals, its requests are classified `pending` (placeholder per-request output ignored until finalization).
- **Privacy/scrubbing:** Approx notice clarifies data is local-only and cannot see other devices/cloud agents/unread harnesses. Full prompts from local session logs are shown in the Full Prompt modal; RPC transport is local webview↔host only.
- **Header/query safety:** Range starts use local `new Date()` minus N days converted with `toISOString().slice(0,10)` (UTC date string), so in timezones behind UTC the start date may be one day later/earlier relative to local date.
- **Empty data:** Code Output shows zero cards and blank charts rather than an empty message. Token Usage empty state requires `totalRequests > 0 && countedRequests === 0`.
- **Flag off (current default):** Token Usage tab is not rendered; persisted token tab resets to Code Output; all token RPCs return disabled error; docs note "A Token Usage tab exists but is temporarily hidden while we verify that reported numbers align with GitHub's billing data."
- **Docs vs code discrepancy:** `docs/content/measure/output.md` describes the Code Output chart and breakdowns (matches gross by model under the "Code Output" tab, with workspace/harness tabs and language/workspace bars; docs group them as "by language, by workspace, by model, and by harness" without listing tabs). Docs mention `Net AI LoC` can be negative (matches). Docs do not describe any of the hidden Token Usage tab contents beyond the note; all token tab details above come from code.
- **Race safety:** Superseded renders/responses are ignored; leaving Output while loading preserves the destination page; errors from the current mount are visible.

## Recreation Checklist
- [ ] Route key `output`, heading "Output", sidebar label "Output" with AI LoC badge.
- [ ] Module-level persisted `activeRangeDays` (default 0) and `activeTab` (default `production`), reset token tab if flag off.
- [ ] Range bar options 7/28/90/180/0 with labels "Last 7 days", "Last 4 weeks", "Last 3 months", "Last 6 months", "All time"; fromDate-only filter; token-tab clamping to `2026-04-01`; disabled buttons + tooltip; snap-to-longest-enabled on tab switch.
- [ ] Code Output stat cards "AI-Generated LoC" and "Net AI LoC" with `formatNum`.
- [ ] Gross chart tabs (Code Output / Output by Workspace / Output by Harness) and net tabs (Net Code Output / Net by Model / Net by Workspace / Net by Harness); aggregation level daily/weekly/monthly; top-N + Other caps (model 8 gross & 8 net; workspace 15 both; harness all gross, 12 net); colors and legends; info popups.
- [ ] Net total diverging added/removed bars + net line; per-dimension net stacked charts.
- [ ] By Language and By Workspace horizontal bar charts.
- [ ] Hide Token Usage tab and block token RPCs when `FF_TOKEN_REPORTING_ENABLED` is false.
- [ ] When flag enabled: approximation notice; empty-state variants; three token stat cards; coverage note + missing/partial/pending/no-data popups with viewport clamping; three token chart tabs with exact title/granularity logic; Token Breakdown bar (not pie) with cache split; Model Token Breakdown table with conditional Cached column, Source badges, Data status tags, hidden-model footer; Top Requests table with exact status badges, `~` session-aggregated marker, footer, and Full Prompt modal (×/backdrop/Escape).
- [ ] Race protection: generation counter + connected check; ignore stale responses/errors; preserve other pages when navigating away mid-load; no duplicate handlers on remount.
- [ ] Error boundary fallback for current RPC failures.
