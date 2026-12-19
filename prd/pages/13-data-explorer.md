# 13. Data Explorer

> **Section:** Improve (docs weight 40; route exists in the webview router, but no link to it exists in the shipped sidebar — see "Business Rules and Edge Cases")
> **Route key:** `data-explorer`
> **Source files:** `src/webview/page-data-explorer.ts`, `src/webview/panel-rpc.ts` (`getDataExplorerFields`, `getDataExplorer`, `pickRows`, `explorerRows`), `src/core/dsl/schema.ts` (`FIELD_SCHEMA`), `src/core/rule-rows.ts` (`toRuleRequestRows`), `src/core/types/session-types.ts`, `src/webview/app.ts`, `src/webview/styles-pages.css`, `docs/content/improve/data-explorer.md`
> **Host availability:** Available in VS Code webview and Copilot app canvas host (RPCs are served by shared `panel-rpc` handlers; no language-model access or host gating). The page operates on local session data with the shell's active date/workspace/harness filter.

## Overview

The Data Explorer lets users inspect the fields available to detection rules on their own data. It shows how many rows the active filter contains, lists every request field and session field with a fill rate (how often the field has a non-null/non-empty/non-zero value), and lets the user click a field to see its distribution: min/max/quartiles and a 10-bin histogram for numbers, true/false counts for booleans, the top 20 values with counts and percentages for strings, and average length / empty rate for arrays.

It is a diagnostic tool for rule authoring and false-positive debugging: users can verify whether a harness actually populates a field, where thresholds should sit, and how distributions differ across workspaces/harnesses. The only action is an "Open in Playground" button for the selected field (which in the current implementation just navigates to the Rule Playground page without passing the field).

## Layout and Regions

The page uses a single grid layout (`280px 1fr`, gap 1.5rem) that collapses to one column below 768px.

```
+--------------------------------------------------------------------------------------+
| Data Explorer                                                                        |
| 1,234 requests, 56 sessions                                                          |
+--------------------------------------------------------------------------------------+
| [Filter fields...                                                                ]   |
+-------------------------------+------------------------------------------------------+
| REQUEST FIELDS (29)           | Select a field to explore its distribution          |
|  messageText                  |                                                      |
|  User message text            |   (after clicking a field:)                          |
|  string          100% filled  |   messageLength                                      |
|  ...                          |   number — User message length in characters         |
| SESSION FIELDS (11)           |   +-----+ +-----+ +-----+ +-----+ +-----+ +-----+    |
|  sessionId                    |   | Min | | Max | | Avg | | P25 | | P50 | | P75 |    |
|  ...                          |   +-----+ +-----+ +-----+ +-----+ +-----+ +-----+    |
|                               |   [histogram bars: label | bar | count]             |
|                               |   [or True/False/True Rate]                         |
|                               |   Top Values (N unique) table Value | Count | %     |
|                               |   [or Avg Length / Empty cards]                      |
|                               |   [Open in Playground]                               |
+-------------------------------+------------------------------------------------------+
```

Styling details: sidebar `max-height: 70vh` with vertical scroll; active field item has blue border and hover background; header h3 section labels are uppercase muted 12px; detail pane `min-height: 200px`; stat cards grid `auto-fill, minmax(100px, 1fr)`; histogram bar rows show an 80px right-aligned label, an 18px-high blue bar whose width is relative to the largest bin, and the raw count.

### Region List

1. **Header** — `<h2>Data Explorer</h2>` plus subtitle `"{requestCount} requests, {sessionCount} sessions"` (localized counts).
2. **Field search** — full-width text input `#explorer-filter` with placeholder "Filter fields...".
3. **Field list sidebar** (`#explorer-field-list`) — "Request Fields (N)" section, then "Session Fields (N)" section, each containing clickable field items.
4. **Detail pane** (`#explorer-detail`) — empty state until a field is selected; then spinner, error, field header, type-specific stats/tables, and "Open in Playground" action.

## Controls and Fields

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Filter fields... | Text input (`#explorer-filter`) | Empty | Case-insensitive substring match against field `name` and the `.field-desc` description text | `input` event hides non-matching `.explorer-field-item` elements across both sections. Section headings and counts are not updated. Matching description text is not highlighted. |
| Field item | Clickable div `.explorer-field-item[data-field=<name>]` | None selected | One of 40 `FIELD_SCHEMA` fields | Displays field name (`.field-name`), description (`.field-desc`), type (`.field-type`), and `"{fillRate}% filled"` colored green if `fillRate > 80`, yellow if `> 40`, otherwise red. Click removes `.active` from all items, adds `.active` to the clicked item, and loads `getDataExplorer`. |
| Request Fields heading | `<h3>` | — | Shows `Request Fields ({count})` where count is fields with `scope === 'request'` (29) | Rendered before the 29 request field items. |
| Session Fields heading | `<h3>` | — | Shows `Session Fields ({count})` where count is fields with `scope !== 'request'` (11: 10 session + `harness` scope `both`) | Rendered after request fields. Comment in code: `both` fields (harness) are logged per session; rules can also read them on request rows. |
| Open in Playground | Secondary button (`data-action="playground"`, `data-field=<fieldName>`) | — | — | Click handler calls `document.querySelector<HTMLElement>('[data-page="rule-playground"]')?.click()`. It does not pass the field name or expression. Because the shipped sidebar has no `data-page="rule-playground"` element, this currently does nothing in the packaged dashboard; in the E2E harness it navigates to an empty Rule Playground. |

### Detail Pane Content by Field Type

| Field type(s) | Displayed sections | Formatting |
|---|---|---|
| `number`, `number \| null` | Header; 6 stat cards: Min, Max, Avg, P25, P50, P75 (only when `stats` non-null); histogram bars (only when non-empty) | Stat values passed through `toLocaleString()` by `MiniStat`; Avg is already rounded to one decimal host-side. Histogram: one row per bin with label, bar width `bin.count / maxCount * 100%` (blue), raw count. |
| `boolean` | Header; 3 stat cards: True, False, True Rate | True Rate string is `${trueRate}%` (value is a number like `60` or `33.3`). Cards shown when `trueCount !== undefined` (host always sends it for booleans). |
| `string` | Header; "Top Values (`{uniqueCount}` unique)" heading and 3-column table: Value, Count, % | Table rendered only if `topValues.length > 0`. Percent cell rendered as `${pct}%`. Up to 20 rows. |
| `string[]`, `object[]` | Header; 2 stat cards: Avg Length, Empty | Empty card value is `${emptyRate ?? 0}%`. Shown when `avgLength !== undefined` (host sends both for these types). |
| `object` | Header only; Open in Playground button | Host returns `{ field, count }` only; no stats rendered. |
| Error response (`data.error`) | `<div class="error-msg">{error}</div>` | Replaces the spinner/previous content. |
| Loading | `.loading-spinner` centered in detail pane | Rendered immediately on click before RPC resolves. |

## Data Displayed

### Header Counts

- `requestCount` = number of requests returned by `Analyzer.filterRequests(filter)` (length of filtered request array), localized with `toLocaleString()`.
- `sessionCount` = number of sessions returned by `Analyzer.filterSessions(filter)`, localized.

### Field List Items

For each of the 40 `FIELD_SCHEMA` entries the host returns `{ name, type, description, scope, example?, nonEmpty, total, fillRate }`.

Fill-rate computation in `getDataExplorerFields`:
1. Rows are chosen by `explorerRows(field, () => requestRows, sessions)`:
   - `scope === 'request'` → `requestRows()` = `pickRows('requests', reqs, sessions, sessionOf)` = `toRuleRequestRows(reqs, sessionOf)` (copies each request with its session's `harness` and derived `humanTurn`).
   - `scope === 'session'` or `scope === 'both'` → the raw `sessions` array.
2. `values = rows.map(r => r[field.name]).filter(v => v != null && v !== '' && v !== 0)`.
3. `nonEmpty = values.length`; `total = rows.length`; `fillRate = total > 0 ? Math.round((nonEmpty / total) * 100) : 0`.

Important fill-rate consequences (verified in code):
- `null` / `undefined`, empty string `''`, and numeric `0` are treated as **not filled**.
- `false` (boolean) is **treated as filled** (it is not `null`, `''`, or `0` in strict comparison).
- Empty arrays `[]` and empty objects `{}` are **treated as filled** because only the value itself is tested, not its length.
- Fields whose scope is `both` (only `harness`) are measured over sessions, not requests.
- The color thresholds are strict: >80 green, >40 yellow, else red (so exactly 80% is yellow; exactly 40% is red).

Fields displayed are exactly `FIELD_SCHEMA` (40 fields). Session type fields not in schema (e.g. `endReason`, `forkedFromId`, `modelUsage`) are not shown. See appendix §4 for the complete field schema.

### Number Statistics and Histogram (`getDataExplorer`)

Inputs: `values = rows.map(r => r[fieldName]).filter(v => v != null)` (null/undefined removed; `0` kept).
- `nums = values.map(v => typeof v === 'number' ? v : 0).filter(n => !Number.isNaN(n)).sort(ascending)`.
  - Non-number, non-null values (e.g. strings, booleans, arrays) are coerced to `0` and included.
- `stats` (null if `nums.length === 0`):
  - `min = nums[0]`
  - `max = nums[nums.length - 1]`
  - `avg = Math.round(sum / n * 10) / 10` (one decimal)
  - `p25 = nums[Math.floor(n * 0.25)]`
  - `p50 = nums[Math.floor(n * 0.50)]`
  - `p75 = nums[Math.floor(n * 0.75)]`
  - Note percentile indices use floor and can repeat/interpolate nothing (for `n=1`, all equal `nums[0]`).
- `histogram = buildNumericHistogram(nums, 10)`:
  - Empty array → `[]`.
  - If `min === max` → one bin `{ label: String(min), count: n }`.
  - Otherwise `step = (max - min) / 10`; for `i = 0..9`: `lo = min + i*step`, `hi = i === 9 ? max + 1 : min + (i+1)*step`, count = number of nums with `lo <= v < hi`, label = `${Math.round(lo)}-${Math.round(hi)}`. Ten bins are always returned (some may have count 0). The UI renders all bins including zero-count bars (minimum 2px width due to CSS `min-width: 2px`).
- Response also includes `count = nums.length` (not shown in UI).

### Boolean Statistics

Inputs: `values` = non-null values.
- `trueCount = values.filter(v => v === true).length` (strict boolean true).
- `falseCount = values.length - trueCount` (any non-`true` non-null value counts as false).
- `trueRate = values.length > 0 ? Math.round((trueCount / values.length) * 1000) / 10 : 0` (percent, one decimal).
- Response includes `count = values.length` (not shown).

### String Statistics

Inputs: `values` = non-null values.
- `freqMap`: for each value, `toDisplayText(v)` (strings as-is; numbers/booleans stringified; other types ignored), empty strings skipped; frequency counted.
- `topValues`: entries sorted by count descending, top 20, each `{ value, count, pct }` where `pct = Math.round((count / values.length) * 1000) / 10`. Denominator is all non-null values, including values that stringified to empty and were skipped from counting (e.g. `false` becomes `"false"` and is counted; objects/arrays are skipped but still count in denominator).
- `uniqueCount = freqMap.size`.
- Response includes `count = values.length` (not shown).
- UI heading "Top Values (`uniqueCount` unique)" only appears when topValues is non-empty.

### Array Statistics (`string[]`, `object[]`)

Inputs: `values` = non-null values.
- `lengths = values.map(v => Array.isArray(v) ? v.length : 0)`.
- `avgLength = lengths.length > 0 ? Math.round(sum(lengths) / lengths.length * 10) / 10 : 0`.
- `emptyCount = lengths.filter(l => l === 0).length`.
- `emptyRate = lengths.length > 0 ? Math.round((emptyCount / lengths.length) * 1000) / 10 : 0`.
- Response includes `count`, `emptyCount` (neither displayed).

### Object Fields

Host returns `{ field, count }` where `count` is the number of non-null values; UI displays only the field header and the Playground button.

### Response Shape Reference (`ExplorerDetailResult`)

```
{
  error?: string,
  field: { name, type, description, scope, example? },
  count: number,
  stats?: { min, max, avg, p25, p50, p75 } | null,      // numbers
  histogram?: Array<{ label: string, count: number }>,   // numbers
  trueCount?: number, falseCount?: number, trueRate?: number, // booleans
  uniqueCount?: number, topValues?: Array<{ value, count, pct }>, // strings
  avgLength?: number, emptyCount?: number, emptyRate?: number,   // arrays
}
```

## Interactions

### Page Load

- `renderDataExplorer(content, filter)` calls `getDataExplorerFields(filter as Record<string, unknown>)` once.
  - Host validates the filter with `validateDateFilter` (accepts `fromDate`, `toDate`, `workspaceId`/legacy `workspace`, `harness`).
  - Computes all 40 field summaries from filtered requests and sessions, plus `requestCount` and `sessionCount`.
- Renders header with counts, search input, field sidebar split into Request Fields and Session Fields, and an empty detail pane with "Select a field to explore its distribution".
- Wires click handlers for `.explorer-field-item` and the search input.
- No loading indicator is rendered for the initial fields fetch (the app-level page loader shows a spinner while any page renders).
- If the initial RPC fails, the page render rejects (caught by the app's `withErrorBoundary('Data Explorer', ...)` wrapper) rather than showing an inline error.

### Scenario: Search Fields

| Step | Detail |
|---|---|
| Trigger | User types in "Filter fields...". |
| Behavior | On each `input`, lowercases query, iterates `.explorer-field-item`, computes `name` (from `dataset.field`) and `.field-desc` text lowercased, sets `display = ''` if either includes the query, else `'none'`. |
| Edge cases | Empty query shows all. Section headings remain visible even when all items in a section are hidden; counts in headings do not change. Active selection/detail pane is unaffected. |

### Scenario: Explore a Field

| Step | Detail |
|---|---|
| Trigger | Click a field item in sidebar. |
| Behavior | Removes `.active` from all items; adds `.active` to clicked item; replaces detail pane with spinner; calls `getDataExplorer({ field: fieldName, filter })`. |
| Success | Renders field header (`name`, `type — description`), type-appropriate sections (see table above), and "Open in Playground" button. |
| Host error (`data.error`) | Renders `<div class="error-msg">{error}</div>` (possible messages: `"No field specified"`, `"Unknown field: <name>"`). |
| RPC rejection / timeout | Not caught by the click handler; webview RPC timeout is 120,000 ms. Spinner remains if the promise rejects. |
| Race condition | Rapid clicks can issue overlapping `getDataExplorer` calls; there is no request sequencing/cancellation, so the last response to resolve overwrites the pane regardless of which field is marked active. |

### Scenario: Open in Playground

| Step | Detail |
|---|---|
| Trigger | Click **Open in Playground** in the detail pane. |
| Behavior | `onClick` clicks the first element matching `[data-page="rule-playground"]` (In Preact markup it is attached as `onClick`; `data-action="playground"` and `data-field` are set but not read by any global handler). |
| Result | In the shipped webview there is no such nav element, so nothing happens. In the E2E harness it navigates to the Rule Playground with no field preloaded or expression inserted. |

### Filter Changes

- Changing the shell's workspace selector or harness selector calls `renderPageLater(currentPage)`, which re-runs `renderDataExplorer` with the new `currentFilter`. The page resets: search text cleared, no field selected, detail empty, all stats recomputed for the new filter.
- The filter is not displayed on the page itself (only in the shell sidebar).

### No Modals/Drawers/Pagination

There are no modals, drawers, pagination, sorting controls, or export actions on this page.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getDataExplorerFields` (`panel-rpc` → `Analyzer.filterRequests/filterSessions/getRequestSessionMap`, `pickRows`, `explorerRows`) | Page load, filter change (via rerender) | `DateFilter` object passed directly (not wrapped in `{filter}`); validated by `validateDateFilter(params \|\| {})` | `{ fields: Array<FieldInfo & { nonEmpty, total, fillRate }>, requestCount: number, sessionCount: number }` | One summary per `FIELD_SCHEMA` entry. Request-scope fields read request rows (with derived harness/humanTurn); session/both fields read sessions. |
| `getDataExplorer` (`panel-rpc` → `Analyzer.filterRequests/filterSessions/getRequestSessionMap`, `pickRows`, `explorerRows`) | Click a field item | `{ field: string, filter?: DateFilter }` | Success payload by field type (see response shape); error `{ error: string }` | Missing/empty field → `"No field specified"`; unknown field → `"Unknown field: <name>"`. Applies active date/workspace/harness filter; computed synchronously over all rows (no sampling or cap). |
| `getFieldSchema` | Not called by this page (schema is embedded in host field summaries) | none | `{ fields: FIELD_SCHEMA }` | Data Explorer gets field metadata from `getDataExplorerFields` spread of `FIELD_SCHEMA`. |
| `evaluateExpression` / `compileNlRule` | Not called by this page | — | — | Reached only indirectly via Rule Playground after navigation. |

Data dependencies:
- `FIELD_SCHEMA` in `src/core/dsl/schema.ts` is the single source for field names, types, descriptions, scopes.
- `explorerRows(field, requestRows, sessions)` decides row source from `field.scope`.
- `pickRows` recognizes `scope === 'sessions' || scope === 'session'` as session rows; Data Explorer always passes `'requests'` for request rows.
- `toRuleRequestRows` never mutates requests; it copies and adds `harness` (session harness, or carried harness, else `''`) and `humanTurn` (`false` when request `nonHumanKind` is set or carried `humanTurn` false; otherwise carried boolean or `true`).
- Date filtering: `filterRequests` keeps requests whose timestamp falls in `[fromDate, toDate]` (inclusive date-string compare, local date via `toDateStr`), by workspaceId/name and harness; `filterSessions` filters sessions by workspace/harness and last activity in range. A request's session can be filtered out while the request remains; `pickRows` uses `getRequestSessionMap()` (all sessions) so harness still resolves. Tests verify this (`panel-rpc.test.ts` "keeps the harness of requests whose session the filter drops").

## Page Relationships

- **Inbound:**
  - E2E harness nav link `<a data-page="data-explorer">Data Explorer</a>` (Explore group).
  - Docs Improvement/Features indexes link to the Data Explorer docs page.
  - No link in the shipped dashboard sidebar (`src/webview/dashboard-shell.ts`), so in the packaged extension the route is not reachable from normal navigation.
- **Outbound:**
  - "Open in Playground" attempts to click a `[data-page="rule-playground"]` element; no parameter passing.
  - No other links.
- **Data coupling:** Reads the same filtered dataset and filter state as all other pages (date/workspace/harness shell filters; workspace selector only offers workspaces matching selected harness). Field definitions match the Rule Playground / DSL Reference (`FIELD_SCHEMA`). No write operations.

## Business Rules and Edge Cases

- **Navigation gap:** `dashboard-shell.ts` has no Explore group and no links to `data-explorer`/`rule-playground`; only `tests/e2e/harness.html` defines them. The route is registered in `app.ts` (`case 'data-explorer'`), and `normalizePageForFeatureFlags` does not gate it. Docs index pages list Data Explorer as a feature. Reimplementers must decide whether to expose it in the sidebar.
- **Docs vs code discrepancies:**
  - Docs say the page shows "two columns of fields -- one for `SessionRequest` and one for `Session`" with a "distribution summary (top values, min/max, or counts where appropriate)" and "sample size" on each field row. Actual UI: a single left sidebar with two stacked sections, each item showing only name, description, type, and fill rate; distribution and counts require clicking the field and appear in the right detail pane.
  - Docs say "All distributions respect the active date and workspace filters" — true, plus harness filter (shell `DateFilter` includes `harness`).
  - Source comment says "run ad-hoc filters" and the docs index says the same, but the page has only a text search over field names/descriptions; there is no ad-hoc expression filter input (that capability lives in Rule Playground via `evaluateExpression`).
  - Docs say `humanTurn` shows how many turns the user typed (`true`) and how many were harness/agent/autopilot/parent (`false`) — matches the boolean detail (True/False/True Rate cards), except null `humanTurn` values (if any) are excluded.
- **Fill-rate edge cases:** zero numeric values, empty strings, and null/undefined are excluded from `nonEmpty`; `false`, empty arrays, empty objects, and `NaN` (for numeric fields) count as filled because the filter is `v != null && v !== '' && v !== 0`. Array fields therefore commonly show 100% filled even when every request has no array entries; this is the biggest misleading edge case for rule authors. Also `getDataExplorer` detail includes `0` and coerces non-number values to `0` for number fields, so stats differ from the fill-rate filter.
- **Data scope for `both`:** `harness` (scope `both`) is displayed in the Session Fields group and measured/statted over sessions only, even though request rows also carry `harness`. `toRuleRequestRows` adds `harness` and `humanTurn` to request rows; `humanTurn` has scope `request` and is measured over request rows.
- **No request-level `humanTurn` on session rows:** session rows lack `humanTurn`; the page follows schema scope.
- **Empty/error/loading states:**
  - No data (0 rows): header shows `0 requests, 0 sessions`; all field summaries have `total=0, fillRate=0` (red). Clicking a number field returns `stats: null, histogram: []` (header + button only); boolean returns `trueCount:0, falseCount:0, trueRate:0`; string returns `count:0, uniqueCount:0, topValues:[]`; array returns `avgLength:0, emptyCount:0, emptyRate:0`.
  - Empty expression not applicable.
  - Unknown field error only via direct RPC; UI only presents known fields.
  - Loading: spinner in detail while fetching; no skeleton in sidebar.
- **Field type edge cases:**
  - `timestamp`, `creationDate`, `lastMessageDate` are `number | null`; numbers with `0` are included in detail stats because only null removed, but excluded from fill rate.
  - String top-values `%` denominator includes non-null values whose display text was empty (e.g. `''` is counted in `values`, skipped in `freqMap`, so percentages can sum to less than 100%).
  - Boolean false count includes any non-true non-null value; true rate one decimal.
  - Histogram labels can repeat due to rounding (`Math.round`) and the last bin's upper label is `max+1` before rounding; bars use relative width not a shared scale label.
- **Privacy:** All statistics are computed locally from parsed session data (no network calls, no LLM). The page does not expose raw `messageText`/`responseText` contents beyond aggregate counts in field stats; examples are not shown here.
- **Accessibility/keyboard:** Field items are `<div>` elements with click handlers, not `<button>`/`option` roles; no tabindex, keydown, or arrow-key navigation. Search input is a plain text input. No aria-live for loading/errors. Stat cards are visual divs. No keyboard shortcuts evidenced.
- **Performance:** Each `getDataExplorerFields` iterates all filtered rows and all 40 fields; `getDataExplorer` maps all rows and sorts values (O(n log n)) per click. No pagination/limit; large datasets may be slow. Histogram counts filter sorted array for each of 10 bins (O(10n)).

## Recreation Checklist

- [ ] Add route case `data-explorer` rendering the page with the shell's current `DateFilter`.
- [ ] Load `getDataExplorerFields(filter)`; show header counts and two sidebar sections: Request Fields (scope === 'request') and Session Fields (scope !== 'request').
- [ ] Render each field item with name, description, type, `{fillRate}% filled` colored green (>80), yellow (>40), red otherwise.
- [ ] Compute fill rate host-side exactly as `nonNull && !== '' && !== 0` over request rows (with harness/humanTurn) for request scope and sessions for session/both scope; document/test the false/empty-array behavior or intentionally fix it (changing it would alter displayed percentages).
- [ ] Wire field search over field name and description, case-insensitive; keep headings intact.
- [ ] On click: mark active, show spinner, call `getDataExplorer({field, filter})`; render error, number stats (min/max/avg 1 decimal, p25/p50/p75 floor indices) + 10-bin histogram, boolean True/False/True Rate, string Top 20 values table with unique count, array Avg Length/Empty %, object header only.
- [ ] Include "Open in Playground" action (or fix it to pass the field/expression to Rule Playground).
- [ ] Reset page state on filter changes (rerender via app router).
- [ ] Serve RPCs from `panel-rpc` with `validateDateFilter` and `FIELD_SCHEMA`; keep `pickRows`/`explorerRows` semantics (harness from sessions in Data Explorer; harness/humanTurn from session on request rows elsewhere).
- [ ] Expose navigation (sidebar currently lacks Data Explorer link) and align docs with actual single-sidebar/detail layout and fill-rate/statistics definitions.
- [ ] Add tests for `getDataExplorer` number/boolean/string/array/object/error branches, filter propagation, fill-rate edge cases, and `humanTurn`/`harness` handling (`src/webview/panel-rpc.test.ts` currently covers harness and humanTurn).
