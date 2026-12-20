# 12. Rule Playground

> **Area:** Improve (sidebar group "Improve", linked directly as "Rule Playground")
> **Route key:** `playground`
> **Source files:** `gui/page-playground.ts`, `gui/app.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `src/rpc.ts` (`getFieldSchema`, `getFunctionCatalog`, `getMetricList`, `evaluateExpression`, `compileNlRule`, `saveRule`), `src/index.ts`, `src/coach-service.ts` (`evaluateExpression`, `compileNlRule`, `getFieldSchema`, `getFunctionCatalog`, `getMetricList`), `src/core/dsl/*`, `src/core/rule-compiler.ts`, `src/core/rule-loader.ts`, `src/core/metric-engine.ts`, `src/core/metrics/*.metric.md`, `src/core/rule-parser.ts`, `src/extensions.ts` (`buildRuleCompilePrompt`), `src/llm.ts`, `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`
> **Host:** OpenCode Desktop native GUI plugin. Expression evaluation and references are local; the "From Description" path calls the configured OpenCode model on explicit click with deterministic fallback.

## Overview

Rule Playground is a scratchpad for the detection DSL. The user writes a filter expression, chooses **Requests** or **Sessions**, and runs it against the currently filtered local data. Results show matched/total rows, match rate, a raw `value` line when present, and up to 8 sample matches. A second flow turns a natural-language description into rule markdown, extracts its first `# Filter` section into the expression editor, and can save the generated markdown as a personal rule. A reference area lists fields, functions, and loaded metrics in collapsible tables (not clickable/searchable).

The page resets evaluation and compile results whenever the global filter (range/workspace) changes; the selected scope persists in memory. Navigation to Playground does not preserve a previously selected field from Data Explorer.

## Layout and Regions

```
Rule Playground
Prototype detection expressions against your filtered local data
Expression
  [multiline expression editor]
  Scope [Requests | Sessions]  [Run]
  (loading / error / result / placeholder)
From Description
  [describe the pattern...] [Generate rule]
  (loading / compile error / compiled card)
Reference
  ▸ Fields (N)
  ▸ Functions (N)
  ▸ Metrics (N)
```

## Controls and Fields

### Expression section

| Control | Key / editor | Details |
|---|---|---|
| Expression editor | `playgroundExpr` (shared Editor), field key `playground-expr-field` | Multiline, mono, line numbers, height 110, full width. Placeholder `messageLength < 30 AND messageLength > 0`. |
| Scope segmented | key `playground-scope` | Items `requests` / `sessions` (`Requests` / `Sessions`); default `requests`; `setPlaygroundScope` normalizes anything else to `requests`. Sent as `scope` to `evaluateExpression` and `compileNlRule`. |
| Run button | key `playground-run-button`, primary, icon `flask` | Disabled/loading while running. Calls `runExpression()`. |
| Result area | Conditional | Loading → progress bar `Evaluating expression`; error → danger text (`runError ?? "Evaluation failed."`); result → result view; else weak text `Write an expression and click Run to see results.` |

`runExpression()`:
- Trims expression; empty → `runStatus="error"`, `runError="Write an expression to run."`.
- Sends `evaluateExpression({ expr, scope, filter })` where `filter` is `{fromDate?, workspaceId?}` from the global filter.
- On `result.error` → error state (`runError = result.error`); otherwise stores result. A sequence counter `exprSeq` ignores stale responses.

Result view:
- Stat cards: **Matched** (`result.matched ?? 0`), **Total** (`result.total ?? 0`), **Rate** (`resultRate(result)`), Rate tone `status-danger` when parsed rate > 30, else `status-success`.
- `resultRate` precedence: non-empty `result.pct` string; else `formatPct(result.value)` when numeric; else `formatPct(result.ratio)` when numeric; else `formatPct(matched/total*100)` or `0%`. Note server returns `value` and `ratio` as the percent number (e.g. `33.3`), so `formatPct(33.3)` renders `33.3%`.
- If `result.value` is not null/undefined: mono weak text `Value: <JSON.stringify(value) if object else String(value)>`.
- Examples: heading `Sample Matches` + up to 8 `• <example>` bullets; if none, `No sample matches returned.`

Backend `evaluateExpression(expr, scope, filter)`:
- Empty trimmed expression → `{ok:false, value:null, matched:0, total:0, error:"Empty expression"}`.
- `validateExpression` (lexer/parser) failure → error message.
- Rows: `scope === "sessions" || scope === "session"` uses filtered sessions; otherwise `toRuleRequestRows(filteredRequests, sessionMap)` copies requests with session `harness` and derived `humanTurn`.
- Compiles with `compileFilter(expr)`; row evaluation errors return false (non-match). `matched = rows.filter(fn).length`; `total = rows.length`; `ratio = matched/total` or 0; `pct = Math.round(ratio * 1000) / 10`.
- Examples = first 5 matched rows mapped by `firstNonEmptyText(messageText, workspaceName, sessionId).substring(0, 100)`.
- Returns `{ok:true, value:pct, matched, total, ratio:pct, examples}` or error object.

### From Description section

| Control | Key / editor | Details |
|---|---|---|
| NL input | `playgroundNl` (shared Editor), key `playground-nl-field` | Placeholder `Describe the pattern to detect…`; Enter submits (`compilePlaygroundRule`). |
| Generate rule button | key `playground-compile-button`, outline | Disabled/loading while compiling. |
| Compile states | Conditional | Loading view `Compiling rule`; error danger text `compileError`; compiled card when present. |

`compilePlaygroundRule()`:
- Empty prompt → `compileError="Describe the pattern first."`.
- Calls `compileNlRule({ prompt, scope })` (no group/severity options from this page).
- On error → `compileError=result.error`. On success stores `compiled = result` and extracts the first `# Filter` section from `result.markdown` with `/# Filter\s*\n([\s\S]*?)(?=\n#|$)/`; if non-empty body, sets the expression editor to that body.
- Compiled card: badge `LLM Generated` (accent) if `usedLlm`, else `Heuristic Template` (subtle); **Use This Rule** button (`playground-use-rule-button`, small primary); notes rendered if array joined with space or non-empty string; markdown preview in markdown code block (wrapped, max 20 lines); `savedMessage` success text.

`useCompiledRule()`:
- Requires `compiled.markdown`; sets `savedMessage="Saving rule…"` and calls `saveRule({ markdown })` (no `ruleId`).
- Sets `savedMessage` to `Rule saved to <filePath>` / `Rule saved.` when `ok`, else `result.error ?? "Save failed."` or thrown message. On success invalidates `rules` page. The page renders `savedMessage` with success color regardless of whether it contains an error string.
- Save backend follows Rules page semantics: parse-validate, write personal rules dir (or existing personal/project path when `ruleId` provided), queue pending trust entry, register in memory, reject invalid markdown. Rules from heuristic compilation have no detect block, so they parse/save but never trigger until edited to add detection logic.

`compileNlRule` backend:
- Blank prompt → `{markdown:"", valid:false, usedLlm:false, notes:[], error:"Empty prompt"}`.
- If an LLM generator exists, sends `buildRuleCompilePrompt(prompt, options)` through `generateCoachText` (secrets redacted). Extracts fenced markdown or raw text; if it contains `---` and `parseRule` accepts it, returns `{markdown, valid:true, usedLlm:true, notes:["Generated by configured OpenCode model."]}`. Errors or invalid output fall through to fallback with no retry loop.
- Fallback calls `compileNaturalLanguageRule(prompt, options)`: attempts a legacy optional model import (unavailable in the OpenCode host, returns null), then `compileHeuristic`: id slug from prompt (max 40 chars, fallback `custom-rule`), name prompt truncated to 60 chars, group guessed (`session-hygiene` for session/long/mega/cancel/night/weekend/abandon, `code-review` for code/review/accept/copy/paste/language/markdown, `tool-mastery` for model/tool/skill/instruction/command/premium, else `prompt-quality`), severity `medium`, scope guessed (`sessions` for session/workspace/project else `requests`), thresholds/expressions by simple keywords (short/lazy/brief/terse, cancel, night/late, weekend, no file/context/reference, long/mega, tool/agent, generic fallback). Returns markdown with frontmatter and sections `# Description`, `# Filter`, `# Trigger`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Test Cases` — no `# Detection Logic`/```detect block; `valid` is `!!parsedRule`, `usedLlm:false`, `notes` from fallback reasons.

### Reference section

Three collapsibles, all closed by default; toggles persisted in `ctx.ui.playground.refs` via `toggleRefPanel`.

| Panel | Key / badge | Columns | Empty message |
|---|---|---|---|
| Fields | `ref-fields`, badge count | Field (mono), Type, Scope, Description | `No field schema loaded.` |
| Functions | `ref-functions`, badge count | Function (mono), Signature (mono), Category (default `utility`), Description | `No function catalog loaded.` |
| Metrics | `ref-metrics`, badge count | Metric (name or id), Scope, Filter (mono), Aggregation (mono), Source | `No metric definitions loaded.` |

Reference data loaded by shell in parallel:
- `getFieldSchema {}` → `VISIBLE_FIELD_SCHEMA` = `FIELD_SCHEMA` minus `harness` (39 fields: 29 request, 10 session). Each item has `name, type, description, scope, example?`.
- `getFunctionCatalog {}` → `FUNCTION_CATALOG` (39 entries) with `name, signature, description, category` (`string|math|date|array|object|utility`).
- `getMetricList {}` → loaded metrics from `getAllMetrics()` mapped to `{id, name, scope, tags, filterExpr, aggregationExpr, source}`. Includes built-in `src/core/metrics/*.metric.md` (10) plus trusted personal/project metrics.
- `getMetricPrimitives {}` exists server-side (`METRIC_PRIMITIVES`) but is not called by this page.

## RPC Summary

| RPC | Trigger | Input | Output / notes |
|---|---|---|---|
| `getFieldSchema` | Page load (shell) | `{}` | array of visible field info (`harness` omitted) |
| `getFunctionCatalog` | Page load (shell) | `{}` | array of function info |
| `getMetricList` | Page load (shell) | `{}` | array of metric definitions |
| `evaluateExpression` | Run | `{expr, scope, filter}` | `{ok, value, matched, total, ratio, examples?, error?}`; `value`/`ratio` are percent numbers |
| `compileNlRule` | Generate rule / Save | `{prompt, group?, severity?, scope?}` | `{markdown, valid, usedLlm, notes, error?}` |
| `saveRule` | Use This Rule | `{markdown}` (no ruleId) | `{ok, filePath?, error?}` |

Filter input is the flat global wire filter `{fromDate?, workspaceId?}`; the server's `validateDateFilter` accepts both `{filter:{...}}` and flat objects and validates real `YYYY-MM-DD` dates.

## States, Edge Cases, and Semantics

- Filter change clears expression results, compiled card, errors, and save message (`resetPlaygroundResult`), but does not clear the expression/NL text or selected scope.
- Empty expression is a local error without an RPC; empty NL prompt is also local. RPC results with `error` are shown inline; thrown RPC errors become error text.
- Rate coloring is a display heuristic (>30% danger), independent of trigger semantics.
- Sample matches are up to 5 from server; UI can render up to 8.
- `compileNlRule` can produce markdown missing `# Detection Logic`; Playground still extracts `# Filter` and can save it. No local validation blocks saving such markdown.
- Reference panel tables render in server order; no source/brand labels are shown. `harness` is intentionally absent from the visible field schema, though request rows still carry it internally for rule evaluation.
- Request rows include derived `humanTurn`; session rows expose raw `Session` fields (`requestCount`, `sessionId`, etc.).

## Privacy / Network / LLM

- DSL evaluation, field/function/metric inspection, and rule saving are local-only.
- "Generate rule" is the only network/model action on this page: it calls `compileNlRule`, which sends the user's description to the configured OpenCode model only when available (prompt redacted through `generateCoachText`). If model generation fails or is unavailable, it falls back to the heuristic compiler and labels the result `Heuristic Template`; nothing retries in the background.
- No telemetry, no background network, no file writes except explicit `saveRule` to `~/.ai-engineer-coach/rules/`.

## Deferred / Upstream-Only

- Keyboard shortcut Ctrl/Cmd+Enter to run; current Run is button-only.
- Reference panel field search, grouped function headings, and click-to-insert (inserting field name / `name()` / metric filter expression at cursor).
- "Save as Rule" directly from an evaluated expression; current save only saves compiled markdown from **Use This Rule**.
- DSL Reference modal/tabs on this page (the page has only Fields/Functions/Metrics collapsibles; no parser coverage/search or metric primitives UI).
- LLM retry/validation loop, prompt viewer, output schema/notes display parity; heuristic output still lacks a ```detect block.
- Persisted expression/page state across navigation (only global filter-triggered reset exists) and direct handoff from Data Explorer with field/expression preload.

## Recreation Checklist / File Map

- [ ] Register page id `playground`, label "Rule Playground", group "Improve", icon `flask`; fetch `getFieldSchema`, `getFunctionCatalog`, `getMetricList` in `shell-controller.ts`.
- [ ] Implement `renderPlaygroundPage` with expression editor, Requests/Sessions segmented scope, Run, result states/cards/examples, NL compile card with `Use This Rule`, and three reference collapsibles.
- [ ] Implement actions in `app.ts`: sequence-guarded `runExpression`, `compilePlaygroundRule` (extract `# Filter` into expression editor), `useCompiledRule` (save + invalidate rules), `toggleRefPanel`, scope setter, reset on filter change.
- [ ] Backend: expose `evaluateExpression` using `validateExpression`/`compileFilter`, `pickRows`, `toRuleRequestRows`; expose schema/function/metric list and `compileNlRule` with LLM + heuristic fallback; reuse trust-aware `saveRule`.
- [ ] Tests: compile fills expression and shows title/notes, Use This Rule calls saveRule, reference collapsibles toggle and show field names, expression evaluation in requests/sessions with harness field, heuristic fallback and empty prompt (`tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`).
