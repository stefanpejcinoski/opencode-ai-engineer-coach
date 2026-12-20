# 13. Data Explorer

> **Area:** Improve (sidebar group "Improve")
> **Route key:** `explorer`
> **Source files:** `gui/page-explorer.ts`, `gui/app.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `src/rpc.ts` (`getDataExplorerFields`, `getDataExplorer`), `src/index.ts`, `src/coach-service.ts` (`getDataExplorerFields`, `getDataExplorer`, `explorerRows`, `pickRows`, `buildNumericHistogram`), `src/core/dsl/schema.ts` (`FIELD_SCHEMA`), `src/core/rule-rows.ts`, `src/core/analyzer.ts` (`filterRequests`, `filterSessions`, `getRequestSessionMap`), `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`
> **Host:** OpenCode Desktop native GUI plugin. Local-only; no LLM/network calls.

## Overview

Data Explorer inspects field coverage and distributions across the currently filtered local OpenCode rows. It shows a filterable list of request fields and session fields with fill rates, then displays the selected field's distribution: numeric stats + histogram chart + bin table, boolean counts/rate, string top values, or array length/empty stats. An **Open in Playground** button navigates to Rule Playground (without passing the field or an expression). The data is read-only and computed locally.

## Layout and Regions

```
Data Explorer
<requestCount> requests · <sessionCount> sessions · <fields.length> field(s)
Fields
  [Filter fields…]
  Request Fields (<N>)
    [Field | Type | Fill | Description]  (scrollable table)
  Session Fields (<N>)
    [Field | Type | Fill | Description]  (scrollable table)
Distribution
  empty state / loading / error / selected field detail
```

## Controls and Fields

### Fields list

| Control | Details |
|---|---|
| Search editor | `explorerSearch` (shared Editor), key `explorer-search-field`, placeholder `Filter fields…`, magnifying-glass icon, clearable, full width. Filters fields by case-insensitive substring over `name`, `description`, and `type`. Filtered counts update in the section headings (`Request Fields (N)`, `Session Fields (N)`). |
| Request Fields table | Rows where `field.scope === "request"`; columns `Field` (mono, 170), `Type` (110), `Fill` (90), `Description` (full). Row id `<name>-<index>`; `maxHeight: 320`; `selectedKey: <selected>-0`; row press calls `selectExplorerField(row.name)`. Empty message: `No fields loaded for this filter.` when no fields at all, else `No request fields match the search.` |
| Session Fields table | Rows where `field.scope !== "request"` (in practice session fields; `both` would also land here); columns same as above. `maxHeight: 240`; row press selects field. Empty message `No session fields match the search.` |
| Fill column | `Math.round(fillRate(field))% filled`; `fillRate` uses `field.fillRate` when finite, else `nonEmpty / total * 100` (0 when total 0). No color thresholds in the current GUI. |

### Distribution detail

- Nothing selected → empty state `Select a field to explore its distribution.`
- `status === "loading"` → loading view `Loading <selectedField>`.
- `status === "error"` → error view showing `error ?? "Failed to load field distribution"` with Retry calling `selectExplorerField(selectedField)`.
- Otherwise detail header: field name (mono semibold), type badge (subtle mono) when known, scope badge (neutral) when field metadata has scope, spacer, **Open in Playground** (`explorer-open-playground`, small outline) → `navigate("playground")`. Description below header if present.
- Field metadata resolution: find by name in the page's loaded `fields` list, else use `detail.field`; type/scope come from that metadata.

Type-specific body (first matching branch):
| Condition | Rendered content |
|---|---|
| `stats !== null && stats !== undefined` | Stat cards **Min**, **P25**, **P50**, **Avg**, **P75**, **Max** (`formatNum` for numeric stats; Avg uses `String(stats.avg)`); if histogram non-empty, `ui.chart` kind `bar`, labels = bin labels, series `Count` (values = counts, color `accent`, height 150) plus table `Bin | Count`; if histogram empty, text `No histogram bins.` |
| `trueCount !== undefined || falseCount !== undefined` | Stat cards **True**, **False**, **True rate** (`formatPct(trueRate)`). |
| `topValues !== undefined || uniqueCount !== undefined` | Text `<uniqueCount ?? topValues.length> unique value(s) · <count> non-null`; table `Value | Count | %` with `pct: formatPct(entry.pct)`. Empty table message `No values to show.` |
| `avgLength !== undefined || emptyCount !== undefined` | Stat cards **Avg length** (`String(avgLength ?? 0)`), **Empty count** (`formatNum`), **Empty rate** (`formatPct`). |
| otherwise | Text `Distribution summary is not available for this field type (<type>). Non-null count: <count>.` |

## Data and Backend Semantics

### RPCs

| RPC | Input | Output |
|---|---|---|
| `getDataExplorerFields` | `{ filter: {fromDate?, toDate?, workspaceId?} }` (shell wraps global filter) | `{ fields: Array<FieldInfo & { nonEmpty, total, fillRate }>, requestCount, sessionCount }` |
| `getDataExplorer` | `{ field: string, filter: flat global filter }` | type-specific detail or `{ error }` |

When the app loads the explorer page, `shell-controller.ts` accepts either an array (wraps as `{fields: raw}`) or an object with `fields`, preserving numeric `requestCount`/`sessionCount` when present.

### Fields and row scopes

`VISIBLE_FIELD_SCHEMA` is `FIELD_SCHEMA` filtered to exclude `harness` (39 fields: 29 request scope, 10 session scope). Request fields include `messageText`, `responseText`, `messageLength`, `responseLength`, `isCanceled`, `agentName`, `agentMode`, `modelId`, `toolsUsed`, `editedFiles`, `referencedFiles`, `slashCommand`, `variableKinds`, `customInstructions`, `skillsUsed`, token counts, `reasoningEffort`, `workType`, `humanTurn`, etc. Session fields include `sessionId`, `workspaceId`, `workspaceName`, `location`, `creationDate`, `lastMessageDate`, `requestCount`, `requests`, `hasDevcontainer`, `customInstructionsBytes`.

- For a field with `scope === "request"`, rows are `toRuleRequestRows(filteredRequests, requestSessionMap)` — copies each request with its session's `harness` and derived `humanTurn` (no mutation).
- For `scope !== "request"` (session/both), rows are raw filtered sessions.
- Filtering: `filterRequests` filters by date range (inclusive local-date compare), workspace id/name, internal harness (not exposed in UI); `filterSessions` filters by workspace and last activity in range. A request whose session is filtered out still resolves its session via `getRequestSessionMap`.
- `getDataExplorerFields`: for each visible field, `values = rows.map(r => r[field.name]).filter(v => v != null && v !== "" && v !== 0)`; `nonEmpty = values.length`; `total = rows.length`; `fillRate = total > 0 ? Math.round(nonEmpty / total * 100) : 0`. Note `false`, empty arrays, and empty objects count as filled; `0` and empty string do not. Returns `{fields, requestCount: reqs.length, sessionCount: sessions.length}`.

### Detail calculations (`getDataExplorer`)

- `fieldName` empty/not a string → `{error:"No field specified"}`.
- Unknown field (including hidden `harness`) → `{error:"Unknown field: <name>"}`.
- `values = rows.map(r => r[fieldName]).filter(v => v != null)` (keeps `0`; removes null/undefined).
- `number` / `number | null`: non-numbers coerced to `0`, drop `NaN`, ascending sort. `stats = null` if empty; else `{min, max, avg (1 decimal), p25/p50/p75}` using `nums[Math.floor(n * p)]`. Histogram (`buildNumericHistogram(nums, 10)`): empty → `[]`; `min === max` → one bin `{label:String(min), count:n}`; else 10 bins with `step=(max-min)/10`, `lo=min+i*step`, `hi=i===9 ? max+1 : min+(i+1)*step`, count of values `lo <= v < hi`, label `${Math.round(lo)}-${Math.round(hi)}`. Response includes `{field, count, stats, histogram}`.
- `boolean`: `trueCount` counts strict `true`; `falseCount = values.length - trueCount`; `trueRate = values.length > 0 ? Math.round(trueCount/values.length*1000)/10 : 0`. Returns `{field, count, trueCount, falseCount, trueRate}`.
- `string`: `toDisplayText` stringifies strings/numbers/booleans, skips others; builds frequency map skipping empty strings; top 20 sorted count descending; each `{value, count, pct}` where `pct = round(count / values.length * 1000) / 10` (denominator includes all non-null values); returns `{field, count, uniqueCount: freqMap.size, topValues}`.
- `string[]` / `object[]`: lengths = array length or 0; `avgLength` 1 decimal; `emptyCount` where length 0; `emptyRate` 1 decimal. Returns `{field, count, avgLength, emptyCount, emptyRate}`.
- Other fields (e.g. `object`): `{field, count}` only; UI shows the fallback distribution summary.

## States and Edge Cases

- Page loading/error/refresh are handled by the shell; initial fetch failure appears in the shell error view with Retry.
- 0 filtered rows: header shows `0 requests · 0 sessions`; all fields show `0% filled`; numeric detail yields `stats:null`, `histogram:[]`; boolean returns 0/0/0; string returns 0 unique/topValues; array returns zeros.
- Field search filters both tables and their counts; selected field/detail is not cleared by search. Changing global filter resets selection/detail (`resetExplorer()` in `app.ts`), clears cache, and refetches fields.
- Rapid field clicks are sequence-guarded with `explorerSeq`; stale detail responses are ignored. Clicking the same field again refetches.
- `Open in Playground` only navigates; it does not pass field name or seed an expression.
- Histogram labels can repeat due to rounding; `stats.avg` is already rounded by server. String `%` denominator can include values skipped from frequency counting (e.g. empty strings after non-null filter), so percentages can sum below 100%.
- No pagination/limit beyond scroll viewport heights; distribution computes synchronously over all filtered rows.

## Privacy / Network / LLM

- Fully local, read-only analysis over parsed OpenCode session data; no network calls, no LLM, no writes.
- Does not render raw prompt/response text; only aggregate counts/stats/top values (which can include short string field values like `workType`, `agentMode`, etc.).

## Deferred / Upstream-Only

- Fill-rate color thresholds (green >80 / yellow >40 / red otherwise) and active field styling beyond table selected key.
- Passing the selected field/expression to Rule Playground (or pre-filling the expression).
- Rich distribution extras from upstream (additional percentiles/charts/sampling, pagination, ad-hoc row filters, field documentation panels).
- Local range/workspace filters on the page (only global shell filters exist).

## Recreation Checklist / File Map

- [ ] Register `explorer` page id/label/group/icon; shell fetches `getDataExplorerFields({filter})` and normalizes array/object payload.
- [ ] Implement `renderExplorerPage`: header counts, search editor filtering name/description/type, Request/Session field tables with `name-index` row ids and row press, fill column, and Distribution detail view with all branches.
- [ ] Implement `selectExplorerField(name)` with `explorerSeq` guard calling `getDataExplorer({field, filter})`; store loading/done/error detail; reset on global filter change.
- [ ] Backend: expose `getDataExplorerFields` and `getDataExplorer` with visible schema (exclude `harness`), row scope selection, fill-rate filter, numeric/boolean/string/array/object calculations, error strings.
- [ ] Keep `Open in Playground` navigation action (`navigate("playground")`).
- [ ] Tests: field list counts/scope split, search filtering, number stats/histogram chart and table values, boolean/string/array/object branches, error/empty states, fill-rate edge cases (`false`, `0`, empty arrays), `harness` hidden/unknown error, filter propagation and reset (`tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`).
