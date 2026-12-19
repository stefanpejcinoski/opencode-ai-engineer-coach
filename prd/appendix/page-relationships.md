# Appendix — Page Relationships and Navigation Map

> Scope: all dashboard pages, overlays/drawers, sidebar navigation, external host surfaces (chat, LM tools, commands, canvas), and the state/data they share.
> Source: `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/nav-hint.ts`, `src/webview/page-*.ts`, `src/webview/context-composition-view.ts`, `src/webview/panel-sidebar.ts`, `src/extension.ts`, `package.json`.
> Generated: 2026-12-19

---

## 1. Host-Level Entry Points and Landing Behavior

| Entry point | Behavior | Destination |
|---|---|---|
| Command `aiEngineerCoach.open` ("AI Engineer Coach: Open Dashboard") | Creates or reveals the dashboard panel (`DashboardPanel.createOrShow`); reviews pending local rule approvals first if any; loads data | Dashboard panel, `dashboard` route (or page named by address) |
| Command `aiEngineerCoach.reload` ("Reload Data") | Same as open, plus `forceReload=true`: reveals existing panel and reloads (clears parse/catalog/panel caches), or creates it | Dashboard panel, loading screen then current route |
| Activity-bar sidebar view `aiEngineerCoach.welcome` ("Dashboard", webview view) | Shows detected harnesses, last sync time, build stamp; buttons: **Explore AI Insights** (`open`), **Sync Sessions** (`reload`), **What's new** (`showReleaseNotes`) | Opens/reveals dashboard panel |
| Activity-bar icon (view container `aiEngineerCoach`) | Reveals the sidebar webview view | Sidebar view |
| Command `aiEngineerCoach.exportSummary` ("Export Summary") | Parses logs and exports Markdown + JSON summary via folder picker (no dashboard required) | Export files |
| Command `aiEngineerCoach.reviewLocalRules` ("Review Local Rule Approvals") | Approves pending local rule/metric files or, when none pending, revokes approved files | Modal/QuickPick |
| Command `aiEngineerCoach.showReleaseNotes` ("What's New") | Opens the bundled dated changelog webview | What's New panel |
| Command `aiEngineerCoach.showOutput` (not in `contributes.commands`; registered in `activate`) | Reveals the "AI Engineer Coach" output channel | Output channel |
| `@aicoach` chat participant (`aiEngineerCoach.aicoach`) | Streams coaching answer using 13 LM tools; requires dashboard data to be loaded once in the panel/sidebar | VS Code Chat panel |
| Copilot app canvas `dashboard` (`.apm/extensions/ai-engineer-coach/`) | Opens loopback dashboard; on fresh/unbuilt clone shows setup card; input `{ page?: "dashboard" \| "curiosity" }` sets initial page | Canvas panel |
| Webview address/query on startup | `app.ts:startPage()`: `?page=curiosity` → `curiosity`; address hash matching `^#view=(day\|week\|range\|families)` → `timeline`; otherwise `dashboard` | `dashboard` / `timeline` / `curiosity` |

---

## 2. Sidebar Navigation Structure (`dashboard-shell.ts`)

The dashboard shell is a two-column layout: `<nav id="sidebar">` (grouped navigation links + global filters) and `<main id="content">`.

| Group | Item (label) | Route key | Badge id and source | Visibility / gating |
|---|---|---|---|---|
| **Observe** | Dashboard | `dashboard` | — | Default active |
| | Timeline | `timeline` | `badge-sessions` ← `getStats.totalSessions` | Always |
| | Coding Moments | `image-gallery` | — | Always |
| **Measure** | Output | `output` | `badge-output` ← `getCodeProduction.summary.totalAiLoc` (formatted K/M) | Always |
| | Burndown | `burndown` | — | Only rendered when `FF_TOKEN_REPORTING_ENABLED` is true (`false` in snapshot; nav item removed by `app.ts` when false) |
| | Patterns | `patterns` | — | Always |
| | Curiosity | `curiosity` | — | Always (also opens with `?page=curiosity`) |
| **GitHub App** | Productivity | `github-app` | `badge-github-app` ← `metrics.delivery.totalProjectSessions` when snapshot status `ready` | Group header + items hidden unless snapshot status ≠ `absent`; if page open when it becomes hidden, navigates to `dashboard` |
| | Issue credits | `github-app-issue-credits` | `badge-github-app-issue-credits` ← `metrics.issues.length` when `ready` | Same as above |
| **Improve** | Anti-Patterns | `anti-patterns` (also alias `rule-editor` renders same page) | `badge-antipatterns` ← `getAntiPatterns.patterns.length` | Always |
| | Skill Finder | `skills` | `badge-skills` ← updated by Skill Finder page (`updateNavBadge`: strong custom opportunities + catalog matches) | Class `llm-only`; rendered only if `includeSkillFinder`; navigating while `!llmAvailable()` redirects to `dashboard` |
| | Context Health | `config-health` | — | Always |
| **Level Up** | Level Up (tabs: Learning, Achievements, SDLC, Share) | `level-up` | per-tab counts inside page (`lu-badge-learning`, etc.) | Class `llm-only`; rendered only if `includeLevelUp`; navigating while `!llmAvailable()` redirects to `dashboard` |

**Removed/hidden in shell:** Burndown when token reporting flag off. **Routed but unreachable from the shipped shell:** `rule-playground` and `data-explorer`. Both are handled by the router in `app.ts`, but `dashboard-shell.ts` has no sidebar item for either and no shipped page links to either one (the E2E harness navigation adds links). The Data Explorer's "Open in Playground" button queries `[data-page="rule-playground"]`, which does not exist in the shipped shell, so that button is a no-op there. They can only be reached if a host/extension invokes `navigateTo(...)` or inserts a matching `data-page` element (or in the E2E harness).

### 2.1 Global Sidebar Filters

| Control | Options | State/model | Propagation |
|---|---|---|---|
| Workspace toggle | **Current** / **All** | Active button styled via `updateToggleState` | "Current" selects the workspace matching the VS Code workspace name (`matchedWorkspaceId`, case-insensitive substring match over `getWorkspaces`); "All" clears selection. Changing selection updates `currentFilter.workspaceId`, calls `renderPage(currentPage)` and `refreshNavBadges(currentFilter)` |
| Workspace combobox | Search input + list | `data-value` = workspace id (`""` = All Workspaces) | On focus/input renders list filtered by selected harness, then query; cap 100 items; without query shows optional **Recent** header and **All Workspaces** header; highlights match; Escape closes; outside click closes and restores label. Selection calls `setWsSelection` → updates filter, re-renders page, refreshes badges |
| Harness select | `"All Harnesses"` + harness names from `getHarnesses` | `currentFilter.harness` | On change sets filter, clears workspace if current workspace lacks that harness, re-renders page, refreshes badges |

Global filter object `currentFilter: DateFilter = {}` is held in webview memory (not persisted across panel reloads). It is passed to page renderers, which pass it to RPC calls. Pages may derive their own local filters (date range selectors, language filter, search) on top of it.

---

## 3. Page-to-Page Navigation Links

| From | Element | Mechanism / hint | To | Notes |
|---|---|---|---|---|
| Dashboard | Practice score card (`a.ap-score-card`) | `data-page="anti-patterns" data-nav-hint=<group>` | Anti-Patterns | Anti-Patterns page consumes hint and opens/scrolls to that practice group's `<details class="ap-group-details">` |
| Dashboard | "View All Anti-Patterns →" | `data-page="anti-patterns"` | Anti-Patterns | No hint |
| Dashboard | Skill Finder section links ("Open Full View →", "Open Skill Finder for full analysis →", "Explore details in Skill Finder →") | `data-page="skills"` | Skill Finder | LLM-only section (`llm-only`); `skills` page can also auto-run when hint is `auto-run`, though no current link sets that hint (cache from dashboard scan is used when present) |
| Dashboard | Skill Finder scan flow | RPC `triageSkills`, `discoverCatalog`, `triageCatalog`; writes shared `skillCache` | Skill Finder | Results cached in `skill-cache.ts` and reused by Skill Finder page |
| Timeline | Lane details link "Context Health › Prompt Cache ›" | `data-page="config-health" data-nav-hint="prompt-cache"` | Context Health → Prompt Cache tab | Context Health consumes hint to set active sub-tab |
| Timeline | Lane details link "Token Types ›" | `data-page="config-health" data-nav-hint="token-types"` | Context Health → Token Types tab | Rendered only when `FF_TOKEN_REPORTING_ENABLED` |
| Timeline | Internal lane detail links | In-page state updates | Parent session, fork source, first child, Families view (`view: 'families'`, selected family, `verdict: 'all'`, `familyMin: 2`, clears query), session lanes | These are in-page navigation, not route changes |
| Timeline | View state persistence | `vscode.setState({ timelineView })` + `history.replaceState` hash `#view=day&date=…`, `#view=week&date=…`, `#view=range&from=…&to=…`, `#view=families` | Timeline on reload / copied link | Leaving Timeline clears `#view=…` hash (`app.ts:navigateTo`); appended to the URL on change |
| Curiosity | "Curiosity checks" link | `data-page="anti-patterns" data-nav-hint="prompt-quality"` | Anti-Patterns → Prompt Quality group | Checks are native analysis checks in Prompt Quality |
| Curiosity | "Open in Timeline" on inspected session | `data-page="timeline" data-nav-hint=<session date>` | Timeline → Day view for that date | Timeline `applyNavHint` consumes date hint |
| Anti-Patterns | Occurrence panel "View example" | `data-page="timeline" data-nav-hint=<lastTs date>` | Timeline → Day view | Only when occurrence has aggregate evidence |
| Data Explorer | "Open in Playground" button | Clicks `[data-page="rule-playground"]` if present | Rule Playground (intended) | No such element exists in the shipped shell and Data Explorer itself is unlinked; the button is therefore a no-op in normal use (works in E2E harness only) |
| Timeline/Context Composition/Prompt Cache/Token Types | External guide link (GitHub docs optimize-ai-usage) | RPC `openExternal` with HTTPS URL | External browser | Validated HTTPS only |
| Share | Social buttons (X, LinkedIn, Reddit, Hacker News) | RPC `openExternal`; LinkedIn first copies image to clipboard | External sites | URLs built in `page-peers.ts` with encoded stat text / repo URL |
| GitHub App Issue Credits | Org avatar image | Direct `<img src="https://github.com/<owner>.png?size=…">` with `referrerpolicy=no-referrer` | GitHub avatars | CSP `img-src` allows `https://github.com https://avatars.githubusercontent.com`; falls back to initial letter on error |
| Timeline / Curiosity / Anti-Patterns / Context Health | Session drilldowns | In-page fetch via RPC (e.g., `getTimelineSessionText`, `getSessionDetail`) | Same page | Not route navigation |

### 3.1 Navigation Hint Protocol (`nav-hint.ts`)

`data-nav-hint` on any `[data-page]` link is captured by the global click handler (`setNavHint(hint)`), then consumed exactly once by the destination page render via `consumeNavHint()`. Supported hint consumers:

| Destination | Accepted hints | Effect |
|---|---|---|
| Anti-Patterns | practice group id (`prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`, `context-management`) | Opens and scrolls to that group's findings section |
| Timeline | ISO date `YYYY-MM-DD` | Selects Day view for that date (also `applyNavHint` handles `#view=`/view links via `firstLoadLink`) |
| Context Health | `config-quality`, `context-mgmt`, `prompt-cache`, `token-types` | Switches active sub-tab |
| Skill Finder | `auto-run` | Triggers analysis after 100 ms if no cached results |

Hints are in-memory only and do not survive page reloads.

---

## 4. Shared State and Persistence

| State | Where stored | Written by | Read by |
|---|---|---|---|
| Global filter (`workspaceId`, `harness`, `fromDate`, `toDate`) | Webview memory (`app.ts:currentFilter`) | Sidebar filters; page-local range/filters pass copies into RPCs | All pages via render signature |
| Workspace options / matched current workspace | Webview memory (`wsOptions`, `matchedWorkspaceId`) | `getWorkspaces` after data ready | Workspace filter combobox/toggle |
| Loading details drawer open | `vscode.setState({ loadingDetailsOpen })` | Loading screen "Show details" | Loading screen |
| Active page | Webview memory; resets to `startPage()` on reload | Navigation clicks | Router |
| Timeline view link | `vscode.setState({ timelineView })` + `location.hash` | Timeline navigation/date picker | Timeline first load, addressable link |
| Timeline "Show prompts and questions" toggle | `vscode.setState({ timelineShowText })` (key constant `SHOW_TEXT_KEY`) | Lane details toggle | Timeline |
| Level Up active tab | `vscode.setState({ activeLabTab })` | Tab clicks | `page-experiments.ts` |
| Level Up feature toggles | `vscode.setState({ experiments: { achievements, learning, sdlc, shareCard } })` (default true) | Experimental toggle UI (if reached) | `page-experiments.ts` |
| Learning state | `vscode.setState({ learningState })` | Quiz answers, focus/streak state | Learning page |
| Achievements unlock state | `vscode.setState({ achievementState })` | Achievement unlock computation/persistence | Achievements page |
| Model budgets (Burndown) | Webview state `modelBudgets` + host `globalState` key `modelBudgets` via `saveModelBudgets`/`loadModelBudgets` | Burndown page controls | Burndown page |
| Rule trust approvals | Extension `context.globalState` (via `rule-trust.ts` store) | Approve/revoke flows | Rule loader/trust gate |
| Sidebar stats (harnesses, savedAt) | Cache file via `saveSidebarStats`/`loadSidebarStats` | After each parse (`updateSidebarStats`) | Activity-bar sidebar webview |
| Panel/analyzer warm cache | In-memory `panelCache` + on-disk parse cache | `panel.ts` loadData; parse worker cache writes | Reopening panel in same session; next cold load |
| Skill analysis results | In-memory `skill-cache.ts` | Dashboard scan / Skill Finder Analyze | Dashboard & Skill Finder |
| Catalog feeds cache | Host `panel-catalog.ts` cache, cleared on force reload (`clearCatalogCache`) | Catalog discovery | Skill Finder / Dashboard |

---

## 5. Shared Data Coupling Between Pages

| Producer page / analyzer | Data exposed | Consumed by |
|---|---|---|
| `getStats` | session/request/workspace counts | Sidebar badge (Timeline sessions), Dashboard summary, Achievements, Share |
| `getCodeProduction` | summarise AI/user LoC, language/workspace/model/harness breakdowns, net output | Sidebar Output badge (`totalAiLoc`), Dashboard, Output, Achievements, Learning, Share, Chat tool `codeProduction` |
| `getDailyActivity` | daily requests/sessions/LoC/workspaces, harness/workspace breakdowns | Dashboard, Achievements, Share; chat tool `activity` |
| `getHarnessBreakdown` / `getWorkspaceBreakdown` | labels + counts | Dashboard donuts, Learning, Share |
| `getHourlyDistribution` | hour buckets | Patterns, Achievements, Sidebar? (no) |
| `getHeatmap` | 7×24 heatmap | Patterns; chat `patterns`? (patterns tool uses anti-patterns) |
| `getWorkLifeBalance` | streak, weekend/late-night ratios, distribution | Patterns, Achievements, Share, Chat `wellbeing` |
| `getAntiPatterns` | 4 practice-group score cards + findings + occurrences (including native Context Management findings, unscored) | Sidebar Anti-Patterns badge (`patterns.length`), Dashboard score cards, Anti-Patterns page, Share, Chat `patterns` |
| `getRuleEditor` / `getRulePreview` / rule RPCs | rules list, stats, sources, live test, coverage, generation | Anti-Patterns Rules tab, Rule Playground, Data Explorer |
| `getWorkflowOptimization` | repeated prompt/workflow clusters | Skill Finder (clusters), Dashboard Skill Finder preview, Learning?, Chat `workflows` |
| `discoverCatalog` / `triageCatalog` / `triageSkills` | community catalog + AI triage | Dashboard Skill Finder preview ↔ Skill Finder page (shared cache) |
| `getCuriosity` | inquiry/activity/sources/language/sequences/repeated wording | Curiosity page; native Prompt Quality findings are part of `getAntiPatterns` |
| `getTimelineData` + `getTimelineSessionText` | lanes, KPIs, callouts, families, per-lane text | Timeline page; `aiEngineerCoach_timeline` tool (masked/filtered version); Summary export autonomy section (counts only) |
| `getImageGallery` / `getSessionImages` | session image metadata + gallery | Coding Moments page |
| `getConfigHealth` | agentic readiness, context provision, workspace map, instruction review | Context Health Quality tab; Chat `contextHealth`; Summary export |
| `getContextManagement` + `getWorkspaceContextSessions` + `getContextRangeAvailability` + `getSessionTimeline` | utilization, composition, session timelines | Context Health Management tab |
| `getPromptCache` + `getPromptCacheSessions` | cache figures, causes, sessions | Context Health Prompt Cache tab; Chat `contextHealth` |
| `getTokenTypes` | token type figures per harness | Context Health Token Types tab |
| `getFlowState` | flow score, best hours, suggestions | Learning focus tips, Share, Achievements, Chat `flow` |
| `getInsights` | learning velocity, intent, prompt maturity, etc. | Chat `insights` tool; `page-insights.ts` exists but unrouted |
| `getGitHubAppMetrics` / `getGitHubAppIssueCredits` | snapshots for conditional nav + two pages | GitHub App Productivity / Issue credits pages, sidebar badges |
| `getSessions` / `getSessionDetail` | session list/detail | Multiple pages drill-downs (Timeline text on demand, Curiosity evidence, Skill Finder etc.), Chat `sessions`; Timeline session links |
| `getSdlcToolAnalysis` / `getSdlcRepoScan` / `getSdlcGitHubData` | MCP usage, repo scan, GitHub metrics | Level Up SDLC tab; `page-experiments.ts` tab badge uses count of SDLC-relevant MCP servers |
| `exportSummary` (host writes files) | Markdown + JSON summary | Share page "Export Summary", command `aiEngineerCoach.exportSummary` |
| Summary export / chat tools | Read same analyzers independently; no interactive cross-page refresh | Export files / chat answers |
| Rule approvals / reload | `DashboardPanel.current?.reload(true)` after approval or workspace-trust grant or rules changed | All pages re-render on reload; sidebar refresh |
| GitHub App presence | If snapshot becomes absent while on a GitHub App page → `navigateTo('dashboard')` | App shell navigation |

### 5.1 Data Coupling Within Level Up

- `page-experiments.ts` hosts tabs **Learning**, **Achievements**, **SDLC**, **Share** (in that display order; default Learning). Each tab renderer calls its own RPCs using the current global/host filter.
- Tab badges are populated by tab-specific code: `page-experiments.ts` calls `getSdlcToolAnalysis` to set `lu-badge-sdlc` count of `isSdlcRelevant` MCP servers; Learning/Achievements set their own badge elements; Share has no badge.
- Tabs can be disabled per `getExperiments()` state (defaults all true); disabled tab content shows an "off" panel (see page 16-19 docs for exact copy).

---

## 6. Main User Journeys (Cross-Page)

1. **First run → insight**: Open Dashboard → loading screen parses logs and warms analytics → Dashboard shows scores/activity → click a practice score card → Anti-Patterns opens that group → expand finding → "View example"/Timeline jump → Timeline day lane.
2. **Improve a rule**: Anti-Patterns → Rules tab → select rule → Edit Source → Test Rule with threshold sliders → Save (registers in memory for the current session; the file is not auto-trusted for future loads) → on next load `reviewLocalRules` trust prompt/QuickPick (approval by content hash; both personal and project layers) → reload dashboard → updated scores.
3. **Prototype DSL**: Rule Playground → pick scope/expression → Run/Evaluate → copy expression to Rule Editor; or Data Explorer → inspect field distribution → Open in Playground. (Both routes work when navigated to, but neither is linked from the shipped sidebar, so a recreation should either add navigation entries or treat them as developer/advanced surfaces.)
4. **Discover a skill**: Dashboard Skill Finder scan (LLM) → results shared via cache → Open Skill Finder → inspect custom opportunities/community catalog → Install skill file → badge updates.
5. **Diagnose context/cache**: Context Health → Context Quality readiness/treemap → Context Management session timeline → Timeline lane link "Context Health › Prompt Cache" → inspect cache breaks/causes → Token Types.
6. **Reflect on delegation**: Timeline Day/Week/Range/Families → inspect family verdicts/unattended work/waits → enable "Show prompts and questions" (scrubbed on-demand read) → export summary from Share (counts only for autonomy section).
7. **Ask the coach**: Open dashboard once to populate analyzer cache → `@aicoach` in chat → model calls LM tools (redacted JSON) → synthesized answer with follow-ups.
8. **Share progress**: Level Up → Achievements/Learning/SDLC → Share tab → stat card → Download PNG / Copy / open social share / Export Summary.

---

## 7. External and Non-Navigational Relationships

- **Chat / tools and pages share analyzers**: `panelCache.analyzerInstance` is passed to `registerTools` (`src/extension.ts`); if no analyzer is loaded yet, tool invocation returns "No data loaded yet. Open the AI Engineer Coach sidebar first to load your session data."
- **Canvas** renders the same `dashboard-shell.ts` shell and routes; capability `{ host: 'canvas', llm: false }` hides LLM-only nav items and shows page fallbacks; `?page=curiosity` is the only canvas input-driven start page in addition to default dashboard.
- **What's New and build info** are host surfaces not part of dashboard routing; sidebar footer shows build stamp and "What's new" link always.
- **Data refresh propagation**: only an explicit Reload, rule approval reload, or workspace-trust grant reload re-parses/re-analyzes; pages do not poll. Changing sidebar filters re-fetches page RPCs and badges but does not reparse logs.
