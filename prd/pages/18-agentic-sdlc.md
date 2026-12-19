# 18. Agentic SDLC

> **Section:** Level Up → SDLC tab
> **Route key:** `level-up` (Level Up shell tab id `sdlc`, experiment key `sdlc`)
> **Source files:** `src/webview/page-sdlc.ts`, `src/webview/page-experiments.ts`, `src/webview/panel-request-service.ts` (`handleGetSdlcToolAnalysis`, `handleGetSdlcRepoScan`, `handleGetSdlcGitHubData`, `resolveWorkspaceRoot`, `resolveWorkspaceRoots`, `getGitHubRemote`, `getRepoContextFiles`, `getRepoWorkflows`, `getRepoAgenticWorkflows`, `fetchCopilotPrStats`, `fetchGitHubCount`, `fetchCollaboratorStats`, `getGitHubAccessToken`), `src/core/helpers.ts` (`WORK_PATTERNS`, `classifyWorkType`), `src/core/types/analytics-types.ts` (`WorkType`, `WORK_TYPES`, `WORK_TYPE_COLORS`), `src/core/parser-shared.ts` (sets `request.workType`), `src/core/analyzer-dashboard.ts` (`getHourlyDistribution`/`getHeatmap` use workType), `src/webview/panel-rpc.ts` (`getSessions` pageSize cap), `src/webview/panel.ts`, `docs/content/level-up/sdlc.md`
> **Host availability:** VS Code webview only; under Level Up LLM gate (`llm: true`; nav hidden and navigation redirected otherwise; canvas hides Level Up and stubs `getSdlcRepoScan→{repos:[]}`, `getSdlcGitHubData→{}`, `getSdlcToolAnalysis→{mcpServers:[]}`). The page does **not** call an LLM; analyzers and repo scans are local. GitHub API RPC exists but is not invoked by this page.

## Overview

The Agentic SDLC tab scores how broadly the developer uses AI agents across the software-development lifecycle. It combines:
- Three data sources: filtered session list, client-side-sorted MCP server usage analysis, and local workspace repo scan (`.github/` files).
- A composite 0–110 score ("Needs Improvement" / "Good" / "Excellent"), five overview stats, a grid of detected SDLC-relevant MCP servers, a work-type distribution over session first messages, per-repo GitHub configuration cards, and up to five recommendations.
- A host RPC `getSdlcGitHubData` that can fetch GitHub PR / Copilot coding-agent / agent-task / collaborator data with VS Code GitHub auth — implemented but **unwired** to any UI in the current code.

Level Up shell context: tabs Learning / Achievements / SDLC / Share; persisted `activeLabTab`; `experiments` flags default true; SDLC tab badge (`lu-badge-sdlc`) shows count of SDLC-relevant MCP servers from `getSdlcToolAnalysis` (called with the raw filter, so the handler's `params.filter` is absent and date/workspace/harness filters are not applied to the badge); OFF badge when disabled.

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ↻ Agentic SDLC                                         ╭──────╮              │
│   How well are you using AI agents across the SDLC?    │  85  │ Excellent    │
│                                                        ╰──────╯              │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Total Sessions] [MCP Servers] [Agentic Workflows] [CI/CD Workflows] [Context Configs] │
├───────────────────────────────────────────────┬──────────────────────────────┤
│ 🌐 MCP Server Integration                     │ 🤖 GitHub Configuration      │
│  ┌ GitHub  Source Control ┐                   │  ┌ workspaceName ──────────┐ │
│  │ 12 tool calls           │                   │  │ ⚡ Agentic Workflows... │ │
│  └─────────────────────────┘                   │  │ ⚙ Workflows...          │ │
│                                               │  │ ✎ Context Files...      │ │
│ 📊 Work Type Distribution                     │  └─────────────────────────┘ │
│  ┌ feature 12 ▓▓▓▓ 30.0% ┐  … 8 cards         │  No .github/ config found    │
│                                               │                              │
│                                               │ 💡 Recommendations           │
│                                               │  ⚠ Add AI Reviews …          │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

Regions:
1. **Hero** – refresh icon, title "Agentic SDLC", subtitle "How well are you using AI agents across the software development lifecycle?", score ring (CSS `--score`, `--score-color`) showing `finalScore.score`, and label below.
2. **Stats row** – 5 cards (see Data Displayed).
3. **Main column:**
   - **MCP Server Integration** – grid of `.sdlc-mcp-card.sdlc-mcp-relevant` cards, or empty message.
   - **Work Type Distribution** – 8 phase cards (all `WORK_TYPES` except `other`).
4. **Sidebar:**
   - **GitHub Configuration** – list of `.sdlc-ghaw-item` cards for up to 20 repos, active class if any config found.
   - **Recommendations** – list of `.sdlc-rec-item` (icon, title, description).

## Controls and Fields

This page has **no input controls, filters, or buttons**. It uses the global sidebar filters (workspace, harness, date range) which trigger re-render, and the Level Up tab bar. All sections are read-only.

| Element | Type | Behavior/Notes |
|---|---|---|
| Level Up tab button SDLC | Tab button | Selects/renders SDLC; persists `activeLabTab: 'sdlc'`; disabled state shows enable card with checkbox |
| Score ring | Static display | CSS ring driven by `--score` and color green ≥70, yellow ≥40, red otherwise |
| Recommendation items | Static | Icons: warning, globe, bolt, pencilDoc, gear, checkCircle, lightbulb |

## Data Displayed

### Score (`getPhaseScore`) — client-side

Inputs: `workTypeDistribution`, `total = sessions.total` (only checked for `=== 0`), `mcpCount` (number of **SDLC-relevant** MCP servers after filtering), booleans `hasAw` (`awCount > 0`), `hasWorkflows` (`wfCount > 0`), `hasContext` (`ctxCount > 0`).

- If `total === 0`: `{label: 'No data', score: 0, color: muted}`.
- Otherwise score = sum of:
  - `+15` if `dist['code review'] > 0`
  - `+15` if `dist['test'] > 0`
  - `+10` if `dist['docs'] > 0`
  - `+10` if `dist['config'] > 0`
  - diversity bonus: `+10` if number of work types with count >0 is ≥5; `+5` if ≥3; else `0`
  - MCP bonus: `+15` if `mcpCount >= 3`; `+10` if `mcpCount >= 1`; else `0`
  - `+15` if `hasAw`
  - `+10` if `hasWorkflows`
  - `+10` if `hasContext`
- Max possible score is **110** (not clamped to 100; ring may display >100).
- Label/color thresholds: `score >= 70` → "Excellent", green; `score >= 40` → "Good", yellow; else "Needs Improvement", red.

### Overview stat cards

| Card label | Value | Formula / caveat |
|---|---|---|
| Total Sessions | `sessions.total` | `getSessions` total count of sessions matching filter (workspace/harness + last activity/creation date inside date range), independent of pageSize cap |
| MCP Servers | `mcpServers.length` | Count of MCP servers with `isSdlcRelevant === true` only (non-SDLC servers are filtered out before display and score) |
| Agentic Workflows | `awCount` | Number of scanned repos where `.github/aw` contains at least one `.yml`/`.yaml`/`.md` file (count of repos, despite label plural) |
| CI/CD Workflows | `wfCount` | Number of scanned repos with at least one `.yml`/`.yaml` in `.github/workflows` (count of repos) |
| Context Configs | `ctxCount` | Number of scanned repos with at least one context file (`.github/agents/*.{yml,yaml,md}`, `.github/copilot-setup-steps.yml`, `.github/copilot-instructions.md`) |

Color styling: Total Sessions default, MCP Servers blue, Agentic Workflows green, CI/CD Workflows blue, Context Configs purple. Note `page-sdlc.ts` scans all resolved workspace roots without applying the sidebar date/workspace/harness filter to repo scan (repo scan RPC takes `{}`).

### MCP Server Integration section

Backend (`handleGetSdlcToolAnalysis`):
- Requires `parseResult`; if missing returns `{mcpServers: [], toolCounts: {}}`.
- Params: `getSdlcToolAnalysis` reads `params.filter` only if present and validates DateFilter (`fromDate`,`toDate`,`workspaceId`/`workspace`,`harness`). **Date range (`fromDate`/`toDate`) is not used**; only `filter.workspaceId` (matches session `workspaceId` or `workspaceName`) and `filter.harness` (strict equality) filter sessions.
- Iterates every request's `toolsUsed`; takes tool names starting with `mcp_`; strips `mcp_`; `serverId = rest.slice(0, rest.indexOf('_'))` if an underscore occurs after position 0, else the whole rest. **Consequence:** server IDs containing underscores are truncated at the first underscore (e.g. `mcp_azure_devops_x` → `azure`), so map entries containing underscores (`azure_mcp`) cannot match this extraction; hyphenated IDs like `azure-devops` can.
- Counts calls per `serverId` across filtered sessions; maps to `{id, label, category, toolCalls, isSdlcRelevant}`; unknown server IDs get `label=id`, `category='Other'`, `isSdlcRelevant=false`; sorted by `toolCalls` descending.
- Page filters to `isSdlcRelevant` only.

SDLC server map (`sdlcServerMap`) — complete list (30 keys):

| serverId key | Label | Category |
|---|---|---|
| `github` | GitHub | Source Control |
| `atlassian` | Atlassian (Jira/Confluence) | Project Management |
| `jira` | Jira | Project Management |
| `azure-devops` | Azure DevOps | DevOps |
| `azuredevops` | Azure DevOps | DevOps |
| `azure_mcp` | Azure | Cloud |
| `linear` | Linear | Project Management |
| `slack` | Slack | Communication |
| `sentry` | Sentry | Error Tracking |
| `datadog` | Datadog | Monitoring |
| `playwright` | Playwright | Testing |
| `docker` | Docker | Containers |
| `kubernetes` | Kubernetes | Containers |
| `postgres` | PostgreSQL | Database |
| `mysql` | MySQL | Database |
| `supabase` | Supabase | Backend |
| `vercel` | Vercel | Deployment |
| `netlify` | Netlify | Deployment |
| `figma` | Figma | Design |
| `notion` | Notion | Documentation |
| `confluence` | Confluence | Documentation |
| `grafana` | Grafana | Monitoring |
| `pagerduty` | PagerDuty | Incident Management |
| `snyk` | Snyk | Security |
| `sonarqube` | SonarQube | Code Quality |
| `circleci` | CircleCI | CI/CD |
| `jenkins` | Jenkins | CI/CD |
| `terraform` | Terraform | Infrastructure |
| `pulumi` | Pulumi | Infrastructure |
| `mslearnmcp` | Microsoft Learn | Documentation |

Card display: server `label`, badge `category`, text `{toolCalls} tool calls`. Empty state: "No SDLC MCP servers detected in your sessions. Add tools like GitHub, Atlassian, or Azure DevOps MCP servers to your setup."

### Work Type Distribution section

- Source: `getSessions({page: 1, pageSize: 500, filter})`. **Panel RPC caps `pageSize` at 100**, so only up to the 100 most recent filtered sessions are returned and classified; `sessions.total` (displayed Total Sessions) may be larger.
- For each returned session with non-empty `firstMessage`, client-side `classifyWorkType(firstMessage)` (local copy in `page-sdlc.ts`, identical to `helpers.ts` `WORK_PATTERNS` / parser-side `request.workType` classification) assigns one type; sessions with empty `firstMessage` are skipped. `classifiedTotal` = sum of all counts including `other`; percentage denominator is `classifiedTotal` (not total sessions).
- Classification regex order (first match wins, word-boundary `\b…\b`, case-insensitive):
  1. `bug fix`: `fix|bug|error|issue|crash|exception|debug|problem|broken|fail|wrong`
  2. `refactor`: `refactor|rename|extract|move|cleanup|simplify|restructure|reorganize`
  3. `code review`: `review|pr|pull request|code review|comment on|feedback|approve`
  4. `test`: `test|spec|expect|assert|mock|stub|coverage|vitest|jest|pytest|unittest`
  5. `docs`: `doc|readme|comment|explain|jsdoc|typedoc|docstring|swagger|openapi`
  6. `style`: `style|css|scss|sass|theme|layout|padding|margin|font|color|design|ui`
  7. `config`: `config|setup|install|dependency|package|ci|cd|pipeline|deploy|docker|k8s|terraform|bicep|env|yaml|yml`
  8. `feature`: `add|create|implement|build|feature|new|scaffold|generate|develop`
  9. fallback: `other`
- Displayed cards: `WORK_TYPES.filter(wt => wt !== 'other')` → 8 cards in this order with color dot/bar from `WORK_TYPE_COLORS`:
  | Work type | Color |
  |---|---|
  | `feature` | `#58a6ff` |
  | `bug fix` | `#f85149` |
  | `refactor` | `#d29922` |
  | `code review` | `#da7756` |
  | `docs` | `#3fb950` |
  | `test` | `#bc8cff` |
  | `style` | `#f778ba` |
  | `config` | `#79c0ff` |
  | (`other` hidden, `#8b949e`) | |
- Card shows dot, lowercase type name, count; bar width `pct%` (raw number in style); percentage text `pct.toFixed(1)%`. No empty-state text; all 8 cards render with 0 counts / 0.0% when no data. Note `other` sessions reduce displayed percentages without appearing as a card.

### GitHub Configuration section (local repo scan)

Backend `getSdlcRepoScan` (params `{}`):
- Resolves workspace roots from `parseResult.workspaces` via `resolveWorkspaceRoot`:
  1. `workspace.json` under workspace path: `folder` or `workspace` string, `fileUriToPath`, trailing slashes stripped, must exist on disk.
  2. `workspace.yaml`: regex `folder:\s*['"]?([^'"\n]+)`, decoded, must exist.
  3. If `package.json` exists in workspace path → workspace path.
  4. Else null (skipped).
- Orders roots by latest session activity (`lastMessageDate || creationDate`) descending.
- Per repo (`scanWorkspaceRepo`) returns:
  - `workspace`: workspace name
  - `remote`: owner/repo from `.git/config` matching `url = (https?://github.com/|git@github.com:)([^/\s]+/[^/\s.]+)` with `.git` stripped; null if absent. **Not displayed in UI.**
  - `contextFiles`: entries in `.github/agents` ending `.yml`/`.yaml`/`.md` mapped as `agents/<file>`; plus `copilot-setup-steps.yml` if `.github/copilot-setup-steps.yml` exists; plus `copilot-instructions.md` if `.github/copilot-instructions.md` exists.
  - `workflows`: entries in `.github/workflows` ending `.yml`/`.yaml` (bare filenames).
  - `agenticWorkflows`: entries in `.github/aw` ending `.yml`/`.yaml`/`.md` (bare filenames).
- Directory read errors return empty arrays.

Page display:
- Reorders repos: those with `agenticWorkflows.length > 0` first, then the rest; slices to **20**.
- Empty state (`repos.length === 0`): "No workspace repos resolved. Open projects in VS Code to scan."
- Card title: `r.workspace`. Active class when any of agenticWorkflows/workflows/contextFiles non-empty.
- Detail lines:
  - If agenticWorkflows >0: bolt icon, bold **Agentic Workflows** `(.github/aw): {list joined ', '}`.
  - If workflows >0: gear icon, bold **Workflows** `(.github/workflows): {list joined ', '}`.
  - If contextFiles >0: pencilDoc icon, bold **Context Files** `: {list joined ', '}`.
  - If none: "No .github/ config found".

### Recommendations (`generateRecommendations`)

Uses `classifiedTotal` (called `total`), `mcpServers` (filtered SDLC-relevant), `awCount`, `wfCount`, `ctxCount`. Logic in order:
- If `classifiedTotal === 0`: returns only `{icon: lightbulb, title: 'Start using AI', description: 'Begin using GitHub Copilot to see SDLC insights.'}`.
- `reviewPct = dist['code review'] / total * 100`; if `< 5`: warning icon, **"Add AI Reviews"**, "Less than 5% of sessions involve code review. Use Copilot as a reviewer for PRs."
- `testPct = dist['test'] / total * 100`; if `< 10`: warning icon, **"More AI Testing"**, "Low test session ratio. Ask Copilot to write tests alongside features."
- If `mcpServers.length === 0`: globe icon, **"Add SDLC MCP Servers"**, "Connect GitHub, Atlassian, or Azure DevOps MCP servers for deeper integration."
- If `awCount === 0`: bolt icon, **"Enable Agentic Workflows"**, "Set up GitHub Agentic Workflows in .github/aw/ for automated agent-driven tasks."
- If `ctxCount === 0`: pencilDoc icon, **"Add Context Files"**, "Create .github/agents/ or copilot-instructions.md to give Copilot project-specific guidance."
- If `wfCount === 0`: gear icon, **"Add CI/CD Workflows"**, "Set up GitHub Actions in .github/workflows/ for automated testing and deployment."
- If no recommendations were added (all conditions met): checkCircle icon, **"Well-integrated SDLC"**, "You are using AI agents across multiple phases with MCP integration. Keep it up!"
- Finally slices to first **5**.

## Interactions

### Page load
- **Trigger:** Click Level Up → SDLC.
- **Behavior:** Renders `LoadingScreen` "Analyzing SDLC patterns...". Awaits `Promise.all` of:
  1. `rpc('getSessions', { page: 1, pageSize: 500, filter })` → session list (capped at 100 by panel-rpc)
  2. `rpc('getSdlcToolAnalysis', { filter })` → MCP servers
  3. `rpc('getSdlcRepoScan', {})` → repos
- Computes work-type distribution, filters SDLC MCP servers, sorts/slices repos, aggregates counts, computes score and recommendations, renders.
- **Failure:** If any of the three RPCs rejects, render promise rejects and `withErrorBoundary('Level Up', …)` shows "⚠️ Failed to render Level Up / {message} / Try reloading…".
- **Loading:** Always shows LoadingScreen when tab renders (renderTab clears tab content first).

### Change global sidebar filter
- Workspace/harness/date change triggers `renderPageLater(currentPage)` → re-renders Level Up (active tab) → SDLC refetches sessions and tool analysis with new filter. Repo scan remains unfiltered (`{}`). Tool analysis backend honors only workspaceId/harness, not dates.

### GitHub data RPC (`getSdlcGitHubData`) — implemented, not called by UI
No button or code path in any current page calls this RPC. Documented for completeness / future use.

- **Validation:** `owner`/`repo` must be non-empty strings else error `Missing owner/repo`. Unless `owner === '_auth_'`, each must match `/^[A-Za-z0-9._-]+$/` else error `Invalid owner/repo`.
- **Auth flow:** `getGitHubAccessToken(requestAuth)` calls `vscode.authentication.getSession('github', ['repo', 'read:org'], { createIfNone: requestAuth })`; returns `session?.accessToken` or `undefined` on error/no session. `requestAuth` is true only when `owner === '_auth_' && params.requestAuth === true`.
- **Probe mode:** `owner === '_auth_'`: if no token → `{ authRequired: true, error: 'GitHub authentication required. Sign in to see PR and agent data.' }`; if token exists → `{ authRequired: false }` (no GitHub calls). For normal owner/repo with no token → same `authRequired: true` response object (returned as a normal RPC response, not an RPC error).
- **Headers:** `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`. Preview headers used for coding-agent runs and agent tasks with `X-GitHub-Api-Version: 2026-03-10`. All `fetch` calls use `{ redirect: 'error' }`.
- **External endpoints and returned data:**

| # | Endpoint | Auth/headers | Params | Result mapping | Failure behavior |
|---|---|---|---|---|---|
| 1 | `GET https://api.github.com/repos/{owner}/{repo}/pulls?state=all&per_page=50&sort=updated&direction=desc` | standard headers | owner/repo URL-encoded; 50 most recently updated PRs, all states | `copilotPrs = { total: prs.length, assignedToCopilot, reviewedByCopilot }`. `isCopilotLogin(login)`: lowercased login includes `copilot`, OR login exactly `github-actions[bot]`, OR login starts with `copilot-swe-agent`. `assignedToCopilot` increments if PR author or any assignee is Copilot; `reviewedByCopilot` increments if any `requested_reviewers` is Copilot. | Non-ok or exception returns zeros `{total:0,assignedToCopilot:0,reviewedByCopilot:0}` |
| 2 | `GET https://api.github.com/repos/{owner}/{repo}/copilot/coding-agent/runs?per_page=100` | preview headers | per_page 100 | `codingAgentRuns = number \| null`: array → length; object with numeric `total_count` → `total_count`; other object → 0 | Non-ok or exception → `null` |
| 3 | `GET https://api.github.com/repos/{owner}/{repo}/agent-tasks?per_page=100` | preview headers | per_page 100 | `agentTasks = number \| null`: same as above | Non-ok or exception → `null` |
| 4 | `GET https://api.github.com/repos/{owner}/{repo}/collaborators?per_page=100` | standard headers | per_page 100 | `collaborators = [{ total: collaborators.length, withCopilot: 0 }]` (withCopilot always 0 — placeholder) | Non-ok or exception → `[]` |

- **Response shape:** `{ copilotPrs, codingAgentRuns, agentTasks, collaborators }` returned via `postResponse`.
- **Notes:** No pagination beyond `per_page`; no caching; sequential awaits for the four calls; GitHub token only requested with `createIfNone` in probe mode; normal repo calls never prompt for auth (`createIfNone: false`).

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getSessions` → `TimelineAnalyzer.getSessions(page,pageSize,filter,search)` | Load | `{page:1,pageSize:500,filter}`; panel-rpc caps pageSize to 100 | `{total, page, pageSize, sessions:[{sessionId,workspaceName,workspaceId,creationDate,lastMessageDate,requestCount,firstMessage}]}` | `firstMessage` = first request message substring 120; sorted by lastMessageDate desc. |
| `getSdlcToolAnalysis` → `PanelRequestService.handleGetSdlcToolAnalysis` | Load; also Level Up badge | `{filter: DateFilter}` | `{mcpServers:[{id,label,category,toolCalls,isSdlcRelevant}]}` (or `{mcpServers:[],toolCounts:{}}` when parse result missing) | Local parse result only; MCP map above; filters workspaceId/harness only; unknown ids marked not relevant. |
| `getSdlcRepoScan` → `handleGetSdlcRepoScan` | Load | `{}` | `{repos:[{workspace,remote,contextFiles,workflows,agenticWorkflows}]}` | Local filesystem scan of resolved workspace roots. Canvas stub `{repos:[]}`. |
| `getSdlcGitHubData` → `handleGetSdlcGitHubData` | Not called by UI | `{owner, repo, requestAuth?}` | `{authRequired?, error?}` or `{copilotPrs, codingAgentRuns, agentTasks, collaborators}` | GitHub REST API via bearer token; endpoints above. Canvas stub `{}`. |
| `vscode.authentication.getSession('github', ['repo','read:org'], {createIfNone})` | Inside GitHub RPC | scopes `repo`, `read:org` | access token | VS Code GitHub auth provider. |
| `classifyWorkType` (local copy in page) / `helpers.ts` | Load | firstMessage | WorkType | Duplicate regex list; parser also precomputes `request.workType` with same patterns in `parser-shared.ts`. |
| Example other pages' use of work types | — | — | — | `getHourlyDistribution`/`getHeatmap` in `DashboardAnalyzer` group human requests by `r.workType || classifyWorkType(messageText)`. Parser/analyzer work type tests exist (`analyzer-dashboard.test.ts`, `helpers.test.ts`). |

## Page Relationships

- **From:** Sidebar Level Up → SDLC tab; persisted `activeLabTab === 'sdlc'`.
- **To:** Other Level Up tabs (Learning, Achievements, Share). No outbound links on this page.
- **Data coupling:** Uses `getSessions` (Timeline analyzer) and `getWorkflowOptimization`? No — SDLC does not use workflows data; Achievements uses `getWorkflowOptimization`/`getInsights`-adjacent analyzers. `getInsights` and `getWorkflowOptimization` back the **orphan** pages `page-insights.ts` and `page-workflows.ts` (present in `src/webview` but not routed in `app.ts`); related data is exposed through MCP/chat tools `aiEngineerCoach_insights` and `aiEngineerCoach_workflows` (`src/mcp/tools.ts`, `src/mcp/formatters.ts`) and RPC. SDLC tab badge shares `getSdlcToolAnalysis`. `getSdlcGitHubData` has no caller.

## Business Rules and Edge Cases

- **LLM gate:** Level Up is hidden/redirected when `!llmAvailable()`, even though SDLC uses no LLM. Canvas excludes Level Up and stubs SDLC RPCs.
- **Feature flag:** `experiments.sdlc` defaults true; set false in webview state shows enable card (checkbox "Disabled") and OFF badge.
- **Session limit mismatch:** Requests `pageSize: 500` but host caps at 100. Work-type distribution and recommendations percentages therefore describe at most the 100 most recently active filtered sessions, while "Total Sessions" and the zero-check for score use `sessions.total`. With >100 sessions, counts/percentages can be based on a subset. (Not documented in docs.)
- **Empty/zero states:** No sessions → Total Sessions 0, score 0 "No data", work-type cards all 0, recommendations single "Start using AI". No SDLC MCP servers → empty message; repos none → empty message.
- **Score edge:** Max 110 (sum of bonuses), not clamped; "Excellent" ≥70. Score uses `mcpServers.length` after filtering to SDLC-relevant. Note `hasAw`/`wfCount`/`ctxCount` are computed across all scanned repos, not just displayed top 20.
- **MCP parsing edge:** Tool names must start with `mcp_`; server ID split at first `_`; map lookup is keyed by exact lower-case serverId (case-sensitive) — tool names with uppercase server id won't match and become "Other"/not relevant. `azure_mcp` key is unreachable with underscore splitting. Badge count fetches server analysis with filter passed directly instead of `{filter}` → unfiltered by workspace/harness/dates. Backend ignores date range entirely for MCP analysis and only matches workspaceId against session workspaceId or workspaceName.
- **Repos ordering:** Backend sorts by session recency; page moves repos with agentic workflows ahead of those without, preserving relative order within groups, then slices 20. `remote` returned but not shown. All repository/scan functions swallow filesystem errors (return empty).
- **Work-type classification:** Regex word-boundary matching on lower/upper case; first rule wins; ambiguous prompts can match earlier categories (e.g., "review PR" → code review). Uses only `firstMessage` (first request, first 120 chars) rather than all requests or `firstMessage` of last session; sessions with empty firstMessage skipped. `other` included in denominator but has no card. Work type list/colors from `analytics-types.ts`.
- **GitHub RPC security/validation:** Owner/repo sanitized by regex and URL-encoded; redirects refused; `_auth_` probe special-case; token scopes `repo` + `read:org`; errors swallowed per endpoint returning zeros/null/[]; non-ok status not surfaced. `withCopilot` always 0 and unused. No network calls happen on page load.
- **Loading/error:** Loading screen "Analyzing SDLC patterns..."; fatal RPC error → Level Up error boundary fallback. No per-section error states.
- **Accessibility:** No interactive controls besides tabs; score ring is visual with text label; cards use semantic headings (`h3`), plain div lists; no ARIA labels/landmarks beyond existing; status colors accompanied by text labels ("Excellent"/"Good"/"Needs Improvement").
- **Docs discrepancies:** `docs/content/level-up/sdlc.md` says "Four summary metrics" but UI has **five** (adds **Context Configs**). Docs describe **CI/CD Workflows** as "CI/CD pipeline interactions detected" and **Agentic Workflows** as "Count of detected agentic workflow patterns" — code counts **repos** with `.github/workflows` or `.github/aw` files (not interactions). Docs say MCP section "lists every MCP server you have used"; code shows only `isSdlcRelevant` servers (unknown servers hidden) and the backend returns unknown ones flagged false. Docs work-type list omits recommendation thresholds, the score ring, GitHub Configuration, recommendations, and the `other` denominator behavior; docs say "Feature -- Building new functionality" etc. while code displays lowercase exact type values (`feature`, `bug fix`, …). Docs omit the score ring entirely.

## Recreation Checklist

1. Implement `level-up` SDLC tab and persisted active tab / experiment gating / badge.
2. Build page with hero score ring + 5 stat cards.
3. Fetch sessions, MCP tool analysis, repo scan on load; show loading screen and error boundary.
4. Implement client-side classifyWorkType with exact ordered regexes and 8 work-type cards with colors and percentages over classifiedTotal.
5. Implement MCP SDLC map + parsing (`mcp_` prefix, first-underscore split), sort by calls, filter relevant, empty state.
6. Implement backend `getSdlcToolAnalysis` (workspace/harness filter only, date ignored) and `getSdlcRepoScan` (workspace root resolution, `.github/agents`, `.github/copilot-setup-steps.yml`, `.github/copilot-instructions.md`, `.github/workflows`, `.github/aw`, `.git/config` remote, sorted by activity).
7. Implement repo ordering (agentic first, top 20), card details, empty state.
8. Implement score formula with thresholds and labels/colors; recommendations thresholds and max 5.
9. Implement (or at least preserve contract for) `getSdlcGitHubData` RPC: validation, auth flow (`_auth_` probe, scopes repo/read:org), headers/versions, 4 GitHub endpoints and result mapping/fallback.
10. Verify tests: `src/core/helpers.test.ts` (work type classification), `src/core/analyzer-dashboard.test.ts` (`getHourlyDistribution` by work type), `analyzer-workflows.test.ts` (workflow analyzer; relevant to orphan workflows page/Achievements tools metric).
