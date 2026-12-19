# Appendix — Analytics Models, Formulas, Thresholds and Caveats

> **Source of truth:** reverse-engineered from the code snapshot in `/tmp/opencode/ai-engineering-coach` (package version `0.1.0`). Every formula, threshold, enum and default below was read from source; where `docs/content/**` disagrees with the implementation, the code is authoritative and the discrepancy is called out in a **Docs vs code** note.

This appendix documents every analytics model in `src/core/` plus the formulas that live in webview pages (`page-achievements.ts`, `page-sdlc.ts`, `page-learning-state.ts`, `page-peers.ts`) and the LLM-dependent generation/triage logic in `panel-request-service.ts` / `panel-llm.ts`. Host RPC and surfacing are summarized per section; full route/page details are in the page PRDs and API inventory.

---

## 0. Shared Conventions and Input Semantics

### 0.1 Analyzer construction and session inclusion

`Analyzer` (`src/core/analyzer.ts`) wraps every domain analyzer (`DashboardAnalyzer`, `ProductionAnalyzer`, `ConsumptionAnalyzer`, `TimelineAnalyzer`, `PatternsAnalyzer`, `WorkflowAnalyzer`, `ConfigAnalyzer`, `InsightsAnalyzer`, `FlowAnalyzer`, `ContextAnalyzer`, `PromptCacheAnalyzer`, `TokenTypesAnalyzer`, `ImageAnalyzer`, `CuriosityAnalyzer`).

- `withInheritedTurnsRemoved(input)` (fork-ownership) removes a forked session's copied turns so each turn is counted once, in its source session.
- Only sessions with `requests.length > 0 || (s.inheritedTurns ?? 0) > 0` are passed to the analyzers. A permission-only Copilot session (no turns, only answers to stops) is **excluded everywhere except the Timeline**, which receives the unfiltered `all` array as `timelineSessions` (`analyzer.ts` constructor, `TimelineAnalyzer`).
- All analyzers share `buildRequestSessionMap(sessions)` (`Map<SessionRequest, Session>`) built from the filtered sessions. `TimelineAnalyzer` and rule rows receive a broader map where needed.
- Analyzer-level cache: `getCached(key, filter, compute)` caches only when `filter` is falsy. Cached methods: `getDailyActivity`, `getWorkspaceBreakdown`, `getStats`, `getConfigHealth`, and `getAntiPatterns` when no filter is passed.

### 0.2 Filters (`DateFilter` / `CuriosityFilter`)

`DateFilter` fields (`src/core/types/session-types.ts`, `validateDateFilter` in `panel-rpc.ts`): `fromDate?: string` (`YYYY-MM-DD`), `toDate?: string`, `workspaceId?: string` (also accepts `workspace` param alias), `harness?: string`. `CuriosityFilter` adds `language?: string`.

| Helper (`analyzer-base.ts`) | Rule |
|---|---|
| `matchesWorkspaceFilter(session, workspaceId)` | true when no `workspaceId`, else `session.workspaceId === workspaceId \|\| session.workspaceName === workspaceId` (exact, case-sensitive). |
| `requestInRange(r, f)` | `r.timestamp != null && r.timestamp > 0`; compares `toDateStr(r.timestamp)` (local `YYYY-MM-DD`) against `fromDate`/`toDate` string bounds inclusive. |
| `filter(f)` | Requests of sessions matching workspace + harness (exact `s.harness === f.harness`) whose timestamp is in range. Used by most request-level metrics. |
| `filteredSessions(f)` | Sessions matching workspace + harness whose **last activity** `lastMessageDate \|\| creationDate` is a positive timestamp with local date in range. Used by session-level metrics and any metric keyed on session lists. **Note:** a session can be included while some of its requests fall outside the date range; request-level methods still filter requests individually, session-level sums like `getStats.totalRequests` sum the full `session.requestCount`. |
| `sessionsWithRequestsInRange(f)` | Sessions matching workspace/harness with at least one request whose timestamp is in range (used by Prompt Cache workspace sessions and Context Composition drill-down). |
| `humanFilter(f)` | `splitHumanTurns(filter(f))` → `{ reqs: human, basis }`. A turn is human iff `request.nonHumanKind == null` (`human-turns.ts`). `NonHumanKind` values: `agent, relayed, subagent, skill, system, autopilot, meta, compaction, output`. `TurnBasis = { humanTurns, automatedTurns, automatedByKind }`. |
| `anchorFromDate(keys, f)` | Prepends `f.fromDate` to day keys when it is earlier than the first key (unless `f.fromDate <= '0001-01-01'`), so charts share an x-axis. |

Time handling: `toDateStr(ts)` uses the **local** timezone (`getFullYear/getMonth/getDate`), and `new Date(ts).getHours()/getDay()` are local. `isoWeek(date)` returns `YYYY-Www` (ISO week). `fillDayRange`/`fillWeekRange`/`fillMonthRange` fill gaps inclusively. DST is respected implicitly via local `Date` arithmetic.

### 0.3 Turn "human" vs "every turn"

- **Human turns only** (typed prompts): `getHourlyDistribution`, `getHeatmap`, `getCalendarActivity`, `getWorkLifeBalance`, `getFlowState`, `getSustainablePace`, and rules/checks that inspect the user's working hours include `humanTurn` in their DSL. The UI shows a `TurnBasis` note ("counts N typed prompts; left out M automated turns by kind").
- **Every turn**: Dashboard totals, Timeline lane turns (but sender-labelled), Output, Context Management/Prompt Cache/Token Types, rule checks about session size/context. Curiosity is its own case: parser-marked non-human turns carry `curiosity.kind === 'excluded'` and are not classified (§6.1).

### 0.4 Per-request LoC resolution and edit telemetry

`getRequestLoc(request, editLocIndex)` (`analyzer-base.ts`):
- If `editLocIndex` has `request.requestId`: `Σ over files of loc.added` (removed lines are not part of "AI LoC").
- Otherwise: `Σ over request.aiCode blocks of block.loc`.

`EditLocIndex` (`edit-loc-diff.ts`): `Map<requestId, Map<fileUri, {added, removed}>>`.
- Built from VS Code `chatEditingSessions` timelines (`accumulateEditLoc`): reconstructs each file version from per-request baselines → session-initial content → carried-over state → empty, and counts the **multiset diff of lines** (hash of each logical line; reordered/unchanged lines don't count; replaced lines count as added and removed). `countLines(text)` = newline count plus one if non-empty and no trailing newline. Incremental fast paths for single ranged edits, append-only edits, and bounded range spans (`MAX_INCREMENTAL_SPAN_LINES = 512`). Operations considered: `textEdit`, `create`, `delete`, `notebookEdit`, `rename`; only operations with `epoch < currentEpoch` when `currentEpoch` is logged. Requests with a VS Code timeline are **reset** first so host telemetry replaces lower-fidelity harness deltas (`resetEditLoc`); an empty map is meaningful (authoritative zero).
- CLI/harness tool payloads (`edit-tool-diff.ts`): `parseApplyPatch` handles `*** Begin Patch` (Add/Update/Delete/Move File) and unified diffs; `mergeRequestEditLoc` only sets when absent unless `authoritative = true`. `recordContentReplacement` uses the same multiset diff (`countAddedRemoved`); `recordCreatedContent` counts lines as added.

### 0.5 Model normalization and pricing helpers (`helpers.ts`, `constants.ts`)

- `normalizeModel(id)`: trims; strips prefix `copilot/`, `github.copilot-chat/`, `github/`; strips `-thought`, `-preview`, `-latest`; for `claude-*` strips an 8-digit date suffix and converts first `-N-N` to `.`; strips effort suffixes (`-xhigh`, `-extra-high`, `-max`, `-high`, `-medium`, `-med`, `-low`, `-minimal`) only for effort-bearing families matching `/^(?:claude-opus-4|claude-sonnet-4|gpt-5|o[1-9]|o\d{2,}|gemini-[2-9]|gemini-\d{2,})/` and not matching `NON_EFFORT_SUFFIXES_RE = /-(fast|1m|mini|nano|micro|preview|latest|thought|turbo|flash|pro|ultra|internal)$/`.
- `modelMultiplier(modelId)`: exact lookup in `MODEL_MULTIPLIERS[normalizeModel]`; else first key where normalized starts with key; else `1`.
- `extractReasoningEffortFromModelId`: only for effort-bearing families, non-effort suffixes excluded; suffix `-xhigh|-extra-high|-max` → `max`, `-high` → `high`, `-medium|-med` → `medium`, `-low|-minimal` → `low`; else `null`.
- `canonicalizeReasoningEffort`: `max|maximum|xhigh|extra-high|extreme`→`max`; `high`→`high`; `medium|med|default`→`medium`; `low|minimal`→`low`; else null.

**`MODEL_MULTIPLIERS`** (`constants.ts`): `gpt-4.1` 0, `gpt-4.1-mini` 0, `gpt-4.1-nano` 0, `gpt-5-mini` 0, `gpt-5.1` 1, `gpt-5.1-codex` 1, `gpt-5.1-codex-mini` 0.33, `gpt-5.1-codex-max` 1, `gpt-5.2` 1, `gpt-5.2-codex` 1, `gpt-5.3-codex` 1, `gpt-5.4` 1, `gpt-5.4-mini` 0.33, `o1` 1, `o1-mini` 1, `o1-preview` 1, `o3` 1, `o3-mini` 1, `o4-mini` 1, `claude-3.5-sonnet` 1, `claude-3.7-sonnet` 1, `claude-sonnet-4` 1, `claude-sonnet-4.5` 1, `claude-sonnet-4.6` 1, `claude-4` 1, `claude-opus-4` 1, `claude-opus-41` 1, `claude-opus-4.5` 3, `claude-opus-4.6` 3, `claude-opus-4.6-fast` 30, `claude-opus-4.6-1m` 3, `claude-opus-4.7` 7.5, `claude-haiku-4.5` 0.33, `gemini-2.0-flash` 0.25, `gemini-2.5-pro` 1, `gemini-3-flash` 0.33, `gemini-3-pro` 1, `gemini-3.1-pro` 1, `grok-code-fast-1` 0.25, `raptor-mini` 0, `goldeneye` 1, `copilot-internal` 0, `auto` 1, `custom-model` 1.

**`MODEL_TOKEN_RATES`** (USD per 1M tokens; `{input, cached, output, cacheWrite?}`):
`gpt-4.1` 2.00/0.50/8.00; `gpt-4.1-mini` 0.25/0.025/2.00; `gpt-4.1-nano` 0.20/0.02/1.25; `gpt-5-mini` 0.25/0.025/2.00; `gpt-5.1`, `gpt-5.1-codex`, `gpt-5.1-codex-max`, `gpt-5.2`, `gpt-5.2-codex`, `gpt-5.3-codex` 1.75/0.175/14.00; `gpt-5.1-codex-mini` 0.25/0.025/2.00; `gpt-5.4` 2.50/0.25/15.00; `gpt-5.4-mini` 0.75/0.075/4.50; `gpt-5.4-nano` 0.20/0.02/1.25; `gpt-5.5` 5.00/0.50/30.00; `claude-haiku-4.5` 1.00/0.10/5.00 (cacheWrite 1.25); `claude-3.5-sonnet`, `claude-3.7-sonnet`, `claude-sonnet-4`, `claude-sonnet-4.5`, `claude-sonnet-4.6` 3.00/0.30/15.00 (cacheWrite 3.75); `claude-opus-4.5`, `claude-opus-4.6`, `claude-opus-4.7` 5.00/0.50/25.00 (cacheWrite 6.25); `gemini-2.0-flash` 0.50/0.05/3.00; `gemini-2.5-pro` 1.25/0.125/10.00; `gemini-3-flash` 0.50/0.05/3.00; `gemini-3-pro`, `gemini-3.1-pro` 2.00/0.20/12.00; `grok-code-fast-1` 0.20/0.02/1.50; `raptor-mini` 0.25/0.025/2.00; `goldeneye` 1.25/0.125/10.00.

**`resolveTokens(promptTokens, completionTokens, cacheReadTokens, cacheWriteTokens)`**: native counts only, no char approximation. `hasInput = promptTokens != null`, `hasOutput = completionTokens != null`; `input = promptTokens ?? 0`, `output = completionTokens ?? 0`, `cacheRead = cacheReadTokens ?? 0`, `cacheWrite = cacheWriteTokens ?? 0`, `uncachedInput = max(0, input - cacheRead - cacheWrite)`, `missing = !hasInput || !hasOutput`.

**`tokenCostInCredits(model, inputTokens, outputTokens, cacheReadTokens=0, cacheWriteTokens=0)`**: if model not in `MODEL_TOKEN_RATES`, returns `modelMultiplier(model)` (fallback proxy); else `USD = (in/1e6)*rate.input + (out/1e6)*rate.output + (cr/1e6)*rate.cached + (cw/1e6)*(rate.cacheWrite ?? rate.input)`, returns `USD * 100` (1 AI credit = $0.01).

### 0.6 Work-type classification (`helpers.ts`)

`classifyWorkType(msg)` tests regexes in this exact order and returns the first match; else `'other'`:
1. `bug fix` — `\b(fix|bug|error|issue|crash|exception|debug|problem|broken|fail|wrong)\b`
2. `refactor` — `\b(refactor|rename|extract|move|cleanup|simplify|restructure|reorganize)\b`
3. `code review` — `\b(review|pr|pull request|code review|comment on|feedback|approve)\b`
4. `test` — `\b(test|spec|expect|assert|mock|stub|coverage|vitest|jest|pytest|unittest)\b`
5. `docs` — `\b(doc|readme|comment|explain|jsdoc|typedoc|docstring|swagger|openapi)\b`
6. `style` — `\b(style|css|scss|sass|theme|layout|padding|margin|font|color|design|ui)\b`
7. `config` — `\b(config|setup|install|dependency|package|ci|cd|pipeline|deploy|docker|k8s|terraform|bicep|env|yaml|yml)\b`
8. `feature` — `\b(add|create|implement|build|feature|new|scaffold|generate|develop)\b`

`WORK_TYPES = ['feature','bug fix','refactor','code review','docs','test','style','config','other']` (`analytics-types.ts`). `isHarnessInjectedContext(text)` treats leading `# AGENTS.md instructions`, `<environment_context`, `<INSTRUCTIONS`, `<user_instructions` as injected noise (used by workflow clustering).

---

## 1. Anti-Pattern Detection, Practice Scores and Rule Engine

**Sources:** `detector-registry.ts`, `detectors/scoring.ts`, `analyzer-patterns.ts`, `rule-engine.ts`, `rule-loader.ts`, `rule-pipeline.ts`, `rule-parser.ts`, `rule-trust.ts`, `rule-thresholds.ts`, `metric-engine.ts`, `dsl/*`, `src/core/rules/*.md`, `src/core/metrics/*.metric.md`.

### 1.1 Rule layers, parsing and execution

- **Layers (precedence low→high):** built-in (`dist/rules/*.md`, fallback `src/core/rules`), personal (`~/.ai-engineer-coach/rules/*.md`), project (`<workspace>/.ai-engineer-coach/rules/*.md`), then in-memory user overrides (`setUserRule`). Merged by rule `id` (`getAllRules`). Metrics mirror this with `dist/metrics`/`src/core/metrics/*.metric.md`, `~/.ai-engineer-coach/metrics`, `<workspace>/.ai-engineer-coach/metrics`. Max 200 files per directory (`MAX_FILES_PER_DIR`).
- **Trust gate:** personal/project rule+metric files are admitted only if their SHA-256 content hash equals a stored approval for the canonical absolute path (`aiEngineerCoach.ruleTrust.v1` in `globalState`). Blocked files are put in an in-memory pending list and block the dashboard until reviewed (modal warning + multi-select QuickPick approve/skip). Editing the file invalidates approval. Project layer additionally requires VS Code Workspace Trust (`vscode.workspace.isTrusted`); untrusted workspaces skip project rules/metrics (built-in and personal still load). DSL is declarative; no arbitrary code execution.
- **Rule markdown anatomy:** YAML frontmatter (`id, name, group, severity, scope, requiresIdeContext?, version?, tags?, thresholds?, patterns?, fileTypes?, extends?, metric?, requires?`); body sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` (a ```` ```detect ```` block), optional `# Tests` (a ```` ```test ```` block of relaxed-JSON lines `→ triggered|clean`). Rules `extends:` another rule by id; inheritance merges thresholds/patterns/fileTypes/templates/conditions/tags/tests with child overrides (`resolveInheritance`).
- **Detect pipeline:** `scan: requests|sessions` (default from `scope`), `match:` DSL filter (may continue lines with trailing `\`), `aggregate: count|ratio` (ratio = matched/all; both emit `count = matched.length`; other keys are reduce expressions evaluated in sequence with context `{thresholds, patterns, fileTypes, matched, all, allReqs, allSessions, count, total, ratio, extra}`), `emitCount`/`emitTotal`/`emitRatio` override outputs, `examples:` template (default first 80 chars of `messageText`, max 3 examples), `severity:` boolean expression → `high` when true. `check:` trigger expression; when absent, `checkPipelineTrigger` triggers on `emission.count > 0`, but a pipeline with neither `match:` nor `check:` returns an empty emission and never triggers. Template variables: `count, total, ratio, pct` (rounded integer percent), `extra` (thresholds + extras), `thresholds.*`.
- **Request rows passed to rules** (`toRuleRequestRows`): copy of each request plus its session `harness` and read-only `humanTurn` boolean (`true` unless parser set `nonHumanKind`), `requestId, timestamp, messageText, responseText, isCanceled, agentName, agentMode, modelId, toolsUsed, editedFiles, referencedFiles, slashCommand, variableKinds, customInstructions, skillsUsed, firstProgress, totalElapsed, messageLength, responseLength, userCode, aiCode, toolConfirmations, promptTokens, completionTokens, cacheReadTokens, cacheWriteTokens, reasoningEffort, workType, humanTurn` (fields in `FIELD_SCHEMA`; session fields include `sessionId, workspaceId, workspaceName, location, harness, creationDate, lastMessageDate, requestCount, requests, hasDevcontainer, customInstructionsBytes`).
- **DSL helpers** (`dsl/schema.ts` + interpreter): string (`length, contains, startsWith, endsWith, matches, matchesAny, lower, upper, trim, truncate, split, join`), math (`abs, floor, ceil, round, min, max`), date (`hour, dayOfWeek, month, year` local), array (`includes, some, count, sum, avg, unique, flatUnique`), plus rule-reduce helpers used by built-in rules: `countWhere, flatCount, someWhere, anyWhere, flatSomeWhere, sumField, avgField, flatSumField, slice, first, lineCount, coalesce, round, str, modelTier, normalizeModel, capsLetterRatio, capsWordRatio, hasProfanity, hasSkillByPattern, duplicateGroups, workTypeCount, modelStats, flowScoreStats, devcontainerStats, instructionBloatStats, langExplorationWeeks, mdRatioByWorkspace, autoApproveStats, yoloStats, adjacentPairCount, groupTopBySum, excessFileContextStats, reasoningEffortStats` (see `dsl/interpreter.ts` for exact implementations). Regex `matches` patterns are validated by `dsl/safe-regex.ts`.
- **Failure isolation:** if a rule's pipeline throws (e.g. unparseable `match:`), `detectAntiPatterns` returns it in `failures: RuleFailure[]` (`{ruleId, ruleName, group, error}`), logs once via `runtimeDebug('detectors','rule-skipped',...)` per rule+message, and continues with the other rules. Failed rules are shown as "Not evaluated"; their group is "Incomplete".
- **IDE-context gating:** `skipIdeDetectors = !!(f?.harness && !f.harness.startsWith('Local Agent') && f.harness !== 'Xcode')`; rules with `requiresIdeContext: true` are skipped then.
- **Anti-pattern output** (`emissionToAntiPattern`): `{id, name, severity (dynamicSeverity ?? rule.severity), group, occurrences: emission.count, description (template or "<name>: N occurrences"), suggestion (template or ''), examples, details, weeklyHist}`. `details` are built from `matchedRows` (or `extra.workspaces` when provided), capped at `MAX_DETAILS = 200`, sorted newest-first; session rows use `creationDate ?? lastMessageDate ?? startTime`, request rows use `timestamp` and `messageText` truncated to 120 chars. `weeklyHist`: ISO-week counts from the first to last matched week, gaps filled with 0, limited to the last `MAX_WEEKS = 12`.
- **Rule Editor preview** (`getRulePreviewStats`): per active rule `{ruleId, ruleName, triggered, occurrences, total, pct (1 decimal), severity, group, previewDescription (failure → "Not evaluated: …"; triggered → description; else "Not triggered with current data."), previewExamples, evaluationError?}`. `getRuleEditor` also computes per-rule date histograms for the last 8 ISO weeks with ≥2 weeks (`dateHistograms`), layer info, and rule metadata; `# Tests` inline tests run via `rule-inline-tests.ts`; calibration (`metric-engine.calibrate`) computes distribution stats (p25/p50/p75/min/max of the first numeric field in the filter); `runTestCases` evaluates `# Test Cases` synthetic rows built from `defaultRow()`.

**Built-in metrics** (`.metric.md`, 10): `agentic-no-tools`, `canceled-requests`, `capslock-messages`, `late-night-requests` (22:00–05:59), `mega-sessions` (`requestCount > 40`), `no-custom-instructions`, `no-file-refs`, `short-messages` (`messageLength < 30 && > 0`), `slow-responses` (`totalElapsed > 30000`), `weekend-requests` (dayOfWeek 0 or 6). `METRIC_PRIMITIVES` in `dsl/schema.ts` adds 10 named primitives: `cancel_rate, avg_message_length, avg_response_time, unique_models, files_per_request, session_length, tool_usage_rate, agent_mode_rate, code_output_rate, custom_instructions_rate`.

### 1.2 Practice score formula

`SEVERITY_PENALTIES` (`detectors/scoring.ts`): `{ high: 12, medium: 7, low: 3 }`.

For a group `g ∈ {prompt-quality, session-hygiene, code-review, tool-mastery}` (`context-management` is a fifth group for context rules but is **not** included in the four group-score cards computed by `buildAntiPatternResult`):
- `detectorCount[g]` = number of active rules in group `g` after `skipIdeDetectors`, minus `failedRules` in `g`.
- `penalty = Σ SEVERITY_PENALTIES[p.severity]` over detected patterns (including curiosity-contributed patterns) in `g`.
- `maxPenalty = (detectorCount[g] || 8) * 12`.
- **`score = max(0, round(100 * (1 - penalty / maxPenalty)))`**. Status labels (`scoreToStatus` for recommendations; UI `scoreLabel`): ≥80 Excellent/Great, ≥60 Good, ≥40 Fair/Needs Work (UI), code `scoreToStatus`: ≥70 `good`, ≥40 `needs-improvement`, else `critical`.

Per-group trend:
- `wowPct = round(((last - prev) / prev) * 100)` when weekly series has ≥2 weeks and `prev > 0`, else 0.
- `momPct`: when series has ≥5 weeks, average of last 4 scores vs average of weeks `-8..-5`; `prevAvg > 0 ? round((recentAvg - prevAvg)/prevAvg*100) : 0`, else 0.
- `topIssue` = first pattern's `suggestion` in group (patterns sorted by group order `prompt-quality, session-hygiene, code-review, tool-mastery`, then occurrences desc).
- `improvements`: includes `"Score improved N% this week."` when `wowPct > 5`, `"Score up N% compared to last month."` when `momPct > 5`, and `"All checks passing -- no anti-patterns detected."` when the group has no patterns **and** no failed rules. Group failures are attached as `failedRules`.

Overall `AntiPatternData` (`analyzer.getAntiPatterns`): `patterns` = rule detectors + curiosity patterns + config-health context anti-patterns (`no-context-files`, `stale-context-files`, `low-context-provision-<harness>`) + context-management anti-patterns (`context-bloat`, `compaction-storm`, `context-amnesia`, `runaway-context`), with `totalOccurrences = Σ occurrences`; `curiosityTier` = curiosity balance tier; `failedRules`.

### 1.3 Recommendation checks (`PatternsAnalyzer.getRecommendations`)

Returns 12 checks; each has `checkId, name, category, score (0-100), status, finding, recommendation`.

| checkId | Score rule |
|---|---|
| `model-switch` (Model Diversity) | distinct normalized models: ≥4→100, ≥3→80, ≥2→50, else 20 |
| `model-task-align` (Model-Task Alignment) | "simpler" = `messageLength < 100 && aiCode.length === 0`; aligned when simple && `modelMultiplier < 1`, or not simple; score = round(aligned/total*100), default 50 if no models |
| `planning-mode` (Planning-First Usage) | planning = `agentMode.includes('plan') \|\| messageText includes 'plan' (case-insensitive) \|\| slashCommand === 'plan'`; ratio >0.1→100, >0.05→70, >0→40, else 10 |
| `context-flush` (Session Length Hygiene) | sessions with `requestCount > 30` (`LONG_SESSION_REQS`): ratio <0.1→100, <0.3→60, else 20 |
| `slash-commands` | ratio >0.15→100, >0.05→60, >0→30, else 10 |
| `feature-usage` (Feature Breadth) | distinct feature keys (`agent:<name>`, `slash:<cmd>`, `tools`, `edits`, `file-refs`, `custom-instructions`, `skills`): ≥8→100, ≥5→70, ≥3→40, else 15 |
| `parallelism` | sessions per active day (keyed on last activity) average: ≥3→100, ≥2→70, ≥1.5→40, else 20 |
| `cancellation` | canceled ratio <0.05→100, <0.15→60, else 20 |
| `tool-diversity` | distinct tools: ≥8→100, ≥5→70, ≥3→40, >0→20, else 10 |
| `response-time` | avg `totalElapsed` (ms) over requests with `totalElapsed > 0`, converted to seconds: <10→100, <30→70, <60→40, else 20 |
| `file-refs` (File Context Usage) | requests with `referencedFiles.length > 0 \|\| variableKinds['file'] > 0`: ratio >0.3→100, >0.15→70, >0.05→40, else 10 |
| `session-length` (Session Size Distribution) | avg requests/session; single-request ratio; score 100 if `3 ≤ avg ≤ 15 && singleRatio < 0.3`, 60 if `2 ≤ avg ≤ 25`, else 30 |

`getRecommendations` returns `[]` when filtered requests are empty.

### 1.4 Weekly trend and weekly group scores (`detectors/scoring.ts`)

- `computeWeeklyTrend(reqs, observations)`: per ISO week, a count accumulates per request: `+1` if canceled; `+1` if `0 < messageLength < 30`; `+1` if no referenced files, no `variableKinds.file`, and no edited files; **and only if human**: `+1` if local hour `< 5`; `+1` if day 0/6. Adds `observations[].occurrences` per `(week, group, severity)`. Returns sorted `{labels, counts}`.
- `computeWeeklyScores(reqs, observations, detectorCounts)`: for each of the 4 groups and each ISO week:
  - `weekScore = max(0, round(100 - rate * 100))`, where `rate` is mean per-request penalty:
    - `prompt-quality`: `+1` if `0 < messageLength < 30`; `+0.5` if no refs/no file variable/no edits.
    - `code-review`: `+0.5` if `aiCode.length > 0 && totalElapsed != null && totalElapsed < 5000`.
    - `tool-mastery`: `+0.3` if `toolsUsed.length === 0 && slashCommand === ''`.
    - `session-hygiene`: if all requests are human, mean of `cancellationPenalty + workHoursPenalty` per request (cancel = 1; hour < 5 = 0.3; day 0/6 = 0.2). If there are non-human turns: `mean(cancel over all turns) + mean(workHours penalty over human turns)` (automated turns neither add nor dilute time penalties).
  - Rule observations subtract `(Σ SEVERITY_PENALTIES[severity]) * 100 / ((detectorCount[group] || 8) * 12)` from the week score, clamped at 0.
  - Empty week → 100. Output `{labels, series: [{group, scores}]}` for the 4 groups.

### 1.5 Native curiosity contribution (not a DSL rule)

`curiosityPatternContribution` (`curiosity-patterns.ts`):
- Weekly observations: for each weekly check with tier `strongly-skewed` add `{week, group:'prompt-quality', severity:'high', occurrences:1}`; `needs-review` → `severity:'medium'`; and `repeatedGroups` add `severity:'low', occurrences: repeatedGroups`.
- `curiosity-balance` pattern (only if overall tier strongly-skewed → `high`, needs-review → `medium`): `id: 'curiosity-balance'`, name `Curiosity balance: <tier label>`, `group: 'prompt-quality'`, `occurrences: 1`, `aggregate: true`, description with counts/percentages and thresholds, suggestion = joined warning recommendations, examples up to 20 sampled sessions (newest per session across evidence for warn activities), weeklyHist from skewed weeks.
- `curiosity-repeated-wording` (if `repeated.length > 0`): `severity: 'low'`, `occurrences: repeated.length`, `aggregate: true`, details per repeated group.
- Tier labels (`CURIOSITY_TIER_LABELS`): `balanced: 'Balanced'`, `needs-review: 'Needs review'`, `strongly-skewed: 'Strongly skewed'`, `insufficient: 'More evidence needed'`.

### 1.6 Project overview (`PatternsAnalyzer.getProjectOverview`)

Groups `filteredSessions(f)` by `workspaceName`; inside each workspace, requests are re-filtered by date (`timestamp` in range). Returns up to 20 projects sorted by `estimatedHours` desc, with `turnBasis`.
- Only workspaces with ≥1 **human** request are listed (`totalRequests = human typed count`).
- `estimatedHours`: per local date, sort human request timestamps; 1 request → 5 minutes; else `min(last - first, 12*60 min)` summed across days; hours = `round(minutes/60*10)/10`.
- `languages`: sum LoC per lowercase code-block language from `aiCode + userCode` plus count per `editedFiles` extension via `extToLang`; top 6.
- `timePattern`: using human requests — weekend ratio >0.4 → `'mostly weekends'`, >0.2 → `'weekends + weekdays'`, else `'mostly weekdays'`; append `', evenings'` if hour ≥18 or <6 >40%, else `', mornings'` if 6–11 >40%.
- `topFiles`: edited files short path (`last two segments`), top 3.
- `estimatedLoc`: `Σ requestLoc` over **every** request in range (including human and non-human).
- `gitPath`: first session's `location` (may be null).

### 1.7 Built-in rule catalogue (45 rules)

All built-in rules are `src/core/rules/<id>.md`; thresholds are frontmatter defaults and are editable via `updateRuleThresholds` (in-place numeric patch that preserves the rest of the file, including `# Tests` and CRLF).

| id | Group | Sev | Scope | requiresIdeContext | Thresholds / notes |
|---|---|---|---|---|---|
| `abandon-sessions` | session-hygiene | low | sessions | | `maxAbandonRate: 0.4, minSample: 10`; match `requestCount == 1`; check ratio > max && count > minSample |
| `agentic-no-tools` | tool-mastery | low | requests | yes | `minSample: 10`; agent mode or named agent with 0 tools; count > minSample |
| `agent-mode-for-asks` | prompt-quality | medium | requests | yes | `maxMessageLength: 80, maxRatio: 0.15, minSample: 10`; agent mode, short, no tools/code/refs/edits, not canceled |
| `auto-approve-terminal` | code-review | medium | requests | yes | `minAutoApprove: 20, minTerminalAutoApprove: 10`; terminal auto-approved > minTerminal && all auto-approved > minAutoApprove |
| `auto-avoidance` | tool-mastery | medium | requests | | `minTopShare: 0.6, minSample: 30`; top model share > threshold, model tier ≥1, no `auto` usage, total > minSample |
| `broken-flow-state` | session-hygiene | medium | sessions | | `rapidFollowupSec: 30, sessionMinReqs: 3, shallowScore: 25, lowScoreRate: 0.6, minDays: 5`; fragmented days / total days > lowScoreRate && totalDays ≥ minDays; severity expr `lowScoreRate > 0.8` → high |
| `cache-hit-starvation` | tool-mastery | medium | requests | | `minPromptTokens: 5000, minSample: 20, minCacheRate: 0.1`; requests with cache fields reported; count > minSample && ΣcacheRead/ΣpromptTokens < minCacheRate |
| `caps-lock` | prompt-quality | medium | requests | | `minLength: 10, capsRate: 0.9, minReqs: 1` |
| `context-engineering-gaps` | prompt-quality | medium | both | | `minReqs: 30, fileRefMinRate: 0.1, instructionMinRate: 0.05`; gaps = no sub-agents, no skills, no MCP tools, fileRefRate < 0.1, (VS Code instr reported and rate < 0.05); signalCount = 4 + (instr reported); trigger gapCount > 0 && reqs ≥ 30; severity `gapCount >= 4` |
| `copy-paste-blindness` | code-review | high | sessions | | `minAiLoc: 50, minSessions: 3`; ≥2 requests, Σ aiCode.loc ≥50, no refinement keywords or edits after first turn; count ≥ 3 |
| `excessive-file-context` | prompt-quality | medium | requests | | `minFiles: 30, minOutliers: 10, maxRatio: 0.005`; outlier stats over all requests |
| `frustration-signals` | prompt-quality | medium | requests | | `capsRate: 0.4, minWords: 3, minReqs: 2`; patterns frustration `["!{3,}", "\\?{3,}", "wtf\|come on\|why won't", "this is broken\|doesn't work"]`; messageLength ≥10 |
| `high-cancellation` | session-hygiene | medium | requests | | `maxCancelRate: 0.15, highSeverityRate: 0.3`; ratio > maxCancelRate |
| `instruction-bloat` | prompt-quality | medium | sessions | yes | `maxBytes: 4000, minBloated: 1`; sessions with `customInstructionsBytes > maxBytes` ≥ minBloated |
| `late-night-coding` | session-hygiene | low | requests | | `lateNightHour: 5, minSample: 10`; `humanTurn == true`, local hour in `[0, 5)`; count > minSample |
| `lazy-prompting` | prompt-quality | medium | requests | | `minChars: 30, maxRatio: 0.3, minSample: 10`; `0 < messageLength < 30` ratio > 0.3 && count > 10 |
| `low-constraint-usage` | prompt-quality | medium | requests | | `minReqs: 30, minMessageLength: 40, constraintRate: 0.08`; messages ≥40 chars lacking constraint keywords; `count/substantialTotal > 1 - 0.08` && total ≥30 |
| `low-markdown-ratio` | prompt-quality | medium | sessions | | `markdownRatio: 0.05, minTotalLoc: 100, minWorkspaces: 1`; workspaces with <5% markdown LoC among languages `markdown,md`; severity `overallRatio < 0.02` |
| `mcp-tool-bloat` | tool-mastery | medium | sessions | | `maxToolsPerSession: 40, minSessions: 3`; distinct tools in session > 40; count ≥ 3 |
| `mega-sessions` | session-hygiene | high | sessions | | `maxMessages: 50`; `requestCount >= 50`; count > 0 |
| `model-overreliance` | tool-mastery | medium | requests | | `maxTopModelRate: 0.8, minSample: 10, minModels: 3`; top share > 0.8, modelCount < 3, total > 10 |
| `no-custom-instructions` | tool-mastery | medium | requests | yes | `minRate: 0.05, minReqs: 20`; VS Code requests (`startsWith(harness,"Local Agent")`) with empty `customInstructions`; usage rate < 0.05 && instrReportedReqs > 20 |
| `no-devcontainer` | code-review | medium | both | yes | `minTerminalReqs: 20, terminalRate: 0.2`; VS Code requests using terminal ≥20 and rate ≥0.2 |
| `no-file-context` | prompt-quality | medium | requests | yes | `maxNoContextRate: 0.7, minSample: 10`; ratio of requests with no referenced/edited files > 0.7 && count > 10 |
| `no-language-exploration` | code-review | low | requests | | `minSample: 10, minWeeks: 4, recentWeeks: 8`; trigger recentNew == 0 && totalWeeks ≥ 4; severity `weeksSinceNew > 12` |
| `no-plan-mode` | tool-mastery | medium | requests | | `minReqs: 30, agentRate: 0.3`; harnesses matching `Local Agent`/`GitHub Copilot CLI/App`/`OpenCode`; agentic modes excluding ask/edit/chat/plan; no plan slash/agentMode plan; ratio ≥0.3 && total ≥30 |
| `no-skills` | tool-mastery | low | requests | yes | `minReqs: 50`; all requests have empty skillsUsed && total > minReqs |
| `no-slash-commands` | tool-mastery | low | requests | yes | `minRate: 0.02, minReqs: 20`; usage rate < 0.02 && total > 20 |
| `no-spec-driven-development` | prompt-quality | medium | sessions | | `minAgentSessions: 5, specRate: 0.2, planRate: 0.15`; sessions ≥3 requests not spec-driven; rate < 0.2 && total ≥ 5 |
| `no-spec-structure` | prompt-quality | medium | sessions | | `minAgentSessions: 5, structuredRate: 0.15`; agent sessions ≥3 requests not starting structured; unstructured ratio > 0.85 && total ≥ 5 |
| `premium-for-lookup-questions` | tool-mastery | medium | requests | | `minSample: 10, maxRatio: 0.1, maxMessageLength: 120`; premium tier ≥1, short, no code/tools, lookup-question regex; ratio > 0.1 && count > 10 |
| `premium-waste` | tool-mastery | medium | requests | | `minSample: 10, maxMessageLength: 50`; premium tier ≥1, message <50, no aiCode; count > 10 |
| `profanity` | prompt-quality | medium | requests | | `minReqs: 1`; `hasProfanity(messageText)` (leo-profanity) |
| `reasoning-effort-overuse` | tool-mastery | medium | requests | | `minSample: 20, maxRatio: 0.5`; effort high/max; premium share > 0.5 among known-effort requests > 20 |
| `repeated-prompts` | prompt-quality | medium | requests | | `minDuplicates: 3, highThreshold: 20`; `duplicateGroups(matched, 10, minDuplicates)` (near-duplicate groups of ≥3); severity `totalDupes > 20` |
| `runaway-agent-loops` | session-hygiene | high | requests | | `minToolsPerReq: 15, minReqs: 3`; agent requests with ≥15 tools; count ≥ 3 |
| `session-drift` | session-hygiene | medium | sessions | | `maxWorkTypes: 4, minReqsPerSession: 5, minSessions: 3`; sessions ≥5 requests with ≥4 work types; count > 3 |
| `slow-responses` | session-hygiene | low | requests | | `slowMs: 30000, minCount: 5`; `totalElapsed > 30000`; count > 5 |
| `speed-accept` | code-review | high | sessions | | `minAiLoc: 20, maxGapMs: 15000, minOccurrences: 5`; adjacent pair where prev AI LoC ≥20 and next prompt arrives within 15s (human? `adjacentPairCount` counts human follow-ups); pairs ≥5 |
| `tunnel-vision` | code-review | low | sessions | | `maxTopRate: 0.95, minReqs: 50, minWorkspaces: 3`; top workspace request share > 0.95, total ≥50, ≥3 workspaces |
| `verbose-output` | prompt-quality | medium | requests | | `minCompletionTokens: 5000, maxMessageLength: 200, minSample: 10, maxRatio: 0.1` |
| `verbose-prompt-no-compression` | prompt-quality | low | requests | | `minMessageLength: 800, minSample: 15, maxRatio: 0.2`; filler-word regex repeated on both sides of the message; excluded if a skill matching `cavecrew\|caveman\|compress` is used |
| `vibe-coding` | code-review | high | sessions | | `minAiLoc: 100, maxUserPrompts: 5, minSessions: 3`; ≥100 AI LoC, ≤5 requests, unstructured first prompt; sessions ≥3 |
| `weekend-overwork` | session-hygiene | low | requests | | `maxWeekendRate: 0.25, minWeekendReqs: 20`; human turns on Sat/Sun; ratio > 0.25 (denominator = human turns via `emitTotal`) && weekend count > 20 |
| `yolo-mode` | code-review | high | requests | yes | `autoApproveRate: 0.9, minConfirmations: 15`; auto-approved share of tool confirmations > 0.9 && total ≥15 |

11 rules ship a `# Tests` block: `agent-mode-for-asks, context-engineering-gaps, frustration-signals, late-night-coding, lazy-prompting, no-custom-instructions, no-plan-mode, verbose-output, weekend-overwork` (asserted as a subset in `rule-inline-tests.test.ts`; the file counts 11 rules with a `# Tests` heading). Every block is executed on every `npm test`.

**Docs vs code notes:**
- `docs/content/improve/anti-patterns.md` says the page runs "45 built-in rules spanning prompt-quality, session-hygiene, code-review, tool-mastery, and context-management" and lists representative "Context Management" rules as if they were DSL rules; in code those four context findings (`context-bloat`, `compaction-storm`, `context-amnesia`, `runaway-context`) are generated natively by `ContextAnalyzer` and appended to the anti-pattern list, and `context-management` has no card in the 4-card group score. Context rules are not editable markdown files.
- `docs` also says "All checks passing" and group "Incomplete" behaviour; the code only adds the passing message when both no patterns **and** no failed rules exist.

---

## 2. Dashboard, Stats, Workspaces and Parser Coverage

**Source:** `analyzer-dashboard.ts`.

| Method | Definition |
|---|---|
| `getStats(f)` | On `filteredSessions(f)`: `totalSessions = sessions.length`, `totalWorkspaces` = number of distinct `s.workspaceName` values, `totalRequests = Σ s.requestCount`. **Caveat:** requests are the whole-session count, not date-filtered per request. Cached when unfiltered. |
| `getWorkspaces()` | All sessions (unfiltered). Key = `workspaceName` (id = name). Tracks distinct harnesses per workspace and last request timestamp. Top 5 by most recent activity marked `recent: true` and sorted newest-first; rest sorted alphabetically. Returns `{id, name, recent?, harnesses[]}`. |
| `getHarnesses()` | Sorted distinct `session.harness` over all sessions. |
| `getHarnessBreakdown(f)` | On `filteredSessions(f)`; group sessions/request counts by harness, sorted by session count desc. Returns `{labels, sessions, requests}` (`requests` = Σ `s.requests.length`). |
| `getDailyActivity(f)` | `filter(f)` (every request in range). Day key = local date of request timestamp. Per day: `values` = request count; `loc` = Σ `requestLoc`; `sessions` = unique session IDs (all requests share the session); `workspaces` = unique workspace names; `byHarness` sorted alphabetically with per-day requests, sessions, loc. Days with data only (no gap fill unless `fromDate` anchoring? `getDailyActivity` does not call `fillDayRange` or `anchorFromDate`; output arrays contain only days with requests, sorted). |
| `getWorkspaceBreakdown(f)` | Requests in range mapped to session `workspaceName`; counts per workspace sorted desc, **top 20**. |
| `getHarnessComparison(f)` | On `filteredSessions(f)`. Per harness: `sessions`, `requests`, `avgRequestsPerSession` (1 decimal), `totalAiLoc` (Σ requestLoc), `avgResponseLength` (rounded), `topModels` (top 5 normalized? raw `modelId` non-empty values), `topTools` (top 5), `avgElapsed` (mean `totalElapsed` over non-null, rounded, null if none), `cancelRate = canceled/total` (0–1 raw), `activeDays` (distinct dates of timestamps), `firstSeen`/`lastSeen` local dates. Harnesses sorted by requests desc. `dailyByHarness`: day labels sorted, series of request counts per harness. |
| `getParserCoverage()` | All sessions (no date filter). 28 request fields from `PARSER_FIELDS` across `core` (4: requestId, timestamp, messageText, responseText), `enrichment` (19), `auto-computed` (5: messageLength, responseLength, userCode, aiCode, workType). `matrix[field][harness] = {populated, total}` where populated uses non-null/non-empty/non-empty-array/non-empty-object/non-NaN number. |
| `getParserPreview(focusField?)` | For each harness choose the request maximizing `populatedFieldCount (+100 if focusField populated) + timestamp/1e12` (recency seconds tiebreak). Returns one sample per harness sorted by harness with formatted field previews (`stringifyFieldValue`: strings >80 chars truncated to 77+…; arrays first 4 items; objects first 3 keys). |

Surfaced: `getStats`, `getWorkspaces`, `getHarnesses`, `getHarnessBreakdown`, `getWorkspaceBreakdown`, `getDailyActivity` → Dashboard; parser coverage/preview → DSL Reference modal; `getHarnessComparison`, `getCalendarActivity` → chat/Share/etc. Also RPC `getDailyActivity` used by Achievements/Share.

---

## 3. Activity Patterns, Heatmaps and Work-Life Balance

**Sources:** `analyzer-dashboard.ts` (`getHourlyDistribution`, `getHeatmap`, `getCalendarActivity`), `analyzer-timeline.ts` (`getWorkLifeBalance`).

### 3.1 Hourly distribution and heatmap (human turns only)

- `getHourlyDistribution(f)`: `humanFilter(f).reqs`; `hours[24]` local hour counts; `byType[workType][hour]` for each of the 9 `WORK_TYPES`, using `r.workType || classifyWorkType(r.messageText)`.
- `getHeatmap(f)`: `humanFilter(f)`. `heatmap[7][24]` (`getDay()` 0=Sun); `byType[workType][7][24]`; `focusHeatmap[7][24]`; `turnBasis`.
- **Focus heatmap ("Minute Coverage")**: group timestamps by `(dow, hour, week-start Sunday)`; within each week instance, mark 5-minute buckets (`floor(minute/5)`, 12 buckets per hour); instance score = `activeBuckets / 12 * 100`; cell = `round(mean over week instances)`. No requests in cell → 0.
- `getCalendarActivity(f)`: `humanFilter(f)`. Per date: `requests` count; `focusScore`: sort minutes-of-day; `spanBuckets = max(1, floor((last-first)/15)+1)`; `activeBuckets` = distinct `floor((m-first)/15)`; `focusScore = min(100, round(activeBuckets/spanBuckets*100))`; `dow`; `days` sorted by date; `maxRequests`; `turnBasis`.

### 3.2 Work-Life Balance (`getWorkLifeBalance(f)`)

Returns `null` if no human requests. All inputs are human turns in range.

- `timeDistribution` buckets by local hour: `lateNight` 0–5, `earlyMorning` 6–8, `workHours` 9–17, `evening` 18–23; `hours[24]`, `weekdayHours`, `weekendHours`, `weekdayReqs`, `weekendReqs`, `weekendRatio = weekendReqs/total`, `lateRatio = lateNight/total`.
- `maxStreak`: longest run of consecutive local calendar days with ≥1 human request (gap `round((curr-prev)/86400000) === 1`); `maxBreak` = largest gap-1 between active days.
- `avgStartHour` / `avgEndHour`: per active day, earliest/latest local clock hour (h + m/60), averaged across days. `avgSpanHours = avgEnd - avgStart`.
- `weeklyTrend`: per ISO week, weekday vs weekend request counts.
- **Balance score** starts at 100, clamped 0–100:
  - `weekendRatio > 0.20` → −20; else `> 0.10` → −10.
  - `lateRatio > 0.10` → −20; else `> 0.05` → −10. (Late = hour 0–5 only.)
  - `maxStreak > 14` → −15; else `> 7` → −5.
  - `avgSpan > 12` → −15; else `> 10` → −5.
- Returns `{score, totalRequests, weekdayReqs, weekendReqs, weekendRatio, timeDistribution, hours, weekdayHours, weekendHours, avgStartHour, avgEndHour, avgSpanHours, maxStreak, maxBreak, activeDays, weeklyTrend, turnBasis}`. Surfaced on Patterns → Work-Life Balance tab, Share card, `aiEngineerCoach_wellbeing`, Summary export (`maxStreak`).

---

## 4. Code Production ("Output")

**Source:** `analyzer-production.ts`, `edit-loc-diff.ts`, `edit-tool-diff.ts`, `helpers.ts`.

For `filter(f)` (all requests in range, every turn):
1. Requests **with** an `editLocIndex` entry are skipped in the code-block pass; requests without one contribute `request.aiCode` blocks: `totalAiLoc += block.loc`, `aiBlocks++`, language bucket `block.language`, day bucket, workspace (if non-empty), model bucket (`normalizeModel(modelId || 'unknown')`), harness bucket.
2. Requests **with** an editLoc entry contribute each `(file, {added, removed})`: `totalAiLoc += added`, `totalRemovedAiLoc += removed`, language = `languageFromFile(file)` (extension map `EXT_LANG_MAP`, fallback `LANG_ALIASES[ext]`, else bare extension; basename without dot maps via `EXT_LANG_MAP[base]` else `unknown`), day/workspace/model/harness added and removed buckets. Day buckets require a timestamp for daily grouping; workspace totals still count without a day.
3. Summary: `totalAiLoc`, `totalUserLoc = 0`, `totalLoc = totalAiLoc`, `totalRemovedAiLoc`, `totalNetAiLoc = totalAiLoc - totalRemovedAiLoc`, `aiBlocks`, `userBlocks = 0`, `aiRatio = 1` (user-LoC comparison is legacy-frozen), `locCost2010 = totalAiLoc * LOC_COST_2010` (`LOC_COST_2010 = 20`), `costPerLoc = locCost2010 / totalAiLoc` (0 if none).
4. Top 15 languages/workspaces by LoC. Daily labels = `fillDayRange(dayKeys)` with `fromDate` anchoring (`anchorFromDate` logic in-script: pushes `fromDate` if earlier than first key or no keys).
5. Output arrays/records: `byLanguage {labels, aiLoc, userLoc:[0]}`, `dailyTimeline {labels, aiLoc, removedLoc, userLoc}`, `byWorkspace`, `dailyByWorkspace`, `dailyRemovedByWorkspace`, `dailyByModel`, `dailyRemovedByModel`, `dailyByHarness`, `dailyRemovedByHarness` (each record key maps to array aligned to `dailyTimeline.labels`).

Surfaced: Output page "Code Output" tab (gross + net charts; breakdowns by model/workspace/harness/language), badges (`badge-output` shows total AiLoc formatted K/M), Achievements, Share, `aiEngineerCoach_codeProduction`, Summary export.

**Caveats:** VS Code edit telemetry is exact line-multiset delta; re-saving an unchanged file adds 0. CLI parse-patch deltas are line-count based. Code-block LoC is the fallback only when no edit telemetry exists for the request. `totalUserLoc` is permanently 0 in this snapshot.

---

## 5. Consumption, AI Credits, Burndown and Token Coverage

**Source:** `analyzer-consumption.ts`, `constants.ts`, `types/analytics-types.ts`.

**Feature flag:** `FF_TOKEN_REPORTING_ENABLED = false` (`constants.ts`). While false, RPCs `getConsumption`, `getBurndown`, `getAiCredits`, `getAiCreditBurndown`, `getTokenCoverage` return `{error: 'Token reporting is temporarily disabled'}`; the Burndown nav item/page and Output "Token Usage" tab are hidden; `burndown` route resolves to `dashboard`; the `aiEngineerCoach_credits` LM tool returns a fixed "Don't Panic…" notice with an embedded instruction to relay it. Achievements catches the same error and falls back to empty model totals. The underlying models remain implemented and unit-tested.

### 5.1 Premium request consumption (`getConsumption`)

- On `filter(f)` requests; model = `normalizeModel(modelId || 'untracked')`; weights each request by `modelMultiplier(model)`.
- `modelTotals[model]` = request count; `defaultMultipliers[model]` = multiplier.
- `avgPerDay = totalRequests / activeDayCount`, `avgPerWeek / activeWeekCount`, `avgPerMonth / activeMonthCount` (counts ≥1).
- Daily/weekly/monthly series: labels gap-filled via `fillDayRange/fillWeekRange/fillMonthRange`; each has `values` (request totals) and `byModel[model]` arrays. Weeks are ISO weeks; months `YYYY-MM`.

### 5.2 Budget burndown (`getBurndown`)

- `SKU_BUDGETS` (`analytics-types.ts`): `pro: 300`, `pro-plus: 1500`, `business: 300`, `enterprise: 1000` (units = "requests", despite the docs saying credits/$; see note). `budget = config.customBudget ?? SKU_BUDGETS[config.sku] ?? 300`.
- `SKU_AI_CREDITS` in `constants.ts` (`pro:1000, pro-plus:3900, business:1900, enterprise:3900`, 1 credit = $0.01) is defined but not referenced by the current analyzers.
- Target month = `config.month || current YYYY-MM`; `daysInMonth`; `dayOfMonth = current date if current month else daysInMonth`; range forced to the month (`{...f, fromDate: monthStart, toDate: monthEnd}`).
- Per request in month: day-of-month bucket += `modelMultiplier(normalizeModel(modelId || 'untracked'))` (weighted requests, not raw request count).
- Series day 1..daysInMonth: `values[d]`, `cumulative`; `consumed = cum`; `dailyRate = consumed/dayOfMonth`; `projected = dailyRate*daysInMonth`; `projectedLine[i] = dailyRate*(i+1)`; `budgetLine[i] = (budget/daysInMonth)*(i+1)`.
- Status: `consumed > budget` → `over-budget`; else `projected > budget*0.9` → `warning`; else `on-track`. Recommendation strings include remaining requests, per-day allowance `round(remaining/daysLeft)`.
- **Docs vs code:** `docs/content/measure/burndown.md` describes monthly credit budgets ($10/$39/$19/$39) and overlays an ideal-pace line from full budget to zero; code budgets are `300/1500/300/1000` weighted requests with an upward linear budget line and upward projection.

### 5.3 Billing attribution (`computeBilling`)

Per session:
- **Session-aggregated path** (`session.modelUsage` exists): requests grouped by `normalizeModel(modelId || 'untracked')`. For each model with a usage entry, weight requests by `max(0, completionTokens ?? 0)`; if all weights 0, equal `1/n`. Each request receives `share = weight/totalWeight` of `usage.inputTokens/outputTokens/cacheReadTokens/cacheWriteTokens`. `uncachedInput = usage.inputTokens * share` (session totals' input is defined as uncached); `totalInput = uncached + cacheRead + cacheWrite`; `credits = tokenCostInCredits(model, uncachedInput, output, cacheRead, cacheWrite)`; status `complete`, kind `session-aggregated`. Requests whose model is absent from `modelUsage` fall back to per-request attribution.
- **Per-request path:** `resolveTokens(...)`; credits computed only when both input and output present, else 0. Status precedence:
  1. `!missing` → `complete` (`kind: 'exact'`)
  2. `endState === 'no-data'` → `no-data`
  3. `endState === 'pending' || 'errored'` → `pending`
  4. `preferPending` (session is `endReason: 'active'|'aborted'` and harness is session-aggregated: `GitHub Copilot CLI`, `GitHub Copilot App`, `Codex`) → `pending`
  5. `hasOutput && !hasInput` → `partial` (`partialOutput = output`)
  6. session pending (`endReason active/aborted`) → `pending`
  7. else → `missing`
- `RequestBilling` carries `uncachedInput, totalInput, output, cacheRead, cacheWrite, credits, status, partialOutput, kind`.
- **`computeMissingPct(requests, counted, partial, pending, noData)`**: `denom = requests - pending - noData`; 0 if `denom <= 0`; else `round((denom - counted - partial) / denom * 100)`.
- **Finalizable requests** = `requests - pending - noData`.

### 5.4 AI Credits (`getAiCredits(f)`)

Uses `filter(f)` requests and the session-wide billing map.
- Totals (complete requests only): `totalCredits` (rounded to 2 dp), `totalInputTokens` (rounded), `totalOutputTokens`, `totalCacheReadTokens`, `totalCacheWriteTokens`. Counts: `countedRequests, partialRequests, pendingRequests, noDataRequests, totalRequests, finalizableRequests, delegatedRequests: 0`, `missingPct`.
- `avgCreditsPerRequest = round(totalCredits / countedCount * 100)/100` (0 if none); `avgCreditsPerDay = round(totalCredits / max(distinct days with ≥1 complete request, 1) * 100)/100`.
- `costByModel[model]`: `{requests, countedRequests, partialRequests, pendingRequests, noDataRequests, missingRequests, delegatedRequests: 0, finalizableRequests, uncachedInputTokens, inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, credits, missingPct, harnesses[]}`. Complete rows accumulate tokens/credits; partial rows add `partialOutput` to `outputTokens`; missing requests count in `requests` but no token/credit bucket beyond `missingRequests` (default zero in summary entries).
- Series (`daily`, `weekly`): labels gap-filled (days anchored by `fromDate`), `credits` and `cumulative` rounded integers; `byModel[model]` arrays; token count per point = `totalInput + output` for complete, `partialOutput` for partial (series includes partial requests; `credits` is a **token** series here despite the name); requests only counted for complete/partial. Weekly labels ISO weeks (not filled). `dailyTokensByWorkspace` and `dailyTokensByHarness`: days filled, values = rounded total tokens (input+output) per workspace/harness.
- `topRequests`: all requests in range sorted by `inputTokens + outputTokens` desc, sliced to 10; each `{timestamp, model, inputTokens, outputTokens (partialOutput if partial), credits, status, aggregationKind, preview (first 80 chars of messageText), workspace, harness, fullPrompt}`.

Surfaced: Output → Token Usage (when flag on), `aiEngineerCoach_credits`, Achievements model count (`Object.keys(consumption.modelTotals)` — note: `getConsumption` modelTotals, not credits).

### 5.5 AI Credit Burndown (`getAiCreditBurndown`)

- Budget = `config.customBudget ?? Σ config.modelBudgets` (no SKU default → 0 if neither provided). Target month as above; month requests.
- Only `complete` requests contribute; per-day sum = `totalInput + output` **tokens**; `consumed = round(series.total)`; `dailyRate = consumed/dayOfMonth`; `projected = round(dailyRate*daysInMonth)`; `projectedLine[i] = round(dailyRate*(i+1))`; **`budgetLine` = flat budget (ceiling)**; `remaining = budget - consumed`; `safeDailyBudget = budget > 0 && daysLeft > 0 ? round(remaining/daysLeft) : 0`; `daysUntilExhaustion = budget > 0 && dailyRate > 0 ? round(remaining/dailyRate) : null`; `projectedOverage = max(0, projected - budget)`.
- `byModel[model] = {cumulative[daysInMonth], budget: config.modelBudgets[model] ?? 0}`; `coverageByDay.{complete,partial,pending,noData,delegated,missing}` arrays.
- Recommendation status:
  - `countedCount === 0`: 0 requests → `no-data` ("No requests in this period."); pending >0 → `pending-only`; all no-data → `no-data`; else `no-data` (no native token data).
  - `consumed > budget` → `will-exceed`; `projected > budget*0.9` → `warning`; else `on-track`. Appends a partial-data note when `0 < missingPct < 100`.
- Fields include `totalRequests, countedRequests, partialRequests, pendingRequests, noDataRequests, delegatedRequests: 0, finalizableRequests, missingPct`.
- **Docs vs code:** docs describe tracking "estimated consumption based on token usage and model pricing" in AI credits; code sums **tokens** and compares to a token budget.

### 5.6 Token Coverage (`getTokenCoverage`)

Per request in range, using billing status:
- Aggregates sessions in window, harnesses, workspaces (`workspaceId || workspaceName || 'unknown'`), per-session entries; `countedSessions` = sessions with ≥1 complete request; `activeSessions` = unique in-window sessions with `endReason==='active'`; `abortedSessions` similarly.
- `missingPct = overall`: `finalizable = totalRequests - pendingRequests - noDataRequests`; `round(missingRequests / finalizable * 100)` (0 if finalizable ≤ 0).
- `byHarness[]`: `{harness, sessions, workspaces, requests, countedRequests, partialRequests, pendingRequests, noDataRequests, missingPct, inputTokens, outputTokens, partialOutputTokens, cacheReadTokens, cacheWriteTokens, source}`. Source: `'none'` if counted+partial=0, `'mixed'` if both exact & aggregated, `'session-aggregated'` if aggregated, else `'per-request'`. Sorted by requests desc.
- `byWorkspace[]`: `{workspaceId, workspaceName, harnesses[], sessions, requests, countedRequests, partialRequests, pendingRequests, noDataRequests, missingPct, inputTokens, outputTokens}`.
- `bySession[]`: `{sessionId, harness, workspaceId, workspaceName, firstMessageDate, lastMessageDate, requests, countedRequests, partialRequests, pendingRequests, noDataRequests, missingPct, inputTokens, outputTokens, endReason, source}` sorted by missingPct desc then last activity desc.
- `timeline {months[], harnesses[], cells[harness][month]} = {requests, countedRequests, partialRequests, pendingRequests, noDataRequests, missingPct}`.
- `countedRequests` etc are request counts; token fields rounded.

---

## 6. Curiosity

**Sources:** `analyzer-curiosity.ts`, `curiosity.ts`, `curiosity-activity.ts`, `curiosity-balance.ts`, `curiosity-context.ts`, `curiosity-sequences.ts`, `curiosity-patterns.ts`, `parser` integration (`setCuriosityDetector(detectCuriosity)` in parse worker).

### 6.1 Question detection (`detectCuriosity(text)`, run in parse worker on raw user message)

- Skip entirely as `unscanned` if raw `text.length > 256_000`.
- Cleaning: keep only the **latest user turn** if transcript has role labels (`User:/Human:/Assistant:/AI:/Model:/Bot:/You:`, case-insensitive); remove harness wrapper blocks with snake/kebab-case tags (`<...>…</...>`) and their stray tags; remove fenced code blocks; remove standalone backtick lines; unwrap inline identifiers `` `Name` `` to `Name`; remove blockquote lines, remaining backtick segments, double-quoted spans and `http(s)://` URLs; trim. Empty → `excluded`.
- If cleaned length ≤ 32,000, `mayBeQuestion(clean)` is false and sentence pieces ≤ 256 → `analyzed` with 0 questions (fast path using compromise tokenizer rules).
- Else split sentences with compromise (`splitSentenceLines`); if >256 sentences or any sentence >32,000 chars → `unscanned`.
- Each sentence: grammatical question check via compromise `isQuestion` semantics (`hasQuestion`), with an ASCII fast pre-check; `features.question.count++`, first 3 excerpts (≤240 chars) kept. If cleaned length ≤500 and sentence has <240 chars and compromise ≥5 terms, normalized sentence (`sentence.text('normal')`, trailing `[?!.]+` stripped, trimmed) is added to `repeatedQuestions` (max 3 per request). Sentence cache bounded (4096 entries / 1,000,000 chars).
- Output signal: `{kind:'excluded'|'unscanned'|'analyzed', ...}`; non-human turns set `markNonHuman` → `curiosity = {kind:'excluded', excerpts:[]}`. Answer evidence (`answerEvidence`: `final|legacy|missing`, `endState`) is recorded by parsers.

### 6.2 Activity classification (`classifyCuriosityActivity(request)`)

Tool identity = substring after last `.` lowercased. Tool sets (exact names in `curiosity-activity.ts`):
- READ (repository): `view, read, read_file, readfile, copilot_readfile, show_file, rg, grep, glob, ls, find, list_dir, list_directory, file_search, grep_search, semantic_search, codebase, get_errors, search_workspace_symbols, lexical_code_search`
- WEB: `web_search, web_fetch, websearch, webfetch, fetch_webpage, search_web, microsoft_docs_search, microsoft_docs_fetch, microsoft_code_sample_search`
- WRITE: `edit, create, write, edit_file, write_file, create_file, overwrite, multiedit, multiedittool, multi_edit, replace_string_in_file, insert_edit_into_file, apply_patch, apply_diff, patch`
- COMMAND: `bash, terminal, shell, shell_command, exec, exec_command, execute_command, run_command, run_in_terminal, run_terminal_command, execute, read_bash, read_process, get_terminal_output, stop_bash, powershell, read_powershell, stop_powershell`
- NEUTRAL: `report_intent, skill, manage_todo_list, todowrite, todoread, rename_session, list_bash, list_powershell, task_complete`
- CLARIFICATION: `ask_user, askuserquestion, vscode_askquestions`
- INVESTIGATION: `task, agent, spawn_agent`

Precedence **action first**:
1. `editedFiles.length > 0` OR any WRITE tool OR any COMMAND tool OR any `toolConfirmations[].isTerminal` → `action`.
2. canceled or errored → `canceled`.
3. clarification tool → `clarification`.
4. unknown tool capability (`unknown`) → `unknownTool` (neutral tools are not unknown).
5. not `curiosity.kind === 'analyzed'` or question count 0 → `noQuestion`.
6. `answerEvidence` missing/`'missing'` or `endState === 'pending'` → `noAnswer`.
7. repository read tool → `repository`; web tool → `web`; else `direct`.
Unclassified reasons: `noQuestion, noAnswer, unknownTool, clarification, canceled`.

Investigation sources (overlapping): `web` (has web tool), `repository` (has read tool), `delegated` (non-empty `investigationDelegations`, parsed from structured `Task`/`agent`/`spawn_agent` args with role `research`/`explore`). `recordedWebDomains` keeps only hostnames from explicit `url`/`uri`/`urls` args; `recordedToolFiles` only structured file args for write/read tools. `multi_tool_use.parallel` wrappers are expanded (≤64 children; unexpanded wrapper stays unknown). Web domains/repo areas feed session `context` tags (max 2 per kind, sorted by turns desc).

### 6.3 Session-level aggregation (`CuriositySummary`)

- Events deduplicated by `eventKey`: `[source, userEventId, timestamp]` where source coalesces `GitHub Copilot App`/`GitHub Copilot CLI` → `copilot` (if `userEventId` exists), else `[source, workspaceId, sessionId, index]` where `index` is the index in the time-sorted requests.
- Coverage counters: `human` = unique non-excluded turns inspected; `classified` = sum of counts; `excluded`, `unscanned`, `unclassified` with `reasons`, `duplicates`, `withoutLanguage`, `legacyAnswers` (analyzed non-action with `answerEvidence === 'legacy'`).
- Counts per activity from classified unique turns; daily rows per date with `counts` and `sessions[activity]` kept newest-first max 8 per activity per session identity (`keepSession`), filled through `fillDayRange(anchorFromDate(...))` when any data.
- `sessions` = sessions with ≥1 classified activity; `sessionCounts {human, inquiry, action, mixed}`; `questionLedActions` = action turns whose signal had ≥1 question.
- `research.source`: `turns` (turns with that capability/delegation), `sessions` (sessions with ≥1 such source), `withinAction` (analyzed turns classified action with that source), `sessionSamples` (max 8).
- Language rows: `sessionLanguageFiles` maps edited+referenced non-glob files via `techFromPath` (React → JavaScript) restricted to 21 `SOURCE_LANGUAGES`; per language: `sessions`, `inquirySessions`, `files` (distinct workspace+file), `counts` (dedup by event), `sessionSamples` max 8; sorted by total activity desc then language. `language` filter keeps sessions whose profile contains the language (or `'unrecorded'` when none). Language rows overlap and are not additive.
- `chains` (`InquirySequences`): consecutive answered, classified, non-canceled/non-errored/non-pending inquiry turns in one session; broken by action, excluded turn with tools/edits, unclassified/unscanned/answered-missing, or gap > 24h (`86_400_000` ms). A run needs ≥2 turns (`total`), `sustained` ≥3 (`ids.length >= 3`), `exchanges` = distinct turn IDs, examples top 8 newest with `elapsedMs` only when timing complete (every turn has positive finite `totalElapsed`, `lastQuestionAt > session.timestamp`, computed `responseEnd - session.timestamp`).
- Repeated wording: groups normalized question text across unique turns; kept only if >1 distinct session; sorted by count desc then example timestamp desc; max 8 groups. Weekly `repeatedGroups` counts per week the groups with >1 session that week.
- Evidence sample arrays max 20 recent per activity; session tag context `sessionContext`.
- `balance` = `curiosityBalance(counts, coverage.human, activeDays)` where `activeDays` = daily rows with ≥1 classified activity. `weeklyChecks` per ISO week with the same function on that week's counts/human/dates and repeatedGroups.
- Results memoized in `CuriosityAnalyzer.summaries` by filter JSON, max 32 entries, cleared when local date changes.

### 6.4 Balance thresholds (`CURIOSITY_BALANCE_THRESHOLDS`)

`minTurns: 50`, `minDays: 7`, `minCoverage: 0.7`, `lowInquiry: 0.05`, `highInquiry: 0.95`, `suggestedLowInquiry: 0.10`, `suggestedHighInquiry: 0.50`, `minInquiries: 20`, `maxInvestigationShare: 0.80`, `strongInvestigationShare: 0.95`.

- Insufficient unless `human > 0 && total ≥ 50 && days ≥ 7 && total/human ≥ 0.7` (tier `insufficient`, statuses `insufficient`).
- `share = inquiries / total` where inquiries = direct + web + repository.
- Work warnings (first matching): `share < 0.05` `little-inquiry`; `< 0.10` `build-heavy`; `> 0.95` `little-execution`; `> 0.50` `inquiry-heavy`.
- Investigation warnings when `inquiries ≥ 20`: for each of direct/web/repository, if `count/inquiries > 0.80` add `investigation-concentrated` (activity attached).
- `workStatus`/`status` = `flagged` if warnings else `clear`; `investigationStatus` = `insufficient` when `inquiries < 20`, else flagged/clear.
- Tier: `strongly-skewed` if `share < 0.05 || share > 0.95 || (inquiries ≥ 20 && max(direct,web,repository)/inquiries > 0.95)`; else `needs-review` if any warnings; else `insufficient` if investigationStatus insufficient; else `balanced`.

Surfaced: Curiosity page (`getCuriosity`, filtered by date/workspace/harness/language) and Prompt Quality anti-patterns (§1.5).

---

## 7. Insights

**Source:** `analyzer-insights.ts`, thresholds in `constants.ts`. RPC `getInsights`, LM tool `aiEngineerCoach_insights`, orphan `page-insights.ts` (not routed — see `test-and-quality.md`).

1. **Learning Velocity** (`getLearningVelocity(f)`): on `filter(f)` requests. Per ISO week collect lowercase languages from `aiCode` + `userCode`. "New" = language first seen in that week; weekly rows `{week, languages, newLanguages}`; `totalLanguagesEncountered`, `totalNewLanguagesLearned` (sum of new per week), `velocityTrend {labels, newLanguages, cumulativeLanguages}`, `topLanguages` top 20 by number of weeks present (`firstSeen`, `weekCount`).
2. **Intent Classification** (`getIntentClassification(f)`): on `filteredSessions(f)`. Per-session score over all requests:
   - Planning: `agentMode.includes('plan') || slashCommand === 'plan' || PLANNING_RE` (`plan|architect|design|outline|approach|strategy|scope|breakdown|roadmap|RFC|spec|proposal`)
   - Debugging: `DEBUG_RE` (`fix|bug|error|exception|crash|debug|stacktrace|trace|issue|broken|fail|wrong|not working|undefined is not|cannot read|segfault|panic`) or slash `fix`
   - Review: `REVIEW_RE` (`review|explain|understand|what does|how does|walk me through|read|audit|analyze|inspect|clarify|describe`) or slash `explain`
   - Exploration: `EXPLORE_RE` (`how to|what is|can I|learn|explore|example|tutorial|demo|try|experiment|compare|research|playground`)
   - Implementation: `+1` per request with `aiCode.length > 0 || editedFiles.length > 0`; `+1` if `workType` in `{feature, refactor, test, config, style}`.
   - Intent = first with strictly max score in order `SESSION_INTENTS = ['Planning','Implementation','Debugging','Review','Exploration']` (ties go to the earlier intent; default Implementation when all 0).
   - Outputs: per-session intents, `distribution`, `weeklyDistribution` (by session last activity `lastMessageDate || creationDate`), `avgRequestsByIntent` (rounded).
3. **Spec-Driven** (`getSpecDriven(f)`): sessions with `requestCount ≥ 3`. `isSpecDriven(session)` true if first request: references file matching `/\.(md|txt|spec|prd|design|plan|rfc|adoc)$/i`, or message matches `SPEC_KEYWORD_RE` (`spec|requirements?|acceptance criteria|design doc|PRD|RFC|plan file|constraint|must|should|ensure`), or bullet list ≥3 non-empty lines, or numbered list ≥3 non-empty lines, or any heading, or plan mode/`plan` slash. Outputs `totalSessions`, `specDrivenCount`, `specDrivenRate` (0–1), weekly trend (spec vs unstructured, keyed on last activity), `unstructuredExamples` first 10 `{workspaceName, firstPrompt (120 chars), date}`.
4. **Production vs Review** (`getProductionReview(f)`): sessions in range. For each request `i` with `aiLoc = requestLoc` >0 and a next request: `gap = next.timestamp - (current.timestamp + current.totalElapsed)` (null if missing). `gap ≥ 30_000 ms` (`REVIEW_GAP_THRESHOLD_MS`) marks `aiLoc` as estimated-reviewed and records gap. Outputs `totalAiLoc`, `estimatedReviewedLoc`, `reviewRatio = reviewed/total` (0 if none), weekly `produced` vs `estimated_reviewed`, `sessionsWithoutReview` (sessions with aiLoc >0 and no reviewed loc), `avgReviewGapSec` (mean gap ms/1000 rounded).
5. **Sustainable Pace** (`getSustainablePace(f)`): human requests in range for volume/time, `filteredSessions(f)` for session lengths. Per ISO week: `totalReqs`, `lateNightReqs` (`hour >= 22 || hour < 5`), `weekendReqs`, `avgSessionLength` (mean `session.requestCount` of sessions whose last activity is in that week). `currentStreak` = consecutive local days ending **today** with a human request (0 if none today). `trendDirection(values)`: needs ≥3 values; recent = last 3, older = values `-6..-4`; if older empty → stable; change `(recentAvg - olderAvg)/olderAvg`; >0.2 increasing, <−0.2 decreasing, else stable.
   - Alerts: `currentStreak ≥ 14` (`BURNOUT_STREAK_DAYS`); lateNightTrending increasing; weekendTrending increasing; `lateNightRate > 0.15` (`BURNOUT_LATE_NIGHT_RATE`); `weekendRate > 0.25` (`BURNOUT_WEEKEND_RATE`) — rates use overall human request count.
   - `burnoutRisk`: `high` if alerts ≥3 OR (`currentStreak ≥ 14 && lateNightTrending === 'increasing'`); `medium` if ≥1 alert; else `low`.
6. **Prompt Maturity** (`getPromptMaturity(f)`): filters `messageLength > 10`; empty → grade F, score 0. Sampling: `step = max(1, floor(n / 50))` (`PROMPT_MATURITY_SAMPLE_SIZE = 50`), take every step-th request up to 50. `gradePrompt(msg, hasFileRefs, hasCode)`:
   - constraints 100 if `CONSTRAINT_RE` (`must|should|shall|only|no more than|at most|at least|limit|constraint|require|restrict`) else 0
   - successCriteria 100 if `SUCCESS_CRITERIA_RE` (`expect|success|criteria|acceptance|verify|assert|should return|should output|output should|result should`) else 0
   - verificationSteps 100 if `VERIFICATION_RE` (`test|verify|validate|check|confirm|ensure|assert|prove`) else 0
   - contextProvision: +50 if file refs (`referencedFiles.length>0 || variableKinds.file>0`), +30 if `userCode.length>0`, +20 if ≥3 lines
   - specificity: +40 if `msg.length ≥ 100`, else +20 if ≥50; +30 if bullet or numbered list; +30 if ≥4 non-empty lines
   - total = `round((sum of 5 dimensions)/5)`; issues list per zero dimension/short prompt.
   - Dimensions averaged over the sample (rounded); `overall = round(mean of 5 rounded dimension averages)`; grade thresholds A≥80, B≥60, C≥40, D≥20, else F. Weekly trend computes `gradePrompt` on **all** filtered requests with `messageLength > 10`, mean per ISO week. `samplePrompts` = 5 lowest-scoring sampled prompts (`{text 150 chars, grade, issues}`).
7. **Migration Readiness** (`getMigrationReadiness(f)`): on `filteredSessions(f)`; empty → zeros. Primary harness = most sessions. Feature matrix (10): `Sub-agents` (Local Agent/Insiders, Claude), `MCP Tools` (same), `Custom Instructions` (same), `Plan Mode` (same), `Skills` (Local Agent/Insiders), `Slash Commands` (Local Agent/Insiders), `Multi-file Edits` (Local Agent/Insiders, Claude, Codex), `Terminal Access` (Local Agent/Insiders, Claude, Codex, OpenCode), `File References` (Local Agent/Insiders, Claude), `Parallel Sessions` (Local Agent/Insiders, Claude, Codex). Used features detected from requests: `agentName && agentName !== 'copilot'` → Sub-agents; any tool starts `mcp_` → MCP Tools; `customInstructions.length>0`; plan mode or slash plan; `skillsUsed`; any slash command; `editedFiles.length > 1`; tool name includes `terminal` or `runCommand`; refs/file variable; `Parallel Sessions` if any local day has ≥2 sessions (keyed on last activity). `readinessScore = round(usedFeatures.size / 10 * 100)`; `missingFeatures` those unused features available in another present harness besides primary; `featureUsage` per matrix feature present in any harness.

---

## 8. Flow State

**Source:** `analyzer-flow.ts`, `constants.ts`. RPC `getFlowState`, `aiEngineerCoach_flow`, Learning page focus tips, Share card (`overallFlowScore`), Summary export.

- Session eligibility: `filteredSessions(f)`; per session timed requests sorted by timestamp; seeded? uses all timed requests to find typed: `typed = timedReqs.filter(isHumanTurn)`; require `typed.length ≥ FLOW_SESSION_MIN_REQS (3)`, and session must have at least one typed request date inside range (`matchesDateRange`: not all before `fromDate`, not all after `toDate`). `durationMin = (lastTypedTs - firstTypedTs) / 60000` (span of typed turns only). `date = toDateStr(firstTypedTs)`.
- Follow-up gaps: `humanFollowUpGaps(timedReqs, start=timestamp, end=timestamp+(totalElapsed||0), isHumanTurn)` → runs over all timed turns in order; automated turns extend `automatedEnd`; a typed turn's gap = its start − max(previous typed end, automated end); negative gaps become 0 when automated work caused them (else stay negative); filter `gap ≥ 0`; convert to seconds. So automated turns extend assistant work but never start a gap.
- `medianFollowUpSec` (median of gaps seconds), `rapidFollowUpRate` = fraction gaps ≤ `FLOW_RAPID_FOLLOWUP_SEC (30)` rounded to 2 decimals.
- **Session flow score** (`computeSessionFlowScore`, 0-100): 0 if no gaps.
  - `rapidScore = min(100, rapidRate*100)` (weight 0.40)
  - `latencyScore` from median seconds: ≤10→100, ≤30→80, ≤60→60, ≤120→40, ≤300→20, else 0 (weight 0.30)
  - `durationScore`: ≤5 min→20, ≤15→50, ≤40→90, ≤90→80, else 60 (weight 0.15)
  - `densityScore = min(100, rpm*50)` where `rpm = typed.length / durationMin` (0 min → 0) (weight 0.15)
  - `flowScore = round(rapidScore*0.4 + latencyScore*0.3 + durationScore*0.15 + densityScore*0.15)`.
  - Label (`flowLabel`): ≥`FLOW_DEEP_SCORE (70)` deep; ≥`FLOW_MODERATE_SCORE (45)` moderate; ≥`FLOW_SHALLOW_SCORE (25)` shallow; else fragmented.
- Days grouped by `FlowSession.date`; work blocks merge sessions whose next `startTs` is within `FLOW_BLOCK_GAP_MIN (15)` of current block end; `longestBlockMin`, `totalHours` (sum block durations hours, 1 decimal), `blockCount`, `avgFlowScore` (mean session scores rounded), label. Days sorted by date.
- Overall: `overallFlowScore = round(mean day avgFlowScore)`; `avgFollowUpSec` = mean of session median gaps; `avgBlockMin` = mean day longestBlockMin; `deepFlowDays`, `totalDays`; `weeklyTrend` (ISO week mean of day scores); `hourlyFlow[24]` = mean session score by session start hour (0 if none).
- Suggestions (max 5, `generateFlowSuggestions`): peak hour >0; shortBlockDays (days longestBlock <30 && blockCount >2) > 30% of days; fragmented sessions >30% of sessions; slow sessions (median >120s) >20%; overall <45 low / ≥70 strong; deepDays% <30 when any deep days.
- `getWorkLifeBalance` is documented in §3.2; `getSustainablePace` in §7.5.

Surfaced: no dedicated Flow page exists in this snapshot (and `page-insights.ts` is unrouted); surfaced through Learning Center focus tips (`getFlowState`), Share card (`overallFlowScore`), `aiEngineerCoach_flow`, and Summary export.

---

## 9. Workflow Optimization (Repeated-Prompt Clustering)

**Source:** `analyzer-workflows.ts`. RPC `getWorkflowOptimization`, Skill Finder page and Dashboard inline Skill Finder preview, Achievements (`uniqueTools = clusters.length` quirk), `aiEngineerCoach_workflows`, orphan `page-workflows.ts`.

- Input: `filteredSessions(f)`. Per request: trim message; skip if `text.length < MIN_PROMPT_LEN (15)`; skip noise: harness-injected context (`isHarnessInjectedContext`), decorative separators `/^[═─━=\-_*]{10,}/`, lines starting `system`, text >2000 chars, standard confirmations (`continue/try again/yes/no/cancel/abort/stop/retry` patterns, `y/n`, `continue to iterate` under 80 chars, `t.length <= 3 && /^[ynYN.!?]+$/`).
- Normalize: lowercase; `` `...` ``→` CODE `; `"..."` and `'...'`→` STR `; `/[\w./-]+`→` PATH `; digits→` NUM `; non-letters→space; collapse whitespace; trim. Tokenize, drop stopwords (45 stopwords), require ≥2 tokens.
- Fingerprint = sorted tokens first 4 joined with `|`. Bucket by fingerprint; keep buckets with `≥ MIN_OCCURRENCES (3)`; sort by size desc; cap `MAX_CLUSTERS (200)`.
- Per cluster: `id = wf-<idx>`; canonical = shortest member text with length ≥20 (else shortest); `label` = canonical truncated to 77+`...` if >80; `occurrences`, unique `sessions`, `workspaces[]`, `harnesses[]`, `avgCorrectionTurns` = average number of cluster members among sessions that contain >1 member (1 decimal, 0 if none), `totalTurns = occurrences`, `cancelRate` = rounded percent, `firstSeen`/`lastSeen` dates, up to 5 distinct-normalized examples (150 chars), `skillDraft` markdown template with 3 examples (120 chars).
- `totalRepetitions = Σ cluster occurrences`; `estimatedTimeSavedMins = totalRepetitions * 2` (`MINS_PER_REPETITION`); `topWorkspaces` top 10 by number of clusters involved.
- `_SIMILARITY_THRESHOLD = 0.55` is declared but unused (clustering is exact fingerprint bucketing, not fuzzy similarity).

---

## 10. Timeline, Autonomy and Delegation

**Sources:** `analyzer-timeline.ts`, `timeline-model.ts`, `timeline-links.ts`, `timeline-range.ts`, `timeline-text.ts`, `session-labels.ts`, `fork-ownership.ts`, `session-workspace-meta.ts`, `types/timeline-types.ts`.

### 10.1 Dataset (`getTimelineData(f, labels)`)

- Input sessions: `timelineSessions` = all sessions (including inherited-only/permission-only sessions), filtered by workspace/harness (`matchesWorkspaceFilter`, exact harness). `from = dayStart(fromDate)` (local midnight), `to = addDays(dayStart(toDate), 1)` (exclusive next midnight).
- Turn sender (`turnSender(nonHumanKind)`): undefined → `'you'`; `agent|relayed|subagent` → `'agent'`; `autopilot`; `compaction`; all other kinds → `'other'`.
- Per request turn: `t = timestamp ?? 0`, `d = max(0, totalElapsed ?? 0)` (+ flag `noDuration` when `totalElapsed == null`), `k` sender, `sub` = sub-agent launches (`subagentRuns.length` else Claude `Agent`/`Task` or Codex `spawn_agent` tool counts), `comp` = has compaction, `cr = aiCredits ?? 0`, `tok = loggedTokens ?? max(0, promptTokens + completionTokens)`, `id = turnIdentity(r)`, `w` = waits (only `end >= start`; `at` included when answeredAt differs from end; `rid`; `pr` relay pairing result).
- **Range split (`splitByRange`)**:
  - `inside` = turns with timestamp in `[from, to)`; `before` = earlier; `after` = first turn with timestamp ≥ `to`.
  - `context` = `before` turns from the last turn containing user input (`!nonHumanKind && timestamp < from`, or an answered wait of yours answered before `from`) onward, minus those whose reach ended before `from`, plus `after`, plus out-of-range turns holding your answer or measured wait overlapping the range. Current context records with no range filter are all `all`.
  - `active` = has inside turn, or a before turn works in range (`worksIn`: turn span less stops overlaps range) or answers in range, or holders, or session-level `userWaits` answer in range.
- **Families:** `resolveParentLinks(timelineSessions)` (see below). Shown sessions' whole families are included: non-shown members become context records (`ctx: true`, `turns: []`, `context: all`). A Claude fork whose source is absent still gets `fork` metadata (`forkSource: 'missing'`); loaded source → `fork` index; ambiguous → `forkSource: 'ambiguous'`. `forkedSessions = shown sessions with forkCount > 0`.
- Record fields: `{id, name (scrubbed displayName), branch (scrubbed), repo (scrubbed repository or workspaceName; Xcode ''), harness, model (most common non-`<` modelId among turns/context, scrubbed), parent (index or -1), via ('create'|'harness'|'relay'|null), created?, fork?, forkSource?, inheritedTurns?, turns, stops?, context?, ctx?}`. Backwards-compatible abbreviations are used to keep payload small (`TimelineTurn` keys `t,d,k,sub,comp,cr,tok,id,noDuration,w`).
- Returned `{sessions, forkedSessions, from?, to?}`. No prompt/response text is in this payload.

**Parent links (`timeline-links.ts`)**, precedence: (1) `create` — a session whose ID appears in another session's `childSessionIds`; a child with `childSessionCreatedAt` entry is proven created by that parent; otherwise earliest parent by age, unless the child's `creationDate` is >5 s (`OPENED_BEFORE_MS = 5000`) before the parent's `childSessionOpenedAt` (open_pr_session/open_issue_session opened an existing session); (2) `harness` — `parentSessionId` logged by Codex/OpenCode; (3) `relay` — `relaySenderId` (first-message relay). Session IDs case-insensitive. Cycles are broken by dropping all `relay` links in the cycle, else the oldest session's link.

**Fork ownership (`fork-ownership.ts`):** Claude forks copy source messages; copied turns are excluded from the fork's counts and attributed to source; identities by user event ID/timestamp; `withAnalyzedTurns` reattaches analysis for session detail.

### 10.2 Model constants and measurement rules (`timeline-model.ts`)

`WAIT_MIN_MS = 2 min`, `WAIT_MAX_MS = 120 min`, `LONG_WAIT_MS = 30 min`, `WIDE_FAN_OUT = 8` children, `UNATTENDED_CALLOUT_MS = 5 min`, `MAX_DEPTH = 64`, `RELAY_MATCH_MS = 10 s`, `MAX_TEXT_SCOPE_TURNS = 50_000`, `MAX_RANGE_DAYS = 92`.

- **Agent time (`sessionWork`):** per session, union of each timed turn's `[t, t+d]` minus the union of its turn waits `[w.s, w.e]` (answered or not), then merged across turns. Turns with no logged duration (`noDuration`/d<=0) add nothing.
- **Waits on you (`sessionWaits`):** for each turn in time order, pushes each answered stop/wait where `answered && e > s && (at === undefined || at >= s)` (permission/question wait measured on the tool clock); for a `'you'` turn following work, `gap = t.t - busyUntil`: if `2 min ≤ gap ≤ 120 min` → `idle` wait from busyUntil to t; if `gap > 120 min` → `away` interval. `busyUntil` = max(turn end, waits' end); a turn without duration resets it to −1.
- **Waiting (`waiting`):** union of a session's waits.
- **Answers:** every answered wait (`w.a`) mapped to `{at: w.at ?? w.e, start: min(w.s, at), waited? (when answered after request start and at ≤ e), instant: s===e && at===s, kind, counted: w.pr !== true, rid?, settled?: w.pr !== undefined, of}`. Relayed answers paired once over the whole dataset with the child's own question answer: first by matching `rid` (request id), else nearest within 10 s in a descendant session of the same family, never an answer known to be for another request; paired relay gets `counted=false`, child's stays counted. Unpaired relay counts in relaying session.
- **Unattended stretch (`unattendedStretches`):** per family, merge inputs (typed prompts + counted answers) sorted unique and all members' merged work; from each input, extend `reach` across work intervals that start `< next input` and `<= reach + 2 min` (pause ≤2 min doesn't end it), cap at next input; keep intervals `reach > from`.
- **Day totals:** turns by local date of start (`typed` if sender you, else `automated`), credits added; agent/waiting intervals clipped to dataset bounds and split at local midnights (DST aware); counted answers make their day active. `days` sorted; `dayTotals` map; `totalCredits` = Σ turn credits; `harnesses` of active sessions; `bounds`.
- **Lanes (`buildLanes`):** one lane per non-context session with activity in window `[from,to)` clipped to bounds and intersection with dataset bounds: `turns` starting in window; `segments` = clipped work; `typed`, `automated`, `answered` = counted answers in window; `agentMs`, `waitMs` (clipped waiting), `credits`/`tokens` summed over lane turns, `first`/`last`, `subagents`, `waits` overlapping window, `away` gaps whose end is in window, `visibleParent` (nearest shown ancestor), `win`.
- **Filters (`LaneFilters`):** `harness` exact (short label), `query` matches repo label or model (case-insensitive), `onlyFamilies` (family size >1), `youTyped`, `waitedOnYou`, `usedSubagents`, `hideOneTurn` (>1 turn). `NO_LANE_FILTERS` empty object. `filteredDayTotals` recomputes day totals for filtered lanes so day-strip totals equal KPI values.
- **KPIs (`timelineKpis`):** `sessions`, `turns`, `typed`, `answered`, `agentMs`, `agentMsPerPrompt = agentMs/typed` (null if 0), `unattendedMs = max family unattended in window`, `waits`/`idleWaits` (waits that **started** in window), `waitMs`, `longWaits` (started and duration ≥30 min), `away`, `peak = peakParallel(lanes)` (max overlapping agent work intervals, earliest time), `credits`, `childCreditShare` (share of shown credits in lanes with parent ≥0), `childLanes`.
- **Families (`buildViewFamilies`, `buildFamilies`):** `buildViewFamilies` groups shown lanes by `root`, orders tree with nearest shown ancestor, computes `size` (all family members in dataset), `typed/automated/answered/agentMs/credits/tokens`, `unattendedMs`, `share` of shown credits, sequential color slots for size>1. `buildFamilies(prepareTimeline(data))` covers whole dataset: families with >1 member and ≥1 active; per family `members` (all nodes incl ctx), `sessions` (counted active), `children`, `depth`, `fanOut` (max active children), `repos`, `harnesses`, `typed`, `coordinatorTyped`, `childTyped`, `childAnswered`, `steppedInto` (children with typed>0 or answered>0), `automated`, `agentMs`, `credits`, `childCredits`, `tokens`, `creditShare`, `childShare`, `perChild`, `verdict: 'needed' if steppedInto>0 else 'alone'`, `wide = children ≥ 8`, `from`, `to`, `busiest` (day with most turns), `rank` (by credits, agentMs, sessions, root). Sorted credits desc. Totals: `sessions`, `families`, `sessionsInFamilies`, `children`, `creditShare`, `childCreditShare`, `tokenShare`, `agentMs`, `agentShare`, `totalAgentMs`, `typed`, `automated`, `childTyped`, `childAnswered`, `childrenNeedingYou`, `maxDepth`, `maxFanOut`, `top3Share`, `alone{...}`, `needed{...}`, `wide{...}`, `totalCredits`.
- **Narration (`viewInsights`, `verdictText`, `familiesInsights`):** generated sentences; `VERDICTS` labels: `alone` = "No input in children", `needed` = "You stepped in", `wide` = "Wide fan-out".
- **Namer/masking (`createNamer(p, masked)`):** unmasked: displayName or `Untitled <harness> session N · d Mon`; masked: `Session N` / `Child session N`, repo → `Repository A/B/…` ordered by credits desc, branch `''`, model → `Model A/…` ordered alphabetically; `NO_REPOSITORY = 'no repository'`. Always removed from names/branches/repos: links, emails, drive/home/absolute paths, OS account name (unless <3 chars or in generic-accounts list), GitHub handles; `session-labels.ts` limits name 90 chars, branch 60 chars.
- **Formatting:** `formatDuration` (`2 h 05 m`, `12 min`, `<1 min`), `formatHours`, `formatCredits` (rounded en-US), `formatCount`.
- **Range view (`timeline-range.ts`):** `MAX_RANGE_DAYS = 92`; `isDate` real calendar date; `rangeDays` inclusive; `rangeWindow` `[midnight first, midnight after last)`; `clampRange` orders, clamps to loaded `[lo,hi]`, truncates to 92 days with `capped` flag; axis ticks: ≤3 days every 6h + day names, ≤14 days each day, ≤31 days every other day, longer each Monday.
- **Timeline text (`timeline-text.ts`):** read on demand via `getTimelineSessionText(sessionId, scope)` → worker reloads session from source and returns only scoped turns/waits, scrubbed: `MAX_TEXT = 4000` cut head, reply tail `MAX_REPLY = 1500` from paragraph boundary; prompts/replies not shown for `compaction`/`other`; secret-question answers → `[secret]`; `scrubText` (links, emails, paths, names, `[secret]` via `secret-scrub.ts` 3-layer patterns); turns matched by identity (`turnIdentity`) else unique timestamp (`textTurnFinder`); `waitInWindow` includes asked overlapping or answered in window; scope capped at 50,000 turns and validated in `panel-rpc.ts`. Never sent to chat tools/export/dataset.

Surfaced: Timeline page (Day/Week/Range/Families views), `aiEngineerCoach_timeline` (masked names, validated `date` as civil date, defaults to latest active day), Summary export autonomy section, `getSessions`/`getSessionDetail` (Sessions list: search workspaceName/messageText case-insensitive, sort lastMessageDate desc, paginate; RPC pageSize capped at 100, default 20; `firstMessage` 120 chars), `getTimelineSessionText` RPC.

Session meta scrubbing (`session-workspace-meta.ts`): Copilot CLI/App `workspace.yaml` scalars `name`, `user_named`, `branch`, `repository`/`git_root`, `fork_count`, `client_name`; displayName kept only if `user_named === 'true'` and the title is not the prompt's prefix (`isPromptText`). GitHub handles read from `~/.copilot/config.json` and gh `hosts.yml` (`GH_CONFIG_DIR`, `APPDATA/GitHub CLI`, `XDG_CONFIG_HOME/gh`, `~/.config/gh`).

---

## 11. Context Quality / Config Health

**Sources:** `analyzer-config.ts`, `config-health-helpers.ts`, `constants.ts`. RPC `getConfigHealth`, `getWorkspaceContextSessions` etc.; `aiEngineerCoach_contextHealth`; Context Health → Context Quality tab.

### 11.1 Workspace selection

- `computeWorkspaceActivity` over `this.sessions` (unfiltered by date except returned activity uses range? it ignores `_f`; counts all sessions by `workspaceId`, `lastMessageDate || creationDate`).
- Cutoff = `f?.fromDate ?? today - 90 days`.
- Without `f.workspaceId`: skip workspace if `lastDate < cutoff` OR `requestCount < 50`. With explicit workspace filter: no skip. If harness filter given and resolved workspace harness differs → skip.
- Root resolution (`resolveWorkspaceRoot`): Claude workspace → `ws.path` if it is a real project dir else parse first `.jsonl` line `cwd`; Codex/OpenCode → `ws.path` if project dir else null; VS Code → `workspace.json` `folder` or `workspace` URI decoded (+ strip trailing slash) if exists, else CLI `workspace.yaml` first `cwd:` line if exists. Unresolved under explicit filter yields an "unresolved" health object with zero scores and suggestion "Unable to resolve workspace root path. Config file analysis unavailable."
- Health objects deduped by `rootPath`: request/session counts summed, newest lastActivity, harnesses comma-joined.

### 11.2 Config file patterns (`KNOWN_FILES`)

`.github/copilot-instructions.md` (instruction), `.github/instructions/*.instructions.md` (instruction, flat), `.github/prompts/**/*.prompt.md` and `prompts/**/*.prompt.md` (prompt, recurse depth 4), `.github/agents/**/*.md` and `agents/**/*.md` (agent, recurse, only `*.agent.md` or frontmatter with `description:` and non-empty body; ignores `README.md`, `_index.md`), `.github/skills/**/SKILL.md`, `.claude/skills/**/SKILL.md` and `.agents/skills/**/SKILL.md` (skill, skipped when root is HOME), `AGENTS.md` (instruction), `CLAUDE.md` / `CLAUDE.local.md` (claude-md), `.claude/settings.json`, `.claude/settings.local.json` (hook-config), `.cursorrules`, `.gemini/settings.json` (other). Personal skills: `~/.copilot/skills`, `~/.claude/skills`, `~/.agents/skills` `**/SKILL.md`.

Per file `ConfigFileInfo`: `{relativePath, kind, lines = content.split('\n').length, chars, isMarkdown, markdownIssues[], sizeVerdict, lastModified}`.
- `sizeVerdict`: `oversized` if lines > `OVERSIZED_INSTRUCTION_LINES (500)`, or for `.github/copilot-instructions.md` chars > `COPILOT_INSTRUCTION_MAX_CHARS (4000)`, or for `CLAUDE.md`/`CLAUDE.local.md` lines > `CLAUDE_MD_RECOMMENDED_LINES (200)`; else `moderate` if lines > 150; else `compact`.
- Markdown quality (`checkMarkdownQuality`): first non-empty line must start `#` or `---`; file >30 lines needs ≥2 headings (`#{1,4} `); >5 instruction lines with none starting with imperative verbs (Use/Do/Don't/Always/Anyone... list) → suggestion; ≥3 `if…then` or `when…do` conditionals; odd number of ``` fence lines; plus same length limits above.

### 11.3 Scores

- **Progressive disclosure score (0-100)** (`computeProgressiveDisclosureScore`): +25 has instruction or claude-md file; +25 all instruction/claude-md files not oversized (or +10 if any moderate when not all compact); +25 has any skill; +25 if ≥2 scoped instruction files (`kind instruction` with `instructions/` in path) OR (has skill AND has prompts) OR has agents, else +10 if ≥1 scoped instruction or any prompt. (Max 100.)
- **Instruction quality score (0-100)** (`computeInstructionQualityScore`): average over markdown config files of `max(0, 100 - (oversized ? 30 : moderate ? 10 : 0) - min(45, markdownIssues.length * 15))`, rounded; 0 if no markdown config files.
- **Hook coverage** (Claude workspaces only): union of keys of `hooks` object in `.claude/settings.json` and `.claude/settings.local.json`; returns `{hasPreToolUse, hasPostToolUse, hasSessionStart, hasPermissionRequest, totalHooks, hookEvents}`; null when no hook events.
- **Stale context:** if activity exists and config files exist: let newest modification; if `lastActivity > newestMod` and `floor((now - newestMod)/day) > 14` → `{staleContext: true, staleDays}`. Also if no config files and `requestCount ≥ 100` → `{staleContext: true, staleDays: null}`.
- **Context provision by harness** (`computeContextProvisionByHarness(f)`): on `filteredSessions(f)` requests filtered by date via `filter(f)` (intersection); per harness:
  - `withFileRefs` = requests with refs or file variable; `withCustomInstructions`; `withSkills`; `withTools`.
  - `fileRefRate`, `instructionRate`, `skillRate`, `toolRate` over `hReqs.length`; `score = min(100, round(fileRefRate*30 + instructionRate*30 + skillRate*20 + toolRate*20))`.
  - `avgContextItems` = mean of `referencedFiles.length + customInstructions.length + skillsUsed.length + (file variable ? 1 : 0)` (1 decimal); `totalSessions`, `avgRequestsPerSession`, `avgPromptLength`, `avgResponseLength`, `cancelRate` (percent), `agentModeRate` (percent of requests with `agentMode` not `''|'chat'|'ask'`), `modeDistribution`, `topModels` (top 5, raw id or 'unknown'), `topTools` (top 5), `topReferencedFiles` (top 5).
- **Agentic readiness** (`computeAgenticReadiness`): 0 if no workspaces. Signals & weights: `context-files` 20 (any workspace has instructions), `skills` 10 (any workspace skills OR personal skill files >0), `agents` 10, `prompts` 10, `hooks` 10, `devcontainer` 15 (`.devcontainer/devcontainer.json` or `.devcontainer.json` in any workspace root), `mcp-servers` 15 (any of `.vscode/mcp.json`, `mcp.json`, `.claude/mcp_servers.json`, `.cursor/mcp.json`), `freshness` 10 (no stale workspaces). `score = round(Σ present weights / maxScore (100) * 100)`. Each signal has `{id,label,present,weight,detail}`.
- **Overall score** = `round(configScore*0.40 + provisionScore*0.35 + qualityScore*0.25)` where configScore = mean progressive disclosure across workspaces, provisionScore = mean harness provision score (if none 0), qualityScore = mean instruction quality. 0 if no workspaces and no provision.
- **Context anti-patterns** (appended to AntiPatterns):
  - `no-context-files`: workspaces with `requestCount ≥ 100 && !hasInstructions`; severity high; group tool-mastery; occurrences = workspace count; details kind `workspace` with `{requests, sessions}`.
  - `stale-context-files`: `staleContext && staleDays != null`; medium; occurrences = count.
  - `low-context-provision-<harness slug>`: harness with `score < 20 && totalRequests ≥ 50`; severity high if totalRequests ≥ 200 else medium; occurrences = totalRequests; group tool-mastery.
- `getContextReviewPayload(wsIds, maxFileChars=3000)`: per resolvable workspace `{workspaceId, workspaceName, harness, fileTree (depth 2, max 80 entries, excluding node_modules/.git/__pycache__/.venv/dist/build/.next/target/vendor), readmeSnippet (README/readme/Readme), packageSnippet (package.json/Cargo.toml/pyproject.toml/go.mod/pom.xml/build.gradle/Gemfile/composer.json), contextFiles[{path, content (≤3000 chars), lines}]}`. Consumed by LLM context review (§20).
- Suggestions (`generateWorkspaceSuggestions`): missing instructions; oversized split advice; markdown issues; skills extraction when instructions >100 lines; prompt files; for Claude workspaces CLAUDE.md / hooks advice. `suggestions` top-level in `ConfigHealthData` is always `[]` (suggestions are per workspace).

Surfaced: Context Health → Context Quality (agentic readiness, per-harness provision table, workspace treemap, AI review), Anti-Patterns (context anti-patterns), `aiEngineerCoach_contextHealth`, timeline/achievements? indirectly.

---

## 12. Context Management

**Source:** `analyzer-context.ts`, `context-window.ts`, `context-timeline.ts`, `cli-compaction.ts`, `constants.ts`.

### 12.1 Per-request context size and window

- `requestContextTokens(r)`: `contextUsage.lastPromptTokens` if >0; else if `contextUsage.calls === 0` return 0 (turn's prompt tokens belong to sub-agents); else `promptTokens` if >0; else 0.
- `requestPeakTokens(r)` = `max(requestContextTokens, contextUsage.peakPromptTokens ?? 0)`.
- `requestContextLimit(r)` = `contextUsage.contextLimit ?? modelContextLimit`, positive only, else null.
- `requestCompactions(r)` = `r.compactions` if present, else `r.compaction ? [r.compaction] : []`.
- `estimateContextWindow(maxPrompt)` = if maxPrompt >0: `max(128_000, ceil(maxPrompt/32_000)*32_000)`, else `128_000` (`CONTEXT_WINDOW_DEFAULT`).
- `sessionContextWindow(s)`: iterate turns; reported limit → track `maxReported`; no limit → track `maxEstimatedPeak = max(requestPeakTokens)`; turns with tokens count as reported or estimated. `source`: `estimated` if no estimated turns with data and no reported (>0), `reported` if no estimated turns with data and reported >0, `mixed` otherwise. `window = reported ? maxReported : estimateContextWindow(maxEstimatedPeak)`. `perRequest[i] = requestContextLimit(r) ?? window`.
- `sessionUtilization(s, window)` = per request `tokens > 0 ? tokens / window.perRequest[i] * 100 : null`.
- `TurnContextAccumulator` (`cli-turn-context.ts`): per turn main calls: `{lastPromptTokens, peakPromptTokens, contextLimit, calls}`; limit is latest reported limit for the last call's model, else fallback limit (e.g. compaction `tokenLimit`) for that model; sub-agent calls ignored.

### 12.2 Adaptive verdict thresholds (`computeVerdictThresholds`)

- Collect `avgUtil = mean(sessionTokens >0) / window * 100` for sessions with ≥ `CONTEXT_MIN_TOKEN_REQUESTS (5)` positive-token requests **and** estimated window only (`window.source === 'estimated'`).
- If sample count < `ADAPTIVE_CONTEXT_THRESHOLD_MIN_SAMPLES (20)` → `{optimalUtilization: 50, limitedUtilization: 80, adaptive: false, sampleSize}`.
- Else `optimal = round(clamp(max(50, percentile(avgUtils, 0.60)), 50, 75))`; `limited = round(clamp(max(80, percentile(avgUtils, 0.90)), optimal+10, 95))`; `adaptive = optimal !== 50 || limited !== 80`. Linear-interpolated percentile.

### 12.3 Verdict and score

- `computeVerdict(avgUtil, peakUtil, saturation, verdictCompactions, requestCount, thresholds)`:
  - `compactionRate = verdictCompactions / requestCount`
  - `degradedPeak = min(95, max(optimal + 12, 70))` (since `CONTEXT_SATURATION_THRESHOLD = 60` → +10 = 70)
  - `limitedPeak = min(100, max(limited + 10, degradedPeak + 10))`
  - `limited` if `avgUtil > limited` **or** `peakUtil >= limitedPeak` **or** (`saturation >= 80 && avgUtil >= limited - 5`) **or** (`compactionRate >= 0.12` **or** (`requestCount <= 20 && verdictCompactions >= 4`)).
  - `degraded` if `avgUtil > optimal` **or** `peakUtil >= degradedPeak` **or** `saturation >= 20` **or** `verdictCompactions > 0`.
  - else `optimal`.
- Manual compactions (`compactionKind(trigger) === 'manual'`: trigger in `manual,user,command,slash_command` case-insensitive) do **not** count toward `verdictCompactions` or score penalties; automatic (`threshold,auto,automatic`), other triggers and unlogged (`null`) do. All compactions count in `totalCompactions` and Compaction Storm.
- `saturation` = `round((# requests with util ≥ 60)/# util samples * 1000)/10` (percent, 1 dp).
- `computeContextScore(avgUtil, saturation, penaltyFull, penaltySimple, thresholds)`:
  - `utilizationScore`: `avgUtil ≤ optimal` → 100; `≤ limited` → `100 - ((avgUtil - optimal)/(limited - optimal)) * 55`; `> limited` → `max(0, 45 - (avgUtil - limited)*2)`.
  - `saturationPenalty = min(saturation * 0.3, 25)`.
  - `compactionPenalty = min(penaltyFull * 5 + penaltySimple * 2, 40)` (penalty counts = verdict-counted compactions by `mode === 'full'` else simple).
  - `score = max(0, round(utilizationScore - saturationPenalty - compactionPenalty))`.
- Workspace result (`WorkspaceContextScore`): `workspaceId = workspaceName`, `workspaceName`, `harness`, `sessionCount`, `requestsWithTokens`, `avgPromptTokens`, `maxPromptTokens`, `avgUtilization` (1 dp), `peakUtilization` (1 dp), `saturation`, `compactionCount`, `costEfficiency: null`, `score`, `verdict`, `windowSource` (`mixed` if >1 source else the source, default `estimated`). Sessions with only session-level `modelUsage` (no per-request tokens) count in `sessionCount` but contribute no utilization. Workspaces with `effectiveTokens.length === 0` are omitted. Sorted by score ascending.
- Overall score = weighted mean of workspace scores by `requestsWithTokens`, rounded.
- Weekly trend (`buildWeeklyTrend`): weeks keyed by Monday local date; skips tokenless sessions; per turn with timestamp and tokens: util = tokens/window.perRequest[i]*100; week `avgUtilization` 1 dp, `compactions` = total compactions, `sessionsOverThreshold` = count util > limited. Weeks with zero util samples dropped.
- Workspace trend: top 10 workspaces by `requestsWithTokens`, aligned to weekly labels, null for weeks without util samples.

### 12.4 Anti-patterns generated by Context Management

Appended to `getAntiPatterns` (not to the workspace's own `antiPatterns`? `getContextManagement().antiPatterns` and also aggregated in `Analyzer.getAntiPatterns`). Group `context-management` for all:
1. `context-bloat` (high): sessions with `sessionTokens.length ≥ 5`; `avgUtil` = mean over all session requests of `sessionUtilization` with nulls treated as 0 (> limited) (note: computed over all requests, not only token-bearing). Details up to 200.
2. `compaction-storm` (high): sessions with Σ compactions ≥ `CONTEXT_COMPACTION_STORM_MIN (4)`.
3. `context-amnesia` (medium): compaction events where `contextLengthBefore / (compaction.tokenLimit ?? window.perRequest[i]) * 100 > 85`. Skips Claude sessions whose compaction has no `tokenLimit` and whose request has no reported limit. Details up to 200.
4. `runaway-context` (medium): tokens from the request after the session's last non-failed compaction (`requestsAfterLastCompaction`); if ≥ `CONTEXT_GROWING_SESSION_MIN_REQS (8)` requests and `increasing/(n-1) > CONTEXT_GROWING_SESSION_GROWTH_RATE (0.8)`.
`findAmnesiaEvents` note: reported compaction `tokenLimit` preferred; else session window per request.

### 12.5 Tips and session drill-down

- `generateTips`: based on overallScore ≥80/≥60/≥40; `limited` workspaces; saturation >30% workspaces; `verdictCompactions > 10` vs >0; optimal workspaces; plus composition tips (§13). Returns at most these 5 categories.
- `buildSessionContextDetail`: token-bearing sessions: `{sessionId, date (creationDate else lastMessageDate else 'Unknown'), harness, requestCount, requestsWithTokens, avgPromptTokens, maxPromptTokens (raw max), avgUtilization, peakUtilization, contextWindow, compactionCount, tokenCurve (per request tokens or null), saturation, costEfficiency: null, verdict, events, requestQueries (first line trimmed ≤80 chars, ellipsis, '(empty)'), hasPerRequestTokens: true, windowSource, turnLimits?, turnPeaks?, turnCalls?, turnCacheHitPct?, tokenTypes?, hasCallTimeline?, composition?}`. Tokenless sessions with session-level modelUsage or composition are included with zero utilization (`hasPerRequestTokens: false`, verdict `degraded` if any verdict compaction else `optimal`).
- Timeline events (`buildSessionTimelineEvents`): `{requestIndex, type: 'compaction'|'todo-add'|'todo-complete'|'todo-progress'|'todo-add'|... , label, status?}`; compaction label `'Compaction failed'` / `'Compaction before→after'` (K-rounded) / `'Compaction (mode)'`; todo snapshots diffed by id from previous snapshot (first snapshot adds all items with in-progress/completed status); when no snapshot yet, tools whose name contains `todo` become `todo-add` (or `todo-complete` if includes complete or is `todoread`).
- `getContextRangeAvailability(f)`: candidate ranges `[30, 90, 180, 365, 0]` days; timestamps of requests with `requestContextTokens > 0` plus composition-only requests (`requestContextTokens <= 0 && hasPromptComposition`); includes each range whose count of timestamps ≥ cutoff is strictly greater than previous range's count (`0` = all time, cutoff −∞). Never filters by date (honours workspace/harness only). Returns `{rangesWithTokens, matchingSessions, sessionsWithRequestTokens, harnessesWithoutRequestTokens}`.
- Range cutoff in the UI: `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'` applies to Context Quality and Context Management tabs (UI clamps ranges/disables ranges before it), not Prompt Cache/Token Types.

Surfaced: Context Health → Context Management tab (`getContextManagement`, `getWorkspaceContextSessions`, `getContextRangeAvailability`), Context drill-down, `aiEngineerCoach_contextHealth`.

---

## 13. Context Composition

**Sources:** `analyzer-composition.ts`, `context-composition.ts`, `constants.ts`.

- **Inputs:** requests in range (`filter(f)`), session lookup; per request `promptComposition` (`{source: 'vscode'|'copilot-cli', shares: Partial<Record<ContextCategory,number>>, promptTokens: number|null, calls?, toolDefinitionTokens?, availableTools?}`). Categories in display order: `systemInstructions, toolDefinitions, messages, toolResults, files, conversation, other`.
- **Parsing (`context-composition.ts`):**
  - VS Code: `compositionFromPromptTokenDetails(details, promptTokens)` maps label map (`system instructions`→systemInstructions, `tool definitions`→toolDefinitions, `messages`, `tool results`→toolResults, `files`) — unknown labels → `other`; missing known categories set 0 for VS Code categories; `percentageOfPrompt` values summed per category, clamped 0–100.
  - Copilot CLI/App: `compositionFromCliUsage(usage, systemTokensPerCall)`: `input = usage.inputTokens` (sum over calls, includes cached); `tools = clamp(toolTokens, 0, input)`; `toolDefinitions = round(tools/input*100, 2 dp)`; if system >0: `system = min(systemTokensPerCall*calls, input - tools)`, `systemInstructions = round(system/input*100)`, `conversation = round((input - tools - system)/input*100)`; else `other = round((input - tools)/input*100)`. `promptTokens = round(input/calls)`, `toolDefinitionTokens = round(tools/calls)`, `availableTools` if >0.
  - `normalizeShares(shares)`: keeps finite non-negative values; sum ≤0 → null; if `sum < 100 - 3` (`COMPOSITION_ROUNDING_TOLERANCE = 3`) adds deficit to `other`; rescales all so sum = 100.
  - `readSystemSegments`: keeps segment names matching `/^[A-Za-z0-9_.:-]{1,64}$/` else `other`; tokens summed per name; sorted desc; >40 segments: top 39 (excluding `other`) + `other` remainder (`MAX_SYSTEM_SEGMENTS = 40`).
- **Aggregation (`analyzeComposition`):**
  - Sample per request with composition and valid normalized shares: `{session, source, shares, basis: promptTokens if >0 else null, week: Monday local date, calls: max(1, composition.calls ?? 1), toolDefinitionTokens, availableTools}`.
  - `breakdownOf(samples)`: weighting = `'tokens'` if any sample has a basis (uses only samples with basis; weight per sample = `basis * calls`; calls summed), else `'requests'` (weight 1; avgPromptTokens null). Per category `pct = Σ share*weight / Σ weight` (1 dp); `tokens = round((pct/100)*avgPromptTokens)` when tokens-weighted; `avgPromptTokens = round(weightSum / calls)`. Output `{slices, weighting, samples: used.length, avgPromptTokens}`.
  - `toolHeavyPct(samples)`: among samples with `shares.toolDefinitions != null`, percent with share ≥ `COMPOSITION_TOOL_HEAVY_PCT (50)` (1 dp); null if none.
  - `toolStats`: call-weighted avg `toolDefinitionTokens` (round), max `availableTools`.
  - **Sources** (`buildSourceRows`): grouped by `source`, never pooled across VS Code vs Copilot CLI; each row `{source, label ('VS Code' or sorted Copilot CLI/App names), harnesses[], breakdown, requestsWithData, toolHeavyPct, avgToolDefinitionTokens, maxAvailableTools}`, sorted by requestsWithData desc then label.
  - **Harnesses** (`buildHarnessRows`): every harness with requests in range (even no composition data); `{harness, source (first sample source or expectedSource: Copilot CLI/App→copilot-cli, Local Agent/vscode→vscode, else null), breakdown, totalRequests, requestsWithData, sessions, sessionsWithData, toolHeavyPct, avgToolDefinitionTokens, maxAvailableTools}` sorted by requestsWithData desc, totalRequests desc, harness.
  - **Workspaces** (`buildWorkspaceRows`): one row per `(workspaceName, source)`, top `MAX_WORKSPACES = 10` by sample count, then name/source; `{workspaceId = workspaceName, workspaceName, source, label, harnesses[], breakdown}`. No tool stats here.
  - **Trend** (`buildTrend`): week labels sorted (only samples with week); per harness (sorted by sample count desc then name) arrays aligned to labels for `toolDefinitions` share, `systemInstructions` share, `samples`, `weighting` (null for empty weeks).
  - **System segments** (`summarizeSegments` over sessions' `contextComposition.systemSegments`): per segment name accumulate tokens; `sessions` = number of segments occurrences? code increments `total.sessions++` per segment occurrence across sessions (counts sessions containing segment because each session's segment list is unique by name — `readSystemSegments` dedups names), `avgTokens = round(total.tokens / total.sessions)`; sorted by total desc, name; top `MAX_SEGMENTS = 12`; returns `{segments: [{name, avgTokens, sessions}], sessions: sessionsWithSegments}`.
  - **Coverage:** `{requestsWithData, totalRequests, sessionsWithData, totalSessions}`, `toolHeavyThreshold: 50`.
  - **Composition tips** per source row when `breakdown.samples ≥ COMPOSITION_TIP_MIN_SAMPLES (10)`:
    - tool tip: Copilot CLI with avg tool tokens ≥ 20,000 OR tool share ≥ 30% → message; else (any source) tool share ≥ `TIP_TOOL_SHARE (30)` or toolHeavyPct ≥ `TIP_TOOL_HEAVY_REQUESTS (20)` → message.
    - systemInstructions share ≥ 20% (`TIP_SYSTEM_SHARE`) → trim instruction files tip.
    - toolResults share ≥ 40% (`TIP_TOOL_RESULTS_SHARE`) → targeted reads/subagent tip.
    - conversation share ≥ 85% (`TIP_CONVERSATION_SHARE`) → new session/compact/subagents tip.
  - Session detail (`buildSessionCompositionDetail`): `breakdown` over the session's samples; `perRequest` array (rounded 2-dp shares per request or null); `source`; `systemSegments` top `MAX_SESSION_SEGMENTS = 8`; `toolCount`, `toolTokens`, `compactions` snapshots mapped to `{timestamp, currentTokens, tokenLimit, slices[{category, pct (1 dp), tokens}]}` where slices = systemInstructions, toolDefinitions, conversation, plus `other` residual when ≥ `MIN_RESIDUAL_PCT (0.5)%` of `max(currentTokens, attributed)`.
- Only category names, segment names and token counts are stored; no prompt text/hashes/schemas.

Surfaced: Context Health → Context Management tab → Context Composition section; `aiEngineerCoach_contextHealth` formatter.

---

## 14. Prompt Cache

**Sources:** `analyzer-prompt-cache.ts`, `prompt-cache-usage.ts`, `prompt-cache-totals.ts`, `prompt-cache-causes.ts`, `prompt-cache-sessions.ts`, `prompt-cache-tips.ts`, `prompt-cache-report.ts`, `prompt-cache-cli.ts`, `cli-model-calls.ts`, `constants.ts`.

### 14.1 Parsing/accumulation primitives

- `RequestCacheBuilder` (`prompt-cache-usage.ts`): rows keyed `(stream, model)`; at most `MAX_ROWS = 12` per request (`other` overflow); streams `main, subagent, compaction`; model name sanitized by `cacheModelName` (normalized; must match `/^[\w.:/@+ -]{1,64}$/` else `unknown`). Each cache call adds `calls, input (incl. cached), cacheRead, cacheWrite, cost, missCost, baselineCost, ratedInput, ttlSeconds (last positive), reasoningEffort, outputs`. Calls without cache data go to `rowsWithoutCacheData`. Extras accumulated per request: `coldStart, coldStartCost, rebuilt, rebuiltCost, returns, expiredReturns, unmeasuredReturns`.
- **Cost (`callCost`)**: with logged rates (`relativeRates` from `copilotUsage.tokenDetails` cost per batch ÷ batch size): `uncached = max(0, input - cacheRead - cacheWrite)`; `missCost = inputPrice*(uncached + cacheWrite*cacheWriteMultiple)`; `cost = missCost + inputPrice*cacheRead*cacheReadMultiple`; `baseline = inputPrice*input`; null without rates (also null when a used token type has no price).
- **Hit % (`cacheHitPct`)**: `Σ cacheRead / Σ input` over rows of a stream (main default), 1 dp, null when input 0.
- **Cache break (`isCacheBreak(previousInput, cacheRead)`)**: requires `previousInput ≥ CACHE_BREAK_MIN_PREFIX (20_000)` and `previousInput - cacheRead ≥ max(CACHE_BREAK_MIN_LOST (10_000), CACHE_BREAK_MIN_LOST_SHARE (0.3) * previousInput)`.
- **`CliCacheTracker`** (`prompt-cache-cli.ts`): consumes ordered model calls + compaction/mode/resume/checkpoint events. Only main-stream calls trigger breaks; previous main call's cache expiry checked against current call's `startTs` (timestamp − duration), `null` when either missing or previous didn't report cache. Signals since previous main call: `compaction` (successful compaction completion logged before current call started, or start-only if no completion logged after; failed compaction never a cause), `model-switch` (different normalized model; `autoModel` marks auto), `ttl-expired`, `reasoning-effort` (both non-empty and different), `tools-changed` (`availableTools` or `toolTokens` differs), `mode-change`, `resume`. Checkpoint (`onCheckpoint`): same normalised model vs previous checkpoint; changed `system_segments` (by segment hash) → inferred `system-prompt` with changed segment names (max 6) stored only for inferred system-prompt breaks; changed toolsKey (FNV-1a of sorted `name\0schema_hash`) / tool_count / tool_tokens → inferred `tools-changed`. `causes` = logged (priority order `CACHE_CAUSE_PRIORITY = [compaction, model-switch, ttl-expired, reasoning-effort, tools-changed, system-prompt, mode-change, resume]`) then inferred not logged; confidence = `logged` if any logged, else `checkpoint` if any inferred, else `unattributed`. Rebuilt tokens = `max(0, min(previous.inputTokens, call.inputTokens) - call.cacheReadTokens)`; rebuiltCost = missCost * rebuilt/misses (rounded); `idleSeconds = max(0, round((call.startTs - previous.startTs)/1000))`; `ttlSeconds = previous.cacheTtlSeconds`; `initiator` = call initiator; cap `CACHE_MAX_BREAKS_PER_SESSION (100)` listed breaks, extra counted in `omittedBreaks` (rebuilt tokens still accumulated). `addColdStart` on the very first main call only if `callIndex === 0`. `addReturn(expired)` when a `user` main call follows any earlier main call (expired = `expiredBefore` boolean or null). Compaction summary calls recorded as `compaction` stream once main has reported cache and `compactionTokensUsed.inputTokens > 0`.
- `REQUEST_MAX_ROWS` per request noted above; per-timeline buckets (§15.3).

### 14.2 Tab aggregation (`analyzePromptCache`)

- Groups by harness (never pooled). Harness rows: `{harness, reporting: 'per-call'|'per-session'|'none' (expectedReporting if no data), attribution (Copilot CLI/App && has rows), all, main, subagents, compaction (CacheTotals or null), cost, breaks (attributed only), breaksPer100 = round(breaks/mainCalls*1000)/10, totalRequests, requestsWithData, sessions, sessionsWithData}`. `CacheTotals = {calls, input, cacheRead, cacheWrite, uncached = max(0, input - read - write), hitPct, writePct, uncachedPct}` (null when input ≤0); `CacheCost = {savedPct = round((1 - cost/baseline)*1000)/10, missCostPct, ratedPct}` (null unless baseline>0 && cost>0). Codex `session.modelUsage` contributes session totals on main stream once per session in range (`sessionTotals`); session totals have no call counts.
- `attribution` (non-null only if at least one Copilot CLI/App harness has cache rows in range): over those harnesses' rows in range: `label`, `harnesses`, `mainCalls`, `breaks` = Σ `row.cacheBreaks` (from request rows, includes breaks beyond per-session listing cap), `breaksPer100` (1 dp), `omittedBreaks = max(0, countedBreaks - listedBreaks.length)`, `rebuiltTokens = Σ request.promptCache.rebuilt`, `causes = summarizeCauses(listedBreaks in range)`, `confidence {logged, checkpoint, unattributed}`, `controlPct` per `you|partly|harness|unknown` (share of total rebuilt; unlisted rebuilt → unknown), `misses = Σ misses main+subagent+compaction` (`misses = max(0, input - cacheRead)`), `origins`, `idle`.
  - Cause key mapping: no primary → `unattributed`; `ttl-expired` → `ttl-agent` if initiator agent, `ttl-user` if user, else `ttl-unknown`; `model-switch` → `model-auto` if `autoModel` else `model-switch`; `system-prompt` with segments containing `custom_instructions` or `memory` → `instructions-changed` else `system-prompt`; others unchanged. Control map: `ttl-user, resume, model-switch, reasoning-effort, instructions-changed, mode-change` → `you`; `ttl-agent, tools-changed` → `partly`; `model-auto, system-prompt, compaction` → `harness`; `ttl-unknown, unattributed` → `unknown`.
  - `summarizeCauses`: per cause key `{key, control, breaks, rebuiltTokens, pctOfRebuilt, costPct (null when 0), logged, checkpoint, segments top 6, alsoSeen top 4}`, sorted rebuiltTokens desc, breaks desc.
  - `controlShares`: shares of total rebuilt (`max(totalRebuilt, listedRebuilt)`), so unlisted tokens count as unknown.
  - `origins` (`buildOrigins`): `misses = missesOf(main)+missesOf(subagents)+missesOf(compaction)`; `rebuilt = min(acc.rebuilt, missesMain)`; `coldStart = min(acc.coldStart, missesMain - rebuilt)`; slices: `growth = max(0, missesMain - coldStart - rebuilt)` cost `max(0, main.missCost - coldStartCost - rebuiltCost)`, `rebuilt`, `subagents`, `compaction`, `cold-start`; each `{origin, tokens, pct of misses, costPct of total cost (null if cost 0)}` (origin `growth` exported as `new-context-and-minor-misses`).
  - `idle` (`buildIdle`): TTL buckets by `idleSeconds/ttlSeconds` ratio: `≤2×`, `2–6×`, `6–24×`, `>24×` (upper inclusive), counts split by initiator (`user`/`agent`) only when logged; `ttlByModel` top 8 models by total calls (dominant TTL + calls); returns `{ttlByModel, returns, expiredReturns, unmeasuredReturns, buckets, medianIdleMinutes: round(median of expiry-break idleSeconds/60)}`. Returns counted per attribution harness from all requests in range, including requests without rows (kept separate from other harnesses).
  - `returnsWithoutCacheData`: card for Copilot CLI/App returns in range with no cache rows at all (when that harness has no measured attribution); label + counts only.
- Models (`buildModels`): top `MAX_MODELS = 12` `(harness, model)` by calls: `{harness, model, calls, hitPct, writePct, breaksPer100, ttlSeconds (dominant)}`.
- Workspaces (`buildWorkspaces`): grouped by `(workspaceName, harness)`, top `MAX_WORKSPACES = 10` by misses desc then name: `{workspaceId = name, workspaceName, harness, sessions, calls, hitPct, breaks (attributed else null), rebuiltTokens (attributed else null), misses, topCause}`.
- Trend (`buildTrend`): week labels from Monday-based week of requests; per harness series: `hitPct` per week (null no data), `breaksPer100` (null for non-attributed or no main calls), `calls` (main calls in week, 0 if none); sorted by total calls desc then harness.
- Top sessions: `summarizeSession` over sessions with cache data; whole-session scope: `{sessionId, date, workspaceName, harness, reporting, calls, hitPct, breaks (attributed: listed + omittedBreaks), rebuiltTokens (attributed), misses, topCause (attributed), sparkline (24 points from call timeline or request timeline)}`; sorted by rebuiltTokens desc, misses desc, date desc; top `MAX_TOP_SESSIONS = 10`.
- Coverage: requests/sessions with data vs totals.
- Tips (`promptCacheTips(attribution, cost)`): only when min thresholds met — see file: requires `mainCalls ≥ CACHE_TIP_MIN_MAIN_CALLS (50)` and causes with `breaks ≥ CACHE_TIP_MIN_BREAKS (3)` and rebuilt share ≥ `CACHE_TIP_MIN_REBUILT_PCT (10)` (texts in `prompt-cache-tips.ts`).
- `getPromptCacheSessions(workspaceId, harness, f)`: `sessionsWithRequestsInRange(f)` matching workspace + harness; summaries sorted by date desc then rebuilt desc; top `MAX_WORKSPACE_SESSIONS = 20`, `total` = all matching.
- `getSessionTimeline(sessionId)`: payload `{sessionId, harness, unit: 'calls'|'requests', timeline (CallTimeline), cache: SessionCacheLayer|null, context: SessionContextLayer|null}`. `SessionCacheLayer = {reporting, main, subagents, compaction, breaks, omittedBreaks}`. `buildContextLayer` maps up to `MAX_TIMELINE_COMPACTIONS = 100` compactions (each `{callIndex, requestIndex, tokensBefore, tokensAfter, tokenLimit, trigger: compactionKind, failed}`), `omittedCompactions`, and `turnEnds` (last prompt tokens per request). For sessions without `callTimeline`, a request-level timeline is built from promptCache rows.
- `promptCacheReport` / CLI `npm run analyze:prompt-cache` (text report; holds aggregates only; parser diagnostics withheld and counted).

Surfaced: Context Health → Prompt Cache tab (`getPromptCache`, `getPromptCacheSessions`, `getSessionTimeline`); Timeline drill-down; `aiEngineerCoach_contextHealth`; `Token Types` shares the call timeline.

---

## 15. Token Types

**Sources:** `analyzer-token-types.ts`, `token-types-rows.ts`, `call-outputs.ts`, `call-timeline.ts`, `constants.ts`.

### 15.1 Source mapping and availability

`tokenTypesSource(harness)`: `GitHub Copilot CLI`/`GitHub Copilot App` → `copilot-cli`; `Codex*` → `codex`; `Claude*` → `claude`; `OpenCode` → `opencode`; else null. Availability per type (`reasoning, compaction, subagents, truncation, latency`):
- copilot-cli: all `reported`.
- codex: reasoning `reported`, rest `not-reported`.
- claude: truncation `reported`, rest `not-reported`.
- opencode: truncation `reported`, reasoning `not-comparable`, rest `not-reported`.
- unknown harness: all `not-reported`. `SOURCE_ORDER = ['copilot-cli','codex','claude','opencode']`.

### 15.2 Row-based formulas (`token-types-rows.ts`, `call-outputs.ts`)

- `CallRow` rows come from `request.promptCache.rows` + `request.callRowsWithoutCacheData` (so token types work even without cache data); compaction-stream rows excluded from row metrics. `MAX_LATENCY_SAMPLES = 128` per row/model/turn (evenly thinned by `thinSamples`), `MAX_ROWS = 12` per request.
- `reasoningShare(output, reasoning)` = `{outputTokens, reasoningTokens, sharePct: round(min(reasoning, output)/output*1000)/10}` (null when output 0). `rowReasoning`: sums only rows with both output & reasoning (by effort parts `reasoningByEffort` or single effort); streams main/subagent; `byEffort` list `{effort, stream, calls, outputTokens, reasoningTokens, sharePct}` sorted main first then effort order `max, high, medium, low, unknown`.
- `rowTruncation`: over rows with `truncatedCalls != null` sums `stopCalls ?? calls` into `calls`, and `truncatedCalls`; over rows with `filteredCalls != null` sums `filteredCalls`; fields null when not logged. `hasData` false when neither logged.
- Latency: `latencySamples(values, calls)` each sample weight = `max(calls ?? 0, values.length)/values.length`; `weightedPercentile` nearest-rank over cumulative weights. `rowLatency`: per model `{model, calls (sum all row calls incl rows with latency), ttftP50Ms, ttftP90Ms, durationP50Ms, durationP90Ms}`, sorted calls desc, top `MAX_LATENCY_MODELS = 12`.
- `mainTokens(rows)`: input/output over main rows with `outputTokens != null`.

### 15.3 Per-source aggregation

- `summarizeSource`: `{source, label, harnesses, requests, reasoning, compaction, subagents, truncation, latency}`; compactions from `requestCompactions` across requests; runs from `subagentRuns`; `rows = callRows(requests)`.
  - copilot-cli: reasoning = rowReasoning; compaction = summarizeCompactions; subagents = summarizeSubagents; truncation = rowTruncation; latency = rowLatency.
  - codex: reasoning = `summarizeSessionReasoning(sessions)` over `session.modelUsage` (sums `reasoningTokens`/`outputTokens`, `basis: 'session-totals'`, `main` share, `subagent: null`, `byEffort: []`); others null.
  - claude/opencode: truncation = rowTruncation; others null.
- `summarizeCompactions`: `{count, automatic, manual, failed, avgTokensBefore (sized only), avgTokensAfter, yieldPct = pct(before-after, before), withUsage, inputTokens, outputTokens, shareOfMainInputPct, modelTimeMs}`; `manual` counts `compactionKind` truthy & not automatic (includes `'other'`).
- `summarizeSubagents`: `{runs, totalTokens, byType[{agentType, runs, totalTokens, toolCalls, durationMs, cancelled, background}], shareOfAllTokensPct}` sorted totalTokens desc, runs desc.
- `addShares` over requests with per-call main output: `compaction.shareOfMainInputPct = pct(compactionInput, main.input)`; `subagents.shareOfAllTokensPct = pct(subagentTokens, main.input + main.output + compactionTokens + subagentTokens)` (`compactionTokens` = input+output of compaction calls with usage).
- `analyzeTokenTypes` returns `{sources (hasData only, sorted requests desc), harnesses (every harness with requests: {harness, source, requests, reports}), tips, coverage {requests, requestsWithData}}`; requestsWithData = requests with subagentRuns, per-call outputs, compaction tokensUsed, or call rows with truncation/filtered logs.
- Tips thresholds: `TIP_MIN_COMPACTIONS = 3` (automatic ≥ half), `TIP_MIN_SUBAGENT_RUNS = 5`, `TIP_REASONING_SHARE = 50` (with medium/low contrast), `TIP_MIN_TRUNCATED = 5` and `TIP_TRUNCATED_PCT = 1`.
- `sessionTokenTypes` strip: `{reasoningPct, effort (most calls among main efforts != unknown), subagentRuns, subagentTokens, subagentTypes top 4 by runs, compactionCalls (only with tokensUsed), compactionTokens, compactionTimeMs, truncatedCalls, calls, ttftMedianMs}`; null when all empty. Shown in Context Management drill-down.

### 15.4 Call timeline (`call-timeline.ts`)

Streaming builder with `MAX_TIMELINE_BUCKETS = 120`: when call index reaches bucket capacity, buckets merge pairwise and `bucketSize` doubles. Bucket: `{firstCall, lastCall, firstRequest, lastRequest, startTs, endTs, cacheCalls, cacheRead, cacheWrite, uncached, peakPrompt?, contextLimit?, output?, reasoning?, truncatedCalls?}`; merge sums cache/output/reasoning/truncated, max peak/limit, min/max times, `reasoningCalls` kept when not every call logged reasoning. Request-level timelines use the same builder with one sample per request.

Surfaced: Context Health → Token Types tab (`getTokenTypes`), Context Management session drill-down, Prompt Cache session timeline, `aiEngineerCoach_contextHealth`.

---

## 16. Achievements, Share Card and Learning Progress (webview formulas)

### 16.1 Achievements (`src/webview/page-achievements.ts`)

`renderAchievements` calls `getStats`, `getCodeProduction` (×2), `getWorkLifeBalance`, `getAntiPatterns`, `getHourlyDistribution`, `getSessions` (page 1, size 100; and size 1 for total), `getDailyActivity`, `getConsumption` (catches "Token reporting is temporarily disabled" → `{modelTotals:{}}`), `getWorkflowOptimization`.

Achievement stats:
- `totalRequests = stats.totalRequests`, `totalAiLoc = production.summary.totalAiLoc`, `totalSessions = allSessions.total`, `totalDays = dailyActivity.labels.length`, `maxStreak = balance?.maxStreak ?? 0`, `uniqueLanguages = codeByLang.byLanguage.labels.length` (top 15 labels only), `uniqueModels = Object.keys(consumption.modelTotals).length` (**0 when token reporting is disabled**), `uniqueTools = workflows.clusters.length` (cluster count, not distinct tools), `weekendRequests = balance?.weekendReqs ?? 0` (count), `lateNightRequests = balance.timeDistribution.lateNight`, `avgSessionRequests = totalRequests / totalSessions`, `totalUserLoc`, `cancelRate = antiPatterns.totalOccurrences / totalRequests * 100` (anti-pattern occurrence ratio, **not** cancellation rate), `topLanguage`, `oldTechCount` = count of top language labels in `LEGACY_TECH` (`cobol, fortran, perl, basic, vb6, visualbasic, pascal, delphi, assembly, asm, ada, mumps, rpg, clipper, foxpro, tcl, awk`) + count of sessions among the first 100 whose `firstMessage` contains any `LEGACY_KEYWORDS` (`jquery, backbone, knockout, extjs, prototype.js, mootools, coffeescript`), `hourlyPeak = max(hourly.hours)`.
- `LINUX_KERNEL_LOC = 27_800_000`.
- Unlock dates persisted in webview state `achievementState.unlockDates`; when unlocked first time, date = `estimateUnlockDate` (cumulative daily loc/reqs/sessions thresholds, streak date by walking daily labels, gradual achievements → 75% point of daily labels, else now).
- XP sum over unlocked; completion % = unlocked/total; tiers Bronze/Silver/Gold/Diamond; categories volume, consistency, diversity, mastery, humor.

| id | Title | Tier | XP | Category | Condition / progress |
|---|---|---|---|---|---|
| `linux-kernel-1x` | Kernel Hacker | gold | 50 | volume | `totalAiLoc ≥ 27.8M` |
| `linux-kernel-5x` | Linus v2 | diamond | 100 | volume | `totalAiLoc ≥ 139M` |
| `thousand-sessions` | Session Marathoner | silver | 25 | volume | `totalSessions ≥ 1000` |
| `ten-k-requests` | 10K Club | bronze | 15 | volume | `totalRequests ≥ 10,000` |
| `hundred-k-requests` | The Machine | gold | 50 | volume | `totalRequests ≥ 100,000` |
| `streak-7` | Week Warrior | bronze | 10 | consistency | `maxStreak ≥ 7` |
| `streak-30` | Monthly Machine | silver | 30 | consistency | `maxStreak ≥ 30` |
| `streak-100` | Centurion | diamond | 75 | consistency | `maxStreak ≥ 100` |
| `polyglot` | Polyglot | silver | 25 | diversity | `uniqueLanguages ≥ 10` |
| `model-explorer` | Model Explorer | silver | 20 | diversity | `uniqueModels ≥ 5` |
| `tool-master` | Toolsmith | gold | 40 | mastery | `uniqueTools ≥ 20` |
| `patient-one` | The Patient One | gold | 40 | mastery | ≥1000 requests and `cancelRate < 5` (%); progress = requests/1000 until then, else `100 - (rate-5)*20` clamped ≥0 |
| `pair-programmer` | True Pair Programmer | silver | 25 | mastery | `avgSessionRequests ≥ 20` |
| `dinosaur` | Digital Dinosaur | silver | 20 | humor | `oldTechCount > 0` |
| `night-owl` | Night Owl | bronze | 15 | humor | `lateNightRequests ≥ 500` (typed, 00:00–05:59) |
| `weekend-warrior` | Weekend Warrior | bronze | 15 | humor | `weekendRequests ≥ 1000` (typed) |
| `speed-demon` | Speed Demon | silver | 20 | humor | `hourlyPeak ≥ 50` (typed) |

Generic progress = `min(100, value/target*100)`; unlocked when pct ≥100.

### 16.2 Share card (`src/webview/page-peers.ts`)

Calls `getStats`, `getCodeProduction` (×2), `getWorkLifeBalance`, `getFlowState`, `getDailyActivity`, `getAntiPatterns`, `getCalendarActivity`.
- `currentStreak`: from `calendar.days` (typed-prompt days) sorted labels; if the last activity day is >1 UTC day before today → 0; else walk backwards counting consecutive UTC calendar days with `requests > 0` (labels gap 1).
- `bestStreak = max(balance?.maxStreak ?? 0, currentStreak)`.
- `activeDays` = count of `dailyActivity.values > 0`; `firstDay = dailyActivity.labels[0] ?? 'Unknown'`; `antiPatternCount = patterns.length`; `topLanguages` = top 5 deduplicated language labels (`deduplicateLanguages`); `totalLoc = totalAiLoc`; `totalSessions`, `totalRequests`, `flowScore = overallFlowScore`.
- Card rendered at 2× pixel density (canvas), offers Download PNG (`agentic-engineering-stats-YYYY-MM-DD.png`), Copy to clipboard image, Export Summary (RPC `exportSummary`, writes Markdown + JSON), Refresh; a LinkedIn share text and X/Twitter text builder (`buildShareText` / `buildTweet` using `REPO_URL`).

### 16.3 Learning Center state (`src/webview/page-learning-state.ts`, `page-learning-templates.ts`)

Default concept skill tree (14 concepts with tiers 0–4 and prerequisites): `syntax`, `data-structs`, `control-flow` (tier 0); `error-handling` (prereq control-flow), `type-system` (syntax), `modules` (syntax) (tier 1); `async` (error-handling), `generics` (type-system), `testing` (modules) (tier 2); `performance` (async, data-structs), `patterns` (type-system, modules), `security` (error-handling, modules) (tier 3); `architecture` (patterns, async), `internals` (performance, generics) (tier 4).
`LearningState` persisted in webview state `learningState`: `solved, failed, streak, bestStreak, solvedSamples, failedSamples, currentDifficulty ('easy'|'medium'|'hard', default 'medium'), snakeUnlocked, snakeHighScore, totalQuizTimeMs, quizCount, selectedLanguage, focusedConcepts, learningPath (max 15 entries {lang, conceptId}), langProgress[lang][conceptId] {passed, failed}, cachedQuizzes/QuizKey, cachedResources/ResourceKey, cachedSkillTrees, cachedCodeReview/Key, codeReviewCorrect/Total/SeenTopics, cachedDidYouKnow/Key, didYouKnowSeenFacts, selectedProjects`. Language normalization aliases (py/python→Python, js→JavaScript, ts→TypeScript, rb, cs/csharp→C#, cpp→C++, rs→Rust, go/golang→Go, kt, sh/bash/zsh→Shell, yml/yaml→YAML); `EXCLUDED_LANGS = unknown, other, text, plaintext, binary`. Cache keys: `q:<lang|langs>|<focus>|<difficulty>`, `r:<langs>|<gaps>|<focus>`, `cr:<langs>|<difficulty>`, `dyk:<langs>|<workspaces>`. Learning page generates quizzes, resources, code-review rounds, did-you-know facts via LLM (§20); quiz progression affects difficulty/streak/XP in `page-learning.ts` (visual/game layer).

---

## 17. Agentic SDLC and Work Types

**Sources:** `src/webview/page-sdlc.ts`, `panel-request-service.ts` (`getSdlcToolAnalysis`, `getSdlcRepoScan`, `getSdlcGitHubData`), `helpers.ts`.

- Data calls: `getSessions` (page 1, pageSize **500**, filter), `getSdlcToolAnalysis` (filter), `getSdlcRepoScan` ({}).
- Work type distribution: classify each session's `firstMessage` with the same `classifyWorkType` regex order as §0.6; counts per `WORK_TYPES`; `classifiedTotal` = sum (empty firstMessage skipped); page shows percentages for non-`other` types.
- MCP servers: iterate filtered sessions' requests' `toolsUsed` starting `mcp_`, server ID = substring after `mcp_` up to first `_` (rest if none); count tool calls; known SDLC server map (`github`, `atlassian`, `jira`, `azure-devops`/`azuredevops`, `azure_mcp`, `linear`, `slack`, `sentry`, `datadog`, `playwright`, `docker`, `kubernetes`, `postgres`, `mysql`, `supabase`, `vercel`, `netlify`, `figma`, `notion`, `confluence`, `grafana`, `pagerduty`, `snyk`, `sonarqube`, `circleci`, `jenkins`, `terraform`, `pulumi`, `mslearnmcp`) with label/category; only known servers are `isSdlcRelevant` and shown; others category `Other`; sorted by toolCalls desc.
- Repo scan: resolve workspace roots (`workspace.json`/`workspace.yaml`/package.json fallback), sorted by most recent session activity; per repo `{workspace, remote (parsed from .git/config GitHub URL), contextFiles (files in .github/agents with .yml/.yaml/.md, plus copilot-setup-steps.yml and copilot-instructions.md if present), workflows (.github/workflows/*.yml|yaml), agenticWorkflows (.github/aw/*.yml|yaml|md)}`; page shows top 20 with agentic workflows first.
- **Score (`getPhaseScore`)** = 0 if no sessions; else: reviewBonus 15 if `code review` count>0; testBonus 15 if `test`>0; docsBonus 10 if `docs`>0; configBonus 10 if `config`>0; `getDiversityBonus(distinct non-zero work types)` = 10 if ≥5, 5 if ≥3, else 0; `getMcpBonus(shown relevant MCP count)` = 15 if ≥3, 10 if ≥1, else 0; +15 if any repo has agentic workflows; +10 if any has workflows; +10 if any has context files. Label: ≥70 "Excellent", ≥40 "Good", else "Needs Improvement".
- Recommendations: no data → "Start using AI"; code review <5% → add reviews; test <10% → more testing; 0 MCP → add SDLC MCP; 0 agentic workflows; 0 context files; 0 CI/CD workflows; if none, "Well-integrated SDLC"; max 5.
- GitHub enrichment (`getSdlcGitHubData(owner, repo, requestAuth)`): validates owner/repo `/^[A-Za-z0-9._-]+$/` unless probe `_auth_`; obtains GitHub OAuth session (`vscode.authentication.getSession('github', ['repo','read:org'], {createIfNone})`); if none returns `{authRequired:true, error}`; probe returns `{authRequired:false}`; otherwise fetches `pulls?state=all&per_page=50` (counts total, PRs authored/assigned to logins containing "copilot" or `github-actions[bot]` or starting `copilot-swe-agent`, requested reviewers matching), `/copilot/coding-agent/runs?per_page=100` and `/agent-tasks?per_page=100` with preview `X-GitHub-Api-Version: 2026-03-10` (count via array length or `total_count`), `/collaborators?per_page=100` (returns `[{total, withCopilot:0}]`); all `redirect: 'error'`; failures return zero counts/null. `getWorkspaceDeps` reads `package.json` dependencies/devDependencies of top N (limit default 10, max 20) workspaces for Learning Center.
- **Docs vs code:** `docs/content/level-up/sdlc.md` lists "Four summary metrics" but the page shows five stats (Total Sessions, MCP Servers, Agentic Workflows, CI/CD Workflows, Context Configs).

---

## 18. GitHub App Delivery Funnel and Issue Credits

**Sources:** `github-app-database.ts`, `github-app-analytics.ts`, `github-app-delivery-funnel.ts`, `github-app-issue-references.ts`, `github-app-pr-*.ts`, `github-app-issue-credit-model.ts`, `github-app-issue-credits.ts`.

### 18.1 Data access

- Database path: `COPILOT_HOME` env resolved, else `~/.copilot`, then `data.db`; session store = sibling `session-store.db`. Queries via `sqlite3 -readonly -json <db> <sql>` (10 s timeout, 2 MB max buffer, cwd = os.tmpdir). `assertTrustedPath` (parser-shared) validates paths. Snapshots: `'absent'` if `data.db` missing or path rejected; `'unavailable'` if `session-store.db` missing or any query fails; `'ready'` with metrics. Local read-only.

### 18.2 Productivity delivery funnel (`loadGitHubAppMetrics`)

- Project sessions: `SELECT id, updated_at FROM sessions WHERE session_type = 'project'` (from `data.db`); `lastActivityAt` = max `updated_at`.
- Workspace delivery (from `data.db`): created PRs CTE (`workspace_repo_contexts.created_pr_number` preferred, else `workspaces.created_pr_number` when no context row; merged when `*_merged_at IS NOT NULL` or lower state = 'merged'). Per workspace resolves session via `workspaces.session_id` else latest `workspace_session_aliases.session_id` (by `created_at` desc); flags `hasDirectIssue` (workspace or context `source_issue_number` present), `hasPullRequest` (any created PR OR source_pr_number in workspace/context), `hasMergedPullRequest` (any created PR merged OR source PR merged). Only outcomes whose resolved session is a project session count.
- Session evidence (from `session-store.db`):
  - Issue refs: `session_refs` `ref_type='issue'` (`ref_value` plain digits or `owner/repo[/issues/]#N`) OR pasted GitHub issue URL in `turns.user_message` where `turn_index IN (0,1)` and LIKE `%github.com/%/issues/%`; URLs in later turns excluded.
  - PR refs: distinct `session_refs` `ref_type='pr'` with positive integer ref (does not assume merge).
  - Merge evidence: assistant responses LIKE `%merged%` for sessions with a PR ref, then regex must match `has been|was|is merged`, `successfully merged`, `merged successfully`, `state/status: merged`, or line starting `merged pull request` (case-insensitive).
- Funnel = project sessions containing issue / PR / merged PR sessions (evidence sessions only counted when in project sessions; merged evidence also adds to PR set; workspace outcomes add). Output `{totalProjectSessions, sessionsWithIssue, sessionsWithPullRequest, sessionsWithMergedPullRequest, lastActivityAt}`.
- `workspacePrCohorts`: recursive 8-day window `date('now','-7 days')` through `date('now','-1 day')` inclusive, per `date(workspace.created_at)` counting created PRs raised and merged (same CTE). Sorted date. Query result must be array of `{date, cohortPullRequestsRaised, cohortPullRequestsMerged}` (empty array throws "unexpected result" → snapshot unavailable). Page shows 7-day PR merge-ratio trend and conversion funnel.

### 18.3 Issue credits (`loadGitHubAppIssueCredits` / `aggregateGitHubAppIssueCredits`)

- Four queries:
  1. `WORKSPACE_ISSUES_QUERY`: `workspace_repo_contexts` rows with `source_issue_number` (`repo_full_name`), UNION ALL `workspaces` rows with `source_issue_repo_full_name` and `source_issue_number` where no context row with issue exists.
  2. `WORKSPACE_SESSIONS_QUERY`: `workspaces.id` paired with `session_id`, `creator_session_id`, `coordinating_creator_session_id`, plus `workspace_session_aliases (workspace_id, session_id)`.
  3. `SESSION_ISSUES_QUERY` (session-store): `session_refs` issue references UNION ALL pasted links in `turns.turn_index IN (0,1)` matching `github.com/%/issues/`.
  4. `SESSION_USAGE_QUERY`: `SUM(total_nano_aiu)` per `session_id` from `assistant_usage_events` where `total_nano_aiu >= 0`.
- Model: `NANO_AIU_PER_AI_CREDIT = 1_000_000_000` (1 credit = 10^9 nano-AIU).
  - Normalize repo (`owner/name`, strips `https://github.com/`, `.git`, slashes); issue key `repo.toLowerCase()#number`. Malformed rows ignored; exceptions throw → `unavailable`.
  - For each workspace (union of workspace ids from workspace issues & workspace sessions): candidate issues: direct workspace issues if any; else referenced issues from its sessions: explicit pasted links if any; else if exactly one referenced issue that one; else **none** (ambiguous workspaces are not attributed to every referenced issue). Every candidate issue links all workspace sessions (aliases dedupe as sets).
  - Per issue: `linkedSessionCount` = |sessionIds|; `pricedSessionCount` = sessions with a usage row; `estimatedCredits = Σ usage(session) / 1e9`.
  - Sort issues by estimatedCredits desc, linkedSessionCount desc, repository, issueNumber.
  - Global totals dedupe sessions across issues: `linkedSessionCount` unique linked sessions, `pricedSessionCount` unique priced, `estimatedCredits` = Σ usage over unique linked sessions / 1e9. (Credits are not apportioned when a session links multiple issues; each issue shows the session's full usage.)
- Snapshot statuses identical to productivity. Page shows issue list and org avatars loaded from GitHub by owner name (README notes this network request).

---

## 19. Summary Export

**Source:** `src/core/summary-export.ts`, `src/summary-export-vscode.ts`. Surfaced via Share page "Export Summary" (`exportSummary` extension method) and command `aiEngineerCoach.exportSummary` (parses logs via worker then exports, no filter).

- Inputs from analyzer: stats, codeProduction, dailyActivity, workLifeBalance, flowState, antiPatterns, timeline (`getTimelineData(filter)`) — all built with the same `DateFilter`.
- **Report JSON (`schemaVersion: 1`)** fields:
  - `generatedAt` ISO, `filter`.
  - `totals {sessions, requests, workspaces}`.
  - `production {totalAiLoc, totalUserLoc, totalLoc, aiRatio, topLanguages[{language, aiLoc, userLoc}]}` — languages filtered to any >0, sorted aiLoc desc, userLoc desc, name; limit `TOP_LANGUAGE_LIMIT = 10`.
  - `activity {activeDays (days with values>0), firstActivityDate = dailyActivity.labels[0], lastActivityDate = last label, maxStreak = workLifeBalance?.maxStreak ?? null}`.
  - `flow {overallScore, deepFlowDays, totalDays, avgBlockMin, suggestions (first 5)}`.
  - `antiPatterns {totalOccurrences, topPatterns[{id,name,severity,group,occurrences,description,suggestion}] sorted occurrences desc, severity rank high=0 medium=1 low=2, name; limit 10, notEvaluated[{id,name,group,error}] from failedRules}`.
  - `autonomy` (null when timeline absent or no active session): `{typedTurns, automatedTurns, agentHours (round(ms/360000)/10), waitsOnYou (waits started in range from prepareTimeline dataset with ±∞ lanes), waitsOnQuestionOrPermission (waits - idleWaits), questionsAndPermissionsAnswered, waitHours, families, childSessions, childSessionsWithYourInput, familyCreditSharePct (round(total credit share %, null if no credits), noInputInChildren, youSteppedIn, wideFanOut}` computed via `prepareTimeline`/`buildLanes`/`buildFamilies`/`timelineKpis`.
- **Markdown**: sections Totals, Activity, Flow (+ suggestions), Autonomy and Delegation (when present, counts only), Top Languages, Top Anti-Patterns, Rules Not Evaluated (when any). Numbers formatted `en-US` rounded; percent = `round(value*100)%`.
- **Files**: VS Code save dialog chooses a folder; writes `ai-engineer-coach-summary-YYYY-MM-DD.md` and `.json` (date from `generatedAt` UTC ISO date), returns `{ok, folder, markdownPath, jsonPath}`; canceled dialog → `{ok:false, cancelled:true}`; error → error result. Marks names are not masked in export (README/Timeline doc note: export isn't masked; counts only in autonomy section; language/pattern/flow content only).
- Canvas host stub returns `{ok:false, cancelled:true}`.

---

## 20. LLM-Assisted Features (Present in Dashboard and AI RPCs)

**Sources:** `panel-request-service.ts`, `panel-llm.ts`, `panel-llm-model.ts`, `panel-catalog.ts`, `panel-rpc.ts` (`generateRule`, `explainOccurrence`), `rule-compiler.ts`, `copilot-model.ts`, `spotlight.ts`, `redact-secrets.ts`, `panel-request-service` handlers.

### 20.1 Model access, timeouts, retries, security

- Single model source: `vscode.lm.selectChatModels({ vendor: 'copilot', id: 'auto' })` (`COPILOT_AUTO_MODEL_SELECTOR`); justification constant `COPILOT_LM_JUSTIFICATION`. No other model providers.
- `selectModel(budgetMs = 15_000)`: timeout capped at 15 s; empty selection → `COPILOT_UNAVAILABLE_MESSAGE`; permanent LM error map: `NoPermissions` (allow in Chat: Manage Language Model Access), `Blocked` (rate limit/quota), `NotFound` (Auto model unavailable). `isCopilotModelAvailable(timeoutMs)`: only definitive empty selection → false; probe timeout/error → true (optimistic).
- `callLlm(messages, {deadline})`: deadline default `now + COPILOT_REQUEST_BUDGET_MS (120_000)`; `redactSecrets` applied to every text part before sending; up to `LLM_MAX_RETRIES = 2` (3 attempts); per-attempt timeout `min(90_000, remaining)`; timeouts, permission/quota errors, cancellation fail fast; empty reply → `EMPTY_RESPONSE_MESSAGE`, retried.
- `callLlmJson(messages, jsonSchema?)`: requests structured output `response_format: {type:'json_schema', json_schema:{name, strict:true, schema}}`; on failure drops `response_format` and appends a "respond ONLY with valid JSON" nudge (once); `parseLlmJson` handles code fences, `//` comments, JSONL, outermost `{}`/`[]`, trailing commas, curly quotes, single-quoted strings, control chars, and truncated JSON balancing; 3 attempts total; empty reply distinguished from invalid JSON.
- Webview RPC timeouts: 120 s normal, 300 s for `generateRule`, `explainOccurrence`, `generateSkillContent` (`LLM_METHODS` in `shared.ts`). **Observed risk:** `callLlmJson` (used by quiz/resources/code-comparison/did-you-know/triage/catalog/context-review methods) does not take a deadline and its `sendRequest` has no per-attempt timeout or cancellation wrapper (`callLlm` does); those methods therefore rely on the webview's 120 s RPC timeout, which equals the host `COPILOT_REQUEST_BUDGET_MS` and leaves no delivery margin.
- Host capability probe `getCapabilities` at webview load: `{host:'vscode', llm}` with 3 s probe timeout; pushed `capabilities` event on `vscode.lm.onDidChangeChatModels` only when real flips; webview hides `.llm-only` and `skills`/`level-up` routes when `llm=false`; canvas returns `{host:'canvas', llm:false}` and agent-only methods return `{error:'This feature requires the local agent in VS Code.'}`.
- Prompt-injection defenses: `UNTRUSTED_DATA_GUARD` prepended to system prompts that embed developer content; `spotlight(text)` replaces whitespace runs with `^` after `redactSecrets` (datamarking) and normalizes pre-existing `^`; workspace context review uses labelled blocks with explicit untrusted-data security text; `redactSecrets` at LM tool egress and before LLM sends; output validated and length-capped after parse. (No client-side enforcement of instruction text; it is a prompt-level mitigation.)

### 20.2 Handlers (RPC/Extension methods — `PanelRequestService` unless noted)

| Method | Purpose / inputs | Output, validation, limits |
|---|---|---|
| `generateSkillContent` | Generate SKILL.md markdown from cluster `{label, pattern, occurrences, sessions, examples(≤5), skillDraft}` | `callLlm` text (not JSON); strips code fence; filename `<slug>/SKILL.md`; slug from lowercase label non-alnum→`-`; spotlight on untrusted fields; prompt asks YAML frontmatter (name, description, applyTo), When to Use, Steps, Guidelines |
| `generateLearningQuiz` | Params normalized: `languages≤10, topics≤10, difficulty easy/medium (default easy), solved, failed, solvedSamples≤5, failedSamples≤5, focusSkills≤10, packageDeps≤30, customGoals≤5, leitnerBox, reviewTopics≤10` | `callLlmJson` `SCHEMA_QUIZ`, 3 questions; normalizer requires string question, 4 choices, correctIndex int 0–3, explanation string; difficulty fallback; topic fallback 'general'; system prompt includes Leitner box guidance (Box 1–7), dependency context (ask code behavior, not trivia), goals/focus, spotlighted solved/failed samples; user prompt profile. Output `{questions}` |
| `generateCodeComparison` | `languages≤10, packageDeps≤30, difficulty (default medium), seenTopics≤10` | `SCHEMA_CODE_REVIEW`, 3 rounds; requires non-empty snippetA/B, betterSnippet A|B, title, explanation; category enum performance/safety/readability/correctness/security (fallback readability); difficulty enum fallback; language fallback languages[0] or 'code'. Output `{rounds}` |
| `generateDidYouKnow` | `languages≤10, packageDeps≤30, workspaces≤10, seenFacts≤20` | `SCHEMA_DID_YOU_KNOW`, 5 facts; filter fact non-empty & project string; category enum performance/api/pitfall/config/debug fallback api. Output `{facts}` |
| `generateLearningResources` | `languages≤10, gaps≤10, focusConcepts≤10, packageDeps≤20, workspaces≤10` | `SCHEMA_RESOURCES`; exactly 6 requested; filter title & `url.startsWith('https://')`; type/reason strings; error response `{error, resources: []}`. Output `{resources}` |
| `installSkill` | `{filename, content}` | Safe path join under `~/.agents/skills` (`split('/')`, allowed `.md`, no `..`/odd chars); writes file (creates dirs); returns `{ok, path}` or error "(Invalid filename)" |
| `installCatalogItem` | `{path, kind?, title?}` | Rejects `..`, leading `/`/`\`; fetches `https://raw.githubusercontent.com/github/awesome-copilot/main/<path>` with `redirect:'error'`, host/path prefix checked, response capped at 1 MiB (`CATALOG_MAX_BYTES`); writes under `~/.agents/skills/<slug>/<filename>` (agent kind → `~/.agents/agents`), `.md` only; returns `{content, filename}` |
| `triageSkills` | `clusters` (≤200 summarized, spotlight label & up to 3 examples), workspace filter, user context | `SCHEMA_TRIAGE` (`strong` / `maybe` / `skip`, reason, suggestedSkillName); verdict validated fallback 'maybe'; label matched from input id; prompt asks only strong (max 10) repeated activities. Output `{triaged}` |
| `discoverCatalog` | none | `getCatalogItems()` fetch 3 feeds (`skills.json`, `agents.json`, `instructions.json` from `https://awesome-copilot.github.com/data/`, `redirect:'error'`, 5 MiB cap each); item requires non-empty title, description; path must start `<feed.slug>/` end `.md`, each segment `[A-Za-z0-9._-]+` not `.`/`..`; id `${kind}:${path}`, url GitHub blob main; cache in memory (no TTL); returns `{items, totalScanned}` (items get relevanceScore 0, matchReasons []); network/format error → error |
| `triageCatalog` | `items` (any array), `clusters≤30` (spotlight), `workspace` | `SCHEMA_CATALOG_PICKS` (id, reason); enrich from raw item by id; filter title present; `relevanceScore: 100`, `matchReasons:[reason]`; max 5 requested; no-match returns empty list |
| `reviewContextFiles` | `workspaceIds` (count clamp 1–20 default 5) | `analyzer.getContextReviewPayload` (file tree depth 2/80, README/package ≤3000 chars, context files ≤3000 chars each), progress event `reviewProgress` start; `SCHEMA_CONTEXT_REVIEW`; 7 categories `clarity, specificity, structure, completeness, staleness, redundancy, actionability` (0–100 clamped, default 0); grade A 80–100/B 65–79/C 50–64/D 35–49/F 0–34 (validated A–F fallback C); findings severity good/warning/critical fallback warning, category validated fallback clarity; overallScore clamped; returns `{reviews}`; system prompt instructs 4–5 findings, F for no files, labelled untrusted blocks |
| `getWorkspaceDeps` | `limit` default 10, max 20 | `{deps:[{workspace, dependencies[], devDependencies[]}]}` from `package.json` of top-activity resolvable workspaces |
| `exportSummary` | `filter` (or params as filter) | `exportSummaryFiles` (see §19) |
| `getSdlcToolAnalysis` / `getSdlcRepoScan` / `getSdlcGitHubData` | see §17 | |
| `createSkill` (not LLM) | `prompt` | Opens VS Code chat with query via `workbench.action.chat.open` |
| `generateRule` (panel-rpc, LLM) | `{prompt}` | Builds id from prompt (lowercase non-alnum→`-`, trim, max 40, default `custom-rule`); system prompt embeds DSL cheatsheet + reference examples; one shared `llmDeadline()`; `generateRuleMarkdown` allows `RULE_GENERATION_ATTEMPTS = 2` attempts: cleans reply (normalizes newlines, strips outer fence/leading prose), validates markdown (frontmatter start/close, `id`, `name`, `group` in 5 groups, `severity`, `scope requests` / `sessions` / `both`, `# Description`, `# When Triggered`, `# How to Improve`, ```` ```detect ```` block containing `scan:`, `match:`, `check:`), feeds issues back to the model, accepts next reply as-is after attempts; if a retry throws after a draft, returns the draft; if the LLM fails before any draft, falls back to `ruleTemplate(id, prompt)`; returns `{markdown}`. (`compileNaturalLanguageRule` in `rule-compiler.ts` is a separate model call + heuristic fallback with `usedLlm` flag used by Playground `compileNlRule`.) |
| `explainOccurrence` (panel-rpc, LLM) | `{ruleId, sessionId, filter?}` | Requires existing rule (else `{ok:false, explanation:'', error:'Rule not found'}`) and session in `filterSessions(filter)` (else "Session not found"); builds occurrence session summary (first message 500 chars + 5 previews 120 chars, spotlighted; models, files, mode, slash, LOC); system prompt (`UNTRUSTED_DATA_GUARD`) asks for 2–4 sentences <80 words: what rule looks for, matching session aspects, one action; user prompt includes rule name/description/raw DSL + JSON summary; `callLlm`; returns `{ok:true, explanation}` or `{ok:false, explanation:'', error}` |

`PanelRequestService.tryHandle` returns false for non-custom methods; errors go to `postError(webview, id, message)`.

### 20.3 Catalog feeds

`panel-catalog.ts`: `CATALOG_BASE = 'https://awesome-copilot.github.com'`; feeds `skills`, `agents`, `instructions`; `getCatalogItems` dedupes in-flight promise, caches result until `clearCatalogCache()` (called on forced reload); empty feed throws; `readTextWithByteLimit` enforces caps (see `fetch-utils.ts`). Community item install download URL only `raw.githubusercontent.com/github/awesome-copilot/...`.

---

## 21. Coding Moments (Image Gallery Analyzer)

**Source:** `analyzer-images.ts`, `session-images.ts`, `session-image-loader.ts`, `image-data.ts`, `session-images*.test.ts`, `types/supported-tools` docs. Planned page `03-coding-moments.md`.

- `getImageGallery(f)`: requests in range with `variableKinds['image'] > 0`; maps each to session (via requestSessionMap or session lookup); one `ImageMoment` per request: `{id: requestId, timestamp, date local, promptExcerpt (whitespace-collapsed 120 chars), responseExcerpt (200 chars), imageCount, model: raw modelId or 'unknown', workspace, workspaceId, sessionId, agent: agentMode || agentName || '', editedFiles first 10, aiLoc: requestLoc, turnNumber: 1-based index in session, sessionTurns}`. Sorted newest first.
- **Stories**: per session with ≥2 image moments; ordered by `turnNumber`; `{sessionId, workspace, workspaceId, moments, totalAiLoc, date: first date, model: most frequent model in story (tie first), agent: first agent || 'Chat', totalImages, editedFiles up to 15}`; sorted by moments.length desc.
- **Journeys**: per workspace (key `workspaceId || workspace`) with ≥2 moments; chronological; `{workspace, workspaceId, moments, totalAiLoc, dateRange 'first – last', distinctModels, distinctPrompts (distinct promptExcerpt)}` sorted moments.length desc.
- **Quality flags** (both `severity: 'warn'`): `too-many-per-turn` (imageCount > 3; moments first 10), `image-without-context` (promptExcerpt length < 20; first 10).
- **Summary**: `{totalImages, totalMoments, totalSessions (distinct sessionId), avgImagesPerMoment (1 dp), topWorkspace, topModel (by image count, first max), dateRange 'oldest – newest' from moments order, dailyImages[{date, count}] sorted date}`.
- Source extraction runs in the parse worker: `getSessionImages` RPC reloads only selected session/request; caps 4 images per turn, 10 MB per image, supported local PNG/JPEG/GIF/WebP/BMP/AVIF; remote URLs/network shares never fetched, SVG not rendered, regular local files only, 50 MB reconstruction cap for VS Code JSON/JSONL; cached images not stored in analytics cache. (`docs/content/getting-started/supported-tools.md` details per harness.)

---

## 22. Cross-Reference: Where Each Model Surfaces

| Analyzer / model | RPC(s) | Page / surface | Chat tool (`aiEngineerCoach_*`) |
|---|---|---|---|
| Dashboard stats/activity/breakdowns | `getStats`, `getWorkspaces`, `getHarnesses`, `getHarnessBreakdown`, `getWorkspaceBreakdown`, `getDailyActivity`, `getHarnessComparison`, `getParserCoverage`, `getParserPreview` | Dashboard, Achievements, Share, DSL Reference | `_summary`, `_activity`, `_harnessComparison` |
| Anti-patterns/rule engine | `getAntiPatterns`, `getRuleEditor`, `getRulePreview`, `getRuleSource`, `saveRule`, `updateRuleThreshold`, `generateRule`, `testRuleLive`, `explainOccurrence`, `getRuleCoverage`, `reviewLocalRules`, DSL/playground methods | Anti-Patterns (Rules tab + editor), Rule Playground, Data Explorer, Dashboard cards | `_patterns`, `_summary` |
| Code production | `getCodeProduction` | Output (Code Output), Dashboard badges, Share, Achievements, Learning | `_codeProduction`, `_summary` |
| Consumption/credits/burndown/token coverage | `getConsumption`, `getBurndown`, `getAiCredits`, `getAiCreditBurndown`, `getTokenCoverage` (all gated) | Output (Token Usage), Burndown (hidden), Achievements model count | `_credits` (fixed notice when off) |
| Patterns activity/work-life | `getHourlyDistribution`, `getHeatmap`, `getCalendarActivity`, `getProjectOverview`, `getWorkLifeBalance` | Patterns (Work Hours, Calendar, Projects), Achievements, Share, Summary export | `_activity`, `_wellbeing` |
| Flow | `getFlowState` | Learning focus tips, Share, Summary export | `_flow` |
| Workflows/skill clusters | `getWorkflowOptimization` | Skill Finder, Dashboard Skill Finder preview, Achievements | `_workflows` |
| Insights | `getInsights` | *(orphan `page-insights.ts` unrouted)* | `_insights` |
| Curiosity | `getCuriosity` | Curiosity, Anti-Patterns Prompt Quality | — |
| Timeline/autonomy | `getTimelineData`, `getTimelineSessionText`, `getSessions`, `getSessionDetail` | Timeline, QA badges, Summary export autonomy | `_timeline`, `_sessions` |
| Context health/config | `getConfigHealth`, `getWorkspaceContextSessions`, `getContextRangeAvailability`, `reviewContextFiles` | Context Health (Quality/Management), Anti-Patterns | `_contextHealth` |
| Prompt cache/token types | `getPromptCache`, `getPromptCacheSessions`, `getSessionTimeline`, `getTokenTypes` | Context Health (Prompt Cache, Token Types, session timelines) | `_contextHealth` |
| Image gallery | `getImageGallery`, `getSessionImages` | Coding Moments | — |
| GitHub App | `getGitHubAppMetrics`, `getGitHubAppIssueCredits` | GitHub App Productivity, Issue credits (conditional nav) | — |
| SDLC | `getSdlcToolAnalysis`, `getSdlcRepoScan`, `getSdlcGitHubData`, `getSessions` | Level Up → SDLC | — |
| Achievements/Share/Learning | webview-composed from above + LLM methods | Level Up tabs | — |
| Summary export | `exportSummary` + command | Share, Command Palette | — |

For metric thresholds that are also listed as enums/constants, see `enum-dictionary.md`; for DSL grammar/rules catalog see `rule-dsl-and-rules.md`.
