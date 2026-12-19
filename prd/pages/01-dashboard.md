# 01. Dashboard

> **Section:** Observe (default landing page)
> **Route key:** `dashboard`
> **Source files:** `src/webview/page-dashboard.ts`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/shared.ts`, `src/webview/render.ts`, `src/webview/skill-cache.ts`, `src/webview/capabilities.ts`, `src/core/analyzer-dashboard.ts`, `src/core/analyzer-patterns.ts`, `src/core/analyzer-production.ts`, `src/core/analyzer-workflows.ts`, `src/core/analyzer.ts`, `src/core/constants.ts`, `src/core/detectors/scoring.ts`, `src/webview/panel-rpc.ts`, `src/canvas/host.ts`
> **Host availability:** Both (VS Code panel and GitHub Copilot app canvas). Skill Finder is hidden when no language model is available (canvas always reports `llm: false`).

## Overview
The Dashboard is the landing page of AI Engineer Coach. It gives a single-screen summary of AI coding activity: an overall "vibe" score, tech-stack pills, headline counts (Requests, Sessions, AI LoC, Workspaces), an inline Skill Finder scan, practice-score cards for anti-pattern groups with week-over-week/month-over-month trends, a switchable Daily Activity bar chart, and two doughnut charts (top workspaces and requests by harness). It also owns the sidebar navigation and the sidebar badges that summarize counts for Timeline, Anti-Patterns, Output and Skill Finder.

The page has **no date-range selector of its own**. All data respects the global sidebar filters (Workspace and Harness) only, which are persisted in `currentFilter` (`workspaceId`, `harness`) and re-used by every page. On first load the user sees the animated loading screen until `dataReady`, then the Dashboard renders.

## Layout and Regions

```
+----------------------+---------------------------------------------------------------+
| Sidebar (always)     |  HERO                                                         |
|  Observe             |  [Score Ring] Fun label                                       |
|   Dashboard (active) |               "Dashboard vibes sampled across N dimensions"   |
|   Timeline [badge]   |  [Lang pill][Lang pill]...          Requests  Sessions        |
|   Coding Moments     |                                     AI LoC    Workspaces     |
|  Measure             |                                     [Harness tag]...          |
|   Output [badge]     |                                                               |
|   (Burndown) *flag*  |  [Info banner: Token Usage & Burndown temporarily hidden]     |
|   Patterns           |                                                               |
|   Curiosity          |  Anti-Patterns Summary              View All Anti-Patterns -> |
|  Improve             |  [Score Card][Score Card][Score Card][Score Card]             |
|   Anti-Patterns [b]  |  (4 cards from groupScores; docs claim 5 - see gaps)          |
|   Skill Finder [b]*  |                                                               |
|   Context Health     |  Skill Finder                       Open Full View ->          |
|   Level Up *         |  Description line                                             |
|                      |  [Scan for Skills]  OR  two-column results card               |
| Workspace filter     |                                                               |
|  [Current][All]      |  Daily Activity  [Requests X][Sessions X][LoC X][Workspaces X]|
|  [Search workspaces] |  +---------------------------------------------------------+  |
| Harness filter       |  | bar chart (stacked by harness except Workspaces)        |  |
|  [All Harnesses v]   |  +---------------------------------------------------------+  |
|                      |  +---------------------------+  +-------------------------+  |
|                      |  | Top Workspaces by Requests|  | Requests by Harness     |  |
|                      |  | doughnut (click = modal)  |  | doughnut                |  |
|                      |  +---------------------------+  +-------------------------+  |
+----------------------+---------------------------------------------------------------+
```

### Regions
1. **Global sidebar** (shared shell, `src/webview/dashboard-shell.ts`): navigation grouped Observe / Measure / Improve, workspace + harness filters, build-info footer.
2. **Hero**: overall score ring, fun score label, subtitle, tech-stack language pills, four headline stats, harness name tags.
3. **Feature-flag info banner**: shown only when `FF_TOKEN_REPORTING_ENABLED` is `false` (the committed default).
4. **Anti-Patterns Summary**: practice score grid with up to one card per `groupScores` entry.
5. **Skill Finder preview** (`.llm-only`): scan button or cached/loaded results in two columns.
6. **Daily Activity**: metric tabs + Chart.js bar chart (`#dailyChart`).
7. **Two donut charts**: `#wsChart` "Top Workspaces by Requests" (opens modal) and `#harnessChart` "Requests by Harness".
8. **Workspace chart modal** (`#wsChartModal`): enlarged doughnut with bottom legend, close button.

## Controls and Fields

### Global Sidebar (affects this page)
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Navigation links | Anchor `[data-page]` | `dashboard` active | `dashboard`, `timeline`, `image-gallery`, `output`, `(burndown when flag true)`, `patterns`, `curiosity`, `(github-app* hidden until ready)`, `anti-patterns`, `skills` (llm-only), `config-health`, `level-up` (llm-only) | Clicking calls `navigateTo(page)`; active class toggled. If `llm` unavailable, navigation to `skills` or `level-up` falls back to `dashboard`. If flag false, `burndown` links are not rendered (shell) and removed on load (`app.ts`), and `navigateTo('burndown')` normalizes to `dashboard`. |
| Workspace Current/All toggle | Segmented buttons `.ws-toggle-btn` | "All" active when no workspace filter | `current` / `all` | "Current" selects the workspace matched from `dataReady.currentWorkspace` (case-insensitive substring match against workspace name); if no match, "all" behavior clears selection. |
| Workspace combobox | Text input + listbox | empty | Filters by substring (case-insensitive); scoped to selected harness (`ws.harnesses` includes harness); max 100 rendered items, remainder message | Placeholder "Search workspaces...". First item "All Workspaces". Without a query: 5 most-recent workspaces under header "Recent", then remaining alphabetically under header "All Workspaces". With a query: matched substring highlighted with `<mark>`, no headers. Escape closes and blurs. Selection triggers page re-render + badge refresh. |
| Harness select | `<select>` | "All Harnesses" (`value=""`) | All harness names returned by `getHarnesses` (sorted) | Changing clears the workspace selection if that workspace has no sessions for the chosen harness; re-renders current page and refreshes badges. |
| Sidebar badges | `.nav-badge` spans (`aria-live="polite"`) | empty | Updated by `refreshNavBadges` on data ready and on filter change | `badge-sessions` = `getStats.totalSessions`; `badge-antipatterns` = `getAntiPatterns.patterns.length`; `badge-output` = `getCodeProduction.summary.totalAiLoc` formatted (`>=1M` → `x.xM`; `>=10K` → `xK`; `>=1K` → `x.xK`; else raw). `setBadge` formats any number > 9999 as `x.xk`. `badge-skills` is updated only by the Skill Finder page (`strong.length + catalogMatches.length` after load, or last triaged + catalog items). `badge-burndown` exists in markup when flag true but is never populated by `refreshNavBadges`. |

### Hero
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Overall score ring | SVG `ScoreRing` size 64 | computed | 0–100 rounded average of `groupScores[].score`; `0` when no scores | Ring color from shared `scoreColor`: ≥80 green `#3fb950`, ≥60 yellow `#d29922`, ≥40 orange `#da7756`, else red `#f85149`. |
| Fun score label | Text `.dash-identity-label` | computed | `>=90` "Merge Wizard"; `>=75` "Ship Goblin Deluxe"; `>=60` "Vibe Refactor Gremlin"; `>=40` "Rubber Duck Ringleader"; else "Stack Trace Survivor" | Decorative identity copy above the score. |
| Identity subtitle | Text `.dash-identity-sub` | — | `scores.length > 0` → "Dashboard vibes sampled across N dimensions"; else "Calibrating the dashboard vibes..." | — |
| Tech-stack pills | Pill span `.dash-lang-pill` | hidden if none | Up to 8 languages by AI LoC | Built from `getCodeProduction.byLanguage` (`aiLoc > 0`), alias-normalized (`py`, `python3`, `pyw`, `pyi`, `pyx` → `python`), excluding `unknown`, `other`, `text`, `plaintext`, `markdown`; sorted descending; labels use display map (Python, TypeScript, JavaScript, Shell, C#, C++, Plain Text), otherwise capitalized (all-caps if <4 chars). Hover title: `"{display}: {formatNum(loc)} AI LoC"`. |
| Request stat | `.dash-stat` | — | Value = sum of `getDailyActivity.values`; label "Requests" | Formatted with `formatNum`. |
| Sessions stat | `.dash-stat` | — | Value = sum of `getDailyActivity.sessions`; label "Sessions" | Sum of daily distinct-session counts (may exceed `getStats.totalSessions` when a session spans days). |
| AI LoC stat | `.dash-stat` | — | Value = sum of `getDailyActivity.loc`; label "AI LoC" | Per-request LoC = exact edit added lines when edit telemetry exists, else sum of AI code-block `loc`. |
| Workspaces stat | `.dash-stat` | — | Value = `getStats.totalWorkspaces`; label "Workspaces" | Not formatted (raw number). |
| Harness tags | `.dash-harness-tag` | hidden if none | One per `getHarnessBreakdown.labels` | Border/text color from `harnessColor(name, index)`: Local Agent `#007ACC`, Local Agent (Insiders) `#24bfa5`, Xcode `#147EFB`, GitHub Copilot CLI `#6e40c9`, GitHub Copilot App `#8957e5`, Claude `#d97706`, Codex `#10b981`, OpenCode `#8b5cf6`, else palette by index. |

### Feature-flag banner
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Info banner `.dash-info-banner` | Static text block | Visible when `!FF_TOKEN_REPORTING_ENABLED` | — | Title: **Token Usage & Burndown temporarily hidden**. Body: "These features are disabled until we can verify that reported numbers align with GitHub's billing data. They will be re-enabled once validated." Icon `ℹ`. |

### Anti-Patterns Summary (available only when `groupScores.length > 0`)
| Control | Visibility | Behavior |
|---|---|---|
| "View All Anti-Patterns →" | When section shown | Link `data-page="anti-patterns"` with no hint; navigates to Anti-Patterns page. |
| Practice score card (`.ap-score-card`) | One per `groupScores` entry | Anchor `data-page="anti-patterns"` with `data-nav-hint="{group}"`; navigation opens/closes Anti-Patterns and expands + scrolls to that group section (`page-antipatterns.ts` consumes hint). |

Card contents (per group score):
- **Score ring** size 56, score 0–100, color via `scoreColor`.
- **Group name** from `PRACTICE_GROUPS[group]`: `prompt-quality` → Prompt Quality, `session-hygiene` → Session Hygiene, `code-review` → Code Review, `tool-mastery` → Tool Mastery, `context-management` → Context Management.
- **Score label** (dashboard variant of `scoreLabel`): ≥80 "Excellent", ≥60 "Good", ≥40 "Needs Work", else "Critical" (colored with score color).
- **Trend badges** `PctBadge` for WoW and MoM: `0` → "WoW 0%" / "MoM 0%" (class `trend-stable`); positive → `+N% WoW` (class `trend-improving`); negative → `-N% WoW` (class `trend-worsening`). Values are integer percentages.
- **Incomplete tip** (shown when `failedRules` non-empty): text "Incomplete: 1 rule not evaluated (Rule Name)" or "Incomplete: N rules not evaluated (A, B)"; hover title lists `"ruleName: error"` per failed rule.
- **Insight line**: if `improvements.length > 0` show first two improvement strings; else if `topIssue` show it; else if `patternCount === 0 && failedRules.length > 0` show nothing; else if `patternCount > 0` show `"{N} finding(s)"`; else "No issues detected".

### Skill Finder preview (`.llm-only`; hidden when root has `llm-unavailable`)
| Control | Visibility | Behavior |
|---|---|---|
| "Open Full View →" | Always in section | Link `data-page="skills"`; navigates to Skill Finder page. |
| "Scan for Skills" (`#dashScanBtn`, `.dash-scan-btn`) | When no cached result for current workspace/harness filter | Runs scan flow described in Interactions. |
| Retry Scan (`#dashScanBtn`) | In Community Matches column when catalog error occurred | Re-runs `loadDashSkills` with the same filter. |
| "Open Skill Finder for full analysis →" / "Explore details in Skill Finder →" | In results card | Navigate to `skills` page; cached results are shared via `skill-cache` (keyed by `workspaceId|harness`, valid 10 minutes), so the Skill Finder page can show the same results. |

### Daily Activity
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Metric tabs `#activityTabs` | Buttons `.dash-tab` | `requests` (module-level, survives re-renders/filter changes) | `requests`, `sessions`, `loc`, `workspaces` | Each button shows label + `formatNum` total: Requests (sum of daily values), Sessions (sum of daily sessions), LoC (sum of daily loc), Workspaces (`getStats.totalWorkspaces` — note the tab total is the distinct workspace count, not the sum of daily active workspaces). Clicking a different tab updates active class and re-creates `#dailyChart`; clicking current tab is a no-op. |

### Charts
| Chart / Control | Type | Behavior |
|---|---|---|
| `#dailyChart` (height 160) | Bar chart | For `workspaces`: one non-stacked dataset "Active Workspaces" from `daily.workspaces`, blue `#58a6ff` fill with `B3` alpha; no legend; y-axis title "Workspaces"; x-axis ticks max 15. For `requests`/`sessions`/`loc`: one stacked dataset per `daily.byHarness[]` harness (`harnessColor` border, same color + `B3` fill), legend top only when >1 dataset, tooltip mode `index`, y-axis beginAtZero, stacked, title "Requests" / "Sessions" / "Lines of Code". |
| `#wsChart` (height 140, title "Top Workspaces by Requests") | Doughnut | Labels/values from `getWorkspaceBreakdown` (top 20 workspaces by request count, descending); palette colors; legend right. Wrap is clickable (cursor pointer). |
| Workspace chart modal `#wsChartModal` | Overlay modal | Opens on clicking `#wsChart` wrap: enlarged doughnut `#wsChartFull` (height container 360 px, same data, legend bottom, labels font size 12, padding 8, box width 14). Header repeats title + close `×` (`title="Close"`). Closes on close button or clicking the overlay backdrop (not on chart click); destroys full chart on close. No Escape-key handler. |
| `#harnessChart` (height 140, title "Requests by Harness") | Doughnut | `getHarnessBreakdown`: labels sorted by session count descending; values are request counts; colors via `harnessColor`; legend right. Not clickable. |

## Data Displayed

### Headline stats
- **Requests**: count of requests (with timestamp in range, matching workspace/harness filter) per day, summed from `getDailyActivity.values`.
- **Sessions**: distinct session IDs active per day, summed from `getDailyActivity.sessions`.
- **AI LoC**: sum of `requestLoc` per day = exact edit-added lines when `editLocIndex` has the request, otherwise sum of `aiCode[].loc`.
- **Workspaces**: distinct `workspaceName` across sessions matching the filter (`getStats.totalWorkspaces`).

### Practice scores (server `getAntiPatterns` → `groupScores`)
- Server builds one `GroupScore` for each of `['prompt-quality', 'session-hygiene', 'code-review', 'tool-mastery']`. **`context-management` is part of `PRACTICE_GROUPS` and docs list five cards, but the analyzer's `allGroups` array contains only four groups, so only four cards render (confirmed by `tests/e2e/dashboard.spec.ts` expecting 4).**
- **Score formula**: `penalty = Σ SEVERITY_PENALTIES[pattern.severity]` for patterns in the group (`high=12`, `medium=7`, `low=3`); `maxDetectors = evaluated active detectors in group` (active detectors minus failed rules; fallback 8); `maxPenalty = maxDetectors * 12`; `score = max(0, round(100 * (1 - penalty / maxPenalty)))`.
- **WoW %**: from `weeklyScores.series` for the group; if ≥2 weekly scores, `round((last - prev) / prev * 100)` when `prev > 0`, else 0.
- **MoM %**: if weekly series has ≥5 entries, average of last 4 weekly scores vs average of the 4 before those; `round((avgRecent - avgPrev) / avgPrev * 100)` when `avgPrev > 0`.
- **Improvements**: generated server-side: `Score improved N% this week.` when `wowPct > 5`; `Score up N% compared to last month.` when `momPct > 5`; `All checks passing -- no anti-patterns detected.` when group has no patterns and no failed rules.
- **topIssue**: `suggestion` of the group's first pattern (patterns sorted by group order then occurrences descending).
- **failedRules**: rules in that group that could not be evaluated (`ruleId`, `ruleName`, `group`, `error`).
- Patterns are enriched by `Analyzer.getAntiPatterns` with curiosity-contributed patterns, config-health context anti-patterns and context-management anti-patterns after the group scores are built, so those extra patterns count toward the Anti-Patterns badge (`patterns.length`) but do not alter `groupScores`.

### Skill Finder preview results
- **Custom Opportunities** column: up to 2 `strong` triaged clusters (title = `suggestedSkillName || label`; subtitle = `"{occurrences} repetitions / {sessions} sessions"` from the matching cluster, or first 80 chars of `reason` if cluster missing). If more than 2 strong: "+N more" line. If none: "None detected".
- **Community Matches** column: up to 2 catalog items (title = item title; subtitle = first 80 chars of description, else `kind`). If more: "+N more". If none and no error: "None matched". If catalog error: "Catalog error: {message}" + "Retry Scan" button.
- If neither custom, catalog nor error: message "No skill opportunities found. Your prompts may already be well-served or too diverse." with link "Open Skill Finder for full analysis →".
- Loading text states: "Scanning prompt history...", then "AI triage in progress...", then "Matching community catalog...".
- Outer scan failure: "Scan failed. Try again later."

### Empty/error states on Dashboard
- Individual RPCs are loaded with `rpcAllSettled` fallbacks: stats zeros, empty daily arrays, empty breakdowns, empty anti-patterns, empty code production. A failed call silently leaves that region empty/zero; there is no per-region error message.
- No scores → Anti-Patterns Summary section is omitted entirely; hero shows "Calibrating the dashboard vibes..." and score ring 0.
- No daily data → charts render with empty labels/datasets; donuts render with empty data.
- Uncaught render/load error → error boundary card: "⚠️ Failed to render Dashboard", error message, hint `Try reloading the dashboard (Ctrl+Shift+P → "AI Engineer Coach: Reload Data")`.

## Interactions

### Page load
- **Trigger:** Webview receives `dataReady` and navigates to `dashboard` (or user clicks Dashboard nav).
- **Behavior:** App shows "Loading…" spinner in `#content`, destroys existing charts, then runs `renderDashboard(content, currentFilter)` which issues six RPCs in parallel via `rpcAllSettled`: `getStats`, `getDailyActivity`, `getWorkspaceBreakdown`, `getHarnessBreakdown`, `getAntiPatterns`, `getCodeProduction` (each with the flat current filter). On resolve it computes totals, merges language AI LoC, reads skill cache for the filter, renders markup, creates `#dailyChart`, `#wsChart`, `#harnessChart`, and wires range-independent interactions.
- **Success:** Hero, banner (if flag false), score cards, Skill Finder entry point, charts render. Sidebar badges are refreshed separately from `onDataReady` and after filter changes.
- **Failure:** Failed individual RPCs fall back to empty defaults; a thrown render error is caught by `withErrorBoundary` and replaced by the error-boundary card.

### Scan for Skills
- **Trigger:** Click "Scan for Skills" (or "Retry Scan" after catalog error).
- **Behavior:** Replaces `#dashSkillContent` with spinner + "Scanning prompt history..." and calls `getWorkflowOptimization(currentFilter)`.
  - If clusters exist: takes top 20 clusters, maps summary fields (`id, label, occurrences, sessions, cancelRate, avgCorrectionTurns, workspaces, examples` first 5), sets status "AI triage in progress...", then in parallel calls `triageSkills({clusters: topClusters})` (errors swallowed to null) and `discoverCatalog({})`.
  - If triage returns, keeps only `verdict === 'strong'`.
  - If catalog returns items: status "Matching community catalog...", calls `triageCatalog({items, clusters: topClusters mapped to {label, occurrences, workspaces, examples first 3}})`; result items become community matches. If catalog returns no items → catalog error "Community catalog returned no items. Please try again."
  - If a catalog call fails → catalog error message (or "Failed to load catalog" / "AI catalog triage failed").
  - If there are no clusters, triage/catalog calls are skipped.
  - On completion: if catalog error, `clearSkillCache(filter)`; otherwise `setSkillCache(...)` for the filter. Renders results and re-binds scan/retry handler.
  - Stale-result guard: if `#dashSkillContent` was replaced while awaiting (page re-render), results are discarded.
- **Success:** Two-column results card or "No skill opportunities found..." message; cache shared with Skill Finder page for 10 minutes.
- **Failure:** Catalog error shows inline "Catalog error: ..." with Retry; outer failure (e.g. `getWorkflowOptimization` rejects) shows "Scan failed. Try again later." A failed `triageSkills` alone is silent (custom column shows "None detected").

### Switch Daily Activity metric
- **Trigger:** Click a metric tab.
- **Behavior:** Updates module-level `activeMetric`, toggles active class, destroys `#dailyChart` and re-creates it with the selected dataset(s).
- **Success:** Chart switches between Requests/Sessions/LoC (stacked by harness) and Workspaces (single non-stacked series).
- **Failure:** No network call; no failure path. If canvas missing, `createChart` logs a warning and returns null.

### Open workspace chart modal
- **Trigger:** Click anywhere on `#wsChart` chart area.
- **Behavior:** Adds `chart-modal-open` class to `#wsChartModal`, destroys previous `#wsChartFull`, creates enlarged doughnut with bottom legend.
- **Success:** Modal visible; close button or backdrop click closes and destroys the chart.
- **Failure:** None evidenced; Escape does not close.

### Navigate to drilldowns
- **Trigger:** Click "View All Anti-Patterns →" or a practice score card or "Open Full View →".
- **Behavior:** Global `[data-page]` click handler; card sets nav hint to the group key.
- **Success:** Anti-Patterns page opens with that group expanded and scrolled into view; Skill Finder page opens (or redirects to Dashboard if LLM unavailable).
- **Failure:** If LLM becomes unavailable, navigation to `skills` is redirected to Dashboard.

### Change Workspace or Harness filter
- **Trigger:** Select workspace or harness in sidebar.
- **Behavior:** Updates `currentFilter`, re-renders the current page with loading spinner and full RPC reload, refreshes badges. Skill Finder cache is re-keyed by filter and old cached results only show for matching filter.
- **Success:** All dashboard data reflects the new filter; `activeMetric` and `skillCache` survive.
- **Failure:** Same per-RPC fallbacks as page load.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getStats` → `DashboardAnalyzer.getStats` | Page load, badge refresh, dataReady | `DateFilter` (`workspaceId`, `harness`; date keys accepted) | `{ totalSessions, totalWorkspaces, totalRequests }` | TotalSessions = filtered sessions length (session keyed on lastMessageDate/creationDate); totalWorkspaces = distinct workspaceName; totalRequests = sum of session requestCount (not displayed on Dashboard hero). Cached when no filter. |
| `getDailyActivity` → `DashboardAnalyzer.getDailyActivity` | Page load | `DateFilter` | `DailyActivity { labels, values, loc, sessions, workspaces, byHarness[{harness, requests, sessions, loc}] }` | Per-request timestamps required and date-filtered; labels sorted ascending; harnesses sorted alphabetically. Cached when no filter. |
| `getWorkspaceBreakdown` → `DashboardAnalyzer.getWorkspaceBreakdown` | Page load | `DateFilter` | `{ labels: string[], values: number[] }` | Top 20 workspaces by request count descending. Cached when no filter. |
| `getHarnessBreakdown` → `DashboardAnalyzer.getHarnessBreakdown` | Page load | `DateFilter` | `{ labels, sessions, requests }` | Sorted by session count descending; Dashboard uses `labels` and `requests`. |
| `getAntiPatterns` → `Analyzer.getAntiPatterns` / `PatternsAnalyzer.getAntiPatterns` | Page load, badge refresh | `DateFilter` | `AntiPatternData` (Dashboard uses `groupScores`, `patterns.length`) | Includes curiosity/config-health/context-management extra patterns and `failedRules`; cached for no-filter warm-up results. When harness filter is set to a non-`Local Agent*` harness other than `Xcode`, IDE-context detectors are skipped. |
| `getCodeProduction` → `ProductionAnalyzer.getCodeProduction` | Page load, badge refresh | `DateFilter` | `CodeProductionData` (`summary.totalAiLoc`, `byLanguage`) | Dashboard uses `byLanguage` and `summary.totalAiLoc`. |
| `getWorkflowOptimization` → `WorkflowAnalyzer.getWorkflowOptimization` | Skill scan | `DateFilter` | `WorkflowOptimizationData { clusters[], totalRepetitions, estimatedTimeSavedMins, topWorkspaces }` | Clusters prompts ≥15 chars, non-noise, ≥2 tokens, fingerprint of sorted first 4 tokens, ≥3 occurrences, max 200 clusters. Uses filtered sessions (by last activity). |
| `triageSkills` (extension method) | Skill scan (when clusters exist) | `{ clusters: [...top 20 summaries] }` | `{ triaged: TriagedCluster[] }` | LLM call via Copilot Auto model; returns `verdict: 'strong'|'maybe'|'skip'`, `reason`, `suggestedSkillName`. In canvas host: returns graceful error (agent-only). |
| `discoverCatalog` (extension method) | Skill scan (when clusters exist) | `{}` | `{ items: CatalogItem[], totalScanned }` | Fetches `https://awesome-copilot.github.com/data/{skills,agents,instructions}.json` (5 MB cap per feed, redirects rejected). Agent-only in canvas host. |
| `triageCatalog` (extension method) | Skill scan (catalog items exist) | `{ items, clusters: [...top 20 mapped] }` | `{ items: CatalogItem[] }` | LLM picks up to 5 catalog matches; agent-only in canvas host. |
| `getWorkspaces` / `getHarnesses` | `dataReady` (app) | none | workspace list / harness list | Populates sidebar filters. |
| `getCapabilities` | `dataReady` (app) | none | `{ host: 'vscode'|'canvas', llm: boolean }` | Controls `.llm-only` visibility; canvas returns `{host:'canvas', llm:false}`. |

Feature flags: `FF_TOKEN_REPORTING_ENABLED = false` (`src/core/constants.ts`) controls the info banner and Burndown nav rendering. No other dashboard feature flag.

## Page Relationships
- **From:** Default landing page after load; `startPage()` returns `dashboard` unless `?page=curiosity` or a timeline hash link is present. Also the fallback destination when `burndown` is requested with the token flag off, when GitHub App pages are unavailable, or when `skills`/`level-up` is requested without LLM.
- **To:**
  - `anti-patterns` (links, score cards with group nav hint).
  - `skills` (Open Full View / Explore details) — shares cache `skill-cache` keyed by workspace/harness with 10-minute TTL; Skill Finder page renders cached scan results.
  - `timeline`, `image-gallery`, `output`, `patterns`, `curiosity`, `config-health`, `level-up` via sidebar.
- **Data coupling:** Global `currentFilter` (workspace, harness) is shared with all pages and persisted while navigating. Sidebar badges on all pages are derived from `getStats`, `getAntiPatterns`, `getCodeProduction` with the same filter. `Skill Finder` page updates `badge-skills` and can reuse the dashboard's scan cache.

## Business Rules and Edge Cases
- **Date dimension:** The dashboard does not expose a date-range selector; data covers all time subject to workspace/harness filters. (Compare Output/Patterns/Coding Moments which have local range bars, and Timeline which has its own date picker.)
- **AI LoC definition:** exact edit telemetry (`editLocIndex`) supersedes code-block estimates for a request (diff against previous file version, counting added lines); otherwise sum of AI code block `loc`. Dashboard uses per-request `requestLoc`.
- **Score thresholds:** shared constants `SCORE_EXCELLENT=80`, `SCORE_GOOD=60`, `SCORE_FAIR=40`; dashboard labels differ from Anti-Patterns page labels ("Needs Work"/"Critical" vs "Fair"/"Needs Work"). Fun score label thresholds are separate (90/75/60/40).
- **Incomplete scores:** failed rules exclude their detector from the group's detector count for score denominator and produce the Incomplete tip; a card with zero patterns, zero improvements, and failed rules suppresses the "No issues detected" fallback.
- **Skill Finder LLM gating:** Section and Skill Finder nav are `.llm-only`; hidden via `.llm-unavailable .llm-only { display:none !important }`. Default capabilities are `{host:'vscode', llm:true}` until `getCapabilities` resolves or fails (failure keeps full profile). No explicit LLM-unavailable note is shown in the dashboard section (section is simply hidden).
- **Skill cache:** keyed only by `workspaceId|harness`, not date range; stale after 10 minutes; catalog errors clear cache.
- **Catalog network access:** Skill Finder catalog discovery is the only dashboard flow that makes outbound HTTPS requests (Awesome Copilot feeds at `awesome-copilot.github.com`, links point to `github.com/github/awesome-copilot`).
- **Workspace matching:** workspace id equals `workspaceName`; filter matches either `workspaceId` or `workspaceName`. "Current" workspace is matched case-insensitively as a substring of workspace name from `dataReady.currentWorkspace`.
- **Badge formatting:** `setBadge` compresses numeric values > 9999 to `(v/1000).toFixed(1)+'k'`; output badge has its own M/K formatting with whole-K precision at ≥10K.
- **Theme/accessibility:** Chart.js defaults pull VS Code CSS variables (`--vscode-descriptionForeground`, `--vscode-panel-border`, `--vscode-font-family`); badges have `aria-live="polite"` and `aria-label`. Info popups/context menu are hover/focus-triggered elsewhere; modal close button is a native button.
- **Docs discrepancy:** `docs/content/observe/dashboard.md` says "Five score cards are displayed" including Context Management; code and e2e tests render four score cards (Context Management is in `PRACTICE_GROUPS` but not in `allGroups` used for scoring). Docs describe the score cards as "at the top"; in code the hero and info banner appear above the score grid, and the grid is hidden when there are no scores.
- **Loading screen:** Handled globally before `dataReady` (animated tile field, progress card, optional details drawer) per `docs/content/observe/dashboard.md`; the Dashboard itself renders only after `dataReady` and `navigateTo`.

## Recreation Checklist
- [ ] Route key `dashboard`, default landing page, sidebar section "Observe".
- [ ] Load six dashboard RPCs in parallel with per-call fallbacks (`getStats`, `getDailyActivity`, `getWorkspaceBreakdown`, `getHarnessBreakdown`, `getAntiPatterns`, `getCodeProduction`).
- [ ] Hero: overall score ring (mean of group scores), fun labels at 90/75/60/40, subtitle copy, up to 8 tech-stack language pills with alias normalization and exclusions, four stats (Requests/Sessions/AI LoC/Workspaces), harness tags with harness colors.
- [ ] `FF_TOKEN_REPORTING_ENABLED=false` info banner copy.
- [ ] Anti-Patterns Summary score cards: ring, group name, dashboard score labels, WoW/MoM badges, Incomplete tip, top two improvements / top issue / finding count / "No issues detected"; card click navigates to `anti-patterns` with group nav hint; "View All Anti-Patterns →" link.
- [ ] Skill Finder section hidden when LLM unavailable; no-cache scan button; two-column results with custom (strong verdict, max 2 + more) and community matches (max 2 + more), catalog error + Retry, no-opportunities message, shared 10-min cache keyed by workspace|harness.
- [ ] Daily Activity tabs (Requests/Sessions/LoC/Workspaces) preserving active metric across re-renders; stacked-by-harness bars for first three, single-series for Workspaces; x/y axis config.
- [ ] Top Workspaces doughnut (top 20) with click-to-open modal and close behaviors; Requests by Harness doughnut.
- [ ] Sidebar workspace Current/All toggle, searchable combobox (recent 5 + alphabetical, 100 cap, highlight), harness select clearing incompatible workspace, and nav badges (sessions, antipatterns, output, skills).
- [ ] Error boundary fallback with reload hint (`Ctrl+Shift+P → "AI Engineer Coach: Reload Data"`).
- [ ] Filter changes re-render page and refresh badges; nav gating for burndown flag and LLM-only pages.
