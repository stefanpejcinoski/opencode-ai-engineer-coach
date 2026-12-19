# 05. Burndown

> **Section:** Measure
> **Route key:** `burndown`
> **Source files:** `src/webview/page-burndown.ts`, `src/webview/dashboard-shell.ts`, `src/webview/app.ts`, `src/webview/panel-rpc.ts`, `src/webview/panel.ts`, `src/core/analyzer-consumption.ts`, `src/core/constants.ts`, `src/core/helpers.ts`, `src/core/types/analytics-types.ts`, `src/core/types/rpc-types.ts`, `src/core/types/session-types.ts`
> **Host availability:** Currently **disabled everywhere** (`FF_TOKEN_REPORTING_ENABLED = false`): the nav item is not rendered and the route redirects to `dashboard`. Intended UI is documented below from code and docs for when the flag is `true`; it would run in both VS Code panel and Copilot canvas host (pure RPC + webview state), with budget persistence stubbed in canvas.

## Overview
Burndown is intended to track monthly AI token consumption against a user-defined monthly token budget, with a per-model budget editor and a month-by-month burndown chart. **In the current build the feature is gated off by `FF_TOKEN_REPORTING_ENABLED = false`.** With the flag off:
- The sidebar does not render the Burndown link (`dashboard-shell.ts` wraps it in a flag check), and `app.ts` also removes `[data-page="burndown"]`'s parent element on load as a belt-and-braces guard.
- `normalizePageForFeatureFlags('burndown')` returns `dashboard`, so navigation/hash/direct render requests redirect to the Dashboard.
- If `renderBurndown()` is invoked directly anyway, it renders only the heading "Burndown" and a `.feature-gated-notice` card: heading **"Burndown is temporarily disabled"**, body "This feature has been disabled temporarily until we are able to verify that the reporting is aligned with what is reported by GitHub. It will be re-enabled once the billing system is active and numbers can be validated."
- Token-related RPCs in `panel-rpc.ts` return `{ error: 'Token reporting is temporarily disabled' }`: `getConsumption`, `getBurndown`, `getAiCredits`, `getAiCreditBurndown`, `getTokenCoverage`.
- Budget persistence RPCs `saveModelBudgets` / `loadModelBudgets` are **not** flag-gated (handled in `panel.ts` before the data-ready check), but the page does not reach them while the flag is false.

The rest of this document specifies the **intended UI when the flag is `true`** (code in `page-burndown.ts` + `getAiCreditBurndown` in `analyzer-consumption.ts`), and flags where docs and code disagree.

## Layout and Regions

```
+-------------------------------------------------------------------------------------------+
| Burndown                                                                                  |
| +------------------+  +------------------+                                                |
| | Burndown Chart   |  | Token Budget     |   <- #burndown-tabs .tab-bar                   |
| +------------------+  +------------------+                                                |
|                                                                                           |
| TAB: Burndown Chart                                                                       |
| [Approximation only. This shows token consumption across all harnesses ...]              |
|  [<-]  December 2026  [->]     Model filter: [All Models v]                               |
|  +-------------------------------------------------------------------------------------+  |
|  | line chart (height 350): cumulative per model (top 10 + Other), Projected dashed,   |  |
|  | Budget solid/dashed, per-model budget dashed annotations                            |  |
|  +-------------------------------------------------------------------------------------+  |
|  Status box: Status | Consumed | Projected | per-model budget pills | ExtraInfo | rec.   |
|                                                                                           |
| TAB: Token Budget                                                                         |
| +-----------------------------+  +-----------------------------+                          |
| | Total Monthly Budget        |  | Models with Budget          |                          |
| | 12.0K tokens                |  | 2 / 8                       |                          |
| +-----------------------------+  +-----------------------------+                          |
| [Auto-fill (+20% of peak)] [Clear all] [Apply to Burndown ->]                             |
| Hint: Models are auto-discovered from your usage history...                               |
| Table: Model | Peak Usage | Monthly Budget (tokens) [number inputs]                       |
+-------------------------------------------------------------------------------------------+
```

### Regions
1. **Heading** `<h1>Burndown</h1>`.
2. **Tab bar** `#burndown-tabs`: `Burndown Chart` (`data-tab="chart"`), `Token Budget` (`data-tab="budget"`). Persisted module-level `activeBurndownTab` default `'chart'`.
3. **Tab content** `#burndown-tab-content`, re-rendered on tab switch.
4. Burndown Chart tab: approximation notice, controls (month navigation + model filter), `#burndownChart` canvas (height 350), `#burndownStatus` status box.
5. Token Budget tab: header stat grid, action buttons row, hint paragraph, budget table `#budgetTable`.

### Module-level state (persists across page navigation/filters for the webview lifetime)
- `selectedYear`, `selectedMonth`: initialized to current date at module load (1-based month).
- `activeBurndownTab`: `'chart' | 'budget'`, default `'chart'`.
- `modelBudgets: Record<string, number>`: initialized from webview state `modelBudgets` (fast restore across tab switches), then merged from persistent disk/globalState via `loadModelBudgets` on first render.
- `diskBudgetsLoaded`: prevents repeated disk loads per webview session.
- `selectedBurndownModel`: `'all'` or model name, default `'all'`.

## Controls and Fields

### Burndown Chart tab
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Previous month button `#prevMonth` | Button `←`, `title="Previous month"` | — | Unbounded past navigation | Decrements month (wraps year), updates label, enables/disables Next, re-fetches and re-renders chart. |
| Month label `#monthLabel` | Text | Current month | Localized long month + year via `toLocaleString('default', { month: 'long', year: 'numeric' })` | Reflects `selectedYear`/`selectedMonth`. |
| Next month button `#nextMonth` | Button `→`, `title="Next month"` | `disabled` when selected month is current month | Cannot navigate into the future | Disabled state recomputed by `isCurrentMonth()`. |
| Model filter `#modelFilter` | `<select>` | "All Models" (`all`) | "All Models" + one option per model present in `bd.byModel`, sorted by cumulative tokens at `dayOfMonth` descending | Re-fetches? No — changing selection re-renders the chart from the **last fetched** `bd` via `renderBurndownChart()` (which does fetch again from the server). Previous selection restored if still present; otherwise resets to `all`. |
| Budget chart legend | Chart.js legend top | — | Filters out datasets whose label ends with `" budget"` | Per-model budget annotation lines are hidden from legend but drawn on chart. |
| Status box `#burndownStatus` | Dynamic card `.burndown-info` with status class | — | classes `status-good`, `status-warn`, `status-bad`, `status-nodata` | Shows model status or all-model status; see Data Displayed. |

Request payload built on each chart render:
`config = { sku: 'pro', month: 'YYYY-MM' }`, plus `modelBudgets` = only entries with value > 0 (omitted if none). Filter = `{ ...currentFilter, workspaceId: undefined }` — **workspace filter is explicitly removed** for burndown; harness filter is kept. Client calls `getAiCreditBurndown({ config, filter })`.

### Token Budget tab
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Stat card "Total Monthly Budget" | Read-only stat | `0` | Sum of all `modelBudgets` values | Formatted `formatNum(totalBudget) + ' tokens'`; updated inline on input. |
| Stat card "Models with Budget" | Read-only stat | `0 / 0` | `${configuredCount} / ${sortedModels.length}` where configured = values > 0 | Updated inline on input. |
| "Auto-fill (+20% of peak)" (`.budget-autofill-btn`) | Button | — | Sets each discovered model's budget to `Math.ceil(peak * 1.2)` (overwrites existing values) | Saves (webview state + `saveModelBudgets` RPC) and re-renders budget tab. |
| "Clear all" (`.budget-clear-btn`) | Button | — | Sets every key in `modelBudgets` to 0 | Saves and re-renders. |
| "Apply to Burndown →" | Button | — | — | Switches to Burndown Chart tab, re-renders tabs, and re-fetches the chart with the new budgets. |
| Table `#budgetTable` (`.data-table.budget-table`) | Table | — | Columns: **Model**, **Peak Usage**, **Monthly Budget (tokens)** | Rows sorted by peak usage desc, then model name alphabetically (`localeCompare`). Rows with budget > 0 get `.budget-row-active`. |
| Monthly Budget input `.budget-input` | `<input type="number" min="0">` | empty (`placeholder="—"`) when 0 | `data-model` attribute; any number; ≤0 or invalid treated as 0 | On `input`: updates `modelBudgets[model]`, saves to webview state and posts `saveModelBudgets` with **only values > 0** (best-effort, errors swallowed), updates the two stat card texts in place, and toggles row active class. |
| Peak Usage cell | Text + bar | — | `formatNum(peak)`; usage bar only if budget > 0 | Bar width = `min(100, round(peak / budget * 100))`%; color red (`--accent-red`) if ≥90%, orange if ≥70%, else green. Peak = highest monthly token total (input+output) per model across the last 4 months (current + previous 3), computed from `getAiCredits` per month with `Math.ceil(inputTokens + outputTokens)`. |

Hint text: "Models are auto-discovered from your usage history. **Peak usage** shows the highest monthly consumption across the last 4 months. Use **Auto-fill** to set budgets at peak + 20% buffer."

### Disabled view (current build)
| Control | Behavior |
|---|---|
| None (static notice only) | Heading "Burndown" + `.feature-gated-notice` with h2 "Burndown is temporarily disabled" and explanatory paragraph. No tabs, no RPCs, no budget loading. |

## Data Displayed (intended UI, flag = true)

### Approximation notice
Same wording as the Token Usage tab minus the code-completions sentence:
"**Approximation only.** This shows token consumption across all harnesses and may not be fully accurate. It cannot reflect activity on other devices, cloud-hosted agents, or harnesses this extension doesn't ingest. Use it as a workflow optimization signal, not as a billing reference."

### Burndown chart (`#burndownChart`, line, height 350)
- **Labels**: day numbers `"1"` … `"daysInMonth"` (`dailyConsumption.labels`).
- **All Models view (stacked)**:
  - Top 10 models by cumulative tokens at `dayOfMonth` descending: each series is cumulative tokens (`byModel[model].cumulative`) truncated to `null` for days after `dayOfMonth` (`spanGaps: false`), filled area with alpha `30`, stacked `models`, palette of 10 colors (`#58a6ff`, `#3fb950`, `#bc8cff`, `#d29922`, `#f97316`, `#06b6d4`, `#ec4899`, `#8b5cf6`, `#14b8a6`, `#f43f5e`).
  - `Other (N)` (if >10 models): sum of remaining models' cumulative arrays, muted color, same truncation/stack.
  - `Projected` dashed line (yellow, `[5,5]`), all days, `projectedLine` = `round(dailyRate * (i+1))` where `dailyRate = consumed / dayOfMonth`.
  - `Budget` line (red, `[10,5]`) at flat `bd.budgetLine` (constant total budget across all days) shown only if `bd.budget > 0`. **Docs say the chart "draws an ideal-pace line from your full monthly budget to zero"; code draws a flat horizontal budget ceiling line at the budget value and an upward projected consumption line.**
  - Per-model budget dashed annotations (one per top-10 model with `entry.budget > 0`): flat line at `entry.budget`, label `"{model} budget"`, model's series color, `[4,4]`; hidden from legend.
  - Y-axis beginAtZero, stacked (`!isSingleModel`), ticks `formatNum`; x-axis max 31 ticks; tooltip `"{dataset.label}: {formatNum(raw)} tokens"` (empty when raw null); legend top.
- **Single model view** (selected model !== `all` and exists in `byModel`):
  - Model cumulative line (filled, truncated after `dayOfMonth`).
  - `Projected` dashed line from model's own daily rate (`modelConsumed / dayOfMonth` × day index).
  - `Budget` line at flat `entry.budget` only if > 0.
  - Y-axis not stacked, beginAtZero.

### Status box — all models view
- Status class: `status-good` for `on-track`, `status-warn` for `warning`, `status-bad` otherwise (`will-exceed`, `no-data`, `pending-only` handled in separate no-data branch).
- Main line: `Status: {bd.status} | Consumed: {formatNum(round(consumed))} tokens[ / {formatNum(budget)}][ lower bound if missingPct > 0] | Projected: {formatNum(round(projected))} tokens`.
- Per-model budget pills (models with `budget > 0`, sorted by cumulative at `dayOfMonth` desc): text `"{model}: {pct}%"`; class `status-bad` if pct ≥ 100, `status-warn` if projected > budget, else `status-good`; hover title `"{model}: {used} / {budget} ({pct}%) | safe: {safeDailyBudget}/day"`. `pct = round(used / budget * 100)`.
- `ExtraInfo` paragraph:
  - `Days to exhaustion: {daysUntilExhaustion} | ` when not null.
  - `Safe daily budget: {formatNum(round(safeDailyBudget))} tokens/day |`.
  - `Projected overage: {formatNum(round(projectedOverage))} tokens |` when > 0.
  - Badges: `missing {missingPct}%` (when finalizable > 0 && missingPct > 0; title "`{trulyMissing}` of `{finalizable}` finalizable requests have no token data and were not counted." where `trulyMissing = finalizableRequests - countedRequests - partialRequests`); `+{partial} partial` (title "`{n}` output-only requests in this period (excluded from missing %)"); `+{pending} pending` (title "`{n}` requests in active/aborted sessions (excluded from missing %)"); `+{noData} no-data` (title "`{n}` requests where the harness/source did not record token data (excluded from missing %)").
- Recommendation sentence from server (see Business Rules).

### Status box — single model view
- Per-model computed values: `used = entry.cumulative[dayOfMonth-1] || 0`; `dailyRate = used / dayOfMonth`; `projected = round(dailyRate * daysInMonth)`; `budget = entry.budget`; `remaining = budget > 0 ? budget - used : 0`; `safeDailyBudget = budget > 0 && daysInMonth > dayOfMonth ? round(remaining / (daysInMonth - dayOfMonth)) : 0`; `daysToExhaustion = budget > 0 && dailyRate > 0 ? round(remaining / dailyRate) : null`; `overage = budget > 0 ? max(0, projected - budget) : 0`; `pct = budget > 0 ? round(used / budget * 100) : 0`.
- Model status: `no-budget` when budget = 0; `will-exceed` when `pct >= 100`; `warning` when `projected > budget`; else `on-track`. Classes: on-track `status-good`, warning `status-warn`, no-budget `status-nodata`, will-exceed `status-bad`.
- Line 1: `{model} | Status: {modelStatus} | Consumed: {formatNum(round(used))} tokens[ / {formatNum(budget)}][ (pct%)][ lower bound if missingPct > 0] | Projected: {formatNum(projected)} tokens`.
- Line 2 (only when budget > 0): `[Days to exhaustion: N | ]Safe daily budget: {formatNum(safeDailyBudget)} tokens/day[ | Projected overage: N tokens]`.

### Status box — `no-data` / `pending-only`
- Renders `.burndown-info.status-nodata` with line: `Status: {bd.status} — {pending-only ? 'all requests in this period are still pending.' : 'no native token data available for this period.'}` followed by `ExtraInfo` and recommendation. (Lowercase status text in this branch.)

### Empty/loading states
- Chart tab fetches on render; there is no spinner in the settings box (chart remains until replaced; `destroyChartById('burndownChart')` before rebuilding).
- If monthly data is empty (no requests), server returns `status: 'no-data'`, recommendation "No requests in this period.", zero arrays; chart shows flat zero lines with budget/projected; status box shows no-data message.
- Budget tab first render shows `<div class="budget-loading">Loading models…</div>` while fetching 4 months of `getAiCredits`; failures per month are ignored. If no models discovered and no saved budgets, the table has zero rows; stat cards show `0 tokens` and `0 / 0`.
- Model budgets merged from disk: saved entries with value > 0 are applied only if not already set to > 0 in memory (in-memory/session edits win); webview state is updated with merged result. Load failure silently ignored.

### Budget persistence format
- Webview state key: `modelBudgets` stored via `vscode.setState({ ...state, modelBudgets })` with only values > 0.
- Disk persistence: RPC `saveModelBudgets` with `{ budgets: Record<string, number> }` (only > 0 entries) → `DashboardPanel.handleBudgetMessage` writes to VS Code `globalState` key `'modelBudgets'` (returns `{ok:true}` or error `'Failed to save budgets'`). RPC `loadModelBudgets` returns the stored record (default `{}`). Both are handled before the data-readiness gate, so they work even while analytics are loading. In the canvas host they are stubs: `loadModelBudgets → {}`, `saveModelBudgets → { ok: true }` (no persistence).

## Interactions

### Page load (flag = false, current build)
- **Trigger:** Attempt to navigate to `burndown` (link is absent from sidebar; `navigateTo` normalizes `burndown` → `dashboard`).
- **Behavior:** Redirect to Dashboard. No RPCs issued. If `renderBurndown` is called directly, it renders the "Burndown is temporarily disabled" notice.
- **Success:** User lands on Dashboard; no error.
- **Failure:** None (feature hidden).

### Page load (flag = true, intended)
- **Trigger:** Click sidebar "Burndown".
- **Behavior:** Renders heading + tab bar; starts `loadModelBudgetsFromDisk()` (silent); `renderTabs()` renders persisted tab and, for chart tab, calls `renderBurndownChart()` which fetches `getAiCreditBurndown({config:{sku:'pro', month}, filter:{...currentFilter, workspaceId: undefined}})`.
- **Success:** Month controls, populated model filter, chart, and status box render; budgets from disk applied for subsequent requests.
- **Failure:** Chart fetch is launched via `void renderBurndownChart()` with no try/catch, so an RPC rejection becomes an unhandled promise rejection and the chart/status simply do not render (no dedicated error UI is defined in the page) — observed in code. Budget disk-load failure is silent.

### Navigate months (flag = true)
- **Trigger:** Click `←` or enabled `→`.
- **Behavior:** Adjusts `selectedMonth`/`selectedYear` (wrapping), updates `#monthLabel`, disables Next when back on current month, re-fetches and re-renders chart + status. For past months server sets `dayOfMonth = daysInMonth`, so projected equals consumed and arrays are not truncated.
- **Success:** Chart/status reflect selected month; month filter keeps previously selected model if present, else resets to All Models.
- **Failure:** Same as page load — fetch rejection is an unhandled promise rejection with no in-page error state (observed).

### Filter chart by model (flag = true)
- **Trigger:** Choose a model in `#modelFilter`.
- **Behavior:** Sets `selectedBurndownModel`, calls `renderBurndownChart()` (re-fetches from server with same config/filter).
- **Success:** Single-model line chart + model-specific status (no-budget/will-exceed/warning/on-track) render; dropdown options rebuilt sorted by cumulative at dayOfMonth desc.
- **Failure:** Fetch rejection as above (unhandled, no in-page error state); unknown previous model resets to All Models.

### Open Token Budget tab (flag = true)
- **Trigger:** Click "Token Budget" tab or "Apply to Burndown →" from budget tab switching back to chart.
- **Behavior:** First budget render shows "Loading models…" and calls `getAiCredits` for current month and previous 3 months (each month `fromDate = YYYY-MM-01`, `toDate = YYYY-MM-last`); computes per-model peak `ceil(inputTokens + outputTokens)`; seeds zero budgets for newly discovered models; re-renders table. Subsequent tab switches reuse cached `discoveredModels` (`modelsLoaded`).
- **Success:** Sorted model table with Peak Usage and budget inputs; stat cards reflect totals.
- **Failure:** Individual month fetch errors ignored (month contributes nothing); if all fail, only models with existing budgets appear.

### Edit budgets / Auto-fill / Clear all (flag = true)
- **Trigger:** Type into a budget input, click Auto-fill, or click Clear all.
- **Behavior:** Updates in-memory `modelBudgets`; writes webview state immediately; fires best-effort `saveModelBudgets` RPC; updates stat cards/row highlight (inputs) or re-renders table (buttons).
- **Success:** Values persist across tab switches (webview state), page navigation, and webview reload/extension restart (globalState). "Apply to Burndown →" sends non-zero budgets in the next `getAiCreditBurndown` request config.
- **Failure:** Save RPC failure is swallowed (best-effort); in-memory/webview-state edits remain for the session.

### Switch tabs (flag = true)
- **Trigger:** Click a tab in `#burndown-tabs`.
- **Behavior:** Updates `activeBurndownTab`, toggles active class, renders selected tab content (chart tab creates approximation notice/controls/canvas/status; budget tab renders budget UI).
- **Success:** Content switches; active tab persists across re-renders.
- **Failure:** Chart fetch rejection as above (unhandled, no in-page error state); budget discovery month errors are individually caught/ignored.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getAiCreditBurndown` → `ConsumptionAnalyzer.getAiCreditBurndown` | Chart render/range/month/model change (flag true only) | `{ config: BurndownConfig { sku, customBudget?, month?, modelBudgets? }, filter?: DateFilter }`; client sends `{config:{sku:'pro', month, modelBudgets?}, filter:{workspaceId: undefined, harness?}}` | `AiCreditBurndownData` | **Flag-gated**: returns `{ error: 'Token reporting is temporarily disabled' }` while flag false. Workspace filter stripped by client; harness filter forwarded. Request validator (`validateBurndownConfig`) keeps `sku` string (default `'pro'`), `customBudget` number, `month` string, `modelBudgets` positive-number entries only. |
| `getAiCredits` → `ConsumptionAnalyzer.getAiCredits` | Budget tab model discovery (4 monthly calls) (flag true only) | `{ fromDate: 'YYYY-MM-01', toDate: 'YYYY-MM-DD' }` | `AiCreditData.costByModel` | Flag-gated. Uses `inputTokens + outputTokens` per model (complete counts + partial output) for peak. |
| `saveModelBudgets` (extension, `panel.ts`) | Budget input/auto-fill/clear | `{ budgets: Record<string, number> }` (only >0) | `{ ok: boolean }` or `{ error: 'Failed to save budgets' }` | **Not flag-gated**; handled before data-ready check; persists to VS Code `globalState` key `modelBudgets`. Canvas stub returns `{ok:true}` without persistence. |
| `loadModelBudgets` (extension, `panel.ts`) | First page render (flag true) | `{}` | `Record<string, number>` | **Not flag-gated**; returns globalState record or `{}`. Canvas stub returns `{}`. |
| `getBurndown` (legacy, not called by page) | — | `{ config, filter }` | `BurndownData` | Flag-gated. Still implemented (`getBurndown` uses `SKU_BUDGETS` premium-request budgets: pro 300, pro-plus 1500, business 300, enterprise 1000) but the page uses `getAiCreditBurndown` instead. |
| `getConsumption` (legacy, not called by page) | — | `DateFilter` | `ConsumptionData` | Flag-gated. |
| `getTokenCoverage` (not called by page) | — | `DateFilter` | `TokenCoverageData` | Flag-gated. |

Feature flags: `FF_TOKEN_REPORTING_ENABLED = false` (`src/core/constants.ts`). Constants comment notes that flipping it back to `true` requires updating skipped e2e tests (`tests/e2e/burndown.spec.ts` and the incomplete `getAiCreditBurndown` mock in `tests/e2e/harness.html`), whose assertions still reference the old `getBurndown` mock values (budget 1500 / consumed 248 / projected 2480 instead of budget 300 / consumed 42.5 / projected 425) and whose mock lacks `byModel`, `missingPct`, counts, `coverageByDay`, etc.

## Page Relationships
- **From:** Sidebar "Burndown" link under Measure **only when flag true**; no links to it elsewhere (Dashboard info banner only mentions Burndown is hidden). Route hash/direct page request normalizes to `dashboard` when flag false.
- **To:** No outbound links; tabs stay on-page.
- **Data coupling:** Uses global `currentFilter.harness` (workspace stripped); shares budget storage (`modelBudgets` globalState/webview state) with future sessions; uses the same token-billing computation (`computeBilling`, `computeMissingPct`) as Token Usage/Token Coverage; Shares `getAiCredits` with the Output Token Usage tab (also hidden by the same flag).

## Business Rules and Edge Cases
- **Feature flag behavior is the primary rule today:** with `FF_TOKEN_REPORTING_ENABLED = false`, Burndown is absent from navigation, redirects to Dashboard, renders a disabled notice if forced, and all token/burndown RPCs return `'Token reporting is temporarily disabled'`. The Dashboard shows a banner stating Token Usage & Burndown are temporarily hidden until reported numbers can be verified against GitHub billing data.
- **Budget model (AI credit burndown):** `budget = config.customBudget ?? sum(modelBudgets)`; if no customBudget and no model budgets, budget = 0. Unlike legacy `getBurndown` (SKU premium-request budgets), `getAiCreditBurndown` does not use `SKU_BUDGETS` or `SKU_AI_CREDITS`.
- **Consumption counted:** Only requests with status `complete` contribute tokens to daily consumption and per-model cumulative (`totalInput + output` per request). `partial` requests are counted as `partialRequests` only (not in consumed), `pending` and `no-data` excluded from finalizable denominator. `missingPct` uses `computeMissingPct(totalRequests, counted, partial, pending, noData)` with denominator `totalRequests - pending - noData`.
- **Derived metrics:** `dayOfMonth` = today's date if viewing current month, else `daysInMonth`. `consumed = round(sum daily tokens)`; `dailyRate = consumed / dayOfMonth`; `projected = round(dailyRate * daysInMonth)`; `projectedLine[i] = round(dailyRate * (i+1))`; `budgetLine[i] = budget` (flat). `remaining = budget > 0 ? budget - consumed : 0`; `safeDailyBudget = budget > 0 && daysInMonth > dayOfMonth ? round(remaining / (daysInMonth - dayOfMonth)) : 0`; `daysUntilExhaustion = budget > 0 && dailyRate > 0 ? round(remaining / dailyRate) : null`; `projectedOverage = budget > 0 ? max(0, projected - budget) : 0`.
- **Server status/recommendation logic** (`getAiCreditBurndownRecommendation`):
  - `countedCount === 0`: `no-data` with "No requests in this period." if `totalRequests === 0`; `pending-only` with "All N request(s) in this period are still pending or were aborted before any model output. Token data may yet arrive — check back once sessions finalize." if `pendingCount > 0`; `no-data` with "All N request(s) in this period are from sources that don't record token usage (e.g. Xcode). Token budget tracking is not possible for this slice." if all no-data; else `no-data` "No native token data available for any of the N requests in this period — the harness did not report token counts, so token usage cannot be computed."
  - `consumed > budget`: status `will-exceed`; "Over budget by X tokens. Consider using lighter models or shorter prompts."
  - `projected > budget * 0.9`: status `warning`; "On pace to exceed budget. X tokens remaining, ~Y/day safe. Consider switching to GPT-5 mini or Gemini Flash."
  - Else `on-track`: "Healthy usage. X tokens remaining. Projected Y of Z."
  - If `0 < missingPct < 100`, appends " Note: N% of finalizable requests in this period are missing native token data, so consumed/projected values are a lower bound."
- **Partial-data labelling:** Single-model and all-models status lines append a `lower bound` badge when `missingPct > 0`; chart still shows full budget/projected lines.
- **Bug/edge observed in single-model detail:** `modelStatus` uses `pct >= 100` (consumed ≥ budget) before `projected > budget`; a model can be `warning` when pct < 100 but projected > budget, consistent with all-model pill class logic (`status-warn` when projected > budget).
- **Docs discrepancies:**
  - Docs (`docs/content/measure/burndown.md`) describe credit consumption with SKU monthly budgets ($10 Pro, $39 Pro+, $19 Business, $39 Enterprise) and an "ideal-pace line from your full monthly budget to zero" with actual consumption overlaid. Code instead tracks tokens with per-model budgets (default budget 0) and draws a flat budget ceiling plus cumulative actual/projected consumption lines.
  - Docs say "Past months show the final actual consumption without projection"; code still draws the Projected line for past months (since `dayOfMonth = daysInMonth`, projected equals consumed so the dashed line overlays the cumulative line, but it is still included).
  - Docs say "Use the ◀ / ▶ arrows"; code buttons are `←` / `→` glyphs.
- **Budget storage/privacy:** Budgets are numeric token limits stored locally in VS Code globalState + webview state; no prompts/content leave the machine; canvas mode does not persist budgets.
- **Accessibility:** Native buttons/inputs; month buttons have `title`; canvas charts have no ARIA alternative; status box is text. No keyboard shortcuts specific to this page.

## Recreation Checklist
- [ ] Gate nav item, route normalization, direct-view notice, and token RPCs on `FF_TOKEN_REPORTING_ENABLED` (default `false`), with exact disabled copy and `'Token reporting is temporarily disabled'` error payload.
- [ ] When enabled, render heading, tabs "Burndown Chart" / "Token Budget", persisted active tab.
- [ ] Burndown Chart tab: approximation notice; month nav `←`/month label/`→` (next disabled on current month; past months `dayOfMonth = daysInMonth`); model filter populated from `byModel` sorted by cumulative at `dayOfMonth` desc; `getAiCreditBurndown` request with `config.sku='pro'`, `month`, non-zero `modelBudgets`, filter with `workspaceId` removed.
- [ ] Chart datasets: all-models stacked top 10 cumulative + Other(N), single-model cumulative; Projected dashed line from daily rate; flat Budget line when budget > 0; per-model budget dashed annotations (top 10, legend-filtered); palette/colors; tooltip `"{label}: {formatNum(raw)} tokens"`; y-axis stacked except single model.
- [ ] Status box: all-model status/consumed/projected + per-model budget pills with exact class thresholds; single-model status/no-budget/will-exceed/warning/on-track with consumed/projected/safe daily/days to exhaustion/overage; no-data/pending-only branch; ExtraInfo fields and missing/partial/pending/no-data badges.
- [ ] Budget tab: model discovery via 4 months of `getAiCredits` (peak = ceil(input+output)); loading text "Loading models…"; stat cards "Total Monthly Budget" and "Models with Budget"; buttons "Auto-fill (+20% of peak)", "Clear all", "Apply to Burndown →"; hint copy; table columns Model / Peak Usage (with colored bar thresholds 70/90%) / number input (min 0, placeholder —); inline stat updates and row active highlight.
- [ ] Budget persistence: webview state fast restore + `saveModelBudgets`/`loadModelBudgets` globalState via extension, non-flag-gated, only positive budgets saved, merge rule (don't overwrite in-session positive edits); canvas stubs.
- [ ] Server formulas for budget, consumed, projected, projected line, flat budget line, safe daily budget, days to exhaustion, projected overage, missing %, recommendation/status and partial note.
- [ ] Update skipped e2e tests + harness mock when enabling flag.
