# 18. Agentic SDLC

> **Section:** Level Up → Agentic SDLC tab
> **Route key:** `level-up` (Level Up tab id `sdlc`, tab label "Agentic SDLC")
> **Source files:** `packages/opencode-plugin/gui/page-levelup.ts` (`sdlcTab`, `workTypeEntries`), `gui/format.ts` (`formatNum`, `formatPct`), `gui/shell-controller.ts` (`fetchPage` case `level-up`), `gui/data-types.ts` (`LevelUpData`, `SdlcMcpServer`, `SdlcRepo`, `WorkflowOptimizationData`), `src/coach-service.ts` (`getLevelUpData`, `getSdlcToolAnalysis`, `getSdlcRepoScan`, `getInsights`), `src/extensions.ts` (`SDLC_SERVER_MAP`, `summarizeMcpServers`, `scanWorkspaceRepo`), `src/core/analyzer-insights.ts` (`InsightsAnalyzer`), `src/core/helpers.ts` (`WORK_PATTERNS`, `classifyWorkType`), `src/core/parser-shared.ts` (sets `request.workType`), `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`.

## Overview

The Agentic SDLC tab is a read-only local analytics view. It combines three data sources delivered through the Level Up page fetch:
1. `getLevelUpData(filter)` — stats, `workTypes` distribution, `workflowOptimization`, `insights`.
2. `getSdlcToolAnalysis(filter)` — counted MCP server tool calls from parsed sessions.
3. `getSdlcRepoScan({})` — local filesystem scan of workspace roots (`.git/HEAD`, `AGENTS.md`, `package.json`, stack marker files).

It renders a simplified **0–70 Agentic SDLC Score** (thresholds Excellent/Good/Needs Improvement), five stat cards, a work-type bar chart and table, workflow-cluster and MCP-server tables, a repository scan table, and a conditional SDK-insights section. There are **no recommendations, no GitHub API data, no `.github/*` config scanning, no SDLC-relevance filtering in the UI, and no interactive controls**.

All work is local; no model calls and no network calls occur. Level Up is not gated on `capabilities.llm`.

### Level Up shell context (shared)

- Header "Level Up" / "Grow your agentic engineering practice"; pill tabs `levelup-tabs`: Learning, Achievements, Agentic SDLC, Share; `levelTab` persisted in host Preferences (`ai-engineer-coach.preferences.v1`), default `learning`.
- Page fetch (`shell-controller.ts`): `Promise.all([getLevelUpData({filter}), getSdlcToolAnalysis({filter}).catch(() => ({mcpServers:[]})), getSdlcRepoScan({}).catch(() => ({repos:[]}))])`; results merged into `{...levelUp, mcpServers?, repos?}`. Only `getLevelUpData` failure errors the page (error view + Retry). Loading shows `Loading Level Up`.
- Wire filter: `fromDate` (range `7d`/`30d`/`90d` → local date; `all` omits) + `workspaceId`. No `toDate`, no harness.
- Global range/workspace change invalidates cached pages and refetches; repo scan still uses `{}` (unfiltered). Cache key `page|range|workspace`.

## Layout and Regions

```
Level Up                                  [Learning] [Achievements] [Agentic SDLC] [Share]
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ (optional info notice when workTypes empty)                                             │
│ [Agentic SDLC Score] [Total Sessions] [Work Types Used] [Workflow Clusters]             │
│ [Estimated Time Saved]                                                                   │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ Work Type Distribution                                                                   │
│   bar chart (when classified turns > 0) + table (Work type / Turns / Share)             │
│ Workflows & MCP                                                                          │
│   repeated-prompt summary line                                                           │
│   workflow cluster table (top 10: label / occurrences / sessions)                       │
│   MCP server table (label / category / tool calls)                                      │
│ Repository Scan                                                                          │
│   table (Workspace / Branch / Git / AGENTS.md / Detected stack)                         │
│ SDLC Insights (when insights present)                                                    │
│   5 stat cards + optional intent table + optional alert bullets                          │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

`entryNotice(entries.length === 0)` inserts an info notice **"Work type classification was not included in the Level Up payload for this filter."** whenever no positive work-type entries are present.

## Controls and Fields

No inputs, buttons, filters, or row actions exist on this tab; everything is read-only. Only the shared tab bar and global range/workspace controls affect it.

| Element | Type | Behavior |
|---|---|---|
| Level Up tabs | `ui.tabs` | Switch tabs; persists `levelTab`. |
| Work-type bar chart | `ui.chart` `kind: "bar"`, height 160 | Labels = sorted work-type names, series `"Turns"` values = counts, color `"accent"`. Rendered only when `totalTurns > 0`. |
| Tables | `dataTable` | Native `ui.table` with sticky header, compact rows; empty messages listed below. |
| Insight cards | `statCard` | Spec-driven rate, Review ratio, Prompt maturity, Migration readiness, Burnout risk. |

## Data Displayed

### Score formula (`sdlcTab`, client-side)

Inputs: `entries = workTypeEntries(d.workTypes)` (only entries with count > 0), `usedTypes = entries.length`, `byType` lowercase-keyed map, `clusters = workflowOptimization.clusters ?? []`.

```
score = 0
if byType["code review"] > 0: score += 15
if byType["test"] > 0:        score += 15
if byType["docs"] > 0:        score += 10
if byType["config"] > 0:      score += 10
if usedTypes >= 5:            score += 10
else if usedTypes >= 3:       score += 5
if clusters.length > 0:       score += 10
```

- **Maximum = 70** (not 110). Score is not gated on sessions being zero; no sessions → entries empty → score 0.
- Label: `score >= 70` → **"Excellent"** (`status-success`); `score >= 40` → **"Good"** (`status-warning`); otherwise **"Needs Improvement"** (`status-danger`).
- Card is `statCard("Agentic SDLC Score", `${score}`, { sub: label, tone })`.
- `usedTypes` counts distinct work types present with positive count, including `other`. Workflow clusters count any cluster returned.

### Stat cards (exact order)

| Card | Value | Sub / notes |
|---|---|---|
| Agentic SDLC Score | `${score}` | `scoreLabelText`; tone by thresholds |
| Total Sessions | `formatNum(stats?.totalSessions)` | default tone |
| Work Types Used | `${usedTypes}` | `${formatNum(totalTurns)} classified turns` |
| Workflow Clusters | `formatNum(clusters.length)` | default tone |
| Estimated Time Saved | `${Math.round(asFiniteNumber(workflowOptimization.estimatedTimeSavedMins))} min` | default tone |

### Work type distribution

Backend (`CoachService.getLevelUpData(filter)`): iterates `analyzer.filterRequests(f)` and increments `workTypes[request.workType]` for every request in the filtered set. `request.workType` is assigned when parsing via `classifyWorkType(messageText)` (`parser-shared.ts` `createRequest`, unless overridden). Classification checks ordered word-boundary lowercase-insensitive patterns, first match wins:

| Order | Work type | Pattern keywords |
|---|---|---|
| 1 | `bug fix` | fix, bug, error, issue, crash, exception, debug, problem, broken, fail, wrong |
| 2 | `refactor` | refactor, rename, extract, move, cleanup, simplify, restructure, reorganize |
| 3 | `code review` | review, pr, pull request, code review, comment on, feedback, approve |
| 4 | `test` | test, spec, expect, assert, mock, stub, coverage, vitest, jest, pytest, unittest |
| 5 | `docs` | doc, readme, comment, explain, jsdoc, typedoc, docstring, swagger, openapi |
| 6 | `style` | style, css, scss, sass, theme, layout, padding, margin, font, color, design, ui |
| 7 | `config` | config, setup, install, dependency, package, ci, cd, pipeline, deploy, docker, k8s, terraform, bicep, env, yaml, yml |
| 8 | `feature` | add, create, implement, build, feature, new, scaffold, generate, develop |
| 9 | `other` | fallback when none match |

Client normalization (`workTypeEntries`): if `workTypes` is an array, accepts entries with `type ?? workType ?? "other"` and finite `count ?? occurrences`, filtering `count > 0`; if record, maps `[type, count]` with finite count and filters `count > 0`; otherwise `[]`. `totalTurns = sum(counts)` (includes `other`), `usedTypes = entries.length`.

- Rows are sorted by count descending; `share = totalTurns > 0 ? formatPct(entry.count / totalTurns * 100) : "0%"`. `formatPct(value, digits=1)`: non-finite → `"—"`; if `abs >= 100` rounds to integer, else `Number(value.toFixed(1))`, then `%` (e.g. 33.333 → "33.3%", 100 → "100%").
- Chart labels/values use sorted rows; height 160.
- Table columns: `work type` (key `type`, title "Work type", width `"full"`), `Turns` (key `count`, width 90, align `"end"`), `Share` (key `share`, width 80, align `"end"`). Empty message: **"No work type distribution in this payload."** `other` is included in table/chart when count > 0, unlike upstream's hidden `other`.

### Workflows & MCP section

- Summary text: **`${formatNum(totalRepetitions)} repeated prompt(s) across ${clusters.length} cluster(s) · est. ${Math.round(estimatedTimeSavedMins)} min saved.`**
- Workflow table: first **10** `clusters`: `id: sdlc-wf-${cluster.id ?? i}-${i}`, `label: cluster.label || cluster.id || "Workflow ${i + 1}"`, `occurrences: asFiniteNumber(cluster.occurrences)`, `sessions: asFiniteNumber(cluster.sessions)`. Columns: "Workflow cluster" full, "Occurrences" 100 align end, "Sessions" 90 align end. Empty: **"No workflow clusters in this range."**
- MCP server table: renders **all** entries in `d.mcpServers` (from `getSdlcToolAnalysis`), with no filtering on `isSdlcRelevant`: rows `{ id: mcp-${server.id ?? i}-${i}, label: server.label || server.id || "MCP server", category: server.category || "Other", toolCalls: asFiniteNumber(server.toolCalls) }`. Columns: "MCP server" full, "Category" 150, "Tool calls" 90 align end. Empty: **"No MCP server tool calls in this range."**

#### MCP analysis backend (`CoachService.getSdlcToolAnalysis(filter)`)

- Validated `DateFilter` (`fromDate`/`toDate`/`workspaceId` or `workspace` alias; plugin validator has no harness field). Iterates `analyzer.filterRequests(f)`; for each `request.toolsUsed` tool name:
  - skips names not starting with `mcp_`;
  - `rest = tool.slice(4)`; `idx = rest.indexOf("_")`; `serverId = idx > 0 ? rest.slice(0, idx) : rest`.
  - Consequence: server IDs with underscores truncate at the first underscore (`mcp_azure_devops_x` → `azure`). Map lookup is case-sensitive.
- Counts calls per `serverId`; `summarizeMcpServers` maps to `{ id, label, category, toolCalls, isSdlcRelevant }`, sorted by `toolCalls` descending; unknown IDs get `label = id`, `category = "Other"`, `isSdlcRelevant = false` (still returned and displayed).
- Handler in `src/index.ts` validates input via `validateDateFilter(input)`; shell passes `{filter: wireFilter}`, so date-from/workspace filtering applies.

#### Current `SDLC_SERVER_MAP` (25 entries)

| Key | Label | Category |
|---|---|---|
| `github` | GitHub | Source Control |
| `atlassian` | Atlassian (Jira/Confluence) | Project Management |
| `jira` | Jira | Project Management |
| `azure` | Azure | Cloud |
| `linear` | Linear | Project Management |
| `slack` | Slack | Communication |
| `sentry` | Sentry | Error Tracking |
| `datadog` | Datadog | Monitoring |
| `playwright` | Playwright | Testing |
| `docker` | Docker | Containers |
| `kubernetes` | Kubernetes | Containers |
| `postgres` | PostgreSQL | Database |
| `supabase` | Supabase | Backend |
| `vercel` | Vercel | Deployment |
| `figma` | Figma | Design |
| `notion` | Notion | Documentation |
| `circleci` | CircleCI | CI/CD |
| `terraform` | Terraform | Infrastructure |
| `context7` | Context7 | Documentation |
| `browse` | Browse | Browser |
| `blink` | Blink | Project Management |
| `mobbin` | Mobbin | Design |
| `crawl4ai` | Crawl4AI | Web |
| `rea` | REA | Reverse Engineering |
| `whatsapp` | WhatsApp | Communication |

No `isSdlcRelevant` badge, relevance filter, or SDLC-relevance count is shown in the tab.

### Repository Scan

Backend (`CoachService.getSdlcRepoScan()` — input ignored; handler takes no args):
- Collects unique absolute workspace roots in a `Map` (insertion order):
  1. For each synced session with a non-empty `workspaceRootPath` (OpenCode session `directory`), first occurrence per root creates `{ workspaceId: session.workspaceId, workspaceName: session.workspaceName, rootPath }`; root must exist and be a directory.
  2. Then each `configuredWorkspaceRoots` from `CoachService` constructor options (empty in default plugin `new CoachService()`; tests inject them): `workspaceId = resolved path`, `workspaceName = path.basename(resolved)`; only existing directories; skipped if already present.
- Returns `{ repos: [...byRoot.values()].map(scanWorkspaceRepo) }`, no recency sorting and no slice limit.

`scanWorkspaceRepo({workspaceId, workspaceName, rootPath})`:
- `isGitRepo = fs.existsSync(root/.git)`; if true, reads `root/.git/HEAD` and parses `^ref:\s*refs\/heads\/(.+)$` → `branch` (omitted for detached HEAD or read error); errors swallowed.
- `hasAgentsMd = fs.existsSync(root/AGENTS.md)`; `hasPackageJson = fs.existsSync(root/package.json)`.
- `languages`: checks in fixed order `package.json → "TypeScript/JavaScript"`, `tsconfig.json → "TypeScript"`, `pyproject.toml → "Python"`, `Cargo.toml → "Rust"`, `go.mod → "Go"`, `pom.xml → "Java"`; deduplicates via `Set` preserving order.

Client table rows:
- `workspace: repo.workspaceName || repo.rootPath || "—"`
- `branch: repo.branch || "—"`
- `git: repo.isGitRepo ? "yes" : "no"`
- `agents: repo.hasAgentsMd ? "yes" : "no"`
- `languages: (repo.languages ?? []).join(", ") || "—"`
- Row id `repo-${repo.workspaceId ?? i}-${i}`. Columns: Workspace (full), Branch (120), Git (70), AGENTS.md (90), Detected stack (180). Empty: **"No repository scan data available."**
- `hasPackageJson` and `rootPath` (except fallback) are not shown; no remote-host API data.

### SDLC Insights (when `d.insights` is truthy)

Rendered from `getInsights(filter)` (`InsightsAnalyzer`):

| Card | Value | Details |
|---|---|---|
| Spec-driven rate | `specDriven?.specDrivenRate != null ? formatPct(specDriven.specDrivenRate) : "Not reported"` | Analyzer returns a fraction 0–1 (`specDrivenCount / totalSessions` over sessions with ≥3 requests). Page passes it directly to `formatPct` without ×100 (e.g. 0.42 → "0.4%"); mocks using 42 render "42%". |
| Review ratio | `productionReview?.reviewRatio != null ? formatPct(reviewRatio) : "Not reported"` | Analyzer fraction `estimatedReviewedLoc / totalAiLoc`; same direct `formatPct` behavior. |
| Prompt maturity | `promptMaturity?.overallGrade \|\| "Not reported"` | Sub: `Score ${Math.round(score)}` only if `score != null`. Grade from A–F prompt rubric (`scoreToGrade`). |
| Migration readiness | `migrationReadiness?.readinessScore != null ? `${Math.round(readinessScore)}/100` : "Not reported"` | Readiness score 0–100. |
| Burnout risk | `sustainablePace?.burnoutRisk \|\| "Not reported"` | `"low" \| "medium" \| "high"` derived from human-typed pace alerts. |

Below the cards:
- Intent table if `Object.entries(insights.intentClassification?.distribution ?? {})` is non-empty: columns "Session intent" (`intent`, full) / "Sessions" (90, end), `count: asFiniteNumber(count)`. Empty message not reachable after non-empty check.
- Alert bullets: `insights.sustainablePace.alerts` (bulletList) when length > 0.
- No learning-velocity card/table, no weekly trends, no unstructured examples, no migration feature details.
- Because `CoachService.getLevelUpData` always includes `insights`, the section normally renders even with empty/zero values; if payload omits `insights`, section is omitted entirely.

## Interactions

### Page load

- **Trigger:** open Level Up with active tab `sdlc`; tab switch to Agentic SDLC; global filter change; refresh.
- **Behavior:** shell fetch sequence above; tab computes score/tables synchronously. No tab-local loading or error UI; page-level `Loading Level Up` / error view with **Retry**.
- **Degradations:** `getSdlcToolAnalysis` or `getSdlcRepoScan` rejection is swallowed to empty arrays (tables show empty messages); `getSdlcToolAnalysis` invalid filter error also swallowed by catch. `getLevelUpData` invalid filter rejects and errors the page.

### Filter change

- Range/workspace change clears page cache and refetches. `getLevelUpData` and `getSdlcToolAnalysis` receive `{ filter: { fromDate?, workspaceId? } }`; repository scan ignores filter entirely. `fromDate` is local-date string computed from `now - (days - 1) * 86_400_000`.

### No other interactions

- No recommendations, row clicks, expand/collapse, open-external, copy, or settings.

## API and Data Dependencies

| RPC / method | Trigger | Input | Return (used fields) | Notes |
|---|---|---|---|---|
| `getLevelUpData` → `CoachService.getLevelUpData(filter)` | Level Up fetch | validated filter (nested/flat) | `stats.totalSessions`, `workTypes: Record<string, number>`, `workflowOptimization: { clusters[], totalRepetitions, estimatedTimeSavedMins }`, `insights` | Local analyzer; `workTypes` counted over `filterRequests(f)` by parser-assigned `request.workType`. |
| `getSdlcToolAnalysis` → `CoachService.getSdlcToolAnalysis(filter)` | Level Up fetch | validated filter | `{ mcpServers: [{ id, label, category, toolCalls, isSdlcRelevant }] }` | Local request `toolsUsed`; no network. |
| `getSdlcRepoScan` (handler ignores input) → `CoachService.getSdlcRepoScan()` | Level Up fetch | `{}` | `{ repos: [{ workspaceId, workspaceName, rootPath, isGitRepo, branch?, hasAgentsMd, hasPackageJson, languages[] }] }` | Read-only filesystem checks in existing workspace roots. |
| `getCapabilities` | Shell | `{}` | `{ host: "opencode", llm }` | Not used by SDLC; Level Up not gated. |
| `WorkflowAnalyzer.getWorkflowOptimization` (indirect) | via `getLevelUpData` | filter | clusters | Supplies both workflow table and score cluster bonus. |
| `InsightsAnalyzer.getInsights` (indirect) | via `getLevelUpData` | filter | specDriven, productionReview, promptMaturity, migrationReadiness, sustainablePace, intentClassification | Local heuristics only. |

## Business Rules and Edge Cases

- **Score max 70:** code review 15 + test 15 + docs 10 + config 10 + diversity 10 + clusters 10. There is no MCP bonus, no agentic-workflow/CI/CD/context-file bonus, and no zero-sessions "No data" label.
- **Work-type counts are request counts**, not session counts (unlike upstream first-message session classification). `other` contributes to `totalTurns`, `usedTypes`, and the diversity bonus/table.
- **No MCP relevance filtering:** unknown IDs and `isSdlcRelevant:false` entries are returned/rendered; `SDLC_SERVER_MAP` has 25 keys and lacks several upstream keys; underscore IDs truncate at first underscore, so `azure_devops`-style buckets become `azure`, and an `azure_mcp` key would be unreachable.
- **Date filter:** goes through `validateDateFilter`; invalid real calendar dates throw. `getSdlcToolAnalysis` filtering applies only through `filterRequests`; repo scan ignores it.
- **Repo scan edge cases:** `.git` may be a file in worktrees/submodules (still `existsSync` true, then `.git/HEAD` read fails → branch undefined); missing roots skipped; duplicate roots deduped by exact path key (`session.workspaceRootPath` vs resolved configured roots may differ if non-normalized); no `.github`, remote, recency, or file-content reading.
- **Formatting:** `formatNum` K/M/B for non-negative ≥1e3, else rounded integer; negatives rounded string; non-finite "0"; `formatPct` non-finite "—". `estimatedTimeSavedMins` rounded to integer minutes; summary uses `formatNum(totalRepetitions)`.
- **Empty states:** no work types → notice + score 0 ("Needs Improvement") + 0 classified turns + empty work-type table, workflow/MCP/repo empty messages; insights still renders if present. No SDLC MCP servers / repos → empty table messages.
- **Insights rate units:** `formatPct` is applied to fractions for spec-driven/review rates, under-reporting by 100× vs mock values; preserve exact current behavior unless fixing as a bug.
- **Privacy/accessibility:** local read-only analysis (existence checks + `.git/HEAD` only); no network/LLM. Content is static text/tables/chart/cards with textual percentages and progress labels; no chart alt-text beyond labels/table fallback.

## Current Limitations / Deferred (Upstream-Only)

Not in the current OpenCode plugin; do not implement as current:
- Upstream 0–110 score with SDLC MCP count bonus (+15/+10), agentic workflow (+15), CI/CD workflows (+10), context configs (+10); "No data" label.
- Upstream MCP map (30 keys incl. `azure-devops`, `azuredevops`, `azure_mcp`, `mysql`, `netlify`, `confluence`, `grafana`, `pagerduty`, `snyk`, `sonarqube`, `jenkins`, `pulumi`, `mslearnmcp`), SDLC-relevant-only rendering, "no SDLC MCP servers" empty copy.
- Upstream five overview cards (Total Sessions, MCP Servers [relevant count], Agentic Workflows, CI/CD Workflows, Context Configs), 8 work-type phase cards with color bars, percentage relative to `classifiedTotal` of up to 100 first-message sessions, classification from `firstMessage` rather than every request.
- Upstream repository scan with workspace resolution (`workspace.json`/`workspace.yaml`/`package.json`), `.github/agents`, `.github` setup/instruction/context files, `.github/workflows`, `.github/aw`, `.git/config` remote, recency ordering, agentic-first reorder, top-20 slice, remote-host configuration sidebar cards.
- Recommendations engine (Add AI Reviews, More AI Testing, Add SDLC MCP Servers, Enable Agentic Workflows, Add Context Files, Add CI/CD Workflows, Well-integrated SDLC / Start using AI, sliced to 5).
- `getSdlcGitHubData` RPC and remote-host auth/REST integration (present only as unused upstream types in `src/core/types/rpc-types.ts`; not registered in `src/rpc.ts`, no UI caller).
- Level Up experiment/OFF badge, tab badge count of relevant MCP servers, LLM navigation gate.

## Recreation Checklist

1. Add `sdlcTab` branch to `renderLevelUpPage` under tab id `sdlc` with label "Agentic SDLC"; ensure shell `fetchPage("level-up")` merges `getSdlcToolAnalysis` and `getSdlcRepoScan` with catch fallbacks.
2. Implement `workTypeEntries` normalization (array/record, positive counts only) and the exact 0–70 score formula, labels, thresholds, and tones.
3. Render the five stat cards, optional entry notice, work-type bar chart + sorted table with `formatPct` share, workflows summary + top-10 cluster table, all-MCP-server table, repo scan table, and conditional insights cards/intent table/alerts.
4. Server: implement `getLevelUpData.workTypes` counting `request.workType` across filtered requests; expose `getSdlcToolAnalysis` (validate filter, `mcp_` prefix/first-underscore split, 25-key `SDLC_SERVER_MAP`, sort calls desc) and `getSdlcRepoScan` (workspace root collection + `scanWorkspaceRepo` markers/HEAD parsing).
5. Register RPC handlers `getSdlcToolAnalysis` (validate filter) and `getSdlcRepoScan` (ignores input) in `src/index.ts` and declare them in `src/rpc.ts`.
6. Verify: `tests/gui-pages.test.mjs` (chart labels/values sorted from mock `workTypes`, GitHub/Playwright, "TypeScript, Rust", "Prompt maturity", score tab render); `tests/coach-service.test.ts` (`workTypes: { docs: 1, other: 1 }`); `tests/extensions.test.ts` (repo scan returns configured root with git/branch/AGENTS.md/package.json; MCP array exists).
