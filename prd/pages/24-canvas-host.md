# 24. Canvas Host (GitHub Copilot App)

> **Section:** Alternate hosting of the dashboard as a GitHub Copilot app canvas
> **Route key / command / participant:** canvas id `dashboard` (display name “AI Engineer Coach”); input `page` enum `dashboard | curiosity`; loopback HTTP server with routes `/`, `/index.html`, `/app.js`, `/app.js.map`, `/styles.css`, `/events`, `POST /rpc`, and extension-level `/status`; webview deep link `?page=curiosity`
> **Source files:** `.apm/extensions/ai-engineer-coach/extension.mjs`, `.apm/extensions/ai-engineer-coach/README.md`, `.github/extensions/ai-engineer-coach/extension.mjs`, `src/canvas/host.ts`, `src/canvas/host.test.ts`, `src/canvas/bridge-shim.test.ts`, `src/canvas/canvas-entry.test.ts`, `src/webview/dashboard-shell.ts`, `src/webview/capabilities.ts`, `src/webview/app.ts`, `src/webview/panel-rpc.ts`, `src/core/warm-up-worker-host.ts`, `src/core/cache-paths.ts`, `src/core/parser.ts`, `README.md` (Run as a canvas section), `apm.yml`, `esbuild.mjs` (`canvasHost` bundle → `dist/canvas-host.cjs`), `tests/vscode/e2e-harness-urls.test.ts` (only e2e URL guard; not canvas behavior)
> **Host availability:** GitHub Copilot app **canvas only** (plain Node process with no `vscode` module and no local language model). Uses the same webview bundle as the VS Code extension; `getCapabilities` reports `{ host: 'canvas', llm: false }`.

## Overview

The canvas lets the identical dashboard webview run inside the GitHub Copilot app. A canvas entry module declares the canvas through `@github/copilot-sdk/extension` (`createCanvas`, `joinSession`) and owns a single loopback HTTP server on `127.0.0.1` with an ephemeral port. If the project has not been built (`dist/webview/app.js` and `dist/canvas-host.cjs` missing), the server serves a “Build required” setup card that polls `/status` and reloads itself once the build appears. Once built, every non-`/status` request is delegated to the canvas host (`dist/canvas-host.cjs`, compiled from `src/canvas/host.ts`), which serves the dashboard shell and assets, parses local logs in a forked Node parse worker, warms up analytics, streams progress/readiness over SSE, and answers webview RPC calls over `POST /rpc`. A small inline shim replaces `acquireVsCodeApi` so the unchanged webview code runs in the canvas; features that need the local VS Code language model are hidden/greyed out (`llm:false`), and host-only or agent-only RPC methods return graceful errors or empty valid shapes.

## Layout and Regions

Non-UI server, with browser-rendered surfaces:

```
Canvas entry (.apm/extensions/ai-engineer-coach/extension.mjs)
└─ http.Server on 127.0.0.1:<ephemeral port>
   ├─ GET /status (any query)             → { built: boolean } (calls ensureHost())
   ├─ / (or /index.html) when NOT built   → setupHtml() ("Build required" card, polls /status every 2.5 s)
   ├─ any other path when NOT built       → 503 text "Build required"
   └─ when built (canvas host .handle)
      ├─ POST /rpc                        → JSON envelope RPC (Content-Type + loopback/origin checks)
      ├─ GET /events                      → SSE stream (replays last progress + dataReady on connect)
      ├─ GET / or /index.html             → canvas dashboard HTML (theme vars + bridge shim + shell + /app.js)
      ├─ GET /app.js | /app.js.map | /styles.css → static files from dist/webview
      └─ anything else                    → 404 text "Not found"
```

**Setup card wireframe** (browser page returned when not built):

```
+--------------------------------------------------------------+
|  [hexagon SVG icon]                                          |
|  Build required                                              |
|  This project has not been built yet. Build it once, then    |
|  this panel loads the full dashboard automatically.          |
|  +--------------------------------------------------------+  |
|  | npm install && npm run build                  [ Copy ] |  |
|  +--------------------------------------------------------+  |
|  1. Open a terminal in the repository root (repo name).      |
|  2. Run the command above to install dependencies and build. |
|  3. This panel detects the build and reloads on its own.     |
|  [ Retry now ]   Watching for a completed build...           |
|  Note: Skill Finder, Learning quizzes, and context review    |
|  need the local VS Code agent. They appear read-only in     |
|  canvas mode.                                                |
+--------------------------------------------------------------+
```

**Canvas dashboard shell** (built): identical `#app` DOM as VS Code from `getDashboardShellHtml({ includeSkillFinder: false, includeLevelUp: false })` — Skill Finder and Level Up `<li>`s are omitted from the sidebar; everything else (nav groups, filters, build footer, `#content`) is shared with page 20. Dark palette is supplied by `CANVAS_THEME_VARS` in an inline `<style>` overriding the `--vscode-*` CSS custom properties (font family/size, editor font family, background `#0d1117`, foreground `#e6edf3`, description foreground `#8b949e`, widget border `#30363d`, sidebar background, input background, progress bar `#1f6feb`, button colors/green hover, error foreground, text link, code block background, scrollbar colors, chart orange, testing green, and `html,body{height:100%;margin:0;background;color}`). No Content-Security-Policy meta tag is added to the canvas HTML (unlike the VS Code webview CSP on page 20).

## Controls and Fields

### Canvas declaration (`createCanvas` / `joinSession`)

| Field | Value |
|---|---|
| `id` | `dashboard` |
| `displayName` | `AI Engineer Coach` |
| `description` | `Local AI coding analytics dashboard: sessions, output, anti-patterns, and context health derived from your on-disk agent logs. Agent-dependent features are read-only in canvas mode.` |
| `inputSchema` | `{ type: "object", description: "No input required. The dashboard reads your local AI coding session logs from disk.", properties: { page: { type: "string", enum: ["dashboard", "curiosity"], description: "Initial dashboard page." } }, additionalProperties: false }` |
| `open(ctx)` | Returns `{ url: ctx.input?.page === 'curiosity' ? baseUrl + '/?page=curiosity' : baseUrl, title: 'AI Engineer Coach', status: isBuilt() ? 'Loading dashboard' : 'Build required' }` |
| `joinSession` | `await joinSession({ canvases: [canvas] })`; then `await session.log(...)` with message: built → `AI Engineer Coach canvas ready for session ${session.sessionId}.`; not built → `AI Engineer Coach canvas loaded, build required. Run: npm install && npm run build` |

### Build detection / setup card fields

| Element | Content / behavior |
|---|---|
| Built check (`isBuilt()`) | `fs.existsSync(dist/webview/app.js) && fs.existsSync(dist/canvas-host.cjs)` |
| Build command (`BUILD_COMMAND`) | `npm install && npm run build` |
| `#cmd` | Displays the build command; `#copy` button calls `navigator.clipboard.writeText(cmd.textContent)`, changes label to `Copied` for 1500 ms then `Copy` (no failure handler) |
| Steps | 1. `Open a terminal in the repository root ({repoName}).` 2. `Run the command above to install dependencies and build.` 3. `This panel detects the build and reloads on its own.` |
| `#retry` | “Retry now” → `location.reload()` |
| `#status` | Initial `Watching for a completed build...`; poll interval 2500 ms: `fetch('/status')` → JSON; if `s.built` sets `Build detected, loading...` and calls `location.reload()`; fetch errors ignored |
| Note box | `Skill Finder, Learning quizzes, and context review need the local VS Code agent. They appear read-only in canvas mode.` |

### Endpoints (extension entry + canvas host)

| Method & path | Handler | Request requirements | Response |
|---|---|---|---|
| Any method `/status` (query string ignored via `split("?")[0]`; e.g. `/status?x=1` behaves as `/status`; there is no distinct `/status?` route) | `extension.mjs` | None | 200 JSON `{ "built": true\|false }` (`ensureHost() !== undefined`; note this call creates/starts the host if built) |
| `GET` or any method `/` or `/index.html` when NOT built | `extension.mjs` | None | 200 HTML setup card (`<title>AI Engineer Coach — Setup</title>`) |
| Any other path when NOT built | `extension.mjs` | None | 503 text/plain `Build required` |
| `POST /rpc` when built | `host.ts handleRpc` | First `Content-Type` segment (before `;`, trimmed, lowercased) must be `application/json` else 415 text `Unsupported Media Type`; `Host` header must parse as URL with hostname exactly `127.0.0.1`; `Origin`, if present, must have `new URL(origin).host === new URL('http://' + host).host` else 403 text `Forbidden` | 200 JSON `{ type: "response", id, data }`; `data` is the handler result or `{ error: "..." }` |
| `GET /events` when built (any method accepted) | `host.ts handleEvents` | None (no origin/host check) | `text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive`; immediately writes `data: {"type":"progress",...lastProgress}\n\n` if any progress exists and `data: {"type":"dataReady","currentWorkspace":...}\n\n` if ready; then streams broadcasts |
| `/` or `/index.html` when built | `getCanvasHtml()` | None | 200 HTML dashboard shell with theme vars, inline bridge shim `<script>`, `#app` shell (no Skill Finder/Level Up), `<script src="/app.js">` |
| `/app.js`, `/app.js.map`, `/styles.css` | `serveAsset` reading fixed filenames under `dist/webview` | None | 200 with MIME `application/javascript; charset=utf-8` (.js), `application/json; charset=utf-8` (.map), `text/css; charset=utf-8` (.css), else `application/octet-stream`; missing file → 404 text `Not found` |
| Anything else (built) | `handle` fallthrough | — | 404 text/plain `Not found` |

RPC request/response envelope (`POST /rpc` body): `{ id?: string, method?: string, params?: object }`. Non-string `id` becomes `''`; non-string `method` becomes `''`; non-object/null `params` becomes `{}`. Malformed JSON or thrown parse errors produce `{ type: "response", id: "", data: { error: <message or "Bad request"> } }`. Promise-returning handlers are awaited; rejection yields `{ type: "response", id, data: { error: <message or "Internal error"> } }`. All RPC responses are HTTP 200 JSON envelopes (including error payloads).

### SSE events (`/events`)

| Event | When sent | Payload |
|---|---|---|
| Replay on connect | Client opens `/events` | Latest `{ type:'progress', ...lastProgress }` (carried totals via `pickProgressTotals` merged with latest progress) if any exists; `{ type:'dataReady', currentWorkspace }` if `ready` |
| `progress` | Every `sendProgress(...)` call (no throttling in canvas host) | `{ type:'progress', phase, detail?, pct, sessions?, linesOfCode?, toolCalls?, imagesAnalyzed?, filesEdited?, requests?, workspacePlan?, workspaceDone?, item?, telemetry? }` |
| `dataReady` | After analytics finish successfully | `{ type:'dataReady', currentWorkspace }` where `currentWorkspace = options.repoName ?? ''` |
| Error progress | Startup/parse/warm-up rejection | `{ type:'progress', phase:-1, pct:0, detail:'<loadError>. Reload the canvas to retry.' }`; `dataReady` is never sent |

Broadcasts write to every connected SSE client; client write errors are swallowed; closed requests are removed from the client set. `dispose()` ends all SSE client responses and clears the set.

### Webview bridge shim (`BRIDGE_SHIM` inline script)

| Shim member / behavior | Details |
|---|---|
| `window.acquireVsCodeApi()` | Installed before `app.js` runs; returns one shared `api` object (every call returns same object) |
| `api.postMessage(msg)` | If `msg && msg.type === 'ready'` → `subscribe()` to `new EventSource('/events')` once (idempotent), `events.onmessage` parses JSON and `window.dispatchEvent(new MessageEvent('message', { data }))`; returns. Non-`request` messages otherwise ignored (e.g. stray `progress`). |
| `api.postMessage` for `msg.method === 'openExternal'` | Handled locally, no `/rpc`: if `params.url` is a string starting with `https://` after lowercasing, with no code ≤ 31 or 127 and parses as `new URL` with protocol `https:`, non-empty hostname, no username/password → `window.open(parsed.href, '_blank', 'noopener')`; always dispatches synthetic response `{ type:'response', id: msg.id, data: { ok: true } }` (even when the URL was invalid). `response` is dispatched because the shim does not import the panel's URL validator. |
| `api.postMessage` for other `request`s | `fetch('/rpc', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id, method, params }) })` → parses JSON envelope → dispatches `{ type:'response', ... }` as a `message` event; fetch/JSON failure dispatches `{ type:'response', id, data: { error: String(e && e.message || e) } }` |
| `api.getState()` | Parses `localStorage.getItem('ai-engineer-coach-canvas-state')`; returns `null` on missing/corrupt or localStorage error |
| `api.setState(s)` | Stores `JSON.stringify(s)` under `ai-engineer-coach-canvas-state`; swallows errors; returns `s` |
| Subscription timing | Stream opens only after the webview posts `ready` (sent by `initMessageListener` after its message listener is attached), matching the VS Code handshake. Subscribing at script evaluation or `DOMContentLoaded` can drop the `/events` replay of `dataReady` before `app.js` listens (regression #269, covered by `host.test.ts` and `bridge-shim.test.ts`). |

### Canvas host `dispatchRpc` coverage (vs VS Code host)

| Method category | Canvas behavior |
|---|---|
| `getCapabilities` | Returns `{ host: 'canvas', llm: false }` (before readiness check) |
| `HOST_STUBS` | `exportSummary` → `{ ok: false, cancelled: true }`; `getWorkspaceDeps` → `{ deps: [] }`; `getSdlcToolAnalysis` → `{ mcpServers: [] }`; `getSdlcRepoScan` → `{ repos: [] }`; `getSdlcGitHubData` → `{}`; `loadModelBudgets` → `{}`; `saveModelBudgets` → `{ ok: true }`. Returned before readiness check; no persistence |
| `AGENT_ONLY` (14 methods) | Return `{ error: 'This feature requires the local agent in VS Code.' }` before readiness check: `createSkill`, `generateSkillContent`, `generateLearningQuiz`, `generateLearningResources`, `generateCodeComparison`, `generateDidYouKnow`, `installSkill`, `installCatalogItem`, `triageSkills`, `discoverCatalog`, `triageCatalog`, `reviewContextFiles`, `explainOccurrence`, `generateRule` |
| Pure analyzer/rule RPC handlers registered in `getRpcHandler` (`src/webview/panel-rpc.ts`) | Work after ready: e.g. `getWorkspaces`, `getHarnesses`, `getHarnessBreakdown`, `getDailyActivity`, `getWorkspaceBreakdown`, `getHourlyDistribution`, `getHeatmap`, `getCodeProduction`, `getConsumption`/`getBurndown`/`getAiCredits`/`getAiCreditBurndown`/`getTokenCoverage` (feature-flagged errors when token reporting disabled), `getTimelineData`, `getTimelineSessionText`, `getSessions`, `getSessionDetail` (loads from disk cache), `getWorkLifeBalance`, `getAntiPatterns`, `getHarnessComparison`, `getParserCoverage`, `getParserPreview`, `getWorkflowOptimization`, `getStats`, `getGitHubAppMetrics` (reads local app DB), `getGitHubAppIssueCredits`, `getConfigHealth`, `getInsights`, `getCuriosity`, `getFlowState`, `getContextManagement`, `getWorkspaceContextSessions`, `getContextRangeAvailability`, `getPromptCache`, `getPromptCacheSessions`, `getSessionTimeline`, `getTokenTypes`, `getCalendarActivity`, `getProjectOverview`, `getImageGallery`, `getSessionImages`, `getRuleEditor`, `getRulePreview`, `getRuleSource`, `saveRule`, `updateRuleThreshold`, `reviewLocalRules` (dynamically requires `vscode`, so in canvas returns `{ ok:false, error }` — inferred from code, `[TBC]` exact message), `testRuleLive`, `getRuleCoverage`, `getFieldSchema`, `getMetricPrimitives`, `getFunctionCatalog`, `getMetricList`, `evaluateExpression`, `calibrateRule`, `runRuleTests`, `compileNlRule`, `getDataExplorerFields`, `getDataExplorer`, `importRegistryRules`, `getRegistryCatalog` |
| `openExternal` | Intercepted by the bridge shim; never reaches `/rpc` |
| `showOutput` | Not in `HOST_STUBS` or `AGENT_ONLY` and not in `getRpcHandler` → `{ error: 'Unknown method: showOutput' }` (skipped-banner “View details” cannot open a VS Code output channel in canvas; RPC rejects in webview) |
| `saveModelBudgets` / `loadModelBudgets` | Stubbed (see above); VS Code persists to `globalState` |
| Unknown or malformed method | `{ error: 'Unknown method: <method>' }` (after readiness check) |
| Any method before ready (not capability/stub/agent) | `{ error: loadError ?? 'Data is still loading.' }`; does not invoke analyzer |

### Host differences (canvas vs VS Code)

| Feature / surface | VS Code host | Canvas host |
|---|---|---|
| Capabilities | `{ host:'vscode', llm: true\|false }` (probes Copilot Auto model, pushes changes) | `{ host:'canvas', llm:false }` fixed |
| Skill Finder (nav + page) | Shown when `llm` available; page gated by `llmAvailable()`; full generation/triage | Nav item omitted from shell HTML; route `skills` redirects to `dashboard` via `!llmAvailable()`; RPCs (`generateSkillContent`, `triageSkills`, `discoverCatalog`, `triageCatalog`, `createSkill`, `installSkill`, `installCatalogItem`) return agent-only error |
| Level Up section / Learning Center | Shown when `llm` available; quizzes/code comparisons/did-you-know/resources via LLM | Nav item omitted; route `level-up` redirects to `dashboard`; `generateLearningQuiz`, `generateLearningResources`, `generateCodeComparison`, `generateDidYouKnow` return agent-only error |
| Context Health AI review (“Review Context Files”) | Enabled with `llm`; `reviewContextFiles` streams `reviewProgress` events and LLM JSON | `.llm-unavailable` hides `.llm-only`; the review button is rendered as `.llm-fallback` disabled with tooltip `Open in VS Code with the local Copilot agent to use this.`; RPC returns agent-only error |
| Anti-Patterns explanations (“Why?”) / rule generation | `explainOccurrence`, `generateRule` via Copilot | Agent-only error; `.llm-only` controls hidden by CSS (root gets `llm-unavailable` after `loadCapabilities`) |
| Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns, Context Health, Rule Editor/Playground/Data Explorer, Rule saving, GitHub App views | Local data + analyzer | Same pure RPC handlers over HTTP; local logs parsed in forked Node worker |
| Export Summary | Folder picker + writes files via VS Code API | Stubbed `{ ok:false, cancelled:true }` (no folder picker exists in canvas) |
| Workspace deps / SDLC tool/repo/GitHub data | VS Code workspace/GitHub integrations | Stubbed empty shapes (`{deps:[]}`, `{mcpServers:[]}`, `{repos:[]}`, `{}`) |
| Model budgets | Persisted in extension `globalState` (`modelBudgets`) | `loadModelBudgets` → `{}`, `saveModelBudgets` → `{ ok:true }` (no persistence) |
| Rule approvals | `reviewLocalRules` executes VS Code command with modal/QuickPick | Handler dynamically requires `vscode`; fails to `{ ok:false, error }` (`[TBC]` exact) |
| Output channel / skipped banner “View details” | `showOutput` reveals output channel | `Unknown method: showOutput` |
| Loading progress throttling | 250 ms throttle in `panel.ts` | No throttle; every progress message is broadcast over SSE |
| Analytics timeout | Warm-up worker forked → 120,000 ms (`warm-up-worker-host.ts`: `forkWorker ? 120_000 : 30_000`) | Same forked warm-up worker → 120 s (2 minutes); failure surfaces as load error `worker timeout (120s)` |
| Parse-dir early abort | If no VS Code dirs and no external harness sources → “No AI coding session logs found…” error page | No `hasExternalHarnessSources` early abort; parse worker tries regardless (external harnesses are collected independently of `dirs`); a parse that throws ends as error progress phase −1 |
| Startup prerequisite | VS Code extension host | Node.js 22/24 on `PATH` for forked `node` workers; project built |

**Docs discrepancy**: `.apm/extensions/ai-engineer-coach/README.md` lists “Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns, Achievements” as working the same, and elsewhere says Skill Finder, Learning Center, and Context review “render read-only or greyed out”; the main `README.md` says “Skill Finder, Learning Center, the Level Up section, and the Context Health AI review” are hidden in canvas mode. In code, the canvas shell omits the whole `level-up` nav item and `navigateTo` redirects `level-up` → `dashboard` when `!llmAvailable()`, so the Level Up page (hosting Learning Center/Achievements/etc per extension README) is not reachable via navigation in canvas. Treat code as authoritative; `[TBC]` whether any in-page link targets `level-up` in canvas (`data-page="level-up"` search finds none outside shell/redirect logic).

## Data Displayed

- **Canvas host startup**: `findLogsDirs()` (no early empty abort, no sidebar stats update), `parseAllLogsViaWorker(dirs, sendProgress, { fork: forkNode })` where `forkNode` forces `execPath: 'node'` and `stdio: ['ignore', 2, 2, 'ipc']` (child stdout ignored, stderr inherited, IPC over fd 4). `start()` is idempotent (`started` flag). After parse: constructs `Analyzer(result.sessions, result.editLocIndex, result.workspaces)`, broadcasts progress `{ phase: 4, pct: 90, detail: 'Computing analytics' }`, awaits `analyzer.warmUp((_phase, detail, pct) => sendProgress({ phase: 4, pct: 90 + pct / 10, detail }), forkNode)`, sends `{ phase: 5, pct: 100, detail: 'Ready' }`, sets `ready = true`, broadcasts `{ type: 'dataReady', currentWorkspace }`.
- **Failure output**: `warnCore('canvas', 'Loading failed', error)`; `loadError = error instanceof Error ? error.message : 'Failed to load sessions'`; broadcasts `{ type: 'progress', phase: -1, pct: 0, detail: '<loadError>. Reload the canvas to retry.' }`; `ready` remains false and no `dataReady` is broadcast; later clients get the error progress replay from `/events`; RPCs return `{ error: loadError }`.
- **Progress replay carry**: `lastProgress = { ...pickProgressTotals(lastProgress), ...progress }`, so a client connecting during analytics sees latest phase/pct plus earlier totals (sessions, linesOfCode, toolCalls, imagesAnalyzed, filesEdited, requests). Test asserts late client sees `phase:4` and `requests:40`.
- **Setup page contents** and status strings listed in Controls.
- **Canvas `session.log` line** listed above.
- **No-data / workflow output**: identical webview outputs as VS Code for pure-data pages (pages 1–19) and page 20 for shell/loading.
- **Theme**: dark palette CSS variables listed above; page renders using the shared stylesheet.

## Interactions

### Startup / build detection flow

1. GitHub Copilot app loads `.github/extensions/ai-engineer-coach/extension.mjs` (repo dev forwarding stub) or `.github/extensions/ai-engineer-coach/extension.mjs` deployed by apm. Module evaluates top-level: computes `repoRoot` from its own `import.meta.url` (three levels up from `<root>/.apm/extensions/ai-engineer-coach/`), `distDir = <repoRoot>/dist`, `repoName = basename(repoRoot)`.
2. Starts `http.createServer` and listens on `127.0.0.1` port `0` (ephemeral, loopback only); awaits `listening`; builds `baseUrl`.
3. Calls `createCanvas(...)` and `await joinSession({ canvases: [canvas] })`; logs ready/build-required message.
4. When the user opens the canvas, `open(ctx)` returns the URL (with `?page=curiosity` if requested) and status string; it does not start the host itself.
5. Browser requests `/`:
   - If built and host not yet created: `ensureHost()` requires `dist/canvas-host.cjs`, calls `createCanvasHost({ distDir, repoName })` and `host.start()`, caches host; then host handles `/` with dashboard HTML.
   - If not built or host construction/start throws: `ensureHost()` returns undefined (logs console error `AI Engineer Coach: failed to start canvas host. Run: npm install && npm run build` on throw); `/` serves setup card; any non-`/status` path returns 503 `Build required`.
6. Setup card polls `/status` every 2.5 s. `/status` calls `ensureHost()` and returns `{ built: host !== undefined }`. Once the user runs `npm install && npm run build`, the next poll returns `{ built: true }`; page sets status `Build detected, loading...` and calls `location.reload()`, which now reaches the canvas host dashboard. “Retry now” reloads immediately.
7. Webview `app.js` runs: posts `ready` → shim opens `EventSource('/events')` → host replays last progress and/or `dataReady` (if host already loaded) or later broadcasts progress/dataReady as parse/analytics run. Loading screen behaves as page 20; on `dataReady` webview calls `getCapabilities`, `getWorkspaces`, etc. via `fetch('/rpc')` → shim dispatches responses as window messages.
8. `host.start()` runs once (guarded): parse logs in forked `node` worker, warm up analyzer in forked worker (120 s timeout), broadcast progress; on success broadcast `dataReady`; on failure broadcast error progress.

### Scenarios

| Scenario | Trigger | Behavior | Success | Failure / edge |
|---|---|---|---|---|
| Fresh clone not built | Open canvas before `npm run build`; request `/` | Setup card with `npm install && npm run build`, Copy, steps, Retry now, status polling every 2.5 s | After build completes, auto-reload into dashboard | `/status` returns `{built:false}`; other routes 503 `Build required`; `open()` status `Build required`; session log says build required |
| Build present, repo direct | Repo built, `.github` stub imports `.apm` entry | `repoRoot` resolves to repo root (because module URL is `.apm/...`), `dist/` found | Dashboard opens; host starts; parse/analytics run | — |
| apm-installed into another project | `apm install microsoft/AI-Engineering-Coach --target copilot` copies entry into consumer `.github/extensions/ai-engineer-coach/` | `repoRoot` resolves to consumer project root, which has no `dist` | Setup card shown; building the consumer project could produce `dist/` `[TBC]` whether any consumer build produces canvas-host.cjs (consumer lacks source), practically known limitation | Docs: apm deploys only entry file, not `dist/`; canvas opens on setup card until package ships prebuilt dashboard |
| Executables gate enabled in consumer `apm.yml` | `apm install ... --target copilot` | Install skips canvas until `apm approve microsoft/AI-Engineering-Coach` then re-run `apm install --target copilot` | Canvas deployed | No canvas until approved |
| Stale/malformed build | `dist/canvas-host.cjs` throws on require or `start()` | `ensureHost` catches, `host = undefined`, logs console error; request falls through to setup card or 503 | User rebuilds and reloads | Server process does not crash |
| Node too new / wrong Node | First `node` on PATH is not 22/24 (e.g. Node 27 pre-release) | Parse worker runs with `execPath: 'node'`; analytics worker returns V8 binary format newer than Copilot app runtime can read | — | Canvas stops at “Preparing analytics” (docs); `[TBC]` exact error text surfaced by host in that case (likely worker/IPC failure message via phase −1) |
| Node missing from PATH | No `node` executable | Fork fails with spawn error → `loadError = 'spawn node ENOENT'`; phase −1 progress | — | Retained for later RPCs and `/events` replays (test) |
| Parse/analytics failure | Worker rejects or times out (120 s fork timeout) | Error progress phase −1; no `dataReady`; RPCs return `{error: loadError}` without invoking analyzer (test verifies no partial readiness) | — | Reload canvas to retry (new page load reconnects to same host process; `[TBC]` whether reloading webview re-triggers host start — host is cached and `start()` already ran, so a failed load remains failed until the extension/canvas process restarts or Copilot app reopened; the error text says “Reload the canvas to retry”) |
| RPC during load | Webview calls data RPC before `dataReady` (normally queued by extension host, but canvas has no queue; webview pages only render after dataReady) | Returns `{ error: 'Data is still loading.' }` | — | Does not call analyzer (test) |
| Late SSE client | Client opens `/events` while host already ready or mid-analytics | Replays latest progress (with carried totals) and then `dataReady` if ready | Handshake delivers replayed events after webview `ready` | Subscribing before listener exists would drop replay (regression test #269) |
| Curiosity deep link | Canvas opened with `{ "page": "curiosity" }` | `open()` URL `${baseUrl}/?page=curiosity`; app `startPage()` reads `?page=curiosity` and opens Curiosity first | Curiosity page after loading | Any other page value ignored by schema (`additionalProperties:false`) / startPage falls back to Dashboard or Timeline hash |
| Agent-only action in canvas | User/dev invokes a stubbed agent skill/quiz/context review RPC | Returns agent-only error; UI hides/greys LLM controls via `llm-unavailable` | — | No LLM call attempted |
| Export summary in canvas | RPC `exportSummary` | Stub `{ ok:false, cancelled:true }` | — | No files written, no dialog |
| Skipped banner “View details” | RPC `showOutput` | Host returns unknown method error; webview rpc rejects | — | No output channel in canvas |

### Install modes

| Mode | Steps | Resolution of `dist/` | Notes |
|---|---|---|---|
| **Repo direct (recommended for now)** | Clone repo, open as project in GitHub Copilot app, run `npm install && npm run build` once, open **AI Engineer Coach** canvas | `.github/extensions/ai-engineer-coach/extension.mjs` is a one-line forwarding stub: `import "../../../.apm/extensions/ai-engineer-coach/extension.mjs";` — Copilot app discovers only `.github/extensions/<name>/extension.mjs`, module executes from `.apm/extensions/ai-engineer-coach`, so `repoRoot = ../../..` = repo root where `dist/` lives | Fresh clone shows setup card with build command and auto-reloads once build completes; no manual reopen |
| **apm package install** | `apm experimental enable canvas`; `apm install microsoft/AI-Engineering-Coach --target copilot` (plus `apm approve microsoft/AI-Engineering-Coach` + re-install if consumer `apm.yml` enables `executables:`) | apm deploys a copy of `.apm/extensions/ai-engineer-coach/` into consumer's `.github/extensions/ai-engineer-coach/`; `repoRoot` resolves to consumer project root, which has no `dist/` provided by apm → setup card | `apm.yml`: name `ai-engineer-coach`, version `0.1.0`, targets `copilot`, no deps/includes/scripts. Known limitation documented in README: apm deploys only the canvas entry file, not the built dashboard |
| **`.github` forwarding stub (this repo only)** | Nothing extra beyond repo direct | Forwards to `.apm` source; do not edit the stub; edit `.apm/extensions/ai-engineer-coach/extension.mjs` | Tested in `canvas-entry.test.ts` (stub + apm copy entry points) |

### Prerequisite: Node.js 22 or 24 on `PATH`

- The canvas starts its forked parse and analytics workers with the literal executable `'node'` (`execPath: 'node'`) found on `PATH`, not the GitHub Copilot app's own runtime.
- Install Node.js LTS 22 or 24 first on `PATH`; verify in a new terminal `node --version` → `v22.x` or `v24.x`.
- Do not use a newer `node` than the app's runtime: the app runs canvases on Node.js 24 and the analytics result returns in V8's binary format; a newer Node (e.g. 27 pre-release) writes a format the app cannot read → canvas stops at “Preparing analytics”.
- Windows: system `PATH` is searched before user `PATH`; put LTS folder before a system-wide Node (e.g. `C:\Program Files\nodejs\`) in system `PATH`.
- Restart the GitHub Copilot app after changing `PATH` (the app passes its `PATH` to canvases at start).

### Environment variables / path anchors

- `PATH` — node executable lookup for forked workers (`execPath: 'node'`).
- `HOME` / `USERPROFILE` — cache dir for parse cache, runtime.log, sidebar-stats via `getCacheDir()` (`~/.copilot-analytics-cache`).
- Process cwd — **not** used to locate the repo: `extension.mjs` anchors paths to `fileURLToPath(import.meta.url)` because a forked canvas extension runs with cwd set to the Copilot home.
- No canvas-specific `AIC_*` environment variables are read; `AIC_BUILD_INFO` is a build-time/packaging variable only (page 23).
- Webview state shim key: localStorage `ai-engineer-coach-canvas-state`.

## API and Data Dependencies

| Host API / HTTP route / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `@github/copilot-sdk/extension` `createCanvas(def)` | Module load | id `dashboard`, displayName, description, inputSchema, `open(ctx)` | Canvas definition | Used by `joinSession({ canvases: [canvas] })` |
| `joinSession({ canvases })` | Module load (top-level await) | canvases | `session` with `sessionId`, `log(msg)` | Logs ready/build-required line |
| `server.listen(0, "127.0.0.1")` | Module load | ephemeral port | `baseUrl` | Single server per canvas extension process; loopback only |
| `GET/any /status` | Setup-card polling / manual fetch | none (query ignored) | `{ built: boolean }` | Calls `ensureHost()` |
| `GET /` / `/index.html` (not built) | Browser | none | Setup HTML | Includes inline polling script |
| `POST /rpc` | Webview `rpc()` via bridge shim fetch | `{ id, method, params }` JSON | `{ type:'response', id, data }` | Content-Type json + loopback Host/origin checks |
| `GET /events` | Bridge shim after webview `ready` | none | SSE stream | Replays last progress + dataReady |
| `/app.js`, `/app.js.map`, `/styles.css` | Dashboard HTML | none | Assets from `dist/webview` | Fixed filenames |
| `getCapabilities` | `loadCapabilities()` after dataReady | none | `{ host:'canvas', llm:false }` | CSS hides `.llm-only`; shows `.llm-fallback` with canvas note |
| `findLogsDirs()` / `parseAllLogsViaWorker(dirs, progress, { fork })` | `host.start()` | dirs, progress callback, fork wrapper (`execPath:'node'`, stdio `['ignore',2,2,'ipc']`) | `ParseResult` | No early empty-dir abort; external harnesses parsed by worker |
| `Analyzer(result.sessions, editLocIndex, workspaces)` | After parse | parse result | analyzer | Local analysis |
| `analyzer.warmUp(cb, forkNode)` | After analyzer | callback `(phase, detail, pct)` mapped to phase 4 pct `90 + pct/10` | analytics promise | `runWarmUpWorker` timeout 120_000 ms when forked (else 30_000 ms thread); timeout error `worker timeout (120s)` |
| `getRpcHandler(method)` from `src/webview/panel-rpc.ts` | RPC after ready | analyzer, parseResult, params | handler result / promise | Pure analyzer handlers; `reviewLocalRules` dynamically requires `vscode` and fails gracefully |
| `pickProgressTotals` | Progress broadcast/replay | progress | totals subset | Preserves found-so-far counts on replay |
| `warnCore('canvas', 'Loading failed', error)` | Host start failure | error | log | Core logger (console/runtime log as configured) |
| `getDashboardShellHtml({ includeSkillFinder:false, includeLevelUp:false })` | Canvas HTML | options | shell HTML | Shared with VS Code shell (page 20) |
| `redact-secrets`, formatters, analyzers | Pure RPC handlers | — | — | No LM tools registered in canvas |

## Page Relationships

- **Shared webview bundle**: `dist/webview/app.js` + `dist/webview/styles.css` (pages 1–20) are served unchanged; only the host bridge differs. Shell markup comes from `dashboard-shell.ts` (page 20) with Skill Finder/Level Up omitted.
- **Loading screen and shell behavior** (page 20) applies in canvas with these differences: no progress throttle, capabilities fixed `{host:'canvas', llm:false}`, canvas note `Open in VS Code with the local Copilot agent to use this.` in `llmUnavailableNote()`, no activity-bar view/commands/What's New/trust prompts (page 23 not available), `showOutput` unknown.
- **LLM tools** (page 22) and **chat participant** (page 21) are not present in canvas; all agent-only RPC methods return the agent-only error.
- **RPC method names/schemas** are shared with `src/core/types/rpc-types.ts` and `panel-rpc.ts`; the canvas implements the transport, not the data logic.
- **Build**: `esbuild.mjs` builds `src/canvas/host.ts` → `dist/canvas-host.cjs` (CJS, platform node, target es2022, sourcemap, `vscode` external) with the build stamp injected (page 23). `isBuilt()` requires both this file and `dist/webview/app.js`.
- **Testing**: `host.test.ts` covers forked worker args, readiness gating, error retention, SSE replay/carry, script-tag case-insensitive shim test; `bridge-shim.test.ts` covers #269 replay timing; `canvas-entry.test.ts` covers stub and apm entry points, URLs, `/status`, setup card, and built-host delegation. `tests/vscode/e2e-harness-urls.test.ts` is only a guard against hard-coded e2e hosts/ports, not a canvas feature.

## Business Rules and Edge Cases

- **Build gate**: host is only created when both `dist/webview/app.js` and `dist/canvas-host.cjs` exist; host construction/start errors are swallowed into the setup-card fallback with a console error. `/status` reports `built` based on successful host creation, not file existence alone.
- **No partial readiness**: if analytics warm-up fails, `ready` stays false, `dataReady` is never broadcast, all data RPCs return the retained `loadError` (or `Data is still loading.`), and analyzer methods are not called (tested).
- **Timeout**: forked warm-up analytics are limited to 120 s (`worker timeout (120s)` error); README documents this as “Background analytics have a two-minute limit in canvas mode. Large histories can take more than a minute.”
- **SSE replay**: connect replays latest progress (with carried totals) before any new broadcasts and, when ready, `dataReady`; this replay is why the shim opens `/events` only after the webview posts `ready`. `lastProgress` persists across clients. Broadcast uses `data: <json>\n\n` framing.
- **HTML/script safety**: canvas HTML injects `repoName` (from path basename) into the setup page HTML without explicit HTML escaping (`${BUILD_COMMAND}` constant; `<code>${repoName}</code>`); folder names are normally benign, note as observed. Setup page copies command via clipboard with no error feedback.
- **Security**:
  - Server bound strictly to `127.0.0.1` with an ephemeral port (`listen(0, '127.0.0.1')`).
  - `POST /rpc`: rejects non-JSON Content-Type with 415; rejects `Host` header not parsing to hostname `127.0.0.1` with 403 (DNS-rebinding guard); rejects mismatched `Origin` if present with 403 (same-origin guard). No authentication token beyond loopback + origin checks.
  - `/events`, `/`, `/index.html`, `/app.js`, `/app.js.map`, `/styles.css`, `/status` have no Host/Origin checks; assets are static fixed-name files under `dist/webview` and SSE carries only progress/dataReady metadata.
  - Path traversal: no user-controlled file path in the canvas host — asset routes map only three fixed filenames via `path.join(webviewDir, 'app.js' | 'app.js.map' | 'styles.css')`; every other URL is 404. (No `safeJoinUnder` usage in `host.ts`.)
  - `openExternal` in canvas is handled entirely in the shim with https-only / no-credentials / no-control-chars validation before `window.open(..., '_blank', 'noopener')`; the shim always replies `{ ok:true }` to the webview even for rejected URLs (VS Code host replies `{ error: 'Invalid external URL' }` — behavioral difference).
  - Canvas dashboard HTML has no CSP or Trusted Types meta (webview's `html` escaping/Trusted Types policy still applies inside the bundle where supported; `trustedTypes` may be absent in canvas browser); `[TBC]` host browser CSP expectations.
  - Agent-only methods blocked before readiness; host stubs return empty valid shapes rather than errors.
- **Child process hygiene**: `forkNode` forces `execPath: 'node'` and `stdio: ['ignore', 2, 2, 'ipc']` so worker stdout never pollutes the IPC channel (tested); `host.start()` is idempotent; `dispose()` closes SSE clients.
- **Method gaps**: `showOutput` returns `Unknown method: showOutput`; `exportSummary` returns cancelled; budget methods no-op; `reviewLocalRules` fails (`[TBC]` exact message); all LLM/agent/skill/context-review methods return agent-only error; unknown methods error after readiness check (not before).
- **Error status codes**: 415, 403, 404, 503 are plain text; `/rpc` application errors are HTTP 200 envelopes with `data.error`.
- **Host differences doc conflict**: see table note about Level Up/Education/Achievements visibility (code omits nav + redirects route).
- **Environment**: Node 22/24 on PATH required; newer Node breaks analytics V8 binary format; Windows PATH order; restart app after PATH change; forked extension cwd is Copilot home so paths anchor to `import.meta.url`.
- **Deep link**: only input property `page` with enum `dashboard | curiosity`; `open()` appends `/?page=curiosity`; the webview `startPage()` reads `?page=curiosity` else Timeline hash else Dashboard.
- **Uncertainties**: `[TBC]` exact error message when analytics worker crashes due to incompatible Node version; `[TBC]` whether reloading the canvas after a failed load restarts the host (host cached with `started=true`, so likely remains failed until the canvas extension process restarts); `[TBC]` behavior of `reviewLocalRules` RPC in the canvas bundle's dynamic `require('vscode')`.

## Recreation Checklist

- [ ] Three entry pieces: `.apm/extensions/ai-engineer-coach/extension.mjs` (source of truth), `.github/extensions/ai-engineer-coach/extension.mjs` forwarding stub, `apm.yml` package metadata.
- [ ] Loopback HTTP server on `127.0.0.1` port 0; `/status` JSON; build detection (`dist/webview/app.js` && `dist/canvas-host.cjs`); setup card with exact copy, build command, Copy, steps, Retry now, 2.5 s `/status` polling + reload; 503 for other routes.
- [ ] `createCanvas` exact id/displayName/description/inputSchema; `open` URL + title + status; `joinSession` and log messages.
- [ ] Canvas host: `createCanvasHost({distDir, repoName})`; fixed asset routes and MIME map; `/events` SSE with replay of carried last progress and dataReady; `/rpc` JSON content-type/Host/Origin checks and response envelope; dispatch order (`getCapabilities`, `HOST_STUBS`, `AGENT_ONLY`, readiness gate, `getRpcHandler`, unknown method); forked `node` workers with `stdio ['ignore',2,2,'ipc']`; parse → analyzer → phase 4/5 progress → ready broadcast; failure phase −1 + retained loadError; 120 s warm-up timeout message.
- [ ] Canvas HTML: dark theme vars, bridge shim (acquireVsCodeApi, ready→EventSource, fetch /rpc, openExternal, localStorage state), shell without Skill Finder/Level Up, `/app.js`.
- [ ] Capability behavior `{host:'canvas', llm:false}` and `.llm-unavailable` gating; redirects for `skills`/`level-up`; canvas note text.
- [ ] Documented Node 22/24 PATH prerequisite and V8 format limitation; apm install/approve steps and dist limitation.
- [ ] Tests mirroring host.test.ts, bridge-shim.test.ts, canvas-entry.test.ts.
