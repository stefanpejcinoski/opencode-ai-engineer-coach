# Appendix — Page Relationships and Navigation Map

> Scope: the **current** OpenCode Desktop plugin — server RPC surface, native GUI shell, 13 pages, page actions, host entries, shared state, and data coupling.
> Sources: `packages/opencode-plugin/src/{index,rpc,coach-service,tooling,llm,extensions,trust-store}.ts`, `gui/{app,app-model,shell-controller,init,host,dashboard-view,page-*}.ts`, `gui/plugin.toml`, `README.md`, gap spec.
> This is an OpenCode-only implementation. Upstream surfaces that are not implemented are listed as **Deferred / upstream-only** at the end.

---

## 1. Host-Level Entry Points and Landing Behavior

| Entry point | Behavior | Destination |
|---|---|---|
| Plugin server part (`.`, `src/index.ts`) | Registers RPC contract `ai-engineer-coach`, 12 `coach_*` tools, `coach` agent, and 3 slash commands. `setup` detects LLM availability once, registers surfaces, then emits a single `progress` event `{phase:5,pct:100,detail:"Coach ready"}`. | Server RPC / tool surface |
| GUI plugin (`./gui-experimental`, `gui/plugin.toml`, contract `1.22`) | Native OpenCode Desktop window half; requests capabilities `server-rpc`, `windows`. Registers panel `dashboard` ("Coach"), window `dashboard-window` ("AI Engineer Coach", 1200×820, min 720×480), titlebar item `coach`, and commands. | Native panel/window |
| Titlebar item `coach` ("Coach", graduation-cap icon; busy when local and loading) | `openDefault(hasRoutedSession)`: panel if a session is routed, otherwise detached window. | Panel or window |
| Command `open` ("AI Engineer Coach: Open dashboard"; slash `/coach`) | Same as titlebar `openDefault`. | Panel or window |
| Command `open-window` ("AI Engineer Coach: Open dashboard window") | Opens `dashboard-window` directly. | Detached window |
| Panel `dashboard` ("Coach") | Renders the coach app; default open target while a session is open. | App shell |
| Window `dashboard-window` ("AI Engineer Coach") | Renders the same app; default open target with no routed session. | App shell |
| Remote server (`!Server.IsLocal()`) | GUI renders a local-only notice ("AI Engineer Coach analyzes local OpenCode data only.") and does not sync/fetch pages. | Remote notice |
| Saved page preference | On window init, `Preferences.get("page","dashboard")` restores any valid saved page other than `dashboard`; `savedContextTab`, `savedLevelTab`, `savedOutputTab` are restored inside `createCoachApp`. | Restored page / tab |
| First run | Shell starts in `dashboard` with range `30d`, all workspaces; initial load runs `sync` → `getWorkspaces` + `getCapabilities` + current-page fetch. | Dashboard |

There is no router URL, hash, query-string start page, upstream host/canvas entry, activity-bar view, What's New, output channel, reload command, or Export Summary command in the current plugin. Those are **Deferred / upstream-only**.

---

## 2. Native Shell and Sidebar Navigation

`gui/app.ts` renders a vertical shell: header (title, filter summary, workspace select, range segmented control, **Sync** button), then a row with a 188 px scrollable sidebar and a scrollable content area. Footer text: `Local analytics only · data stays on this machine · LLM features available|off · N workspaces`.

The sidebar is driven by `PAGE_DESCRIPTORS` in `gui/app-model.ts`. It has no badges, no gated/hidden items, and no separate group for Level Up; the group heading is literally `Lab`.

| Group | Item (label) | Page id (`PageId`) | Page data RPC(s) loaded by shell controller |
|---|---|---|---|
| **Observe** | Dashboard | `dashboard` | `getDashboardData` |
| | Timeline | `timeline` | `getTimelineData` |
| | Coding Moments | `moments` | `getImageGallery` |
| **Measure** | Output | `output` | `getOutputData` (Code Output, Token Usage, Burndown tabs) |
| | Patterns | `patterns` | `getPatternsData` |
| | Curiosity | `curiosity` | `getCuriosity` |
| **Improve** | Anti-Patterns | `anti-patterns` | `getAntiPatterns` |
| | Rules | `rules` | `getRules` + `getRuleCoverage` + `getRuleTrust` |
| | Rule Playground | `playground` | `getFieldSchema` + `getFunctionCatalog` + `getMetricList` |
| | Data Explorer | `explorer` | `getDataExplorerFields` (detail on selection: `getDataExplorer`) |
| | Skill Finder | `skills` | `getWorkflowOptimization`; on-demand `discoverCatalog` / `installCatalogItem` |
| | Context Health | `context-health` | `getContextHealth` (`configHealth`, `contextManagement`, `promptCache`, `tokenTypes`, `rangeAvailability`) |
| **Lab** | Level Up | `level-up` | `getLevelUpData` + `getSdlcToolAnalysis` + `getSdlcRepoScan` |

### 2.1 Header Filters and Sync

| Control | Key | Options / behavior |
|---|---|---|
| Workspace select | `filter-workspace` | `All workspaces` (`""`) plus `getWorkspaces` results (`id`, `name`). Selecting sets/clears `filter.workspaceId`. |
| Date range segmented control | `filter-range` | `7d`, `30d`, `90d`, `All`; default `30d`. Maps to a `fromDate` (local date; `7d = now - 6 days`), no `toDate`; `All` omits both. Labels: Last 7/30/90 days, All time. |
| Sync button | `sync-button` | Disabled while busy; calls `controller.ensureLoaded(true)` → refreshes current page and re-fetches shell metadata; shows an indeterminate "Refreshing <page>" bar while keeping the previous page content. |

`FilterState = { range: RangeKey; workspaceId?: string }`. `buildWireFilter` sends `{fromDate?, workspaceId?}`; RPCs validate either flat input or `{filter:{...}}`. Changing filter increments a generation token, clears all cached pages, resets playground/explorer results, and fetches the current page. There is no persisted filter, Current/All workspace toggle, searchable workspace picker, or harness filter.

---

## 3. Page-to-Page Navigation, Actions, and Hints

The current app uses direct action calls (`ctx.actions.navigate(page, group?)`), not `data-page` attributes or a `data-nav-hint` protocol. There are **no** cross-page links from Timeline, Curiosity, Context Health, Coding Moments, Patterns, or Output; their interactions are in-page state or RPC refreshes.

| From | Element / action | Mechanism | To | Current behavior / notes |
|---|---|---|---|---|
| Dashboard | Practice score card | `navigate("anti-patterns", group.group)` | Anti-Patterns | Sets `uiState.activeGroup`, but Anti-Patterns does not read or filter by it — the destination renders all groups. |
| Dashboard | "View all anti-patterns" | `navigate("anti-patterns")` | Anti-Patterns | |
| Dashboard | "Open Rules" | `navigate("rules")` | Rules | |
| Dashboard | Workflow cluster card ("Find & install in Skill Finder →") | `openSkillSuggestion(id, query)` → sets `openSkills[id]=true`, `navigate("skills")`, `discoverCatalog(query)` | Skill Finder | Passing a query makes `discoverCatalog` fetch catalog matches for that query rather than use workflow clusters. |
| Dashboard | "Open Skill Finder" | `navigate("skills")` | Skill Finder | |
| Anti-Patterns | Header "Open Rules" | `navigate("rules")` | Rules | |
| Anti-Patterns | Finding `ui.collapsible` | `togglePattern(id, open)` | Same page | In-memory open state; no occurrence rows, no "View example", no "Why?" explain action. |
| Rules | Rule row / New Rule / Back / Close | `selectRule`, `newRule`, `clearRuleSelection` | Same page detail | Detail panel loads `getRuleSource`, edits markdown, Test Rule (`testRule`), Save Rule (`saveRule`), Explain (`explainRule`), threshold sliders (`updateRuleThreshold`), Approve/Reject/Revoke (`approveRuleFile`/`rejectRuleFile`/`revokeRuleFile`). No live preview stats, Form editor, DSL Reference modal, or link to Playground. |
| Data Explorer | Field row | `selectExplorerField(name)` | Same page detail | Calls `getDataExplorer` with current wire filter. |
| Data Explorer | "Open in Playground" | `navigate("playground")` | Rule Playground | Opens the page; does **not** pass the selected field or insert an expression. |
| Rule Playground | Run / scope toggle / Generate rule / Use This Rule | `runExpression`, `setPlaygroundScope`, `compilePlaygroundRule`, `useCompiledRule` | Same page | "Use This Rule" calls `saveRule` and invalidates the Rules page cache; no navigation. Reference panels (fields/functions/metrics) toggle in memory. |
| Skill Finder | "Find matching catalog items" / Install | `discoverCatalog(query?)` / `installCatalogItem(path,kind,title)` | Same page | Install returns path under `~/.config/opencode/...`; no network before click. |
| Output | Tabs Code Output / Token Usage / Burndown | `setOutputTab(tab)` | Same page | Tab persisted via Preferences. Burndown Save budget calls `setTokenBudget` (`~/.ai-engineer-coach/settings.json`) and invalidates Output. |
| Context Health | Tabs Context Quality / Context Management / Prompt Cache / Token Types | `setContextTab(tab)` | Same page | Tab persisted via Preferences. Review Context Files calls `reviewContextFiles`. Clicking a workspace row in Management calls `getWorkspaceContextSessions`. |
| Level Up | Tabs Learning / Achievements / Agentic SDLC / Share | `setLevelTab(tab)` | Same page | Tab persisted via Preferences. |
| Level Up → Learning | Generate quiz / Find learning resources | `generateLearningQuiz` / `generateLearningResources` | Same page | Disabled when `!ctx.llm`; explains LLM off notice. Resource card click opens HTTPS URL via `openExternal`. |
| Level Up → Share | Copy summary / Download PNG card | `copyText` (host clipboard) / `exportShareCard` | Same page | Writes PNG to `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` (or service-configured download dir). No Export Summary button/files, social buttons, or clipboard image copy. |
| Level Up → SDLC | Repository scan / MCP analysis | Loaded with `getLevelUpData`, `getSdlcToolAnalysis`, `getSdlcRepoScan` | Same page | No navigation. |
| Any page with an external resource link | Learning resource card | `openExternal(url)` | External browser | Only `https://` URLs without userinfo/control characters pass; uses host `System.OpenExternal`. |

### 3.1 In-page state that resembles navigation

- **Output**, **Context Health**, and **Level Up** maintain active tabs in `CoachUiState` and persist them in preferences.
- **Rules** detail state (`selectedId`, `drafting`, source/test/save/generate/explain statuses) lives in `CoachUiState.rules` and resets selection on New Rule / Back / Close; clicking another rule aborts stale source/test responses via a sequence counter.
- **Rule Playground** and **Data Explorer** results are in memory and reset whenever the global filter changes.
- **Patterns** shows Work Hours, Calendar & Streaks, Projects, and Activity Summary all on one page; no tabs.
- **Timeline** renders KPI cards, Callouts, Families, Sessions, By Day, and By Week tables on one page; there is no day/week/range/families control, lane view, detail panel, hash or deep link.
- **Coding Moments** shows summary cards, optional gallery if an image source is present in the payload, Stories, Moments, and Quality Flags. The analyzer does not populate image bytes/`src`, so the gallery normally shows the text notice that previews are not embedded; no image loader RPC is registered.

---

## 4. Shared State and Persistence

| State | Where stored | Written by | Read by |
|---|---|---|---|
| Active page | Server-backed GUI preferences (`page`), plus in-memory `CoachState.page` | `navigate`, restored in `init.ts` when valid and not `dashboard` | Shell router |
| Range + workspace filter | GUI in-memory state `CoachState.filter` | Header workspace/range controls | Every page fetch, `filterSummary`, wire filters |
| Page cache / status | GUI in-memory state `CoachState.pages` keyed `page|range|workspaceId` | `shell-controller` fetchPage / startPage / refresh | Current page render; invalidated per page or cleared on filter/refresh |
| Shell status, workspaces, capabilities | GUI in-memory state `CoachState.shell` | `sync`, `getWorkspaces`, `getCapabilities` | Header/sidebar/pages; `llmAvailable` is `capabilities?.llm !== false` (optimistic fallback) |
| Active Output/Context/Level tab | Preferences `outputTab`, `contextTab`, `levelTab` + UI state | Tab click actions | Renderer on next start |
| Rule UI state (selected rule, draft, source/test/save/explain/threshold/trust messages) | GUI in-memory state `CoachUiState.rules` | Rules actions | Rules page |
| Playground UI state (scope, result, compiled rule, refs open) | GUI in-memory state `CoachUiState.playground` | Playground actions; reset on filter | Rule Playground |
| Explorer state (selected field/detail) | GUI in-memory state `CoachUiState.explorer` | `selectExplorerField`; reset on filter | Data Explorer |
| Open finding / skill accordions, copied flags | GUI in-memory state `CoachUiState` | `togglePattern`, `toggleSkill`, `copyText` | Anti-Patterns / Skill Finder / Share |
| Skills catalog results | GUI in-memory state `CoachUiState.skills`; server module-level `catalogCache` (no TTL) | `discoverCatalog` / `installCatalogItem` | Skill Finder (and dashboard-initiated discover) |
| Context review results + workspace drilldown | GUI in-memory state `CoachUiState.context` | `reviewContextFiles`, `selectContextWorkspace` | Context Health |
| Level quiz/resources/share status | GUI in-memory state `CoachUiState.level` | `generateQuiz`, `generateResources`, `exportShareCard` | Level Up |
| Monthly token budget | File `~/.ai-engineer-coach/settings.json` key `monthlyTokenBudget` | `setTokenBudget` RPC | `getOutputData` burndown |
| Rule trust approvals | File `~/.ai-engineer-coach/rule-trust.json` under key `aiEngineerCoach.ruleTrust.v1` → `Record<canonicalPath,{hash,approvedAt}>` | `approveRuleFile`, `revokeRuleFile`, `updateRuleThreshold` (auto-approve) | Trust gate during `sync`/reload; `getRuleTrust.approved` |
| Rule rejections | Same JSON file under key `aiEngineerCoach.ruleTrust.rejected.v1` → `Record<canonicalPath,hash>` | `rejectRuleFile` | `hideRejectedPending()` during local rule reload |
| Local rules/metrics + pending list | Disk dirs + server memory (`pendingByPath`, rule/metric registries) | `saveRule`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `updateRuleThreshold`, `sync` | Rules page (`getRules`, `getRuleTrust`, `getRuleCoverage`), detectors/metrics |
| Loaded sessions + analyzer | Server `CoachService` memory (`sessions`, `analyzer`, `synced`) | `sync` RPC only | All data tools/RPCs; tools return no-data message until synced |
| GUI preferences | Host `Store.Value("ai-engineer-coach.preferences.v1", {})` (or host `System.Preferences` fallback) | `app.navigate`, tab setters | Restore page/tabs at init |
| Host dialogs/toasts/clipboard | Host `Dialog`, `Toast`, `Store`, `System` services (optional where supported) | `rejectRuleFile` confirm; success toasts for threshold/approve/reject/revoke/install/share; `copyText`; `openExternal` | UI status lines and host actions |

`initialize` returns `{protocolVersion:1, engineVersion:"in-process"}` but the GUI does not call it during normal load.

---

## 5. Shared Data Coupling Between Pages

| RPC / producer | Data exposed | Consumed by |
|---|---|---|
| `sync` | Re-parses configured/OpenCode data sources, constructs a new `Analyzer`, reloads local rule/metric layers and pending trust list; returns `{sessions}` | Shell initial/refresh; invalidates all page data |
| `getStats`, `getWorkspaces`, `getCapabilities`, `initialize` | Basic counts, workspace list, `{host:"opencode",llm}`, capability/session metadata | Header/filter, Dashboard, Level Up, page `filterSummary` |
| `getDashboardData` | `{stats, antiPatterns, recommendations, dailyActivity, workspaceBreakdown, workLifeBalance, workflows}` | Dashboard; harness fields stripped from daily activity; dashboard shows score cards, top findings, recommendations, daily bar chart, top workspaces table, workflow suggestions, WLB line |
| `getTimelineData` | `{sessions, forkedSessions, from?, to?}` compact turn/context/family records | Timeline page (computes its own summary tables from payload; no `timeline-model.ts` UI reuse) |
| `getImageGallery` | `{moments, stories, journeys, qualityFlags, summary}` | Coding Moments |
| `getOutputData` | `{codeProduction, consumption, tokenUsage, burndown}`; burndown removes `workspaceId` from filter | Output tabs: Code Output, Token Usage, Burndown |
| `setTokenBudget` | Validates non-negative number/string, saves settings, returns `{ok,budget?,error?}` | Output → Burndown |
| `getPatternsData` | `{hourlyDistribution, heatmap, calendarActivity, projectOverview, workLifeBalance}` | Patterns |
| `getCuriosity` | Curiosity counts, coverage, sessions, research, languages, balance, chains, repeated | Curiosity; also feeds native curiosity patterns in `getAntiPatterns` |
| `getAntiPatterns` | Patterns, group scores, trends, failures, curiosity tier (includes curiosity, config-health, and context-management native findings) | Anti-Patterns, Dashboard, Level Up (achievements), tools/formatters |
| `getRecommendations` | Recommendation checks | RPC/tool surface (Dashboard gets recommendations via `getDashboardData`) |
| `getRules`, `getRuleSource`, `saveRule`, `testRule`, `explainRule`, `updateRuleThreshold`, `getRuleCoverage`, `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile` | Rules list/source, live test, NL/LLM explanation, threshold patch, workspace coverage matrix, trust pending/approved/layers, trust actions | Rules page; Playground `compileNlRule`/`saveRule`; tools indirectly use detectors |
| `evaluateExpression`, `getFieldSchema`, `getFunctionCatalog`, `getMetricPrimitives`, `getMetricList` | DSL evaluation result; visible field schema (excludes `harness`); function catalog; metric primitives; loaded metric definitions | Rule Playground (fields/functions/metrics; does not call `getMetricPrimitives` directly) |
| `getDataExplorerFields`, `getDataExplorer` | Field fill rates/counts; per-field distribution (numeric stats+10-bin histogram, boolean counts, string top 20, array length stats) | Data Explorer |
| `getWorkflowOptimization`, `discoverCatalog`, `installCatalogItem` | Repeated-prompt clusters; normalized community catalog items; install result | Skill Finder, Dashboard workflow preview |
| `getContextHealth` | `{configHealth, contextManagement, promptCache, tokenTypes, rangeAvailability}` | Context Health four tabs |
| `getWorkspaceContextSessions` | Per-workspace session context details (validation requires non-empty `workspaceId`) | Context Health Management drilldown |
| `reviewContextFiles` | On-demand configured-model review of context files (optional `count`, `workspaceIds`, `filter`) | Context Health Quality AI review |
| `getLevelUpData`, `getSdlcToolAnalysis`, `getSdlcRepoScan` | Stats, flow, insights, code production, WLB, daily activity, workflows, anti-patterns, work-type counts; MCP server calls; repo scan | Level Up tabs |
| `generateLearningQuiz`, `generateLearningResources` | Model/host-generated (or local fallback) quiz questions / learning resources | Level Up Learning |
| `exportShareCard` | Writes a 900×500 PNG (pure TS) to Downloads or configured dir | Level Up Share |
| `getSummaryExport` | `{markdown, json, filenames}` for the current filter | RPC surface only (no current GUI button); deferred GUI export |
| `getSessions`, `getSessionDetail`, `getInsights`, `getFlowState` | Paginated sessions/detail; insights; flow state | RPC/tool surface; Level Up receives flowState/insights inside `getLevelUpData` |
| `getMetricPrimitives` | 10 named metric primitive definitions | RPC/tool surface |
| `coach_*` tools (12) | `summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`, `workflows`, `sessions`, `contextHealth`, `timeline`; JSON redacted at egress | OpenCode `coach` namespace / `coach` agent / slash commands |
| `coach` agent + `/coach-summary`, `/coach-improve`, `/coach-flow` | System prompt selects tools; commands inject default prompt + tool reminder | OpenCode chat surface |
| Server-side rule reload (`sync`, approve/revoke/threshold update) | Re-scans personal/project rule and metric files through the trust gate; pending list hides rejected same-hash files | Next `getRules` / `getAntiPatterns` / coverage; GUI invalidates or refetches Rules page |
| Host services | Preferences, dialogs, toasts, clipboard, external browser | Shell/app actions |

### 5.1 Data coupling inside multi-tab pages

- **Output** loads one `getOutputData` payload for all three tabs; tab changes are local and do not refetch. Burndown ignores workspace filter by service design and uses the current calendar month + stored budget.
- **Context Health** loads one `getContextHealth` payload for all four tabs; review results and workspace drilldown are separate on-demand RPCs stored in `ui.context`.
- **Level Up** fetches three RPCs in parallel; Learning quiz/resources are independent on-demand RPCs stored in `ui.level`. Achievements and SDLC are computed inside the GUI from `LevelUpData` fields. Share text is computed locally; PNG export is a separate RPC.
- **Rules** loads three RPCs in parallel (`getRules`, `getRuleCoverage`, `getRuleTrust`) with coverage/trust failures falling back to empty defaults. Rule detail source/test operations are separate RPCs.

---

## 6. Main User Journeys

1. **First run → insight**: Open Coach (titlebar, command palette, or `/coach`) → shell syncs and renders Dashboard → scan score cards/findings/recommendations → click a score card or "View all anti-patterns" → Anti-Patterns → expand a finding; or open Rules to edit/test.
2. **Draft and save a rule**: Rules → New Rule or fill "Describe an anti-pattern" → Generate from description (`compileNlRule`, LLM or heuristic) → edit markdown → Test Rule (`testRule`, current filter) → Save Rule (`saveRule` writes to personal rules dir, queues pending, active in memory this session) → Approve in Local Rules & Trust (`approveRuleFile` reloads layers) or Reject (`rejectRuleFile` hides until content changes). Threshold sliders patch the source file and auto-approve; approved rules can be revoked.
3. **Prototype DSL**: Rule Playground → choose Requests/Sessions scope → type expression or generate a rule from description → Run (`evaluateExpression`) → inspect matched/total/rate/value/examples → "Use This Rule" saves generated markdown → Rules page shows it/pending. Data Explorer → select field → "Open in Playground" opens Playground without pre-filling the field.
4. **Discover/install a skill**: Dashboard workflow suggestion or Skill Finder → "Find matching catalog items" (fetches public feeds on click) → inspect keyword-matched items/reasons → Install writes under `~/.config/opencode/{skills,agents,instructions}` with path validation. No AI triage or custom-skill install flow in current UI.
5. **Diagnose context/cache**: Context Health → Context Quality (readiness signals, workspace map, AI review on demand) → Context Management (score, composition when reported, workspace rows → session drilldown, trend, findings) → Prompt Cache (models/workspaces/top sessions; breaker attribution unavailable for OpenCode) → Token Types (per-source reasoning/compaction/subagent/truncation/latency when reported).
6. **Review delegation**: Timeline → inspect KPI cards, callouts, family/session/day/week tables. Current payload is computed by analyzer; GUI does not offer day/week/range/families controls or session prompt reader.
7. **Ask the coach**: Load Coach once (tools need `getAnalyzer()` after `sync`) → use `coach` agent or `/coach-*` in OpenCode → tools read redacted formatter output; if no data loaded, tools return "No data loaded yet. Open the AI Engineer Coach dashboard first to load your session data."
8. **Share progress**: Level Up → Learning (focus tips, languages, on-demand quiz/resources) / Achievements (14 computed badges) / Agentic SDLC (score, work types, workflows/MCP, repo scan, insights) → Share → copy summary text or download PNG card. Export Summary files remain RPC-only.

---

## 7. External / Non-Navigational Relationships and Deferred Surfaces

- **Tools/agent/commands vs pages**: Server tools share the same `CoachService.analyzer`; pages use RPC and GUI-side view models. Tool responses are JSON redacted by `redactSecrets`; model prompts from server helpers are redacted in `llm.generateCoachText`.
- **No background work**: no polling, telemetry, or hidden network. Catalog feeds/install and model calls happen only after explicit actions; SDLC repo scan is local read-only.
- **Deferred / upstream-only** (not current plugin behavior): upstream host-specific entry points and canvas/chat participant; `data-page` links and `data-nav-hint`; hash/persisted page-tab-filter deep links; sidebar badges and build/version footer; progress phase streaming/loading screen details/ETA/cancel; Current/All workspace toggle, searchable recent workspace picker, 100-item cap, harness selector; per-page local range bars; reload/export-summary/what's-new/output commands; GitHub App Productivity/Issue Credits pages; Timeline lane/family visual model, filters, session text/prompt reader, mask toggle; Coding Moments local range/pills, story player, image loader RPC; Prompt cache attribution for OpenCode; composition charts for OpenCode; full token/burndown model budgets and month navigation; social share buttons/clipboard image; Export Summary GUI writing; rule Form+Source sync, live preview stats/histograms, in-memory threshold preview, reject persistence UI beyond the current card actions, per-workspace project-rule opt-in separate from file approval; AI triage/custom-skill install; quiz interaction/persistence/Did You Know/Slop-or-Not; 17-achievement parity and unlock dates; full SDLC score/scan; model selection UI; What's New.
