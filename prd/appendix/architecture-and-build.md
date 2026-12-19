# Appendix — Architecture, Runtime, Security and Build

> Reverse-engineered from the source snapshot (`/tmp/opencode/ai-engineering-coach`, package `ai-engineer-coach@0.1.0`). Code is authoritative; doc/code mismatches are called out at the end of each relevant section.

---

## 1. System Context and Product Surfaces

AI Engineer Coach is a **local-first, read-only analytics product** for AI coding-assistant logs. It ships in three runtime forms that share one TypeScript codebase and one webview bundle:

| Surface | Entry | Runtime | Host capabilities |
|---|---|---|---|
| **VS Code extension** | `dist/extension.js` from `src/extension.ts` | Node (VS Code extension host) + child process `dist/parse-worker.js` + `worker_threads`/forked `dist/warm-up-worker.js` and `dist/cache-write-worker.js` | Full UI, commands, sidebar view, `@aicoach` chat participant, 13 language-model tools, LLM-backed AI features via `vscode.lm` |
| **GitHub Copilot app canvas** | `.apm/extensions/ai-engineer-coach/extension.mjs` (loaded in this repo via forwarding stub `.github/extensions/ai-engineer-coach/extension.mjs`) | Plain Node with loopback HTTP server + `dist/canvas-host.cjs`; spawns parse/warm-up workers with `execPath: 'node'` | Same dashboard bundle; NO local LLM (`llm:false`), host-only RPCs stubbed; LLM pages hidden/greyed; two-minute warm-up limit documented in canvas README |
| **Docs site** | `docs/` (Hugo, theme `coach`) | Static site build (`hugo`; not in CI) | Published to `https://microsoft.github.io/AI-Engineering-Coach/` claim in docs/comments; `baseURL` in `docs/hugo.toml` is `https://microsoft.github.io/ai-engineer-coach/` |

Supporting artifacts: `dist/rules/*.md` (45 built-in rules), `dist/metrics/*.metric.md` (10 metrics), `dist/build-info.json`, `.vsix` package, `apm.yml` + `.apm/extensions/ai-engineer-coach/README.md` for the canvas package.

---

## 2. Repository Map and Ownership

```
ai-engineering-coach/
├── src/
│   ├── extension.ts                 # VS Code activation, commands, trust review, lazy panel load
│   ├── whats-new-vscode.ts          # "What's New" command + post-update announcement
│   ├── summary-export-vscode.ts     # Save dialog + file writes for summary export
│   ├── summary-export-vscode.ts
│   ├── core/                        # Pure(ish) Node analytics + parsing + rules (no DOM)
│   │   ├── analyzer.ts              # Facade; constructs analyzers; warm-up orchestration/caching
│   │   ├── analyzer-*.ts            # Dashboard/Production/Consumption/Timeline/Patterns/Workflows/Config/Flow/Context/Composition/PromptCache/TokenTypes/Insights/Images/Curiosity
│   │   ├── parser*.ts               # Discovery + parsing for VS Code/Copilot, Claude, Codex, OpenCode, Xcode; shared helpers; workers
│   │   ├── parse-worker.ts, parse-shard.ts, parse-journal.ts, parse-chunking.ts, parse-worker-stream.ts, parser-worker-host.ts, parse-order.ts
│   │   ├── warm-up-worker*.ts, cache-write*.ts, cache*.ts, cache-fingerprint.ts, cache-paths.ts
│   │   ├── rule-*.ts, rules/*.md, metrics/*.metric.md, metric-engine.ts, dsl/*, detector-registry.ts, detectors/*
│   │   ├── timeline-*.ts, prompt-cache-*.ts, context-*.ts, curiosity*.ts, cli-*.ts, token-types-rows.ts, call-*.ts
│   │   ├── github-app-*.ts          # Local SQLite analytics for Copilot App data.db/session-store.db
│   │   ├── helpers.ts, constants.ts, session-*.ts, edit-*.ts, human-turns.ts, spoolight.ts, redact-secrets.ts, secret-scrub.ts, display-path.ts, log.ts, runtime-debug.ts, worker-telemetry.ts, load-phases.ts, build-info.ts, whats-new.ts, copilot-model.ts
│   │   ├── types.ts, types/*.ts     # Shared contracts (session, analytics, rule, timeline, context, prompt-cache, token-usage, rpc, …)
│   │   └── *.test.ts                # ~190 Vitest suites colocated with sources
│   ├── webview/                     # Browser bundle: Preact + htm + Chart.js + chartjs-chart-treemap
│   │   ├── app.ts                   # Entry/router, loading screen, filters, page dispatch, feature gating
│   │   ├── panel.ts, panel-rpc.ts, panel-request-service.ts, panel-llm*.ts, panel-catalog.ts, panel-cache.ts, panel-shared.ts, panel-html.ts, panel-sidebar.ts, panel-progress-throttle.ts, dashboard-shell.ts
│   │   ├── page-*.ts                # One renderer per routed page (see §2.1)
│   │   ├── shared.ts, render.ts, styles*.css, chart/context/timeline helper modules
│   │   └── *.test.ts                # Webview helper/unit tests (jsdom for some)
│   ├── chat/participant.ts, chat/system-prompt.ts   # @aicoach participant
│   ├── mcp/tools.ts, mcp/formatters.ts              # 13 LM tools + JSON formatters
│   ├── canvas/host.ts                               # Canvas HTTP/SSE host + bridge shim
│   └── test/                                        # hermetic-home.ts setup, test helpers
├── tests/
│   ├── e2e/                         # 22 Playwright specs + harness.html mock host + global-setup
│   └── vscode/                      # Packaged-VSIX ExTester runner, fixtures, synthetic data/projects.json, suite/*.spec.ts
├── docs/                            # Hugo source, AUTHORING_RULES.md, build-pdf.sh
├── scripts/                         # build-info, build-changelog, changelog, package-readme-swap, check-bundle-size, smoke-test, dev/perf/exploration scripts + tests
├── skills/                          # Repo agent skills (update-docs, package-extension, changelog-fragments)
├── .apm/extensions/ai-engineer-coach/   # Canvas package source (extension.mjs + README.md)
├── .github/                         # workflows, composite e2e action, extensions stub, instructions/skills symlinks, issue templates, dependabot, mcp.json, aw/
├── changelog.d/                     # PR fragments (321.md, 402.md, 406.md, README.md)
├── assets/, eslint.config.mjs, esbuild.mjs, tsconfig.json, vitest.config.mts, playwright.config.ts, knip.json, cspell.json, apm.yml, .vscodeignore, .lockfile-lintrc.json, .devcontainer/
```

### 2.1 Webview modules and routing

`src/webview/app.ts` routes on `data-page` values via a `switch`:

| Route (`data-page`) | Renderer | Notes |
|---|---|---|
| `dashboard` (default) | `page-dashboard.ts` | Practice cards, daily activity, inline Skill Finder preview (LLM-gated), Calendar? (no) |
| `timeline` | `page-timeline.ts` | Day/Week/Range/Families; hash link `#view=…`; `getTimelineData`/`getTimelineSessionText` |
| `image-gallery` | `page-image-gallery.ts` | Branded "Coding Moments" |
| `output` | `page-output.ts` | Code Output tab; Token Usage tab only when `FF_TOKEN_REPORTING_ENABLED` |
| `burndown` | `page-burndown.ts` | Redirected to `dashboard` when flag off; nav item removed |
| `patterns` | `page-patterns.ts` | Work Hours / Calendar / Projects tabs |
| `curiosity` | `page-curiosity.ts` | Also start page via `?page=curiosity` |
| `github-app` | `page-github-app.ts` | Conditional nav (hidden when snapshot `absent`); fallback to dashboard when absent |
| `github-app-issue-credits` | `page-github-app-issue-credits.ts` | Same conditional visibility |
| `anti-patterns` | `page-antipatterns.ts` | Includes Rules list/editor (`page-antipatterns-editor.ts`), coverage heatmap (`page-antipatterns-heatmap.ts`), DSL reference modal (`page-dsl-reference.ts`) |
| `rule-editor` (alias) | `page-antipatterns.ts` | Legacy alias routed to Anti-Patterns; `page-rule-editor.ts` is **not imported** (orphan) |
| `rule-playground` | `page-rule-playground.ts` | DSL REPL. Routed and covered by E2E, but **no `data-page="rule-playground"` link exists in `dashboard-shell.ts` or any page** (the E2E harness adds one) |
| `data-explorer` | `page-data-explorer.ts` | Field distributions. Routed but **not in the generated sidebar nav** and no page links to it (its button queries `[data-page="rule-playground"]`, also absent); only reachable via direct route/harness |
| `skills` | `page-skills.ts` | Branded "Skill Finder"; LLM-only (redirect to dashboard when `llm=false`) |
| `config-health` | `page-config.ts` | 4 sub-tabs + `page-context-mgmt.ts` and `page-prompt-cache.ts` / `page-token-types.ts` helpers |
| `level-up` | `page-experiments.ts` | Tabs: Learning (`page-learning.ts`), Achievements (`page-achievements.ts`), SDLC (`page-sdlc.ts`), Share (`page-peers.ts`); LLM-only route guard (`llm=false` → dashboard) though Achievements/SDLC/Share are log-only |
| `__unknown__` | inline "Unknown page" | |

**Unrouted / legacy modules** (see `test-and-quality.md` §11): `page-insights.ts` (482 lines, imports only `getInsights`), `page-workflows.ts` (132 lines, `getWorkflowOptimization`), `page-rule-editor.ts` (631 lines, superseded by Anti-Patterns Rules tab), `vibe-roles.ts` (95 lines, imports `getAntiPatterns`). `knip.json` explicitly ignores those three pages plus `vibe-roles.ts`. `page-learning-state.ts`, `page-learning-snake.ts`, `page-learning-templates.ts`, `page-dsl-reference.ts`, `page-peers.ts`, `page-achievements.ts`, `page-sdlc.ts` are internal/imported modules (not standalone routes).

Sidebar shell (`dashboard-shell.ts`): Observe (Dashboard, Timeline, Coding Moments), Measure (Output, Burndown when flag, Patterns, Curiosity), GitHub App group (hidden by default; Productivity, Issue credits), Improve (Anti-Patterns, Skill Finder `.llm-only`, Context Health, Level Up `.llm-only`), plus workspace combobox/Current–All toggle and harness select. Canvas shell is built with `getDashboardShellHtml({includeSkillFinder:false, includeLevelUp:false})`.

---

## 3. Component Architecture

### 3.1 Extension host (`src/extension.ts`)

- Installs runtime debug hooks (`installRuntimeDebugHooks`), creates Output channel "AI Engineer Coach" (also registers un-contributed command `aiEngineerCoach.showOutput`), logs build info + runtime.log path.
- Sets trust infrastructure: `createTrustGate(context.globalState)`, `setDefaultTrustStore`, `setWorkspaceTrustProvider(() => vscode.workspace.isTrusted)`, `clearPending()`.
- Loads rule + metric layers **asynchronously** in parallel for `workspaceFolders?.[0]?.uri.fsPath` with the trust gate (`loadAllRuleLayersAsync`, `loadAllMetricLayersAsync`), logs counts. `ready = Promise.all([rulesPromise, metricsPromise])`.
- Registers contributed commands: `aiEngineerCoach.open`, `aiEngineerCoach.reload`, `aiEngineerCoach.exportSummary`, `aiEngineerCoach.reviewLocalRules`, `aiEngineerCoach.showReleaseNotes` (registered by `registerWhatsNew`, package.json contributes 5 commands; `showOutput` is runtime-only).
- On `vscode.workspace.onDidGrantWorkspaceTrust`: reloads rule/metric layers, invalidates detector registry, reloads an open dashboard.
- On `open`/`reload`/`exportSummary`/`reviewLocalRules`: awaits `ready`; if pending local rule/metric files exist, runs `reviewPendingTrust` modal + multi-select QuickPick; approving writes hashes to `globalState`, reloads layers, invalidates detector registry, reloads Dashboard panel.
- Lazy-loads `./webview/panel` via dynamic import (`loadPanelModule`) so activation stays cheap.
- Registers `registerWhatsNew(context)`, `registerTools(context, () => panelCache.analyzerInstance)`, `registerChatParticipant(context)`, then after `ready` registers `DashboardSidebarProvider` for webview view `aiEngineerCoach.welcome`.
- Panel module uses `panelCache` (singleton module state) so analyzer/parse result survive panel hide/dispose? (cache lives in module until cleared on forced reload).

### 3.2 Dashboard panel host (`src/webview/panel.ts`)

- `DashboardPanel.createOrShow(extensionUri, context, forceReload)`: singleton `DashboardPanel.instance`; when existing, reveals at active editor column (or column one) and reloads if forced. Creates webview panel with `enableScripts: true`, `retainContextWhenHidden: true` (comment notes ~10–20MB hidden memory trade-off), `localResourceRoots: [<extensionUri>/dist]`.
- Constructor sends the static shell HTML (`getDashboardHtml`), wires `onDidReceiveMessage`, `onDidChangeViewState` debug logging, `onDidDispose`, and `vscode.lm.onDidChangeChatModels(() => refreshCapabilities())`, then starts `loadData(forceReload)`.
- **`loadData` flow**:
  1. If `forceReload`: `clearCache()` (disk cache + sidebar stats), `clearCatalogCache()`, `panelCache.clear()`.
  2. If `panelCache` has analyzer+result (reopen): replays phase 4/5 progress with stored totals, awaits `panelCache.analyticsReady`, publishes `dataReady`, logs `sync-timing result=warm-cache`. No parse.
  3. Cold: sends phase 0 "Discovering log directories"; `findLogsDirs()` (`findVsCodeDirs`+`findXcodeDirs`); `hasExternalHarnessSources()` checks Claude/Codex/OpenCode; if no dirs and no external source → error page "No AI coding session logs found…".
  4. `parseAllLogsViaWorker(dirs, sendProgress)` (child process; progress routed through `sendProgress`).
  5. Creates `Analyzer(parseResult.sessions, editLocIndex, workspaces)`, starts `analyzer.warmUp(progress, fork)` (in parallel via warm-up worker), stores parse result+analyzer+analyticsReady+totals in `panelCache`, awaits analyticsReady.
  6. Sends phase 5 Ready and `dataReady {currentWorkspace: vscode.workspace.name || '', skippedFiles, skippedLines}`; flushes queued messages received before data ready (requests are buffered in `pendingMessages` until `dataReady`).
  7. Error path: clears panel cache if it still holds this analyzer, shows error page (waits until webview posts `ready` or 10 s so a still-loading page can't undo it).
- Progress throttling: `createProgressThrottle(sendRaw, 250ms)` — immediate on phase change, `workspacePlan`, `workspaceDone`, or `pct >= 100`; otherwise at most one per 250 ms, with a queued update flushed before the next immediate one; `pickProgressTotals` carries found-so-far totals across ticks. Replayed to a reloaded webview on `ready`.
- Message handling order: `type:'ready'` handshake → `isRequestMessage` shape check (params must be object) → `openExternal` (safe HTTPS validation via `isSafeExternalHttpsUrl`) → `showOutput` → `saveModelBudgets`/`loadModelBudgets` (globalState key `modelBudgets`, allowed before data ready) → `getCapabilities` (Copilot probe, before data ready) → `requestService.tryHandle` (custom async extension methods) → buffer until `dataReady` → `getRpcHandler(method)` from `panel-rpc.ts` → response/error via `postResponse`/`errorResult`. Async handler results are supported.
- LLM capability: `probeLlm()` serialized via `probeChain`, calls `isCopilotModelAvailable(3000)`. `getCapabilities` returns `{host:'vscode', llm}`; `onDidChangeChatModels` re-probes and pushes `{type:'capabilities', host:'vscode', llm}` only on a real flip. `sentLlm` reset on reload.
- External links: `vscode.env.openExternal` only for `https://` URLs with no userinfo/control chars.
- `reload(force)`: skipped while loading; watcher-triggered reloads suppressed within 10 s (`reload-skipped-cooldown`) unless forced. Clears analyzer/parseResult/pending/dataReady/lastProgress/capability and reloads shell + data.
- Sidebar view (`panel-sidebar.ts`): separate small webview (`sidebar.css` + inline nonce script), shows cached harness names + last sync time from `sidebar-stats.json`, build stamp footer (tooltip from `formatBuildTooltip`), buttons open / sync / What's new, allowlisted commands only (`aiEngineerCoach.open|reload|showReleaseNotes`). Updated after each `dataReady` (`saveSidebarStats` + `instance.refresh()`).

### 3.3 RPC layer (`panel-rpc.ts`, custom methods in `panel-request-service.ts`)

- **Contract** in `src/core/types/rpc-types.ts`: `RpcMethodMap` (typed params/result per method), `ExtensionMethodMap` extends it with host-only/agent methods, `ErrorResult = {error: string}`, `RpcResult<T> = T | ErrorResult`, `TypedRpcHandlers` pins handlers to the map. `getRpcHandler(method)` returns from `rpcHandlers` or undefined.
- `validateDateFilter(params)` picks `fromDate,toDate,workspaceId` (or `workspace` alias), `harness` strings; returns undefined if empty. `validateBurndownConfig` accepts `{sku (default 'pro'), customBudget?, month?, modelBudgets?}` with positive finite model budgets. `validateTimelineTextScope` requires finite `from`/`to` with `to > from` and ≤50,000 turns with finite `t` and optional string `id`.
- RPC methods (44 in `RpcMethodMap`): `getWorkspaces, getHarnesses, getHarnessBreakdown, getDailyActivity, getWorkspaceBreakdown, getHourlyDistribution, getHeatmap, getCodeProduction, getConsumption*, getBurndown*, getAiCredits*, getAiCreditBurndown*, getTokenCoverage*, getTimelineData, getTimelineSessionText, getSessions, getSessionDetail, getWorkLifeBalance, getAntiPatterns, getHarnessComparison, getParserCoverage, getParserPreview, getWorkflowOptimization, getStats, getGitHubAppMetrics, getGitHubAppIssueCredits, getConfigHealth, getInsights, getCuriosity, getFlowState, getContextManagement, getWorkspaceContextSessions, getContextRangeAvailability, getPromptCache, getPromptCacheSessions, getSessionTimeline, getTokenTypes, getCalendarActivity, getProjectOverview, getImageGallery, getSessionImages, getRuleEditor, getRulePreview, getRuleSource, saveRule, updateRuleThreshold, reviewLocalRules, generateRule, testRuleLive, explainOccurrence, getRuleCoverage, getFieldSchema, getMetricPrimitives, getFunctionCatalog, getMetricList, evaluateExpression, calibrateRule, runRuleTests, compileNlRule, getDataExplorer, getDataExplorerFields, importRegistryRules, getRegistryCatalog` (`*` gated by `FF_TOKEN_REPORTING_ENABLED`). Extension/custom methods: `openExternal, createSkill, generateSkillContent, generateLearningQuiz, generateLearningResources, generateCodeComparison, generateDidYouKnow, exportSummary, installSkill, installCatalogItem, triageSkills, discoverCatalog, triageCatalog, reviewContextFiles, getWorkspaceDeps, getSdlcToolAnalysis, getSdlcRepoScan, getSdlcGitHubData, saveModelBudgets, loadModelBudgets, showOutput, getCapabilities`.
- Session detail and Timeline text are reloaded from disk in the parse worker (`loadSessionFromDisk`, `loadTimelineTextFromDisk` via `session-images.ts` source requests) rather than sent to the webview with the dataset. Rule save path validation restricts writes to personal or project rules dirs (`classifyRuleWritePath`, `resolveRuleFilePath`); in-memory sessions/text are stripped for memory.
- `getCapabilities` returned from `panel.ts` (not `panel-rpc`). `getSdlcGitHubData` performs external GitHub API calls with OAuth token.

### 3.4 Webview client (`app.ts`, `shared.ts`, `render.ts`)

- `shared.ts`: RPC client using `vscode.postMessage({type:'request', id, method, params})`, pending map, timeouts 120 s / 300 s for `LLM_METHODS = {generateRule, explainOccurrence, generateSkillContent}`; `rpcAllSettled` per-call fallbacks; `initMessageListener` handles `response`, `progress`, `dataReady` and posts `{type:'ready'}` in a microtask; Chart.js registration; HTML tagged template with auto-escaping and `SafeHtml` symbol; `SafeHtml` wrappers (`rawHtml` restricted by ESLint, `safeNumber`, `safeCssClass`, `safeCssValue`); `setHtml` is the only `innerHTML` sink and goes through Trusted Types policy `coach-html`; color palette and Chart factory (`createChartFrom` skips stale canvas instead of throwing); score color/label thresholds (`SCORE_EXCELLENT=80`, `SCORE_GOOD=60`, `SCORE_FAIR=40`, `PROGRESS_ALMOST=70`, `PROGRESS_STARTED=30`); `withErrorBoundary` catches sync throws and rejected promises and renders fallback with reload hint.
- `app.ts`: start page (`?page=curiosity` or Timeline hash link else dashboard); `FF_TOKEN_REPORTING_ENABLED = false` removes Burndown nav; GitHub App nav hidden until snapshot not absent; loading screen (`loading-screen.ts`, `loading-grid-*`, `telemetry-strip.ts`, `skipped-banner.ts`); `handleProgress` coalesces renders with `requestAnimationFrame`; `onDataReady` refreshes badges (`getStats`, `getAntiPatterns`, `getCodeProduction`), loads workspaces/harnesses filters, waits for GitHub App snapshots + `loadCapabilities()` + ready-summary hold (≥0.4 s slow loads show "ready" summary per docs; `showLoadingReady()` decides hold), then navigates and shows skipped-file banner with link to `showOutput`.
- `navigateTo(page)`: normalizes feature flags (`burndown`→dashboard when off, GitHub App pages→dashboard when absent), redirects `skills`/`level-up` to dashboard when `!llmAvailable()`, clears Timeline hash when leaving Timeline, updates `.active` nav links, calls `renderPage`.
- `renderPage`: if not data-ready or loading screen mounted, keeps loading UI; otherwise unmounts Preact, clears content, shows spinner, destroys charts, dispatches to page with `withErrorBoundary`.
- Filters: `currentFilter = {workspaceId?, harness?}`. Workspace combobox lists recent (top 5 by activity) then alphabetical, scoped by selected harness, renders ≤100 items with "N more — keep typing" hint; harness change may clear incompatible workspace selection. Changes re-render current page and refresh badges. Workspace "Current" toggle matches session workspace whose name contains VS Code workspace name (case-insensitive) among loaded options.
- Nav hints (`nav-hint.ts`): `data-nav-hint` opens specific tabs (Anti-Patterns group, Timeline context tab, etc.).

### 3.5 Extension-side AI service (`panel-request-service.ts`, `panel-llm*.ts`, `panel-catalog.ts`)

Documented in detail in `analytics-models.md` §20. Architectural points: `PanelRequestService` owns the 18 custom handlers; unknown methods fall through; each handler posts `{type:'response', id, data}` or `{type:'response', id, data:{error, …extra}}`; events via `{type:'event', method, data}` (e.g. `reviewProgress`). `panel-llm.ts` centralizes redaction before `sendRequest`, timeouts/retries/deadline, structured-output options, and JSON repair. `panel-catalog.ts` fetches the awesome-copilot feeds with in-flight de-dupe and memory cache.

### 3.6 Chat participant and LM tools

- `chat/participant.ts`: participant id `aiEngineerCoach.aicoach`, sticky; slash commands `summary`, `improve`, `compare`, `flow` each with a `defaultPrompt` (used when command invoked with no text); fallback prompts; follow-ups (Improve, Compare tools, Flow state; suppressed if result metadata `suppressFollowups`).
- Agentic loop: system prompt (`buildSystemPrompt`: persona, current date, tool heuristics from `TOOL_DEFS`), history converted from `ChatContext` including other participants, capped at `MAX_HISTORY_CHARS = 12_000` most-recent chars; up to `MAX_TOOL_ROUNDS = 8` model rounds; streams text to `response.markdown`, invokes tool calls via `vscode.lm.invokeTool` with `toolInvocationToken`, feeds `LanguageModelToolResultPart` back; after 8 rounds appends a "Reached the maximum number of tool calls" note. No tool-result token limit implemented here (formatters trim arrays).
- `mcp/tools.ts`: 13 tool defs (summary, activity, credits, codeProduction, flow, patterns, insights, wellbeing, workflows, harnessComparison, sessions, contextHealth, timeline) each renders JSON through `mcp/formatters.ts`, redacts secrets at a single `textResult` egress (`redactSecrets(JSON.stringify(data))`). Tool invocation requires `panelCache.analyzerInstance` (dashboard loaded once), else returns "No data loaded yet…". `credits` returns the fixed "Don't Panic" message while token reporting is disabled (note: message text includes an instruction for the model to relay it as-is). Timeline tool masks names/repos/branches and validates `date` as civil date.
- Chat/system prompt treats tool outputs as untrusted data; `redactSecrets` applied to tool result text.

### 3.7 Canvas host (`src/canvas/host.ts`, `.apm/extensions/ai-engineer-coach/extension.mjs`)

- Canvas extension: imports `@github/copilot-sdk/extension` (`joinSession`, `createCanvas`), owns loopback `http` server on `127.0.0.1:0`; computes `repoRoot` from its own file location (`__dirname/../../..`), `distDir = repoRoot/dist`, `repoName = basename(repoRoot)`. `/status` reports built state; when `dist/webview/app.js` and `dist/canvas-host.cjs` exist, loads `createCanvasHost({distDir, repoName})` (failure swallowed → setup page). Otherwise `/` serves a "Build required" setup card polling `/status` every 2.5 s and reloading when built (instructions: `npm install && npm run build`; Node 22/24 on PATH caveat from README). Canvas declared `id: 'dashboard'`, displayName "AI Engineer Coach", input schema `{page?: 'dashboard'|'curiosity'}`; `open()` returns `{url: baseUrl or baseUrl/?page=curiosity, title, status}`.
- `canvas-host.ts` (`createCanvasHost`): routes `/` (dashboard shell with theme vars + `BRIDGE_SHIM`), `/app.js`, `/app.js.map`, `/styles.css`, `/events` SSE, POST `/rpc` JSON. RPC validation: requires `content-type: application/json` (else 415); origin/host check — `Host` must be `127.0.0.1` (any port? parsed URL hostname check), `Origin` absent allowed else must equal host (403 otherwise); envelope `{id, method, params}`; responses `{type:'response', id, data}`; `dispatchRpc`: `getCapabilities → {host:'canvas', llm:false}`, `HOST_STUBS` (exportSummary cancelled, getWorkspaceDeps `{deps:[]}`, SDLC stubs, model budgets no-ops), `AGENT_ONLY` set → `{error:'This feature requires the local agent in VS Code.'}`, else if not ready `{error: loadError ?? 'Data is still loading.'}`, else `getRpcHandler` or unknown-method error. Errors returned in JSON envelope.
- Startup: `findLogsDirs()` → `parseAllLogsViaWorker(dirs, sendProgress, {fork: forkNode})` where `forkNode` forces `execPath:'node'` (canvas provider is not necessarily Node) with `stdio: ['ignore',2,2,'ipc']` and advanced serialization inherited; constructs `Analyzer`, warms up with `forkNode` (120 s timeout in warm-up host when `forkWorker` is supplied; canvas README documents 2-minute limit), broadcasts progress SSE and final `dataReady {currentWorkspace}`. Failures set `loadError` and send progress phase −1.
- `BRIDGE_SHIM` defines `acquireVsCodeApi` before `app.js`: `postMessage` handles `ready` by opening SSE `/events`; `request` → `fetch('/rpc')` and re-dispatches response as `window` `MessageEvent`; `openExternal` only opens `https://` URLs via `window.open(..., 'noopener')` with control-char/credentials checks; state stored in `localStorage` key `ai-engineer-coach-canvas-state`. SSE replays last progress + `dataReady` on connect.
- Canvas includes no `vscode` module; assets are read relative to `dist/` from the checkout `repoRoot`. `.github/extensions/ai-engineer-coach/extension.mjs` is a one-line forwarding stub to the `.apm` source. Known limitation (README): apm deploys only the canvas entry file, not `dist/`, so an installed consumer project sees the setup card.
- **Note:** `AGENT_ONLY` includes `explainOccurrence` and `generateRule` (so the "Why?" buttons/Rule AI builder are unavailable in canvas); docs say Skill Finder, Learning, Level Up hidden and context review read-only.

---

## 4. End-to-End Data Flow

```
Log roots on disk
  ├─ VS Code / Insiders / Server workspaceStorage/chatSessions + chatEditingSessions (+ sibling Copilot CLI events.jsonl/workspace.yaml)
  ├─ ~/.copilot/session-state, ~/.copilot/history-session-state (Copilot CLI/App)
  ├─ Xcode SQLite DBs (~/.config/github-copilot/xcode)
  └─ external harnesses discovered by parser-harnesses: Claude Code (~/.claude/projects…), Codex CLI (~/.codex…), OpenCode (~/.local/share/opencode…)
        │
        ▼  findLogsDirs() + external source presence
Parse worker (child process, --max-old-space-size=4096, --expose-gc, retry at 6144 on OOM-looking errors)
  ├─ Phase 0 Discover dirs → Phase 1 Check cache (memory cache in host; disk cache load + dir fingerprints)
  ├─ Phase 2 Parse session logs: cold parse may fork shard processes (AEC_PARSE_SHARDS or default = min(cores-1, mem/1.5GiB, (avail-2.5GiB)/0.75GiB, 8); 0 = serial)
  │     each shard parses workspace folders or external harnesses into journaling maps; coordinator applies results in serial order
  ├─ Phase 3 Scan external harnesses (uncached sources always collected; changed CLI/App dirs re-read)
  ├─ Phase 4 (in host) Preparing analytics / warm-up worker → antiPatterns + configHealth cached in Analyzer
  └─ Phase 5 Ready
        │  Progress messages (throttled), chunked result IPC (session chunks, ack window 4), telemetry every 500 ms
        ▼
Host: ParseResult {workspaces, sessions (stripped text), editLocIndex, sessionSourceIndex, parseWarnings}
  ├─ disk cache written asynchronously via cache-write-worker (crash-safe temp+rename, data before meta), awaited ≤30 s before worker `done`
  └─ Analyzer(sessions, editLocIndex, workspaces): withInheritedTurnsRemoved + drop turn-less non-fork sessions; warmUp worker caches getAntiPatterns/getConfigHealth
        │
        ▼  Webview RPC (postMessage or canvas HTTP/JSON) → panel-rpc handlers → analyzer methods / disk reloads in worker
Webview (dist/webview/app.js): renders pages with Preact/htm/Chart.js; loading screen until dataReady; filters (workspace/harness), per-page date ranges; webview state via vscode.setState
```

Key invariants:
- **Canonical order:** every parse path returns sessions/workspaces sorted by `parse-order.ts`, so cached, serial and sharded parses produce identical results.
- **Memory stripping:** session/request text fields are stripped during parse (`stripSingleSession`) except heavy text needed for analysis is kept only until cached; `stripSessionsForMemory` runs before analyzer hand-off; full text for session detail / Timeline text / images is re-read from source on demand in the parse worker via source requests.
- **Caching:** memory cache (`getMemoryCache`) + disk cache under `~/.copilot-analytics-cache/` (`parsed.json`, `meta.json`, `sidebar-stats.json`, `runtime.log`). Cache version `CACHE_VERSION = 34`; oversized/malformed caches ignored and re-parsed (limits 1 GiB data, 64 MiB meta); dir fingerprints (`DirMeta`: chat count/mtime max, edit count/mtime max, CLI sibling size:mtime || '-') decide stale dirs; cache write is atomic (temp file mode 0600, rename retry on EPERM/EACCES/EBUSY, meta committed after data; stale temp files >15 min cleaned). Missing-cache root degrades gracefully.
- **Load phases** (`load-phases.ts`): `LOAD_PHASES = ['Discovering log directories','Checking cache','Parsing session logs','Scanning external harnesses','Preparing analytics','Ready']`; phase start percentages `[0,2,10,75,85,95]`, widths `[2,8,65,10,10,5]`; `phasePct(phase, intraPhase)` clamps 0–100; `SLOW_ITEM_MS = 2000` marks slow items; `LoadItem` carries display paths only (home shortened to `~`, account folder hidden).

---

## 5. Lifecycle, Activation, Reload and Commands

- **Activation events** (`package.json`): `onCommand:aiEngineerCoach.open`, `.reload`, `.exportSummary`, `.reviewLocalRules`, `.showReleaseNotes`, `onView:aiEngineerCoach.welcome`. No `*` activation. `capabilities.untrustedWorkspaces.supported: "limited"` — project-level rules/metrics are not loaded in untrusted workspaces; built-in and personal rules still work.
- **VS Code contributions:** activity bar container `aiEngineerCoach` (icon `$(graph)`) with webview view `aiEngineerCoach.welcome` titled "Dashboard"; 5 contributed commands with titles/icons; 1 setting `aiEngineerCoach.showReleaseNotesAfterUpdate` (boolean, default true, application scope); chat participant; 13 `languageModelTools` with input schemas (all filter tools expose `fromDate,toDate,workspaceId,harness`; sessions adds `sessionId,page,pageSize,search`; timeline adds `date`).
- **Reload paths:** user command `reload` / sidebar "Sync Sessions" → `DashboardPanel.createOrShow(..., true)` → if panel exists `reload(true)` clears caches and reloads; panel created fresh otherwise. Panel `reload(false)` cooldown 10 s (intended for watcher-triggered reloads; no file watcher is currently registered in `panel.ts`/`extension.ts` — `[TBC]` whether a watcher exists elsewhere; observed none). Reopen/closed panel while data loaded in the same extension host reuses `panelCache` ("warm-cache" sync) without re-parsing.
- **What's New** (`whats-new-vscode.ts`, `core/whats-new.ts`): on activate `announceUpdate` reads bundled `changelog.md` (case-insensitive search in extension root), latest trusted `## YYYY-MM-DD` (valid real date ≤ tomorrow UTC; `DATE_BEFORE_TRACKING = '2026-05-06'` baseline when prior use exists and no stored date). `globalState` key `aiEngineerCoach.lastSeenChangesDate`; announces once when current > previous, not on fresh install (no prior `sidebar-stats.json`), and not when the configured setting is false; options "What's New" (opens Markdown preview, fallback `showTextDocument`) and "Don't Show Again" (sets setting false globally); updates stored date even when not announced so older builds don't re-announce. Command always opens bundled changelog.
- **Deactivate:** logs only (`runtimeDebug('extension','deactivate')`).
- **Panel update triggers:** language-model availability changes (`onDidChangeChatModels`), workspace trust grant, trust approval reload.

---

## 6. Persistence and State Inventory

| Store | Keys / files | Owner | Contents |
|---|---|---|---|
| VS Code `context.globalState` | `aiEngineerCoach.ruleTrust.v1` | `rule-trust.ts` | `Record<canonicalAbsPath, {hash: sha256, approvedAt}>` for personal/project rule+metric files |
| VS Code `context.globalState` | `aiEngineerCoach.lastSeenChangesDate` | `whats-new-vscode.ts` | last announced changelog date |
| VS Code `context.globalState` | `modelBudgets` | `panel.ts` | `Record<string, number>` user model budgets (burndown) |
| Webview state (`vscode.setState` / canvas `localStorage`) | `achievementState`, `learningState`, `loadingDetailsOpen`, Timeline view/dates state, page-specific UI state (e.g. prompt text visibility) | webview pages / `app.ts`; canvas key `ai-engineer-coach-canvas-state` | ephemeral UI state, unlock dates, learning progress/caches |
| VS Code workspace configuration | `aiEngineerCoach.showReleaseNotesAfterUpdate` | `whats-new-vscode.ts` | boolean |
| Disk cache dir `~/.copilot-analytics-cache/` (resolved lazily from `HOME`/`USERPROFILE`) | `parsed.json`, `meta.json` (`{version, dirMetas, savedAt}`), `sidebar-stats.json` (`{harnesses[], savedAt}`), `runtime.log` | cache.ts / runtime-debug.ts | serialized parse result + dir fingerprints (cached transcripts may contain pasted secrets → dir chmod 0700, files 0600 best-effort); runtime log capped/truncated at 10 MB on write |
| User rule/metrics dirs | `~/.ai-engineer-coach/rules/*.md`, `~/.ai-engineer-coach/metrics/*.metric.md`, `<workspace>/.ai-engineer-coach/rules/` and `.../metrics/` | rule-loader | user-authored markdown (trust-gated) |
| Installed skills (write paths) | `~/.agents/skills/<slug>/..., ~/.agents/agents/<slug>/...` | `installSkill` / `installCatalogItem` | only `.md`, path-validated under home |
| Summary export | chosen folder `ai-engineer-coach-summary-YYYY-MM-DD.{md,json}` | summary-export | user-selected output |
| Built stamp | `dist/build-info.json` + `__AIC_BUILD_INFO__` in every bundle | esbuild | `{version, commit, dirty, branch, builtAt}` |
| In-memory only | `panelCache` (parseResult, analyzer, analytics promise, parse totals), `Analyzer.cache`, `CuriosityAnalyzer.summaries` (≤32), detector registry caches, instance caches (catalog, scrub context, sentence cache 4096/1 MB) | various | cleared on forced reload / invalidated |

No databases are written. Session logs and attachments are never modified (read-only).

---

## 7. Security and Privacy Model

### 7.1 Trust boundaries and invariants

- **Read-only**: parsers and analyzers never write to session logs/attachments. Only writes: cache dir, user rule override files (via Rule Editor save to personal/project rules dirs, validated with `classifyRuleWritePath`), installed skill markdown under `~/.agents/...` via `safeJoinUnder` (segment allowlist `[A-Za-z0-9._-]`, no `.`/`..`, allowed extension `.md`, resolved path must remain under base), summary export to user-picked folder.
- **Zero telemetry**: no telemetry SDK or analytics; diagnostics write to local `runtime.log` and the Output channel only. `runtimeDebug` lines include process memory summary and local-only details; `promptCacheReport` suppresses parser diagnostics.
- **Local-only analysis**: core analysis paths make no network calls. Network egress is limited to explicitly listed features (§7.5).

### 7.2 Webview hardening

- **CSP** (dashboard HTML, `panel-html.ts`): `default-src 'none'; style-src ${cspSource} 'unsafe-inline'; style-src-elem ${cspSource}; style-src-attr 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${cspSource} data: https://github.com https://avatars.githubusercontent.com; font-src ${cspSource}; require-trusted-types-for 'script'; trusted-types coach-html default`. `localResourceRoots` restricted to `dist/`; all scripts carry a random 16-byte base64url nonce (`getNonce`). No `webview.asWebviewUri` assets beyond bundled CSS/JS; images limited to CSP source/data/GitHub avatars.
- **Trusted Types**: browser enforces trusted types; `shared.ts` `setHtml` is the only `innerHTML` sink and uses policy `coach-html` (neutralizes `<script` tags and `javascript:|vbscript:|data:` substrings as a backstop). `render.ts` creates the `default` policy for SVG-only usage (per comments). `rawHtml` is lint-restricted to `shared.ts` via ESLint `no-restricted-imports`.
- **Output escaping**: `html` tagged template escapes strings/numbers/primitives; `SafeHtml` markers for trusted fragments; typed wrappers `safeNumber`, `safeCssClass` (`[a-zA-Z0-9_-\s]*`), `safeCssValue` (blocks `<>"'`;(){}`); `escapeHtml`/`escapeAttr` for sidebar and attribute contexts. ESLint `no-unsanitized/property|method` warn rules on webview code. E2E tests check escaped prompt text.
- **Message validation**: `isRequestMessage` requires `type:'request'`, string id/method, params absent or plain object (rejects arrays/primitives). `errorResult` canonical shape; responses only for ids pending in the webview; `openExternal` strictly `https:` with no control chars/credentials; sidebar commands allowlisted.
- **Canvas hardening**: loopback bind `127.0.0.1`; `Host` hostname must be `127.0.0.1`, `Origin` (if present) must equal host; content-type must be JSON (415); request bodies parsed defensively; `openExternal` shim allows only HTTPS without control chars/credentials and opens `_blank,noopener`; state in `localStorage`; agent-only methods rejected with message; `HOST_STUBS` empty shapes.
- **Error boundary**: `withErrorBoundary` catches render errors to avoid blanking; chart creation tolerates stale canvas.

### 7.3 Rule and metric trust / workspace trust

- Built-in rules/metrics are trusted. Personal and project markdown files are **untrusted DSL** (no JS execution, but can run regex/logic on local data):
  - TOFU approval: SHA-256 content hash + canonical absolute path (case-folded on Windows) in `globalState`. Editing content or path alias invalidates. Max 200 files per directory; parse failures logged.
  - Blocked files go to in-memory `pendingByPath`; `extension.ts` blocks dashboard open/export/review until modal review; approving selected files records hashes and reloads layers; `reviewLocalRules` command lists pending (review flow) or approved (revoke flow).
  - Project layer skipped entirely when `vscode.workspace.isTrusted` is false; dataset declares `untrustedWorkspaces: limited`. `onDidGrantWorkspaceTrust` reloads.
  - Rule Editor saves restricted to personal/project rules directories; rule ids sanitized to `[a-zA-Z0-9_-]`; updateRuleThresholds patches numbers only; DSL regexes validated (`dsl/safe-regex.ts` limits) to avoid catastrophic backtracking; DSL has no `eval`/`Function` execution of arbitrary code (interpreter).
  - Rule/metric markdown is shown/edited in webview; plain text rendered through escaping when displayed.

### 7.4 PII and secret scrubbing

- **At-rest/display scrubbing** (`session-labels.ts`, `session-workspace-meta.ts`, `secret-scrub.ts`, `secret-scrub`/`redact-secrets.ts`):
  - Display paths strip home to `~` and hide account-named folders (`display-path.ts`), progress/telemetry never send raw home paths (parser worker rewrites details).
  - Copilot CLI/App session metadata scrubbed at parse time (`workspace.yaml`): display name kept only when `user_named: true` and title isn't prompt prefix; branch/repo scrubbed; fork_count only. Model names masked in Timeline masked mode.
  - Timeline name/branch/repo scrub removes links, emails, drive/UNC/POSIX paths, OS account name (≥3 chars, excluding generic accounts), GitHub handles (from `~/.copilot/config.json` and gh `hosts.yml`); limits 90/60 chars.
  - **Timeline prompt text** is read on demand from source in the parse worker, filtered to the lane's scope, and scrubbed with `scrubText` (`secret-scrub.ts`: well-known token formats, Entra secrets, private key blocks, auth headers, Bearer/Basic, connection-string fields, strong/weak key assignments, CLI flags, hex/base32 keys, password-named prose, secret-question answers → `[secret]`); links/emails/home/names replaced; truncated. Never included in dataset, chat tool, or summary export; only local panel receives it.
  - **LM egress**: `redactSecrets` applied centrally to every message part in `callLlm`/`callLlmJson` (`panel-llm.ts`) and to every LM tool JSON result (`mcp/tools.ts`). `spotlight` datamarking after redaction for free-text snippets passed to LLMs (skill triage/cluster labels/examples, catalog triage, quiz samples, etc.); system prompts embed `UNTRUSTED_DATA_GUARD`. Workspace context review embeds labelled untrusted blocks with explicit security instruction; model outputs validated/clamped.
  - **Cache privacy**: cache dir owner-only; cache file mode 0600; cached transcripts can contain secrets users typed (not redacted at rest; runtime.log excludes prompt text but includes paths/metadata).
- **Images**: only local regular files, 4 images/turn, 10 MB/image, no remote URLs/network shares, no SVG rendering, special files rejected; reconstruction caps (50 MB) in worker; raw payloads not cached.

### 7.5 Network and LLM touchpoints (exhaustive by inspection)

| Feature | Endpoint / API | Trigger | Data sent |
|---|---|---|---|
| LLM generation/triage/review (quizzes, resources, code comparison, did-you-know, SKILL.md content, skill triage, catalog triage, context review, rule generation/AI builder, "Why?" occurrence explanations) | VS Code Language Model API (`vscode.lm` → copilot/auto model; cloud) | Explicit user action in webview/Rule Editor (user's VS Code consent) | Prompt-engineering context, developer languages/deps/workspaces, spotlighted prompt snippets/skill labels, workspace file tree/README/config/context-file contents (truncated ≤3000 chars each), occurrence session summary; secrets redacted centrally. Note: the final answer is produced by the model |
| Chat participant `@aicoach` | VS Code Chat model API (`request.model`) | User sends chat message | Question + conversation history (≤12k chars) + LM tool JSON results (redacted) |
| Community catalog discovery / install | `https://awesome-copilot.github.com/data/{skills,agents,instructions}.json`; `https://raw.githubusercontent.com/github/awesome-copilot/main/<path>` | Skill Finder "Analyze"/install; dashboard preview | No session content sent; GET only (`redirect:'error'`, size caps) |
| GitHub API (SDLC tab) | `https://api.github.com/repos/{owner}/{repo}/pulls`, `/copilot/coding-agent/runs`, `/agent-tasks`, `/collaborators` | SDLC GitHub data fetch with `vscode.authentication.getSession('github', ['repo','read:org'])` | OAuth token + repo identifier; `redirect:'error'` |
| Issue-credit org avatars (GitHub App page) | GitHub avatar URLs (per README; webview CSP allows `https://github.com` / `avatars.githubusercontent.com`) | Page render of ready issue credits | Repository owner name only |
| Docs links | External `https://docs.github.com/...` opened via `openExternal` | User click | None |
| Canvas assets | None (local loopback only) | | |

No other `fetch`/network calls exist in core analysis/parse paths (initial grep-verified: `panel-request-service`, `panel-catalog`, `panel-llm`, `github-app-database` uses local sqlite3 CLI, plus model API).

---

## 8. Process Model, Performance and Resource Limits

- **Workers/processes:**
  - `parse-worker.js`: forked child (`child_process.fork`) by `parser-worker-host.ts` with `--max-old-space-size=4096 --expose-gc`; 10-minute timeout; retries once at 6144 MB only for OOM/hard-abort-looking failures (`isRetryableWorkerError` matches heap out of memory / memory limit / SIGABRT / SIGKILL / exited with code). Uses worker_threads port when run as thread. Reports progress throttled at 200 ms in-worker (immediate on phase change/plan/done/100%), telemetry every 500 ms (`worker-telemetry.ts`), streams result chunks (`DEFAULT_SESSION_CHUNK_SIZE`; `parse-chunking.ts`) with parent ack window `CHUNK_ACK_WINDOW = 4` for process IPC (thread path never acks). Awaits `flushCacheWrites(≤30 s)` before `done` because host kills it on `done`.
  - **Sharding** (`parse-shard.ts`): on cold parse, worker forks shard processes (`--aec-parse-shard`) when `AEC_PARSE_SHARDS`/default >0. Default `defaultShardCount`: `min(cores-1, floor(totalMem/1.5GiB), floor((availableMem-2.5GiB)/0.75GiB), 8)`, minimum 1 if available enough for one shard (else 0 → serial). Env value must be integer ≥0; capped at `MAX_SHARDS = 16`; invalid → default. Tasks grouped heaviest first, singles for ≥4 MiB weight, up to 32 items/4 MiB per task, 2 tasks in flight/shard; each shard journals map writes + editLoc ops (`JournalMap`, `journalEditLocIndex`, `replayEditLocOps`) and coordinator applies in serial order; lost shards' outstanding items re-run in-process. Progress items mark `cli-session` reads; `LoadProgress.workspacePlan`/`workspaceDone` feed loading grid.
  - Prefetching in parser (serial path) and cold-parse limits: `MAX_PREFETCH_FILES = 600`, `COLD_PARSE_MAX_PREFETCH_FILES = 100`, `MAX_PREFETCH_FILE_SIZE = 20 MiB`, `COLD_PARSE_MAX_PREFETCH_BYTES = 64 MiB`, `MAX_PREFETCH_BYTES = 1 GiB`, prefetch timeout 15 s, `PREFETCH_TIMEOUT_MS`.
  - `warm-up-worker.js`: runs `Analyzer.getAntiPatterns()` + `getConfigHealth()` off-thread via `worker_threads.Worker` (timeout 30 s) or forked child when `forkWorker` supplied (canvas; timeout 120 s); structured clone deferred one timer tick so loading UI paints; fallback to sync warm-up only when not forked (fork failure throws). Result cached in Analyzer (`getAntiPatterns`/`getConfigHealth`).
  - `cache-write-worker.js`: worker thread receiving JSON payload, writes crash-safe temp+rename; falls back in-thread if bundle absent (tests/unbundled).
  - No separate process for analyzers beyond warm-up; RPC handlers run on the extension host (some are O(sessions) JS loops). Disk-reload handlers (`getSessionDetail`, `getTimelineSessionText`, `getSessionImages`) read `memoryCache`/`loadCacheData` to find the `SessionSource`, then `session-image-loader.ts` spawns a dedicated `worker_threads.Worker` of `parse-worker.js` and posts `{type:'session-detail'|'timeline-text'|'session-images', source, …}` requests (handled by `parse-worker.ts` `onMessage`), keeping full text off the host thread.
- **UI responsiveness:** throttle 250 ms host→webview (immediate structural messages); webview coalesces progress renders with rAF; loading screen 0.4 s+ shows ready summary; charts destroyed on page change; stale async renders check `isCurrent`/page identity in newer pages.
- **Loading-screen caps:** activity table keeps last 200 items (per docs/comments); workspace combobox renders ≤100 entries; `LoadItem` display paths only; telemetry includes heap limit/used, RSS, external buffers, CPU %.
- **Hard analytical caps:** anti-pattern details 200; weekly histogram 12 weeks; workspace breakdown 20; code production top languages/workspaces 15; workflow clusters 200, examples 5; curiosity evidence 20/activity, session samples 8, repeated groups 8, sequences examples 8, sentence cache 4096/1 MB, curiosity summary cache 32; timeline text 50,000 turns, text cuts 4000/1500; timeline range 92 days; prompt cache rows/request 12, models 12, workspaces 10, top sessions 10, workspace sessions 20, breaks/session 100, timeline buckets 120; context composition workspaces 10, segments 12, session segments 8, system segments 40; achievements sessions fetch 100; SDLC sessions fetch 500; getSessions pageSize RPC cap 100. Token-usage schemas: `MAX_TURN_COMPACTIONS = 20`, `MAX_TURN_SUBAGENT_RUNS = 50`, string lengths ≤64, zod strict validation. Parser limits: `MAX_RECENT_ENTRIES`, log sizes, curiosity limits (256k chars, 256 sentences, 32k line), vs code state reconstruction 50 MB, image 10 MB/4 per turn, catalog feed 5 MiB / item 1 MiB.
- **Bundle size budget:** `scripts/check-bundle-size.mjs` enforces `dist/extension.js ≤ 2 MB` and each root `*.vsix ≤ 5 MB` (CI runs after package). Runtime dependencies are bundled (esbuild); `.vscodeignore` excludes `node_modules/`, `src/`, tests, maps, docs, configs.
- **Performance tooling:** benchmarks (`scripts/benchmark-edit-index.mjs`, `benchmark-memory.ts`, `benchmark-reload-stability.ts`, `oom-repro.ts`, `parser.bench.ts`), data inventory scripts, parity (`scripts/parse-parity.ts`), smoke-test, synthetic log generator.

---

## 9. Build, Packaging and Release

### 9.1 TypeScript / esbuild

- `tsconfig.json`: target ES2022, module ES2022, moduleResolution bundler, `strict: true`, `noImplicitOverride`, `esModuleInterop`, `skipLibCheck`, `forceConsistentCasingInFileNames`, `declaration: false`, `noEmit: true`, types `["node"]`; includes `src/**/*.ts`, `tests/vscode/**/*.ts`.
- `esbuild.mjs`:
  - `buildInfo = computeBuildInfo()` from `scripts/build-info.mjs` (version, short commit, dirty, branch, ISO UTC builtAt); injected via `buildInfoOptions` plugin (virtual module for `__AIC_BUILD_INFO__`) into **every** bundle and written to `dist/build-info.json`.
  - Node bundles (`platform:'node', target:'es2022', format:'cjs', sourcemap:true, external:['vscode']`): `extension → dist/extension.js`, `warm-up-worker → dist/warm-up-worker.js`, `parse-worker → dist/parse-worker.js`, `cache-write-worker → dist/cache-write-worker.js`, `canvas-host → dist/canvas-host.cjs`.
  - Webview bundle (`platform:'browser', target:'es2022', format:'iife', sourcemap`): `src/webview/app.ts → dist/webview/app.js`.
  - Copies `src/core/rules/*.md → dist/rules/`, `src/core/metrics/*.metric.md → dist/metrics/`.
  - Bundles CSS in fixed order: `styles.css`, `styles-pages.css`, `styles-github-app.css`, `styles-github-app-issue-credits.css`, `styles-skills.css`, `styles-learning.css`, `styles-token-types.css`, `styles-timeline.css`, `styles-loading.css` → `dist/webview/styles.css`; copies `styles-sidebar.css` separately.
  - `--watch`: rebuilds and restamps all bundles + `dist/build-info.json` after changes (via `createWatchStamp`), watches CSS files manually and restamps.
  - `npm run build` runs `node esbuild.mjs`; `vscode:prepublish` runs `npm run build`; `npm run watch` watch mode.

### 9.2 Packaging (`npm run package`)

`scripts/package-readme-swap.mjs`:
1. `restoreInterrupted(root)`: restores `README.md`/`CHANGELOG.md` from backups `README.github.md`/`CHANGELOG.github.md` left by a killed run; deletes stale `.aic-staging`.
2. Computes build stamp and dated changelog (`buildChangelog({root})` merging `CHANGELOG.md` + `changelog.d` dated by git history of `main`/`origin/main`) **before** the swap so swap doesn't dirty the stamp.
3. Stages `README.extension.md` as README and dated changelog as CHANGELOG; parks originals as `*.github.md`; renames staged into place; runs `vsce package --allow-missing-repository --no-dependencies` with `AIC_BUILD_INFO=JSON(buildInfo)` env; always restores originals (or reports manual restore).
4. `vsce` invokes `vscode:prepublish` → `npm run build`. Output `ai-engineer-coach-0.1.0.vsix` at repo root (version never changes — "no versioned releases" policy; builds identified by stamp; `code --install-extension --force` needed to replace).
- `.vscodeignore`: ships README(+LICENSE if present)+dist only; excludes src, scripts, tests, docs, `.github`, `.apm`, configs, dev state, `**/*.test.ts`, maps, `*.vsix`, assets except icon (`assets/icon.png` referenced; svg/screenshots excluded), node_modules.
- **Changelog system:** `skills/changelog-fragments.md`, `changelog.d/<PR>.md` Keep-a-Changelog headings; `scripts/build-changelog.mjs` + `scripts/changelog.mjs`; tests `changelog.test.mjs`, `build-changelog.test.mjs` verify `CHANGELOG.md` valid unique newest-first dates, fragment parsing, real git merge/squash dates. `npm run changelog [-- --out <file>]` prints/writes dated changelog; packaged as `extension/changelog.md` for What's New; `LAST_SEEN` announcement logic (§5).
- **Build stamp consumers:** `src/core/build-info.ts` (`formatCommit`, `formatBuildTime`, `formatBuildDetails`, `formatBuildTooltip`, `formatBuildLogFields`), sidebar footer (`build-info-footer.ts`), extension activation log, `dist/build-info.json`, packaged-VSIX tests assert stamp matches manifest/GITHUB_SHA and installed footer/runtime log.
- **Packaged VSIX tests** (`npm run test:vscode`): compiles `tests/vscode` (`tsconfig.build.json`), packages a VSIX (or `--vsix` path), installs into isolated `.vscode-test` profile with ExTester; verifies artifact SHA unchanged, installed assets exist (extension.js, parse-worker.js, warm-up-worker.js, cache-write-worker.js, webview/app.js, webview/styles.css), build stamp, dated changelog, dashboard footer/runtime log consistency. Supports `--vscode-version minimum|latest|insiders|explicit`.
- **Smoke test** (`npm run smoke-test`): builds, imports `dist/extension.js` and asserts `activate` export, validates package.json fields/commands/activationEvents.

### 9.3 Docs site

- Hugo (`docs/hugo.toml`: baseURL `https://microsoft.github.io/ai-engineer-coach/`, theme `coach`, `enableGitInfo`, `canonifyURLs`, goldmark unsafe true, attribute block, monokai highlight, main menu Getting Started/Features/Observe/Measure/Improve/Level Up). Content in `docs/content/{getting-started,features,observe,measure,improve,level-up}/*.md`, theme layouts/partials/shortcodes/styles/js in `docs/themes/coach/`. Screenshots under `docs/static/screenshots/` and theme static. `docs/build-pdf.sh` optional PDF build (not CI).
- Authoring conventions: `docs/AUTHORING_RULES.md` (rule/metric anatomy, `# Tests`), `skills/update-docs.md` (site-path links inside docs, repo-relative outside, front matter title/weight/description, screenshots path, update AGENTS index/`_index.md`/README). `npm run spellcheck` covers `src/**/*.ts`, `docs/**/*.md`, `*.md` via cspell.
- Docs build is **not** in CI workflows observed (no Hugo workflow; `docs/public/` gitignored). `[TBC]` whether published externally.

### 9.4 Canvas packaging (apm)

- `apm.yml`: name `ai-engineer-coach`, version 0.1.0, target `copilot`, no dependencies/mcp, `includes: auto`, scripts `{}`. `.apm/extensions/ai-engineer-coach/` is the source of truth; `.github/extensions/.../extension.mjs` is a forwarding stub because the Copilot app discovers only `.github/extensions/`. Consumer install via `apm install microsoft/AI-Engineering-Coach --target copilot` (experimental canvas enabled; executable gate if configured); known limitation: dist is not deployed so the setup card appears in foreign projects. Run-from-repo builds once and reloads automatically. Requires Node 22/24 on PATH (V8 binary serialization between worker and host; newer Node breaks "Preparing analytics").
- `.devcontainer/`: `Dockerfile` `mcr.microsoft.com/devcontainers/typescript-node:22-bookworm`, installs Playwright 1.60.0 deps; `devcontainer.json` remoteUser node, `postCreateCommand: npm ci`, extensions eslint/cspell/playwright, npm package manager.

---

## 10. CI/CD and Repository Automation

`.github/workflows/`:

| Workflow | Trigger | Steps / gates |
|---|---|---|
| `ci.yml` | push `main`, PR | Node 22, `npm ci`, `npm run check` (typecheck + lint + spellcheck + knip + lockfile-lint + test), `npm run build`, `npm run package`, `npm run check-size`, composite `./.github/actions/e2e` with exact VSIX (browser E2E + packaged VS Code smoke), upload `vsix` artifact. `fetch-depth: 0` for changelog dates. |
| `.github/actions/e2e/action.yml` | composite | cache `.vscode-test/cache`; Linux `playwright install-deps chromium`; if browser-tests: `playwright install chromium` + `npm run test:e2e`; packaged `npm run test:vscode -- --vsix <vsix> [--vscode-version …]` (Linux under `xvfb-run -a --server-args="-screen 0 1280x900x24"`); upload `test-results/` artifact always (7 days); append desktop snapshots report to job summary with artifact link. |
| `codeql.yml` | push/PR `main`, weekly cron | CodeQL `javascript-typescript` (default queries) + `actions` (security-extended); permissions contents read, security-events write. |
| `dependency-review.yml` | PR to `main` | `actions/dependency-review-action` fail on high severity, deny GPL-3.0/AGPL-3.0, comment summary. |
| `vscode-compatibility.yml` | PR touching workflow/action/`tests/vscode/**`, manual, weekly Monday | matrix ubuntu/windows/macos × (minimum from engines, latest, insiders; insiders continue-on-error); packages VSIX, runs desktop compatibility tests (`browser-tests:false`) through e2e action. |
| `request-pull-request-reviews.yml` | `pull_request_target` opened | Uses `gh api` to request reviews from maintainers `san360`, `aymenfurter`, `TamasBoncz` (excluding PR author). |
| `copilot-setup-steps.yml` | manual, push on itself | Installs gh-aw CLI v0.79.7 for Copilot Agent. |
| `agentics-maintenance.yml` | daily cron + manual | Auto-generated (gh-aw v0.79.8) maintenance workflow (keep agentic workflows alive; operations enum). Do not edit. |
| `issue-triage.md` + `issue-triage.lock.yml` | issues opened/reopened; reaction eyes | gh-aw compiled agentic issue triage (labels ≤5, issue type ≤1, comment, close invalid/spam; model gpt-5.4; timeout 10 min). |

Other automation: `.github/dependabot.yml` (weekly npm + github-actions groups, 7-day cooldown, ignores `@types/vscode` and TypeScript ≥7 <8, gh-aw action version lock); `.github/PULL_REQUEST_TEMPLATE.md`, `ISSUE_TEMPLATE/`, `.github/mcp.json`, `.github/instructions/` and `.github/skills/` symlinks to `skills/*.md`, `.claude/skills/` symlinks; `husky` prepare script + `lint-staged` (eslint --fix + cspell for staged ts; cspell md); `.lockfile-lintrc.json` npm lockfile host/scheme/integrity validation; `cspell.json` dictionary + ignores; `knip.json` unused code/deps with entries + ignores; `eslint.config.mjs` typed linting (see §11).

### 10.1 Changelog fragments process

Each user-visible PR adds `changelog.d/<PR or branch>.md` with `### Added|Changed|Deprecated|Removed|Fixed|Security` bullets ending in PR/issue number, breaking changes marked `**Breaking:**`, no dates, no `version` bump. `npm run changelog`/`npm run package` dates fragments by the UTC date of the `main` commit that added the file (fallback `[Unreleased]` in shallow clones with warning). Tests enforce `CHANGELOG.md` integrity and fragment parsing. `AGENTS.md`/`CONTRIBUTING.md`/skills repeat this rule.

---

## 11. Dependencies and Rationale

`package.json` (exact versions, `save-exact=true` in `.npmrc`; engines vscode `^1.125.0`; Node not declared in `engines` — CI Node 22, devcontainer Node 22):

**Runtime dependencies (bundled by esbuild):**

| Package | Version | Used for |
|---|---|---|
| `chart.js` | 4.6.1 | Dashboard charts (bar/line/doughnut/radar etc.) |
| `chartjs-chart-treemap` | 4.2.2 | Workspace Context Map treemap |
| `preact` | 11.2.0 | Webview rendering runtime |
| `htm` | 3.1.1 | Tagged-template JSX-like syntax without build transform (used by `render.ts`) |
| `zod` | 4.6.7 | Strict validation schemas for persisted token-usage/context/compaction/subagent data and test manifests |
| `compromise` | 14.20.0 | English NLP question detection for Curiosity (local, no network) |
| `leo-profanity` | 1.9.0 | Profanity detection for `profanity` rule |

**Dev dependencies:**

| Package | Version | Used for |
|---|---|---|
| `typescript` | 6.0.3 | Compiler/typecheck |
| `esbuild` | 0.28.2 | Bundler (extension, workers, webview, canvas host) |
| `@types/vscode` | 1.125.0 | VS Code API typings (pinned to engine floor) |
| `@types/node` | 26.6.6 | Node typings |
| `eslint` + `@eslint/js`, `typescript-eslint`, `eslint-plugin-import-x`, `eslint-plugin-no-unsanitized`, `eslint-plugin-unicorn` | 10.15.0 / 10.0.1 / 8.73.0 / 4.18.1 / 4.1.5 / 74.0.0 | Lint with typed rules, XSS and import checks |
| `vitest`, `@vitest/coverage-v8` | 4.1.11 | Unit/integration tests + v8 coverage thresholds |
| `jsdom` | 29.1.1 | DOM environment for webview tests |
| `preact-render-to-string` | 6.8.3 | Server-render assertions in webview tests |
| `@playwright/test` | 1.65.1 | Browser E2E suite |
| `vscode-extension-tester` | 8.28.1 | Packaged VSIX desktop tests (ExTester) |
| `@vscode/vsce` | 3.9.2 | VSIX packaging (devDependency; invoked via npx) |
| `mocha`, `@types/mocha` | 12.0.3 / 10.0.10 | Desktop test runner internals |
| `cspell` | 10.5.1 | Spellcheck |
| `knip` | 6.45.1 | Unused files/exports/dependencies |
| `lockfile-lint` | 5.1.0 | Lockfile integrity/host/scheme |
| `husky`, `lint-staged` | 9.1.7 / 17.6.1 | Git hooks / staged lint |
| `serve` | 14.2.8 | Static server for Playwright `webServer` |
| `@types/mocha` | 10.0.10 | types |

Overrides: `smol-toml` pinned `1.7.1`.

No runtime dependency is added without size-budget consideration (`AGENTS.md` requires asking first).

---

## 12. Reproducibility Commands

```bash
# Install (lockfile exact)
npm ci

# Build all bundles + assets
npm run build
npm run watch            # watch mode with restamping

# Quality gate (CI parity)
npm run typecheck        # tsc --noEmit
npm run lint             # eslint src/ tests/vscode/
npm run spellcheck       # cspell src/**/*.ts docs/**/*.md *.md
npm run knip
npm run lockfile-lint
npm test                 # vitest run (191 test files incl scripts tests)
npm run test:coverage    # vitest run --coverage (thresholds L70/F70/B60/S70 on src/core)
npm run check            # typecheck && lint && spellcheck && knip && lockfile-lint && test

# Package + size budget
npm run package          # README/CHANGELOG swap → vsce package → restores originals
npm run check-size       # dist/extension.js ≤ 2 MB; *.vsix ≤ 5 MB
npm run smoke-test

# Browser E2E (after build)
npx playwright install chromium
npm run test:e2e         # E2E_PORT default 3999, E2E_REUSE=1 allowed locally
E2E_PORT=4122 npm run test:e2e

# Packaged VSIX desktop tests (isolated profile; needs sqlite3 for GitHub App tests? see CONTRIBUTING: sqlite3 on PATH for DB tests)
npm run test:vscode
npm run test:vscode -- --vsix ai-engineer-coach-0.1.0.vsix
npm run test:vscode -- --vscode-version latest
xvfb-run -a npm run test:vscode     # headless Linux

# Changelog / docs
npm run changelog
npm run changelog -- --out CHANGELOG.built.md
cd docs && hugo server -D         # Hugo not pinned; optional

# Canvas
npm install && npm run build      # then open AI Engineer Coach canvas in GitHub Copilot app
```

Helper scripts: `scripts/data-inventory.ts`, `token-inventory.ts`, `explore-context-composition.ts`, `explore-prompt-cache.ts`, `e2e-real-data.ts`, `parse-parity.ts`, `generate-synthetic-logs.ts`, `oom-repro.ts`, `test-catalog-fetch.mjs`, `dev-install.sh`, `test-local.sh` (macOS dev installer), benchmarks.

---

## 13. Known Limitations and [TBC]

- **Feature-flag disabled:** token reporting is off (`FF_TOKEN_REPORTING_ENABLED=false`): Output Token Usage, Burndown page/RPCs, credits LM tool data. Code/tests remain; e2e burndown spec contains stale assertions per code comment (`constants.ts`) and is skipped while off.
- **Orphan UI:** `page-insights.ts`, `page-workflows.ts`, `page-rule-editor.ts`, `vibe-roles.ts` are not reachable; Insights/Workflows are only via chat tools/RPCs.
- **Legacy/frozen values:** `CodeProductionData.summary.totalUserLoc = 0`, `aiRatio = 1`, `costEfficiency: null` in context models; `delegatedRequests: 0` in AI credit models; `_SIMILARITY_THRESHOLD` unused; `SKU_AI_CREDITS` unused; `showOutput` command registered but not contributed (so not in Command Palette by name? still invocable via code/links).
- **Bug-like/quirky metrics:** Achievements `cancelRate` uses anti-pattern occurrences ratio; `uniqueTools` = workflow clusters; `uniqueModels` depends on disabled token reporting; `getStats.totalRequests` uses session-wide request counts under a date filter; `getConfigHealth` `computeWorkspaceActivity` ignores the date filter for activity counts (uses `f.fromDate` only for the cutoff comparison, with a 90-day default cutoff).
- **Documentation drift:** `AGENTS.md` lists older tool versions (Node ≥20, TS 6.0.3 vs package TS 6.0.3 matches, but says VS Code `^1.120.0`/`@types/vscode 1.120.0`, esbuild 0.28.0, vitest 4.1.7, Playwright 1.60.0, eslint 10.4.0 while `package.json` pins `^1.125.0`, `@types/vscode 1.125.0`, esbuild 0.28.2, vitest 4.1.11, Playwright 1.65.1, eslint 10.15.0, typescript 6.0.3; `README.md` badge says VS Code 1.115+, `README.extension.md` says 1.85+; `skills/package-extension.md` says `engines.vscode` `^1.120.0`; docs `installation.md` says "optional settings available under aiEngineerCoach.* to control cache behavior, date ranges, and workspace filtering" but `package.json` contributes only `showReleaseNotesAfterUpdate`; docs `burndown.md` budget units/ideal-pace differ from code (see analytics appendix §5); docs `sdlc.md` says four metrics while page renders five; docs `anti-patterns.md` implies context-management rules are built-in DSL rules while they are native detector outputs; docs `context-health.md` says "45 built-in rules" consistent with 45 files; docs `achievements.md` says latest unlock highlighted (code does) and tier colors match; README `Pages` table lists pages not in nav (Rule Editor, Rule Playground, Data Explorer, Learning Center, Achievements, SDLC, Share are sub-tabs/links, not separate nav items); README says 6 contributed commands in PRD README while package contributes 5 (+1 runtime-only `showOutput`).
- **Canvas:** apm install does not ship `dist/` (setup card in foreign projects); canvas hides `level-up` nav entirely and `skills`, though Achievements/SDLC/Share do not need the LLM — the Level Up page itself is gated by `llmAvailable()` in `navigateTo`; analytics worker timeout is 120 s in fork mode; requires Node 22/24 on PATH.
- **`[TBC]`**: whether any file watcher triggers `DashboardPanel.reload(false)` (cooldown exists but no watcher found); Hugo deployment pipeline outside this repo; exact behavior of `getTimelineSessionText` when source file changed since parse (`TimelineTextSuperseded` type exists — verify in `session-image-loader.ts`/`timeline-text` tests); some `panel-rpc` rule methods' full parameter validation (`generateRule`, `explainOccurrence`, `importRegistryRules`, `getRegistryCatalog`) were only skimmed and are owned by `rule-dsl-and-rules.md`/API inventory; SQLite `assistant_usage_events` schema is external (Copilot app database), not in this repo.
