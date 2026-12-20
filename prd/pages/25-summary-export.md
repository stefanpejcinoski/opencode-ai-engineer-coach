# 25. Summary Export

> **Section:** Backend RPC only (no current GUI surface)
> **Route key:** none
> **Source files:** `packages/opencode-plugin/src/core/summary-export.ts` (`SummaryExportInput`, `SummaryExportReport`, `SummaryAutonomy`, `buildSummaryExport`, `buildSummaryExportFromAnalyzer`, `renderSummaryMarkdown`, `renderSummaryJson`, `getSummaryExportFilenames`), `src/coach-service.ts` (`CoachService.getSummaryExport`), `src/index.ts` (RPC handler), `src/rpc.ts` (`getSummaryExport`), `src/core/analyzer.ts` / analyzers backing the report, `src/core/timeline-model.ts` (`WIDE_FAN_OUT`, `prepareTimeline`, `buildLanes`, `buildFamilies`, `buildViewFamilies`, `timelineKpis`), `tests/coach-service.test.ts`, `tests/index.test.ts`, `README.md`.

> **Status:** The current plugin implements **only** the in-memory summary report RPC `getSummaryExport`. There is **no Export Summary button on the Share tab**, no folder picker, no `.md`/`.json` file writing, no toast, no plugin command, no slash command, and no tool that calls it. `getSummaryExport` has no caller in `gui/` (`app.ts`, `page-levelup.ts`, `shell-controller.ts`) or `src/tooling.ts`. The README's "Markdown/JSON summary RPC" is accurate; anything involving files/dialogs/commands is upstream-only/deferred.

## Overview

`getSummaryExport` builds a local Markdown report and matching JSON report for the active filter and returns their text plus UTC date-stamped suggested filenames. The report covers totals, production, activity, flow, anti-patterns (including rules that could not be evaluated), and a Timeline Autonomy and Delegation section containing counts only. It excludes prompt/response text, session names/IDs, repository/branch names, and timeline text. Files are never written; the caller receives strings only.

No network calls and no model calls are made. All report data comes from the in-process `Analyzer` over parsed local OpenCode sessions.

## Current Surface

There is no dedicated page or control. The only current surface is the RPC contract:

- RPC id `ai-engineer-coach`, method **`getSummaryExport`** (`src/rpc.ts` input `anyInput`, output `anyObject`).
- Handler in `src/index.ts`: `getSummaryExport: async (input) => service.getSummaryExport(validateDateFilter(input))`.
- No backend filesystem access in `getSummaryExport`; no `fetch`; no dialog APIs exist in this plugin's server part.

### Input validation

`validateDateFilter(input)` accepts either a flat object or `{ filter: {...} }`:
- If input is neither object nor undefined → throws `"Invalid filter: expected an object"`; if `filter` is defined and not an object → `"Invalid filter: filter must be an object"`.
- `fromDate` / `toDate`: must be strings matching `^\d{4}-\d{2}-\d{2}$` and a real calendar date (round-trips through UTC ISO); otherwise throws `Invalid ${key}: ...`.
- `workspaceId` (or alias `workspace`) must be a string; empty string is ignored; non-string throws.
- Any other properties (e.g., `harness`, arbitrary keys) are ignored/dropped. Result is `undefined` when no valid fields remain, otherwise `{ fromDate?, toDate?, workspaceId? }`.
- `CoachService.getSummaryExport(filter)` re-runs `validateDateFilter(filter)`.

### Behavior and states

- `getSummaryExport` uses `this.analyzer` directly. `CoachService` always constructs `new Analyzer([])` in its constructor and replaces it on `sync()`, so **there is no "analyzer not ready" error**: before sync (or with zero sessions) it returns a valid empty report (zeros, `n/a` dates/streak, empty language/pattern lists, autonomy `null`). Invalid filter input still throws.
- Success response shape:

```ts
{
  markdown: string, // renderSummaryMarkdown(report)
  json: string,     // renderSummaryJson(report): JSON.stringify(report, null, 2) + "\n"
  filenames: {
    markdown: "ai-engineer-coach-summary-YYYY-MM-DD.md",
    json: "ai-engineer-coach-summary-YYYY-MM-DD.json"
  }
}
```

- `generatedAt` is `new Date()` inside `getSummaryExport`, converted to ISO via `toISOString()`; filenames use `generatedAt.toISOString().slice(0, 10)` (UTC date).
- No malformed-output branch: the builder is synchronous and deterministic. Filter validation is the only expected RPC error path; any analyzer exception would propagate as an RPC error.
- No engine-side cookies/state; each call builds a fresh report from current loaded analyzer data.

## Report Schema (`SummaryExportReport`, `schemaVersion: 1`)

Top-level property order: `schemaVersion`, `generatedAt`, `filter`, `totals`, `production`, `activity`, `flow`, `antiPatterns`, `autonomy`.

| Section | Field | Type | Source / formula | Notes |
|---|---|---|---|---|
| top | `schemaVersion` | `1` | literal | JSON/TS literal `1` |
| | `generatedAt` | string | `toIsoString(input.generatedAt)` | defaults to `new Date().toISOString()`; service passes a `Date` |
| | `filter` | `DateFilter` | `input.filter ?? {}` | Validated filter from RPC: `{}` or subset of `fromDate`/`toDate`/`workspaceId` |
| `totals` | `sessions` | number | `analyzer.getStats(filter).totalSessions` | filtered sessions |
| | `requests` | number | `stats.totalRequests` | sum of `session.requestCount` over filtered sessions |
| | `workspaces` | number | `stats.totalWorkspaces` | distinct workspaces in filtered sessions |
| `production` | `totalAiLoc` | number | `codeProduction.summary.totalAiLoc` | |
| | `totalUserLoc` | number | `codeProduction.summary.totalUserLoc` | Often 0 in current production analyzer |
| | `totalLoc` | number | `codeProduction.summary.totalLoc` | |
| | `aiRatio` | number | `codeProduction.summary.aiRatio` | Markdown renders `formatPercent` → `Math.round(value * 100)%` |
| | `topLanguages` | `{language, aiLoc, userLoc}[]` | build from `byLanguage.labels/aiLoc/userLoc` | Map by index (missing arrays default 0); filter `aiLoc > 0 || userLoc > 0`; sort `aiLoc` desc, then `userLoc` desc, then `language.localeCompare`; limit **10** |
| `activity` | `activeDays` | number | `dailyActivity.labels.filter((_, i) => (values[i] ?? 0) > 0).length` | all-turn daily activity |
| | `firstActivityDate` | string \| null | `dailyActivity.labels[0] ?? null` | |
| | `lastActivityDate` | string \| null | `dailyActivity.labels[last] ?? null` | |
| | `maxStreak` | number \| null | `workLifeBalance?.maxStreak ?? null` | human-typed prompt streak; null when WLB null |
| `flow` | `overallScore` | number | `flowState.overallFlowScore` | typed prompts |
| | `deepFlowDays` | number | `flowState.deepFlowDays` | |
| | `totalDays` | number | `flowState.totalDays` | |
| | `avgBlockMin` | number | `flowState.avgBlockMin` | |
| | `suggestions` | string[] | `flowState.suggestions.slice(0, 5)` | max 5 |
| `antiPatterns` | `totalOccurrences` | number | `antiPatterns.totalOccurrences` | |
| | `topPatterns` | array `{id,name,severity,group,occurrences,description,suggestion}` | map `antiPatterns.patterns` | sort `occurrences` desc, severity rank `high:0, medium:1, low:2, unknown:99`, then `name.localeCompare`; limit **10**; examples/details/weekly hist excluded |
| | `notEvaluated` | `{id,name,group,error}[]` | map `antiPatterns.failedRules` from `{ruleId, ruleName, group, error}` | all failed rules (no limit) |
| `autonomy` | `SummaryAutonomy \| null` | see below | `buildAutonomy(timeline)` if `input.timeline` provided, else `null` | counts only; no names |

`buildSummaryExportFromAnalyzer(analyzer, filter?, generatedAt?)` calls, in order, `getStats`, `getCodeProduction`, `getDailyActivity`, `getWorkLifeBalance`, `getFlowState`, `getAntiPatterns`, and optional `getTimelineData?.(filter)` on the analyzer, then `buildSummaryExport`. `Analyzer` provides `getTimelineData`, so the RPC normally includes timeline input.

### `autonomy` fields (`SummaryAutonomy`)

Returned `null` when `input.timeline` is absent or `!data.sessions.some(s => !s.ctx)` (no sessions or every timeline record is context-only `ctx`). Otherwise:
- `p = prepareTimeline(data)` (`bounds [data.from ?? -Infinity, data.to ?? Infinity]`);
- `lanes = buildLanes(p, -Infinity, Infinity)`;
- `{ totals } = buildFamilies(p)`;
- `kpis = timelineKpis(lanes, buildViewFamilies(lanes, p))`;
- `hours(ms) = Math.round(ms / 360_000) / 10` (one decimal hour).

| Field | Formula |
|---|---|
| `typedTurns` | `Σ lane.typed` |
| `automatedTurns` | `Σ lane.automated` |
| `agentHours` | `hours(kpis.agentMs)` |
| `waitsOnYou` | `kpis.waits` |
| `waitsOnQuestionOrPermission` | `kpis.waits - kpis.idleWaits` |
| `questionsAndPermissionsAnswered` | `kpis.answered` |
| `waitHours` | `hours(kpis.waitMs)` |
| `families` | `totals.families` |
| `childSessions` | `totals.children` |
| `childSessionsWithYourInput` | `totals.childrenNeedingYou` |
| `familyCreditSharePct` | `totals.totalCredits > 0 ? Math.round(totals.creditShare) : null` |
| `noInputInChildren` | `totals.alone.families` |
| `youSteppedIn` | `totals.needed.families` |
| `wideFanOut` | `totals.wide.families` (`WIDE_FAN_OUT = 8`, children at any depth) |

`TimelineDataset` carries named fields upstream of this builder, but `buildAutonomy` reads only counts/timings/credits; report contains no session names, prompts, replies, repos, or branches.

## Markdown Rendering (`renderSummaryMarkdown`)

Formatting helpers:
- `formatNumber(value)` = `Intl.NumberFormat("en-US").format(Math.round(value))`.
- `formatPercent(value)` = non-finite `"0%"` else `${Math.round(value * 100)}%`.
- `summarizeFilter(filter)` joins present parts in order `workspace=${workspaceId}`, `harness=${harness}` (legacy helper key; RPC validator drops harness), `from=${fromDate}`, `to=${toDate}` with `", "`; if none → **`All data`**.
- Document ends with a single trailing newline.

Exact layout (conditional sections omitted when empty/null):

```markdown
# AI Engineer Coach Summary

Generated: {report.generatedAt}
Filter: {summarizeFilter(report.filter)}

## Totals
- Sessions: {n}
- Requests: {n}
- Workspaces: {n}
- AI-generated LoC: {n}
- User LoC observed: {n}
- AI ratio: {pct}

## Activity
- Active days: {n}
- First activity date: {firstActivityDate ?? 'n/a'}
- Last activity date: {lastActivityDate ?? 'n/a'}
- Max streak (days you typed a prompt): {maxStreak === null ? 'n/a' : n}

## Flow (from the prompts you typed)
- Overall flow score: {n}
- Deep-flow days: {deepFlowDays} of {totalDays}
- Average block length: {avgBlockMin} min

### Flow Suggestions            (only when suggestions.length > 0)
- {suggestion}

## Autonomy and Delegation (Timeline)    (only when report.autonomy != null)
- Turns you typed: {typed} of {turns}{turns ? ` (${pct(automated/turns)} automated)` : ''}
- Agent time: {agentHours} h
- Waits on you that started in range: {waitsOnYou} ({waitsOnQuestionOrPermission} on a question or permission prompt); time waiting on you in range: {waitHours} h, including waits that began earlier
- Questions and permission prompts you answered: {answered}
- Session families: {families} ({childSessions} child sessions, {childSessionsWithYourInput} with a prompt or answer from you{familyCreditSharePct == null ? '' : `; ${pct}% of credits`})
- Families: {noInputInChildren} with no input from you in their children, {youSteppedIn} where you stepped into a child; {wideFanOut} with 8+ children

## Top Languages
- {language}: {aiLoc} AI LoC, {userLoc} user LoC      (or "- No language data available.")

## Top Anti-Patterns
- {name} ({severity}, {occurrences} occurrence[s]): {suggestion}
  (or "- No anti-patterns detected." when no patterns and no failed rules;
   or "- No anti-patterns detected by the rules that ran." when no patterns and failed rules exist)

### Rules Not Evaluated          (only when notEvaluated.length > 0)
The anti-patterns above leave out these rules, which could not be evaluated:
- {name} ({id}): {error}
```

Notes:
- `turns = typedTurns + automatedTurns`; automated percent suffix only when `turns > 0`.
- Occurrence suffix `occurrence` only when exactly 1; else `occurrences`.
- `familyCreditSharePct` null omits `; N% of credits`.
- `agentHours`/`waitHours` are printed raw with one decimal (not `formatNumber`).
- `Flow Suggestions`, `Autonomy and Delegation (Timeline)`, and `Rules Not Evaluated` sections are omitted when empty/null; `Top Languages` and `Top Anti-Patterns` always render with fallback bullets.
- Uses `WIDE_FAN_OUT` constant (8) in the families bullet.

## JSON Rendering and Filenames

- `renderSummaryJson(report)` = `` `${JSON.stringify(report, null, 2)}\n` `` (2-space pretty print, trailing newline, deterministic key order from the builder).
- `getSummaryExportFilenames(generatedAt = new Date())` uses UTC date `toIsoString(generatedAt).slice(0, 10)`:
  - `ai-engineer-coach-summary-YYYY-MM-DD.md`
  - `ai-engineer-coach-summary-YYYY-MM-DD.json`
- Suggested filenames only; no output paths are created or returned by the RPC.

## API and Data Dependencies

| RPC / analyzer method | Trigger | Input | Return | Notes |
|---|---|---|---|---|
| `getSummaryExport` → `CoachService.getSummaryExport(filter)` | Only direct RPC call (no GUI/tool/command caller) | `anyInput` validated as DateFilter (flat or `{filter}`) | `{ markdown, json, filenames }` or RPC error on invalid filter | Builds report in memory; no file I/O. |
| `analyzer.getStats(filter)` | Report build | DateFilter | `{totalSessions,totalRequests,totalWorkspaces}` | Filtered sessions. |
| `analyzer.getCodeProduction(filter)` | Report build | DateFilter | summary + `byLanguage` arrays | Harness fields stripped in service wrapper elsewhere but builder uses raw analyzer values. |
| `analyzer.getDailyActivity(filter)` | Report build | DateFilter | `{labels, values, loc, sessions, ...}` | All-turn daily activity. |
| `analyzer.getWorkLifeBalance(filter)` | Report build | DateFilter | `WorkLifeBalanceResult \| null` | Human-typed only; null → `maxStreak: null`. |
| `analyzer.getFlowState(filter)` | Report build | DateFilter | `FlowStateData` | Typed prompts; suggestions capped at 5 by exporter. |
| `analyzer.getAntiPatterns(filter)` | Report build | DateFilter | `AntiPatternData` with `patterns`, `totalOccurrences`, `failedRules` | Rule evaluation over filtered data. |
| `analyzer.getTimelineData(filter)` | Report build (optional method) | DateFilter | `TimelineDataset` | Used for autonomy counts via timeline model. |
| `timeline-model` helpers | Autonomy build | dataset | counts | `prepareTimeline`, `buildLanes`, `buildFamilies`, `buildViewFamilies`, `timelineKpis`, `WIDE_FAN_OUT`. |

No filesystem/network/host service calls exist in this path. No RPC `exportSummary`, command `aiEngineerCoach.exportSummary`, dialog, or file writer is registered in this plugin.

## Business Rules and Edge Cases

- **Empty data:** zero sessions still produces a valid report: zeros in totals/production, `activeDays 0`, `firstActivityDate`/`lastActivityDate` `null` → `n/a`, `maxStreak: null` → `n/a`, flow zeros/empty suggestions, `notEvaluated` from failed rules if any, `"No language data available."`, and `"No anti-patterns detected."` vs `"...by the rules that ran."` depending on `notEvaluated`. Autonomy `null` when no non-context sessions.
- **Filter:** only validated `fromDate`/`toDate`/`workspaceId` survive; nested `{filter}` or flat accepted; empty/invalid types throw. The report's `filter` is `{}` when undefined; Markdown prints `Filter: All data`. Date validation is strict calendar validation, not just regex.
- **Determinism/ordering:** `generatedAt` is set at request time; filenames UTC date; top-language/pattern tie-breakers deterministic; JSON property order fixed by object construction; Markdown numbers rounded via en-US `Intl.NumberFormat`; percentages whole numbers.
- **Autonomy edge cases:** `familyCreditSharePct` null when `totalCredits <= 0`; `turns === 0` omits automated percent; waits-on-question is `waits - idleWaits`; hours rounded to 0.1; context-only timelines return null; no session/family names in output.
- **No file overwrite/dialog semantics currently:** because nothing is written, there is no cancel flow, error toast, overwrite behavior, or notification. Any such behavior belongs to deferred upstream functionality.
- **Privacy:** report contains aggregate/local analytics only; excludes prompt/response text, session names/IDs, repository/branch names, file paths, and timeline text; autonomy counts only. `filter.workspaceId` may appear in report/Markdown as `workspace=...`. Generated locally; no network/model calls.
- **Tests:** `tests/coach-service.test.ts` verifies `getAnalyzer()` null before sync/non-null after, and `getSummaryExport({ workspaceId: "alpha" })` returns Markdown containing `# AI Engineer Coach Summary` and `Filter: workspace=alpha`, JSON with `schemaVersion: 1`, `filter: { workspaceId: "alpha" }`, `totals.sessions: 1`, `autonomy` defined, UTC filenames matching `generatedAt` date, and throws on invalid `fromDate` `2026-02-30`. `tests/index.test.ts` verifies handler returns Markdown/JSON/filenames and invalid nested/flat dates reject. There is no dedicated `summary-export.test.ts` in `packages/opencode-plugin/tests`.

## Deferred / Upstream-Only (Not Current Behavior)

Do not implement or document as present without marking as deferred:
- Share tab **Export Summary** button (`#share-export-summary-btn`) and `exportSummary` RPC (`{ok, cancelled?, folder?, markdownPath?, jsonPath?}`); old handler analyzer-ready error; toast "Summary exported."/"Export cancelled."/"Export failed."; cancel silence.
- Native folder picker (`showOpenDialog`, title/labels/default folder), writing `ai-engineer-coach-summary-YYYY-MM-DD.md` then `.json` to the chosen folder, overwrite handling, success notification with **Open Folder**, opening folder externally.
- Top-level **AI Engineer Coach: Export Summary** command with ready wait, local rule trust prompt, log-directory discovery/error, progress notification, worker parsing of all logs, unfiltered export (`Filter: All data`).
- Any file export via `~/Downloads` or another directory; `getSummaryExport` currently returns strings and filenames only. README claim "Exports — Markdown/JSON summary RPC" reflects the RPC, not a button.
- Upstream host (webview/canvas) stubs or commands. This plugin is OpenCode-only.

## Recreation Checklist

1. Keep `src/core/summary-export.ts` report builder types and exact property order; implement `buildSummaryExport`, `buildSummaryExportFromAnalyzer`, `renderSummaryMarkdown`, `renderSummaryJson`, `getSummaryExportFilenames` exactly as specified.
2. Implement top languages (filter nonzero, sort aiLoc/userLoc/name, limit 10), activity dates/active days, flow suggestions slice 5, top patterns sorting/limit 10, failed rules mapping, and autonomy via `timeline-model` with `WIDE_FAN_OUT = 8`, 0.1-hour rounding, and counts-only output.
3. Expose `CoachService.getSummaryExport(filter)` using `validateDateFilter`, `new Date()`, the analyzer snapshot, and returning `{markdown, json, filenames}`; register `getSummaryExport` in `src/rpc.ts` and `src/index.ts` handler.
4. Do not add a Share Export Summary button, folder picker, file writes, toasts, commands, or `exportSummary` RPC for the current implementation; document those as deferred/upstream-only.
5. Preserve privacy exclusions (no prompt text/session/repo/branch names; autonomy counts only) and strict filter validation (invalid dates throw; unknown keys dropped).
6. Verify with `tests/coach-service.test.ts` and `tests/index.test.ts` summary export assertions; add unit coverage for Markdown/JSON rendering and autonomy if extending later.
