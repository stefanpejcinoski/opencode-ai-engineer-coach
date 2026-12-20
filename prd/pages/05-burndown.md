# 05. Burndown (Output › Burndown tab)

> **Section:** Measure
> **Route key:** None — Burndown is the third tab (`burndown`) of the `output` page; there is no `burndown` sidebar item, route, or `PAGE_DESCRIPTORS` entry.
> **Source files:** `packages/opencode-plugin/gui/page-output.ts` (`burndownTab`, `burndownStatusLabel`, `burndownNoticeTone`, `burndownStatTone`), `gui/app.ts` (`OutputTab`, `saveTokenBudget`, `tokenBudget`), `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/native-visuals.ts` (`chartScale`, `scaleChartValue`), `gui/components.ts`, `gui/data-types.ts` (`TokenBurndownData`), `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts` (`getOutputData`, `getTokenBudget`, `setTokenBudget`, `readSettings`, settings file), `src/core/analyzer-consumption.ts` (`getAiCreditBurndown`, `buildAiCreditBurndownData`, `buildAiCreditBurndownSeries`, `getAiCreditBurndownRecommendation`, `computeBilling`, `computeMissingPct`), `src/core/helpers.ts`, `src/core/constants.ts`, `tests/gui-pages.test.mjs`, `tests/gui-native-visuals.test.ts`, `tests/coach-service.test.ts`, `scripts/qa/coach_clickthrough.py`
> **Host availability:** Native OpenCode Desktop panel and detached window, local RPC only. Current build has the tab fully enabled; the upstream PRD's separate disabled Burndown page (`FF_TOKEN_REPORTING_ENABLED = false`, redirect, gated notice, per-model budget RPCs) is **Deferred/upstream-only**.

## Overview
Burndown tracks estimated AI token consumption in the **current calendar month** against a single local monthly token budget. It is merged into the Output page as the `Burndown` tab alongside `Code Output` and `Token Usage`. All three tabs render from the same `getOutputData` bundle; there is no separate Burndown fetch, route, or page-local controls.

Current behaviour:
- Shows the current month (`YYYY-MM`), budget, consumed tokens, projected month-end tokens, remaining budget, safe daily pace, status/recommendation, budget editor, cumulative/projected/budget line chart, and counted/missing coverage line.
- Budget is one non-negative number (`monthlyTokenBudget`) stored in `~/.ai-engineer-coach/settings.json`.
- Workspace filter is removed server-side for Burndown; global date range is overridden to the target month inside the analyzer. Burndown therefore reflects all workspaces in the current calendar month regardless of header filter.
- No month navigation, model selector, per-model budgets/chart, auto-fill/clear/apply, days-to-exhaustion display, or settings per-model map.

## Layout and Regions
```text
+----------------------------------------------------------------------------------+
| Output page header: "Output" + subtitle                                           |
| [Code Output] [Token Usage] [Burndown]        <- ui.tabs key=output-tabs (pill)   |
|----------------------------------------------------------------------------------|
| BURNDOWN TAB                                                                      |
| info notice: "Burndown tracks estimated token consumption in the current ..."     |
| [Month][Monthly Budget][Consumed][Projected][Remaining][Safe Daily]               |
| status notice: "<status label>: <recommendation>"                                  |
| Section "Monthly Budget":                                                          |
|   "Monthly token budget"                                                           |
|   [ ui.field key=burndown-budget-field ] [ Save budget ]                           |
|   [tokenBudgetMessage success text] / [tokenBudgetError danger text]               |
|   "Stored locally in ~/.ai-engineer-coach/settings.json."                         |
| Section "Monthly Token Burndown (K|M|B tokens)":                                    |
|   line chart height 220: Cumulative (accent), Projected (status-warning),           |
|   Budget (status-danger, only when budget > 0) — or no-consumption text            |
| "Token data: N of M request(s) counted[ · Z% missing]."                           |
+----------------------------------------------------------------------------------+
```

Shared page shell:
- Sidebar `Output` (`nav-output`) opens page; last page persisted in host preferences (`Preferences` key `ai-engineer-coach.preferences.v1`, field `page`).
- Header workspace select and range segmented control (`7d`/`30d`/`90d`/`All`) clear the page cache and re-fetch `getOutputData`; Sync re-runs `sync` + refresh. Burndown tab persistence uses preference `outputTab = "burndown"`.
- Loading state: `loadingView("Loading Output")` (indeterminate progress bar + `Loading…`); refresh: prior content with `Refreshing Output` progress bar; error: error text + `Retry` button (`actions.retry()` → controller forced refresh). No auto-retry.

## Controls and Fields
| Field / Control | Key / type | Default / value | Validation / behavior |
|---|---|---|---|
| `Output` pill tabs | `ui.tabs` key `output-tabs`; items `code`, `tokens`, `burndown` | Persisted `outputTab`, default `code` | Clicking `Burndown` calls `actions.setOutputTab("burndown")` (persist + bump). No RPC; output payload already cached. |
| `Month` stat | `statCard` | `b.currentMonth || "—"` | Read-only; server sets `YYYY-MM` of current month. |
| `Monthly Budget` stat | `statCard` | `budget > 0 ? formatNum(budget) : "Not set"` | Read-only. |
| `Consumed` stat | `statCard` tone `status-info` | `formatNum(consumed)` | Read-only. |
| `Projected` stat | `statCard` | `formatNum(projected)` | Tone: `budget <= 0` none; `status === "on-track"` `status-success`; `"warning"` → `status-warning`; `"will-exceed"` → `status-danger`; otherwise none. |
| `Remaining` stat | `statCard` | `budget > 0 ? formatNum(Math.max(0, budget − consumed)) : "—"` | Clamped at 0. |
| `Safe Daily` stat | `statCard` | `budget > 0 && safeDailyBudget != null ? formatNum(safeDailyBudget) : "—"` | Read-only. |
| Monthly budget input | `ui.field` key `burndown-budget-field`, editor `ctx.editors.tokenBudget`, width full | Empty editor initially; placeholder `String(budget)` if budget > 0 else `e.g. 500000000` | Label `Monthly token budget` (11px `text-weak`). `onSubmit` saves. Not prefilled from `budget`. |
| Save budget button | `ui.button` key `burndown-save-button`, text `Save budget`, variant `primary` | — | `onPress` calls `ctx.actions.saveTokenBudget(ctx.editors.tokenBudget.Text())`. |
| Success message | `ctx.ui.tokenBudgetMessage` text | — | Rendered 11px `status-success`, wrapped, only when set. |
| Error message | `ctx.ui.tokenBudgetError` text | — | Rendered 11px `status-danger`, wrapped, only when set. |
| Storage hint | text | `Stored locally in ~/.ai-engineer-coach/settings.json.` | 11px `text-weaker`, wrapped. |

### Status notice mapping
- Label (`burndownStatusLabel(status, budget)`):
  - `budget <= 0` → `No budget set` (overrides all server statuses).
  - `on-track` → `On track`; `warning` → `Warning`; `will-exceed` → `Will exceed budget`; `pending-only` → `Pending only`; `no-data` → `No data`; else raw `status || "—"`.
- Recommendation:
  - `budget > 0`: `b.recommendation || "Track monthly token consumption against your local budget."`
  - `budget <= 0`: `"Enter a monthly token budget to track overage and safe daily pace. Consumption and projection are shown without a budget."` (server recommendation ignored).
- Tone (`burndownNoticeTone`): `budget <= 0` → `info`; `on-track` → `success`; `warning` → `warning`; `will-exceed` → `danger`; `pending-only`/`no-data`/other → `info`.
- Notice text: `${label}: ${recommendation}`.

### Burndown chart
- Section title: `Monthly Token Burndown${chartScaler.suffix ? " (" + suffix + " tokens)" : ""}`.
- Inputs: `labels = dailyConsumption.labels ?? []`; `cumulative = dailyConsumption.cumulative ?? []`; `projectedLine = projectedLine ?? []`; `budgetLine = budgetLine ?? []`.
- `hasChart = labels.length > 0 && (cumulative.length > 0 || projectedLine.length > 0)`.
- Scale: `chartScale([...cumulative, ...projectedLine, ...(budget > 0 ? budgetLine : [])])` — max absolute across all included values selects `K` (≥1e3), `M` (≥1e6), or `B` (≥1e9); divisor else 1. Every value is `scaleChartValue(v, divisor)` = round to 2 decimals of `v / divisor`.
- Series (line chart, height 220):
  - `Cumulative${unitSuffix}` color `accent`, scaled `cumulative`; `unitSuffix = suffix ? " (K|M|B)" : ""`.
  - `Projected${unitSuffix}` color `status-warning`, scaled `projectedLine`.
  - `Budget${unitSuffix}` color `status-danger`, scaled `budgetLine`, added only if `budget > 0`.
- If `hasChart` false: text `No token consumption for this month.` (12px `text-weak`).
- Native `ui.chart` has no axis formatter, stacking, or tooltip config; scaling is applied client-side and the unit is named in section title and series names.

## Data Displayed and Server Calculations
### Server request (`CoachService.getOutputData`)
```
burndown = analyzer.getAiCreditBurndown(
  { sku: "pro", customBudget: this.getTokenBudget() },
  filter ? { ...filter, workspaceId: undefined } : undefined
)
```
- `filter` comes from validated `getOutputData` input ({filter:{fromDate?, workspaceId?}}); workspace is explicitly stripped. Analyzer then calls `this.filter({ ...f, fromDate: monthStart, toDate: monthEnd })`, overriding date fields for the target month.
- `targetMonth = config.month || current YYYY-MM`; service never passes `month`, so always current month.
- `daysInMonth = new Date(year, month, 0).getDate()`; `dayOfMonth = current month ? new Date().getDate() : daysInMonth` (always current month in current app).
- `budget = config.customBudget ?? sum(modelBudgets ?? {})`. Service always passes `customBudget = getTokenBudget()` (numeric, including `0`), so model-budget summation is never used.
- Requests in `monthStart..monthEnd` filtered by date (workspace filter already removed by `CoachService.getOutputData`); `computeBilling(all sessions)` classifies each request (`complete`, `partial`, `pending`, `no-data`, `missing`).
- **Tokens counted:** only `complete` requests contribute to `dailyTokens` and `dailyTokensByModel`: `tokens = totalInput + output` (totalInput includes cache read+write). `partial` increments `partialRequests` only; `pending` → `pendingRequests`; `no-data` → `noDataRequests`; `missing` not counted in `countedRequests`. `countedRequests` counts complete requests.
- `dailyConsumption`: labels `"1".."daysInMonth"`, `values[day] = round(daily tokens)`, `cumulative[day] = round(running total)`.
- `consumed = round(series total)`; `dailyRate = dayOfMonth > 0 ? consumed / dayOfMonth : 0`; `projected = round(dailyRate * daysInMonth)`.
- `projectedLine[i] = round(dailyRate * (i + 1))` across all days; `budgetLine[i] = budget` (flat ceiling, not ideal-pace descent).
- `remaining = budget > 0 ? budget − consumed : 0`; `safeDailyBudget = budget > 0 && daysInMonth > dayOfMonth ? round(remaining / (daysInMonth − dayOfMonth)) : 0`; `daysUntilExhaustion = budget > 0 && dailyRate > 0 ? round(remaining / dailyRate) : null`; `projectedOverage = budget > 0 ? Math.max(0, projected − budget) : 0`.
- `missingPct = computeMissingPct(reqs.length, counted, partial, pending, noData)`: denominator `reqs.length − pending − noData`; if `<= 0` returns 0; else `round((denom − counted − partial) / denom × 100)`.
- `finalizableRequests = reqs.length − pending − noData`; `delegatedRequests: 0`.
- `byModel[model]`: `{ cumulative: number[daysInMonth], budget: modelBudgets[model] || 0 }` accumulated from complete requests normalized by `normalizeModel`; service sends no `modelBudgets`, so budgets are 0. `coverageByDay` has `complete/partial/pending/noData/delegated/missing` counts per day. Both fields are returned but **not rendered**.
- `dailyConsumption.values` is returned and used only for shape; current chart uses cumulative/projected/budget lines.

### Server status and recommendation (`getAiCreditBurndownRecommendation`)
| Condition | `status` | Recommendation text |
|---|---|---|
| `countedCount === 0 && totalRequests === 0` | `no-data` | `No requests in this period.` |
| `countedCount === 0 && pendingCount > 0` | `pending-only` | `All N request(s) in this period are still pending or were aborted before any model output. Token data may yet arrive — check back once sessions finalize.` |
| `countedCount === 0 && noDataCount === totalRequests` | `no-data` | `All N request(s) in this period are from sources that don't record token usage (e.g. a non-token-recording source). Token budget tracking is not possible for this slice.` |
| `countedCount === 0` (other) | `no-data` | `No native token data available for any of the N requests in this period — the source did not report token counts, so token usage cannot be computed.` |
| `consumed > budget` | `will-exceed` | `Over budget by {abs diff} tokens. Consider using lighter models or shorter prompts.` |
| `projected > budget * 0.9` | `warning` | `On pace to exceed budget. {remaining} tokens remaining, ~{safeDailyBudget}/day safe.` plus a lighter-model suggestion. |
| otherwise | `on-track` | `Healthy usage. {remaining} tokens remaining. Projected {projected} of {budget}.` |
- Numbers in recommendations use `toLocaleString()`; `partialNote` appended when `0 < missingPct < 100`: ` Note: ${missingPct}% of finalizable requests in this period are missing native token data, so consumed/projected values are a lower bound.` (Not appended to the early counted=0 branches.)
- UI shows server status text; when `budget <= 0` the UI label/notice override still displays `No budget set:` plus local budget prompt, and omits the `Budget` series (but still shows cumulative/projected lines).

### Footer coverage line
`Token data: ${formatNum(countedRequests)} of ${formatNum(totalRequests)} request(s) counted${finalizableRequests > 0 ? " · " + pctText(missingPct) + " missing" : ""}.` (11px `text-weak`, wrapped). `pctText` formats 0 or ≥10 as integer %, below 10 with one decimal.

## Budget Persistence
### Client (`gui/app.ts` `saveTokenBudget`)
1. Parse `Number(raw.replace(/[,_\s]/g, ""))`. Empty input becomes `0`; invalid letters become `NaN`; negative `< 0` rejected.
2. Rejected client-side: clears success message, sets `tokenBudgetError = "Enter a non-negative monthly token budget."`, bumps render; no RPC.
3. Accepted: sets message `Saving token budget…`, clears error, bumps render, spawns async RPC `setTokenBudget({ budget })`.
4. Success (`result.ok`): `tokenBudgetMessage = "Monthly token budget set to " + (result.budget ?? budget).toLocaleString() + "."`, clears error, `ctx.editors.tokenBudget.SetText("")`, `controller.invalidatePage("output")` (drops all cached `output|*` keys; current page reloads with the new budget).
5. Failure (`ok:false`): clears message, sets error `result.error ?? "Could not save token budget."`. Exception: error `messageOf(error)`. Bumps render.

### Server (`CoachService`)
- Settings file: constructor option `settingsFile` or `path.join(home, ".ai-engineer-coach", "settings.json")` where `home = process.env.HOME || process.env.USERPROFILE || os.homedir()`.
- `readSettings()`: `JSON.parse(fs.readFileSync(file, "utf-8"))`; non-object/parse/missing errors return `{}`.
- `getTokenBudget()`: returns `settings.monthlyTokenBudget` when finite number `>= 0`, else `0`.
- `setTokenBudget(input)`: reads `input.budget`; if non-empty string strips `[,_\s]` then `Number(...)`; otherwise uses raw value. Rejects non-finite or `< 0` with `{ ok:false, error:"Invalid token budget: expected a non-negative number" }`. On valid: reads existing settings object, sets `monthlyTokenBudget = budget`, `mkdirSync(dirname, {recursive:true})`, writes `JSON.stringify(settings, null, 2) + "\n"` UTF-8 (preserves other keys); returns `{ ok:true, budget }`; write failure returns `{ ok:false, error:<message> }`.
- `monthlyTokenBudget` is the only budget setting. No per-model map, no month parameter persistence, no globalState/webview state layer (those are upstream-only).
- Test coverage: `tests/coach-service.test.ts` verifies default `0`, rejects `-1` and `"not-a-number"`, saves `500000000`, `getTokenBudget()` returns it, and `getOutputData().burndown.budget === 500000000`.

## Interactions
- **Open Burndown tab**: click `Burndown` in `output-tabs`; persists `outputTab = "burndown"` and re-renders from cached `OutputData`. No fetch or spinner. If Output data not yet loaded, shell loading view shows instead.
- **Save budget**: press Enter in `burndown-budget-field` or click `Save budget`; client validation → `setTokenBudget` RPC → message inline; on success editor clears and Output refetches so chart, cards, status notice, footer update. On failure old burndown data remains and red error appears. In-flight state shows `Saving token budget…` in green message area.
- **Global filter / Sync**: changing workspace or range clears all page cache entries, bumps controller generation, refetches `getOutputData`; Burndown payload still uses all workspaces/current month server-side but the request includes the global `fromDate` (overridden by server). Sync re-runs `sync`, then refreshes Output; prior burndown stays visible under `Refreshing Output` bar.
- **Navigate away**: Output tab selection and page cache persist in app state; returning with same filter shows cached data (unless invalidated). No background work.
- **Error**: initial/refresh `getOutputData` failure transitions Output page to error view with message + `Retry`; `Retry` triggers forced refresh. Budget RPC failure is displayed only as inline error and does not crash page.

## API and Data Dependencies
| RPC / service | Trigger | Input | Returns / Notes |
|---|---|---|---|
| `getOutputData` | Output page load, filter change, Sync/refresh, budget save invalidation | `{ filter: { fromDate?, workspaceId? } }` (validated by `validateDateFilter`; flat or wrapped) | `OutputData { codeProduction, consumption, tokenUsage, burndown }`; `burndown` is `AiCreditBurndownData` shape: `currentMonth, daysInMonth, dayOfMonth, budget, consumed, projected, dailyConsumption{labels,values,cumulative}, projectedLine, budgetLine, status, recommendation, daysUntilExhaustion, safeDailyBudget, projectedOverage, missingPct, totalRequests, countedRequests, partialRequests, pendingRequests, noDataRequests, delegatedRequests, finalizableRequests, coverageByDay, byModel`. |
| `setTokenBudget` | Save budget field/button | `{ budget: number \| numeric string }` | `{ ok:boolean, budget?:number, error?:string }`; reads/writes settings JSON. |
| `sync` | First shell load / header Sync | `{}` | Re-parses local OpenCode sessions, rebuilds analyzer; `{ sessions }`. |

Internal analyzer methods (`getAiCredits`, `getConsumption`, etc.) are **not** exposed as separate RPCs. No `getAiCreditBurndown`, `getBurndown`, `getTokenCoverage`, `loadModelBudgets`, or `saveModelBudgets` RPC exists.

## Page Relationships, Privacy and Limitations
- **From:** Output page pill tab only. No sidebar Measure item for Burndown; no route/hash/deep link.
- **To:** none; budget storage hint is plain text (no file link/picker).
- **Coupling:** shares `OutputData` fetch with Code Output/Token Usage; shares `getTokenBudget()` settings file; uses same billing (`computeBilling`) and `computeMissingPct` semantics as Token Usage/coverage. Workspace filter stripped; source never selectable.
- **Privacy/network/LLM:** purely local; reads local OpenCode session data via `sync`; writes only numeric `monthlyTokenBudget` to local settings JSON; no LLM, no network, no telemetry. All calculations local.
- **Current limitations / deferred (upstream-only):**
  - Only current calendar month; no month navigation (`←`/`→`, next disabled on current month), no past/future month analysis.
  - No model filter, no per-model budgets/discovery via 4 months, no auto-fill (+20% peak), clear all, apply-to-burndown, no per-model cumulative chart or budget annotations, no per-model budget pills.
  - No days-to-exhaustion/safe-daily/overage pills beyond the `Safe Daily` card; `daysUntilExhaustion`/`projectedOverage` returned but unused.
  - No coverage badges (`missing`, `partial`, `pending`, `no-data`); only footer counted/missing text.
  - No separate Burndown page/route/disabled flag/gated notice; no `FF_TOKEN_REPORTING_ENABLED` behavior in current plugin; no per-model budget RPC/globalState/canvas stubs.
  - Ideal-pace budget line is not implemented; budget line is a flat ceiling at `budget`. Chart uses native line chart (no tooltip/axis formatter).

## Recreation Checklist and File Map
- [ ] Add `Burndown` item to Output `ui.tabs` (`id:"burndown"`), render `burndownTab(ctx, data.burndown)` when `outputTab === "burndown"`; persist `outputTab` in host preferences. Keep no separate route/sidebar item.
- [ ] `getOutputData` server bundle calls `getAiCreditBurndown({ sku:"pro", customBudget:getTokenBudget() }, filter with workspaceId removed)`; analyzer overrides dates to current month and computes all formulas above.
- [ ] Server `getAiCreditBurndown` returns exact `TokenBurndownData` shape including unused `byModel`/`coverageByDay`/`daysUntilExhaustion`/`projectedOverage`; statuses `on-track`/`warning`/`will-exceed`/`pending-only`/`no-data`; recommendation texts and partial note.
- [ ] Token budget persistence: client `saveTokenBudget` parsing/messages/error and `invalidatePage("output")`; server `getTokenBudget`/`setTokenBudget`/`readSettings`, default settings path, validation error string, pretty JSON preserving other keys.
- [ ] UI layout: info notice; six stat cards exact labels/fallbacks/tones; status label mapping and notice tones; budget section field/button/messages/hint; three-series chart with K/M/B scaling via `chartScale`/`scaleChartValue`, section title suffix, no-consumption empty text, coverage footer.
- [ ] Shared Output page shell integration: cache keys `output|<range>|<workspace>`, filter clearing, Sync/refresh bar, loading/error/Retry, remote notice.
- [ ] Tests/QA: `gui-pages.test.mjs` asserts Burndown strings (`Monthly Budget`, `Monthly Token Burndown`, `Healthy usage.`, `Safe Daily`), scaled chart series `Cumulative (B) [0,0.2,0.45]`, `Projected (B) [0,0.3,0.69]`, `Budget (B) [1,1,1]`, budget save RPC input `{budget:500000000}` and success message; `gui-native-visuals.test.ts` K/M/B scaling; `coach-service.test.ts` budget round-trip; `scripts/qa/coach_clickthrough.py` clicks `tab-burndown`, waits for `Monthly Budget`/`Monthly Token Burndown`/`Safe Daily`, requires key `burndown-budget-field`, then returns via `tab-code` to `AI-Generated LoC`.
- [ ] File map: `gui/page-output.ts` (Burndown rendering and status helpers), `gui/app.ts` (`saveTokenBudget`, `tokenBudgetMessage/Error`), `gui/native-visuals.ts` (chart scaling), `gui/format.ts` (`formatNum`, `pctText`), `src/coach-service.ts` (bundle + settings), `src/core/analyzer-consumption.ts` (burndown analytics), `gui/data-types.ts` (`TokenBurndownData`).
