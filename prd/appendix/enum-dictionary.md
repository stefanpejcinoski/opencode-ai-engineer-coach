# Appendix — Enum Dictionary, Literal Unions, Constants and Thresholds

> Current implementation: **OpenCode Desktop native plugin** (`packages/opencode-plugin`), GUI contract `1.22`. Describes only behavior reachable in this plugin. Vendored core branches for other hosts/harnesses are not part of the OpenCode surface. Unimplemented upstream features are marked **Deferred / upstream-only**.

## 1. Plugin / Host Identity and Entry Constants

| Name | Value |
|---|---|
| Plugin id / RPC id | `ai-engineer-coach` |
| GUI plugin descriptor | `gui/plugin.toml`: id `ai-engineer-coach`, name `AI Engineer Coach`, version `0.1.0`, contract `1.22`, entry `init.ts`, capabilities `["server-rpc","windows"]` |
| Server plugin part | `.` → `src/index.ts`; `Plugin.define({ id: "ai-engineer-coach" })` |
| GUI plugin part | `./gui-experimental` → `gui/plugin.toml` (`plugin.defineWindow`) |
| Registered host surfaces | Documented in `gui/init.ts`: panel `dashboard` title `Coach`; window `dashboard-window` title `AI Engineer Coach` (1200×820, min 720×480); titlebar item `coach` (`Coach`, `graduation-cap`, `alwaysInTitlebar:true`); command `open` (`AI Engineer Coach: Open dashboard`, slash `/coach`); command `open-window` (`AI Engineer Coach: Open dashboard window`) |
| Default open target | `defaultOpenTarget(Boolean(Sessions.Routed()))`: `"panel"` if session routed, else `"window"` |
| RPC initialization | `initialize()` → `{protocolVersion:1, engineVersion:"in-process"}` |
| `getCapabilities()` | `{host:"opencode", llm:boolean}`; GUI `HostCapabilities.host` falls back to `"unknown"`; `llmAvailable` = `capabilities.llm !== false` |
| Remote server | `!Server.IsLocal()`: GUI shows local-only notice and does not load data |
| Preferences | Host Store key `ai-engineer-coach.preferences.v1` (or host `System.Preferences`); persisted keys `page`, `contextTab`, `levelTab`, `outputTab` |
| Server progress event | RPC `progress` schema `{phase:number, pct:number, detail:string}`; `index.ts` emits only `{phase:5,pct:100,detail:"Coach ready"}` after setup; GUI does not subscribe |
| Coach tools (12) | Namespace `coach`: `summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`, `workflows`, `sessions`, `contextHealth`, `timeline` |
| Coach agent | id/name `coach`, mode `primary`, hidden `false`, description `"Your AI coding coach — analyze usage patterns, get improvement tips, and track progress"` |
| Slash commands (3) | `coach-summary`, `coach-improve`, `coach-flow` |
| Tool output path | `textResult`: `redactSecrets(JSON.stringify(data, null, 2))`; no data → `"No data loaded yet. Open the AI Engineer Coach dashboard first to load your session data."` |

## 2. Pages, Sidebar Groups, Tabs and Range Keys

`PageId` (`gui/app-model.ts`): `dashboard`, `timeline`, `moments`, `output`, `patterns`, `curiosity`, `anti-patterns`, `rules`, `playground`, `explorer`, `skills`, `context-health`, `level-up`.

| Page id | Label | Group | Icon |
|---|---|---|---|
| `dashboard` | Dashboard | Observe | `window-analytics` |
| `timeline` | Timeline | Observe | `clock` |
| `moments` | Coding Moments | Observe | `photo` |
| `output` | Output | Measure | `code` |
| `patterns` | Patterns | Measure | `grid-plus` |
| `curiosity` | Curiosity | Measure | `help` |
| `anti-patterns` | Anti-Patterns | Improve | `warning` |
| `rules` | Rules | Improve | `review` |
| `playground` | Rule Playground | Improve | `flask` |
| `explorer` | Data Explorer | Improve | `selector` |
| `skills` | Skill Finder | Improve | `post-skill` |
| `context-health` | Context Health | Improve | `shield` |
| `level-up` | Level Up | Lab | `graduation-cap` |

- `RangeKey = "7d" | "30d" | "90d" | "all"`; default `"30d"`; labels `Last 7 days`, `Last 30 days`, `Last 90 days`, `All time`; `RANGE_DAYS = {7d:7, 30d:30, 90d:90, all:0}`. `buildWireFilter` sends `fromDate` = local date `now - (days-1)*86400000` for non-`all`, plus `workspaceId` if set; never sends `toDate`.
- `FilterState = {range: RangeKey; workspaceId?: string}`. `CoachState.page` persisted via preferences; page cache key `${page}|${range}|${workspaceId}`.
- `PageStatus` / `ShellState.status`: `"idle" | "loading" | "ready" | "error"` (shell also has `refreshing?: boolean`, default page status can be `"remote-unsupported"` in standalone dashboard-view).
- `ContextTab = "quality" | "management" | "cache" | "token-types"` (labels Context Quality, Context Management, Prompt Cache, Token Types; default `"quality"`).
- `OutputTab = "code" | "tokens" | "burndown"` (labels Code Output, Token Usage, Burndown; default `"code"`).
- `LevelTab = "learning" | "achievements" | "sdlc" | "share"` (labels Learning, Achievements, Agentic SDLC, Share; default `"learning"`).
- `PlaygroundScope = "requests" | "sessions"` (default `"requests"`).
- Lists caps in GUI: dashboard findings 6, recommendations 4, workflow preview 3; Timeline day rows 31; Coding Moments gallery 24; Context review findings 4 per review; Skill Finder clusters 50; token top requests 10; token model rows all; Levels shared top languages 5, learning badges 12; Explorer string top values 20 and numeric histogram 10 buckets (server).
- Feature flags: `FF_TOKEN_REPORTING_ENABLED = true` (`src/core/constants.ts`). Token Usage and Burndown are enabled. `credits` tool returns credit data; disabled-message constant `CREDITS_DISABLED_MESSAGE` exists but is not used while flag is true.

## 3. OpenCode Session Identity and Source Values

- Session `harness`: always `"OpenCode"` (from `parser-opencode.ts`). The GUI has no harness selector or per-harness breakdown; `harness` is filtered out of RPC daily/code-production payloads and hidden from `getFieldSchema`/Data Explorer.
- Data sources (core parser): SQLite databases matching `/^opencode(?:-[A-Za-z0-9._-]+)?\.db$/` under OpenCode data roots (`XDG_DATA_HOME/opencode` or `~/.local/share/opencode`, macOS `~/Library/Application Support/opencode`, Windows `LOCALAPPDATA/opencode`), and legacy JSON storage root `.../opencode/storage`; V2 tables `session_v2`/`session_message`/`session_part`, legacy `session`/`message`/`part`, or legacy JSON files. `SessionSource.kind` used by this parser: `"opencode-db"` or `"opencode-storage"` (core union also declares legacy host kinds, unused here).
- Workspace/session fields from parser: `workspaceId = "opencode-" + rawSession.id`; `workspaceName = projectNameFromDir(directory)` else `title || slug || "unknown"`; `location = "terminal"`; `workspaceRootPath = directory`; `parentSessionId = rawSession.parentID` when present and different; `harness = "OpenCode"`.
- `getWorkspaces()` RPC exposes workspace `{id, name, recent?}` keyed by `session.workspaceName` (`id = workspaceName`); top 5 recent marked `recent:true`. Config Health builds its own workspace map keyed by resolved root (`opencode-<root>`), while workspace filter matching accepts `workspaceId`/`workspaceName` equality.
- `DateFilter`: `{fromDate?: string; toDate?: string; workspaceId?: string; harness?: string}`. RPC `validateDateFilter` accepts flat input or `{filter:{...}}`, accepts `workspace` alias for `workspaceId`, requires real calendar `YYYY-MM-DD` dates (rejects invalid strings), ignores empty workspace; returns `undefined` when empty. `CuriosityFilter extends DateFilter { language?: string }`. Plugin GUI sends only `fromDate` and optional `workspaceId`.
- `getSessions` params (`validateSessionsParams`): `page` integer ≥1 default 1; `pageSize` integer 1–100 default 20 (tool clamps to 50); `search?: string`; `filter?: DateFilter`.
- `getWorkspaceContextSessions` input: non-empty `workspaceId` string (else throws); optional `filter`; service calls analyzer with `rangeMatch = "lastActivity"`.

## 4. Practice Groups, Rule Sources, Severity and Scoring

`PracticeGroup = 'prompt-quality' | 'session-hygiene' | 'code-review' | 'tool-mastery' | 'context-management'`.

| Key | Label |
|---|---|
| `prompt-quality` | Prompt Quality |
| `session-hygiene` | Session Hygiene |
| `code-review` | Code Review |
| `tool-mastery` | Tool Mastery |
| `context-management` | Context Management |

- Built-in rules: **45** files in `src/core/rules/*.md`: prompt-quality 16, session-hygiene 9, code-review 8, tool-mastery 12, context-management 0. Severity: high 6, medium 29, low 10. Scope: requests 30, sessions 13, both 2. 10 rules set `requiresIdeContext: true` (legacy IDE-scoped; evaluated normally in this plugin because no harness filter is selected, and mostly cannot match OpenCode rows).
- Built-in metrics: **10** files in `src/core/metrics/*.metric.md`: `agentic-no-tools`, `canceled-requests`, `capslock-messages`, `late-night-requests`, `mega-sessions`, `no-custom-instructions`, `no-file-refs`, `short-messages`, `slow-responses`, `weekend-requests`.
- Group order in anti-pattern sorting/scoring: `prompt-quality:0, session-hygiene:1, code-review:2, tool-mastery:3`, others 9. `groupScores` and weekly score series include only those four; `context-management` findings are native analyzer findings with no score card.
- `RuleSeverity = 'high' | 'medium' | 'low'`; `SEVERITY_PENALTIES = {high:12, medium:7, low:3}`.
- Group score = `max(0, round(100 * (1 - penalty / (maxDetectors * 12))))`; `maxDetectors = activeGroupRules - failedGroupRules || 8`.
- `RecommendationResult.status = 'good' | 'needs-improvement' | 'critical'`; core score cutoffs ≥70 good, ≥40 needs-improvement, else critical.
- GUI `scoreLabel` cutoffs: ≥80 `Excellent`, ≥60 `Good`, ≥40 `Needs Work`, else `Critical`; tones `status-success` / `status-warning` / `status-danger`.
- Trend badges `wowPct`/`momPct` formatted `+N% WoW`, `N% WoW`, `WoW 0%`.
- Context verdict thresholds: `CONTEXT_WINDOW_DEFAULT=128000`, `CONTEXT_OPTIMAL_UTILIZATION=50`, `CONTEXT_LIMITED_UTILIZATION=80`, `CONTEXT_SATURATION_THRESHOLD=60`, adaptive min samples `20`; verdicts `'optimal' | 'degraded' | 'limited'`.
- SDLC score thresholds in GUI: `>=70 Excellent`, `>=40 Good`, else `Needs Improvement`.
- Context Quality score tone in GUI: ≥45 success, ≥25 warning, else danger; Context review grade badge: A/B success, F danger, otherwise warning.

## 5. Rule Engine / DSL / Trust Vocabulary

| Type / constant | Values |
|---|---|
| `RuleScope` | `'requests' \| 'sessions' \| 'both'` |
| `RuleSource` | `'built-in' \| 'personal' \| 'project'` (precedence low→high; in-memory override wins) |
| `RuleCondition.type` (legacy parser) | `'filter-requests' \| 'filter-sessions' \| 'ratio-check' \| 'count-check' \| 'aggregate' \| 'group-by' \| 'regex-match' \| 'field-check' \| 'custom'` |
| `RuleCondition.op` | `'lt' \| 'gt' \| 'lte' \| 'gte' \| 'eq' \| 'ne' \| 'includes' \| 'not-includes' \| 'matches' \| 'not-matches'` |
| `RuleCondition.aggregation` | `'count' \| 'sum' \| 'avg' \| 'max' \| 'min' \| 'ratio' \| 'unique-count'` |
| `RuleCondition.logic` | `'and' \| 'or'` |
| Rule inline tests `expect` / metric `# Test Cases` expect | `'triggered' \| 'clean'` (inline); `'flagged' \| 'clean'` (metric legacy) |
| `DetectorEmission` | `{count,total,ratio,examples,extra,dynamicSeverity?,matchedRows?}` |
| `ThresholdPatchFailure` | `'no-thresholds' \| 'unknown-key' \| 'not-a-number' \| 'invalid-value'` |
| `TrustLayer` / `TrustKind` | `'personal' \| 'project'`; `'rule' \| 'metric'` |
| `ApprovedEntry` | `{hash: string, approvedAt: number}` |
| `PendingEntry` | `{filePath, layer, kind, hash, content}` (in-memory list; `getRuleTrust` exposes preview = first 400 chars) |
| `RuleFailure` | `{ruleId, ruleName, group, error}` |
| `AggregationType` (DSL) | `'count' \| 'ratio' \| 'sum' \| 'avg' \| 'min' \| 'max' \| 'unique' \| 'percentile'` |
| `TokenType` (DSL) | NUMBER, STRING, BOOLEAN, IDENTIFIER, LT, GT, LTE, GTE, EQ, NEQ, AND, OR, NOT, PLUS, MINUS, STAR, SLASH, LPAREN, RPAREN, LBRACKET, RBRACKET, DOT, COMMA, PIPE, COLON, EOF |
| `ASTNode.type` | `number, string, boolean, identifier, field_access, binary, unary, call, pipe, array` |
| Rule markdown keys | `id,name,group,severity,scope,version,tags,thresholds,patterns,fileTypes,extends,requiresIdeContext?,metric?,requires?`; body `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` (`detect` fence), optional `# Tests` (`test` fence), optional `# Filter`/`# Trigger`/`# Test Cases` for metric/legacy tooling |
| Rule request row | `RuleRequestRow = SessionRequest & {harness: string; humanTurn: boolean}` |
| `FIELD_SCHEMA` | 40 fields (29 request, 10 session, 1 both `harness`); RPC `getFieldSchema`, Data Explorer, and Playground use `VISIBLE_FIELD_SCHEMA` = 39 fields (request + session minus `harness`) |
| `METRIC_PRIMITIVES` | 10 named primitives: `cancel_rate`, `avg_message_length`, `avg_response_time`, `unique_models`, `files_per_request`, `session_length`, `tool_usage_rate`, `agent_mode_rate`, `code_output_rate`, `custom_instructions_rate` |
| `FUNCTION_CATALOG` | 39 entries across categories `string`, `math`, `date`, `array`, `object`, `utility` |
| Rule save locations | Personal `~/.ai-engineer-coach/rules/*.md`; existing personal/project rule edits rewrite the existing personal or project `<workspace>/.ai-engineer-coach/rules` path; metrics mkdir personal/project matching `metrics/*.metric.md`; `RULES_DIR_NAME = '.ai-engineer-coach/rules'`; `MAX_FILES_PER_DIR = 200` |
| Trust storage | File `~/.ai-engineer-coach/rule-trust.json`; approval key `aiEngineerCoach.ruleTrust.v1`; rejection key `aiEngineerCoach.ruleTrust.rejected.v1` (`Record<canonicalPath, hash>`); hash = SHA-256 hex of UTF-8 content; canonical key = `path.resolve`, lowercased on win32 |
| Trust actions | `approveRuleFile` (pending→approved, removes rejection, reloads layers), `rejectRuleFile` (records path+hash rejection, hides pending until content changes), `revokeRuleFile` (deletes approval, reloads layers); `getRuleTrust` returns `{pending[], approved[], layers[]}` |
| Settings file | `~/.ai-engineer-coach/settings.json`, key `monthlyTokenBudget` (non-negative number; `setTokenBudget` strips `,_` and whitespace from string input) |
| Rule compiler | `CoachService.compileNlRule`: OpenCode configured model (`buildRuleCompilePrompt`) if generator available and parsed markdown valid; otherwise `compileNaturalLanguageRule` heuristic fallback (the vendored host-API LLM branch is dormant) |

## 6. Non-Human Turn Kinds

`NonHumanKind` core union order: `agent`, `relayed`, `subagent`, `skill`, `system`, `autopilot`, `meta`, `compaction`, `output`.

OpenCode parser emits only:
- `compaction` — when any message part is `type:"compaction" && auto:true` (automatic compaction);
- `system` — when every part is `synthetic:true` and none is the user shell text (`OPENCODE_USER_SHELL`);
- `subagent` — fallback for all turns of a session with `parentID` when no part-level kind applies.

Other kinds remain in the core union for vendored harnesses but are not produced by the OpenCode parser. `isHumanTurn(req) = req.nonHumanKind == null`; `markNonHuman` also sets curiosity `{kind:'excluded'}`. Timeline `TurnSender` mapping: undefined→`you`; `agent|relayed|subagent`→`agent`; `autopilot`→`autopilot`; `compaction`→`compaction`; others→`other`.

## 7. Work Types

`WorkType = 'feature' | 'bug fix' | 'refactor' | 'code review' | 'docs' | 'test' | 'style' | 'config' | 'other'`; `WORK_TYPES` in that order. Classifier tests regexes: bug fix → refactor → code review → test → docs → style → config → feature → other.

`WORK_TYPE_COLORS`: feature `#58a6ff`, bug fix `#f85149`, refactor `#d29922`, code review `#da7756`, docs `#3fb950`, test `#bc8cff`, style `#f778ba`, config `#79c0ff`, other `#8b949e`.

`SessionIntent = 'Planning' | 'Implementation' | 'Debugging' | 'Review' | 'Exploration'`; `SESSION_INTENTS` same order; `INTENT_COLORS`: Planning `#58a6ff`, Implementation `#3fb950`, Debugging `#f85149`, Review `#d29922`, Exploration `#bc8cff`.

## 8. Context, Context Management and Token Types

- `ContextCategory`: `systemInstructions | toolDefinitions | messages | toolResults | files | conversation | other`.
- `CompositionSource` literal union in vendored core has legacy values; **OpenCode parser emits no `promptComposition`**, so Context Composition has no source data for this plugin.
- `PromptComposition = {source, shares, promptTokens, calls?, toolDefinitionTokens?, availableTools?}`; `CompositionBreakdown.weighting` / trend `weighting`: `'tokens' | 'requests' | null`.
- `CompactionEvent.mode = 'full' | 'simple'`; `trigger` free string; `TimelineCompaction.trigger = 'automatic' | 'manual' | 'other' | null`; `SessionTimelineEvent.type = 'compaction' | 'todo-add' | 'todo-progress' | 'todo-complete'`; `status? = 'in-progress' | 'completed'`.
- `ContextWindowSource = 'reported' | 'estimated'`; session/workspace `windowSource` adds `'mixed'`. `SessionRangeMatch = 'lastActivity' | 'requests'`.
- `ContextReviewCategory = 'clarity' | 'specificity' | 'structure' | 'completeness' | 'staleness' | 'redundancy' | 'actionability'`; `ContextReviewFinding.severity = 'good' | 'warning' | 'critical'`; `ContextReviewResult.overallGrade = 'A' | 'B' | 'C' | 'D' | 'F'`.
- `ConfigFileInfo.kind`: instruction, prompt, agent, skill, hook-config, legacy provider-markdown kind, other (exact literals in `types/config-types.ts`); `sizeVerdict = 'compact' | 'moderate' | 'oversized'`; `HookCoverageInfo` booleans `hasPreToolUse`, `hasPostToolUse`, `hasSessionStart`, `hasPermissionRequest`, `totalHooks`, `hookEvents[]`.
- `TurnContextUsage = {lastPromptTokens, peakPromptTokens, contextLimit: number|null, calls}` (OpenCode aggregates per-request model calls; `contextLimit` null).
- `SUBAGENT_TYPES = ['explore','task','general-purpose','code-review','security-review','research','rubber-duck','custom','unknown']`; `SubagentRun.mode = 'sync' | 'background' | null`.
- `TokenTypeKey = 'reasoning' | 'compaction' | 'subagents' | 'truncation' | 'latency'`; `TokenTypeAvailability = 'reported' | 'not-reported' | 'not-comparable'`.
- Token types source: OpenCode sessions map to source key `'opencode'` (label `OpenCode`), availability `{reasoning:'not-comparable', compaction:'not-reported', subagents:'not-reported', truncation:'reported', latency:'not-reported'}`. Vendored `TokenTypesSource` union and `SOURCE_ORDER` contain legacy non-OpenCode entries, not produced by this plugin's parser.
- `ReasoningByEffort.stream = 'main' | 'subagent'`; `effort = 'max' | 'high' | 'medium' | 'low' | 'unknown'`; `TokenTypesReasoning.basis = 'calls' | 'session-totals'`; `ReasoningShare = {outputTokens, reasoningTokens, sharePct}`.
- Limits: `MAX_LATENCY_SAMPLES = 128`, `MAX_LATENCY_MODELS = 12`, `MAX_TIMELINE_BUCKETS = 120`, `MAX_TIMELINE_COMPACTIONS = 100`, `MAX_TURN_COMPACTIONS = 20`, `MAX_TURN_SUBAGENT_RUNS = 50`; `MAX_DETAILS = 200`, `MAX_WEEKS = 12`.
- `SessionTokenTypes`: `reasoningPct, effort, subagentRuns, subagentTokens, subagentTypes (max 4), compactionCalls, compactionTokens, compactionTimeMs, truncatedCalls, calls, ttftMedianMs`.
- `CliFinishReason = 'stop' | 'tool_calls' | 'length' | 'content_filter' | 'other'`.

## 9. Prompt Cache Types

- `CacheStream = 'main' | 'subagent' | 'compaction'`.
- `CacheBreakCause = 'compaction' | 'model-switch' | 'ttl-expired' | 'reasoning-effort' | 'tools-changed' | 'system-prompt' | 'mode-change' | 'resume'`; `CACHE_CAUSE_PRIORITY` in that order; `CacheBreakConfidence = 'logged' | 'checkpoint' | 'unattributed'`.
- `CacheCauseKey = 'ttl-user' | 'ttl-agent' | 'ttl-unknown' | 'resume' | 'model-switch' | 'model-auto' | 'reasoning-effort' | 'tools-changed' | 'instructions-changed' | 'system-prompt' | 'compaction' | 'mode-change' | 'unattributed'`; `CacheControl = 'you' | 'partly' | 'harness' | 'unknown'`. Control map: ttl-user/resume/model-switch/reasoning-effort/instructions-changed/mode-change→you; ttl-agent/tools-changed→partly; model-auto/system-prompt/compaction→harness; ttl-unknown/unattributed→unknown.
- `CacheReporting = 'per-call' | 'per-session' | 'none'`; OpenCode expected reporting is `per-call` (rows logged when messages carry `tokens.cache`; messages without cache fields go to `callRowsWithoutCacheData`).
- `CacheMissOrigin = 'growth' | 'cold-start' | 'rebuilt' | 'subagents' | 'compaction'`; exported growth name = `new-context-and-minor-misses`.
- `CacheBreak.initiator = 'user' | 'agent' | null`; `autoModel?: boolean`; `compactionTrigger = 'auto' | 'manual'`; `CacheBreakDetail extends CacheBreak` with `{key, control}`.
- Break detection thresholds: previous prompt ≥ `CACHE_BREAK_MIN_PREFIX = 20000`; lost ≥ `max(CACHE_BREAK_MIN_LOST = 10000, 0.3 × previous)` (`CACHE_BREAK_MIN_LOST_SHARE`); `CACHE_MAX_BREAKS_PER_SESSION = 100`; tips `CACHE_TIP_MIN_MAIN_CALLS = 50`, `CACHE_TIP_MIN_BREAKS = 3`, `CACHE_TIP_MIN_REBUILT_PCT = 10`.
- `IDLE_BUCKETS` labels: `≤2×`, `2–6×`, `6–24×`, `>24×`; caps `MAX_MODELS=12`, `MAX_WORKSPACES=10`, `MAX_TOP_SESSIONS=10`, `MAX_WORKSPACE_SESSIONS=20`; `MAX_SEGMENTS=6`, segment name regex `^[A-Za-z0-9_.:-]{1,64}$`; "yours" system segments: `custom_instructions`, `memory`.
- `CacheReturnsWithoutData`, `CacheAttribution`, and cause/miss-origin breakdown are populated only for upstream attribution harnesses; the OpenCode parser does not produce them, so the Prompt Cache attribution card shows "not reported" and tips stay absent. Hit/write/uncached totals, models, workspaces, top sessions, timeline and returns-without-data counts remain available.
- `SessionTimelineData.unit = 'calls' | 'requests'`; `CallTimelineBucket` fields `firstCall,lastCall,firstRequest,lastRequest,startTs,endTs,cacheCalls,cacheRead,cacheWrite,uncached,peakPrompt?,contextLimit?,output?,reasoning?,reasoningCalls?,truncatedCalls?`; `CacheSessionSummary.sparkline` up to 24 slices.

## 10. Status Values

| Enum / union | Values | Meaning |
|---|---|---|
| `AiCreditData` per-request `topRequests[].status` / `RequestBilling.status` | `'complete' \| 'partial' \| 'pending' \| 'no-data' \| 'missing'` | complete: native input+output or session-aggregated; partial: output-only; pending: unfinalized/aborted; no-data: structurally untracked; missing: genuinely missing |
| `topRequests[].aggregationKind` | `'exact' \| 'session-aggregated'` | per-request native vs session totals |
| `SessionRequest.endState` | `'pending' \| 'errored' \| 'no-data'` | pending (unfinalized), errored (canceled/network/length), no-data (finalized but harness recorded none) |
| `SessionRequest.answerEvidence` | `'final' \| 'legacy' \| 'missing'` | final = explicit finalization; legacy = non-empty response heuristic; missing |
| `SessionEndReason` / `TokenCoverageSession.endReason` | `'shutdown' \| 'active' \| 'aborted' \| 'unknown'` | token-coverage disposition |
| `TokenCoverageHarness.source` / Session `.source` | `'per-request' \| 'session-aggregated' \| 'mixed' \| 'none'` | how tokens are sourced |
| `BurndownData.status` | `'on-track' \| 'warning' \| 'over-budget'` | legacy weighted-request burndown status (not used by GUI; Output uses AI credit burndown) |
| `AiCreditBurndownData.status` | `'on-track' \| 'warning' \| 'will-exceed' \| 'no-data' \| 'pending-only'` | GUI labels: On track, Warning, Will exceed budget, Pending only, No data; `No budget set` when budget ≤ 0 |
| `SessionRequest.investigationDelegations[]` | `'research' \| 'explore'` | structured tool role |
| `TodoItem.status` / `todoSnapshot` | `'not-started' \| 'in-progress' \| 'completed'` | |
| `UserWait.kind` / `TimelineTurnWait.k` | `'question' \| 'relay' \| 'permission'` | |
| `TimelineLinkKind` | `'create' \| 'relay' \| 'harness'` | how child parent was found (OpenCode parentID uses `harness`) |
| `TimelineSessionRecord.forkSource` | `'loaded' \| 'missing' \| 'ambiguous'` | fork source presence (openCode parser sets parentSessionId, no fork metadata) |
| `FamilyVerdict` | `'alone' \| 'needed'` | `needed` if any child got user input |
| `TimelineView` | `'day' \| 'week' \| 'range' \| 'families'` | core type; no GUI view state in current plugin |
| `TurnSender` | `'you' \| 'agent' \| 'autopilot' \| 'compaction' \| 'other'` | Timeline turn kind |
| `LoadItemKind` / `LoadItemStatus` | `'workspace' \| 'cli-session'`; `'reading' \| 'parsed' \| 'slow' \| 'skipped'` | legacy loader types |
| `HostCapabilities.host` | `"opencode"` from server; GUI fallback `"unknown"` (type string) | `llm: boolean` |
| `RecommendationResult.status` | `'good' \| 'needs-improvement' \| 'critical'` | |
| Work-life balance burnout risk | `'low' \| 'medium' \| 'high'` | `SustainablePaceData.burnoutRisk` |
| `SustainablePaceData.weekendTrending / lateNightTrending` | `'stable' \| 'increasing' \| 'decreasing'` | |
| `ImageQualityFlag.kind` / `severity` | `'too-many-per-turn' \| 'image-without-context'`; `'info' \| 'warn'` | |
| `TriageVerdict` | `'strong' \| 'maybe' \| 'skip'` | core catalog type (no triage RPC/UI in current plugin) |
| `CatalogItemKind` | `'skill' \| 'agent' \| 'instruction' \| 'hook'` | installed catalog kinds currently fetched: skill, agent, instruction |
| Rule trust flow | pending → approve/reject → reload; approved → revoke | `~/.ai-engineer-coach/rule-trust.json` |
| `SessionRequest.reasoningEffort` | `'max' \| 'high' \| 'medium' \| 'low' \| null` | canonical (from OpenCode `variant` or model suffix) |

## 11. Date Filter, Ranges, Time and Timeline Constants

- `DateFilter` validation: see §3; `CuriosityFilter` adds `language`.
- Timeline range: `MAX_RANGE_DAYS = 92`; `QuickRange = 'last7' | 'last30' | 'month'`; hash `#view=day|week|range|families` is **Deferred / upstream-only** (not used by current GUI).
- Timeline model constants: `WAIT_MIN_MS = 120000`, `WAIT_MAX_MS = 7200000`, `LONG_WAIT_MS = 1800000`, `UNATTENDED_CALLOUT_MS = 300000`, `WIDE_FAN_OUT = 8`, `MAX_DEPTH = 64`, `RELAY_MATCH_MS = 10000`, `MAX_TEXT_SCOPE_TURNS = 50000`, `MAX_TEXT = 4000`, `NO_REPOSITORY = 'no repository'`, `PERSONAL_REPOSITORY = 'personal repository'`.
- Local time helpers: `toDateStr` local `YYYY-MM-DD`; `isoWeek` `YYYY-Www`; `fillDayRange`/`fillWeekRange`/`fillMonthRange`; Monday-based week labels in context/prompt-cache trends.
- `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'` (core token quality cutoff; current GUI does not clamp ranges with it).
- `DATE_BEFORE_TRACKING = '2026-05-06'` in `whats-new.ts` (legacy changelog cutoff; What's New not surfaced).
- Core worker/loading constants exist in vendored core (`FAST_LOAD_MS=400`, `READY_HOLD_MS=600`, worker telemetry 500 ms sample) but the plugin sync path calls parser/analyzer in-process; no progress streaming.
- RPC/GUI has no webview RPC timeout wrapper; `Server.RpcAsync` errors reject and page shows error + Retry.

## 12. Configuration, Files, Environment and Host Services

| Item | Value |
|---|---|
| Personal rules dir | `~/.ai-engineer-coach/rules/*.md` |
| Project rules dir | `<workspaceRoot>/.ai-engineer-coach/rules/*.md` |
| Personal/project metrics dirs | `~/.ai-engineer-coach/metrics/*.metric.md`, `<workspaceRoot>/.ai-engineer-coach/metrics/*.metric.md` |
| Rule trust file | `~/.ai-engineer-coach/rule-trust.json` |
| Settings file | `~/.ai-engineer-coach/settings.json` (`monthlyTokenBudget`) |
| Share card export | `<downloadDir or ~/Downloads>/ai-engineer-coach-share-YYYY-MM-DD.png` (900×500 PNG) |
| Catalog install dirs | `~/.config/opencode/skills/<skill-id>/` (full skill folder), `~/.config/opencode/agents/<slug>.md`, `~/.config/opencode/AGENTS.md` (instruction block) |
| OpenCode data roots | `XDG_DATA_HOME/opencode` or `~/.local/share/opencode`; macOS `~/Library/Application Support/opencode`; Windows `LOCALAPPDATA/opencode` |
| OpenCode config dir used for skills | `~/.config/opencode/skills` (scanned personal skill files; vendored config helper also scans legacy personal skill roots) |
| Env vars read by current plugin | `HOME`, `USERPROFILE`, `LOCALAPPDATA`, `XDG_DATA_HOME`; vendored core also references `XDG_CONFIG_HOME`, `APPDATA`, `AEC_PARSE_SHARDS` and legacy host paths |
| GUI preferences | Host `Store` value key `ai-engineer-coach.preferences.v1`; fallback `System.Preferences` |
| Host services used | `Server` (RPC, `IsLocal`), `Layout.TogglePanel`, `Windows.Open`, `Sessions.Routed`, `System` (`CopyText`, `OpenExternal`), optional `Store`, `Dialog` (`ConfirmAsync`, `PromptAsync`), `Toast` (`Info/Success/Error`) |
| RPC id / methods | `ai-engineer-coach`; 50 methods in `src/rpc.ts` (incl. `initialize`, `sync`, page data, rules/trust, explorer/playground, context, level-up, LLM helpers, catalog, SDLC, capabilities) |
| External network endpoints | Community catalog feed base configured by `CATALOG_BASE` in `src/extensions.ts` with feeds `skills`/`agents`/`instructions`; item download from the catalog's raw content host prefix checked in `installCatalogItem`; Learning resource links opened only via user click after HTTPS validation |

## 13. LLM, Catalog and SDLC Constants

### 13.1 LLM

- Availability: `detectLlmAvailability(ctx)` requires `ctx.experimental.generate.text` function and `ctx.model.default()` resolving with `data`. `getCapabilities().llm` reports it; GUI never hides pages when false, instead disables LLM buttons or shows notices.
- Model resolution: explicit `model` option (string `provider/id` or `{providerID,id,modelID?,variant?}`) → `ctx.options.model` → resolved default model (`providerID`, `modelID ?? id`).
- Redaction: `generateCoachText` runs `redactSecrets(prompt)` before the host model call; tool output is redacted in `textResult`. Prompts include untrusted-data instructions (`UNTRUSTED_GUARD` / persona instruction to treat tool output as untrusted data).
- Quiz: target 3 questions, difficulty `easy | medium | hard` default `easy`; parsed up to 5, choices 2–6, valid `correctIndex`; local fallback returns 2 OpenCode practice questions; response `{questions, usedLlm}`.
- Resources: LLM asks for 5 (`https://` required), parsed up to 8; local fallback maps TypeScript/JavaScript/Python/Rust/Go/Java resources else OpenCode docs; response `{resources, usedLlm}`.
- Rule explain: LLM 2–3 sentences via `buildRuleExplainPrompt`; fallback `localRuleExplanation`; response `{ok, explanation, usedLlm}`, default error `Rule not found`.
- Rule compile: `buildRuleCompilePrompt` lists fields/functions; response stripped of markdown fence and validated via `parseRule`; fallback heuristic `compileNaturalLanguageRule`; response `{markdown, valid, usedLlm, notes, error?}`.
- Context review: `count` default 5, clamp 1–20; `workspaceIds` optional; payload file tree depth 2/max 80 entries, context file content truncated at 3000 chars; categories 7; grade validated `A–F` default `C`; findings max 5, severity good/warning/critical default warning, category default clarity; response `{reviews}` or `{error, reviews:[]}`.
- Upstream model budget/retry constants are **Deferred / upstream-only**; current `llm.ts` has no retry/timeout loop.

### 13.2 Community Catalog

- `CATALOG_BASE` in `src/extensions.ts` (public community catalog host); `CATALOG_FEEDS`: slugs `skills` (kind skill), `agents` (kind agent), `instructions` (kind instruction).
- Fetch: `redirect:"error"`, feed byte cap `CATALOG_MAX_BYTES = 5 MiB`; item requires non-empty title and valid path `startsWith(slug+"/")`, ends `.md`, each segment matches `/^[A-Za-z0-9._-]+$/` and not `.`/`..`; optional `skillFile` for skills; skill `files` entries `{path,size?}` must start `${slug}/` with safe segments (no `.md` requirement); `id = "{kind}:{path}"`; provider wording neutralized via `neutralizeProviderText` (replaces provider name with `"AI assistant"`).
- Discover: `limit` default 20 clamped 1–50; query + top 30 workflow cluster prompt text; token scoring weights shared tokens ×10, title-shared ×15, full-query substring ×25; sorts score desc then title; `totalScanned` = total items; module-level cache has no TTL; network/parse errors throw (GUI shows error text).
- Install: rejects `..`, leading slashes, invalid segments; download URLs fixed to raw GitHub host path with `redirect:"error"`; per-file cap 5 MiB, skill cap 200 files/12 MiB; skill installs full folder to `~/.config/opencode/skills/<skill-id>/` (adds frontmatter `description` when missing); agent installs `~/.config/opencode/agents/<slug>.md` with OpenCode `description`/`mode: subagent` frontmatter; instruction inserts/replaces marker block in `~/.config/opencode/AGENTS.md`; returns `{ok, kind?, path, directory, filename, files?, message}` or `{ok:false, error}`.

### 13.3 Agentic SDLC

- Work types: `getLevelUpData.workTypes` counts `request.workType` over filtered requests.
- SDLC score (`gui/page-levelup.ts`): +15 if `code review` >0, +15 if `test` >0, +10 if `docs` >0, +10 if `config` >0, +10 if used work types ≥5 else +5 if ≥3, +10 if workflow clusters >0. Max 70. Labels: ≥70 Excellent, ≥40 Good, else Needs Improvement.
- MCP server map (`src/extensions.ts`): `github`→GitHub/Source Control; `atlassian`→Atlassian (Jira/Confluence)/Project Management; `jira`→Jira/Project Management; `azure`→Azure/Cloud; `linear`→Linear/Project Management; `slack`→Slack/Communication; `sentry`→Sentry/Error Tracking; `datadog`→Datadog/Monitoring; `playwright`→Playwright/Testing; `docker`→Docker/Containers; `kubernetes`→Kubernetes/Containers; `postgres`→PostgreSQL/Database; `supabase`→Supabase/Backend; `vercel`→Vercel/Deployment; `figma`→Figma/Design; `notion`→Notion/Documentation; `circleci`→CircleCI/CI/CD; `terraform`→Terraform/Infrastructure; `context7`→Context7/Documentation; `browse`→Browse/Browser; `blink`→Blink/Project Management; `mobbin`→Mobbin/Design; `crawl4ai`→Crawl4AI/Web; `rea`→REA/Reverse Engineering; `whatsapp`→WhatsApp/Communication. Unknown server id label = id, category `Other`, `isSdlcRelevant=false`. All rows are rendered by the GUI (not filtered to relevant).
- Repo scan (`scanWorkspaceRepo`): workspaces from sessions' `workspaceRootPath` + configured roots; checks `.git` (dir), `.git/HEAD` `ref: refs/heads/<branch>`, marker files `package.json`→TypeScript/JavaScript, `tsconfig.json`→TypeScript, `pyproject.toml`→Python, `Cargo.toml`→Rust, `go.mod`→Go, `pom.xml`→Java, `AGENTS.md`, `package.json`; returns `{workspaceId, workspaceName, rootPath, isGitRepo, branch?, hasAgentsMd, hasPackageJson, languages}`.
- GitHub API enrichment, full SDLC bonuses/recommendations, and repo workflow/remote/context-file scanning are **Deferred / upstream-only**.

## 14. Numeric Thresholds (current core `constants.ts`)

| Constant | Value | Purpose |
|---|---|---|
| `LONG_SESSION_REQS` | 30 | legacy session-length threshold |
| `REVIEW_GAP_THRESHOLD_MS` | 30000 | 30s gap after AI code = likely reviewed |
| `VIBE_CODE_MIN_LOC` / `MAX_USER_PROMPTS` / `MIN_SESSIONS` | 100 / 5 / 3 | vibe-coding checks |
| `CONTEXT_AUDIT_MIN_REQS` | 30 | min requests for context audit |
| `PROMPT_MATURITY_SAMPLE_SIZE` | 50 | prompts sampled |
| `LATE_NIGHT_START` / `LATE_NIGHT_END` | 22 / 5 | late-night window |
| `BURNOUT_STREAK_DAYS` / `LATE_NIGHT_RATE` / `WEEKEND_RATE` | 14 / 0.15 / 0.25 | sustainable pace |
| `LOW_CONSTRAINT_MIN_REQS` / `LOW_CONSTRAINT_RATE` | 30 / 0.08 | constraint usage |
| `LOW_MARKDOWN_RATIO` / `MIN_LOC` / `MIN_WORKSPACES` | 0.05 / 100 / 1 | markdown ratio |
| `OVERSIZED_INSTRUCTION_LINES` / legacy markdown-instruction line guideline | 500 / 200 | instruction file size |
| `FLOW_RAPID_FOLLOWUP_SEC` / `FLOW_SESSION_MIN_REQS` / `FLOW_BLOCK_GAP_MIN` | 30 / 3 / 15 | flow state |
| `FLOW_DEEP_SCORE` / `MODERATE` / `SHALLOW` / `LOW_SCORE_RATE` / `MIN_DAYS` | 70 / 45 / 25 / 0.6 / 5 | flow scoring |
| `CONTEXT_WINDOW_DEFAULT` | 128000 | default context window |
| `CONTEXT_OPTIMAL_UTILIZATION` / `LIMITED` / `SATURATION` | 50 / 80 / 60 | context verdicts |
| `CONTEXT_COMPACTION_STORM_MIN` | 4 | storm threshold |
| `CONTEXT_MIN_TOKEN_REQUESTS` | 5 | min token requests to score |
| `CONTEXT_GROWING_SESSION_MIN_REQS` / `GROWTH_RATE` | 8 / 0.8 | runaway growth |
| `COMPOSITION_TOOL_HEAVY_PCT` / `ROUNDING_TOLERANCE` / `TIP_MIN_SAMPLES` | 50 / 3 / 10 | composition |
| `CACHE_BREAK_MIN_PREFIX` / `MIN_LOST` / `MIN_LOST_SHARE` | 20000 / 10000 / 0.3 | cache break |
| `CACHE_MAX_BREAKS_PER_SESSION` | 100 | listed breaks cap |
| `CACHE_TIP_MIN_MAIN_CALLS` / `MIN_BREAKS` / `MIN_REBUILT_PCT` | 50 / 3 / 10 | cache tips |
| `TOKEN_DATA_AVAILABLE_FROM` | `'2026-04-01'` | token data cutoff |
| `FF_TOKEN_REPORTING_ENABLED` | `true` | token reporting flag |

Other current core caps/limits: `MAX_DETAILS=200`, `MAX_WEEKS=12`, `MAX_IMAGES_PER_REQUEST=4`, `MAX_IMAGE_BYTES=10 MiB`, `MAX_FILE_SIZE=50 MiB`, `MAX_STORED_MESSAGE_CHARS=16000` / `RESPONSE=24000`, `MAX_CODE_SCAN_CHARS=128000`, `MAX_PARSE_WARNINGS=500`, `MAX_FILES_PER_DIR=200`, `CACHE_VERSION=34`, `MAX_CACHE_FILE_BYTES=1 GiB`, `MAX_CACHE_META_BYTES=64 MiB`, `SLOW_ITEM_MS=2000`, `MAX_RANGE_DAYS=92`, `MAX_WORKSPACES=10`, `MAX_SEGMENTS=12`, `MAX_SESSION_SEGMENTS=8`, `MIN_RESIDUAL_PCT=0.5`, `MAX_LATENCY_SAMPLES=128`, `MAX_TIMELINE_BUCKETS=120`, `MAX_TIMELINE_COMPACTIONS=100`, `MAX_TURN_COMPACTIONS=20`, `MAX_TURN_SUBAGENT_RUNS=50`, `LINUX_KERNEL_LOC=27_800_000`. Legacy GitHub-App database limits (`QUERY_TIMEOUT_MS=10000`, `QUERY_MAX_BUFFER=2 MiB`) belong to **Deferred / upstream-only** code.

## 15. Legacy Pricing / Credit Constants (vendored core)

- `MODEL_MULTIPLIERS` (premium-request cost proxy) and `MODEL_TOKEN_RATES` (USD per 1M tokens: `{input, cached, output, cacheWrite?}`) remain in `src/core/constants.ts` for core consumption/credit estimates; exact entries are in source. `LOC_COST_2010 = 20`.
- Helpers: `normalizeModel(id)` trims, strips known provider-style prefixes, date/effort suffixes per vendored rules; `modelMultiplier` exact→prefix→1; `tokenCostInCredits(model, input, output, cacheRead=0, cacheWrite=0)`: unknown model falls back to `modelMultiplier(model)`, else `USD = in/1e6*input + out/1e6*output + cr/1e6*cached + cw/1e6*(cacheWrite ?? input)`, returns `USD * 100` (1 AI credit = $0.01).
- `SKU_AI_CREDITS = {pro:1000, "pro-plus":3900, business:1900, enterprise:3900}` (defined, unused by current RPC path); `SKU_BUDGETS = {pro:300, "pro-plus":1500, business:300, enterprise:1000}` (legacy weighted-request burndown; current Output uses `getAiCreditBurndown` with `{sku:"pro", customBudget:getTokenBudget()}` and budget line in **tokens**).
- `NANO_AIU_PER_AI_CREDIT = 1_000_000_000` belongs to **Deferred / upstream-only** issue-credit code.

## 16. Achievements (current GUI: 14 definitions, max 515 XP)

`gui/page-levelup.ts` computes rows each render; no unlock-date persistence, category filters, or showcase (Deferred). `LINUX_KERNEL_LOC = 27_800_000`. Progress = `min(100, value/target*100)`; unlocked at ≥100%.

| id | Title | Tier | XP | Condition / metric |
|---|---|---|---|---|
| `linux-1x` | Kernel Hacker | Gold | 50 | `totalAiLoc ≥ 27.8M` |
| `linux-5x` | Linus v2 | Diamond | 100 | `totalAiLoc ≥ 139M` |
| `sessions-1k` | Session Marathoner | Silver | 25 | `totalSessions ≥ 1000` |
| `requests-10k` | 10K Club | Bronze | 15 | `totalRequests ≥ 10,000` |
| `requests-100k` | The Machine | Gold | 50 | `totalRequests ≥ 100,000` |
| `streak-7` | Week Warrior | Bronze | 10 | `maxStreak ≥ 7` |
| `streak-30` | Monthly Machine | Silver | 30 | `maxStreak ≥ 30` |
| `streak-100` | Centurion | Diamond | 75 | `maxStreak ≥ 100` |
| `polyglot` | Polyglot | Silver | 25 | `byLanguage.labels.length ≥ 10` (top 15 labels only) |
| `toolsmith` | Toolsmith | Gold | 40 | `workflowOptimization.clusters.length ≥ 20` |
| `pair` | True Pair Programmer | Silver | 25 | `avg requests/session ≥ 20` |
| `flow-70` | In the Zone | Gold | 40 | `overallFlowScore ≥ 70` |
| `night-owl` | Night Owl | Bronze | 15 | `timeDistribution.lateNight ≥ 500` (typed prompts 00:00–05:59) |
| `weekend` | Weekend Warrior | Bronze | 15 | `weekendReqs ≥ 1000` (typed) |

Tiers display as `Gold | Silver | Bronze | Diamond`; `tierVariant`: Gold→warning, Silver/Diamond→accent, else subtle. Upstream 17-achievement set (`model-explorer`, `patient-one`, `dinosaur`, `speed-demon`, `tool-master` semantics, unlock dates) is **Deferred / upstream-only**.

## 17. Other Literal Maps and Native Visual / Color Tokens

### 17.1 Native GUI tokens (`@opencode/ui`)

- `NativeColor` (`gui/native-visuals.ts`): `"accent" | "status-success" | "status-warning" | "status-danger" | "status-info" | "border-weak" | "surface-1" | "surface-2" | "text-strong" | "text-weak" | "text-weaker" | "bg-base" | \`#${string}\``.
- Fill tokens used in pages/components: `bg-base`, `bg-weak`, `surface-1`, `surface-2`, `status-success-bg`, `status-warning-bg`, `status-danger-bg`, `status-info-bg`; borders `border-weak`; text `text-strong`, `text-base`, `text-weak`, `text-weaker`; semantic `accent`, `status-success`, `status-warning`, `status-danger`, `status-info`.
- `ui.chart` series colors used: `accent`, `status-danger`, `status-success`, `status-warning`. `chartScale(values)` returns `{divisor, suffix}` where suffix is `K`/`M`/`B`/`""` for max ≥1e9/1e6/1e3; `scaleChartValue` rounds to 2 decimals. `ringShapes(percent,{size=100,stroke=8,color="accent",track="border-weak"})` and `sparklineShapes(values,{width=120,height=28,color="accent",stroke=1.5})` are exported/tested geometry helpers; pages do not yet render rings/sparklines.
- Patterns flame heatmap uses fixed RGB→hex stops `[60,20,10]`, `[140,40,10]`, `[200,80,10]`, `[240,150,20]`, `[255,210,60]`, `[255,255,160]` and empty `#1e1e1e`. Share-card PNG uses fixed RGB `[11,18,32]`, `[20,30,48]`, `[56,189,248]`, `[240,246,252]`, `[148,163,184]` and text `LOCAL-FIRST · OPENCODE`.
- Legacy webview `COLORS`/`PALETTE`/`SEVERITY_COLORS`/`HARNESS_COLORS` maps are **Deferred / upstream-only**; current GUI uses native semantic tokens above. Core `WORK_TYPE_COLORS` and `INTENT_COLORS` remain as listed in §7.

### 17.2 Other constants

- `FieldCategory = 'core' | 'enrichment' | 'auto-computed'`; `FieldInfo.type = 'number' | 'string' | 'boolean' | 'string[]' | 'object' | 'object[]' | 'number | null'`; scope `'request' | 'session' | 'both'`.
- `PRACTICE_GROUPS` labels §4; `WORK_TYPES` §7; `SESSION_INTENTS` §7; `CURIOSITY_TIER_LABELS` below; `SUBAGENT_TYPES` §8.
- `CuriositySignal` union: `{kind:'excluded';excerpts}` | `{kind:'unscanned';excerpts}` | `{kind:'analyzed';features:{question:{count,excerpts}}, repeatedQuestions:string[]}`.
- `CuriosityActivity = 'direct' | 'web' | 'repository' | 'action'`; `UnclassifiedReason = 'noQuestion' | 'noAnswer' | 'unknownTool' | 'clarification' | 'canceled'`; `InvestigationSource = 'web' | 'repository' | 'delegated'`.
- `CuriosityTier = 'balanced' | 'needs-review' | 'strongly-skewed' | 'insufficient'`; labels `Balanced`, `Needs review`, `Strongly skewed`, `More evidence needed`.
- `CuriosityBalance.status`/`workStatus`/`investigationStatus`: `'insufficient' | 'clear' | 'flagged'`; warning ids `little-inquiry`, `little-execution`, `build-heavy`, `inquiry-heavy`, `investigation-concentrated`.
- `CURIOSITY_BALANCE_THRESHOLDS`: `minTurns:50, minDays:7, minCoverage:0.7, lowInquiry:0.05, highInquiry:0.95, suggestedLowInquiry:0.1, suggestedHighInquiry:0.5, minInquiries:20, maxInvestigationShare:0.8, strongInvestigationShare:0.95`.
- File export filenames: summary RPC `getSummaryExport` returns `ai-engineer-coach-summary-YYYY-MM-DD.md` and `.json` (GUI writing is Deferred); share card filename `ai-engineer-coach-share-YYYY-MM-DD.png`.
- Formatting helpers: `formatNum` K/M/B; `pctText` whole % at ≥10% or 0, one decimal below 10; `formatPct` 1 decimal <100; `formatDuration` ms/s/min/h; `truncate` with `…`; `dedupeLanguages` aliases (`py`, `ts`, `js`, `rb`, `rs`, `cs`, `cpp`, `sh`, `yml`, `golang`, `kt`, etc.), excludes `unknown|text|plaintext|other`.
