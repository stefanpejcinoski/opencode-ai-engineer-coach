# 11. Rule Editor (Rules)

> **Area:** Improve (sidebar group "Improve")
> **Route key:** `rules`
> **Source files:** `gui/page-rules.ts`, `gui/app.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `src/rpc.ts`, `src/index.ts`, `src/coach-service.ts` (`getRules`, `getRuleSource`, `saveRule`, `testRule`, `explainRule`, `compileNlRule`, `updateRuleThreshold`, `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `getRuleCoverage`), `src/trust-store.ts`, `src/extensions.ts`, `src/llm.ts`, `src/core/rule-loader.ts`, `src/core/rule-engine.ts`, `src/core/rule-parser.ts`, `src/core/rule-pipeline.ts`, `src/core/rule-compiler.ts`, `src/core/rule-trust.ts`, `src/core/rule-thresholds.ts`, `src/core/rule-summary.ts`, `src/core/rules/*.md`, `src/core/metrics/*.metric.md`, `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`
> **Host:** OpenCode Desktop native GUI plugin. Local analysis/editing; AI drafting/explaining is explicit-click only.

## Overview

Rules is a single-page browser/editor for the markdown + DSL detection rules. It lists all loaded rules (45 built-in plus trusted personal/project rules), searches them, shows local-rule trust approvals, shows a per-workspace rule coverage heatmap, and provides a raw markdown source editor with live Test Rule, Save Rule, Generate from description, Explain Rule, and threshold sliders. It also links navigation to Anti-Patterns via the sidebar; the old merged Anti-Patterns/Rules tab is not present.

Rules and metrics are layered:
- **Built-in**: `src/core/rules/*.md` (45) and `src/core/metrics/*.metric.md` (10), implicitly trusted.
- **Personal**: `~/.ai-engineer-coach/rules/*.md` and `~/.ai-engineer-coach/metrics/*.metric.md`.
- **Project**: `<workspaceRoot>/.ai-engineer-coach/rules/*.md` and `<workspaceRoot>/.ai-engineer-coach/metrics/*.metric.md`.

Precedence is built-in < personal < project, with in-memory rule overrides highest. Each local rule/metric file must pass the trust gate; loaders cap 200 files per directory and skip unreadable files.

## Layout and Regions

```
Rules                        [New Rule]
<N> rule(s) loaded · <M> shown
Find a Rule
  [search rules...]
  [describe an anti-pattern...] [Generate from description]
  (generate status/error text)
Local Rules & Trust (only if pending/approved/layers exist)
  layer summary text
  pending cards [Approve] [Reject] + preview
  approved rows [Revoke]
Rule Coverage Heatmap (only if coverage.rules non-empty)
  "Occurrences per rule and workspace for the current filter."
  rows (up to 15 with total > 0): rule name + per-workspace colored count cells
<Rule detail / New rule draft> (only when selected or drafting)
  title, description, ID/group/severity/scope/source/sourceFilePath
  source editor (or loading/error)
  [Test Rule] [Save Rule] [Explain Rule] [Back to list]
  explanation / error, threshold sliders, messages, test result
Available Rules
  table: Rule | Group | Severity | Scope | Source
(if no rules: bullet "Run Sync to reload rules from disk.")
```

## Controls and Actions

### List and search

- Header subtitle: `<rules.length> rule(s) loaded · <filtered.length> shown`.
- **New Rule** (`rule-new-button`): clears selection, sets `drafting=true`, `sourceStatus="ready"`, clears source editor.
- Search editor `ruleSearch` (placeholder `Search rules by name, group, severity, source or tag…`, clearable). Case-insensitive substring over `id`/`ruleId`, `name`, `group`, `severity`, `scope`, `source`, `description`, and `tags`.
- NL input `ruleNl` (placeholder `Describe an anti-pattern to generate a rule draft…`; Enter submits) and **Generate from description** (`rule-generate-button`; disabled/loading while generating). Status text uses danger for error, success for done, weak for loading.
- Available Rules table columns: `Rule` (name), `Group` (label), `Severity`, `Scope`, `Source`; row press calls `selectRule(id)`; selected row uses `selectedKey`. Empty state: search query `No rules match “<query>”.` else `No rules available.`

### Detail / source editor

Shown when `selectedId` is set or `drafting` is true. Heading is selected rule name, `New rule draft` (drafting without id), selected id, or `Rule detail`.
- Metadata: description, `ID: <id>` mono, group label badge, severity badge, scope badge, source badge (accent), `sourceFilePath` mono truncated.
- Editor states from `ctx.ui.rules.sourceStatus`:
  - `loading` → progress bar `Loading rule source`.
  - `error` → error view with Retry calling `selectRule(selectedId)`.
  - otherwise `ui.field` bound to editor `ruleSource` (multiline, mono, line numbers, height 300, placeholder `Rule markdown (frontmatter + Detection Logic)…`).
- Buttons:
  - **Test Rule** (`rule-test-button`): disabled unless `sourceStatus === "ready"` and not testing; loading state. Local empty check → `No rule source to test.`; calls `testRule({markdown, filter})`.
  - **Save Rule** (`rule-save-button`, primary): disabled unless `sourceStatus === "ready"` and not saving; local empty check sets error `No rule source to save.`; calls `saveRule({markdown, ...(selectedId ? {ruleId} : {})})`; success invalidates `rules` page and shows `Saved to <filePath>` or `Rule saved.`; failure shows `result.error` or `Save failed.`.
  - **Explain Rule** (`rule-explain-button`): disabled/loading only while explaining; server no-ops if no selected id. Calls `explainRule({ruleId, filter})`.
  - **Back to list** / **Close**: `clearRuleSelection()`.
- Explanation frame: `Explanation` + text; `explainError` in danger.
- Threshold sliders appear only for a selected rule with `thresholds` entries. Each `ui.slider` key `threshold-<key>`, label = threshold key, value, `min = value >= 0 ? 0 : -max(1, abs*4)`, `max = max(1, abs*4)`, step `1` when integer with abs>1 else `0.01`, `showValue`. `onChange` calls `updateRuleThreshold(key, raw value)`.
- Messages: `thresholdMessage` weak text; `saveMessage` success; `saveError` danger; test loading view `Testing rule`; test error danger; test result card renders TRIGGERED/CLEAN badge, severity badge, `Flagged <occurrences> / <total> · <pct>`, description, suggestion, and first 6 examples.
- Rule selection/drafting uses a sequence guard (`ruleActionSeq`) so stale responses do not overwrite newer selections.

### Generate from description

- Empty prompt → error `Describe the anti-pattern first.`; loading message `Generating rule…`.
- Calls `compileNlRule({prompt})` (no options from Rules page).
- On `result.error`: error message. On markdown: sets `ruleSource`, clears `selectedId`, sets `drafting=true`, `sourceStatus="ready"`, `generateStatus="done"`; message is `Rule generated with the LLM. Edit and test before saving.` when `usedLlm`, else notes text or `Generated a heuristic rule template. Edit and test before saving.`; missing markdown → `No rule markdown was returned.`.

### Explain Rule

- Requires `selectedId`; sets `explainStatus="loading"` and calls `explainRule({ruleId, filter})`.
- `ok` → stores `explanation` and `explainStatus="done"`; otherwise error text `result.error ?? "Explanation failed."`; thrown errors shown as `explainError`.
- Server: loads rule and its source, runs `testRule(source, filter)` for description/suggestion/examples. If an LLM generator exists, calls `buildRuleExplainPrompt({ruleId,name,description,suggestion,examples})` through `generateCoachText`; non-empty reply returns `{ok:true, explanation, usedLlm:true}`. On failure/absence, returns `{ok:true, explanation: localRuleExplanation(...) || "Rule: <name>", usedLlm:false}` where local explanation joins description, suggestion, and up to 3 examples. Missing rule → `{ok:false, explanation:"", usedLlm:false, error:"Rule not found"}`.

### Threshold update

- Calls `updateRuleThreshold({ruleId, key, value})`.
- Success: `thresholdMessage = Threshold <key> updated.`, replaces `ruleSource` editor with returned `source`, toast `Threshold updated` / `<key> = <value>` (success), invalidates `rules`. Failure: message `result.error` or `Threshold update failed.`; thrown errors become the message.
- Current server behavior (`CoachService.updateRuleThreshold`): validates non-empty rule/key and finite number; gets existing rule and raw source; `patchThresholds` rewrites only the number in the last `thresholds:` block (preserving formatting/CRLF) and fails for unknown key/non-numeric value/no block; reparses; chooses target file = existing personal/project `sourceFilePath` if present, else `~/.ai-engineer-coach/rules/<parsed.id>.md`; refuses outside personal rules dir or a `.ai-engineer-coach/rules/*.md` project path; writes file, **auto-approves** it in the trust store, reloads local rules and applies the in-memory threshold update. There is no draft-only preview separation: slider changes persist and approve immediately.

### Local Rules & Trust panel

Shown when `trust.pending`, `trust.approved`, or `trust.layers` is non-empty.
- Layers line: `layer: N rule(s) (directory)` joined by ` · `. Backend `getRuleLayerInfo(workspaceRoots()[0])` returns built-in, personal, and (when a first workspace root exists) project layer info.
- Pending: if none, `No local rule files are waiting for approval.` Each pending card shows layer badge (warning), `filePath`, **Approve** (`rule-approve-i`), **Reject** (`rule-reject-i`), and a markdown preview (`entry.preview`, backend first 400 chars of content, wrapped, max 8 lines).
- Approved: heading `Approved local rules`; each row shows `filePath`, **Revoke** (`rule-revoke-i`).
- `trustMessage` success text; `trustError` danger text.

Actions and server semantics:
| Action | RPC input | Server behavior |
|---|---|---|
| Approve | `approveRuleFile {filePath}` | Must match a pending entry; stores canonical absolute path → `{hash: sha256(content), approvedAt}` under trust key `aiEngineerCoach.ruleTrust.v1`, clears any durable rejection for that path, removes pending, reloads local rules (so rule/metric now loads). Error `No pending rule file with that path`. |
| Reject | `rejectRuleFile {filePath}` | Must match pending; stores canonical path → content hash under `aiEngineerCoach.ruleTrust.rejected.v1`, removes pending. Does not load the file. Rejected files stay hidden across sync/reload while the hash matches; editing content changes the hash and the file re-enters pending. GUI asks host Confirm when available: title `Reject rule file?`, message `Keep <filePath> blocked until its contents change.`, confirmLabel `Reject`. |
| Revoke | `revokeRuleFile {filePath}` | Invalid/empty path → `Invalid rule file path`; deletes approval (canonical and legacy raw key), reloads local rules; if the file still exists it becomes pending again (and metrics stop loading). |

Successful trust actions set `trustMessage` and show a host Toast (`Rule approved`, `Rule rejected`, `Rule approval revoked`) and invalidate the `rules` page. Thrown errors set `trustError`. Trust storage is file-backed at `~/.ai-engineer-coach/rule-trust.json` (`src/trust-store.ts`), with pending entries held in memory and rebuilt on sync.

### Rule Coverage Heatmap

- Rendered when `coverage.rules.length > 0` with helper `Occurrences per rule and workspace for the current filter.`
- For each rule, total = sum over `coverage.workspaces` of `coverage.matrix[rule.id][workspace]`; keep total > 0, sort total descending, take 15.
- Row: rule name (min width 220, truncated) + one cell per workspace. Cell background: 0 → `surface-1`; `<5` → `status-info-bg`; `<20` → `status-warning-bg`; `>=20` → `status-danger-bg`. Cell shows the numeric count.
- Backend `getRuleCoverage(filter)`: workspaces = `Analyzer.getWorkspaces()` names; for each rule (all loaded rules) gets source and parses it (falls back to rule object if no source), then for each workspace runs the pipeline with `{...filter, workspaceId: workspace.id}`, using `toRuleRequestRows` and sessions; cell = triggered ? `emission.count` : 0; any error → 0. Returns `{rules:[{id,name,group}], workspaces:[names], matrix}`. GUI loads coverage with the global filter.

## Rule Format and Execution

Markdown file format:
- YAML frontmatter `---`: required `id`, `name`, `group` (valid practice group), `severity` (`low|medium|high`); `scope` defaults `requests` and must be `requests|sessions|both`; optional `requiresIdeContext`, `version` (default 1), `tags` (inline list), `thresholds` (indented numeric block), `patterns`, `fileTypes`, `extends`, `metric`, `requires`.
- Sections parsed by exact heading outside code fences: `# Description`, `# When Triggered` (description template), `# How to Improve` (suggestion template), `# Examples`; defaults are `Detects <name> patterns.`, `{{count}} occurrences detected.`, `Review your practices.`, empty.
- Detection logic: first fenced ```detect block. Directives (case-insensitive keys): `scan: requests|sessions` (default from scope), `match:` filter DSL, `aggregate: count|ratio`, `check:` trigger DSL, `examples:` template, `severity:` expression, and any other `key: value` treated as a reduce expression. `parseRule` succeeds without a detect block, but a missing detect block or one without `match:`/`check:` never triggers.
- Inline `# Tests` fenced ```test block lines `{field: value} -> triggered|clean` are parsed into `tests`; `rule-inline-tests.ts` can run them (100 repeated rows each) but the GUI does not expose an inline-test runner.
- DSL expressions support request/session fields (39 visible schema fields; `harness` is hidden from RPC schema), boolean/arithmetic/string/array/date functions from `FUNCTION_CATALOG`, `AND`/`OR`/`NOT`, field access and `.length`, templates `{{expr | truncate:N}}`, and `thresholds.<key>` substitution. `parseRule` rejects missing required frontmatter/valid group/severity/scope; `serializeRule` can regenerate markdown for rules without raw source.
- `ruleSummary`: uses `# Description` unless empty or containing `{{...}}`, then `Detects <lowercased name> patterns.`

`getRules` output fields: `id, name, group, severity, scope, description` (summary), `source, tags, thresholds, version, sourceFilePath`. Built-in actions: `testRule` parses markdown, sets source personal, resolves inheritance/pipeline, executes with filtered requests and sessions, triggers via `checkPipelineTrigger` (fallback `count > 0`), evaluates `evaluateRule` for severity/description/suggestion, computes `pct` as rounded whole percent (`0%` when total 0), returns `occurrences`, `total`, `pct`, examples (pipeline emits up to 3; service slices to 5); parse/eval errors return `{ok:false, error}` with zeroed fields.

Save Rule backend: requires non-empty markdown that `parseRule` accepts; resolves existing personal/project `sourceFilePath` for `ruleId`, otherwise `~/.ai-engineer-coach/rules/<sanitized id>.md` (`[^a-zA-Z0-9_-]+` → `-`, trimmed, fallback `custom-rule`); refuses writes outside personal rules dir or `.ai-engineer-coach/rules/*.md` project path; writes UTF-8; adds pending entry (kind `rule`, layer personal/project, sha256 hash, content) so future loads require approval; registers rule immediately in memory via `createRuleFromMarkdown` (source personal, sourceFilePath assigned); returns `{ok, filePath}` or error. Parse failure returns `Failed to parse rule. Check frontmatter and detection logic.`

Trust gate details: `hashContent` is SHA-256 of UTF-8 content; approvals match exact content hash so any edit invalidates prior approval; `canonicalApprovalKey` resolves absolute path and lowercases on Windows; legacy raw-path approvals are still honored/deleted. Pending entries are `{filePath, layer, kind, hash, content}`; `getRuleTrust` returns pending with `preview: content.slice(0,400)`, approved entries `{filePath, approvedAt}`, and layers; it does not expose rejection list separately. On `sync()`, `reloadLocalRules` clears pending, loads personal rules/metrics and project rules/metrics from all existing workspace roots (configured roots + session `workspaceRootPath`) through the gate, clears stale layers, and hides pending entries whose path+hash match durable rejections. Project files are still gated by content approval; there is no separate workspace-level trust opt-in UI/state in this plugin.

## RPC Contract Summary

| RPC | Input | Output |
|---|---|---|
| `getRules` | `{}` | array of rule summaries |
| `getRuleSource` | `{ruleId}` | `{source}` (empty string when missing) |
| `saveRule` | `{markdown, ruleId?}` | `{ok, filePath?, error?}` |
| `testRule` | `{markdown, filter}` | `{ok, triggered, occurrences, total, pct, severity, description, suggestion, examples[], error?}` |
| `compileNlRule` | `{prompt, group?, severity?, scope?}` | `{markdown, valid, usedLlm, notes[], error?}` |
| `explainRule` | `{ruleId, filter}` | `{ok, explanation, usedLlm?, error?}` |
| `updateRuleThreshold` | `{ruleId, key, value}` | `{ok, thresholds?, source?, error?}` |
| `getRuleTrust` | `{}` | `{pending[], approved[], layers[]}` |
| `approveRuleFile` / `rejectRuleFile` / `revokeRuleFile` | `{filePath}` | `{ok, error?}` |
| `getRuleCoverage` | `{filter}` | `{rules[], workspaces[], matrix}` |

CLI/compilation fallback: `compileNlRule` returns `Empty prompt` for blank input; if an LLM generator exists it sends `buildRuleCompilePrompt` through `generateCoachText` (prompt redacted) and accepts markdown parsed by `parseRule`; otherwise falls back to the local heuristic compiler (markdown with frontmatter + Description/Filter/Trigger/When Triggered/How to Improve/Examples/Test Cases; no detect block; notes explain fallback reasons when present).

## States and Errors

- Shell loading/error/refresh views cover page report loading; `rules` page load wraps `getRules` + `getRuleCoverage` + `getRuleTrust` with coverage/trust failures falling back to empty objects.
- Empty rule list still renders header, search, trust/coverage if any, detail if any, and Available Rules empty state plus "Run Sync to reload rules from disk."
- Save empty/parse failure displays `saveError`, never throws out of action. Explain without selection does nothing. Trust approve/reject without pending path returns error message. Coverage silently treats rule evaluation errors as 0.
- AI generation/explanation failures are shown inline; rule test/traces are local and run synchronously over filtered data.

## Privacy / Network / LLM

- Local parsing/evaluation only; no telemetry or background network.
- LLM calls occur only on explicit **Generate from description** or **Explain Rule**; `generateCoachText` redacts secrets from prompts and uses the configured OpenCode model. Local fallback exists for drafting/explain when the model is unavailable; UI only disables review-style actions based on capability, not these buttons.
- Rule writes are restricted to personal/project rules directories after parse validation; trust file stores approvals/rejections under `~/.ai-engineer-coach/`.

## Deferred / Upstream-Only

- Combined Form + Source editor modal with 13 frontmatter fields, detect template, unknown-frontmatter-preserving form↔source sync, read-only locks, open/cancel/close modal lifecycle, and raw editor as advanced alternative.
- DSL Reference modal, Rule Layers help modal, palette help/coverage modal, local-only filter chip, pending banner with Review & Approve, grouped rule cards with triggered/clean borders, and per-rule preview stats (triggered/flagged/total/rate + 8-week histogram).
- Live Test Rule threshold slider overrides that stay in memory/draft without writing; current sliders persist and auto-approve immediately. Explicit save-threshold workflow and pending approval on threshold save are not implemented.
- Separate per-workspace project-rule trust opt-in gate, distinguishing metric vs rule pending cards in UI, durable rejection display/list, and rule history.
- AI generation retry/validation loop and prompt viewer modal; current compile path is single LLM attempt with heuristic fallback.
- Upstream Rule Editor nested inside Anti-Patterns and `rule-editor` route; current plugin has standalone `rules` page only.

## Recreation Checklist / File Map

- [ ] Register `rules` page (`gui/app-model.ts`), fetch `{rules, coverage, trust}` via `getRules {}`, `getRuleCoverage {filter}`, `getRuleTrust {}` in `shell-controller.ts`.
- [ ] Implement `renderRulesPage` with search/NL generate, trust panel, coverage heatmap (top 15 total>0, thresholds 5/20), detail editor and all statuses/messages.
- [ ] Implement trust store + gate (`trust-store.ts`, `rule-trust.ts`), durable rejection key, approve/reject/revoke RPCs and reload semantics.
- [ ] Implement markdown rule parser, pipeline executor, threshold patcher, coverage calculator, tests and source endpoints in `src/core`/`CoachService`/`rpc.ts`/`index.ts`.
- [ ] Expose `compileNlRule`, `explainRule`, `testRule`, `saveRule`, `updateRuleThreshold`, `getRuleSource`, `getRules`, trust/coverage RPCs; redact prompts via `generateCoachText`.
- [ ] Tests: list/search/filter rules, NL draft fills source, detail load, test result rendering, save invalidation, threshold RPC, explain, trust approve/reject/revoke (incl. durable rejection across sync and metric approval), coverage matrix, threshold auto-approval (`tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`).
