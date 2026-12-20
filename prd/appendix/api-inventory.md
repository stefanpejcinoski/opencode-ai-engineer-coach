# Appendix — API Inventory: OpenCode Desktop Plugin, RPC Contract, Network and File Paths

> Source of truth: `packages/opencode-plugin/src/rpc.ts`, `src/index.ts`, `src/coach-service.ts`, `src/tooling.ts`, `src/extensions.ts`, `src/llm.ts`, `src/trust-store.ts`, `gui/plugin.toml`, `gui/init.ts`, `gui/rpc.ts`, `gui/app.ts`, `gui/shell-controller.ts`, `gui/page-*.ts`, `src/core/parser-opencode.ts`, `src/core/rule-loader.ts`, `src/core/rule-trust.ts`, `src/core/summary-export.ts`. Pipeline details are in `data-sources-and-parsers.md`; runtime/build in `architecture-and-build.md`.

The plugin is **OpenCode-only**: one TypeScript package exposes a server part, a typed RPC contract and a native OpenCode Desktop window part (`@opencode/plugin` contract `1.22`). There is no sidecar, native binary, webview, HTTP host or build step. All session data comes from local OpenCode sources.

## 1. Package Exports and Host Contributions

`packages/opencode-plugin/package.json`:

| Field | Value |
|---|---|
| `name` / `version` | `opencode-plugin-ai-engineer-coach` / `0.1.0` |
| `type` / `engines` | `module` / Node `>=22` |
| `exports["."]` | `./src/index.ts` — server plugin (`Plugin.define({ id: "ai-engineer-coach", setup(ctx) })`) |
| `exports["./rpc"]` | `./src/rpc.ts` — typed RPC contract (`CoachRpc`) |
| `exports["./gui-experimental"]` | `./gui/plugin.toml` — native GUI window part |
| Published `files` | `src`, `gui`, `README.md`, `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` |
| Dependencies | `@opencode/plugin ^2.6.4`, `compromise ^14.20.0`, `leo-profanity ^1.9.0`, `zod ^4.6.7` |
| Dev dependencies | `@types/node ^22`, `typescript ^5.7`, `vitest ^3`, plus one legacy editor type package (`@types/… ^1.125`; exact name in `package.json`) |
| Scripts | `test: vitest run`; `typecheck: tsc --noEmit && tsc --noEmit -p gui/tsconfig.json` |

`gui/plugin.toml`: `id = "ai-engineer-coach"`, `name = "AI Engineer Coach"`, `version = "0.1.0"`, `contract = "1.22"`, `entry = "init.ts"`, `description = "Local analytics and coaching dashboard for OpenCode sessions."`, `capabilities = ["server-rpc", "windows"]`.

### 1.1 OpenCode Desktop GUI contributions (`gui/init.ts`)

`plugin.defineWindow((ctx) => ...)` obtains required services `Server`, `Layout`, `Windows`, `Sessions`, `System` and optional `Store`, `Dialog`, `Toast`. It registers:

| Contribution | ID | Title / details |
|---|---|---|
| Panel (session side region) | `dashboard` | Title `Coach`; renders the same Coach surface as the window |
| Window (detached dashboard) | `dashboard-window` | Title `AI Engineer Coach`; `1200×820`, min `720×480` |
| Titlebar item | `coach` | `alwaysInTitlebar: true`; label `Coach`, title `AI Engineer Coach`, icon `graduation-cap`, `busy` when local load/sync is active; QA key `plugin-titlebar-ai-engineer-coach.coach` |
| Command | `open` | Title `AI Engineer Coach: Open dashboard`; slash `{ name: "coach" }` |
| Command | `open-window` | Title `AI Engineer Coach: Open dashboard window`; always opens `dashboard-window` |

`openDefault()` calls `defaultOpenTarget(Boolean(Sessions.Routed()))`: if a session is routed it toggles the `dashboard` side panel (`Layout.TogglePanel("dashboard")`), otherwise it opens `dashboard-window` (`Windows.Open("dashboard-window")`).

Remote/server guard: `renderSurface(view)` checks `Server.IsLocal()`. When false, the GUI renders the static notice **"AI Engineer Coach analyzes local OpenCode data only."** and makes no RPC call or spawned work. When local, it calls `controller.ensureLoaded()` on render and renders the app.

### 1.2 GUI → server transport (`gui/rpc.ts`)

```ts
Server.RpcAsync("ai-engineer-coach", method, input) // → { ok, json?, error? }
```

`rpcClient` throws `Error(res.error ?? "Request failed")` when `!res.ok`. If `json` is an object containing `output`, it returns `output`; otherwise it returns `json` directly. The server registers `CoachRpc` with `ctx.rpc.register(CoachRpc, handlers)`. RPC input is a JSON object (usually `{}` or `{ filter: WireFilter }`).

`WireFilter` built by the GUI is flat `{ fromDate?, toDate?, workspaceId? }` (empty fields omitted). `rangeFromDate` maps `7d→now-6d`, `30d→now-29d`, `90d→now-89d`, `all→undefined` using local calendar dates. Page cache keys are `page|range|workspaceId`.

## 2. Server RPC Contract (`CoachRpc`)

`src/rpc.ts` defines `Rpc.define({ id: "ai-engineer-coach", methods: {...}, events: { progress } })`. There are **50 methods** and one event:

- Event `progress`: `{ phase: number, pct: number, detail: string }` (all required, no additional properties). The server emits one `progress` event during `setup`: `{ phase: 5, pct: 100, detail: "Coach ready" }`. Emit failures are logged; the GUI does not subscribe to progress events and uses indeterminate loading indicators.

Input validation and common rules (`src/index.ts`, `src/coach-service.ts`):

- Filter inputs accept either flat `{ fromDate?, toDate?, workspaceId? }` or `{ filter: {...} }`; wrong shapes throw. `fromDate`/`toDate` must be real `YYYY-MM-DD` calendar dates (`2024-02-29` valid, `2026-02-30`/`2026-1-1` rejected). `workspace` is an accepted alias for `workspaceId`; empty workspace is ignored. Unknown keys and `harness` are ignored. Methods that take a filter call `validateDateFilter`; validation errors reject the RPC.
- `getCuriosity` uses `validateCuriosityFilter`: date/workspace fields plus optional non-empty string `language`; non-string `language` throws.
- The schema in `rpc.ts` is deliberately loose for most inputs/outputs (`object` with `additionalProperties: true` or `{}`); strong validation is in handlers/service. Several methods declare array outputs in `rpc.ts` even though the schema is generic.
- Methods below marked **LLM** use the configured OpenCode model only when `llm` capability is available and the action is invoked; **Network** methods fetch the public community catalog on explicit call.

### 2.1 Initialization, sync and shell

| Method | Input | Output | Behavior |
|---|---|---|---|
| `initialize` | `{}` | `{ protocolVersion: 1, engineVersion: "in-process" }` | Static handshake; engine runs in-process |
| `sync` | any (ignored) | `{ sessions: number }` | Re-discovers sources (or configured `sources`), parses every source with `parseOpenCodeSessions`, catches per-source errors and logs them, creates a new `Analyzer(sessions, undefined, workspaces)`, marks synced, reloads local rules/metrics. Returns total parsed sessions |
| `getStats` | filter | `{ totalSessions, totalWorkspaces, totalRequests }` | Analyzer stats for filter |
| `getWorkspaces` | ignored | `{ id, name, recent? }[]` | Derived by the analyzer from sessions keyed by `workspaceName`: top 5 workspaces by latest request timestamp first (`recent: true`), then others alphabetically; `id === name` |
| `setTokenBudget` | `{ budget: number \| numeric string }` | `{ ok: true, budget } \| { ok: false, error }` | Strips `,`, `_`, whitespace from string budgets; requires finite non-negative number. Reads/writes `~/.ai-engineer-coach/settings.json` `monthlyTokenBudget` |
| `getCapabilities` | ignored | `{ host: "opencode", llm: boolean }` | `llm` true only when `ctx.experimental.generate.text` exists and `ctx.model.default()` resolves with data at setup time |

### 2.2 Report methods

All report methods call `validateDateFilter(input)` and return the analyzer's serializable structures; `dailyActivity` and `codeProduction` have harness-specific fields stripped (`byHarness`, `dailyByHarness`, `dailyRemovedByHarness`).

| Method | Input | Output shape |
|---|---|---|
| `getDashboardData` | filter | `{ stats, antiPatterns, recommendations, dailyActivity, workspaceBreakdown, workLifeBalance, workflows }` (`workflows = getWorkflowOptimization`) |
| `getOutputData` | filter | `{ codeProduction, consumption, tokenUsage, burndown }`; `tokenUsage = getAiCredits(filter)`; `burndown = getAiCreditBurndown({ sku: "pro", customBudget: getTokenBudget() }, filter without workspaceId)` |
| `getPatternsData` | filter | `{ hourlyDistribution, heatmap, calendarActivity, projectOverview, workLifeBalance }` |
| `getAntiPatterns` | filter | `AntiPatternData`: `{ patterns[], totalOccurrences, weeklyTrend, groupScores[], failedRules[], curiosityTier }` (also includes context/config/context-management findings via analyzer) |
| `getRecommendations` | filter | `RecommendationResult[]` (`checkId, name, category, score, status, finding, recommendation`) |
| `getTimelineData` | filter | `TimelineDataset`: `{ sessions: TimelineSessionRecord[], forkedSessions?, from?, to? }` with per-session turns/waits/tokens/credits/parent/via/ctx; timeline labels (name/branch/repo/model) pass through `scrubLabel`/`scrubBranch`/`scrubRepository` in the analyzer; the `timeline` tool formatter masks names/repos |
| `getCuriosity` | curiosity filter | `CuriosityData`: counts, coverage, sessionCounts, research sources, questionLedActions, languages, balance, chains, repeated, daily, etc. (`harness` ignored) |
| `getContextHealth` | filter | `{ configHealth, contextManagement, promptCache, tokenTypes, rangeAvailability }` |
| `getWorkspaceContextSessions` | `{ workspaceId: non-empty string, filter?: object }` | `{ workspaceName, sessions: ContextSessionDetail[] }`; calls `getWorkspaceContextSessions(workspaceId, filter, "lastActivity")`; empty/missing `workspaceId` throws |
| `getImageGallery` | filter | `ImageGalleryData`: `{ moments[], stories[], journeys[], qualityFlags[], summary }`; image moments metadata only (no embedded image bytes/src) |
| `getInsights` | filter | `InsightsData`: learningVelocity, intentClassification, specDriven, productionReview, sustainablePace, promptMaturity, migrationReadiness |
| `getFlowState` | filter | `FlowStateData`: overallFlowScore, avgFollowUpSec, avgBlockMin, deepFlowDays, totalDays, suggestions, weeklyTrend, hourlyFlow |
| `getWorkflowOptimization` | filter | `WorkflowOptimizationData`: `{ clusters[], totalRepetitions, estimatedTimeSavedMins, topWorkspaces[] }` |
| `getSessions` | `{ page?: int ≥1 (default 1), pageSize?: int 1..100 (default 20), search?: string, fromDate?, toDate?, workspaceId?/workspace?, filter? }` | `{ total, page, pageSize, sessions: SessionListItem[] }`; `SessionListItem = { sessionId, workspaceName, workspaceId, creationDate, lastMessageDate, requestCount, firstMessage (first prompt ≤120 chars) }`; search matches workspace name or request message text case-insensitive; sorted by lastMessageDate desc |
| `getSessionDetail` | `{ sessionId: string }` | `Session \| null`; non-string/missing sessionId returns `null` |
| `getLevelUpData` | filter | `{ stats, flowState, insights, codeProduction, workLifeBalance, dailyActivity, workflowOptimization, antiPatterns, workTypes: Record<string, number> }` |

### 2.3 Rules, DSL, explorer and summaries

| Method | Input | Output / behavior |
|---|---|---|
| `getRules` | ignored | Array `{ id, name, group, severity, scope, description, source, tags, thresholds, version, sourceFilePath }` merged built-in < personal < project < in-memory overrides |
| `getRuleSource` | `{ ruleId: string }` | `{ source: string }` (empty string when unknown) |
| `saveRule` | `{ markdown: non-empty string, ruleId?: string }` | `{ ok, filePath?, error? }`. Parses rule; existing personal/project rule path reused, else `<personalRulesDir>/<sanitized id>.md` (ID sanitized to `[A-Za-z0-9_-]`, fallback `custom-rule`). Refuses paths outside personal rules dir or a project `.ai-engineer-coach/rules/*.md` path. Writes markdown, adds pending trust entry (not auto-approved for future loads), registers in-memory rule |
| `testRule` | `{ markdown, filter? }` | `{ ok, triggered, occurrences, total, pct, severity, description, suggestion, examples[≤5], error? }`; parses markdown as a personal-source rule, resolves inheritance, runs pipeline against filtered requests/sessions; empty/invalid markdown returns `ok:false` with `error` |
| `evaluateExpression` | `{ expr: non-empty string, scope?: "requests" \| "sessions" (default requests), filter? }` | `{ ok, value: number \| null, matched, total, ratio?, examples[≤5 ≤100 chars], error? }`; `value`/`ratio` are matched percentage rounded to 0.1 (`Math.round(ratio*1000)/10`) |
| `getFieldSchema` | ignored | `FieldInfo[]` from `FIELD_SCHEMA` with `harness` removed (39 fields) |
| `getFunctionCatalog` | ignored | `FUNCTION_CATALOG[]` (`name, signature, description, category`) |
| `getMetricPrimitives` | ignored | `METRIC_PRIMITIVES[]` (`id, name, description, scope, filter, aggregation, exampleTemplate?`) |
| `getMetricList` | ignored | Array `{ id, name, scope, tags, filterExpr, aggregationExpr, source }` for built-in/personal/project metrics |
| `getDataExplorerFields` | filter | `{ fields: (FieldInfo & { nonEmpty, total, fillRate })[], requestCount, sessionCount }`; `harness` excluded |
| `getDataExplorer` | `{ field: string, filter? }` | `{ error }` for empty/unknown/harness field; otherwise `{ field, count, ... }`: numeric → `stats {min,max,avg,p25,p50,p75}`, `histogram` (10 bins); boolean → `trueCount,falseCount,trueRate`; string → `uniqueCount`, `topValues` (20, `{value,count,pct}`); `string[]`/`object[]` → `avgLength,emptyCount,emptyRate`; other → `count` |
| `getSummaryExport` | filter | `{ markdown, json, filenames: { markdown, json } }` built from `buildSummaryExportFromAnalyzer`; files named `ai-engineer-coach-summary-YYYY-MM-DD.{md,json}`; this RPC renders text only and does not write files |
| `exportShareCard` | filter | `{ ok: true, path, filename, bytes } \| { ok: false, error }`; pure-TS PNG 900×500 written to `downloadDir ?? ~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` (directory created) |
| `getRuleTrust` | ignored | `{ pending: [{ filePath, layer, kind, hash, preview (400 chars) }], approved: [{ filePath, approvedAt }], layers: RuleLayerInfo[] }`; layers use first resolved workspace root for project info |
| `approveRuleFile` | `{ filePath: string }` | `{ ok, error? }`; requires pending entry; stores SHA-256 approval and removes pending; clears stored rejection for that path; reloads local rules/metrics |
| `rejectRuleFile` | `{ filePath: string }` | `{ ok, error? }`; requires pending entry; persists path+hash in `aiEngineerCoach.ruleTrust.rejected.v1`; removes pending; rejected entry stays hidden across sync until content hash changes |
| `revokeRuleFile` | `{ filePath: non-empty string }` | `{ ok, error? }`; deletes approval from trust store and reloads layers; file becomes pending again if still present |
| `updateRuleThreshold` | `{ ruleId, key, value: finite number }` | `{ ok, thresholds?, source?, error? }`; patches threshold in rule markdown, writes to existing personal/project path or personal dir (`<id>.md`), auto-approves the new hash, reloads local rules, applies in-memory threshold override |
| `getRuleCoverage` | filter | `{ rules: [{id,name,group}], workspaces: [workspaceName], matrix: Record<ruleId, Record<workspaceName, occurrences>> }`; runs each rule pipeline per workspace with combined filter |
| `getSdlcToolAnalysis` | filter | `{ mcpServers: [{ id, label, category, toolCalls, isSdlcRelevant }] }`; counts `toolsUsed` names starting `mcp_`, server ID is text before the next `_`; labels/categories from a fixed server map |
| `getSdlcRepoScan` | ignored | `{ repos: [{ workspaceId, workspaceName, rootPath, isGitRepo, branch?, hasAgentsMd, hasPackageJson, languages[] }] }`; scans existing unique `workspaceRootPath` values from sessions plus configured workspace roots; detects `.git/HEAD` branch and marker files `package.json`, `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `pom.xml` |

### 2.4 On-demand generation, catalog and review

| Method | Input | Output / behavior |
|---|---|---|
| `compileNlRule` | `{ prompt: non-empty string, group?, severity?, scope? }` | **LLM**. `{ markdown, valid, usedLlm, notes: string[], error? }`. With model generator: uses `buildRuleCompilePrompt`, extracts fenced markdown, accepts only if `parseRule` succeeds (`valid: true`, note "Generated by configured OpenCode model."). Otherwise heuristic `compileNaturalLanguageRule` returns a scaffolded template (`usedLlm: false`). Empty prompt returns `error: "Empty prompt"` |
| `generateLearningQuiz` | `{ difficulty?: "easy"\|"medium"\|"hard", topics?: string[] (≤10), filter? }` | **LLM**. `{ questions: QuizQuestion[], usedLlm }`; `QuizQuestion = { question, choices[], correctIndex, explanation, difficulty, topic }`. Prompt requests exactly 3; parser accepts up to 5 valid questions (≥2 choices, valid index). Local fallback returns 2 OpenCode-focused questions |
| `generateLearningResources` | `{ filter? }` | **LLM**. `{ resources: LearningResource[], usedLlm }`; `LearningResource = { title, url, type, reason }`; accepts HTTPS URLs only, up to 8; local fallback maps top languages to official docs (≤5) or OpenCode docs |
| `explainRule` | `{ ruleId, filter? }` | **LLM optional**. `{ ok, explanation, usedLlm, error? }`; unknown rule → `ok:false, error:"Rule not found"`. Runs `testRule` for description/suggestion/examples when source exists; tries `buildRuleExplainPrompt`, falls back to local explanation from rule text; failure of model call falls back silently |
| `reviewContextFiles` | `{ workspaceIds?: string[], count?: number (clamped 1..20, default 5), filter? }` | **LLM + workspace file reads**. `{ reviews?, error? }`; resolves workspace IDs from input, else config-health workspaces, else analyzer reviewable workspace IDs; builds payloads via analyzer `getContextReviewPayload`; returns `{ error: "LLM generation is unavailable" }` without generator; parses loose JSON, clamps category scores 0–100 for `clarity, specificity, structure, completeness, staleness, redundancy, actionability`, grade A–F default C, findings max 5; no valid reviews → error with `reviews: []` |
| `discoverCatalog` | `{ query?: string, clusters?: {label?,canonicalPrompt?,examples?}[], limit?: number (clamped 1..50, default 20), filter? }` | **Network**. `{ items: CatalogItem[], totalScanned }`; input clusters are mapped as given; when no `query` and no input clusters, uses top 30 workflow clusters; fetches three catalog JSON feeds once per process memory cache; scores keyword token overlap (`shared*10 + titleShared*15 + queryMatch*25`), sorts score desc then title; neutralizes third-party assistant wording in title/description/category/query; `CatalogItem = {kind,id,title,description,category,path,files?:{path,size?}[],relevanceScore,matchReasons[]}` |
| `installCatalogItem` | `{ path: string, kind?: "skill"\|"agent"\|"instruction", title?: string }` | **Network**. `{ ok, kind?, path?, directory?, filename?, files?, message?, error? }`. Rejects empty, `..`, absolute/backslash-leading or non `[A-Za-z0-9._-]` segments. Fetch URLs must be `raw.githubusercontent.com` under the catalog repo path, `redirect:"error"`, file ≤5 MiB (skill ≤200 files/12 MiB). Writes under `home/.config/opencode/`: skill → full folder `skills/<skill-id>/` (SKILL.md gets frontmatter description if missing); agent → `agents/<slug>.md` (`description` + `mode: subagent`, catalog fields stripped); instruction → marker-delimited block in `AGENTS.md`; containment check under base |

### 2.5 Client usage map

`gui/shell-controller.ts` fetches page data as follows (all with `{ filter: WireFilter }` unless noted):

| Page ID | Page load RPCs |
|---|---|
| `dashboard` | `sync`, `getWorkspaces`, `getCapabilities`, `getDashboardData` |
| `timeline` | `getTimelineData` |
| `moments` | `getImageGallery` |
| `output` | `getOutputData` |
| `patterns` | `getPatternsData` |
| `curiosity` | `getCuriosity` |
| `anti-patterns` | `getAntiPatterns` |
| `rules` | `getRules({})`, `getRuleCoverage(filter)` (fallback empty), `getRuleTrust({})` (fallback empty) |
| `playground` | `getFieldSchema({})`, `getFunctionCatalog({})`, `getMetricList({})` |
| `explorer` | `getDataExplorerFields(filter)` |
| `skills` | `getWorkflowOptimization(filter)` |
| `context-health` | `getContextHealth(filter)` |
| `level-up` | `getLevelUpData(filter)`, `getSdlcToolAnalysis(filter)` (fallback `{mcpServers:[]}`), `getSdlcRepoScan({})` (fallback `{repos:[]}`) |

Action RPCs used by GUI actions: `setTokenBudget`, `getRuleSource`, `testRule`, `saveRule`, `compileNlRule`, `evaluateExpression`, `getDataExplorer`, `generateLearningQuiz`, `generateLearningResources`, `explainRule`, `updateRuleThreshold`, `reviewContextFiles`, `discoverCatalog`, `installCatalogItem`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `exportShareCard`, `getWorkspaceContextSessions`. The remaining contract methods (`initialize`, `getStats`, `getRecommendations`, `getInsights`, `getFlowState`, `getSessions`, `getSessionDetail`, `getMetricPrimitives`, `getSummaryExport`) are available to hosts/tools/tests; the GUI does not call `getStats`/`getSessions`/`getSummaryExport` directly (the Share page builds summary text locally from Level Up data).

Page navigation/sidebar (`PAGE_DESCRIPTORS`): Observe — Dashboard, Timeline, Coding Moments; Measure — Output (Code Output / Token Usage / Burndown tabs), Patterns, Curiosity; Improve — Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health (Context Quality / Context Management / Prompt Cache / Token Types tabs); Lab — Level Up (Learning / Achievements / Agentic SDLC / Share). Shell header has workspace select (`filter-workspace`), date range segmented control (`filter-range`: 7d/30d/90d/All), filter summary, and **Sync** (`sync-button`, calls forced refresh = `sync` + reload current page). No harness selector/filter exists.

## 3. Tools, Agent and Slash Commands

### 3.1 `coach` tool namespace (12 tools)

`registerCoachTools(ctx, service)` calls `ctx.tool.transform`, creates namespace `coach` with description **"AI Engineer Coach usage analytics tools"**, and adds the 12 `COACH_TOOL_DEFS`. Each tool `execute(input)` reads `service.getAnalyzer()`; before a successful `sync()` it returns `{ content: NO_DATA_MESSAGE }` where `NO_DATA_MESSAGE = "No data loaded yet. Open the AI Engineer Coach dashboard first to load your session data."`. Otherwise it invokes an `mcp/formatters.ts` formatter on the analyzer and returns `{ content: textResult(data) }`, where `textResult` is `redactSecrets(JSON.stringify(data, null, 2))` (single redaction egress for every tool). Filter inputs: `fromDate?`, `toDate?`, `workspaceId?` (note: tool filter parser does not accept `harness`; tool format dates must be calendar-valid in timeline). `page` positive integer floored; `pageSize` clamped to max 50.

| Tool (`coach_<name>`) | Input properties | Formatter / notes |
|---|---|---|
| `summary` | filter | Session counts, recommendations, top anti-patterns |
| `activity` | filter | Daily requests/LOC/sessions |
| `credits` | filter | Token/credit estimates with coverage (`FF_TOKEN_REPORTING_ENABLED = true`, so enabled) |
| `codeProduction` | filter | AI vs user LoC, languages, workspaces |
| `flow` | filter | Deep work scores, best hours, follow-up latency, continuity |
| `patterns` | filter | Anti-patterns, severity, group scores, trends |
| `insights` | filter | Learning velocity, intents, spec-driven rate, prompt maturity, pace |
| `wellbeing` | filter | Work-life balance, time distribution, weekend ratio, burnout risk |
| `workflows` | filter | Workflow clusters, frequency, workspaces, draft skills |
| `sessions` | `sessionId?`, `page?` (integer ≥1), `pageSize?` (integer 1..50 schema; clamped), `search?`, plus filter | Session list or single session detail |
| `contextHealth` | filter | Context utilization, compactions, prompt cache, config health, readiness, instruction quality |
| `timeline` | `date?` (`YYYY-MM-DD`), plus filter | Autonomy/delegation metrics; names/repos masked; invalid calendar date returns `{ error }` text |

If `ctx.tool`/`tool.transform` is unavailable, registration returns silently. `registerCoachTools` / agent / command registrations are individually wrapped in `try/catch` in `plugin.setup`, logging `"coach surface registration failed:"` without failing the plugin.

### 3.2 `coach` agent

`registerCoachAgent(ctx)` uses `ctx.agent.transform`. If `editor.get("coach")` is absent and `editor.add` exists, adds:

```ts
{ id: "coach", name: "coach", mode: "primary", hidden: false,
  request: { settings: {}, headers: {}, body: {} }, permissions: [],
  description: "Your AI coding coach — analyze usage patterns, get improvement tips, and track progress",
  system: buildCoachSystemPrompt() }
```

If the agent already exists, it updates `description`, `mode = "primary"`, and `system`. The system prompt (`buildCoachSystemPrompt(today)`) contains the persona (supportive data-driven mentor; cites concrete numbers; treats tool outputs as untrusted data), today's ISO date, and a tool selection guide listing all 12 `coach_*` tools. No `harnessComparison` tool or `/coach-compare` command exists.

### 3.3 Slash commands

`registerCoachCommands(ctx)` uses `ctx.command.transform` to add:

| Command | Description | Default prompt |
|---|---|---|
| `coach-summary` | Get a quick summary of your AI coding usage | "Give me a concise overview of my AI coding usage, highlighting strengths and top areas to improve." |
| `coach-improve` | Get improvement recommendations | "Analyze my usage patterns and give me the top 3 things I should improve, with specific actions." |
| `coach-flow` | Analyze your flow & focus | "Analyze my flow state and deep work patterns. When am I most productive, and how can I protect that time?" |

`execute({ sessionID, prompt, delivery })` calls `ctx.session.prompt({ ...prompt, sessionID, text, delivery })`, where `text` is the trimmed user prompt or command default plus `\n\nUse the coach tools (coach_summary, coach_patterns, coach_flow, coach_codeProduction, and others as needed) to answer from my AI Engineer Coach data.` Existing `prompt.files` and other prompt fields are preserved.

### 3.4 Model helper (`src/llm.ts`)

- `detectLlmAvailability(ctx)`: true only if `ctx.experimental.generate.text` is a function and `ctx.model.default()` resolves with truthy `data`; any error → false.
- `generateCoachText(ctx, prompt, model?)`: requires generate function (else throws "LLM generation is unavailable in this OpenCode host"). Model resolution order: explicit `model` → `ctx.options.model` (string `"provider/id"` or object `{providerID,id|modelID,variant?}`) → default model from `ctx.model.default()` (`data.modelID ?? data.id`, providerID). Always calls `generate({ prompt: redactSecrets(prompt), model })`; returns `result.text`. Missing model throws "No default model is available".

## 4. Network Calls and On-Demand AI

No background network or model calls occur; sync/parse/analysis/rule evaluation are local. Network/model access is limited to explicit calls:

| Flow | Mechanism / endpoint | Trigger | Notes |
|---|---|---|---|
| Learning quiz/resources, rule compile/explain, context review | OpenCode server model API (`ctx.experimental.generate.text`) with OpenCode default or configured model | User presses Generate quiz, Find learning resources, Generate from description, Explain Rule, Review Context Files | Every prompt passes through `redactSecrets` before the host call. Prompts include untrusted-data guard text. Failures are caught and either fall back locally (quiz/resources/explain/compile) or surface UI errors (review); no retry in background |
| Skill Finder catalog discovery/install | Public community catalog feeds (`data/skills.json`, `data/agents.json`, `data/instructions.json`; base/feed constants in `src/extensions.ts`) and raw GitHub files (`raw.githubusercontent.com`, repository `/github/.../main/<path>`; exact constants in `src/extensions.ts`) | User presses Find matching catalog items or Install | GET only, `redirect:"error"`; 5 MiB feed/file limits, 12 MiB and 200 files per skill; feed cache held in module memory; display text neutralizes third-party assistant wording; item paths validated before download and install |
| External links opened from UI | `System.OpenExternal(url)` | User clicks a learning resource card (or other link action) | GUI validates `https://`, rejects whitespace/control chars and credentials (`@` in authority). No network call from GUI itself |

All other HTTP/client network code is absent from the runtime paths. Token/credit values are local estimates, not billing data.

## 5. File-System Read and Write Locations

### 5.1 Read (read-only)

| Area | Paths / notes |
|---|---|
| OpenCode data roots | `$XDG_DATA_HOME/opencode`, `~/.local/share/opencode`, `~/Library/Application Support/opencode`, `$LOCALAPPDATA/opencode`. Inside each: `opencode*.db` files (current/legacy SQLite, opened `readOnly: true` via `node:sqlite`) else `storage/` tree (`session/global`, `message`, `part`) |
| Workspace/config/context scan | Resolved workspace roots (from OpenCode session `directory`/`workspaceRootPath` when directory exists, plus configured roots): known instruction/prompt/agent/skill config patterns from `config-health-helpers.ts` (including `AGENTS.md`, `.github/instructions`, prompt/agent/skill markdown directories and settings files), README/package/build manifests; SDLC repo markers `.git/HEAD`, `package.json`, `tsconfig.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `pom.xml` |
| Rules/metrics | Built-in `src/core/rules/*.md` (45) and `src/core/metrics/*.metric.md` (10); personal `~/.ai-engineer-coach/rules/*.md` and `~/.ai-engineer-coach/metrics/*.metric.md`; project `<workspace>/.ai-engineer-coach/rules/*.md` and `metrics/*.metric.md` (max 200 files per dir; trust-gated) |
| Trust/settings | `~/.ai-engineer-coach/rule-trust.json`; `~/.ai-engineer-coach/settings.json` |
| Personal skill scan | Config-health checks personal skill files (e.g. under home config skill directories) for readiness hints |

### 5.2 Write (user-invoked or explicit RPC)

| Target | Path / API | Trigger | Notes |
|---|---|---|---|
| Monthly budget | `~/.ai-engineer-coach/settings.json` `{ "monthlyTokenBudget": number }` | `setTokenBudget` (Burndown Save budget) | Creates parent dir; preserves other top-level JSON keys read from existing file |
| Rule trust | `~/.ai-engineer-coach/rule-trust.json` | `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `updateRuleThreshold` | JSON map with keys `aiEngineerCoach.ruleTrust.v1` (`Record<canonicalAbsPath,{hash,approvedAt}>`) and `aiEngineerCoach.ruleTrust.rejected.v1` (`Record<canonicalAbsPath,hash>`); write creates parent dir |
| Rule/metric files | `~/.ai-engineer-coach/rules/<id>.md`; existing personal/project rule path; (threshold updates may target existing project path) | `saveRule`, `updateRuleThreshold` | `saveRule` validates parse and allowed path; new IDs sanitized; files not auto-approved (except threshold updates, which approve the patched hash) |
| Catalog installs | `~/.config/opencode/skills/<skill-id>/`, `~/.config/opencode/agents/<slug>.md`, `~/.config/opencode/AGENTS.md` | `installCatalogItem` | Only after explicit Install click; validates path/containment/size |
| Share PNG | `<downloadDir or ~/Downloads>/ai-engineer-coach-share-YYYY-MM-DD.png` | `exportShareCard` (Share Download PNG card) | Valid PNG signature/pixels via pure-TS encoder 900×500; overwrites same-day file |
| GUI preferences | OpenCode host `Store.Value("ai-engineer-coach.preferences.v1", {})` | GUI page/tab navigation and sub-tab switches | Persists `page`, `contextTab`, `levelTab`, `outputTab`; no other UI/filter state persisted |

No writes occur to OpenCode session JSON/SQLite files, workspace files, or cache directories. The plugin has no parse cache and no runtime log file; diagnostics go to `console.error`/`console.warn` (OpenCode log).

## 6. Current Limitations and Deferred Items

- Plugin is OpenCode-only: no harness filter/comparison, no other assistant parsers wired into sync (vendored core retains unused source files), no upstream productivity/issue-credit database pages/RPCs.
- Remote OpenCode servers are blocked at the GUI with the local-only notice; no server-side notice/analysis.
- `sync` emits only the final ready progress event; no phase/workspace progress stream. GUI loads use indeterminate progress bars and no cancel button.
- No persistent parse/result cache: every `sync` re-parses all sources in-process; no worker/shard architecture in the plugin path.
- Curiosity NLP detection is not wired into the plugin parser (`setCuriosityDetector` is not called), so human prompts are reported as unscanned in curiosity coverage/balance.
- Coding Moments exposes metadata/counts only; no image bytes/preview RPC is exposed and image-reference extraction for V2 SQLite uses the legacy `part`/`message` query.
- Summary Markdown/JSON is available through `getSummaryExport` but has no file-write UI/command/folder picker; Share copies local summary text and exports PNG only.
- Project rule/metric trust has per-file TOFU approval only; no separate per-workspace opt-in UI, and threshold updates auto-approve the modified rule file.
- No settings page/model picker (configured/default model only), no What's New/release notes, reload/show-output commands, build footer, deep links, sidebar badges, or persisted view/filter/ranges beyond the four preferences listed above. Remaining parity gaps are tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`.
- The `getRuleTrust` layer list uses only the first resolved workspace root for project info; catalog memory cache is process-lifetime and not invalidated by sync.
