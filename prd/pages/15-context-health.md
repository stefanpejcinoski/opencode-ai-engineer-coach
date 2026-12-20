# 15. Context Health

> **Area:** Improve (sidebar group "Improve")
> **Route key:** `context-health`
> **Source files:** `gui/page-context.ts`, `gui/app.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `src/rpc.ts` (`getContextHealth`, `getWorkspaceContextSessions`, `reviewContextFiles`), `src/index.ts`, `src/coach-service.ts` (`getContextHealth`, `getWorkspaceContextSessions`, `reviewContextFiles`, `getConfigHealth`, `getContextManagement`, `getPromptCache`, `getTokenTypes`), `src/extensions.ts` (`buildContextReviewPrompt`, `normalizeContextReviews`, `parseJsonLoose`), `src/llm.ts`, `src/core/analyzer-config.ts`, `src/core/config-health-helpers.ts`, `src/core/analyzer-context.ts`, `src/core/analyzer-composition.ts`, `src/core/analyzer-prompt-cache.ts`, `src/core/prompt-cache-*.ts`, `src/core/analyzer-token-types.ts`, `src/core/context-window.ts`, `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`
> **Host:** OpenCode Desktop native GUI plugin. All analytics are local; **Review Context Files** calls the configured OpenCode model only on explicit click (with secret redaction and a hard error when unavailable).

## Overview

Context Health has four pill tabs, persisted in host Preferences as `contextTab` (default `quality`):
1. **Context Quality** — workspace instruction/context file audit, agentic readiness signals, workspace context map, context findings, and on-demand AI context-file review.
2. **Context Management** — context utilization/compaction score, context composition table, per-workspace context health, clickable workspace session drilldown, utilization trend, and context-management findings.
3. **Prompt Cache** — cache break attribution ("Why the Cache Broke"), miss origins, per-model/workspace/top-session tables, and tips.
4. **Token Types** — per-source reasoning/compaction/sub-agent/truncation/latency sections, fact cards, tables, and tips.

The page uses the global shell workspace/range filters (`7d`/`30d`/`90d`/`All`, default `30d`) wrapped as `{filter: {fromDate?, workspaceId?}}`; there are no page-local range buttons or workspace/source pickers. Harness/source labels are intentionally not rendered in the GUI.

## Layout and Controls

```
Context Health
Context quality, context management, prompt cache and token types
[Context Quality | Context Management | Prompt Cache | Token Types]
(active tab body)
```

Tab change calls `setContextTab(tab)` (only valid ids accepted), saves preference `contextTab`, bumps UI state.

## Tab 1 — Context Quality

### Controls
- **Review Context Files** (`context-review-button`, primary, icon `sparkle`): disabled when `!ctx.llm` or `reviewStatus === "loading"`; loading state. Helper text: `Reviews the resolved workspace instruction files with your configured model on demand.` when LLM available, else `LLM review is unavailable on this server.`
- Review action calls `reviewContextFiles({ filter })`; sets `reviewStatus` loading; on `result.error` sets error text; on success stores `result.reviews ?? []`.
- Review cards (section `AI Context Review`, shown when `reviews.length > 0`): key `review-<workspaceId??i>-<i>`; grade badge (`A`/`B` success, `F` danger, else warning) + workspace name + `round(overallScore)/100`; summary; first 4 findings each `• [<severity||"warning">] <file||"context">: <finding>< — suggestion if present>`. `categoryScores` are not rendered.

### Data regions

If `configHealth` is missing or both `workspaces` and `agenticReadiness.signals` are empty: review controls followed by empty state `Context quality data is not reported for this filter.`

Otherwise:
1. **Stat cards**: `Overall Score` (`round(overallScore)/100`, tone >=45 success, >=25 warning, else danger); `Agentic Readiness` (`signals.score/100`); `Active Workspaces` (`workspaces.length`); `With Context Files` (`<withInstructions>/<workspaces.length>` count).
2. **Agentic Readiness** section: if no signals text `No agentic readiness signals reported.`; else one bullet per signal: `• <✓|✗> <label || id> (<weight ?? 0>pt) — <detail || "—">`, present signals normal text, missing weak.
3. **Workspace Context Map** table columns:
   - `Workspace` (name or id), `Activity` (`<requestCount> req / <sessionCount> sess`), `Disclosure` (`round(progressiveDisclosureScore)/100`), `Quality` (`round(instructionQualityScore)/100`), `Files` (`configFiles.length`), `Config files` (comma-joined `relativePath` or `—`), `Context` (badges joined `, ` from `Instructions`, `Prompts`, `Agents`, `Skills`, `Hooks`; `No context files` if none), `Freshness` (`Stale (Nd)` when `staleContext` with `staleDays != null`, `Stale` without days, else `Fresh`), `Suggestions` (first 3 joined `; ` or `—`). Empty table message `No active workspaces found for this filter.`
4. **Suggestions** section (if `config.suggestions` non-empty): bullet list (backend currently returns `[]`).
5. **Context Findings** section (if `contextAntiPatterns` non-empty): table `Finding | Group | Severity | Occurrences | Suggestion`, empty `No context findings.`

### Backend `getConfigHealth(filter)`
- Workspace activity computed from sessions (keyed by workspace id overlap); without explicit `workspaceId` filter, workspaces whose last activity is older than `fromDate` (or 90 days ago when no `fromDate`) or with `<50` requests are skipped.
- Workspace root resolution uses registered workspace path (`resolveWorkspaceRoot`); unresolved workspace returns zero scores, no files, suggestion `Unable to resolve workspace root path. Config file analysis unavailable.`
- `scanConfigFiles(rootPath)` detects `AGENTS.md`, instructions directories, prompt files, agent profiles, skill `SKILL.md` files, hook configs, and legacy instruction layouts; computes line/char counts, markdown issues (heading/frontmatter start, long-file heading count, imperative phrasing, conditional chains, unclosed fences), size verdicts (`compact`/`moderate` >150 lines/`oversized` >500 lines), and `lastModified`.
- `progressiveDisclosureScore`: +25 instructions present; +25 all instruction files not oversized (or +10 if some moderate); +25 skills present; +25 advanced layout (≥2 scoped instructions, or skills+prompts, or agents) else +10 if ≥1 scoped instruction or prompts.
- `instructionQualityScore`: average over markdown files of `max(0, 100 - (oversized ? 30 : moderate ? 10 : 0) - min(45, markdownIssues.length*15))`.
- `staleContext`: if newest config mtime is older than last workspace activity and file is >14 days old (`staleDays` = days since update); or no config files with ≥100 requests (stale, days null).
- Dedupes workspaces sharing a resolved root (sums request/session counts, max lastActivity, joins source names with `, `) and sorts by requestCount descending.
- `computeAgenticReadiness`: eight weighted signals (total 100): `context-files` (20, any instruction file), `skills` (10, workspace skill or personal skill file scan), `agents` (10), `prompts` (10), `hooks` (10), `devcontainer` (15, `.devcontainer/devcontainer.json` or `.devcontainer.json`), `mcp-servers` (15, recognized MCP config paths), `freshness` (10, no stale workspaces); score = round(earned/max*100), signals `[]` when no workspaces.
- `overallScore = round(mean(progressiveDisclosure) * 0.4 + mean(provisionScore across contextProvisionByHarness) * 0.35 + mean(instructionQuality) * 0.25)`; 0 when no workspaces and no provision entries.
- `contextProvisionByHarness` is computed and returned by RPC but **not displayed** in the current GUI. Its score formula: `min(100, round(fileRefRate*30 + instructionRate*30 + skillRate*20 + toolRate*20))`.
- `contextAntiPatterns` emitted: `no-context-files` (workspaces ≥100 requests without instructions), `stale-context-files` (staleDays != null), `low-context-provision-<source>` (score <20 and ≥50 requests; high if ≥200 requests else medium), with workspace-kind details and empty weekly histogram. These also feed Anti-Patterns.

### AI context review backend
`reviewContextFiles(input)`:
- `count` default 5, clamped 1..20; filter from `input.filter` or input; `workspaceIds` optional string array sliced to `count`; else first `count` workspace ids from `configHealth(filter).workspaces`; else first `count` from `analyzer.getReviewableWorkspaceIds()`; none → `{error:"No workspaces available for review"}`.
- `getContextReviewPayload(workspaceIds)` resolves workspace roots; for each builds `fileTree` (depth 2, max 80 entries, skips `node_modules/.git/__pycache__/.venv/dist/build/.next/target/vendor`), `readmeSnippet` (first README candidate, max 3000 chars), `packageSnippet` (first project manifest candidate, max 3000 chars), and `contextFiles` (`{path, content (max 3000 chars), lines}`) for all scanned config files; no payloads → `Could not resolve workspace roots`.
- Requires LLM generator; absent → `{error:"LLM generation is unavailable"}`.
- `buildContextReviewPrompt(payloads)` asks for one JSON item per workspace with `workspaceId`, `overallGrade` A–F, `overallScore` 0–100, `categoryScores` for `clarity, specificity, structure, completeness, staleness, redundancy, actionability`, 3–5 findings `{category, severity: good|warning|critical, file, finding, suggestion}`, and `summary`; includes untrusted-data guard and truncates each file at 3000 chars. Prompt is sent via `generateCoachText` (secrets redacted).
- Response parsed with loose JSON extraction (fenced/JSON substring); `normalizeContextReviews` maps items to payload workspace (fallback first payload), clamps category/overall scores to 0–100, validates grade (default C), filters findings with non-empty findings and caps 5, validates categories/severities. Empty valid reviews → error `Model returned no valid context reviews`; thrown error → `{error, reviews: []}`.

## Tab 2 — Context Management

### Empty condition
If `contextManagement` missing OR none of (`overallScore != null`, workspaces, trend, `sessionsWithTokenData > 0`, composition sources) → empty state `Context management data is not reported for this filter.`

### Data regions
1. **Stat cards**: `Context Score` (`round(overallScore)/100`), `Compactions` (`formatNum(totalCompactions)`), `Sessions with token data` (`<sessionsWithTokenData> / <totalSessions>`), `Estimated context window` (`formatNum(estimatedContextWindow)`).
2. Threshold note if `thresholds` present: `Verdict thresholds: optimal below <optimalUtilization>% utilization, limited at <limitedUtilization>%+.` (does not show adaptive/sampleSize).
3. **Insights** section if `tips` non-empty: bullet list.
4. **Context Composition** section:
   - No composition sources → text `Context composition is not reported for this filter.`
   - Else coverage text: `Coverage: <requestsWithData> of <totalRequests> requests · <sessionsWithData> of <totalSessions> sessions`.
   - Table `Source | Weighting | Avg prompt tokens | Tool-heavy | Composition`: rows from `composition.sources`; Label = `label || source`; Weighting = `breakdown.weighting || "—"`; Avg = `formatNum(avgPromptTokens)` or `—`; Tool-heavy = `pctText(toolHeavyPct)` or `Not reported`; Composition = slices with `pct > 0` formatted `<category> <pct>` joined ` · ` or `No composition recorded`. Empty table `No composition source data.`
5. **Per-Workspace Context Health** table: `Workspace | Sessions | Token reqs | Avg tokens | Avg util | Peak util | Compactions | Score | Verdict | Window`; row key includes workspace id; **row press** calls `selectContextWorkspace(workspaceId)`; empty `No workspaces with token data found.` Helper below: `Click a workspace row to load its session context drilldown.`
6. **Session Drilldown · <sessions.workspaceName || selectedWorkspace>** when `selectedWorkspace` set: loading view `Loading sessions`; error text `sessionsError`; else table `Session | Date | Requests | Token reqs | Avg util | Peak util | Compactions | Score | Verdict` from `getWorkspaceContextSessions` result (empty `No session context details for this workspace.`). Selection stores `selectedWorkspace`, sets loading, calls `{workspaceId, filter}`; result/errors stored in `ctx.ui.context`.
7. **Context Utilization Trend** section when `trend.length > 0`: table `Week | Avg utilization | Compactions`; empty `Not enough weekly data for a trend.`
8. **Context Management Findings** section when `antiPatterns` non-empty: table `Finding | Severity | Occurrences | Suggestion`; empty `No context management findings.`

### Backend semantics (`getContextManagement` / `getWorkspaceContextSessions`)
- Sessions filtered by last activity; adaptive verdict thresholds start at optimal 50%, limited 80%, saturation 60%; with ≥20 sessions that have ≥5 token-bearing requests and estimated windows, optimal = clamp(max(50, p60(avgUtil)), 50, 75), limited = clamp(max(80, p90(avgUtil)), optimal+10, 95).
- Per-session token series uses per-request context tokens (`requestContextTokens` / `contextUsage` peak or native prompt tokens); requests without data count as 0. Workspace rows aggregate utilization/peak/saturation (`>=60%` share), compactions (full vs simple), score: utilization score (100 at ≤optimal; linearly down 55 points to limited; then `max(0, 45 - (avg-limited)*2)`), minus `min(saturation*0.3, 25)`, minus `min(full*5 + simple*2, 40)`, clamped 0–100. Verdict `limited` for avg > limited, high peak, high saturation near limited, or high compaction rate; `degraded` for avg > optimal, elevated peak/saturation, or any verdict compaction; else `optimal`; manual-triggered compactions do not count against verdict/penalties. Overall score is request-weighted average by `requestsWithTokens`.
- Weekly trend groups token-bearing requests by Monday date; outputs `label, avgUtilization, compactions, sessionsOverThreshold`. `workspaceTrend` returned but unused by GUI.
- Context composition aggregates only requests carrying `promptComposition`; normalizes category shares to 100 across `systemInstructions`, `toolDefinitions`, `messages`, `toolResults`, `files`, `conversation`, `other`; weights by prompt size × calls when known else requests; sources/harness/workspace/trend/systemSegments/coverage returned (GUI reads only `sources` and `coverage`). Tips emitted for tool-heavy/system/tool-results/conversation shares with minimum samples (`COMPOSITION_TIP_MIN_SAMPLES = 10`, tool-heavy threshold 50%).
- `getWorkspaceContextSessions({workspaceId, filter})`: validates non-empty workspaceId; uses `rangeMatch: "lastActivity"`; includes sessions with per-request tokens, or session-level modelUsage totals / composition (appears with zero utilization), sorted by display date desc; returns `{workspaceName, estimatedContextWindow, thresholds, sessions}`. Session detail includes token curve, events, request queries, tokenTypes strip, composition, etc., but GUI renders only the summary table columns listed above.
- Native management anti-patterns: `context-bloat`, `compaction-storm`, `context-amnesia`, `runaway-context` (see [10. Anti-Patterns](./10-anti-patterns.md)).

## Tab 3 — Prompt Cache

### Empty condition
If `promptCache` missing OR no models, no workspaces, no topSessions, and no attribution → empty state `Prompt cache data is not reported for this filter.`

### Data regions
1. **Why the Cache Broke**:
   - If `attribution`: summary text `<mainCalls> main calls · <breaks> break(s) · <breaksPer100> per 100 calls · <rebuiltTokens> rebuilt tokens`; causes table `Cause | Control | Breaks | Rebuilt tokens | % of rebuilt | Cost %` (cause `key || "unattributed"`, control default `unknown`, rebuilt `formatNum`, pct `pctText`, cost `—` when null); miss text `Cache misses: <misses> token(s) not read from cache.`; origins table `Miss origin | Tokens | Share`.
   - Else text `Cache break attribution is not reported for this filter.`
   - If `returnsWithoutCacheData`: info notice `No cache tokens were logged for <returns> return(s) in this range (<expiredReturns> after expiry), so only returns are shown.`
2. **By Model** table: `Model | Calls | Hit ratio | Written | Breaks/100 | Cache lifetime` (`ttlSeconds` formatted `<n>s` or `—`); empty `No model cache data in this range.`
3. **By Workspace** table: `Workspace | Sessions | Calls | Hit ratio | Breaks | Rebuilt | Misses | Top cause`; empty `No workspace cache data in this range.`
4. **Top Sessions** table: `Date | Workspace | Calls | Hit ratio | Breaks | Rebuilt | Misses | Top cause`; Calls shows `session totals` when `calls` null or 0; empty `No session cache data to show.`
5. **Prompt Cache Tips** section if `tips` non-empty: bullet list.

### Backend semantics (`analyzePromptCache`)
- Requests in range grouped by source/harness; cache rows (main/subagent/compaction streams) sum `input`, `cacheRead`, `cacheWrite`, misses; hitPct = cacheRead/input, writePct = cacheWrite/input; models capped 12; workspaces capped 10 sorted by misses; top sessions capped 10 ranked rebuiltTokens (or misses) then date; trend/labels by Monday held in payload (GUI ignores trend).
- Break attribution exists only for harnesses flagged as attribution-capable in `prompt-cache-sessions.ts` with per-call cache rows; in OpenCode-only data attribution is normally `null` unless such rows are present (the page shows its not-reported text). Attribution computes causes with control (`you|partly|harness|unknown`), confidence counts, rebuilt tokens, control % shares, miss origins (`growth|cold-start|rebuilt|subagents|compaction`), misses, idle/TTL summary; `returnsWithoutCacheData` covers attribution harnesses with returns but no cache rows.
- Tips: generated only with `mainCalls >= 50`; include miss-cost tip when misses >0 and miss cost ≥25% of input cost, and cause tips for qualifying causes (`breaks >= 3`, `pctOfRebuilt >= 10`), most rebuilt first.
- The session-totals source path merges `session.modelUsage` into the main stream when cache tokens were reported; OpenCode sessions use per-call rows.

## Tab 4 — Token Types

### Empty condition
If `tokenTypes` missing OR `sources` empty → empty state `Token types are not reported for this filter.`

### Data regions
1. **Token Types Tips** section if `tips` non-empty (rendered before source sections).
2. For each source in `tokenTypes.sources`: section title `<label || source || "Source N"> (<requests> requests)` containing:
   - Stat cards: `Reasoning share` (`pctText(main.sharePct)` or `Not reported`; sub `<reasoningTokens> of <outputTokens> output tokens` when main exists); `Compaction overhead` (`<count> compaction(s)` or `Not reported`; sub `<automatic> auto · <manual> manual · <failed> failed`); `Sub-agents` (`<runs> run(s)` or `Not reported`; sub `<totalTokens> tokens · <shareOfAllTokensPct> of all tokens` when shares present); `Truncated calls` (`truncatedCalls` or `Not reported`; sub `of <calls> calls` when calls present).
   - Reasoning line: if `reasoning.main` exists, `Reasoning share of output: <sharePct or Not reported> · basis: <basis>`; else `Reasoning share: Not reported.`
   - Effort table if `reasoning.byEffort` rows: `Effort | Stream | Calls | Reasoning share` (`sharePct` or `Not reported`).
   - Compaction line if `compaction` object: if count nonzero `Compactions: <count> total; average context <avgBefore or —> → <avgAfter or —> tokens (<yieldPct> removed); compaction calls used <shareOfMainInputPct> of main-agent input.`; if count 0 `Compaction overhead: Not reported.`
   - Sub-agent table if `subagents.byType` rows: `Agent type | Runs | Tokens | Tool calls | Cancelled`.
   - Truncation line if `truncation` object: `<truncatedCalls> of <calls> calls stopped at the output-token limit; <filteredCalls> filtered.` when both numbers present, else `Truncated calls: Not reported (N content-filtered call(s)).`
   - Latency table if `latency` rows: `Model | Calls | First token p50 / p90 | Call p50 / p90` formatted `<p50> / <p90> ms`; if no rows `Latency by model: Not reported.`
3. If no source sections fallback text `No source token-type breakdown reported.`

### Backend semantics (`analyzeTokenTypes`)
- Requests grouped into token-types sources; OpenCode maps to source `opencode` (label `OpenCode`) with availability map `{reasoning: "not-comparable", compaction: "not-reported", subagents: "not-reported", truncation: "reported", latency: "not-reported"}`. `harnesses` and availability matrix are returned but not rendered in the GUI.
- Only sources with any non-null data are returned, sorted by request count desc. The fully attributed per-call source summarizes reasoning by effort, compaction events, sub-agent runs by type, truncation and latency by model; the session-totals source reports reasoning from session totals; the `opencode` source reports truncation from call rows only (other fields null in real OpenCode data; fixture/mocks may populate all fields).
- Tips fire at thresholds: reasoning share ≥50% output; ≥3 compactions and automatic ≥half; ≥5 subagent runs; ≥5 truncated calls and ≥1% of calls. Coverage `{requests, requestsWithData}` returned, unused by GUI.

## States, Edge Cases, Privacy

- Shell loading/ready/error/refresh and `Loading <tab>`? The page body renders only after shell page data ready; tabs can be switched immediately because all four payloads arrive in one `getContextHealth` call.
- `getContextHealth` returns all four sections plus `rangeAvailability`; `rangeAvailability` is currently unused by the GUI (no range availability UI).
- Review action requires LLM capability; when `capabilities.llm === false`, button disabled and helper says unavailable; review errors are inline. The app's `llmAvailable` treats missing capabilities (`undefined`) as available, matching host probe fallback.
- Session drilldown selection persists in app state; clicking a workspace row reloads sessions for current filter. Changing global filter does not clear `selectedWorkspace`, but page refetch updates tables; drilldown remains unless re-clicked/error.
- All context analytics are local read-only; no background network, no telemetry. Only **Review Context Files** sends a prompt (workspace file tree, README/package snippets, context file contents truncated to 3000 chars per file) to the configured OpenCode model through `generateCoachText`, which redacts secrets first. Missing model/error returns an error text; no automatic retries.
- External guide links/URLs and charts are not in current GUI.

## Deferred / Upstream-Only

- Range availability controls/toolbar with disabled ranges/cutoff tooltips; per-tab independent ranges; review workspace count selector (Top 3/5/10/15) and workspace/source filter.
- Context Quality: agentic readiness signal cards, context provision-by-source table with expandable detail/rank lists, workspace treemap/click tile detail, category score bars in AI review cards, richer workspace file metadata.
- Context Management: composition stacked bar/legend/system segments/per-request charts, weekly trend charts and total/workspace toggle, expandable workspace/session rows with token curves/timelines/composition/todo/compaction event overlays, pagination.
- Prompt Cache: KPI chips (hit ratio, saved/miss cost, breaks/100, coverage), source token bars, weekly hit-ratio chart, expandable cause details/confidence/segments, miss-origin bars, TTL/expiry bucket UI, workspace session panels and session call timelines (`getPromptCacheSessions`, `getSessionTimeline` RPCs are not exposed/wired in RPC contract/GUI).
- Token Types: source picker, latency stat card, matrix "what each source reports", expandable latency UI, charts, richer insights.
- Page-local LLM review prompt viewer/retries and external guide links.

## Recreation Checklist / File Map

- [ ] Register `context-health` page id/label "Context Health"/group "Improve"/icon `shield`; fetch `getContextHealth({filter})` in shell; persist `contextTab` preference and validate tab ids.
- [ ] Implement `renderContextPage` with four-tab pill bar and each tab's sections/tables/empty states exactly as above; keep tables as fallbacks and do not render source/harness labels in GUI.
- [ ] Implement context review action (`reviewContextFiles` RPC, loading/error/review cards) and workspace drilldown action (`getWorkspaceContextSessions` RPC, selected workspace/loading/error/session table).
- [ ] Backend: config health scanning/scoring/anti-patterns, context management thresholds/scoring/trends/composition/workspace sessions, prompt cache aggregation/attribution/tips, token types aggregation/tips, each filter-validated and returned by `getContextHealth`.
- [ ] Expose `getContextHealth`, `getWorkspaceContextSessions`, `reviewContextFiles` (plus supporting analyzer methods/RPCs as needed) in `rpc.ts`/`index.ts`; use `generateCoachText` redaction for review prompts; return `{error}` when model unavailable.
- [ ] Tests: context quality/management/cache/token-types populated fixtures and empty states, AI review cards/findings, workspace drilldown RPC and session rows, tab switch and preference restore, no harness/brand labels, review normalization and unavailable-model errors (`tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`).
