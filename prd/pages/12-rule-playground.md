# 12. Rule Playground

> **Section:** Improve (docs weight 30; route exists in the webview router, but no link to it exists in the shipped sidebar — see "Business Rules and Edge Cases")
> **Route key:** `rule-playground`
> **Source files:** `src/webview/page-rule-playground.ts`, `src/webview/panel-rpc.ts` (`getFieldSchema`, `getFunctionCatalog`, `getMetricList`, `evaluateExpression`, `compileNlRule`, `saveRule`), `src/webview/panel-shared.ts`, `src/webview/shared.ts`, `src/webview/app.ts`, `src/webview/styles-pages.css`, `src/core/dsl/*`, `src/core/rule-compiler.ts`, `src/core/rule-engine.ts`, `src/core/rule-parser.ts`, `src/core/rule-rows.ts`, `src/core/types/rpc-types.ts`, `docs/content/improve/rule-playground.md`
> **Host availability:** Available in the VS Code webview and the Copilot app canvas host (all RPCs used are served by shared `panel-rpc` handlers). The optional "From Description..." AI path falls back to a deterministic heuristic when the VS Code language-model API is unavailable (canvas always takes the fallback). Expression evaluation and reference browsing are local-only.

## Overview

The Rule Playground is an interactive scratchpad for the rule detection DSL. A user writes a filter expression (for example `messageLength < 30 AND messageLength > 0`), picks whether it runs over requests or sessions, and runs it against the user's real, currently filtered session data (date/workspace/harness filters from the shell). The page reports how many rows matched, the total row count, the match rate, and up to five sample text matches.

A companion reference panel lists the fields, DSL functions, and loaded metric definitions so users can look up names and click to insert them into the expression. Users can also describe a pattern in natural language to generate starter rule markdown, then save it as a personal rule. The page is intended for prototyping DSL logic before promoting it into a rule in the Rule Editor / Anti-Patterns Rules tab.

## Layout and Regions

Desktop layout is a two-column grid (`1fr 300px`, gap 1.5rem) that collapses to one column below 900px. The left column stacks the header, expression editor, results, and a hidden save area. The right column is a scrollable reference panel (`max-height: 70vh`).

```
+--------------------------------------------------------------------------------------+
| Rule Playground                                                                      |
| Test DSL expressions against your real data                                         |
+------------------------------------------------------------+-------------------------+
| [Filter Expression]                                        | [Fields] [Functions] [Metrics] |
| +--------------------------------------------------------+ | +---------------------+ |
| | messageLength < 30 AND messageLength > 0               | | | Search fields...    | |
| +--------------------------------------------------------+ | | name  type  scope   | |
| [Requests v] [Run] [From Description...]                  | | | description         | |
| (error box, hidden until error)                            | | | ...                 | |
|                                                            | | |                     | |
| Results area:                                              | | |                     | |
|  - placeholder: "Write an expression and click Run to see  | | |                     | |
|    results"                                                | | |                     | |
|  - loading spinner                                         | | |                     | |
|  - 3 stat cards: Matched | Total | Rate                    | | |                     | |
|  - "Sample Matches" list (up to 5)                         | | |                     | |
|  - NL rule preview card (after From Description)           | | |                     | |
|                                                            | | |                     | |
| Save area (hidden until a run succeeds): [Save as Rule]    | | |                     | |
+------------------------------------------------------------+-------------------------+
```

### Region List

1. **Header** — `<h2>Rule Playground</h2>` and subtitle "Test DSL expressions against your real data".
2. **Expression editor** — label "Filter Expression", 3-row monospace textarea, scope selector, Run and From Description buttons, inline error box.
3. **Results area** — initially an empty-state message; replaced by a spinner, stats + examples, an NL compilation card, or a success message.
4. **Save area** — hidden until an expression evaluation succeeds; contains "Save as Rule".
5. **Reference panel** — three tabs (Fields, Functions, Metrics); Fields has a search box; all reference items are click-to-insert.

## Controls and Fields

### Expression Editor and Results

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Filter Expression | Textarea (`#playground-expr`), monospace, resizable, `spellcheck=false` | Empty | Non-empty trimmed expression required; validated host-side by `validateExpression` (lexer/parser). No in-page syntax highlighting or autocomplete | Placeholder: `messageLength < 30 AND messageLength > 0`. Ctrl/Cmd+Enter runs the expression. Reference clicks insert text at the current selection. |
| Scope | Select (`#playground-scope`) | `requests` (label "Requests") | `requests` (label "Requests"), `sessions` (label "Sessions") | Sent as `scope` to `evaluateExpression` and `compileNlRule`. Host `pickRows` treats `sessions` or `session` as session rows and anything else as request rows. For requests, rows are copied with each request's session `harness` and derived `humanTurn`. |
| Run | Primary button (`#playground-run`, label "Run") | — | Ignored when expression is empty after trim | Calls `evaluateExpression` with `{ expr, scope, filter }` where `filter` is the shell's active date/workspace/harness filter. |
| From Description... | Secondary button (`#playground-nl`) | — | Uses browser `window.prompt('Describe the pattern you want to detect:')`; cancelled/empty prompt returns silently | Calls `compileNlRule` with `{ prompt, scope }`; renders generated markdown preview and "Use This Rule". |
| Error box | Div (`#playground-error`) | Hidden | Text content = error string | Shown on expression errors or NL compilation errors; hidden when a run starts. |
| Save as Rule | Primary button (`#playground-save`) inside `#playground-save-area` | Area hidden | Visible after any successful evaluation | Calls `compileNlRule` with prompt = last evaluated expression and current scope, substitutes the expression into the generated markdown's `# Filter` section, then calls `saveRule`. |
| Sample Matches | List of monospace text boxes | Hidden if no examples | Up to 5 examples | Each example is the first non-empty string among `messageText`, `workspaceName`, `sessionId`, truncated to 100 characters. |

### Reference Panel

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Reference tabs | Three buttons `.ref-tab` | Fields active | Fields, Functions, Metrics | Switches visible `.playground-ref-content` (`#ref-fields`, `#ref-functions`, `#ref-metrics`). |
| Search fields... | Text input (`#ref-field-search`) | Empty | Case-insensitive substring match against the full text of each field item (name, type, scope, description) | Only present on the Fields tab; hides non-matching `.ref-item` rows. Does not affect the Functions/Metrics tabs. |
| Field item | Clickable div `.ref-item[data-insert=<field name>]` | — | — | Shows field `name`, `type`, `scope`, `description`. Click inserts the raw field name at the textarea cursor. |
| Function item | Clickable div `.ref-item[data-insert=<name>()>]` | — | — | Grouped under category headings (`<h4>`). Shows `signature` (in `<code>`) and `description`. Click inserts `name()` at the cursor. Functions without a category fall into `utility`. |
| Metric item | Clickable div `.ref-item[data-insert=<filterExpr>]` | — | — | Shows metric `id`, `${name} (${scope})`, and `filterExpr`. Click inserts the metric's filter expression at the cursor. |

### NL Compilation Result Card

| Element | Format | Notes |
|---|---|---|
| Badge | `LLM Generated` when `usedLlm === true`, else `Heuristic Template` | Badge is styled purple (`nl-badge`). |
| Notes | `notes[]` strings joined with `\n` rendered in `.nl-notes` | Ledger of fallback reasons (e.g. "LLM unavailable: ...", "LLM produced invalid rule markdown; falling back to heuristic."). Hidden when empty. |
| Markdown preview | `<pre class="nl-preview">` showing `markdown` verbatim | Max height 300px, scrollable. |
| Use This Rule | Primary button (`#nl-use`) | Calls `saveRule({ markdown })`; on `saved.ok` replaces the results area with "Rule saved. Switch to Rule Editor to view it." No visible error path if save fails. |

## Data Displayed

### Evaluation Result Cards

| Card | Value | Formatting / Rule |
|---|---|---|
| Matched | `result.matched ?? 0` | `toLocaleString()` |
| Total | `result.total ?? 0` | `toLocaleString()` |
| Rate | `result.ratio` + `%` | One decimal percent (host rounds `matched/total * 100` with `Math.round(ratio * 1000) / 10`, e.g. `33.3%`, `100%`). Value color is red when `ratio > 30`, otherwise green (exactly 30 is green). |

Host evaluation semantics:
- Empty trimmed expression → error `"Empty expression"`.
- Lex/parse failure → error message from `validateExpression` (e.g. `Lex error at position …` / `Parse error at position …`).
- `matched` = rows for which compiled filter evaluates truthy; runtime evaluation errors inside a row return `false` (no match), not an error.
- `total` = number of rows in scope after applying the active date/workspace/harness filter.
- `ratio` = `rows.length > 0 ? matched.length / rows.length : 0`, converted to a percentage to one decimal.
- `examples` = first 5 matched rows mapped by `firstNonEmptyText(messageText, workspaceName, sessionId).substring(0, 100)`.

### Reference Catalog Data

- **Fields** come from `FIELD_SCHEMA` (40 entries: 29 request, 10 session, 1 both). Each item displays `name`, `type` (`number | null`, `string`, `boolean`, `string[]`, `object`, `object[]`), `scope` (`request`, `session`, `both`), and `description`. See `appendix/rule-dsl-and-rules.md` §4 for the complete table.
- **Functions** come from `FUNCTION_CATALOG` (39 entries) with `name`, `signature`, `description`, `category` (`string`, `math`, `date`, `array`, `object`, `utility`). The visible catalog is smaller than the interpreter's actual dispatch table (89 functions). See appendix §5.
- **Metrics** come from `getMetricList()` → `getAllMetrics()` for every loaded `.metric.md` across built-in/personal/project layers: `id`, `name`, `scope` (`requests` or `sessions`), `tags`, `filterExpr`, `aggregationExpr`, `source` (`built-in`, `personal`, `project`). The UI displays only id, name, scope, and filter expression; clicking inserts `filterExpr`.

### NL Compilation Result

`compileNlRule` returns `{ markdown, valid, usedLlm, notes }` (wire type unknown; page consumes `{ error?, markdown?, usedLlm?, notes? }`). `valid` is `!!result.rule` after `parseRule(markdown)` and is not displayed. When the LLM path fails, `markdown` is still the heuristic template (unless the error occurred unexpectedly), `usedLlm=false`, and `notes` explains the fallback.

## Interactions

### Page Load

- On route render, the page fires three parallel RPCs: `getFieldSchema`, `getFunctionCatalog`, `getMetricList`. It uses `?.fields ?? []`, etc., so a missing collection renders an empty list.
- The reference panel renders the full field list in schema order (request fields first, then session/derived), function groups in catalog order, and metrics in registry order.
- Initial state: expression empty, scope Requests, results area shows "Write an expression and click Run to see results", error hidden, save area hidden. There is no field-detail or saved-expression persistence; navigating away and back resets the page.
- Changing the shell's workspace or harness filter re-renders the current page (`renderRulePlayground(content, currentFilter)`), resetting editor and results.

### Scenario: Run Expression

| Step | Detail |
|---|---|
| Trigger | Click **Run** or press Ctrl/Cmd+Enter inside the textarea. |
| Validation | Trimmed expression must be non-empty (empty returns immediately with no feedback). Host validates syntax via `validateExpression`. |
| Behavior | Error box hidden; results area replaced with a spinner; RPC `evaluateExpression` with `{ expr, scope, filter }`. |
| Success | Renders Matched/Total/Rate stat cards; renders "Sample Matches" if `examples.length > 0`; shows the Save area. |
| Failure (`result.error`) | Error box shows message; results area cleared; Save area hidden. |
| Failure (RPC rejection/timeout) | Not caught in the page handler; webview RPC timeout is 120,000 ms for non-LLM methods (`RPC_TIMEOUT_MS`). |

### Scenario: From Description (Natural Language Rule Generation)

| Step | Detail |
|---|---|
| Trigger | Click **From Description...**. |
| Prompt | Browser prompt asks "Describe the pattern you want to detect:". Cancel or empty aborts. |
| Behavior | Shows spinner in results area; calls `compileNlRule({ prompt, scope })`. |
| Success | Extracts the first `# Filter` section from returned markdown using `/# Filter\s*\n([\s\S]*?)(?=\n#\|$)/` and puts its trimmed body into the expression textarea (if present). Renders badge, notes, markdown preview, and **Use This Rule**. |
| Failure (`result.error`) | Error box shows message and handler returns (previous results area content remains replaced by the spinner). |
| Save step | Click **Use This Rule** → `saveRule({ markdown })`. If `saved.ok`, results area is replaced with "Rule saved. Switch to Rule Editor to view it." |

### Scenario: Save Expression as Rule

| Step | Detail |
|---|---|
| Trigger | Click **Save as Rule** (visible after a successful evaluation). |
| Behavior | Calls `compileNlRule({ prompt: lastExpr, scope })`; if markdown is returned, replaces the first `# Filter` section content (regex `/# Filter\s*\n[\s\S]*?(?=\n#\|$)/`) with `# Filter\n${lastExpr}`, then calls `saveRule({ markdown })`. |
| Success | Save area renders green "Rule saved." |
| Notes | Only `lastExpr` (the last expression actually run, not unrun edits) is saved. `compileNlRule` is reused as a markdown scaffolder even though the typed expression is passed as the prompt. No `error`, `!ok`, or invalid-markdown feedback is rendered. |

### Reference Panel Interactions

- **Tab switch:** clicking a `.ref-tab` clears all active states, activates the clicked tab, and shows only `#ref-<tabName>`.
- **Click to insert:** each `.ref-item[data-insert]` replaces the textarea selection (`selectionStart`..`selectionEnd`) with its `data-insert` value, focuses the textarea, and places the caret after the inserted text. Works for Fields, Functions, and Metrics.
- **Field search:** `input` event lowercases the query and compares against each `#ref-fields .ref-item`'s entire `textContent`; non-matches get `display:none`. No search on Functions or Metrics.

### No Modals/Drawers

The page has no modal or drawer. The only browser prompt is `window.prompt` for NL descriptions. (The Rule Editor / Anti-Patterns page hosts the **DSL Reference** modal; this page does not, despite docs claiming it is accessible from the Playground.)

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getFieldSchema` (`panel-rpc` → `FIELD_SCHEMA`) | Page load | none | `{ fields: FieldInfo[] }` | Static schema; 40 fields. |
| `getFunctionCatalog` (`panel-rpc` → `FUNCTION_CATALOG`) | Page load | none | `{ functions: FunctionInfo[] }` | Static catalog; 39 functions (subset of interpreter dispatch). |
| `getMetricList` (`panel-rpc` → `getAllMetrics()`) | Page load | none | `{ metrics: Array<{ id, name, scope, tags, filterExpr, aggregationExpr, source }> }` | Includes metrics from all loaded layers. |
| `evaluateExpression` (`panel-rpc` → `Analyzer.filterRequests`, `filterSessions`, `getRequestSessionMap`) | Run / Ctrl+Enter | `{ expr: string, scope: string, filter?: DateFilter }` | Success: `{ matched, total, ratio, examples }`; error: `{ error: string }` | Uses `validateExpression`, then `compileFilter`. `pickRows` copies request rows via `toRuleRequestRows` (adds `harness`, `humanTurn`). Date/workspace/harness filter validated by `validateDateFilter`. |
| `compileNlRule` (`panel-rpc` → `compileNaturalLanguageRule` in `core/rule-compiler.ts`) | From Description, Save as Rule | `{ prompt: string, scope?: string, group?: string, severity?: string }` | `{ markdown, valid, usedLlm, notes }` or `{ error: 'Empty prompt' }` | Not in webview `LLM_METHODS`, so RPC timeout is 120s. LLM path calls VS Code LM directly without the panel-llm timeout/retry wrapper. |
| `saveRule` (`panel-rpc`) | Use This Rule, Save as Rule | `{ markdown: string, ruleId?: string }` | `{ ok: boolean, filePath?: string, error?: string }` | Parses with `parseRule`; fails with `{ok:false}` if blank or unparseable; writes to personal rules dir (`~/.ai-engineer-coach/rules/<safe-id>.md`) after path allowlist check; registers in memory as personal via `createRuleFromMarkdown`; does NOT persist trust approval. |
| `getMetricPrimitives` (`panel-rpc` → `METRIC_PRIMITIVES`) | Not called by this page | none | `{ primitives: MetricPrimitive[] }` | Available RPC; documented as part of Playground feature set but unused in page code. |
| `getParserCoverage` / `getParserPreview` (`panel-rpc` → `Analyzer` / `DashboardAnalyzer`) | Not called by this page | none / `{ focusField?: string }` | `ParserCoverageData` / `ParserPreviewData` | Used by the DSL Reference modal on Anti-Patterns, not this page. |

Filter object fields (shell): `fromDate?`, `toDate?`, `workspaceId?`, `harness?` (`DateFilter`). `validateDateFilter` also accepts legacy `workspace` as alias for `workspaceId`; invalid types are ignored.

## Page Relationships

- **Inbound:**
  - Docs link Rule Playground from Improve/Features index pages and from the Rule Editor docs.
  - Data Explorer has an "Open in Playground" button that calls `document.querySelector('[data-page="rule-playground"]')?.click()`.
  - The E2E harness (`tests/e2e/harness.html`) includes an Explore-group nav link `data-page="rule-playground"`.
  - No link exists in the shipped dashboard sidebar (`src/webview/dashboard-shell.ts`), so in the packaged webview there is no normal navigation entry.
- **Outbound:** None via page controls. Success messages tell the user to switch to the Rule Editor (Anti-Patterns → Rules tab, route `anti-patterns`/`rule-editor`) to view the saved rule; no button navigates there.
- **Data coupling:** Uses the analyzer's live loaded sessions and the shell's active `DateFilter`. Saving a rule writes a markdown file under the personal rules directory and updates the in-memory rule registry (personal source) so the rule appears in the Rule Editor list after reload. Trust approval remains pending for future sessions (see appendix §1). Changing shell filters rerenders and resets the page.

## Business Rules and Edge Cases

- **Not linked in shipped navigation:** `dashboard-shell.ts` contains Observe/Measure/Improve groups only; `data-explorer` and `rule-playground` links exist only in `tests/e2e/harness.html`. Docs pages still describe both features. A reimplementation should decide whether to expose them in nav; the route keys are `rule-playground` and `data-explorer`.
- **Docs vs code discrepancies:**
  - Docs say "Hit **Evaluate**"; the button is labelled **Run**.
  - Docs say results "stream back"; the UI waits for one RPC response and shows a spinner.
  - Docs say the Playground exposes metric primitives; the page shows `getMetricList()` (loaded `.metric.md` metrics), not `METRIC_PRIMITIVES`.
  - Rule Editor docs say the **DSL Reference** modal is accessible from both Rule Editor and Rule Playground; `page-rule-playground.ts` has no DSL Reference button or modal (only Fields/Functions/Metrics tabs).
- **NL compiler output vs runtime pipeline:** `compileNlRule` system prompt (in `rule-compiler.ts`) asks the LLM for `# Filter` and `# Trigger` sections (plus frontmatter, Description, When Triggered, How to Improve, Examples, Test Cases), with no `# Detection Logic` / ```` ```detect ```` block. The runtime detector pipeline (`rule-pipeline.ts`) reads only the ```` ```detect ```` block from `# Detection Logic`. The heuristic fallback likewise emits only `# Filter`/`# Trigger`. Therefore a rule saved directly from Playground NL output has no `match:`/`check:` and never triggers until edited in the Rule Editor to add a detect block. The Playground does extract the `# Filter` expression into the editor, so the user can prototype it there; re-running "Save as Rule" still uses the same compiler output with no detect block.
- **Two different LLM paths:** Playground uses `compileNaturalLanguageRule` (`rule-compiler.ts`) which asks VS Code LM for markdown and parses it; it has no validation/retry loop and no `panel-llm` timeout/redaction wrapper. Rule Editor's **Generate** uses `generateRule` (`panel-rpc.ts`), which uses `GENERATE_RULE_SYSTEM_PROMPT` + `DSL_CHEATSHEET`, validates required fields/sections/detect lines, retries once with feedback (2 attempts total), and falls back to `ruleTemplate` on error. See appendix §8.
- **Host gating / LLM unavailability:** In the VS Code host, `compileLlm` returns `null` when `vscode.lm` is missing, no Auto model (`{vendor:'copilot', id:'auto'}`) is available, or the response has no code fence and no `---`; in those cases `compileNaturalLanguageRule` falls back to `compileHeuristic` with `usedLlm: false` and a note (e.g. "LLM unavailable: ..." or "LLM produced invalid rule markdown; falling back to heuristic."). In canvas host, `require('vscode')` fails/absent, so it always uses the heuristic. The page renders the badge accordingly. Privacy: NL description is sent to GitHub Copilot's Auto model only when the user explicitly invokes From Description/Save as Rule; parsing/evaluation stays local. `rule-compiler.ts` does not prepend `UNTRUSTED_DATA_GUARD` or redact secrets (unlike `panel-llm.callLlm`).
- **Save path & trust:** `saveRule` uses `resolveRuleFilePath`: if `ruleId` names an existing personal/project rule with a sourceFilePath, overwrite it; otherwise write to `getPersonalRulesDir()` (`~/.ai-engineer-coach/rules/`) as `<sanitized id>.md` (id lowercased? No: `parsed.id.replaceAll(/[^a-zA-Z0-9_-]+/g, '-')`, trimmed of leading/trailing `-`, fallback `custom-rule`). It refuses paths outside allowed rules dirs. It does not auto-approve the file for future loads, so on extension restart the file is pending review.
- **Empty/error/loading states:**
  - Empty expression on Run: silent no-op (spinner not shown, previous results remain).
  - Error box hidden on new run; results cleared on error.
  - Results spinner is a CSS `.loading-spinner`; no cancellation.
  - NL "From Description" error path leaves results area as spinner (only error box is shown and save area state is unchanged).
  - `saveRule` failures are silently ignored in both save paths (`saved.ok` checked; otherwise nothing rendered).
- **Accessibility/keyboard:** Ctrl/Cmd+Enter in the textarea runs the expression. Reference items are `div`s with click handlers, not focusable buttons (no tabindex/role/keyboard handlers). Tabs are `<button>` elements. Error box is not `aria-live`. No evidence of additional keyboard shortcuts or focus management beyond textarea focus after insert.
- **Data scoping:** Request scope uses `toRuleRequestRows`, so rules/expressions see derived `harness` and `humanTurn`; session scope exposes raw `Session` fields. `scope` sent as `requests`/`sessions` only from this page.
- **Performance/security:** DSL evaluation budget is 5,000,000 AST steps and max depth 500 (see appendix §11); regex patterns compiled through safe-regex guard. `evaluateExpression` parses per run and filters all rows in scope synchronously in the host handler.

## Recreation Checklist

- [ ] Add route case `rule-playground` rendering `RulePlayground` page with current `DateFilter`.
- [ ] On load, call `getFieldSchema`, `getFunctionCatalog`, `getMetricList` in parallel; render reference tabs Fields/Functions/Metrics with grouped functions.
- [ ] Provide textarea (placeholder `messageLength < 30 AND messageLength > 0`), scope select (`requests`/`sessions`), Run, From Description..., hidden error box, hidden Save as Rule area, placeholder results text.
- [ ] Implement Run via `evaluateExpression({expr, scope, filter})`; show spinner; on error display error, clear results, hide save; on success show Matched/Total/Rate (red rate when >30, green otherwise, one-decimal percent) and up to 5 sample matches, show Save area.
- [ ] Wire Ctrl/Cmd+Enter to run.
- [ ] Implement From Description using a prompt and `compileNlRule`; extract `# Filter` body into the textarea; render badge (`LLM Generated`/`Heuristic Template`), notes, markdown preview, Use This Rule → `saveRule`.
- [ ] Implement Save as Rule: compile with last expression as prompt, replace `# Filter` section with the expression, `saveRule`, show "Rule saved." on success.
- [ ] Implement click-to-insert for all reference items at textarea selection and case-insensitive field search on the Fields tab; tab switching.
- [ ] Preserve host fallbacks: heuristic template when LLM unavailable; path allowlist; personal rules directory write; no auto-approval.
- [ ] Include tests covering `evaluateExpression` request/session scope, `harness`/`humanTurn` visibility, filter propagation, and save path (see `src/webview/panel-rpc.test.ts`).
- [ ] Decide navigation exposure (shipped sidebar currently omits the link; docs/E2E harness include it) and optionally align docs (Run vs Evaluate, DSL Reference access, metric primitive list, streaming claim).
