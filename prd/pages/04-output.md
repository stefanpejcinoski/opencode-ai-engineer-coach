# 04. Output

> **Section:** Measure
> **Route key:** `output` (native OpenCode Desktop sidebar item `Output`, group Measure, icon `code`; no URL/deep-link route)
> **Source files:** `packages/opencode-plugin/gui/page-output.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/native-visuals.ts`, `gui/components.ts`, `gui/data-types.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts`, `src/core/analyzer-production.ts`, `src/core/analyzer-consumption.ts`, `src/core/helpers.ts`, `src/core/constants.ts`, `tests/gui-pages.test.mjs`, `tests/gui-format.test.ts`, `tests/gui-native-visuals.test.ts`, `tests/coach-service.test.ts`, `scripts/qa/coach_clickthrough.py`
> **Host availability:** Native OpenCode Desktop panel (`Coach`) and detached window (`AI Engineer Coach`). Local RPC only; when the server is remote the app renders "AI Engineer Coach analyzes local OpenCode data only." All three tabs are enabled in the current build.

## Overview
The Output page is one native `ui.*` page with three pill tabs: **Code Output** (default), **Token Usage**, and **Burndown**. All data is produced locally by one server RPC and rendered from one cached page payload. There is no page-local date-range bar, no multi-source selector, no prompt modal, and no feature-flag gating on these tabs; upstream disabled/flags behavior is **Deferred/upstream-only**.

- Header: title **Output**, subtitle `AI code output and token usage over the current filter`.
- Global shell filter (Workspace select + range segmented control `7d` / `30d` / `90d` / `All`, default `30d`) is sent as a flat `filter` to `getOutputData`. The header summary uses `filterSummary` (`Last 7 days|Last 30 days|Last 90 days|All time · <workspace> · from <date>`).
- The page body switches only on persisted `outputTab` (`code` | `tokens` | `burndown`); switching tabs is a local re-render and does **not** issue an RPC.
- `Burndown` is implemented here as a tab (see `05-burndown.md`); there is no separate `Burndown` route or sidebar item.

## Layout and Regions
```text
+----------------------------------------------------------------------------------+
| Output — AI code output and token usage over the current filter                  |
| [Code Output] [Token Usage] [Burndown]        <- ui.tabs key=output-tabs, pill    |
|----------------------------------------------------------------------------------|
| CODE OUTPUT                                                                       |
| [AI-Generated LoC][Net AI LoC][User LoC][Removed AI LoC][AI blocks]              |
| Section "Daily Output": line chart (AI LoC, Removed, User LoC) + 31-row table    |
| Section "By Language": Language | AI LoC | User LoC table                        |
| Section "By Workspace": Workspace | AI LoC | User LoC table                      |
| Section "By Model": Model | AI LoC | Removed | Net table                         |
|----------------------------------------------------------------------------------|
| TOKEN USAGE                                                                       |
| info notice "Approximation only..."                                              |
| [Total Tokens][Input Tokens][Output Tokens][Cache Read][Requests Counted][Missing]|
| Coverage: N counted · N partial · N pending · N no-data · N finalizable           |
| Section "Daily Token Usage (K|M|B tokens)": single-series line chart              |
| Section "By Model": Model | Requests | Input | Output | Cache Read | Missing      |
| Section "Top Requests by Token Usage": 8-column table (Prompt is plain text)      |
|----------------------------------------------------------------------------------|
| BURNDOWN                                                                          |
| info notice "Burndown tracks ..."                                                 |
| [Month][Monthly Budget][Consumed][Projected][Remaining][Safe Daily]               |
| status notice "<Label>: <recommendation>"                                         |
| Section "Monthly Budget": field key=burndown-budget-field + button "Save budget"   |
| Section "Monthly Token Burndown (K|M|B tokens)": line chart                       |
| "Token data: X of Y request(s) counted [· Z% missing]."                           |
+----------------------------------------------------------------------------------+
```

Shared primitives: `pageHeader`, `section`, `statCard` (value 20px, label 11px, optional sub-text), `notice` (info/warning/danger/success fills), `emptyState`, `dataTable` (`ui.table`: sticky header, compact rows, `rowKey="id"`, emptyState when no rows), `ui.chart` (`kind: "line"` or `"bar"`, `labels`, `series[{name,values,color}]`, `height`), `ui.field` (editor-backed input), `ui.tabs`.

## Controls and Fields

### Tabs and shared shell state
| Control | Key / storage | Behavior |
|---|---|---|
| `Code Output` tab | `output-tabs` item `code` | `actions.setOutputTab("code")`; persists preference and re-renders. |
| `Token Usage` tab | item `tokens` | Same; no RPC, no disabled states. |
| `Burndown` tab | item `burndown` | Same. |
| Tab persistence | `Preferences` store key `ai-engineer-coach.preferences.v1`, field `outputTab` | Default `code`; restored at app creation only if one of `code/tokens/burndown`; unknown values fall back to `code` for rendering. |
| Global Workspace | header select `filter-workspace` | Workspace id or empty (`All workspaces`); changing filter clears all cached page reports and reloads current page. |
| Global range | header segmented `filter-range` | `7d` → `fromDate = local today − 6d`, `30d` → `−29d`, `90d` → `−89d`, `all` → no `fromDate`; no `toDate` is sent. |
| Sync | header button `sync-button` | Runs `sync`, re-fetches shell metadata and current page with a fresh generation; keeps prior content with `Refreshing Output` progress bar until done. |
| Budget input | `ui.field` key `burndown-budget-field`, editor `ctx.editors.tokenBudget` | Placeholder is `String(budget)` when budget > 0 else `e.g. 500000000`; Enter (`onSubmit`) and button both call `saveTokenBudget(editor.Text())`. |
| Save budget | button key `burndown-save-button`, text `Save budget`, variant `primary` | See budget persistence below. |

### Formatting rules (`gui/format.ts`, `gui/native-visuals.ts`)
- `formatNum(n)`: non-finite/undefined → `0`; negative → `String(Math.round(n))` (no abbreviation); ≥ 1,000,000,000 → `x.xB`; ≥ 1,000,000 → `x.xM`; ≥ 1,000 → `x.xK`; else `String(Math.round(n))`.
- `pctText(n)`: non-finite → `—`; abs 0 or ≥ 10 → rounded integer + `%`; abs < 10 → up to 1 decimal + `%` (e.g. `4.56` → `4.6%`).
- `formatPct(n)`: non-finite → `—`; abs ≥ 100 → rounded integer + `%`; else round to 1 decimal and drop trailing zeros + `%`.
- `formatDate(ms)`: non-finite or ≤ 0 → `—`; otherwise local `YYYY-MM-DD` (`localDateString`).
- `truncate(text, max)`: returns `text` if length ≤ max; otherwise `text.slice(0, max - 1) + "…"`.
- **Chart scaling**: `chartScale(values)` takes max absolute value across the passed arrays. `max >= 1e9` → divisor `1e9`, suffix `B`; `>= 1e6` → `1e6`, `M`; `>= 1e3` → `1e3`, `K`; else divisor `1`, suffix `""`. `scaleChartValue(value, divisor)` rounds `value / divisor` to 2 decimals; divisor ≤ 0/non-finite returns `asFiniteNumber(value)`. Used only by Token Usage daily chart and Burndown chart; Code Output charts are unscaled.
- Native `ui.chart` limitations: line/bar/sparkline only; no axis formatters, stacking, dual axes, or custom tooltips; host bar charts render only the first series. This page uses line charts only. Colors are semantic tokens (`accent`, `status-danger`, `status-success`, `status-warning`, `status-info`) or `#rrggbb`.

### Code Output tab
| Region | Exact content |
|---|---|
| Stat row | `AI-Generated LoC` = `formatNum(summary.totalAiLoc)` tone `status-info`; `Net AI LoC` = `formatNum(summary.totalNetAiLoc)` tone `status-success`; `User LoC` = `formatNum(summary.totalUserLoc)`; `Removed AI LoC` = `formatNum(summary.totalRemovedAiLoc)` tone `status-danger`; `AI blocks` = `formatNum(summary.aiBlocks)`. |
| Daily Output chart | Shown as `ui.chart` line height 170 when `dailyTimeline.labels.length > 0` AND (`aiLoc.length > 0` OR `removedLoc.length > 0`). Series: `AI LoC` (`accent`, `dailyTimeline.aiLoc`), `Removed` (`status-danger`, `removedLoc`), `User LoC` (`status-success`, `userLoc`). Else text `No daily output timeline in this range.` |
| Daily Output table | From `dailyTimeline`: take last 31 entries (`slice(-31)`), reverse (newest first). Rows: `id=day-<i>`, `date=label`, `aiLoc=formatNum(ai)`, `removed=formatNum(removed)`, `net=formatNum(ai − removed)`, `userLoc=formatNum(userLoc)`. Columns: `Day` full, `AI LoC` 90 end, `Removed` 90 end, `Net AI LoC` 100 end, `User LoC` 90 end. Empty: `No daily output rows in this range.` |
| By Language | From `byLanguage.labels/aiLoc/userLoc` (parallel arrays): `id=lang-<i>`, `name=label || "—"`, `aiLoc=formatNum`, `userLoc=formatNum`, plus unused `aiLocRaw`. Columns: `Language` full, `AI LoC` 100 end, `User LoC` 100 end. Empty: `No language breakdown in this range.` |
| By Workspace | Same shape from `byWorkspace` with ids `ws-<i>`; columns `Workspace`, `AI LoC`, `User LoC`. Empty: `No workspace breakdown in this range.` |
| By Model | Union of keys in `dailyByModel` and `dailyRemovedByModel`; sum each array; sort gross descending. Rows: `id=model-<i>`, `name=key || "unknown"`, `gross=formatNum(gross)`, `removed=formatNum(removed)`, `net=formatNum(gross − removed)`. Columns: `Model` full, `AI LoC` 100 end, `Removed` 100 end, `Net` 100 end. Empty: `No per-model output data in this range.` No top-N cap. |

### Token Usage tab
| Region | Exact content |
|---|---|
| Approximation notice | Info notice: `Approximation only. Token usage is estimated from the local OpenCode session data on this machine. It may not be fully accurate — it cannot reflect activity on other devices, cloud-hosted agents, or sources not ingested here. Use it as a workflow optimization signal, not as a billing reference.` |
| Empty state | Only when `totalRequests === 0 && countedRequests === 0`: returns notice + `emptyState("No token-bearing requests in this period.")` and **no** stats/tables. Otherwise all sections render even when counted = 0. |
| Stat row | `Total Tokens` = `formatNum(totalInputTokens + totalOutputTokens)` `status-info`; `Input Tokens`; `Output Tokens` `status-success`; `Cache Read` = `formatNum(totalCacheReadTokens)`; `Requests Counted` = `${formatNum(counted)} / ${formatNum(totalRequests)}`; `Missing Data` = `finalizable > 0 ? pctText(missingPct) : "N/A"` with `status-warning` tone when `finalizable > 0 && missingPct > 0`. `finalizable` falls back to `totalRequests − pending − noData` when absent. |
| Coverage text | `Coverage: {counted} counted · {partial} partial · {pending} pending · {noData} no-data · {finalizable} finalizable requests` (all `formatNum`), 11px `text-weak`, wrapped. |
| Daily Token Usage chart | Series built from `dailyTokensByWorkspace`: labels = `dailyTokensByWorkspace.labels ?? daily.labels ?? []`; each value = sum of all `byWorkspace` arrays at that index. Scale `chartScale(values)`. Section title `Daily Token Usage${suffix ? " (M tokens)" : ""}`. If labels exist: line chart height 170, one series named `Tokens` or `Tokens (K/M/B)` with scaled values, color `accent`. Else text `No daily token series in this range.` |
| By Model table | All entries of `costByModel` sorted by `inputTokens + outputTokens` descending (no filtering, no hidden-model footer). Rows: `id=token-model-<i>`, `model`, `requests=formatNum`, `input=formatNum(inputTokens)`, `output=formatNum(outputTokens)`, `cacheRead=formatNum(cacheReadTokens)`, `missing=finalizableRequests === 0 ? "N/A" : pctText(missingPct)`. Columns: `Model` full, `Requests` 80 end, `Input Tokens` 110 end, `Output Tokens` 110 end, `Cache Read` 110 end, `Missing` 80 end. Empty: `No per-model token data in this range.` |
| Top Requests table | `topRequests.slice(0, 10)` (server already sorts by input+output desc and truncates to 10). Rows: `id=token-req-<i>`, `date=formatDate(timestamp)`, `model=model || "unknown"`, `workspace=workspace || "—"`, `input=formatNum`, `output=formatNum`, `total=formatNum(input+output)`, `status=status || "—"`, `preview=truncate(preview, 80) || "—"`. Columns: `Date` 90, `Model` 160, `Workspace` 150, `Input` 90 end, `Output` 90 end, `Total` 90 end, `Status` 80, `Prompt` full. Empty: `No top request data in this range.` No row press, no full-prompt modal. |

### Burndown tab (summary; details in `05-burndown.md`)
Approximation info notice; six stat cards (`Month`, `Monthly Budget`, `Consumed`, `Projected`, `Remaining`, `Safe Daily`); status notice; budget field/button + success/error messages + local-storage hint; three-series line chart (`Cumulative`, `Projected`, optional `Budget`) scaled with `chartScale`; coverage footer.

## Server Data, Calculations and RPC

### RPC contract
- Shared RPC id `ai-engineer-coach` (`src/rpc.ts`); GUI `rpcClient` unwraps `{ output }` or returns body; failed `ok:false` throws `error ?? "Request failed"`.
- `getOutputData` (`filterMethod`: input any object, output any object). GUI calls `rpc("getOutputData", { filter: buildWireFilter(filter, now) })`. Handler in `src/index.ts` calls `service.getOutputData(validateDateFilter(input))`.
- `setTokenBudget` (`anyInput`/`anyObject`). Handler calls `service.setTokenBudget(input)`. Returns `{ ok: boolean, budget?: number, error?: string }`.
- `sync`, `getWorkspaces`, `getCapabilities` are shared shell RPCs. There are **no** `getCodeProduction`, `getAiCredits`, `getAiCreditBurndown`, `getBurndown`, `loadModelBudgets`, or `saveModelBudgets` RPCs in this plugin.
- `validateDateFilter(input)` accepts `{ filter: {...} }` or flat input; validates `fromDate`/`toDate` as real `YYYY-MM-DD` calendar dates (`Date` UTC round-trip check); accepts `workspaceId` (or `workspace`) as string, trims to omit empty; ignores other keys such as source tags; throws `Error` with specific message on invalid types/dates; returns `undefined` when empty.
- `buildWireFilter(filter, now)` (`gui/format.ts`): adds `fromDate = localDateString(now − (days − 1) * 86_400_000)` for `7d/30d/90d`; adds trimmed `workspaceId` if set; never sends `toDate` or empty fields.

### `getOutputData` server bundle (`src/coach-service.ts`)
```
{
  codeProduction: analyzer.getCodeProduction(f) with internal per-source daily series stripped,
  consumption: analyzer.getConsumption(f),                                  // returned, unused by GUI
  tokenUsage: analyzer.getAiCredits(f),
  burndown: analyzer.getAiCreditBurndown(
    { sku: "pro", customBudget: getTokenBudget() },
    f ? { ...f, workspaceId: undefined } : undefined
  )
}
```
- **Code Production (`ProductionAnalyzer.getCodeProduction(f)`)**: iterates date/workspace-filtered requests; requests with an `editLocIndex` entry are skipped in the code-block pass and counted from per-file `{added, removed}` edit telemetry; requests without telemetry sum `aiCode[].loc` (no removed lines). `summary`: `totalAiLoc`, `totalUserLoc: 0`, `totalLoc: totalAiLoc`, `totalRemovedAiLoc`, `totalNetAiLoc = totalAiLoc − totalRemovedAiLoc`, `aiBlocks`, `userBlocks: 0`, `aiRatio: 1`, `locCost2010 = totalAiLoc × 20`, `costPerLoc`. `byLanguage` top 15 by added LoC (language from file extension for edit telemetry, or code-block language); `byWorkspace` top 15 by added LoC; `dailyTimeline` day range from earliest day (anchored to `fromDate` if earlier) filled by `fillDayRange`; `dailyByModel` / `dailyRemovedByModel` keyed by `normalizeModel(modelId || "unknown")`; `dailyByWorkspace` / `dailyRemovedByWorkspace`; per-model/workspace arrays aligned to day labels. Model normalization trims, strips known vendor prefixes and `-thought`/`-preview`/`-latest`, strips `-YYYYMMDD` and converts first digit-hyphen-digit to dot for `claude-*`, and strips effort suffixes for reasoning-capable families.
- **Token Usage (`ConsumptionAnalyzer.getAiCredits(f)`)**: `computeBilling(sessions)` classifies each request:
  - `complete`: tokens resolved (per-request or session-level attribution). Only `complete` requests add `totalInputTokens` (includes cache read+write), `totalOutputTokens`, `totalCacheReadTokens`, `totalCacheWriteTokens`, and credits to totals/daily series. Session-level totals are split across requests of the model by output-token weight (equal fallback), status `complete`, kind `session-aggregated`.
  - `partial`: output tokens captured without input; counted in `partialRequests` and added to the model entry's `outputTokens`; `addAiCreditSeriesPoint` adds partial output to daily/weekly/workspace/source series, while `tallyAiCreditTotals` adds only `complete` requests to the summary totals/total tokens.
  - `pending`: active/aborted or pending/errored request; counted in `pendingRequests`, excluded from missing-% denominator.
  - `no-data`: finalized but no token data recorded; counted in `noDataRequests`, excluded from denominator.
  - `missing`: no token data, not otherwise excused.
  - `countedRequests`, `partialRequests`, `pendingRequests`, `noDataRequests`, `finalizableRequests = totalRequests − pending − noData`, `missingPct = round((denom − counted − partial) / denom × 100)` with `denom = totalRequests − pending − noData` (0 when denom ≤ 0).
  - `daily`/`weekly` series (`labels`, `credits` (total tokens), `cumulative`, `byModel`) and `dailyTokensByWorkspace` (and the unused internal per-source daily map) use total tokens (`input+output` for complete, `partialOutput` for partial), rounded per bucket/day, day/week ranges filled and anchored to `fromDate`; workspace defaults to `unknown`.
  - `costByModel[model]`: `{requests, countedRequests, partialRequests, pendingRequests, noDataRequests, delegatedRequests: 0, finalizableRequests, uncachedInputTokens, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, credits, missingPct, internal source list}`. `outputTokens` includes partial output; inputs/cache only complete.
  - `topRequests`: all filtered requests mapped to `{timestamp, model, inputTokens, outputTokens, credits, status, aggregationKind, preview: messageText.slice(0,80), workspace, internal source tag, fullPrompt: messageText}` (rounded tokens; output uses partial output for partial), sorted by input+output desc, truncated to 10.
  - Also returns `totalCredits`, `avgCreditsPerRequest`, `avgCreditsPerDay`, `delegatedRequests: 0`—not rendered.

### Budget persistence
- UI `actions.saveTokenBudget(raw)`: parses `Number(raw.replace(/[,_\s]/g, ""))`; non-finite or negative sets `tokenBudgetError = "Enter a non-negative monthly token budget."` and bumps; valid sets `tokenBudgetMessage = "Saving token budget…"`, clears error, calls `setTokenBudget` with `{ budget }`. On `result.ok`: message `Monthly token budget set to ${(result.budget ?? budget).toLocaleString()}.`, clears error and editor text, calls `controller.invalidatePage("output")` (drops cached `output|*` pages, re-fetches current page with new budget). On `ok:false`: error `result.error ?? "Could not save token budget."`; catch uses `messageOf(error)`. Message is green `status-success`, error red `status-danger`, shown only in Burndown tab; no toast.
- Server settings file: `~/.ai-engineer-coach/settings.json` (or constructor `settingsFile`; tests override). `getTokenBudget()` reads JSON, returns `monthlyTokenBudget` when finite number ≥ 0 else `0`; read/parse failure silently returns `{}`. `setTokenBudget(input)` accepts `{budget}` number or non-empty numeric string with `, _ whitespace` stripped; rejects non-finite or `< 0` with `{ok:false,error:"Invalid token budget: expected a non-negative number"}`; reads existing object (preserves other keys), sets `monthlyTokenBudget`, `mkdir -p` parent, writes pretty JSON (2 spaces) + newline; returns `{ok:true,budget}` or `{ok:false,error:<message>}`.
- Empty editor text parses as `Number("") = 0` in the GUI and saves budget `0` (clears budget). Per-model budgets, month selection, auto-fill, and separate settings/globalState/webview state persistence are not implemented.

## Interactions
- **Page load / navigation**: sidebar `Output` (`nav-output`) or restored persisted `page` preference. Shell ensures `sync` (first load only), fetches `getWorkspaces` + `getCapabilities` + current page payload in parallel. Page status `loading` renders `loadingView("Loading Output")` (indeterminate progress bar + `Loading…`); cached page keys are `output|<range>|<workspaceId>`; returning to Output with same filter uses cache without RPC. Filter change clears all page cache entries, bumps generation, reloads current page. `Sync` re-runs `sync` and refreshes with prior content visible plus `Refreshing Output` bar.
- **Switch tabs**: click `output-tabs`; `setOutputTab` persists preference and bumps render; no fetch, no loading spinner, no validation errors.
- **Save budget**: submit field or press `Save budget`; message updates inline; success clears input and re-fetches Output payload so Burndown chart/stats/status use new budget; failure keeps old data and shows error.
- **Error handling**: current page fetch failure sets page error state; body shows error text (or `Request failed`) + `Retry` button which calls `actions.retry()` → `controller.ensureLoaded(true)`. No automatic retry. Shell failure shows shell error + Retry. Stale generations are ignored in controller (`generation` token; `pageInFlight` dedupe).
- **Remote host**: `Server.IsLocal()` false renders remote notice instead of calling RPC; no background sync/network.

## Page Relationships and Data Coupling
- **From:** sidebar Measure group `Output`; persisted page preference (`page = "output"`).
- **To:** no outbound links; tabs stay on-page.
- **Coupling:** global filter (`range`, `workspaceId`) drives Code Output and Token Usage; Burndown strips `workspaceId` and overrides dates to the current calendar month (`monthStart..monthEnd`) inside server analysis, so its numbers are all-workspace/current-month regardless of header workspace/range. Code Output LoC definition matches Dashboard/Moments/Projects `requestLoc` (exact edit added lines else code-block lines). Output cache invalidated only by filter change, Sync/refresh, or budget save; tab state persists across filters and navigation.

## Privacy, Network and LLM Behaviour
- All data comes from local OpenCode session files (read-only parsing during `sync`); analysis runs in-process in the TypeScript plugin; no telemetry, no network calls, and no LLM calls from Output page or these RPCs.
- Prompt previews in Top Requests are truncated local text (`messageText.slice(0,80)`); `fullPrompt` is returned by the analyzer but never displayed, copied, or sent anywhere. Budget is a local number in `~/.ai-engineer-coach/settings.json`.
- RPC transport is the local OpenCode server plugin channel; remote-server rendering is blocked with no data access.

## Current Limitations / Deferred (upstream-only, not implemented)
- No page-local range bar (7/28/90/180/All); only global `7d/30d/90d/All`. No `TOKEN_DATA_AVAILABLE_FROM` cutoff/disabled ranges.
- Code Output: no stacked gross/net charts by model/workspace/date buckets, no top-N + `Other`, no horizontal bar charts, no `By Workspace`/`By Language` charts, no info popups, no daily/weekly/monthly aggregation, no removed-line charts. Daily chart currently a three-series line + table; tables cover language/workspace/model.
- Token Usage: no three empty-state variants, no coverage badge popups, no three chart tabs (Token Consumption/by workspace/by source), no cumulative line, no stacked model chart, no token breakdown bar, no `Cached` conditional column/source badges/hidden-model footer, no status badges (`~` session-aggregated marker), no clickable prompt/Full Prompt modal, no per-source fields rendered. `costByModel` includes all entries.
- Burndown: no month navigation, model filter, per-model budgets/chart/pills, auto-fill/clear/apply, days-to-exhaustion/overage display, or settings per-model map; only single current-month budget.
- No `FF_TOKEN_REPORTING_ENABLED` UI gate/disabled RPC errors in current plugin (constant is `true` and only used by the credits tool/surface elsewhere); upstream separate Burndown page/flag/disabled notice is not present.

## Recreation Checklist and File Map
- [ ] Route/sidebar: `PAGE_DESCRIPTORS` entry `{id:"output", label:"Output", group:"Measure", icon:"code"}`, render via `renderOutputPage(ctx)`.
- [ ] Persist `outputTab` in host preferences (`Preferences.get/set("outputTab")`, validated against `code|tokens|burndown`); default `code`.
- [ ] Render header + pill `ui.tabs` (`key="output-tabs"`) items `Code Output`, `Token Usage`, `Burndown`; switching calls `setOutputTab` only.
- [ ] Server `getOutputData` bundle + `setTokenBudget` RPC and validators; settings JSON path/format/validation; budget invalidates Output cache and refetches (setTokenBudget returns error, no throw, for invalid budget).
- [ ] Exact `formatNum`/`pctText`/`formatDate`/`truncate`/`chartScale`/`scaleChartValue` helpers and K/M/B scaling tests.
- [ ] Code Output: 5 stat cards; daily line chart + 31-day reverse table; language table; workspace table; model union/removed/net table; exact empties.
- [ ] Token Usage: exact notice; single empty state; 6 stat cards; coverage text; scaled daily workspace-summed line chart; costByModel table with N/A/pct missing; top 10 requests table with exact columns/fallbacks; no clickable prompt.
- [ ] Burndown: notice; 6 stat cards; status label/tone mapping; budget field+button+messages+hint; three-series scaled chart with optional Budget; token-data footer; budget server formulas/status recommendations.
- [ ] Shared shell loading/error/refresh states, Retry, Sync, filter clearing cache, per-page cache key, remote notice.
- [ ] Tests/QA: `gui-pages.test.mjs` (sparse pages render; populated Output asserts chart series `[AI LoC [50,70], Removed [5,5], User LoC [0,0]]`, tabs values, token chart `Tokens (M)` `[1,2]`, burndown series `Cumulative (B) [0,0.2,0.45]`, `Projected (B) [0,0.3,0.69]`, `Budget (B) [1,1,1]`, budget save RPC `{budget:500000000}` and success message, preference persist/restore); `gui-format.test.ts`, `gui-native-visuals.test.ts`, `coach-service.test.ts` budget test; `scripts/qa/coach_clickthrough.py` checks Output `AI-Generated LoC`, `tab-tokens` (`Approximation only`, `Total Tokens`, `By Model`, top-requests table, chart element), `tab-burndown` (`Monthly Budget`, `Monthly Token Burndown`, `Safe Daily`, key `burndown-budget-field`), `tab-code` return.
- [ ] File map: `gui/page-output.ts` (all tab rendering), `gui/native-visuals.ts` (`chartScale`, `scaleChartValue`), `gui/format.ts` (formatters/filter), `gui/app.ts` (`OutputTab`, `setOutputTab`, `saveTokenBudget`, `outputTab` UI state), `gui/shell-controller.ts` (`fetchPage("output")`, cache/invalidate), `gui/data-types.ts` (`OutputData`, `CodeProductionData`, `TokenUsageData`, `TokenBurndownData`), `src/coach-service.ts` (`getOutputData`, budget settings), `src/index.ts`/`src/rpc.ts` handlers, `src/core/analyzer-production.ts`, `src/core/analyzer-consumption.ts`.
