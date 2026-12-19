# Appendix — API Inventory, Host/Webview Protocol, VS Code Contributions, Network and File Paths

> Sources: `src/core/types/rpc-types.ts`, `src/webview/panel.ts`, `panel-rpc.ts`, `panel-request-service.ts`, `panel-shared.ts`, `panel-catalog.ts`, `panel-llm.ts`, `panel-llm-model.ts`, `src/canvas/host.ts`, `.apm/extensions/ai-engineer-coach/extension.mjs`, `src/mcp/tools.ts`, `src/chat/participant.ts`, `src/extension.ts`, `package.json`, `src/webview/*` (rpc call sites), `src/core/rule-loader.ts`, `src/core/rule-trust.ts`, `src/core/cache-paths.ts`, `src/core/runtime-debug.ts`, `src/summary-export-vscode.ts`.

## 1. Host RPC Methods (`RpcMethodMap` + `ExtensionMethodMap`)

Transport:
- **VS Code**: webview posts `{type:'request', id, method, params}`; host replies `{type:'response', id, data}`; errors are `data = {error: string}`. `getCapabilities`, `openExternal`, `showOutput`, `saveModelBudgets`, `loadModelBudgets` are handled before the data-ready gate (`panel.ts:338-395`); `PanelRequestService` methods are dispatched next; everything else queues in `pendingMessages` until `dataReady` and is then run via `getRpcHandler(method)` (`panel-rpc.ts:1446`), supporting sync and Promise results (Promise rejection → `{error}`).
- **Canvas**: HTTP `POST /rpc` JSON `{id, method, params}` → `{type:'response', id, data}` (`canvas/host.ts:130-180`). `getCapabilities` → `{host:'canvas', llm:false}`; `HOST_STUBS` return empty shapes; `AGENT_ONLY` returns `{error:'This feature requires the local agent in VS Code.'}`; otherwise requires load complete (else `{error: loadError ?? 'Data is still loading.'}`), then `getRpcHandler(method)`.
- **LLM-dependent** = calls `callLlm`/`callLlmJson` (VS Code Copilot LM; uses model selector copilot/auto, 120 s budget, retry). **Network** = fetches GitHub/catalog. **Mock** column: all data is from local logs/SQLite unless marked; page fixtures/tests are not runtime data.

### 1.1 RpcMethodMap (core handlers in `src/webview/panel-rpc.ts` `rpcHandlers`, lines ~760-1433 unless noted)

| Method | Params | Returns | Consumer page(s) | Impl location | Notes |
|---|---|---|---|---|---|
| `getWorkspaces` | `undefined` | `{id,name,recent?,harnesses?}[]` | `app.ts`, `page-skills.ts` | panel-rpc:761 | local logs index |
| `getHarnesses` | `undefined` | `string[]` | `app.ts` | :762 | local |
| `getHarnessBreakdown` | `DateFilter \| undefined` | `{labels, sessions[], requests[]}` | page-dashboard | :763 | local |
| `getDailyActivity` | `DateFilter` | `DailyActivity` | dashboard, achievements, peers | :764 | local |
| `getWorkspaceBreakdown` | `DateFilter` | `WorkspaceBreakdown` | dashboard, learning | :765 | local |
| `getHourlyDistribution` | `DateFilter` | `HourlyDistribution` | achievements | :766 | local |
| `getHeatmap` | `DateFilter` | `HeatmapData` | patterns | :767 | human turns only |
| `getCodeProduction` | `DateFilter` | `CodeProductionData` | app, dashboard, achievements, learning, output, peers | :768 | local |
| `getConsumption` | `DateFilter` | `ConsumptionData` | achievements (+ hidden token usage) | :769 | **feature flag** `FF_TOKEN_REPORTING_ENABLED=false` → `{error:'Token reporting is temporarily disabled'}` |
| `getBurndown` | `{config: BurndownConfig; filter?: DateFilter}` | `BurndownData` | (burndown page hidden) | :770 | feature-flag gated; config validated (`validateBurndownConfig`) |
| `getAiCredits` | `DateFilter` | `AiCreditData` | page-burndown, page-output | :774 | feature-flag gated |
| `getAiCreditBurndown` | `{config, filter?}` | `AiCreditBurndownData` | page-burndown | :775 | feature-flag gated |
| `getTokenCoverage` | `DateFilter` | `TokenCoverageData` | (none found in webview) | :779 | feature-flag gated |
| `getTimelineData` | `{filter?: DateFilter} \| undefined` | `TimelineDataset` | page-timeline | :780 | local; scrubbed labels |
| `getTimelineSessionText` | `{sessionId, scope: TimelineTextScope}` | `TimelineSessionText \| TimelineTextSuperseded \| null` | page-timeline | :800 | reads full session on demand in parse worker (`loadTimelineTextFromDisk`), scrubbed; validates scope; uses source from `sessionSourceIndex` |
| `getSessions` | `{page, pageSize, filter?, search?}` | `SessionList` | achievements, sdlc | :781 | pageSize clamped? [TBC] |
| `getSessionDetail` | `{sessionId}` | `Session \| null` | page-curiosity | :787 | async; loads full session from disk with source reload (`loadSessionTimelineText`/`loadSessionFromDisk` pattern; detail text not scrubbed via same path? [TBC]) |
| `getWorkLifeBalance` | `DateFilter` | `WorkLifeBalanceResult \| null` | achievements, patterns, peers | :810 | local |
| `getAntiPatterns` | `DateFilter` | `AntiPatternData` | app, dashboard, achievements, antipatterns, peers | :811 | local rule engine; skips IDE rules for non-local harnesses |
| `getHarnessComparison` | `DateFilter` | `HarnessComparisonData` | (none found in webview; MCP tool uses analyzer directly) | :812 | local |
| `getParserCoverage` | `undefined` | `ParserCoverageData` | page-dsl-reference | :813 | local |
| `getParserPreview` | `{focusField?} \| undefined` | `ParserPreviewData` | page-dsl-reference | :814 | local |
| `getWorkflowOptimization` | `DateFilter` | `WorkflowOptimizationData` | dashboard, achievements, skills, workflows | :815 | local |
| `getStats` | `DateFilter` | `StatsResult` | app, dashboard, achievements, peers | :816 | local |
| `getGitHubAppMetrics` | `undefined` | `GitHubAppSnapshot` | app.ts | :817 | reads `~/.copilot/data.db` + `session-store.db` via sqlite3 CLI; statuses absent/unavailable/ready |
| `getGitHubAppIssueCredits` | `undefined` | `GitHubAppIssueCreditsSnapshot` | app.ts | :818 | same DBs |
| `getConfigHealth` | `DateFilter` | `ConfigHealthData` | page-config | :819 | scans workspace files on disk |
| `getInsights` | `DateFilter` | `InsightsData` | page-insights | :820 | local |
| `getCuriosity` | `CuriosityFilter \| undefined` | `CuriosityData` | page-curiosity | :821 | local |
| `getFlowState` | `DateFilter` | `FlowStateData` | learning, peers | :825 | local |
| `getContextManagement` | `{filter?: DateFilter} \| undefined` | `ContextManagementData` | page-context-mgmt | :826 | local |
| `getWorkspaceContextSessions` | `{workspaceId, filter?, rangeMatch?}` | `WorkspaceContextSessionsData` | context-mgmt, context-composition-drilldown | :827 | local |
| `getContextRangeAvailability` | `{filter?}` | `{rangesWithTokens, matchingSessions, sessionsWithRequestTokens, harnessesWithoutRequestTokens}` | page-config | :841 | local |
| `getPromptCache` | `{filter?}` | `PromptCacheData` | page-prompt-cache | :842 | local |
| `getPromptCacheSessions` | `{workspaceId, harness?, filter?}` | `PromptCacheSessionsData` | prompt-cache-session | :843 | local |
| `getSessionTimeline` | `{sessionId}` | `SessionTimelineData \| null` | prompt-cache-session, context-session-timeline | :850 | local |
| `getTokenTypes` | `{filter?}` | `TokenTypesData` | page-token-types | :854 | local |
| `getCalendarActivity` | `DateFilter` | `CalendarActivityData` | patterns, peers | :855 | local |
| `getProjectOverview` | `DateFilter` | `ProjectOverviewData` | patterns | :856 | local |
| `getImageGallery` | `DateFilter` | `ImageGalleryData` | page-image-gallery | :857 | local; images counted only |
| `getSessionImages` | `{sessionId, requestId}` | `{images: string[]}` | page-image-gallery | :858 | async; runs image extraction in parse worker (50 MB/10 MB/4 limits), base64 data URIs |
| `getRuleEditor` | `DateFilter \| Record<string,unknown>` | `unknown` (rules, previews, layers, dateHistograms, pending) | antipatterns, rule-editor | :873 | local; parsed layers info + trust pending |
| `getRulePreview` | `Record<string,unknown>` | `unknown` (RulePreviewStats) | antipatterns, rule-editor | :942 | local |
| `getRuleSource` | `{ruleId}` | `{source: string}` | antipatterns-editor, rule-editor | :957 | reads rule markdown file from allowed dirs |
| `saveRule` | `{markdown, ruleId?}` | `{ok, filePath?, error?}` | antipatterns-editor, rule-editor, rule-playground | :963 | writes personal or project rule file after path allowlist check; local write |
| `updateRuleThreshold` | `{ruleId, key, value}` | `{ok}` | antipatterns, rule-editor | :997 | writes threshold in rule file if allowed/valid |
| `reviewLocalRules` | `undefined` | `{ok, error?}` | antipatterns | :1006 | re-runs trust pending review via extension command? local |
| `generateRule` | `{prompt}` | `{markdown}` | antipatterns-editor, rule-editor | :1152 | **LLM** (Copilot LM), template fallback, retries (`RULE_GENERATION_ATTEMPTS`) |
| `testRuleLive` | `{markdown, filter?}` | `{ok, triggered, occurrences, total, pct, severity, description, suggestion, examples[], error?}` | antipatterns-editor | :1017 | local |
| `explainOccurrence` | `{ruleId, sessionId, filter?}` | `{ok, explanation, error?}` | occurrence-explain | :1049 | **LLM** |
| `getRuleCoverage` | `{filter?}` | `{rules[], workspaces[], matrix, error?}` | antipatterns-heatmap | :1100 | local |
| `getFieldSchema` | `undefined` | `unknown` (`{fields}`) | dsl-reference, rule-playground | :1198 | static |
| `getMetricPrimitives` | `undefined` | `unknown` | (none found) | :1202 | static |
| `getFunctionCatalog` | `undefined` | `unknown` (`{functions}`) | dsl-reference, rule-playground | :1206 | static |
| `getMetricList` | `undefined` | `unknown` (`{metrics}`) | dsl-reference, rule-playground | :1210 | local metrics |
| `evaluateExpression` | `{expr, scope, filter?}` | `unknown` | rule-playground | :1218 | local DSL eval |
| `calibrateRule` | `{ruleId, filter?}` | `unknown` | (none found) | :1247 | local |
| `runRuleTests` | `{ruleId}` | `unknown` | (none found) | :1271 | local inline tests |
| `compileNlRule` | `{prompt, group?, severity?, scope?}` | `unknown` | rule-playground | :1295 | **LLM**? (`compileNlRule` async, likely LLM via generateRule/compile; [TBC] exact) |
| `getDataExplorer` | `{field, filter?}` | `unknown` | data-explorer | :1337 | local |
| `getDataExplorerFields` | `DateFilter \| undefined` | `unknown` | data-explorer | :1311 | local |
| `importRegistryRules` | `{ruleIds?}` | `unknown` | (none found) | :1404 | local (returns built-in rule list, does not import from git) |
| `getRegistryCatalog` | `undefined` | `unknown` | (none found) | :1414 | local (built-in rule metadata) |

### 1.2 ExtensionMethodMap additions (custom handlers)

| Method | Params | Returns | Handler location | Consumer page(s) | Notes |
|---|---|---|---|---|---|
| `openExternal` | `{url}` | `{ok}` or `{error}` | `panel.ts:430-440` (`handleOpenExternal`, before gate); canvas bridge shim opens window | peers, prompt-cache, token-types | HTTPS only, rejects control chars/credentials; in canvas `window.open(..., 'noopener')` |
| `showOutput` | `undefined` | `{ok}` | `panel.ts:346-350` (before gate) | loading banner (shared dialog) | reveals Output channel via `aiEngineerCoach.showOutput` |
| `getCapabilities` | `Record \| undefined` | `HostCapabilities {host:'vscode'\|'canvas', llm:boolean}` | `panel.ts:352-362`; canvas host returns canvas/llm:false | capabilities.ts at startup | probe `isCopilotModelAvailable` 3 s timeout; pushed on `vscode.lm.onDidChangeChatModels` as `{type:'capabilities',host,llm}` only on flip |
| `saveModelBudgets` | `{budgets: Record<string,number>}` | `{ok}` | `panel.ts:443-449` (`handleBudgetMessage`, before gate) | page-burndown | persists `modelBudgets` in `globalState`; canvas stub `{ok:true}` |
| `loadModelBudgets` | `Record \| undefined` | `Record<string, number>` | `panel.ts:450-452` | page-burndown | reads `globalState` default `{}`; canvas stub `{}` |
| `createSkill` | `{prompt}` | `{ok:boolean}` | `panel-request-service.ts:302` | (skills flow) | **LLM**/local? (starts create-skill flow) |
| `generateSkillContent` | `Record<string,unknown>` | `{content, filename}` | `panel-request-service.ts:315` | page-skills | **LLM**; timeout 300 s from webview |
| `generateLearningQuiz` | `Record<string,unknown>` | `{questions: unknown[]}` | `panel-request-service.ts:367` | page-learning | **LLM** JSON (`SCHEMA_QUIZ`), exactly 3 questions, difficulty `easy\|medium\|hard` |
| `generateLearningResources` | `Record<string,unknown>` | `{resources: unknown[]; error?}` | `panel-request-service.ts:531` | page-learning | **LLM** JSON (`SCHEMA_RESOURCES`), https URLs kept |
| `generateCodeComparison` | `Record<string,unknown>` | `{rounds: unknown[]}` | `panel-request-service.ts:385` | page-learning | **LLM** JSON (`SCHEMA_CODE_REVIEW`) |
| `generateDidYouKnow` | `Record<string,unknown>` | `{facts: unknown[]}` | `panel-request-service.ts:480` | page-learning | **LLM** JSON (`SCHEMA_DID_YOU_KNOW`) |
| `exportSummary` | `{filter?: DateFilter} \| DateFilter \| undefined` | `{ok, cancelled?, folder?, markdownPath?, jsonPath?}` | `panel-request-service.ts:249` + `summary-export-vscode.ts` | page-peers | writes `ai-engineer-coach-summary-YYYY-MM-DD.md/.json` to user-chosen folder via `showOpenDialog`; canvas stub `{ok:false,cancelled:true}` |
| `installSkill` | `{filename, content}` | `{ok, path?, error?}` | `panel-request-service.ts:616` | page-skills | writes `~/.agents/skills/<filename>.md` (safe path segments, `.md` only) |
| `installCatalogItem` | `{path, kind?, title?}` | `{content, filename, error?}` | `panel-request-service.ts:646` | page-skills | **network** fetch `raw.githubusercontent.com/github/awesome-copilot/main/<path>` (no redirects, 1 MiB cap); writes `~/.agents/{agents\|skills}/<slug>/<file>.md` |
| `triageSkills` | `Record<string,unknown>` | `{triaged: unknown[]}` | `panel-request-service.ts:685` | page-skills, page-dashboard | **LLM** JSON (`SCHEMA_TRIAGE`), clusters ≤200 |
| `discoverCatalog` | `Record<string,unknown> \| undefined` | `{items, totalScanned}` | `panel-request-service.ts:759` + `panel-catalog.ts` | page-skills, page-dashboard | **network** feeds `https://awesome-copilot.github.com/data/{skills,agents,instructions}.json`, 5 MiB cap each |
| `triageCatalog` | `Record<string,unknown>` | `{items}` | `panel-request-service.ts:772` | page-skills, page-dashboard | **LLM** JSON (`SCHEMA_CATALOG_PICKS`) |
| `reviewContextFiles` | `{workspaceIds: string[], count?: number}` | `{reviews?, error?}` | `panel-request-service.ts:860` | page-config | **LLM** JSON (`SCHEMA_CONTEXT_REVIEW`), reads workspace files; posts `event` `reviewProgress` phases |
| `getWorkspaceDeps` | `{limit?: number} \| undefined` | `{deps: {workspace, dependencies[], devDependencies[]}[]}` | `panel-request-service.ts:582` | page-learning | reads `<workspaceRoot>/package.json`; canvas stub `{deps:[]}` |
| `getSdlcToolAnalysis` | `{filter?: DateFilter}` | `{mcpServers: unknown[]}` | `panel-request-service.ts:1243` | page-sdlc, page-experiments | counts tools starting `mcp_<serverId>_`, maps server IDs to labels/categories; canvas stub `{mcpServers:[]}` |
| `getSdlcRepoScan` | `Record<string,unknown> \| undefined` | `{repos: unknown[]}` | `panel-request-service.ts:1318` | page-sdlc | scans workspace roots for `.git/config` remote, `.github/agents`, `copilot-setup-steps.yml`, `copilot-instructions.md`, `.github/workflows`, `.github/aw`; canvas stub `{repos:[]}` |
| `getSdlcGitHubData` | `{owner, repo, requestAuth?}` (or `owner:'_auth_'` probe) | `{authRequired}` or `{copilotPrs, codingAgentRuns, agentTasks, collaborators}` | `panel-request-service.ts:1334-1387` | (SDLC GitHub panel; no current webview rpc call found) | **network + auth** GitHub API with VS Code `github` auth session scopes `['repo','read:org']` (`createIfNone: requestAuth`); canvas stub `{}` |

**Canvas host special sets** (`src/canvas/host.ts`):
- `AGENT_ONLY`: `createSkill`, `generateSkillContent`, `generateLearningQuiz`, `generateLearningResources`, `generateCodeComparison`, `generateDidYouKnow`, `installSkill`, `installCatalogItem`, `triageSkills`, `discoverCatalog`, `triageCatalog`, `reviewContextFiles`, `explainOccurrence`, `generateRule` → error `"This feature requires the local agent in VS Code."`.
- `HOST_STUBS`: `exportSummary` → `{ok:false,cancelled:true}`, `getWorkspaceDeps` → `{deps:[]}`, `getSdlcToolAnalysis` → `{mcpServers:[]}`, `getSdlcRepoScan` → `{repos:[]}`, `getSdlcGitHubData` → `{}`, `loadModelBudgets` → `{}`, `saveModelBudgets` → `{ok:true}`.
- Canvas `dispatchRpc` tries `getCapabilities`, stubs, AGENT_ONLY, then readiness and `getRpcHandler` (so all pure analysis RPCs work in canvas; `openExternal` handled in the HTML bridge shim in-page, not through `/rpc`).

## 2. Host ↔ Webview Message Protocol

| Message | Direction | Shape / fields | Trigger / consumer |
|---|---|---|---|
| `ready` | webview → host | `{type:'ready'}` | Webview posts after message listener attached (`initMessageListener` microtask). Host sets `pageLoaded`, re-sends pending error page or last `progress` or `dataReady`; canvas opens SSE `/events` only on `ready`. |
| `request` | webview → host | `{type:'request', id: string, method: ExtensionMethodName, params?: object}` | `rpc()` in `shared.ts`; ids are incremented strings; timeout 120 s (300 s for LLM methods). Host checks `isRequestMessage` (id, method strings; params object). |
| `response` | host → webview | `{type:'response', id, data}` | Every request; `data` may be `{error: string, ...}`; webview treats any `data.error` as rejected Promise. |
| `progress` | host → webview | `{type:'progress', phase: number, detail?: string, pct: number, sessions?, linesOfCode?, toolCalls?, imagesAnalyzed?, filesEdited?, requests?, workspacePlan?: string[], workspaceDone?: string, item?: LoadItem, telemetry?: ParseTelemetry}` | Host throttled `sendRaw` (250 ms throttle; immediate on phase change/workspacePlan/workspaceDone/pct≥100) from parse worker progress; forwarded by `initMessageListener` `onProgress`; loading screen renders stepper, grid, telemetry, counters. `LoadItem` fields: kind, index, total, folder, path, ms?, sessions?, status. `telemetry`: rssMB, heapUsedMB, heapLimitMB, fileBufMB, cpuPct, skippedFiles, skippedLines. |
| `dataReady` | host → webview | `{type:'dataReady', currentWorkspace: string, skippedFiles: number, skippedLines: number}` | After parse + analytics warm-up complete; triggers page render and skipped-history banner; replays on `ready`. |
| `capabilities` | host → webview (push) | `{type:'capabilities', host:'vscode'\|'canvas', llm: boolean}` | Pushed only when `vscode.lm.onDidChangeChatModels` flips availability after initial probe; webview toggles `llm-unavailable` class on document root (CSS shows/hides `.llm-only`/`.llm-fallback`). |
| `event` | host → webview | `{type:'event', method: string, data: unknown}` | `postEvent()` in `panel-shared.ts`; used for `method:'reviewProgress'` with `{phase:'start', workspaces:[{id,name}]}` and further progress during `reviewContextFiles`. |
| Sidebar messages | sidebar view → extension | `{command: string}` | Only allowlisted `aiEngineerCoach.open\|reload\|showReleaseNotes` executed (`panel-sidebar.ts`). Sidebar HTML rendered by host; button clicks post commands; harness list from `sidebar-stats.json`. |

Budget messaging is `saveModelBudgets`/`loadModelBudgets` request methods handled in `panel.ts:handleBudgetMessage` (not separate message types). "showOutput" and "openExternal" are likewise request methods.

## 3. VS Code Contributions (`package.json`)

- `name`: `ai-engineer-coach`; `displayName`: `AI Engineer Coach`; `version`: `0.1.0`; `engines.vscode`: `^1.125.0` (AGENTS.md mentions `^1.120.0` — discrepancy; package.json is authoritative).
- `activationEvents`: `onCommand:aiEngineerCoach.open`, `.reload`, `.exportSummary`, `.reviewLocalRules`, `.showReleaseNotes`, `onView:aiEngineerCoach.welcome`.
- `contributes.commands`:
  | Command | Title | Icon |
  |---|---|---|
  | `aiEngineerCoach.open` | AI Engineer Coach: Open Dashboard | `$(graph)` |
  | `aiEngineerCoach.reload` | AI Engineer Coach: Reload Data | `$(refresh)` |
  | `aiEngineerCoach.exportSummary` | AI Engineer Coach: Export Summary | `$(export)` |
  | `aiEngineerCoach.reviewLocalRules` | AI Engineer Coach: Review Local Rule Approvals | `$(shield)` |
  | `aiEngineerCoach.showReleaseNotes` | AI Engineer Coach: What's New | `$(megaphone)` |
  - Additional internal registered command: `aiEngineerCoach.showOutput` (`extension.ts:118`, not contributed in package.json).
- `contributes.configuration`: title `AI Engineer Coach`; property `aiEngineerCoach.showReleaseNotesAfterUpdate` (boolean, default `true`, scope `application`, description about showing changelog notification on newer dated changes).
- `contributes.viewsContainers.activitybar`: `{id:'aiEngineerCoach', title:'AI Engineer Coach', icon:'$(graph)'}`.
- `contributes.views.aiEngineerCoach`: `{id:'aiEngineerCoach.welcome', name:'Dashboard', type:'webview'}` (sidebar Dashboard view).
- `contributes.chatParticipants`: `{id:'aiEngineerCoach.aicoach', fullName:'AI Engineering Coach', name:'aicoach', description:'Your AI coding coach — analyze usage patterns, get improvement tips, and track progress', isSticky:true, commands: [{summary,...},{improve,...},{compare,...},{flow,...}]}` (slash commands with descriptions in package.json; default prompts in `chat/participant.ts`).
- `capabilities.untrustedWorkspaces`: `{supported:'limited', description:'In untrusted workspaces, project-level rules and metrics (.ai-engineer-coach/) are not loaded. Built-in and personal rules still work.'}`.
- `contributes.languageModelTools`: 13 tools (see §4).
- Runtime dependencies (package.json): `chart.js`, `chartjs-chart-treemap`, `compromise` (NLP curiosity), `htm`, `leo-profanity`, `preact`, `zod`.

## 4. LLM Tools (13) — `package.json` `languageModelTools` + `src/mcp/tools.ts`

All 13 are registered via `vscode.lm.registerTool(name, tool)` (`registerTools`, `src/mcp/tools.ts:207-226`) with tag `ai-engineer-coach`; each invokes corresponding `Analyzer` method then formatter in `src/mcp/formatters.ts`, serializes JSON and **redacts secrets** via `redactSecrets(JSON.stringify(data, null, 2))` at the single egress (`textResult`, `tools.ts:52-55`). Filters schema (`FILTER_SCHEMA`): optional `fromDate`, `toDate` (ISO date strings), `workspaceId`, `harness`. Inputs validated by `parseFilter` (only string fields accepted). Session/repository names masked in `formatTimeline`; formatters generally scrub/summarize.

| Tool name | Display name | Input schema summary | Return format | LLM/data source |
|---|---|---|---|---|
| `aiEngineerCoach_summary` | Coach: Usage Summary | FILTER_SCHEMA | JSON text: session counts, recommendations, top anti-patterns | local analyzer; `getStats`/`getAntiPatterns`-like |
| `aiEngineerCoach_activity` | Coach: Daily Activity | FILTER_SCHEMA | daily requests, LOC, sessions, harness breakdown | local |
| `aiEngineerCoach_credits` | Coach: AI Credits | FILTER_SCHEMA | total credits, per-model, daily trend, top requests; if balance disabled returns error-like text "Token reporting is temporarily disabled" explanation | local (FF token reporting? `tools.ts` lines 91-110 checks `FF_TOKEN_REPORTING_ENABLED` and returns explanation) |
| `aiEngineerCoach_codeProduction` | Coach: Code Production | FILTER_SCHEMA | AI vs user LOC, languages, workspaces | local |
| `aiEngineerCoach_flow` | Coach: Flow State | FILTER_SCHEMA | deep work scores, best hours, follow-up latency, continuity | local |
| `aiEngineerCoach_patterns` | Coach: Anti-Patterns | FILTER_SCHEMA | anti-patterns with severity, group scores, trends | local rule engine |
| `aiEngineerCoach_insights` | Coach: Insights | FILTER_SCHEMA | learning velocity, intent classification, spec-driven rate, prompt maturity, sustainable pace | local |
| `aiEngineerCoach_wellbeing` | Coach: Work-Life Balance | FILTER_SCHEMA | balance score, time distribution, weekend ratio, burnout risk, alerts | local |
| `aiEngineerCoach_workflows` | Coach: Workflows | FILTER_SCHEMA | repeated workflow clusters, frequency, workspaces, draft skill suggestions | local |
| `aiEngineerCoach_harnessComparison` | Coach: Tool Comparison | FILTER_SCHEMA | side-by-side sessions, requests, LOC, models, cancel rates, active days | local |
| `aiEngineerCoach_sessions` | Coach: Sessions | `sessionId?`; `page?` (integer ≥1); `pageSize?` (integer 1..50); `search?`; plus FILTER_SCHEMA | session list or session detail (prompts, models, tools, work types) | local |
| `aiEngineerCoach_contextHealth` | Coach: Context Health | FILTER_SCHEMA | context utilization, compactions, prompt-cache efficiency/causes, config health, agentic readiness, instruction quality per workspace | local |
| `aiEngineerCoach_timeline` | Coach: Timeline | `date?` (YYYY-MM-DD; defaults latest active day) + FILTER_SCHEMA | autonomy/delegation: agent time, human vs automated turns, unattended work, waits, peak parallel sessions, session families with credits and log-derived verdicts; session/repo names always masked | local |

Chat participant `@aicoach` (`chat/participant.ts`): uses the same 13 tools as `vscode.LanguageModelChatTool[]`, max 8 tool rounds, history capped at 12,000 chars; slash commands `summary|improve|compare|flow` with default prompts; system prompt in `chat/system-prompt.ts`.

## 5. External Network Endpoints and Auth

| Endpoint | Method | Auth / headers | Caller / purpose | Notes |
|---|---|---|---|---|
| `https://awesome-copilot.github.com/data/skills.json`, `/data/agents.json`, `/data/instructions.json` | GET | none; `redirect:'error'` | `panel-catalog.ts:fetchCatalogFeed` via `discoverCatalog` | 5 MiB cap each (`CATALOG_FEED_MAX_BYTES`); validates items: `title` non-empty, `description` string, path must start `<slug>/`, end `.md`, segments `[A-Za-z0-9._-]`; catalog item `url` built as `https://github.com/github/awesome-copilot/blob/main/<path>`; `skillFile` for skills else `path`; cache in memory cleared on reload (`clearCatalogCache`). Feeds only 3 kinds (`skill`,`agent`,`instruction`); `CatalogItemKind` also includes `hook` but no feed. |
| `https://raw.githubusercontent.com/github/awesome-copilot/main/<catalogPath>` | GET | none; `redirect:'error'` | `panel-request-service.ts:646` `installCatalogItem` | Host/path prefix validated (`raw.githubusercontent.com`, path starts `/github/awesome-copilot/`); 1 MiB cap (`CATALOG_MAX_BYTES`); installs file locally. |
| `https://api.github.com/repos/{owner}/{repo}/pulls?state=all&per_page=50&sort=updated&direction=desc` | GET | `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`; `redirect:'error'` | `panel-request-service.ts:1184-1215` `fetchCopilotPrStats` (SDLC GitHub data) | token from `vscode.authentication.getSession('github', ['repo','read:org'], {createIfNone: requestAuth})`; counts PRs authored/assigned/reviewed by Copilot logins (`login` includes `copilot`, `github-actions[bot]`, starts `copilot-swe-agent`). |
| `https://api.github.com/repos/{owner}/{repo}/collaborators?per_page=100` | GET | same standard headers | `panel-request-service.ts:1229-1243` `fetchCollaboratorStats` | returns `[{total: collaborators.length, withCopilot: 0}]` (Copilot per-collaborator count not implemented). |
| `https://api.github.com/repos/{owner}/{repo}/copilot/coding-agent/runs?per_page=100` | GET | `previewHeaders` (same + `X-GitHub-Api-Version: 2026-03-10`) | `panel-request-service.ts:1374-1377` | pass-through `fetchGitHubCount` (array length or `total_count`). |
| `https://api.github.com/repos/{owner}/{repo}/agent-tasks?per_page=100` | GET | `previewHeaders` (`X-GitHub-Api-Version: 2026-03-10`) | `panel-request-service.ts:1378-1381` | pass-through `fetchGitHubCount`. |
| Auth probe `owner='_auth_'` | (no network call; responds `{authRequired:true/false}`) | checks `getGitHubAccessToken(requestAuth)` | `panel-request-service.ts:1334-1359` `handleGetSdlcGitHubData` | returns `{authRequired:true}` when no token; with `requestAuth:true` prompts VS Code GitHub sign-in; `{authRequired:false}` when token obtained. |
| GitHub avatar images `https://github.com/<owner>.png?size=<2×>` | GET (img) | browser session | `webview/page-github-app-issue-credits.ts:26` | allowed in CSP `img-src ... https://github.com https://avatars.githubusercontent.com`; webview loads directly. |
| Sharing links opened via `openExternal` (user click) | navigation | none | `page-peers.ts` | `https://github.com/microsoft/AI-Engineering-Coach`, X intent `https://x.com/intent/tweet?...`, LinkedIn feed share, Reddit submit, HN submitlink; share card download in browser. |
| Docs links (`GUIDE_URL`, etc.) | navigation | none | prompt-cache labels, context/token types views | `https://docs.github.com/en/copilot/tutorials/optimize-ai-usage` (+ `#4-preserve-the-cache`). |
| Copilot LM (`vscode.lm`) | VS Code API | VS Code Copilot auth/session; `COPILOT_LM_JUSTIFICATION`, model selector `{vendor:'copilot', id:'auto'}`, budget 120 s | `panel-llm.ts` `callLlm`/`callLlmJson` used by LLM extension methods and `generateRule`/`explainOccurrence`/`compileNlRule` | Redacts secrets from outgoing messages (`redactMessages`); `UNTRUSTED_DATA_GUARD` prompt prefix + spotlight `^`; retries JSON schema failures. Not network code in extension (delegated to VS Code). |

No other HTTP calls are made in the extension; core analyzers/parsers make none. OAuth/gh CLI token is **not** read for network; only `vscode.authentication` GitHub session. (`gh` config is read only for handle scrubbing.)

## 6. File-System Read/Write Locations

### Read (all read-only)
| Area | Paths | Notes |
|---|---|---|
| VS Code logs | `workspaceStorage` dirs per OS/remote (§data-sources §3.1) | `workspace.json`, `chatSessions/*.{json,jsonl}`, `chatEditingSessions/<id>/state.json` + `contents/<hash>`, `events.jsonl` |
| Copilot CLI/App | `~/.copilot/session-state/*`, `~/.copilot/history-session-state/*`, `~/.copilot/config.json` (handles), `workspace.yaml` sidecars | events + metadata |
| Xcode Copilot | `~/.config/github-copilot/xcode/<machine>/conversations/*.db` | via `sqlite3 -readonly` |
| Claude | `~/.claude/projects/**/*.jsonl` (`<session>/subagents/*.jsonl`) | |
| Codex | `~/.codex/sessions`, `~/.codex/archived_sessions`, `~/.codex/archived-sessions` `**/*.jsonl` | |
| OpenCode | `$XDG_DATA_HOME/opencode`, `~/.local/share/opencode`, `~/Library/Application Support/opencode`, `$LOCALAPPDATA/opencode` → `opencode*.db` or `storage/` | DB via `node:sqlite` read-only |
| GitHub App DB | `$COPILOT_HOME/data.db` (else `~/.copilot/data.db`), `session-store.db` beside it | via `sqlite3 -readonly -json` |
| Workspace scans (config health / context review / SDLC repo scan / context range / config health) | workspace root resolved from `workspace.json`/`workspace.yaml` folder or CLI `cwd`; `.github/copilot-instructions.md`, `.github/agents/`, `.github/workflows/`, `.github/aw/`, `.github/copilot-setup-steps.yml`, `.claude/rules/*.md` (prompt-instruction filter), instruction/CLAUDE/prompt/agent/skill/hook files for Context Health; `.git/config` remote | `resolveWorkspaceRoot(s)` in `panel-request-service.ts:1048-1090`, `scanWorkspaceRepo` 1153+, `parser-vscode-request.ts` instruction file classification |
| Dependency reads | `<workspaceRoot>/package.json` (`getWorkspaceDeps`, quiz ecosystem context) | |
| Rule/metric files | built-in inside extension bundle (`dist/rules`, `dist/metrics`), personal `~/.ai-engineer-coach/{rules,metrics}`, project `<workspaceRoot>/.ai-engineer-coach/{rules,metrics}` | YAML frontmatter markdown; personal/project gated by trust approval |
| Attachments/images | user attachment files in sender logs under trusted roots + workspace root | local regular files only, O_NONBLOCK, magic-byte MIME; no remote/UNC/SVG/FIFO |
| Cache / logs | `~/.copilot-analytics-cache/parsed.json`, `meta.json`, `sidebar-stats.json`, `runtime.log` | runtime.log reads/writes |
| Sidebar/runtime | `~/.copilot-analytics-cache` resolved from `HOME` or `USERPROFILE` | |

### Write (user-invoked or cache)
| Target | Path / API | Trigger | Notes |
|---|---|---|---|
| Parse cache | `~/.copilot-analytics-cache/parsed.json`, `meta.json` (temp + rename, mode 0600; dir 0700) | every parse save (auto), cleared by `clearCache` | worker/cache-write-worker |
| Sidebar stats | `~/.copilot-analytics-cache/sidebar-stats.json` (mode 0600) | after parse completes | `saveSidebarStats` |
| Runtime log | `~/.copilot-analytics-cache/runtime.log` (rotated/truncated at 10 MB) | all runtimeDebug calls | `runtime-debug.ts`; also mirrored to Output channel |
| Rule files | personal `~/.ai-engineer-coach/rules/<id>.md`; project `<workspaceRoot>/.ai-engineer-coach/rules/<id>.md` (metrics similar) | `saveRule`, `updateRuleThreshold` | `inAllowed` check refuses writes outside rules dirs (`panel-rpc.ts:979-983`); rule create via LLM/editor |
| Skill install | `~/.agents/skills/<filename>.md` (single-level filename after `safeJoinUnder`), catalog install `~/.agents/skills/<slug>/<file>.md` or `~/.agents/agents/<slug>/<file>.md` | `installSkill`, `installCatalogItem` | `vscode.workspace.fs.createDirectory/writeFile`; `.md` only, safe segments, no `..` |
| Summary export | user-selected folder via `vscode.window.showOpenDialog` → `ai-engineer-coach-summary-YYYY-MM-DD.md` + `.json` | `exportSummary` RPC or command `aiEngineerCoach.exportSummary` | `vscode.workspace.fs.writeFile` |
| Global state | VS Code Memento: `modelBudgets`, rule trust approval map | saveModelBudgets, rule approve/revoke | not filesystem path controlled by extension (VS Code storage) |
| Canvas state | browser localStorage key `ai-engineer-coach-canvas-state` | `acquireVsCodeApi().setState` in canvas | UI state |
| Canvas build outputs | `dist/webview/app.js`, `app.js.map`, `styles.css`, `dist/canvas-host.cjs` are read | served by canvas host; extension expects build present | not written at runtime |

## 7. VS Code APIs Used

| API | Where | Purpose |
|---|---|---|
| `vscode.commands.registerCommand` / `executeCommand` | `extension.ts`, `panel.ts` | commands listed §3; showOutput |
| `vscode.window.createOutputChannel('AI Engineer Coach')` | `extension.ts:116` | runtime log mirror + parse warnings |
| `vscode.window.createWebviewPanel(viewType 'aiEngineerCoach', title 'AI Engineer Coach', column, {enableScripts:true, retainContextWhenHidden:true, localResourceRoots:[dist]})` | `panel.ts:95-108` | dashboard |
| `vscode.window.registerWebviewViewProvider('aiEngineerCoach.welcome', ...)` | `extension.ts:245`, `panel-sidebar.ts` | sidebar |
| `vscode.window.showWarningMessage/showQuickPick/showInformationMessage/showErrorMessage/withProgress/showOpenDialog` | `extension.ts`, `panel-request-service.ts`, `summary-export-vscode.ts` | trust approval modal/quickpick, export folder picker, progress |
| `vscode.env.openExternal` | `panel.ts:434`, `summary-export-vscode.ts:61` | open HTTPS URL / exported folder |
| `vscode.Uri`, `vscode.workspace.fs.{createDirectory,writeFile}`, `vscode.Uri.joinPath/file` | panel-request-service, summary-export, panel sidebar/panel | skill writes, export, webview URIs |
| `vscode.workspace.workspaceFolders`, `workspace.name`, `workspace.isTrusted`, `workspace.onDidGrantWorkspaceTrust` | extension.ts, panel.ts | root, currentWorkspace, trust gating rules |
| `vscode.lm.onDidChangeChatModels`, `vscode.LanguageModelChat`, `LanguageModelChatMessage`, `vscode.lm.selectChatModels` / `sendRequest` | `panel.ts:78`, `panel-llm.ts`, `panel-llm-model.ts`, `chat/participant.ts` | capability probe, LLM calls, chat participant |
| `vscode.lm.registerTool` | `mcp/tools.ts:223` | 13 LM tools |
| `vscode.chat.createChatParticipant` (via `registerChatParticipant`) | `chat/participant.ts` | `@aicoach` |
| `vscode.authentication.getSession('github', ['repo','read:org'], {createIfNone})` | `panel-request-service.ts:1171` | SDLC GitHub API token |
| `vscode.globalState` (Memento `get/update`) | `extension.ts`, `rule-trust.ts`, `panel.ts` | budget + trust approvals |
| `vscode.Webview.postMessage`, `asWebviewUri`, `onDidReceiveMessage`, `cspSource` | panel/shared/sidebar/html | protocol + CSP |
| `vscode.window.createOutputChannel(...).show` | extension.ts | showOutput |
| `vscode.workspace.getConfiguration('aiEngineerCoach')` | `whats-new-vscode.ts:69` | reads `showReleaseNotesAfterUpdate` (`SHOW_AFTER_UPDATE_SETTING`) |

`globalState` keys: `modelBudgets`; rule trust approval map `aiEngineerCoach.ruleTrust.v1`; `aiEngineerCoach.lastSeenChangesDate` (Whats New tracking, `whats-new-vscode.ts`). Runtime parse also uses `vscode.chat` types (`ChatRequest`, `ChatContext`, `ChatResponseStream`, `CancellationToken`, `ChatResponseMarkdownPart`, `LanguageModelToolCallPart`).

## 8. Canvas HTTP Routes

Source: `src/canvas/host.ts` (Node HTTP handler) and `.apm/extensions/ai-engineer-coach/extension.mjs` (canvas extension wrapper server, `server.listen(0, '127.0.0.1')`, registered with `@github/copilot-sdk/extension` `createCanvas({id:'dashboard', displayName:'AI Engineer Coach', inputSchema:{page: enum['dashboard','curiosity']}, ...})`). Wrapper owns one loopback server; if not built (`dist/webview/app.js` or `dist/canvas-host.cjs` missing), serves setup page.

| Route | Method | Direction/Host | Params | Returns | Trigger / Notes |
|---|---|---|---|---|---|
| `/status` | GET | wrapper server (always) | none | `{built: boolean}` | Setup page polls every 2500 ms to detect build completion; public JSON. |
| `/` or `/index.html` | GET | wrapper when built (else setup HTML) → `canvas.host.handle` | optional query `?page=curiosity` used by canvas `open()` URL (host ignores query and serves same HTML) | `text/html` dashboard shell + bridge shim + canvas CSS vars + `/app.js`; if unbuilt setup guide HTML | Requires build; unbuilt non-root paths get 503 "Build required". |
| `/rpc` | POST | canvas host | JSON body `{id, method, params}` | `{type:'response', id, data}` JSON | Content-Type must be `application/json` else 415. Origin check (`isAllowedRpcOrigin`): Host must be `127.0.0.1`; if Origin present its host must equal Host else 403. Errors become `data:{error}`. Canvas dispatch rules §1. |
| `/events` | GET | canvas host | none | `text/event-stream` (SSE) | Replays last progress (`{type:'progress',...}`) and, if ready, `{type:'dataReady', currentWorkspace}` on connect; then broadcasts progress/dataReady. Opened by bridge shim only after webview sends `ready`. |
| `/app.js` | GET | canvas host static | none | `application/javascript` from `dist/webview/app.js` (404 if missing) | |
| `/app.js.map` | GET | canvas host static | none | `application/json` (`dist/webview/app.js.map`) | |
| `/styles.css` | GET | canvas host static | none | `text/css` from `dist/webview/styles.css` | |
| other | any | wrapper / host | — | unbuilt: 503 `Build required`; built: 404 `Not found` | |

Canvas lifecycle: `host.start()` discovers log dirs (`findLogsDirs()`), spawns `parse-worker` with `execPath: 'node'` (stdio `['ignore',2,2,'ipc']`), forwards progress via SSE, constructs `Analyzer`, calls `warmUp` with phase 4 progress `90 + pct/10`, sends phase 5 pct 100 "Ready", broadcasts `dataReady`. On failure sends progress phase -1 pct 0 with error detail and stores `loadError` for RPC errors. Canvas `HOST_STUBS`/`AGENT_ONLY` above; capabilities always `{host:'canvas', llm:false}`. Canvas hides Skill Finder/Level Up nav (`includeSkillFinder:false, includeLevelUp:false`).

## 9. Mock vs Real / Data Provenance

| Data | Source | Mock? |
|---|---|---|
| Sessions, requests, token, LOC, images, tool usage | Local parser over harness logs/SQLite | Real local data (no mocks; test fixtures only in tests/e2e) |
| Anti-patterns, scores, insights, context, prompt cache, token types, timeline | Local analyzers + rule engine | Real local |
| GitHub App productivity/issue credits | Local `~/.copilot/data.db` + `session-store.db` via sqlite3 | Real local if DBs exist; `absent`/`unavailable` snapshots otherwise |
| Config health / context review | Workspace file scan on disk; review findings via LLM (`reviewContextFiles`) | Local scan real; LLM review optional/absent in canvas |
| Awesome Copilot catalog | Live fetch `awesome-copilot.github.com` feeds; install downloads from raw.githubusercontent.com | Live network; cached in memory only; unavailable offline/error |
| Skill triage/quiz/resources/code comparison/did-you-know/rule generation/occurrence explanation | VS Code Copilot LM (`copilot/auto`) | Live LLM on explicit invocation; canvas returns error; `callLlm` redacts secrets |
| SDLC GitHub data | Live GitHub REST API with user's VS Code GitHub session token | Live authenticated network |
| Share links/avatars/docs links | Browser navigation / image fetch from GitHub | External page resources (CSP allows github images) |
| Parse/analyzer telemetry, runtime.log | Local cache dir only | No telemetry sent anywhere |

## 10. Known Gaps / Discrepancies

- `getConsumption`, `getBurndown`, `getTokenCoverage` are unreachable from webview while `FF_TOKEN_REPORTING_ENABLED=false` (handlers return error); `getHarnessComparison`/`getMetricPrimitives`/`calibrateRule`/`runRuleTests`/`importRegistryRules`/`getRegistryCatalog` exist on host but no current webview rpc call was found (available to other hosts/tests/chat).
- `getSdlcGitHubData` is implemented/registered but no current webview call site found in `page-sdlc.ts` grep.
- `compileNlRule` implementation at `panel-rpc.ts:1295`: exact model call/fallback path `[TBC]`; marked LLM because it compiles natural language to rule markdown alongside `generateRuleMarkdown`.
- `fetchCollaboratorStats` always returns `withCopilot: 0` (placeholder).
- Rule trust `STORAGE_KEY` is `aiEngineerCoach.ruleTrust.v1`; `EXPERIMENT_KEYS` is `['achievements','learning','sdlc','shareCard']`.
