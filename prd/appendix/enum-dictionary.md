# Appendix — Enum Dictionary, Literal Unions, Constants and Thresholds

> Exhaustively extracted from `src/core/types/*.ts`, `src/core/types.ts`, `src/core/constants.ts`, `src/core/dsl/{types,schema}.ts`, rule/DSL/analyzer modules, `src/webview/*`, `src/core/rules/*.md`, `src/mcp/*`, `package.json`. Values match source exactly; `[TBC]` marks derived/uncertain items.

## 1. Harness Names / Identity

Stored as `Session.harness` literal strings (no enum type).

| Value | Meaning / source |
|---|---|
| `Local Agent` | VS Code stable workspaceStorage (`parser-vscode.ts:harnessFromPath`) |
| `Local Agent (Insiders)` | VS Code Insiders (`Code - Insiders` in path) |
| `Local Agent (Server)` | Remote VS Code Server (`.vscode-server` in path) |
| `Local Agent (Server Insiders)` | Remote VS Code Server Insiders |
| `GitHub Copilot CLI` | Copilot CLI in `~/.copilot/session-state*` (default; `workspace.yaml` `client_name: github/cli` keeps CLI) |
| `GitHub Copilot App` | Copilot App using same `events.jsonl` (detected by `isApp`, typically old CLI logs without `remoteSteerable`) |
| `Xcode` | Copilot Chat for Xcode SQLite |
| `Claude` | Claude Code transcripts (always this harness; launcher kind separate) |
| `Codex` | Codex CLI rollouts |
| `OpenCode` | OpenCode storage/SQLite |

Other harness-name constants:
- `EXTERNAL_HARNESS_NAMES = ['Claude Code', 'Codex CLI', 'OpenCode']` (collection order/labels; not stored on session).
- `EXTERNAL_HARNESS_SET = {'Claude', 'Codex', 'OpenCode'}`.
- Webview `HARNESS_COLORS` keys: `Local Agent`, `Local Agent (Insiders)`, `Xcode`, `GitHub Copilot CLI`, `GitHub Copilot App`, `Claude`, `Codex`, `OpenCode` (no colors defined for Server variants → palette fallback). Short names in analyzers: `GitHub Copilot CLI` → `Copilot CLI`, `GitHub Copilot App` → `Copilot App`.

## 2. Practice Groups

`PracticeGroup` (`types/analytics-types.ts`): `'prompt-quality' | 'session-hygiene' | 'code-review' | 'tool-mastery' | 'context-management'`.

`PRACTICE_GROUPS` display labels:
| Key | Label |
|---|---|
| `prompt-quality` | Prompt Quality |
| `session-hygiene` | Session Hygiene |
| `code-review` | Code Review |
| `tool-mastery` | Tool Mastery |
| `context-management` | Context Management |

Group order used in anti-pattern result sorting: `{prompt-quality:0, session-hygiene:1, code-review:2, tool-mastery:3}`, others 9 (`analyzer-patterns.ts:264`). Weekly score series and the `groupScores` list include only the first four groups (`computeWeeklyScores`, `detectors/scoring.ts`, `analyzer-patterns.ts:274`). `context-management` findings are generated natively by `analyzer-context.ts` and appended to `AntiPatternData.patterns` without a score card (docs describe it as a fifth scored category; code does not score it). Built-in rule counts by group (from `src/core/rules/*.md` frontmatter): prompt-quality 16, tool-mastery 12, session-hygiene 9, code-review 8 = 45 total; zero context-management rule files (`context-engineering-gaps` is prompt-quality; `mcp-tool-bloat` is tool-mastery). Severity distribution: medium 29, low 10, high 6. Scope distribution: requests 30, sessions 13, both 2.

## 3. Severity Levels, Penalty Weights and Scoring

`RuleSeverity = 'high' | 'medium' | 'low'` (`types/rule-types.ts`). Also `AntiPattern.severity` same union.

`SEVERITY_PENALTIES` (`detectors/scoring.ts`):
| Severity | Weight | Meaning |
|---|---|---|
| `high` | 12 | critical issues |
| `medium` | 7 | important issues |
| `low` | 3 | minor issues |

Related scoring formulas/constants:
- Group score = `max(0, round(100 * (1 - penalty / (maxDetectors * 12))))`, where `maxDetectors` = evaluated detector count for group else 8; penalty = sum of `SEVERITY_PENALTIES[p.severity]` over triggered group patterns (`analyzer-patterns.ts:273-286`).
- Weekly per-request use score = `max(0, round(100 - rate*100))`; per-group budgets `(detectorCounts[group] || 8) * 12`.
- Per-request group penalties (`detectors/scoring.ts`): prompt-quality: +1 if `messageLength < 30 && > 0`, +0.5 if no referenced files/variableKinds.file/editedFiles; session-hygiene: cancellation +1, late-night (hour < 5) +0.3, weekend (Sun=0/Sat=6) +0.2 (counts only human turns for time penalties); code-review: +0.5 if AI code and `totalElapsed < 5000`; tool-mastery: +0.3 if no tools and no slash command.
- `RecommendationResult.status`: `'good' | 'needs-improvement' | 'critical'`.
- Webview score thresholds (`shared.ts`): `SCORE_EXCELLENT=80`, `SCORE_GOOD=60`, `SCORE_FAIR=40`; labels `Great/Good/Fair` (anti-patterns variant) and score colors green/yellow/orange/red. `PROGRESS_ALMOST=70`, `PROGRESS_STARTED=30`.
- Context verdict thresholds: `optimalUtilization=50`, `limitedUtilization=80`, adaptive (`ADAPTIVE_CONTEXT_THRESHOLD_MIN_SAMPLES=20`), saturation threshold 60; workspace/session `verdict`: `'optimal' | 'degraded' | 'limited'` (derived from avgUtil/peak/saturation/compactions).
- SDLC score thresholds: `>=70 Excellent` (green), `>=40 Good` (yellow), else `Needs Improvement` (red) (`page-sdlc.ts`).
- Seed/rule score threshold examples: `Sdlc` scoring bonuses listed below.

## 4. Rule Scopes and Rule Engine Vocabulary

| Type | Values | Notes |
|---|---|---|
| `RuleScope` | `'requests' \| 'sessions' \| 'both'` | `types/rule-types.ts` |
| `RuleSource` | `'built-in' \| 'personal' \| 'project'` | precedence low→high; project requires workspace trust + approval |
| `RuleCondition.type` | `'filter-requests' \| 'filter-sessions' \| 'ratio-check' \| 'count-check' \| 'aggregate' \| 'group-by' \| 'regex-match' \| 'field-check' \| 'custom'` | |
| `RuleCondition.op` | `'lt' \| 'gt' \| 'lte' \| 'gte' \| 'eq' \| 'ne' \| 'includes' \| 'not-includes' \| 'matches' \| 'not-matches'` | |
| `RuleCondition.aggregation` | `'count' \| 'sum' \| 'avg' \| 'max' \| 'min' \| 'ratio' \| 'unique-count'` | |
| `RuleCondition.logic` | `'and' \| 'or'` | |
| Rule `tests[].expect` | `'triggered' \| 'clean'` | |
| `DetectorEmission` | `{count,total,ratio,examples,extra,dynamicSeverity?,matchedRows?}` | Detectors emit metrics; rule engine decides trigger |
| `ThresholdPatchFailure` | `'no-thresholds' \| 'unknown-key' \| 'not-a-number' \| 'invalid-value'` | `core/rule-thresholds.ts` |
| Trust layer/kind | `TrustLayer = 'personal' \| 'project'`; `TrustKind = 'rule' \| 'metric'` | `core/rule-trust.ts` |
| `RuleFailure` | `{ruleId, ruleName, group, error}` | broken rule is neither triggered nor clean |
| `AggregationType` (DSL) | `'count' \| 'ratio' \| 'sum' \| 'avg' \| 'min' \| 'max' \| 'unique' \| 'percentile'` | `dsl/types.ts` |
| `TokenType` (DSL enum) | NUMBER, STRING, BOOLEAN, IDENTIFIER, LT, GT, LTE, GTE, EQ, NEQ, AND, OR, NOT, PLUS, MINUS, STAR, SLASH, LPAREN, RPAREN, LBRACKET, RBRACKET, DOT, COMMA, PIPE, COLON, EOF | |
| `ASTNode.type` | `number,string,boolean,identifier,field_access,binary,unary,call,pipe,array` | |
| Rule markdown frontmatter fields | `id, name, group, severity, scope, version, tags, thresholds`, `extends`, `requiresIdeContext`? (+ body sections description/whenTriggered/howToImprove/examples) | `rule-form-markdown.ts` |
| Built-in rule files | 46 files in `src/core/rules/*.md` (`abandon-sessions` … `yolo-mode`) | `AGENTS.md` says 45+ |
| Rule request row | `RuleRequestRow = SessionRequest & { harness: string; humanTurn: boolean }` | `rule-rows.ts` |
| Rule save location | personal `~/.ai-engineer-coach/rules`, project `<workspaceRoot>/.ai-engineer-coach/rules`, metrics in matching `metrics/` dirs; `RULES_DIR_NAME = '.ai-engineer-coach/rules'` | `rule-loader.ts` |
| Rule list for DSL | `FIELD_SCHEMA` fields (request + session) incl. `humanTurn` request flag; `METRIC_PRIMITIVES` (10 built-ins: cancel_rate, avg_message_length, avg_response_time, unique_models, files_per_request, session_length, tool_usage_rate, agent_mode_rate, code_output_rate, custom_instructions_rate); `FUNCTION_CATALOG` (38 functions) | `dsl/schema.ts` |
| DSL `FUNCTION_CATALOG` categories | `'string' \| 'math' \| 'date' \| 'array' \| 'object' \| 'utility'` | |

## 5. Non-Human Turn Kinds (`NonHumanKind`)

`NON_HUMAN_KINDS` order (`human-turns.ts`): `agent`, `relayed`, `subagent`, `skill`, `system`, `autopilot`, `meta`, `compaction`, `output`.

| Value | Meaning (comment in `session-types.ts:137-149`) | Emitted by |
|---|---|---|
| `agent` | sent by another agent (Copilot CLI/App `source: agent-*`) | `cliNonHumanKind` |
| `relayed` | relayed from another session (relay wrapper / sender ID header; VS Code delegation; Claude `origin.kind: peer`) | CLI, App, VS Code, Claude |
| `subagent` | prompt parent agent gave a subagent (Claude sidechain/subagents file; Codex/OpenCode child sessions) | Claude; Codex (`codexSessionNonHumanKind` for `source` subagent/internal); OpenCode (`markOpenCodeTurns`: all turns of a session with `parentID` are `subagent` unless the parts classify compaction/system) |
| `skill` | skill context delivered as a message (CLI/App) | CLI/App `source: skill-*` |
| `system` | harness-sent notifications, scheduled tasks, synthetic messages | CLI/App, Claude, VS Code, OpenCode |
| `autopilot` | autopilot continuation (CLI/App `source: autopilot` or `system`+`isAutopilotContinuation`) | CLI/App |
| `meta` | harness-written line (Claude local-command caveat, skill body, only system-reminders) | Claude |
| `compaction` | compaction summary or automatic compaction request | Claude `isCompactSummary`; OpenCode compaction part `auto: true` |
| `output` | command output logged as user line (Claude `!`/local commands) | Claude |

Rules: `isHumanTurn(req) = req.nonHumanKind == null`; `markNonHuman` also sets `curiosity = {kind:'excluded'}`. `TurnSender` in Timeline (`timeline-types.ts`) maps to 5 values: `'you' | 'agent' | 'autopilot' | 'compaction' | 'other'`. Timeline counts turnBasis by kind.

## 6. Work Types (Session/Request Classification)

`WorkType = 'feature' | 'bug fix' | 'refactor' | 'code review' | 'docs' | 'test' | 'style' | 'config' | 'other'` (`WORK_TYPES` in same order).

`WORK_TYPE_COLORS`:
| WorkType | Color |
|---|---|
| feature | `#58a6ff` |
| bug fix | `#f85149` |
| refactor | `#d29922` |
| code review | `#da7756` |
| docs | `#3fb950` |
| test | `#bc8cff` |
| style | `#f778ba` |
| config | `#79c0ff` |
| other | `#8b949e` |

Classification priority (`helpers.ts` WORK_PATTERNS, first regex match wins): bug fix → refactor → code review → test → docs → style → config → feature → other. Final prompt summary overwrites `workType` with the same classifier output unless supplied. (SDLC page re-declares an identical classifier for session first messages.)
Note: `FIELD_SCHEMA` description says "feature, bugfix, refactor, etc." but actual value is `bug fix` (with space).

## 7. Context Categories, Composition Sources, Context Management

- `ContextCategory`: `'systemInstructions' | 'toolDefinitions' | 'messages' | 'toolResults' | 'files' | 'conversation' | 'other'` (`session-types.ts:70-77`). Canonical order used by composition analyzer: `CONTEXT_CATEGORIES` (exports) = same order presumably; `other` holds unrecognized/unattributed tokens.
- `CompositionSource`: `'vscode' | 'copilot-cli'`.
- `PromptComposition`: `{source, shares: Partial<Record<ContextCategory, number>> (percent), promptTokens, calls?, toolDefinitionTokens?, availableTools?}`.
- `CompositionBreakdown.weighting`: `'tokens' | 'requests'`.
- `CompositionTrendSeries.weighting`: same or null.
- `CompactionEvent.mode`: `'full' | 'simple'`. `CompactionEvent.trigger` free string (`threshold` = automatic in CLI; `auto`/`manual` in normalized fields); `TimelineCompaction.trigger`: `'automatic' | 'manual' | 'other' | null`.
- `SessionTimelineEvent.type`: `'compaction' | 'todo-add' | 'todo-progress' | 'todo-complete'`; `status?`: `'in-progress' | 'completed'`.
- `ContextWindowSource`: `'reported' | 'estimated'`; workspace/session detail `windowSource`: `ContextWindowSource | 'mixed'`.
- `SessionRangeMatch`: `'lastActivity' | 'requests'`.
- `ContextReviewCategory`: `'clarity' | 'specificity' | 'structure' | 'completeness' | 'staleness' | 'redundancy' | 'actionability'`.
- `ContextReviewFinding.severity`: `'good' | 'warning' | 'critical'`; `ContextReviewResult.overallGrade`: `'A' | 'B' | 'C' | 'D' | 'F'`.
- `ConfigFileInfo.kind`: `'instruction' | 'prompt' | 'agent' | 'skill' | 'hook-config' | 'claude-md' | 'other'`; `sizeVerdict`: `'compact' | 'moderate' | 'oversized'`; `markdownIssues: string[]`.
- `HookCoverageInfo`: booleans `hasPreToolUse`, `hasPostToolUse`, `hasSessionStart`, `hasPermissionRequest`; `totalHooks`, `hookEvents[]`.
- `ConfigHealthData` includes `agenticReadiness: AgenticReadinessScore`, `contextProvisionByHarness`, `contextAntiPatterns`.
- `AgenticReadinessSignal`: `{id,label,present,weight,detail}`.

## 8. Curiosity Signals, Activities, Inquiry Sources, Tiers, Levels

- `CuriositySignal` union: `{kind:'excluded';excerpts}` | `{kind:'unscanned';excerpts}` | `{kind:'analyzed'; features:{question:{count,excerpts}}, repeatedQuestions:string[]}`.
- `CuriosityActivity`: `'direct' | 'web' | 'repository' | 'action'`.
- `UnclassifiedReason`: `'noQuestion' | 'noAnswer' | 'unknownTool' | 'clarification' | 'canceled'`.
- `InvestigationSource`: `'web' | 'repository' | 'delegated'`.
- `CuriosityTier`: `'balanced' | 'needs-review' | 'strongly-skewed' | 'insufficient'`; `CURIOSITY_TIER_LABELS`: Balanced / Needs review / Strongly skewed / More evidence needed.
- `CuriosityBalance.status` and `workStatus`/`investigationStatus`: `'insufficient' | 'clear' | 'flagged'`.
- `CuriosityBalance.warnings[].id`: `'little-inquiry' | 'little-execution' | 'build-heavy' | 'inquiry-heavy' | 'investigation-concentrated'`.
- `CuriosityFilter`: `DateFilter & { language?: string }`.
- `CuriositySession.context`: `{kind:'web'|'repository';label:string;turns:number}[]`.
- Tool capability classes (`curiosity-activity.ts`): `'repository' | 'web' | 'write' | 'command' | 'neutral' | 'clarification' | 'unknown'`; classes map tool IDs:
  - READ_TOOLS: view, read, read_file, readfile, copilot_readfile, show_file, rg, grep, glob, ls, find, list_dir, list_directory, file_search, grep_search, semantic_search, codebase, get_errors, search_workspace_symbols, lexical_code_search.
  - WEB_TOOLS: web_search, web_fetch, websearch, webfetch, fetch_webpage, search_web, microsoft_docs_search, microsoft_docs_fetch, microsoft_code_sample_search.
  - WRITE_TOOLS: edit, create, write, edit_file, write_file, create_file, overwrite, multiedit, multiedittool, multi_edit, replace_string_in_file, insert_edit_into_file, apply_patch, apply_diff, patch.
  - COMMAND_TOOLS: bash, terminal, shell, shell_command, exec, exec_command, execute_command, run_command, run_in_terminal, run_terminal_command, execute, read_bash, read_process, get_terminal_output, stop_bash, powershell, read_powershell, stop_powershell.
  - NEUTRAL_TOOLS: report_intent, skill, manage_todo_list, todowrite, todoread, rename_session, list_bash, list_powershell, task_complete.
  - CLARIFICATION_TOOLS: ask_user, askuserquestion, vscode_askquestions.
  - INVESTIGATION_TOOLS: task, agent, spawn_agent (role from `agent_type`/`subagent_type`: `research` | `explore`).
  - Tool names normalized to lowercase after last `.`.
  - `recordedWebDomains`: hostnames only from URL args (`url`, `uri`, `urls[]`) of web tools, lowercased, trailing dot stripped, only `https?://`.
  - `recordedToolFiles`: args keys `path`, `file_path`, `filePath`, `filename`, `uri`, `paths[]`; `apply_patch` lines `*** Add|Update|Delete File:` / `*** Move to:`.
- `CURIOSITY_BALANCE_THRESHOLDS`: `minTurns=50`, `minDays=7`, `minCoverage=0.7`, `lowInquiry=0.05`, `highInquiry=0.95`, `suggestedLowInquiry=0.1`, `suggestedHighInquiry=0.5`, `minInquiries=20`, `maxInvestigationShare=0.8`, `strongInvestigationShare=0.95`.
- Curiosity detector limits (`curiosity.ts`): unscanned if text > 256,000 chars; quick-analyze (no questions) if clean ≤32,000 chars and `mayBeQuestion` false and maxSentencePieces ≤256; otherwise unscanned if >256 sentences or any sentence >32,000 chars; excerpts max 3, each 240 chars; repeatedQuestions max 3 only when clean length ≤500; excerpt count etc. in `CuriosityData.sessionCounts` and `coverage` include `human, classified, excluded, unscanned, unclassified, duplicates, withoutLanguage, legacyAnswers, reasons`. Session counts `{human, inquiry, action, mixed}`. Languages limited list `SOURCE_LANGUAGES` (TypeScript, JavaScript, Python, Java, C#, Go, Rust, Ruby, PHP, Swift, Kotlin, Scala, C, C++, HTML, CSS, SQL, Shell, PowerShell, Terraform, Bicep, R, Lua, Dart, Vue, Svelte); React mapped to JavaScript. `keepRecent` limits: `keepSession` keeps max 8 samples per group; prompt preview 80 chars; session name 80 chars; context labels max 2 per kind.
- Curiosity balance `suggestedLowInquiry=0.1`/`suggestedHighInquiry=0.5`; warnings mapping.

## 9. Context Management Verdicts and Token Types

- `ContextManagementData` fields; `ContextVerdictThresholds {optimalUtilization, limitedUtilization, adaptive, sampleSize}`.
- Context score composition (`analyzer-context.ts:366+`): base score 100 at avgUtil ≤ optimal; interpolation between optimal/limited; penalty for compactions full vs simple; `verdictCompactions` excludes user-started manual compactions (`countsAgainstVerdict`); adaptive thresholds round/clamp, limited = optimal + 10.
- `ContextWindowSource`: `'reported' | 'estimated'`; TurnContextUsage `{lastPromptTokens, peakPromptTokens, contextLimit: number|null, calls}`.
- `SUBAGENT_TYPES`: `explore`, `task`, `general-purpose`, `code-review`, `security-review`, `research`, `rubber-duck`, `custom`, `unknown` (`SubagentType`).
- `SubagentRun` `mode`: `'sync' | 'background' | null`.
- `TokenTypesSource`: `'copilot-cli' | 'codex' | 'claude' | 'opencode'`; `SOURCE_ORDER` in analyzer-token-types same.
- `TokenTypeKey`: `'reasoning' | 'compaction' | 'subagents' | 'truncation' | 'latency'`.
- `TokenTypeAvailability`: `'reported' | 'not-reported' | 'not-comparable'` (not-comparable = harness logs but meaning differs by provider).
- `ReasoningByEffort.stream`: `'main' | 'subagent'`; `effort`: `'max' | 'high' | 'medium' | 'low' | 'unknown'`.
- `TokenTypesReasoning.basis`: `'calls' | 'session-totals'`.
- Token-type fields: reasoning share (outputTokens, reasoningTokens, sharePct), byEffort, compaction (count, automatic, manual, failed, avgTokensBefore/After, yieldPct, withUsage, inputTokens, outputTokens, shareOfMainInputPct, modelTimeMs), subagents (runs, totalTokens, byType, shareOfAllTokensPct), truncation (`calls`, `truncatedCalls`, `filteredCalls` — each `null` when no call logged), latency by model (calls, ttftP50/P90, durationP50/P90 in ms). Limits: `MAX_LATENCY_SAMPLES = 128`, `MAX_TIMELINE_BUCKETS = 120`, `MAX_TIMELINE_COMPACTIONS = 100` (context timeline), `MAX_TURN_COMPACTIONS = 20`, `MAX_TURN_SUBAGENT_RUNS = 50`.
- `SessionTokenTypes`: reasoningPct, effort, subagentRuns, subagentTokens, subagentTypes (max 4), compactionCalls, compactionTokens, compactionTimeMs, truncatedCalls, calls, ttftMedianMs.
- `TurnContextUsage.contextLimit`: `null` for Claude/OpenCode (not reported), present for Copilot CLI/App and Codex.
- `CliFinishReason` (`call-outputs.ts`): `'stop' | 'tool_calls' | 'length' | 'content_filter' | 'other'`.

## 10. Prompt Cache Types

- `CacheStream`: `'main' | 'subagent' | 'compaction'`.
- `CacheBreakCause`: `'compaction' | 'model-switch' | 'ttl-expired' | 'reasoning-effort' | 'tools-changed' | 'system-prompt' | 'mode-change' | 'resume'`.
  - **Detection priority** (`CACHE_CAUSE_PRIORITY` in `prompt-cache-cli.ts`): `compaction`, `model-switch`, `ttl-expired`, `reasoning-effort`, `tools-changed`, `system-prompt`, `mode-change`, `resume` (most explanatory first; `causes` array = logged causes in this priority then inferred ones in this priority; `inferred` repeats checkpoint-only ones).
  - **Confidence**: `CacheBreakConfidence = 'logged' | 'checkpoint' | 'unattributed'` — `logged`: per-call field/event shows cause; `checkpoint`: change between usage checkpoints; `unattributed`: none logged. Priority `logged` if any logged, else `checkpoint` if any inferred, else `unattributed`.
  - Break detection thresholds (`constants.ts`): a main-agent call breaks cache when previous prompt ≥ `CACHE_BREAK_MIN_PREFIX = 20_000` tokens and lost tokens ≥ `max(CACHE_BREAK_MIN_LOST = 10_000, CACHE_BREAK_MIN_LOST_SHARE = 0.3 × previous prompt)`. Listed breaks capped `CACHE_MAX_BREAKS_PER_SESSION = 100`; the rest counted on request rows only. Cache tips thresholds: `CACHE_TIP_MIN_MAIN_CALLS = 50`, `CACHE_TIP_MIN_BREAKS = 3`, `CACHE_TIP_MIN_REBUILT_PCT = 10`. `MAX_SEGMENTS = 6`, segment name pattern `^[A-Za-z0-9_.:-]{1,64}$`. System-prompt segments treated as "yours": `custom_instructions`, `memory`.
- `CacheCauseKey`: `'ttl-user' | 'ttl-agent' | 'ttl-unknown' | 'resume' | 'model-switch' | 'model-auto' | 'reasoning-effort' | 'tools-changed' | 'instructions-changed' | 'system-prompt' | 'compaction' | 'mode-change' | 'unattributed'`.
- `CacheControl`: `'you' | 'partly' | 'harness' | 'unknown'`.
  - `CONTROL` map (`prompt-cache-causes.ts`): ttl-user=you; ttl-agent=partly; ttl-unknown=unknown; resume=you; model-switch=you; model-auto=harness; reasoning-effort=you; tools-changed=partly; instructions-changed=you; system-prompt=harness; compaction=harness; mode-change=you; unattributed=unknown.
- `CacheReporting`: `'per-call' | 'per-session' | 'none'`.
- `CacheMissOrigin`: `'growth' | 'cold-start' | 'rebuilt' | 'subagents' | 'compaction'`. Exported names: growth → `new-context-and-minor-misses`; others same.
- `CacheBreak.initiator`: `'user' | 'agent' | null`; `autoModel?: boolean`; `compactionTrigger`: `'auto' | 'manual'`.
- `IDLE_BUCKETS` labels: `≤2×`, `2–6×`, `6–24×`, `>24×` (idleSeconds / ttlSeconds). Top entries: ttlByModel up to 8; segments up to 6; alsoSeen up to 4; `MAX_MODELS=12`, `MAX_WORKSPACES=10`, `MAX_TOP_SESSIONS=10`, `MAX_WORKSPACE_SESSIONS=20` (analyzer-prompt-cache).
- `EffortReasoning.effort`: `'max' | 'high' | 'medium' | 'low' | 'unknown'`.
- `CacheBreakDetail extends CacheBreak` with `{key: CacheCauseKey, control: CacheControl}`.
- Webview labels (`prompt-cache-labels.ts`): `TOKEN_META` keys cacheRead/cacheWrite/uncached; `CAUSE_META` labels for each `CacheCauseKey`; `CAUSE_NAMES` for each `CacheBreakCause`; `CONTROL_META`; `ORIGIN_META`; `GUIDE_URL = https://docs.github.com/en/copilot/tutorials/optimize-ai-usage#4-preserve-the-cache`; percent formatting: one decimal below 10%, minus sign `−` for negative; duration formatting s/min/h/d.
- `SessionTimelineData.unit`: `'calls' | 'requests'`; `CallTimelineBucket` fields (firstCall,lastCall,firstRequest,lastRequest,startTs,endTs,cacheCalls,cacheRead,cacheWrite,uncached,peakPrompt?,contextLimit?,output?,reasoning?,reasoningCalls?,truncatedCalls?).
- `CacheReturnsWithoutData` and `CacheAttribution` labels; `CacheSessionSummary.sparkline` up to 24 equal slices.

## 11. Status Values

| Enum / union | Values | Meaning |
|---|---|---|
| `GitHubAppDataSnapshot<T>.status` | `'absent' \| 'unavailable' \| 'ready'` | `absent`: data.db missing; `unavailable`: session-store.db missing or query failed; `ready`: metrics present |
| `AiCreditData` per-request `topRequests[].status` / RequestBilling.status | `'complete' \| 'partial' \| 'pending' \| 'no-data' \| 'missing'` | complete: native input+output or session-aggregated; partial: output-only; pending: unfinalized/aborted; no-data: structurally untracked; missing: genuinely missing |
| `topRequests[].aggregationKind` | `'exact' \| 'session-aggregated'` | per-request native vs CLI session totals |
| `SessionRequest.endState` | `'pending' \| 'errored' \| 'no-data'` | pending (unfinalized), errored (canceled/network/length), no-data (finalized but harness recorded none); excluded from missing% denominator |
| `SessionRequest.answerEvidence` | `'final' \| 'legacy' \| 'missing'` | final = explicit finalization; legacy = non-empty response heuristics; missing |
| `SessionEndReason` / TokenCoverageSession.endReason | `'shutdown' \| 'active' \| 'aborted' \| 'unknown'` | token-coverage disposition |
| `TokenCoverageHarness.source` / Session `.source` | `'per-request' \| 'session-aggregated' \| 'mixed' \| 'none'` | how tokens are sourced |
| `BurndownData.status` | `'on-track' \| 'warning' \| 'over-budget'` | legacy burndown status (threshold around budget projection) |
| `AiCreditBurndownData.status` | `'on-track' \| 'warning' \| 'will-exceed' \| 'no-data' \| 'pending-only'` | no-data: no requests or 100% untracked; pending-only: all in-flight |
| `SessionRequest.investigationDelegations[]` | `'research' \| 'explore'` | role from structured tool args |
| `SessionRequest.endState` related `getTurnEndState` (CLI) | `'errored' \| 'pending' \| undefined` | |
| `TodoItem.status` / `todoSnapshot` | `'not-started' \| 'in-progress' \| 'completed'` | |
| `UserWait.kind` | `'question' \| 'relay' \| 'permission'` | |
| `UserWaitText.tool` | free string (`shell`, `write`, `read`, `url`, `mcp`, …) | |
| `TimelineTurnWait.k` | `'question' \| 'relay' \| 'permission'` | |
| `TimelineLinkKind` | `'create' \| 'relay' \| 'harness'` | how child parent was found |
| `TimelineSessionRecord.forkSource` | `'loaded' \| 'missing' \| 'ambiguous'` | Claude/Codex fork source presence |
| `FamilyVerdict` | `'alone' \| 'needed'` | `needed` if any child got user input; `alone` otherwise |
| `TimelineView` | `'day' \| 'week' \| 'range' \| 'families'` | hash `#view=...` |
| `TurnSender` | `'you' \| 'agent' \| 'autopilot' \| 'compaction' \| 'other'` | Timeline turn kind |
| `LoadItemKind` / `LoadItemStatus` | `'workspace' \| 'cli-session'`; `'reading' \| 'parsed' \| 'slow' \| 'skipped'` | `slow` if > SLOW_ITEM_MS 2000 |
| `SessionSource.kind` | `'vscode-session-file' \| 'cli-events' \| 'claude-jsonl' \| 'codex-jsonl' \| 'opencode-storage' \| 'opencode-db' \| 'xcode-db'` | |
| `HostCapabilities.host` | `'vscode' \| 'canvas'` | `llm: boolean` |
| `RulePreviewStats.evaluationError` | string optional | failed evaluation |
| `WorkLifeBalance` burnout risk | `'low' \| 'medium' \| 'high'` | SustainablePaceData.burnoutRisk |
| `SustainablePaceData.weekendTrending / lateNightTrending` | `'stable' \| 'increasing' \| 'decreasing'` | |
| `ContextReviewFinding.severity` | `'good' \| 'warning' \| 'critical'` | |
| `ImageQualityFlag.kind` | `'too-many-per-turn' \| 'image-without-context'`; `severity`: `'info' \| 'warn'` | `analyzer-images.ts` |
| `TriageVerdict` | `'strong' \| 'maybe' \| 'skip'` | Skill triage |
| `CatalogItemKind` | `'skill' \| 'agent' \| 'instruction' \| 'hook'` | |
| `Rule trust flow` | pending → review → approve → reload (edits revoke) | docs/trust |
| `GitHubAppDatabaseAccess` statuses | see snapshot; `parseSqliteJsonRows` throws on malformed | |
| `SessionRequest.reasoningEffort` | `'max' \| 'high' \| 'medium' \| 'low' \| null` | canonical |
| `CompactionEvent.outcome` | string (logged, e.g. success/failed) | |
| `GitHubAppIssueCreditsSnapshot` / `GitHubAppSnapshot` | aliases of `GitHubAppDataSnapshot<...>` | |

## 12. Date Filter / Ranges / Time

- `DateFilter`: `{fromDate?: string; toDate?: string; workspaceId?: string; harness?: string}` (strings ISO `YYYY-MM-DD`, validated loosely by `validateDateFilter` — only type-checked, not format-checked at RPC boundary; analyzers parse). Also accepts `workspace` alias for `workspaceId` at RPC (`panel-rpc.ts:126-134`).
- `CuriosityFilter extends DateFilter { language?: string }`.
- Timeline range limits (`timeline-range.ts`): `MAX_RANGE_DAYS = 92`; `QuickRange = 'last7' | 'last30' | 'month'`; Timeline link hash `#view=day|week|range|families`; `SessionRangeMatch` (`lastActivity` default | `requests`); Timeline dataset `from`/`to` local midnight bounds.
- Time constants (`timeline-model.ts`): `WAIT_MIN_MS = 2 * 60_000` (2 min), `WAIT_MAX_MS = 120 * 60_000` (120 min), `LONG_WAIT_MS = 30 * 60_000` (30 min), `WIDE_FAN_OUT = 8` (children), `MAX_TEXT_SCOPE_TURNS = 50_000`; text truncation `MAX_TEXT = 4000`; `NO_REPOSITORY = 'no repository'`; `PERSONAL_REPOSITORY = 'personal repository'`.
- TZ helpers `toDateStr` local date, ISO week `YYYY-Www`; `fillDayRange/fillWeekRange/fillMonthRange`.
- `DATE_BEFORE_TRACKING = '2026-05-06'` in `whats-new.ts` (changelog tracking cutoff).
- Token data availability cutoff `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'`.
- `WorkerTelemetry` CPU sample window 500 ms; `FAST_LOAD_MS = 400`, `READY_HOLD_MS = 600`; ETA defaults `windowMs 15000`, `minDataMs 3000`.
- RPC/webview timeouts (`shared.ts`): `RPC_TIMEOUT_MS = 120_000`, `RPC_LLM_TIMEOUT_MS = 300_000` for `generateRule`, `explainOccurrence`, `generateSkillContent`; `COPILOT_REQUEST_BUDGET_MS = 120_000`; capability probe timeout `3000 ms`.

## 13. Feature Flags and Environment Variables

| Name | Value / values | Meaning |
|---|---|---|
| `FF_TOKEN_REPORTING_ENABLED` | `false` (`constants.ts:148`) | Gates `getConsumption`, `getBurndown`, `getAiCredits`, `getAiCreditBurndown`, `getTokenCoverage` RPCs (return `{error:'Token reporting is temporarily disabled'}`); hides Burndown nav and redirects page to dashboard |
| `AEC_PARSE_SHARDS` | integer ≥0, capped 16; empty/default → auto | 0 disables sharding; explicit count controls shard processes |
| `SHOW_RELEASE_NOTES_AFTER_UPDATE` config | `aiEngineerCoach.showReleaseNotesAfterUpdate` boolean default `true`, scope application | VS Code configuration |
| `WORKSPACE TRUST` capability | `untrustedWorkspaces.supported: "limited"` | Project rules/metrics `.ai-engineer-coach/` not loaded untrusted; built-in+personal still work |
| Env vars read | `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `COPILOT_HOME`, `GH_CONFIG_DIR`, `AEC_PARSE_SHARDS` | Per-user data roots/sharding |

## 14. Configuration Keys (VS Code + webview/globalState)

- VS Code `contributes.configuration.properties`: `aiEngineerCoach.showReleaseNotesAfterUpdate` (boolean, default `true`, scope `application`) — the only declared setting.
- `globalState` keys:
  - `modelBudgets` (`DashboardPanel.BUDGET_STATE_KEY`) — `Record<string, number>` saved by `saveModelBudgets`/loaded by `loadModelBudgets`.
  - Rule trust approval map (`STORAGE_KEY = 'aiEngineerCoach.ruleTrust.v1'` in `rule-trust.ts`; entries keyed by canonical absolute path → `{hash, approvedAt}`).
- Webview persistence: `vscode.setState/getState` (localStorage in canvas with key `ai-engineer-coach-canvas-state`), used for achievement state and other UI state.
- `whats-new-vscode.ts` reads `vscode.workspace.getConfiguration('aiEngineerCoach')` setting `showReleaseNotesAfterUpdate` (`SHOW_AFTER_UPDATE_SETTING`); default true. `LAST_SEEN_CHANGES_KEY = 'aiEngineerCoach.lastSeenChangesDate'` in globalState.
- Canvas inputSchema `page` enum: `'dashboard' | 'curiosity'` (`.apm/extensions/ai-engineer-coach/extension.mjs`).
- `ChatParticipant` id `aiEngineerCoach.aicoach`, name `aicoach`; slash commands `summary`, `improve`, `compare`, `flow`; `MAX_TOOL_ROUNDS = 8`, `MAX_HISTORY_CHARS = 12_000`.
- Built-in command IDs: `aiEngineerCoach.open`, `.reload`, `.exportSummary`, `.reviewLocalRules`, `.showReleaseNotes`, `.showOutput` (internal; not in package.json contributes.commands but registered in extension.ts); sidebar button commands subset `aiEngineerCoach.open`, `.reload`, `.showReleaseNotes`; activation events include `onCommand:` for open/reload/exportSummary/reviewLocalRules/showReleaseNotes and `onView:aiEngineerCoach.welcome`.

## 15. Model Multipliers, Token Rates, SKU Budgets, Credits

### 15.1 `MODEL_MULTIPLIERS` (premium request cost; PRU per request)
| Model | Multiplier |
|---|---|
| gpt-4.1, gpt-4.1-mini, gpt-4.1-nano, gpt-5-mini | 0 |
| gpt-5.1, gpt-5.1-codex, gpt-5.1-codex-max, gpt-5.2, gpt-5.2-codex, gpt-5.3-codex, gpt-5.4 | 1 |
| gpt-5.1-codex-mini, gpt-5.4-mini | 0.33 |
| o1, o1-mini, o1-preview, o3, o3-mini, o4-mini | 1 |
| claude-3.5-sonnet, claude-3.7-sonnet, claude-sonnet-4, claude-sonnet-4.5, claude-sonnet-4.6, claude-4, claude-opus-4, claude-opus-41 | 1 |
| claude-opus-4.5, claude-opus-4.6, claude-opus-4.6-1m | 3 |
| claude-opus-4.6-fast | 30 |
| claude-opus-4.7 | 7.5 |
| claude-haiku-4.5 | 0.33 |
| gemini-2.0-flash | 0.25 |
| gemini-2.5-pro, gemini-3-pro, gemini-3.1-pro | 1 |
| gemini-3-flash | 0.33 |
| grok-code-fast-1 | 0.25 |
| raptor-mini | 0 |
| goldeneye, auto, custom-model | 1 |
| copilot-internal | 0 |
- Lookup: exact normalized key, else first key that is a prefix of normalized model id, else `1`.
- `LOC_COST_2010 = 20` (legacy per-LoC cost estimate `totalAiLoc * 20`).

### 15.2 `MODEL_TOKEN_RATES` — USD per 1M tokens (`input`, `cached`, `output`, optional `cacheWrite`; default write = input)
| Model | input | cached | output | cacheWrite |
|---|---|---|---|---|
| gpt-4.1 | 2.00 | 0.50 | 8.00 | — |
| gpt-4.1-mini | 0.25 | 0.025 | 2.00 | — |
| gpt-4.1-nano | 0.20 | 0.02 | 1.25 | — |
| gpt-5-mini | 0.25 | 0.025 | 2.00 | — |
| gpt-5.1 | 1.75 | 0.175 | 14.00 | — |
| gpt-5.1-codex | 1.75 | 0.175 | 14.00 | — |
| gpt-5.1-codex-mini | 0.25 | 0.025 | 2.00 | — |
| gpt-5.1-codex-max | 1.75 | 0.175 | 14.00 | — |
| gpt-5.2 | 1.75 | 0.175 | 14.00 | — |
| gpt-5.2-codex | 1.75 | 0.175 | 14.00 | — |
| gpt-5.3-codex | 1.75 | 0.175 | 14.00 | — |
| gpt-5.4 | 2.50 | 0.25 | 15.00 | — |
| gpt-5.4-mini | 0.75 | 0.075 | 4.50 | — |
| gpt-5.4-nano | 0.20 | 0.02 | 1.25 | — |
| gpt-5.5 | 5.00 | 0.50 | 30.00 | — |
| claude-haiku-4.5 | 1.00 | 0.10 | 5.00 | 1.25 |
| claude-3.5-sonnet, claude-3.7-sonnet, claude-sonnet-4, claude-sonnet-4.5, claude-sonnet-4.6 | 3.00 | 0.30 | 15.00 | 3.75 |
| claude-opus-4.5, claude-opus-4.6, claude-opus-4.7 | 5.00 | 0.50 | 25.00 | 6.25 |
| gemini-2.0-flash | 0.50 | 0.05 | 3.00 | — |
| gemini-2.5-pro | 1.25 | 0.125 | 10.00 | — |
| gemini-3-flash | 0.50 | 0.05 | 3.00 | — |
| gemini-3-pro, gemini-3.1-pro | 2.00 | 0.20 | 12.00 | — |
| grok-code-fast-1 | 0.20 | 0.02 | 1.50 | — |
| raptor-mini | 0.25 | 0.025 | 2.00 | — |
| goldeneye | 1.25 | 0.125 | 10.00 | — |
- Missing rate fallback: `modelMultiplier(model)` (documented as rough proxy; mixes credit and multiplier units). 1 AI Credit = $0.01 USD; credits = USD × 100. `NANO_AIU_PER_AI_CREDIT = 1_000_000_000`.

### 15.3 SKU budgets
| Map | pro | pro-plus | business | enterprise |
|---|---|---|---|---|
| `SKU_BUDGETS` (legacy premium-request/burndown budget, fallback 300) | 300 | 1500 | 300 | 1000 |
| `SKU_AI_CREDITS` (AI credit budget per SKU) | 1000 | 3900 | 1900 | 3900 |

`BurndownConfig`: `{sku, customBudget?, modelBudgets?, month?}`; `validateBurndownConfig` defaults `sku:'pro'`, ignores non-positive model budgets. `BurndownConfig` used by gated `getBurndown`/`getAiCreditBurndown`.

## 16. Numeric Thresholds (name / value / purpose)

### constants.ts (exact)
| Constant | Value | Purpose |
|---|---|---|
| `LONG_SESSION_REQS` | 30 | legacy session-length threshold |
| `REVIEW_GAP_THRESHOLD_MS` | 30000 | 30s gap after AI code = likely reviewed |
| `VIBE_CODE_MIN_LOC` | 100 | min AI LoC per session to flag vibe coding |
| `VIBE_CODE_MAX_USER_PROMPTS` | 5 | max user prompts in vibe-coded session |
| `VIBE_CODE_MIN_SESSIONS` | 3 | min sessions to flag |
| `CONTEXT_AUDIT_MIN_REQS` | 30 | min requests for context audit |
| `PROMPT_MATURITY_SAMPLE_SIZE` | 50 | prompts sampled for maturity grading |
| `LATE_NIGHT_START` / `LATE_NIGHT_END` | 22 / 5 | late-night window (10 PM–5 AM) |
| `BURNOUT_STREAK_DAYS` | 14 | consecutive days threshold |
| `BURNOUT_LATE_NIGHT_RATE` | 0.15 | late-night ratio threshold |
| `BURNOUT_WEEKEND_RATE` | 0.25 | weekend ratio threshold |
| `LOW_CONSTRAINT_MIN_REQS` | 30 | min requests to flag low constraint usage |
| `LOW_CONSTRAINT_RATE` | 0.08 | <8% prompts with constraints flagged |
| `LOW_MARKDOWN_RATIO` | 0.05 | <5% markdown LoC → likely no spec-driven |
| `LOW_MARKDOWN_MIN_LOC` | 100 | min total AI LoC in workspace |
| `LOW_MARKDOWN_MIN_WORKSPACES` | 1 | min workspaces with low markdown |
| `OVERSIZED_INSTRUCTION_LINES` | 500 | instruction file too large |
| `COPILOT_INSTRUCTION_MAX_CHARS` | 4000 | Copilot code-review truncation limit |
| `CLAUDE_MD_RECOMMENDED_LINES` | 200 | CLAUDE.md recommended max lines |
| `FLOW_RAPID_FOLLOWUP_SEC` | 30 | rapid follow-up (≤30 s) |
| `FLOW_SESSION_MIN_REQS` | 3 | min requests for session to count |
| `FLOW_BLOCK_GAP_MIN` | 15 | gap >15 min = new work block |
| `FLOW_DEEP_SCORE` | 70 | ≥70 deep flow |
| `FLOW_MODERATE_SCORE` | 45 | 45–69 moderate |
| `FLOW_SHALLOW_SCORE` | 25 | 25–44 shallow, <25 fragmented |
| `FLOW_LOW_SCORE_RATE` | 0.6 | >60% fragmented days → anti-pattern |
| `FLOW_MIN_DAYS` | 5 | min activity days to flag |
| `CONTEXT_WINDOW_DEFAULT` | 128000 | default assumed context window tokens |
| `CONTEXT_OPTIMAL_UTILIZATION` | 50 | ≤50% avg = optimal |
| `CONTEXT_LIMITED_UTILIZATION` | 80 | >80% avg = limited |
| `CONTEXT_SATURATION_THRESHOLD` | 60 | requests ≥60% utilization saturated |
| `CONTEXT_COMPACTION_STORM_MIN` | 4 | 4+ compactions/session = storm |
| `CONTEXT_MIN_TOKEN_REQUESTS` | 5 | min token requests to score session |
| `CONTEXT_GROWING_SESSION_MIN_REQS` | 8 | min requests for runaway growth detection |
| `CONTEXT_GROWING_SESSION_GROWTH_RATE` | 0.8 | 80%+ sequential increases = runaway |
| `COMPOSITION_TOOL_HEAVY_PCT` | 50 | tool definitions ≥50% = tool-heavy |
| `COMPOSITION_ROUNDING_TOLERANCE` | 3 | ±3 points rounding noise (VS Code rounding) |
| `COMPOSITION_TIP_MIN_SAMPLES` | 10 | min composition samples before tips |
| `CACHE_BREAK_MIN_PREFIX` | 20000 | min prior prompt tokens for break |
| `CACHE_BREAK_MIN_LOST` | 10000 | min lost tokens for break |
| `CACHE_BREAK_MIN_LOST_SHARE` | 0.3 | min lost share of prior prompt |
| `CACHE_MAX_BREAKS_PER_SESSION` | 100 | listed breaks cap |
| `CACHE_TIP_MIN_MAIN_CALLS` | 50 | min main calls before cache tips |
| `CACHE_TIP_MIN_BREAKS` | 3 | min breaks per cause for tip |
| `CACHE_TIP_MIN_REBUILT_PCT` | 10 | min rebuilt share for tip |
| `TOKEN_DATA_AVAILABLE_FROM` | `'2026-04-01'` | token data quality cutoff |
| `FF_TOKEN_REPORTING_ENABLED` | false | feature flag |

### Other analyzer / parser / worker thresholds
| Name / location | Value | Purpose |
|---|---|---|
| `CURIOSITY_BALANCE_THRESHOLDS` | see §8 | balance tiers |
| `MAX_DETAILS` (detector-registry) | 200 | max occurrence details per anti-pattern |
| `MAX_WEEKS` (weekly hist) | 12 | weekly histogram bars |
| `MAX_IMAGES_PER_REQUEST` / `MAX_IMAGE_BYTES` | 4 / 10 MiB | image limits |
| `MAX_FILE_SIZE` | 50 MiB | parser file/image cap |
| `MAX_STORED_MESSAGE_CHARS` / `RESPONSE` | 16000 / 24000 | stored text cap |
| `MAX_CODE_SCAN_CHARS` / `MEMORY_PREVIEW_CHARS` | 128000 / 500 | memory limits |
| `MAX_PARSE_WARNINGS` | 500 | failed file list cap |
| `PREFETCH_TIMEOUT_MS`, `MAX_PREFETCH_FILES`, cold files | 15000 ms, 600, 100 | prefetch limits |
| `MAX_PREFETCH_FILE_SIZE`, `MAX_PREFETCH_BYTES`, cold bytes | 20 MiB, 1 GiB, 64 MiB | prefetch byte budget |
| `BATCH_SIZE` | 32 | serial workspace batch |
| `WORKER_MAX_OLD_SPACE_MB` / retry | 4096 / 6144; timeout 10 min | parse worker heap |
| `DEFAULT_SESSION_CHUNK_SIZE` / `CHUNK_ACK_WINDOW` | 250 / 4 | IPC chunking |
| `MAX_SHARDS` / `DEFAULT_MAX_SHARDS` | 16 / 8 | sharding |
| `MEMORY_PER_SHARD`, `SHARD_PEAK_MEMORY`, `WORKER_RESERVE` | 1.5 GiB, 0.75 GiB, 2.5 GiB | shard memory |
| `MAX_TASK_ITEMS`, `MAX_TASK_WEIGHT`, `TASKS_IN_FLIGHT` | 32, 4 MiB, 2 | shard task planning |
| `CACHE_VERSION`, `MAX_CACHE_FILE_BYTES`, `MAX_CACHE_META_BYTES` | 34, 1 GiB, 64 MiB | cache validation |
| `CACHE_WRITE_FLUSH_TIMEOUT_MS`, `STALE_TEMP_FILE_MS` | 30000 ms, 15 min | cache writes |
| `SLOW_ITEM_MS` | 2000 ms | loading screen slow item |
| `RENAME_RETRY_DELAYS_MS` | `[50,100,200,400]` | Windows rename retry |
| `MAX_COMPACTION_SNAPSHOTS` | 50 | CLI context snapshots |
| `COPY_LEAD_MS` (fork-ownership) | 1000 ms | Claude copy lead threshold |
| `FORCE_GC_RSS_THRESHOLD`, `FORCE_GC_MIN_INTERVAL_MS` | 1 GiB, 200 ms | proactive GC |
| `MAX_TIMELINE_BUCKETS`, `MAX_TIMELINE_COMPACTIONS`, `MAX_LATENCY_SAMPLES` | 120, 100, 128 | token/timeline caps |
| `MAX_TURN_COMPACTIONS`, `MAX_TURN_SUBAGENT_RUNS` | 20, 50 | schema caps |
| `WAIT_MIN_MS`, `WAIT_MAX_MS`, `LONG_WAIT_MS`, `WIDE_FAN_OUT`, `MAX_TEXT_SCOPE_TURNS`, `MAX_TEXT` | 120000, 7200000, 1800000, 8, 50000, 4000 | Timeline |
| `MAX_RANGE_DAYS` | 92 | Timeline range picker |
| `MAX_WORKSPACES`, `MAX_SEGMENTS`, `MAX_SESSION_SEGMENTS`, `MIN_RESIDUAL_PCT` | 10, 12, 8, 0.5 | context composition |
| `TIP_TOOL_SHARE`, `TIP_TOOL_HEAVY_REQUESTS`, `TIP_TOOL_TOKENS_PER_CALL`, `TIP_SYSTEM_SHARE`, `TIP_TOOL_RESULTS_SHARE`, `TIP_CONVERSATION_SHARE` | 30, 20, 20000, 20, 40, 85 | composition tip triggers |
| Prompt cache analyzer caps | 12 models, 10 workspaces, 10 top sessions, 20 workspace sessions | list caps |
| `MAX_MODELS` etc. | see §10 | |
| `CATALOG_MAX_BYTES`, `CATALOG_FEED_MAX_BYTES` | 1 MiB, 5 MiB | catalog reads |
| `QUERY_TIMEOUT_MS`, `QUERY_MAX_BUFFER` (GitHub app DB) | 10000 ms, 2 MiB | sqlite query |
| SQLite Xcode options | timeout 30000 ms, probe 3000 ms, maxBuffer 50 MiB | |
| GitHub API page sizes | pulls 50, collaborators 100, coding-agent runs 100, agent-tasks 100 | |
| Curiosity excerpt/limits | 3 excerpts × 240 chars, 256 languages/sentences, 256000 chars, 32000 sentence/clean quick path | |
| Image quality flags | `too-many-per-turn` threshold / `image-without-context` | defined in `analyzer-images.ts` (`[TBC]` exact numeric thresholds in detectQualityFlags) |
| Achievements | `LINUX_KERNEL_LOC = 27_800_000`; thresholds below | |
| SDLC bonuses | review +15, test +15, docs +10, config +10, diversity (≥5→10, ≥3→5), MCP (≥3→15, ≥1→10), agentic workflows +15, workflows +10, context +10; score labels ≥70/≥40 | `page-sdlc.ts` |
| `CATALOG_BASE` | `https://awesome-copilot.github.com` | catalog feeds |
| `GUIDE_URL` | docs.github.com/en/copilot/tutorials/optimize-ai-usage (prompt cache anchor `#4-preserve-the-cache`) | learn-more links |

## 17. Achievements (tiers, XP, thresholds)

`Tier`: `bronze | silver | gold | diamond`; labels Bronze/Silver/Gold/Diamond; colors `bronze #cd7f32`, `silver #8b949e`, `gold #d29922`, `diamond #58a6ff`.
Categories: `volume`, `consistency`, `diversity`, `mastery`, `humor`; labels Volume, Consistency, Diversity, Mastery, Fun & Quirky.

| id | Title | Tier | XP | Category | Unlock rule |
|---|---|---|---|---|---|
| linux-kernel-1x | Kernel Hacker | gold | 50 | volume | totalAiLoc ≥ 27,800,000 (1 Linux kernel) |
| linux-kernel-5x | Linus v2 | diamond | 100 | volume | totalAiLoc ≥ 139,000,000 (5×) |
| thousand-sessions | Session Marathoner | silver | 25 | volume | totalSessions ≥ 1000 |
| ten-k-requests | 10K Club | bronze | 15 | volume | totalRequests ≥ 10,000 |
| hundred-k-requests | The Machine | gold | 50 | volume | totalRequests ≥ 100,000 |
| streak-7 | Week Warrior | bronze | 10 | consistency | maxStreak ≥ 7 days |
| streak-30 | Monthly Machine | silver | 30 | consistency | maxStreak ≥ 30 days |
| streak-100 | Centurion | diamond | 75 | consistency | maxStreak ≥ 100 days |
| polyglot | Polyglot | silver | 25 | diversity | uniqueLanguages ≥ 10 |
| model-explorer | Model Explorer | silver | 20 | diversity | uniqueModels ≥ 5 |
| tool-master | Toolsmith | gold | 40 | mastery | uniqueTools ≥ 20 |
| patient-one | The Patient One | gold | 40 | mastery | ≥1000 requests AND cancelRate < 5% (progress linear below) |
| pair-programmer | True Pair Programmer | silver | 25 | mastery | avgSessionRequests ≥ 20 |
| dinosaur | Digital Dinosaur | silver | 20 | humor | oldTechCount > 0 (legacy tech languages/keywords set: cobol, fortran, perl, basic, vb6, visualbasic, pascal, delphi, assembly, asm, ada, mumps, rpg, clipper, foxpro, tcl, awk; keywords jquery, backbone, knockout, extjs, prototype.js, mootools, coffeescript) |
| night-owl | Night Owl | bronze | 15 | humor | lateNightRequests ≥ 500 (typed prompts midnight–5 am) |
| weekend-warrior | Weekend Warrior | bronze | 15 | humor | weekendRequests ≥ 1000 (typed prompts) |
| speed-demon | Speed Demon | silver | 20 | humor | hourlyPeak ≥ 50 typed prompts in an hour |

Total XP = sum unlocked xp; max XP = sum all xp. Achievement state persisted in webview `vscode.setState` under `achievementState`.

## 18. SDLC Categories

- **Work-type stages** shown as phases = `WORK_TYPES` (feature, bug fix, refactor, code review, docs, test, style, config, other) mapped to SDLC stages via work-type distribution (`page-sdlc.ts`). Score bonuses listed in §16.
- **MCP server map** (server id prefix from tool names `mcp_<serverId>_...`; unknown → label=id, category `Other`, `isSdlcRelevant=false`):
  - github → GitHub (Source Control)
  - atlassian → Atlassian (Jira/Confluence) (Project Management)
  - jira → Jira (Project Management)
  - azure-devops, azuredevops → Azure DevOps (DevOps)
  - azure_mcp → Azure (Cloud)
  - linear → Linear (Project Management)
  - slack → Slack (Communication)
  - sentry → Sentry (Error Tracking)
  - datadog → Datadog (Monitoring)
  - playwright → Playwright (Testing)
  - docker → Docker (Containers)
  - kubernetes → Kubernetes (Containers)
  - postgres → PostgreSQL (Database)
  - mysql → MySQL (Database)
  - supabase → Supabase (Backend)
  - vercel → Vercel (Deployment)
  - netlify → Netlify (Deployment)
  - figma → Figma (Design)
  - notion → Notion (Documentation)
  - confluence → Confluence (Documentation)
  - grafana → Grafana (Monitoring)
  - pagerduty → PagerDuty (Incident Management)
  - snyk → Snyk (Security)
  - sonarqube → SonarQube (Code Quality)
  - circleci → CircleCI (CI/CD)
  - jenkins → Jenkins (CI/CD)
  - terraform → Terraform (Infrastructure)
  - pulumi → Pulumi (Infrastructure)
  - mslearnmcp → Microsoft Learn (Documentation)
- Repo scan context files/dirs (panel-request-service `scanWorkspaceRepo`): checks `.github/agents`, `.github/copilot-setup-steps.yml`, `.github/copilot-instructions.md`, `.github/workflows`, `.github/aw` (agentic workflows), etc.; GitHub remote parsed from `.git/config` URL (https or `git@github.com:`).
- SDLC page score label thresholds: Excellent ≥70, Good ≥40, Needs Improvement <40; colors green/yellow/red.

## 19. Timeline Families Verdicts / Turn Senders / Priority Constants

- `FamilyVerdict = 'alone' | 'needed'`: `needed` if ≥1 child session needed you (`steppedInto > 0`, i.e. child got typed input or answer from you); `alone` otherwise. `wide = children >= WIDE_FAN_OUT (8)`.
- `FamiliesOverview` breakdown groups: `alone`, `needed`, `wide`; fields totals (sessions, families, children, creditShare, childCreditShare, tokenShare, agentMs, agentShare, totalAgentMs, typed, automated, childTyped, childAnswered, childrenNeedingYou, maxDepth, maxFanOut, top3Share, totalCredits).
- `vp (VerdictFilter)` in UI: `all | alone | needed | wide`; `FamilySort`: `credits | children | agentMs | childTyped | perChild | recent`; `Group`: `tree | flat`; `Color`: `family | harness`; `StripMode`: `turns | hours`.
- Timeline session `via`: `create | relay | harness`; `creates` vs opens tools: `create_session` (start), `open_pr_session`, `open_issue_session` (open).
- Ordering/priority:
  - Rule processing: `resolveInheritance` (extends parent), pipelines in registry order (`getAllRules()`); `getActiveDetectors(skipIdeDetectors)` filters rules with `requiresIdeContext` when harness is non-local and not Xcode (`skipIdeDetectors = !!(f?.harness && !f.harness.startsWith('Local Agent') && f.harness !== 'Xcode')`).
  - `patterns.sort`: group order then occurrences descending.
  - `groupScores`: allGroups = 4 (see §2).
  - Parse ordering: canonical order in `data-sources-and-parsers.md §4.4`.
  - Token-types source order: `copilot-cli`, `codex`, `claude`, `opencode`.
  - Curation/top-N limits: languages top 10, topics top 15, workspaces top 10; clusters slice 200; examples slice 3.
  - `maxExamples` default in rule parser = 3 (`rule-parser.ts:389`; overridable per rule).
  - `topRequests` AI credit list (top requests by credits; exact slice limit `[TBC]`).
  - `content` on review context etc. limits: read bytes 1 MiB catalog; `MAX_CONTEXT_FILE_BYTES`? `[TBC]` (see `panel-request-service.ts` context review payload).

## 20. Other Literal Maps / Webview Constants

- **Webview routes (`data-page` / `renderPage`)**: `dashboard`, `patterns`, `curiosity`, `output`, `burndown` (gated by FF), `timeline`, `anti-patterns`, `rule-editor`, `skills` (llm-only), `config-health`, `level-up` (llm-only), `data-explorer`, `rule-playground`, `image-gallery`, `github-app` (only when snapshot exists), `github-app-issue-credits` (github-app only). Nav sections: Observe (Dashboard, Timeline, Coding Moments), Measure (Output, [Burndown], Patterns, Curiosity), GitHub App (Productivity, Issue credits; hidden unless snapshot present), Improve (Anti-Patterns, Skill Finder [llm-only], Context Health, Level Up? (nav shows under level-up section)), Level Up combines `learning, achievements, sdlc, share` tabs (page-experiments tabs; `insights` page exists).
- Context Health subtabs (`ContextSubTab`): `config-quality`, `context-mgmt`, `prompt-cache`, `token-types`.
- Output tabs (`OutputTab`): `production`, `token-usage`; aggregation levels (`AggLevel`): `daily | weekly | monthly`.
- ActivityInterval (curiosity charts): `daily | weekly | monthly`; ChartMeasure: `inquiry | turns`.
- Loading filters `ActivityFilter`: `all | slow | skipped`; `HealthLevel`: `ok | warn | crit`.
- Timeline views: `day | week | range | families`; `QuickRange`: `last7 | last30 | month`; date picker `Mode`: `date | range`.
- `EXPERIMENT_KEYS` in `page-experiments.ts`: `['achievements', 'learning', 'sdlc', 'shareCard']` (Level Up tabs).
- `COLORS`: blue `#58a6ff`, green `#3fb950`, purple `#bc8cff`, yellow `#d29922`, red `#f85149`, cyan `#79c0ff`, orange `#da7756`, pink `#f778ba`, muted `#8b949e`; `PALETTE` order blue, green, purple, yellow, red, cyan, orange, pink.
- `SEVERITY_COLORS`: high red, medium yellow, low green. `HARNESS_COLORS` (§1). `WORK_TYPE_COLORS` (§6). `INTENT_COLORS`: Planning `#58a6ff`, Implementation `#3fb950`, Debugging `#f85149`, Review `#d29922`, Exploration `#bc8cff`.
- `SessionIntent`: `'Planning' | 'Implementation' | 'Debugging' | 'Review' | 'Exploration'`.
- `FieldCategory`: `'core' | 'enrichment' | 'auto-computed'`.
- `CSV`/export filenames: `ai-engineer-coach-summary-YYYY-MM-DD.md` and `.json`.
- `FieldInfo.type`: `'number' | 'string' | 'boolean' | 'string[]' | 'object' | 'object[]' | 'number | null'`; scope `'request' | 'session' | 'both'`.
- `MetricPrimitive.aggregation` strings: `ratio`, `avg(field)`, `unique(field)` per primitive.
- `PRACTICE_GROUPS` labels above; `WORK_TYPES`, `SESSION_INTENTS`, `CURIOSITY_TIER_LABELS`, `SUBAGENT_TYPES`, `FUNCTION_CATALOG` categories, `SOURCE_ORDER`.
- `PERSONAL_REPOSITORY = 'personal repository'`, `NO_REPOSITORY = 'no repository'`.
- `dead letter`? none.
- LLM prompt constants: `UNTRUSTED_DATA_GUARD` (security prefix), `SPOTLIGHT_MARKER = '^'` (whitespace replacement in untrusted snippets), `COPILOT_AUTO_MODEL_SELECTOR = {vendor:'copilot', id:'auto'}`, `COPILOT_LM_JUSTIFICATION`, `COPILOT_REQUEST_BUDGET_MS = 120_000`, `LLM_OUT_OF_TIME_MESSAGE`, `COPILOT_UNAVAILABLE_MESSAGE`.
- Quiz difficulties (`QuizDifficulty`): `easy | medium | hard`; quiz always requests exactly 3 questions × 4 choices; Leitner box 1–7.
- Skill install dirs: `~/.agents/skills`, `~/.agents/agents`; installed file extension `.md`; slug from title.
- Export file names above; personal/project dirs `.ai-engineer-coach/{rules,metrics}`.
- Canvas routes/methods listed in `api-inventory.md`; canvas `AGENT_ONLY` and `HOST_STUBS` sets (see inventory).
- Cache dir `~/.copilot-analytics-cache`; files `parsed.json`, `meta.json`, `sidebar-stats.json`, `runtime.log` (runtime log rotated at `MAX_LOG_SIZE = 10 MB`).
- `DEFAULT_SESSION_CHUNK_SIZE`, etc. covered.
- `RPC` error shape `ErrorResult {error: string}`; event messages: `{type:'progress',...}`, `{type:'dataReady', currentWorkspace, skippedFiles, skippedLines}`, `{type:'capabilities', host, llm}`, `{type:'response', id, data}`, `{type:'request', id, method, params}`, `{type:'ready'}`, `{type:'event', method, data}` (`reviewProgress`).
