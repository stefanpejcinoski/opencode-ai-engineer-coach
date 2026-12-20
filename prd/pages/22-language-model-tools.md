# 22. Language Model Tools (`coach_*`)

> **Section:** OpenCode coaching tool surface — namespace `coach` with 12 tools
> **Route key / command / participant:** tool namespace `coach`; full names `coach_summary`, `coach_activity`, `coach_credits`, `coach_codeProduction`, `coach_flow`, `coach_patterns`, `coach_insights`, `coach_wellbeing`, `coach_workflows`, `coach_sessions`, `coach_contextHealth`, `coach_timeline`
> **Source files:** `packages/opencode-plugin/src/tooling.ts`, `src/mcp/formatters.ts`, `src/core/redact-secrets.ts`, `src/core/constants.ts` (`FF_TOKEN_REPORTING_ENABLED`), `src/core/timeline-model.ts`, `src/core/prompt-cache-causes.ts`, `src/coach-service.ts` (`getAnalyzer`), `README.md`, `packages/opencode-plugin/README.md`; tests `packages/opencode-plugin/tests/tooling.test.ts`, `tests/index.test.ts`, `tests/llm.test.ts`
> **Host availability:** OpenCode server plugin only, registered from `setup(ctx)` through `ctx.tool.transform`. Not present in the native GUI host process; the GUI reaches data through the typed RPC contract instead.

## Overview

The plugin registers 12 OpenCode tools in the `coach` namespace. Each tool wraps one or more `Analyzer` methods, runs a compacting formatter that produces concise LLM-friendly JSON (strips large arrays, computes ratios/trends/sparklines, adds narrative hints), serializes with `JSON.stringify(data, null, 2)`, scrubs credential-shaped substrings with `redactSecrets`, and returns `{ content: string }` to the OpenCode host. The tools are what the `coach` agent and slash-command sessions (page 21) can call, and they are available to any OpenCode model with tool access.

Tools are read-only and read from the in-process `CoachService` analyzer, which is populated by RPC `sync` when the Coach dashboard loads or when **Sync** is pressed. If the analyzer is null (`sync` has not run), every tool returns the fixed no-data message.

**OpenCode-only surface differences:**

- **12 tools, not 13:** `coach_harnessComparison` is intentionally absent; no harness-comparison formatter or schema field exists.
- **No harness filter:** shared filter properties are `fromDate`, `toDate`, `workspaceId` only. Tool descriptions and formatter outputs omit per-harness breakdowns.
- **`coach_credits` is enabled:** `FF_TOKEN_REPORTING_ENABLED = true`, so credits returns `formatCredits` JSON with coverage data. The dormant flag-off migration message remains in code but is not returned while the flag is true.
- **Timeline wording:** notes and masking refer to OpenCode records and OpenCode credit logging.

## Layout and Regions

Non-UI server surface. Registration structure:

- **Namespace:** `editor.namespace({ name: "coach", description: "AI Engineer Coach usage analytics tools" })`.
- **Definitions:** `COACH_TOOL_DEFS` entries `{ name, description, input, invoke(analyzer, input) }`, with `name` = local tool name (`summary`, …, `timeline`), exposed as `coach_<name>`.
- **Registration (`registerCoachTools(ctx, service)`):**

```ts
const tool = (ctx as Partial<CoachPluginContext>).tool;
if (!tool || typeof tool.transform !== "function") return;

await tool.transform((editor) => {
  editor.namespace({
    name: "coach",
    description: "AI Engineer Coach usage analytics tools",
  });
  for (const def of COACH_TOOL_DEFS) {
    editor.add({
      name: def.name,
      description: def.description,
      input: def.input as never,
      execute: async (input: unknown) => {
        const analyzer = service.getAnalyzer();
        if (!analyzer) return { content: NO_DATA_MESSAGE };
        const rec =
          typeof input === "object" && input !== null && !Array.isArray(input)
            ? (input as Record<string, unknown>)
            : {};
        return { content: def.invoke(analyzer, rec) };
      },
    });
  }
});
```

- **Egress (`textResult`):** `redactSecrets(JSON.stringify(data, null, 2))`. The no-data message bypasses formatters/redaction (fixed plain text). The credits flag-off fallback (when `FF_TOKEN_REPORTING_ENABLED` is false) would bypass redaction as plain text, but is currently unreachable because the flag is true.
- **No plugin-side host metadata:** OpenCode tool registration here does not define `prepareInvocation` messages, confirmation prompts, structured content, timeouts, or cancellation handling; the host wraps `{ content }` as its tool result.

### Shared filter parsing

`parseFilter(input)`:

- If none of `fromDate`, `toDate`, `workspaceId` is truthy → returns `undefined` (all data).
- Otherwise returns a `DateFilter` copying only string-typed values among those three keys.
- No `harness` key is read or produced.
- No date validation in `parseFilter` (timeline has its own civil-date validation below; other formatters pass filter strings directly to analyzer calls).

`parsePositiveInteger(value, max?)` used by `sessions`:

- Returns `undefined` for non-number, non-finite, `Math.floor(value) < 1`.
- Floors floats and clamps to `max` when provided (`50` for `pageSize`).

## Controls and Fields

### Shared filter schema (`FILTER_SCHEMA`)

| Property | Type | Description in code | Used by |
|---|---|---|---|
| `fromDate` | string | `ISO date string (YYYY-MM-DD) for the start of the date range` | All tools |
| `toDate` | string | `ISO date string (YYYY-MM-DD) for the end of the date range` | All tools |
| `workspaceId` | string | `Filter to a specific workspace by its ID` | All tools |

(No `harness` property.)

### Tool catalogue (all 12)

| # | Full name | Local name | Description (`COACH_TOOL_DEFS.description`) | Input schema |
|---|---|---|---|---|
| 1 | `coach_summary` | `summary` | `Get a high-level summary of AI coding assistant usage including session counts, recommendations, and top anti-patterns. Use this as a starting point for coaching conversations.` | Shared filter properties only |
| 2 | `coach_activity` | `activity` | `Get daily activity data including requests, LOC produced, and sessions. Good for understanding work patterns and productivity trends.` | Shared filter properties only |
| 3 | `coach_credits` | `credits` | `Get AI credit usage including total credits consumed, per-model breakdown, daily trend, and most expensive requests. Use to discuss cost optimization.` | Shared filter properties only |
| 4 | `coach_codeProduction` | `codeProduction` | `Get code production metrics: AI-generated vs user-written LOC, language breakdown, and workspace distribution. Use to discuss code quality and AI leverage.` | Shared filter properties only |
| 5 | `coach_flow` | `flow` | `Get flow state analysis: deep work scores, best hours for focused work, follow-up latency, and session continuity. Use to discuss developer productivity and focus.` | Shared filter properties only |
| 6 | `coach_patterns` | `patterns` | `Get detected anti-patterns and practice recommendations with severity, group scores, and trends. The primary tool for improvement coaching.` | Shared filter properties only |
| 7 | `coach_insights` | `insights` | `Get advanced insights: learning velocity, intent classification, spec-driven development rate, prompt maturity grade, and sustainable pace assessment.` | Shared filter properties only |
| 8 | `coach_wellbeing` | `wellbeing` | `Get work-life balance score, time distribution (late night vs work hours), weekend ratio, burnout risk, and sustainable pace alerts.` | Shared filter properties only |
| 9 | `coach_workflows` | `workflows` | `Get repeated workflow clusters that could be automated with custom skills, including frequency, workspaces, and draft skill suggestions.` | Shared filter properties only |
| 10 | `coach_sessions` | `sessions` | `Browse or search individual coding sessions. Use sessionId for detail view, or page/search to browse. Shows prompts, models, tools, and work types.` | `sessionId` string (`Get detail for a specific session by ID`); `page` integer min 1 (`Page number (1-based) for paginated session list`); `pageSize` integer min 1 max 50 (`Number of sessions per page (max 50)`); `search` string (`Search term to filter sessions by workspace name or message content`); plus shared filter properties |
| 11 | `coach_contextHealth` | `contextHealth` | `Get context management health: context window utilization, compaction events, prompt-cache efficiency and why the cache broke, config health scores, agentic readiness, and instruction quality per workspace.` | Shared filter properties only |
| 12 | `coach_timeline` | `timeline` | `Get autonomy and delegation analysis from the Timeline: agent time, turns the user typed versus automated, how long agents worked unattended, how often and how long they waited on the user, peak parallel sessions, and session families (a coordinator and the child sessions it started) with credits and what the logs show (no input in children, you stepped in, wide fan-out). Session and repository names are always masked. Use to coach on delegation.` | `date` string (`Day to analyze (YYYY-MM-DD); defaults to the latest active day`); plus shared filter properties |

The tool input schemas are `{ type: "object", properties: { ... } }` without `required` or `additionalProperties: false`.

## Data Displayed

All tool results are JSON text (pretty-printed, 2-space indent), passed through `redactSecrets` except the plain no-data message (and dormant credits-off fallback). Shared formatter helpers:

- `trend(values)` compares average of first half vs second half; returns `'increasing'` / `'decreasing'` / `'stable'` when percentage change is > 10% / < -10% / otherwise; fewer than 2 values → `'stable'`.
- `sparkline(values, maxLen = 14)` uses Unicode blocks `▁▂▃▄▅▆▇█` over last 14 values; empty → `''`; all-zero → repeated lowest block.
- `pct(n, d)` = `Math.round((n / d) * 1000) / 10`, or `0` when denominator is 0.
- `typedPromptBasis(basis)` = `{ counts: 'prompts the user typed', typedPrompts: basis.humanTurns, automatedTurnsLeftOut: basis.automatedTurns }`.
- `sustainablePace(insights)` = `{ counts: 'prompts the user typed', burnoutRisk, alerts, currentStreak, weekendTrending, lateNightTrending }`.
- `notEvaluated(ap)` maps `ap.failedRules` to `{ rule: rule.ruleName, group, error }`.
- `topN(arr, n)` = `arr.slice(0, n)`.

### 1. `coach_summary` → `formatSummary`

Analyzer: `getStats`, `getRecommendations`, `getAntiPatterns`.

```json
{
  "overview": { "totalSessions": 0, "totalRequests": 0, "totalWorkspaces": 0 },
  "recommendations": {
    "summary": "{good} good, {needsImprovement} need improvement, {critical} critical",
    "critical": [{ "check": "name", "score": 0, "finding": "", "recommendation": "" }],
    "needsImprovement": [{ "check": "name", "score": 0, "finding": "", "recommendation": "" }]
  },
  "antiPatterns": {
    "totalOccurrences": 0,
    "count": 0,
    "topByOccurrence": [{ "name": "", "severity": "", "occurrences": 0, "group": "", "suggestion": "" }],
    "groupScores": [{ "group": "", "score": 0, "topIssue": "" }],
    "notEvaluated": [{ "rule": "", "group": "", "error": "" }]
  }
}
```

Limit: `topByOccurrence` = top 5 patterns sorted by occurrences desc; `good` recommendations are counted only.

### 2. `coach_activity` → `formatActivity`

Analyzer: `getDailyActivity`, `getCalendarActivity`.

```json
{
  "summary": { "totalRequests": 0, "totalLoc": 0, "totalSessions": 0, "activeDays": 0, "totalDays": 0, "avgRequestsPerActiveDay": 0 },
  "activityTrend": "increasing|decreasing|stable",
  "sparkline": "▁▂…",
  "recentDays": [{ "date": "YYYY-MM-DD", "requests": 0, "focusScore": 0 }],
  "recentDaysBasis": { "counts": "prompts the user typed", "typedPrompts": 0, "automatedTurnsLeftOut": 0 }
}
```

Details/limits: `totalRequests`, `totalLoc`, `totalSessions` sum `daily` arrays across all turns; `activeDays` = days with `values[i] > 0`; `totalDays` = `daily.labels.length`; `avgRequestsPerActiveDay` rounded (0 when no active days); `recentDays` = 7 most recent calendar days sorted date desc (counts typed prompts only; basis note included); sparkline over `daily.values`. No `harnessBreakdown` field is emitted.

### 3. `coach_credits` → `formatCredits` (enabled: `FF_TOKEN_REPORTING_ENABLED = true`)

Analyzer: `getAiCredits`, `getTokenCoverage`.

```json
{
  "summary": { "totalCredits": 0, "totalRequests": 0, "countedRequests": 0, "avgCreditsPerRequest": 0, "avgCreditsPerDay": 0, "missingPct": 0 },
  "topModels": [{ "model": "", "credits": 0, "requests": 0, "inputTokens": 0, "outputTokens": 0 }],
  "creditTrend": "increasing|decreasing|stable",
  "sparkline": "…",
  "tokenCoverage": {
    "totalSessions": 0,
    "totalRequests": 0,
    "countedRequests": 0,
    "missingPct": 0
  },
  "topCostlyRequests": [{ "model": "", "credits": 0, "inputTokens": 0, "outputTokens": 0, "preview": "<=120 chars", "workspace": "" }]
}
```

Limits/notes: credits rounded to 2 decimals (`Math.round(x * 100) / 100`); `topModels` = top 5 by credits desc; `topCostlyRequests` = top 5 with `preview` truncated to 120 chars; sparkline over `credits.daily.credits`. `tokenCoverage` has no `byHarness` array.

Dormant flag-off behavior (not active): `CREDITS_DISABLED_MESSAGE` remains in `tooling.ts` for `FF_TOKEN_REPORTING_ENABLED === false`; it is the plain `"Don't Panic…"` migration message with an `[INSTRUCTION]` relay block, not JSON and not passed through `redactSecrets`. With the current flag value `true`, it is never returned.

### 4. `coach_codeProduction` → `formatCodeProduction`

Analyzer: `getCodeProduction`.

```json
{
  "summary": { "totalAiLoc": 0, "totalUserLoc": 0, "totalLoc": 0, "aiRatio": 0, "locCost2010": 0 },
  "topLanguages": [{ "language": "", "aiLoc": 0, "userLoc": 0 }],
  "productionTrend": "increasing|decreasing|stable",
  "sparkline": "…",
  "topWorkspaces": [{ "workspace": "", "aiLoc": 0, "userLoc": 0 }]
}
```

Limits: `aiRatio` = `Math.round(aiRatio * 1000) / 10` (percent, 1 decimal); `topLanguages` = top 10 by combined AI+user LOC desc; `topWorkspaces` = top 5 by combined LOC desc; sparkline over `dailyTimeline.aiLoc`.

### 5. `coach_flow` → `formatFlow`

Analyzer: `getFlowState`, `getHeatmap`.

```json
{
  "basis": { "counts": "prompts the user typed", "typedPrompts": 0, "automatedTurnsLeftOut": 0 },
  "summary": { "overallFlowScore": 0, "avgFollowUpSec": 0, "avgBlockMin": 0, "deepFlowDays": 0, "totalDays": 0, "deepFlowRate": 0 },
  "bestHoursForDeepWork": [{ "hour": "9:00", "flowScore": 0 }],
  "peakActivityHours": [{ "hour": "9:00", "totalRequests": 0 }],
  "flowTrend": "increasing|decreasing|stable",
  "sparkline": "…",
  "suggestions": [],
  "recentDays": [{ "date": "YYYY-MM-DD", "flowScore": 0, "flowLabel": "", "longestBlockMin": 0, "totalHours": 0 }]
}
```

Limits: `avgFollowUpSec` and `avgBlockMin` rounded; `deepFlowRate` = `pct(deepFlowDays, totalDays)`; `bestHoursForDeepWork` top 5 hourly-flow entries with score > 0 sorted desc, `flowScore` rounded; `peakActivityHours` top 5 hours from heatmap column sums > 0; `recentDays` 7 most recent sorted desc, `flowScore` rounded, `totalHours` 1 decimal; `basis` from `heatmap.turnBasis` (peak hours count typed prompts).

### 6. `coach_patterns` → `formatPatterns`

Analyzer: `getAntiPatterns`, `getRecommendations`.

```json
{
  "antiPatterns": {
    "total": 0,
    "totalOccurrences": 0,
    "bySeverity": { "high": 0, "medium": 0, "low": 0 },
    "patterns": [{ "name": "", "severity": "high|medium|low", "group": "", "occurrences": 0, "description": "", "suggestion": "", "trend": "increasing|decreasing|stable" }],
    "notEvaluated": [{ "rule": "", "group": "", "error": "" }]
  },
  "recommendations": [{ "check": "", "category": "", "score": 0, "status": "critical|needs-improvement|good", "finding": "", "recommendation": "" }],
  "groupScores": [{ "group": "", "score": 0, "weekOverWeekChange": 0, "topIssue": "", "improvements": [] }]
}
```

Sorting: `patterns` sorted severity high→medium→low then occurrences desc; `trend` from `weeklyHist.counts`; all patterns returned (no cap); `notEvaluated` lists rules that failed evaluation.

### 7. `coach_insights` → `formatInsights`

Analyzer: `getInsights`.

```json
{
  "learningVelocity": {
    "totalLanguages": 0,
    "newLanguagesLearned": 0,
    "topLanguages": [{ "language": "", "firstSeen": "", "weekCount": 0 }],
    "trend": "increasing|decreasing|stable"
  },
  "intentClassification": { "distribution": {}, "avgRequestsByIntent": {} },
  "specDriven": { "totalSessions": 0, "specDrivenRate": 0, "trend": "…" },
  "productionReview": { "totalAiLoc": 0, "estimatedReviewedLoc": 0, "reviewRatio": 0 },
  "promptMaturity": {
    "overallGrade": "",
    "score": 0,
    "dimensions": {},
    "trend": "…",
    "weakestPrompts": [{ "grade": "D|F", "issues": [], "promptPreview": "<=150 chars" }]
  },
  "sustainablePace": {
    "counts": "prompts the user typed",
    "burnoutRisk": "",
    "alerts": [],
    "currentStreak": 0,
    "weekendTrending": false,
    "lateNightTrending": false
  }
}
```

Limits: `topLanguages` top 10; `weakestPrompts` top 3 samples with grade D or F, prompt text truncated to 150 chars (prompt content is sent after egress redaction); `specDrivenRate`/`reviewRatio` 1-decimal percentages; `sustainablePace` uses basis note shape.

### 8. `coach_wellbeing` → `formatWellbeing`

Analyzer: `getWorkLifeBalance`, `getInsights`.

- If `getWorkLifeBalance(f)` returns falsy: `{ "status": "no-data", "message": "Not enough data to assess work-life balance: no prompts the user typed in range." }`.
- Otherwise:

```json
{
  "basis": { "counts": "prompts the user typed", "typedPrompts": 0, "automatedTurnsLeftOut": 0 },
  "workLifeBalance": {
    "score": 0,
    "weekendRatio": 0,
    "timeDistribution": {},
    "avgStartHour": 0,
    "avgEndHour": 0,
    "avgSpanHours": 0,
    "maxStreak": 0,
    "maxBreak": 0,
    "activeDays": 0
  },
  "sustainablePace": { "counts": "prompts the user typed", "burnoutRisk": "", "alerts": [], "currentStreak": 0, "weekendTrending": false, "lateNightTrending": false }
}
```

`weekendRatio` 1-decimal percent; hours 1 decimal.

### 9. `coach_workflows` → `formatWorkflows`

Analyzer: `getWorkflowOptimization`.

```json
{
  "summary": { "totalClusters": 0, "totalRepetitions": 0, "estimatedTimeSavedMins": 0 },
  "topClusters": [{
    "label": "",
    "canonicalPrompt": "<=120 chars",
    "occurrences": 0,
    "sessions": 0,
    "workspaces": 0,
    "cancelRate": 0,
    "skillDraft": "<=200 chars"
  }],
  "topWorkspaces": []
}
```

Limits: `topClusters` top 10 by occurrences desc; `workspaces` is a count; `cancelRate` 1-decimal percent; `canonicalPrompt` truncated 120; `skillDraft` truncated 200; `topWorkspaces` top 5.

### 10. `coach_sessions` → `formatSessions`

Analyzer: `getSessionDetail(sessionId)` when `sessionId` is truthy; otherwise `getSessions(page, pageSize, filter, search)`.

- **Detail mode:**
  - Missing session → `{ "error": "Session not found" }`.
  - Found:

```json
{
  "sessionId": "",
  "workspaceName": "",
  "creationDate": 0,
  "lastMessageDate": 0,
  "requestCount": 0,
  "requests": [{
    "timestamp": 0,
    "prompt": "<=200 chars",
    "responsePreview": "<=200 chars",
    "model": "",
    "toolsUsed": [],
    "agentName": "",
    "workType": ""
  }],
  "truncated": false
}
```

Limits: first 30 requests only; `truncated` true when `requests.length > 30`; prompt and response previews truncated to 200 chars each (empty string when absent). No `harness` field.

- **List mode:**
  - Defaults: `page = 1`; `pageSize = Math.min(params.pageSize ?? 20, 50)`; `parsePositiveInteger` floors numbers, rejects non-finite / < 1 (undefined), clamps `pageSize` to max 50 at the tool boundary; `search` passed through; shared filter parsed.

```json
{
  "total": 0,
  "page": 1,
  "pageSize": 20,
  "sessions": [{ "sessionId": "", "workspaceName": "", "creationDate": 0, "lastMessageDate": 0, "requestCount": 0, "firstMessage": "<=120 chars" }]
}
```

Limits: `firstMessage` truncated 120 chars.

### 11. `coach_contextHealth` → `formatContextHealth`

Analyzer: `getContextManagement`, `getPromptCache`, `getTokenTypes`, `getConfigHealth`.

Current OpenCode-only output shape:

```json
{
  "promptCache": {
    "reporting": {
      "reported": true,
      "granularity": "",
      "hitPct": null,
      "writtenPct": null,
      "inputCostSavedPct": null,
      "costNote": "present when inputCostSavedPct < 0",
      "inputCostOnMissesPct": null,
      "breaksPer100Calls": null,
      "requestsWithData": 0,
      "totalRequests": 0
    },
    "cacheBreaks": {
      "breaks": 0,
      "per100Calls": 0,
      "rebuiltTokens": 0,
      "rebuiltYouCanChangePct": 0,
      "rebuiltPartlyYoursPct": 0,
      "causes": [{ "cause": "", "who": "", "breaks": 0, "rebuiltPct": 0, "inputCostPct": 0 }],
      "cacheMissOrigins": [{ "origin": "", "pct": 0, "inputCostPct": 0 }],
      "cacheLifetimes": [{ "model": "", "seconds": 0 }],
      "returnsAfterExpiry": { "expired": 0, "of": 0, "notMeasured": 0 },
      "medianMinutesSinceCacheRefreshAtExpiry": 0
    },
    "returnsWithoutCacheData": {
      "returnsAfterExpiry": { "expired": 0, "of": 0, "notMeasured": 0 }
    },
    "tips": []
  },
  "tokenTypes": {
    "sources": [{
      "source": "",
      "requests": 0,
      "reasoning": {
        "basis": "",
        "mainPctOfOutput": null,
        "subagentPctOfOutput": null,
        "byEffort": [{ "effort": "", "stream": "", "pctOfOutput": 0, "calls": 0 }]
      },
      "compaction": {
        "count": 0,
        "automatic": 0,
        "failed": 0,
        "avgTokensBefore": 0,
        "avgTokensAfter": 0,
        "removedPct": 0,
        "compactionCallInputPctOfMainInput": 0,
        "modelMinutes": 0
      },
      "subagents": {
        "runs": 0,
        "totalTokens": 0,
        "pctOfAllTokens": 0,
        "byType": [{ "type": "", "runs": 0, "tokens": 0 }]
      },
      "truncation": {},
      "latency": [{ "model": "", "calls": 0, "firstTokenP50Ms": 0, "firstTokenP90Ms": 0, "callP50Ms": 0, "callP90Ms": 0 }]
    }],
    "tips": []
  },
  "contextManagement": {
    "overallScore": 0,
    "estimatedContextWindow": 0,
    "totalCompactions": 0,
    "fullCompactions": 0,
    "simpleCompactions": 0,
    "sessionsWithTokenData": 0,
    "totalSessions": 0,
    "tips": [],
    "workspaces": [{ "workspace": "", "score": 0, "verdict": "", "avgUtilization": 0, "peakUtilization": 0, "contextWindow": "", "compactions": 0 }],
    "composition": {
      "coverage": {},
      "reported": true,
      "requestsWithData": 0,
      "totalRequests": 0,
      "weighting": "",
      "avgPromptTokens": null,
      "sharePct": {},
      "toolHeavyPct": 0,
      "avgToolDefinitionTokens": 0,
      "maxAvailableTools": 0,
      "topSystemSegments": []
    }
  },
  "configHealth": {
    "overallScore": 0,
    "suggestions": [],
    "agenticReadiness": { "score": 0, "missingSignals": [{ "label": "", "detail": "" }] },
    "workspaceSummary": [{ "workspace": "", "hasInstructions": false, "hasPrompts": false, "hasAgents": false, "qualityScore": 0, "staleContext": false, "suggestions": [] }]
  }
}
```

Details/limits:

- `promptCache.reporting` is either `null` or an object for the selected data entry: chooses the first harness entry with `requestsWithData > 0`, else the first entry. No harness name is emitted. `reported` = `requestsWithData > 0`; `granularity` = reporting granularity; `hitPct`/`writtenPct`/`inputCostSavedPct`/`inputCostOnMissesPct` from `all`/`cost` (null when unavailable); `costNote` exact text when `savedPct < 0`: `Caching cost more than it saved: cache writes, billed above the input price, outweighed what cache reads saved.`
- `promptCache.cacheBreaks` is `null` when no attribution; else `causes` top 6, `cacheMissOrigins` all origins with `exportedOriginName`, `cacheLifetimes` all TTL rows, `medianMinutesSinceCacheRefreshAtExpiry` from `idle.medianIdleMinutes`.
- `promptCache.returnsWithoutCacheData` is `null` unless returns without cache data exist.
- `tokenTypes.sources[].reasoning`/`compaction`/`subagents`/`latency` are `null` when the source lacks that data; `byEffort` all mapped entries; `byType` top 6; `latency` top 5; `modelMinutes` rounded minutes. No `harnessesWithoutTokenTypes` field.
- `contextManagement.workspaces` = top 5 sorted by score ascending (weakest first), `avgUtilization`/`peakUtilization` rounded, `contextWindow` = `windowSource`.
- `contextManagement.composition` is omitted (`undefined`, dropped by JSON stringify) when `ctx.composition` is null; otherwise `formatComposition` returns the single selected entry's coverage/reporting/weighting/share fields above and `topSystemSegments` top 5.
- `configHealth.workspaceSummary` = top 5 sorted by `instructionQualityScore` ascending (weakest first), `suggestions` top 3; `missingSignals` only signals where `!present`.
- No per-harness arrays or harness labels leak in the cache/token-type outputs (OpenCode-only surface; covered by type/field shape and tests).

### 12. `coach_timeline` → `formatTimeline`

Analyzer: `getTimelineData(filter)`; helpers `prepareTimeline`, `buildLanes`, `buildViewFamilies`, `timelineKpis`, `timelineWindow`, `viewInsights`, `buildFamilies`, `familiesInsights`, `VERDICTS`, `createNamer(p, true)` (masking).

**Validation first:**

- `isCivilDate` requires `/^\d{4}-\d{2}-\d{2}$/` and a real calendar date (rejects e.g. `2026-11-31`, `2026-02-30`).
- If `date` is provided and invalid → `{ "error": "Not a calendar date: {date}. Use YYYY-MM-DD." }`.
- If `fromDate` or `toDate` in filter is invalid → same error for that bound.
- If there are no active sessions in range → `{ "requested": { "from": …|null, "to": …|null }, "sessions": 0, "note": "No sessions in this range." }`.

**Full result shape:**

```json
{
  "requested": { "from": "YYYY-MM-DD|null", "to": "YYYY-MM-DD|null" },
  "observed": { "firstActiveDay": "YYYY-MM-DD", "lastActiveDay": "YYYY-MM-DD", "activeDays": 0, "sessions": 0 },
  "automatedTurnPct": 0,
  "day": {
    "date": "YYYY-MM-DD",
    "sessions": 0,
    "turns": 0,
    "typedTurns": 0,
    "agentHours": 0,
    "agentMinutesPerTypedPrompt": null,
    "longestUnattendedMinutes": 0,
    "waitsOnUser": { "started": 0, "onQuestionOrPermission": 0, "minutes": 0, "atLeast30Min": 0 },
    "questionsAndPermissionsAnswered": 0,
    "peakParallelSessions": 0,
    "childSessions": 0,
    "childCreditSharePct": null,
    "insights": []
  },
  "families": {
    "count": 0,
    "sessionsInFamilies": 0,
    "childSessions": 0,
    "childSessionsWithYourInput": 0,
    "promptsTypedIntoChildren": 0,
    "answersInChildren": 0,
    "creditSharePct": null,
    "childCreditSharePct": null,
    "verdicts": {
      "noInputInChildren": { "families": 0, "creditSharePct": null },
      "youSteppedIn": { "families": 0, "creditSharePct": null },
      "wideFanOut": { "families": 0, "creditSharePct": null }
    },
    "insights": [],
    "top": [{
      "name": "Session 1",
      "repository": "Repository A",
      "repositories": [],
      "sessions": 0,
      "children": 0,
      "verdict": "",
      "wideFanOut": false,
      "promptsTypedIntoChildren": 0,
      "answersInChildren": 0,
      "agentHours": 0,
      "creditSharePct": null,
      "habitToConsider": ""
    }]
  },
  "notes": [ "…6 strings…" ]
}
```

Details:

- `day` defaults to the latest active day (`p.days[p.days.length - 1]`) when `date` is omitted. If the chosen day is outside requested `fromDate`/`toDate`, `lanes = []` and `day` becomes `{ "date": day, "sessions": 0, "note": "This day is outside the requested range." }`. If inside range but no activity: `{ "date": day, "sessions": 0, "note": "No activity on this day in the selected range." }`.
- `automatedTurnPct` = percentage of all turns (`typed + automated` over observed days) that were automated, or `null` when there are no turns.
- `agentHours` = `Math.round(agentMs / 360_000) / 10` (1 decimal); minute fields rounded from ms/60 000; `agentMinutesPerTypedPrompt` null when no typed prompts; `waitsOnUser.onQuestionOrPermission` = waits minus idle waits; `childCreditSharePct` 1 decimal or null when no credits.
- Credits: `creditSharePct` family values are `Math.round(value)` or `null` when `totals.totalCredits <= 0`; OpenCode sessions do not log credits, so these are typically `null`.
- `families.top` = top 5 families from `overview.families`; `name`/`repository` are masked by `createNamer(p, true)` (e.g. `Session 1`, `Repository A`); `habitToConsider` combines verdict habit with wide habit when wide; no prompt text; branches never sent.
- `notes` are the six explanation strings returned verbatim:
  1. `Agent time: per turn, the time from its prompt to its last logged agent activity, minus the time that turn was stopped on a question or a permission prompt; then merged per session, so overlapping turns count once.`
  2. `Waits on the user: per session, gaps of 2 to 120 min (both included) from the end of its work to the next typed prompt, plus answered questions and user-decided permission prompts from request to result (none when the answer was recorded before the request was logged), counted once where they overlap, then summed over sessions (session-minutes: a coordinator and its child waiting on one question both count). "started" counts waits that began on the day. An answer is dated by OpenCode's own record of it when logged, else by the result.`
  3. `Unattended: per family, from one of the user's prompts or answers (a relayed answer paired with the child's record of it is one answer), for as long as the family's agent work kept running (pauses of at most 2 min don't end it), up to the user's next prompt or answer anywhere in the family.`
  4. `A child session has the user's input when the user typed into it or answered one of its questions or permission prompts. This is what the logs show, not a judgment of the brief.`
  5. `Session and repository names are always masked here; the Timeline page shows them locally.`
  6. `Credits are not logged for OpenCode sessions; credit shares are null when none were logged.`

### Secret redaction at egress (`redactSecrets`)

Applied in order to the serialized JSON string for every JSON tool result. Best-effort, conservative masking of credential-shaped substrings while keeping prose/code readable:

| Pattern | Replacement / behavior |
|---|---|
| PEM private-key block (`-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?----- … END …` or to end) | `[REDACTED:private-key]` |
| GitHub tokens `gh[pousr]_…` / `github_pat_…` (20–255 chars) | `[REDACTED:github-token]` |
| AWS access key IDs (`AKIA`/`ASIA`/`ABIA`/`ACCA` + 16) | `[REDACTED:aws-key-id]` |
| Slack tokens `xox[baprs]-…` and `xapp-…` | `[REDACTED:slack-token]` |
| Google API keys `AIza…` (35) | `[REDACTED:google-api-key]` |
| npm tokens `npm_…` (36) | `[REDACTED:npm-token]` |
| GitLab PAT `glpat-…` | `[REDACTED:gitlab-token]` |
| Context7 keys `ctx7sk-…` | `[REDACTED:api-key]` |
| Stripe / underscore keys `[srp]k_(live\|test)_…` | `[REDACTED:stripe-key]` |
| `sk-…` (20–250) | `[REDACTED:api-key]` |
| JWTs `eyJ… . … . …` | `[REDACTED:jwt]` |
| Connection-string credentials `scheme://user:pass@` | `scheme://[REDACTED]@` |
| `Bearer` / `Basic` auth header values (16–512 chars) | `Bearer [REDACTED]` / `Basic [REDACTED]` |
| Doubled-quote JSON secret assignments (`""client_secret"":""value""`), quoted assignments (`"password": "two words here"`), and bare key/value assignments (`token=…`, value 8–512 non-space chars) for key names `api[_-]?key`, `access[_-]?key`, `secret`, `token`, `password`, `passwd`, `credential(s)` (not preceded by alphanumeric) | value replaced with `[REDACTED]`, quotes preserved |

No-session-data formatters additionally omit session IDs/workspace names/prompt text by construction (prompt cache/token types counts/ratios only; timeline masking). `generateCoachText` (explicit server LLM helpers) also redacts prompts before calling the OpenCode model.

## Interactions

### Invocation flow

1. An OpenCode model (via the `coach` agent, a slash-command session, or direct tool use) requests a `coach_*` tool with JSON input.
2. The OpenCode host invokes the registered tool `execute(input)`.
3. `service.getAnalyzer()` returns the analyzer if `sync()` has run, else `null`.
4. If null → returns `{ content: NO_DATA_MESSAGE }` (exact fixed plain text).
5. Otherwise the input is coerced to a plain record (non-object/array/null → `{}`), `def.invoke(analyzer, input)` runs:
   - builds filter via `parseFilter`,
   - calls analyzer methods,
   - formats to an object/string,
   - JSON serializes (2-space), redacts secrets, returns `{ content }`.
6. The OpenCode host passes `content` to the model as the tool result.

No tool registration invokes `sync` itself; no confirmation prompt or cancellation callback is registered by the plugin.

### Scenarios

| Scenario | Trigger | Behavior | Success | Failure / edge |
|---|---|---|---|---|
| Dashboard opened / Sync pressed | RPC `sync` populates service analyzer | All tools run against cached analyzer | JSON summary returned | — |
| Tool called before data load | Fresh server/session, no RPC `sync` yet | `getAnalyzer()` null → every tool returns `No data loaded yet. Open the AI Engineer Coach dashboard first to load your session data.` | Model can relay no-data message | No automatic load triggered |
| Filter supplied | `fromDate`/`toDate`/`workspaceId` | `parseFilter` copies string values | Filtered analytics | No validation in `parseFilter` for non-timeline tools; timeline validates `date`/bounds |
| Empty filter object | No filter fields or empty strings | `parseFilter` returns `undefined` (all data) | Unfiltered output | — |
| Sessions detail | `sessionId` given | Uses `getSessionDetail`; ignores page/pageSize/search/filter for detail branch | Up to 30 requests with 200-char previews; `truncated` flag | Unknown id → `{ "error": "Session not found" }` |
| Sessions browse | No `sessionId` | Uses `getSessions(page, pageSize, filter, search)` | `pageSize` defaults 20, max 50; `page` defaults 1; non-positive/non-finite/non-number values ignored → defaults; floats floored and clamped | Schema advertises integer min/max; coercion is permissive |
| Credits | `coach_credits` invoked | `FF_TOKEN_REPORTING_ENABLED === true` → `formatCredits` JSON, including `tokenCoverage` summary | Local token/credit estimates with coverage | Not billing-grade; no by-harness breakdown |
| Timeline invalid date | `date: "2026-11-31"` or bad `fromDate`/`toDate` | Early return error JSON | Model can retry | Error object is the tool result |
| Timeline no sessions in range | Filter matches nothing | `{ requested, sessions: 0, note: "No sessions in this range." }` | Model explains no data | — |
| Timeline selected day outside range | `date` before `fromDate` or after `toDate` | `day` object with `sessions: 0` and note `This day is outside the requested range.`; `lanes` empty; `observed`/`families` computed over range | — | Inside range but inactive → `No activity on this day in the selected range.` |
| Secret in session text/preview | Prompt preview, session first message, credits preview, insights weakest prompt, workflows cluster prompt, etc. contains API key/token | Serialized JSON scrubbed by `redactSecrets` before reaching model | `[REDACTED:…]` markers | Best-effort; unknown credential formats may pass |
| Timeline privacy | `coach_timeline` returns families/names | `createNamer(p, true)` masks session/repository names; branches omitted; no prompt text | Masked labels (`Session 1`, `Repository A`) | Local Timeline page still shows names by design (page 2) |
| Malformed tool input | Null/array/string input | Coerced to `{}` for filter tools; sessions values ignored/defaulted | Tool still runs with defaults | Invalid values typed to sessions are ignored rather than throwing |

## API and Data Dependencies

| OpenCode API / plugin function / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `ctx.tool.transform(editor)` | Plugin setup (`registerCoachTools`) | namespace + 12 `editor.add` calls | disposable (ignored) | No manifest JSON file; registration in code |
| tool `execute(input)` | Host tool call | `unknown` input | `{ content: string }` | Checks `service.getAnalyzer()`; coerces input to record |
| `CoachService.getAnalyzer()` | Every tool execution | — | `Analyzer \| null` | Populated only by RPC `sync`; null before dashboard load/Sync |
| `analyzer.getStats`, `getRecommendations`, `getAntiPatterns` | `summary` | `DateFilter \| undefined` | `StatsResult`, recommendations, `AntiPatternData` | `formatSummary` |
| `analyzer.getDailyActivity`, `getCalendarActivity` | `activity` | filter | `DailyActivity`, `CalendarActivityData` | `formatActivity`; no harness breakdown |
| `analyzer.getAiCredits`, `getTokenCoverage` | `credits` (flag true) | filter | `AiCreditData`, `TokenCoverageData` | `formatCredits` |
| `analyzer.getCodeProduction` | `codeProduction` | filter | `CodeProductionData` | `formatCodeProduction` |
| `analyzer.getFlowState`, `getHeatmap` | `flow` | filter | `FlowStateData`, `HeatmapData` | `formatFlow` |
| `analyzer.getAntiPatterns`, `getRecommendations` | `patterns` | filter | `AntiPatternData`, recommendations | `formatPatterns` |
| `analyzer.getInsights` | `insights` / `wellbeing` | filter | `InsightsData` | `formatInsights`, `formatWellbeing` |
| `analyzer.getWorkLifeBalance` | `wellbeing` | filter | `WorkLifeBalanceResult \| null` | Null → `status:'no-data'` |
| `analyzer.getWorkflowOptimization` | `workflows` | filter | `WorkflowOptimizationData` | `formatWorkflows` |
| `analyzer.getSessionDetail(sessionId)` | `sessions` (detail) | sessionId | `Session \| null` | Null → error JSON |
| `analyzer.getSessions(page, pageSize, filter, search)` | `sessions` (list) | page, pageSize ≤ 50, filter, search | `SessionList` | `formatSessions` |
| `analyzer.getContextManagement`, `getPromptCache`, `getTokenTypes`, `getConfigHealth` | `contextHealth` | filter | respective data types | `formatContextHealth`; OpenCode-only shapes |
| `analyzer.getTimelineData(filter)` + timeline model helpers | `timeline` | filter, optional date | `TimelineDataset` | `formatTimeline`; masking via `createNamer(p, true)` |
| `redactSecrets` | Every JSON egress | serialized JSON string | scrubbed string | Fixed no-data message bypasses |
| `FF_TOKEN_REPORTING_ENABLED` | Credits dispatch | constant `true` | format JSON | Dormant disabled message remains in source |

## Page Relationships

- **Consumer:** `coach` agent and slash-command sessions (page 21) expose these tools via the `coach` namespace; OpenCode models can call them directly through host tool execution.
- **Data source:** dashboard open/Sync runs RPC `sync` (pages 23–24); tool execution does not trigger loading itself. The no-data message explicitly tells the user/model to open the dashboard first.
- **UI equivalents:** each tool mirrors a native dashboard area/page (summary/dashboard, activity, output/tokens/burndown, flow, patterns/anti-patterns, insights, wellbeing, workflows, sessions, context health, timeline). Tool field shapes come from `src/mcp/formatters.ts`, independent of GUI `data-types.ts`/RPC payload shapes.
- **Privacy:** README documents local analysis, read-only session access, no telemetry/background network; explicit model actions send prompts/results to the configured OpenCode model. This tool surface relies on egress redaction, timeline masking, and formatter field omission.
- **Omitted surfaces:** no `coach_harnessComparison` tool, no `harness` filter property, no harness breakdowns/columns in any formatter output, no `coach_compare`/`coach-compare` command.
- **Server LLM helpers:** unrelated explicit actions (quiz/resources, rule draft/explain, context review) call `generateCoachText` (page 23), not these `coach_*` tools.

## Business Rules and Edge Cases

- **No-data message** (exact): `No data loaded yet. Open the AI Engineer Coach dashboard first to load your session data.` — returned for all 12 tools when analyzer is null; bypasses formatters/redaction.
- **OpenCode-only tool set:** exactly 12 tools; no `harnessComparison`; no harness schema property, description, formatter field, or prompt line. `activity` omits `harnessBreakdown`; `credits.tokenCoverage` omits `byHarness`; `contextHealth` emits single-source `reporting`/`sources` shapes with no harness lists; `sessions` omits `harness`.
- **Input coercion:** `parseFilter` ignores non-string filter values and returns `undefined` without any truthy filter; `parsePositiveInteger` returns undefined for non-number/non-finite/`<1` after `Math.floor`, clamps `pageSize` to 50; `formatSessions` defaults `page = 1` and `pageSize = Math.min(params.pageSize ?? 20, 50)`. Tool schema does not mark fields required or disallow extra fields.
- **Date validation:** only `formatTimeline` validates real civil dates (`isCivilDate`) for `date`, `fromDate`, `toDate`; other tools pass date strings through to analyzer methods without local validation. Timeline defaults `date` to latest active day; out-of-range day returns explicit note; no-sessions range returns `sessions: 0` note.
- **Limits summary:** summary top 5 anti-patterns; activity recent 7 days; credits top 5 models + top 5 costly requests with 120-char previews; code production top 10 languages/top 5 workspaces; flow top 5 best hours/top 5 peak hours/recent 7 days; insights top 10 languages/top 3 weakest prompts (150 chars); workflows top 10 clusters (120/200-char truncations)/top 5 workspaces; sessions pageSize max 50 default 20, detail first 30 requests with 200-char prompt/response previews, list first-message 120 chars; context health top 5 workspaces, cache causes top 6, token type subagents top 6, latency top 5, composition top 5 system segments, config workspaces top 5 suggestions top 3; timeline families top 5; sparkline 14 values.
- **Timeline masking:** `createNamer(p, true)` masks session and repository names (`Session N`, `Repository A`); no branch names; no prompt text; notes updated for OpenCode (`OpenCode's own record`, `Credits are not logged for OpenCode sessions`).
- **Redaction:** applied inside `textResult` after JSON serialization; sequence of global replacements in `core/redact-secrets.ts`; quote/escape-preserving for assignments; conservative (known prefixes + explicit key/value only). Not applied to fixed no-data text. `generateCoachText` applies it to explicit LLM prompts.
- **Credits enabled:** `FF_TOKEN_REPORTING_ENABLED = true` in `core/constants.ts`; `coach_credits` returns `formatCredits` JSON, including coverage fields. The dormant `CREDITS_DISABLED_MESSAGE` is source-only fallback when flag false.
- **Formatting:** outputs are JSON text, `JSON.stringify(data, null, 2)`; `undefined` object fields (e.g., `contextManagement.composition`) omitted; `null` used deliberately for unknown values (e.g., `hitPct`, `creditSharePct`, `automatedTurnPct`, `reporting`, `cacheBreaks`). No `harnessesWithoutTokenTypes` field.
- **Basis notes:** activity `recentDaysBasis`, flow `basis`, wellbeing `basis`/`sustainablePace.counts` state that time-based measures count prompts the user typed and report `typedPrompts` / `automatedTurnsLeftOut`.
- **Failures surfaced as data:** formatter-level errors (`Session not found`, invalid timeline date, no sessions in range, no-data wellbeing) are returned as JSON objects, not thrown; analyzer/exception errors propagate to the host outside plugin catch.
- **Privacy/security:** local read-only analysis; tool egress may contain redacted prompt previews (session details, first messages, credits previews, weakest prompts, workflow prompts); best-effort masking only. Timeline masks names and excludes branches/prompts. No network calls occur inside tools; the host sends tool results to the selected model only as part of an active chat/tool call. Timeline results never include secrets by construction for names, but formatter fields like insights/workflow prompts still depend on `redactSecrets`.
- **Limitations / deferred:** no `coach_harnessComparison` / no multi-tool comparison; no harness fields; no plugin-side tool confirmation, timeout, or cancellation handling; no per-tool progress messages; non-timeline date strings not locally validated; credits flag toggle remains source-level only; tools require prior dashboard/Sync load; live chat tool invocation is on the manual QA checklist, not covered by end-to-end automation.
- **Tests:** `tooling.test.ts` verifies 12-tool namespace/list, descriptions, sessions/timeline schemas, JSON egress against fixtures, credits enabled fields, sessions detail, timeline invalid-date error, no-data message, secret redaction at egress, and system/agent/command behavior. `index.test.ts` verifies tool/agent/command wiring and capabilities. `llm.test.ts` verifies explicit model prompt redaction.

## Recreation Checklist

- [ ] Register `ctx.tool.transform` namespace `{ name: "coach", description: "AI Engineer Coach usage analytics tools" }` with exactly 12 tools: `summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`, `workflows`, `sessions`, `contextHealth`, `timeline` (no `harnessComparison`).
- [ ] Use the exact tool descriptions and input schemas: shared `fromDate`/`toDate`/`workspaceId` only (no `harness`); `sessions` adds `sessionId`, `page` integer min 1, `pageSize` integer min 1 max 50, `search`; `timeline` adds `date` string.
- [ ] Implement `execute` returning `{ content: NO_DATA_MESSAGE }` when `service.getAnalyzer()` is null; coerce non-record input to `{}`; do not auto-sync.
- [ ] Implement shared filter parsing (`parseFilter`, strings only, undefined when none truthy) and `parsePositiveInteger` clamping (pageSize max 50, default page 1/pageSize 20 in sessions).
- [ ] Implement all 12 formatters with exact field names/shapes, rounding/truncation/top-N limits, trend/sparkline helpers, basis notes, `notEvaluated`, null/omitted semantics, and OpenCode-only omissions (`activity` no `harnessBreakdown`; credits `tokenCoverage` no `byHarness`; sessions no `harness`; contextHealth current `reporting`/`sources`/`composition` shapes; timeline OpenCode notes and masking).
- [ ] Keep `FF_TOKEN_REPORTING_ENABLED = true` so `credits` returns `formatCredits` JSON; retain dormant disabled fallback only if flag can be turned off.
- [ ] Apply `textResult`: `redactSecrets(JSON.stringify(data, null, 2))` to every JSON result; keep fixed no-data message unredacted; implement all redaction pattern groups/replacement markers in order.
- [ ] Validate timeline `date`/`fromDate`/`toDate` as real civil dates and return exact errors/notes; mask names with `createNamer(p, true)` and never send branches or prompt text.
- [ ] Keep privacy/security invariants: read-only analysis, no network in tools, no harness leakage, local data only until a model call uses results.
- [ ] Verify with tests equivalent to `tooling.test.ts` (12 tools, JSON parseability against fixtures, credits enabled, sessions detail, timeline invalid date, no-data message, egress redaction) plus formatter/privacy assertions for context health/timeline.
