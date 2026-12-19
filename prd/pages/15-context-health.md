# 15. Context Health

> **Section:** Improve (sidebar entry: **Context Health**)
> **Route key:** `config-health`
> **Source files:** `src/webview/page-config.ts`, `page-context-mgmt.ts`, `page-prompt-cache.ts`, `page-token-types.ts`, `context-composition-view.ts`, `context-composition-drilldown.ts`, `context-composition-tables.ts`, `context-window-view.ts`, `context-session-timeline.ts`, `context-timeline-layers.ts`, `context-mgmt-guides.ts`, `prompt-cache-view.ts`, `prompt-cache-session.ts`, `prompt-cache-labels.ts`, `token-types-view.ts`, `call-timeline-chart.ts`, `chart-guides.ts`, `capabilities.ts`, `nav-hint.ts`, `panel-rpc.ts`, `panel-request-service.ts`, `panel-llm.ts`, `app.ts`, `dashboard-shell.ts`, `src/core/analyzer-config.ts`, `config-health-helpers.ts`, `analyzer-context.ts`, `analyzer-composition.ts`, `context-composition.ts`, `context-window.ts`, `context-timeline.ts`, `analyzer-prompt-cache.ts`, `prompt-cache-cli.ts`, `prompt-cache-causes.ts`, `prompt-cache-sessions.ts`, `prompt-cache-tips.ts`, `prompt-cache-totals.ts`, `prompt-cache-usage.ts`, `analyzer-token-types.ts`, `token-types-rows.ts`, `cli-compaction.ts`, `agent-compaction.ts`, `vscode-model-limits.ts`, `constants.ts`, `src/core/types/{config-types,context-types,prompt-cache-types,token-usage-types}.ts`, `docs/content/improve/context-health.md`
> **Host availability:** VS Code extension webview and GitHub Copilot app canvas. All four data tabs and their drill-downs work in both hosts. The **Context Quality → Review Context Files** LLM flow is VS Code-only: in canvas mode it is hidden (`llm-only`) and a disabled fallback button is shown (`llm-fallback`) with the note "Open in VS Code with the local Copilot agent to use this." In VS Code, the review button is disabled with "Sign in to GitHub Copilot in VS Code to use this." when the language model is unavailable. (`capabilities.ts`, `styles.css`, `README.md`.)

## Overview

Context Health is a four-tab analytical page that evaluates how well AI coding workspaces are configured for agents, how efficiently sessions use their context windows, how prompt caching performs and breaks, and where tokens go beyond prompts and answers. The tabs are:

1. **Context Quality** (`config-quality`, default) — workspace readiness: instruction/config files, agentic readiness signals, context provision by harness, workspace treemap, and an optional AI review of context files.
2. **Context Management** (`context-mgmt`) — context window utilization, verdicts, compactions, context composition, utilization trend, per-workspace session health, session drill-downs, and Copilot CLI/App call timelines.
3. **Prompt Cache** (`prompt-cache`) — prompt-cache hit ratio, cost effect, cache breaks and attribution, miss origins, cache lifetime/expiry, weekly/model/session/workspace breakdowns, session timelines.
4. **Token Types** (`token-types`) — reasoning share, sub-agent tokens, compaction overhead, truncated calls, model-call latency, and a "What each harness reports" matrix.

Users arrive here from the **Improve** group in the sidebar, or from the Timeline's session drill-down links (`data-page="config-health"` with `data-nav-hint="prompt-cache"` and, behind the disabled `FF_TOKEN_REPORTING_ENABLED` flag, `data-nav-hint="token-types"`). Each tab keeps its own selected range independently (default 30 days).

---

## Layout and Regions

### Shared shell (all tabs)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ [Context Quality] [Context Management] [Prompt Cache] [Token Types]          │  ← .ctx-sub-tab buttons
├─────────────────────────────────────────────────────────────────────────────┤
│ [Last 1 month] [Last 3 months] [Last 6 months] [Last 12 months] [All time]   │  ← #ctxRangeBar .cons-range-btn
│   (per-tab selection; may be disabled for pre-2026-04-01 cutoff, or hidden)  │
├─────────────────────────────────────────────────────────────────────────────┤
│ #ctxSubTabContent                                                            │
│   <loading-spinner> while RPC in flight, then active tab content             │
└─────────────────────────────────────────────────────────────────────────────┘
```

- Tab buttons: IDs `ctxSubTabConfig`, `ctxSubTabMgmt`, `ctxSubTabCache`, `ctxSubTabTokenTypes`; classes `ctx-sub-tab`; `data-tab` values `config-quality`, `context-mgmt`, `prompt-cache`, `token-types`. Active tab styled with blue bottom border and `font-weight:600`.
- Range buttons: all five labels (`Last 1 month`=30 days, `Last 3 months`=90, `Last 6 months`=180, `Last 12 months`=365, `All time`=0). `data-range` carries the days value; active class `active`; disabled ones carry `disabled`, `aria-disabled="true"`, opacity 0.4, and cutoff tooltip.
- Navigation hint: on mount `consumeNavHint()` can preselect one of the four tabs when arriving from another page.
- Page container is rendered inside the global shell content area (`<main id="content">`) with sidebar Workspace/Harness filters that feed `currentFilter` into the page.
- Render generation: every page/tab/range change increments `renderGeneration`. Responses or range checks from older renders are dropped; an older render's failure is also dropped rather than replacing the newer tab (except errors from the current render, which surface through the global error boundary titled "Config Health").

### Tab 1 — Context Quality overview + wireframe

Top-level workspace configuration audit: score cards, 8-signal agentic readiness grid, per-harness context provision table with expandable detail, AI context-file review results, and a workspace treemap with a click detail panel.

```
Context Health                                         [All Harnesses ▾] [Review Context Files] [Top 5 ▾]
┌──────────────┐┌──────────────┐┌──────────────┐┌──────────────────┐
│ Overall Score││Agentic Ready.││Active Wksp.  ││With Context Files│
│  64/100      ││  55/100      ││  3           ││  2/3             │
└──────────────┘└──────────────┘└──────────────┘└──────────────────┘
Agentic Readiness
5/8 signals detected. Are your projects ready for AI agents?
[✓ Context Files 20pt] [✗ Custom Skills 10pt] [✓ Custom Agents 10pt] ... (8 cards)

Context Provision by Harness
Click a row to show the detailed breakdown below.
┌──────────────┬────────┬──────────┬─────────────┬────────┬───────┬────────────┬────────┐
│ Harness      │Requests│ File Refs│ Instructions│ Skills │ Tools │ Avg Context│ Score  │
├──────────────┼────────┼──────────┼─────────────┼────────┼───────┼────────────┼────────┤
│ Local Agent  │ 1,234  │ 600 (49%)│ 300 (24%)   │ ...    │ ...   │ 1.8        │ 62/100 │ ← row click toggles detail
└──────────────┴────────┴──────────┴─────────────┴────────┴───────┴────────────┴────────┘
#ctxProvisionDetailPanel (expanded breakdown: bars, metric cards, 4 rank lists)

#ctxReviewResults (AI review results when run)

Workspace Context Map
Size = request volume. Color = instruction quality score. Click a tile for details & suggestions.
┌──────────────────────────────────────────────────────────┐
│  treemap canvas (#ctxTreemapCanvas, height 350)          │
└──────────────────────────────────────────────────────────┘
#ctxTileDetail (clicked tile details: badges, config files, hooks, suggestions)
```

### Tab 2 — Context Management overview + wireframe

Utilization and compaction health plus prompt composition, trend, per-workspace table, expandable session tables, and shared call timelines for Copilot CLI/App sessions.

```
┌──────────────┐┌──────────────┐
│ Context Score││ Compactions  │
│  74/100      ││  12          │
└──────────────┘└──────────────┘

Insights
• Context is running high in some workspaces...
• (composition tips when thresholds met)

Context Composition   ⓘ
What fills your prompts, by category. <weighting note>
[Key figure chips: Tool definitions | Requests ≥50% tools | Tool tokens per call | Coverage]
[legend: System instructions · Tool definitions · Messages · Tool results · Files · Conversation · Other / unattributed]
[per-harness 100% stacked bar row ...] [copilot rows / not reported rows]
┌ Tool-definition share by week ⓘ ┐ ┌ By workspace ─────────────┐
│ line chart + table disclosure    │ │ workspace row + [Sessions] │
└──────────────────────────────────┘ └────────────────────────────┘
Copilot CLI system prompt ⓘ (segment bars, top 8)
Keep your context lean: GitHub's guide... →

Context Utilization Trend                         [Total Avg | Per Workspace]
Weekly average context utilization (% of window) and compaction events over time.
[line+bar chart #ctxMgmtTrendChart height 280, or "Not enough weekly data for trend chart."]

Per-Workspace Context Session Health
How efficiently each workspace manages its context window. Click a workspace to expand...
[workspace table #ctxMgmtWsTable, 10/page]
  ↳ expanded: summary row, nested session table (10/page), inline chart/timeline row
window footnote / Copilot timeline hint
```

### Tab 3 — Prompt Cache overview + wireframe

```
Insights
• Prompt tokens that missed the cache cost about N% ... (tips when qualified)

Prompt Cache ⓘ
How much of each prompt the model reused from its cache, what that saved, and why the cache broke...
[KPI chips: Cache hit ratio | Input cost saved | Cost on cache misses | Breaks per 100 calls | Coverage ...]
[legend: Read from cache · Written to cache · Uncached]
[per-harness token bars / "Not reported by this harness" / "No cache usage logged in this range"]

Why the cache broke · Copilot App and Copilot CLI · N breaks, X per 100 calls ⓘ
┌ Cause (expandable) ┬ Breaks ┬ Rebuilt tokens ┬ Cost ┬ Who ┐
│ ... detail row: help, what you can do, confidence, segments, also logged ... │
summary line (% of rebuilt tokens you / partly can change ...)

┌ Where cache misses come from ⓘ ┐ ┌ Cache lifetime and expiry ⓘ ────────┐
│ 100% origin bar + list + total  │ │ TTL by model, returns text, buckets   │
└─────────────────────────────────┘ └───────────────────────────────────────┘

#ctxCacheReturnsOnly (when only returns are measurable for a Copilot harness)

┌ Cache hit ratio by week ⓘ ──────┐ ┌ By model ────────────────────────┐
│ line chart + table disclosure    │ │ table: Model | Harness | Calls ...│
└──────────────────────────────────┘ └───────────────────────────────────┘

Sessions that rebuilt the most (or Sessions with the most cache misses) ⓘ
[expandable session list with sparkline; panel loads timeline + break table]

By workspace
[workspace rows with Sessions button → session list → timeline]

Preserve the cache: GitHub's guide to optimizing AI usage →
These figures are for your own coaching, not for evaluating anyone's performance.
```

### Tab 4 — Token Types overview + wireframe

```
Insights
• Reasoning is 61% of Copilot App output tokens...

Token types beyond input and output ⓘ
Where tokens and time go besides your prompts and the answers...

[Harness picker: (Copilot App) (Claude Code)]  (or plain label when only one source)

┌ Reasoning ┐ ┌ Compaction ┐ ┌ Sub-agents ┐ ┌ Truncated calls ┐ ┌ Latency ┐
│ 61%       │ │ 1.3%       │ │ 12%        │ │ 4               │ │ 3.2 s   │
└───────────┘ └────────────┘ └────────────┘ └─────────────────┘ └─────────┘

┌ Reasoning share of output ──────┐ ┌ Sub-agent tokens by type ───────────┐
│ summary line + effort bars      │ │ bars per agent type                 │
└─────────────────────────────────┘ └─────────────────────────────────────┘
Compaction overhead ⓘ (sentence)
Truncated calls ⓘ (sentence)
▸ Latency by model ⓘ (expandable table)

What each harness reports
┌ Harness ┬ Reasoning ┬ Compaction ┬ Sub-agents ┬ Truncated calls ┬ Latency ┐
│ ... ✓ Reported / — Not reported / ≈ Not comparable ...                    │
└───────────────────────────────────────────────────────────────────────────┘
Optimizing your AI usage: GitHub's guide →
These figures are for your own coaching, not for evaluating anyone's performance.
```

---

## Controls and Fields

### Shared controls (all tabs)

| Control | Type | Options / Values | Default | Behavior |
|---|---|---|---|---|
| Sub-tab buttons (4) | Button | `config-quality`, `context-mgmt`, `prompt-cache`, `token-types` | `config-quality` (or `consumeNavHint()` value) | Switches tab, destroys charts, re-renders page; each tab restores its own `activeRangeDays` |
| Range buttons | Button | 30 / 90 / 180 / 365 / 0 days | 30 days per tab | Changes range for active tab only; disabled when range nominal start `< TOKEN_DATA_AVAILABLE_FROM` on Context Quality and Context Management; hidden all at once on Context Management when availability list is empty |

### Context Quality controls

| Control | ID / Class | Type | Options / Default | Visibility / Notes |
|---|---|---|---|---|
| Harness filter | `#ctxHarnessFilter` | Select | `All Harnesses` plus sorted unique harness names from loaded workspaces (split on `, `); selected when equals `currentFilter.harness` | Always shown; change calls `renderConfigQuality` with `{...currentFilter, harness}` locally (does not update global sidebar filter or re-render range bar) |
| Review Context Files (enabled) | `#ctxReviewBtn` class `llm-only` | Button | title "AI reviews your context files and scores them" | Shown when LLM available (VS Code with Copilot); disabled while reviewing ("Reviewing...", opacity 0.6) |
| Review Context Files (fallback) | class `llm-fallback` | Button | disabled, title = `llmUnavailableNote()` | Shown when LLM unavailable (canvas note or VS Code signed-out note); no click behavior |
| Review workspace count | `#ctxReviewCount` class `llm-only` | Select | `Top 3`, `Top 5` (default selected), `Top 10`, `Top 15`; title "Number of workspaces to review" | Hidden with LLM unavailable; only affects how many workspaces are sliced client-side and sent |
| Provision table row | `.ctx-provision-row` | Clickable row | `data-provision-idx`, `data-active` | Click expands/collapses detail panel `#ctxProvisionDetailPanel`; active row background `rgba(88,166,255,0.06)` |
| Treemap tile | Chart.js treemap | Click | — | Click shows `#ctxTileDetail` and smooth-scrolls to it |
| Tile detail close | `#ctxTileClose` | Button `×` | — | Hides detail panel |

### Context Management controls

| Control | ID / Class | Type | Options / Default | Behavior |
|---|---|---|---|---|
| Trend mode toggle | `#ctxTrendToggle .ctx-trend-mode` | Segmented buttons | `Total Avg` (`data-mode="avg"`, default) / `Per Workspace` (`data-mode="workspace"`) | Shown only when `workspaceTrend.length > 0 && trend.length > 1`; redraws trend chart with same thresholds |
| Workspace row | `.ctx-ws-row` (`data-ws-id`) | Clickable row | — | Expands/collapses inline session block; same row collapses; loads sessions via RPC |
| Workspace page buttons | `.ctx-ws-page-btn` (`data-pg`) | Buttons | `WS_PAGE_SIZE = 10` | Page through sorted workspace list |
| Session page buttons | `.ctx-sess-page-btn` (`data-pg`) | Buttons | `SESSION_PAGE_SIZE = 10` | Page through sessions in expanded workspace |
| Session row | `.ctx-session-row` (`data-session-idx`, `data-clickable`) | Clickable row | clickable iff `hasPerRequestTokens || composition != null` | Toggles inline chart/timeline row |
| Session expand button | `.ctx-session-expand` | Button with composition mini-bar | `aria-expanded`, `aria-label="Show details for the ${harness} session on ${date}"` | Keyboard-accessible control; its click bubbles to row handler |
| Composition workspace Sessions toggle | `.ctx-comp-ws-toggle` | Button | `aria-expanded`, `aria-controls` | Loads sessions with `rangeMatch: 'requests'` filtered to workspace and source; one open panel at a time |
| Composition session button | `.ctx-comp-ws-session` | Button | `aria-expanded` | Expands session composition (+ context timeline for Copilot CLI/App) |
| Show more sessions | `.ctx-comp-ws-more` | Button | `DRILLDOWN_PAGE = 10` | Adds next 10 sessions; label `Show N more`; focuses first newly revealed session |
| Composition table disclosures | `details.ctx-comp-table > summary` | Details | "Show the chart as a table" | Keyboard-openable text equivalent under weekly and per-request composition charts |
| Timeline layer toggles | `.ctx-cache-layer` / `.ctx-cache-layers` | Toggle buttons | `aria-pressed`, `data-layer`, tooltip `help` | Toggles individual chart layers in Context Management timelines (`context`, `limit`, `turns`, `compactions`, `truncations`, `output`, `cache-tokens`, `cache-breaks`) |
| Turns as a table | `.ctx-tl-turns-toggle` | Expand button | `aria-expanded`, `aria-controls` | Reveals `renderTurnTable` hidden below timeline |
| Shared timeline table | `details.call-timeline-data` | Details | "Show the chart as a table" | Scrollable `role="region"` table, keyboard/screen-reader equivalent |
| Insight/guide links | `.ctx-comp-guide` | Link | opens GitHub optimize-ai-usage guide in external browser | Context Composition guide "Keep your context lean: GitHub's guide to optimizing AI usage →" |
| Work/trend chart guides | canvas role img + aria-label | — | — | Threshold lines labelled Degraded/Limited; session charts also markers/bands |

### Prompt Cache controls

| Control | ID / Class | Type | Options / Default | Behavior |
|---|---|---|---|---|
| Info tip (title, cards) | `.info-icon` | Focusable span (`tabindex=0 role=button`) | — | Shows help popup text |
| Cause row toggle | `.ctx-cache-expand` | Button in table row | `aria-expanded`, `aria-controls` | Expands detail row for cause (help, action, confidence, segments, also seen) |
| Top session toggle | `.ctx-cache-session-toggle` | Button | `aria-expanded`, `aria-controls` | Loads session timeline via `getSessionTimeline`; one open session at a time in the list |
| Workspace Sessions toggle | `.ctx-cache-ws-toggle` | Button | `aria-expanded`, `aria-controls` | Loads workspace sessions via `getPromptCacheSessions`; one open workspace panel at a time |
| Timeline layer toggles | `.ctx-cache-layer` | Buttons | `Cache tokens`, `Cache breaks`; both `defaultOn` | Show/hide bar datasets and break markers |
| Chart table disclosure | `details.call-timeline-data > summary` | Details | "Show the chart as a table" | Table with Model calls/Requests, Time, cache columns, Markers |
| Guide link | `.ctx-comp-guide` | Link | `https://docs.github.com/en/copilot/tutorials/optimize-ai-usage#4-preserve-the-cache` | Calls `openExternal` |
| Trend table disclosure | `details.call-timeline-data#ctxCacheTrendData` | Details | "Show the chart as a table" | Weekly hit ratio, breaks/100, main calls |

### Token Types controls

| Control | ID / Class | Type | Options / Default | Behavior |
|---|---|---|---|---|
| Harness picker | `.ctx-tt-picker [role=group]`; buttons `.ctx-tt-pick` | Buttons | One per `data.sources` source, labels e.g. `Copilot App`, `Copilot CLI and Copilot App` (sorted short names), `Codex`, `Claude Code`, `OpenCode`; default first source | `aria-pressed` reflects selection; local redraw, no RPC; when `< 2` sources, plain label `.ctx-tt-source-label` instead |
| Latency by model toggle | `#ctxTtLatency .ctx-tt-expand` | Expand button | `aria-expanded`; table `#ctxTtLatencyTable` `hidden` by default | Toggles latency table |
| Info tips | `.info-icon` | Focusable span | — | Help text popups |
| Guide link | `.ctx-comp-guide` | Link | `https://docs.github.com/en/copilot/tutorials/optimize-ai-usage` | Calls `openExternal` |

---

## Data Displayed

### Context Quality (`getConfigHealth`)

#### KPI cards

| Card | Value | Accent/color rule | Notes |
|---|---|---|---|
| Overall Score | `${overallScore}/100` | ≥45 green, ≥25 yellow, else red | Score = `round(configScore*0.4 + provisionScore*0.35 + qualityScore*0.25)` where configScore = mean `progressiveDisclosureScore` of workspaces, provisionScore = mean `score` across harnesses in `contextProvisionByHarness`, qualityScore = mean `instructionQualityScore`; 0 when both lists empty (`analyzer-config.ts`) |
| Agentic Readiness | `${agenticReadiness.score}/100` | ≥45 green, ≥25 yellow, else red | Weighted signals below |
| Active Workspaces | `workspaces.length` (after client filter `requestCount > 0`) | blue | Client-side filter removes 0-request workspaces |
| With Context Files | `${withInstructions}/${wsCount}` | green if `withInstructions === wsCount && wsCount > 0`, else yellow | `hasInstructions` = any file kind `instruction` or `claude-md` |

#### Agentic Readiness section

Shown only when `agenticReadiness.signals.length > 0`. Subtitle: `${present}/${total} signals detected. Are your projects ready for AI agents?` Each card shows ✓ green or ✗ red, label, `${weight}pt`, and `detail` (also `title` tooltip). Score = `round(earned / maxScore * 100)`; if no workspaces, analyzer returns `{score: 0, signals: []}` and the section is omitted.

| ID | Label | Weight | Present condition / detail semantics (`analyzer-config.ts`) |
|---|---|---|---|
| `context-files` | Context Files | 20 | Any workspace `hasInstructions`; detail `N/M workspaces have instruction files` or `No workspaces have context instruction files` |
| `skills` | Custom Skills | 10 | Any workspace `hasSkills` OR personal skill files found (`scanPersonalSkillFiles()` scans `~/.copilot/skills`, `~/.claude/skills`, `~/.agents/skills` for `SKILL.md` recursively to depth 4); details distinguish workspace-level vs personal files |
| `agents` | Custom Agents | 10 | Any workspace `hasAgents` (agent profile files in `.github/agents` or `agents`, `.md` matching `.agent.md` or frontmatter with `description:` and non-empty body, excluding `readme.md`/`_index.md`) |
| `prompts` | Prompt Templates | 10 | Any workspace `hasPrompts` (`.prompt.md` in `.github/prompts` or `prompts`, recursive depth 4) |
| `hooks` | Hooks (Pre/Post) | 10 | Any workspace `hasHooks` (Claude workspaces only: hook events present in `.claude/settings.json`/`settings.local.json`) |
| `devcontainer` | Dev Container | 15 | Any workspace has `.devcontainer/devcontainer.json` or `.devcontainer.json` (files checked on disk directly, not via `configFiles`) |
| `mcp-servers` | MCP Servers | 15 | Any workspace has `.vscode/mcp.json`, `mcp.json`, `.claude/mcp_servers.json`, or `.cursor/mcp.json` |
| `freshness` | Context Freshness | 10 | `staleContext` count is 0; detail `All context files are up to date` or `N workspace(s) have stale or missing context files` |

#### Context Provision by Harness table

Section heading "Context Provision by Harness"; helper text "Click a row to show the detailed breakdown below." Hidden if no harness entries (no requests in filtered range). Rows come from `computeContextProvisionByHarness`: one per harness present in filtered sessions, only when harness has at least one request in range.

| Column | Format | Definition |
|---|---|---|
| Harness | text colored by `HC` map (`Local Agent` #007acc, `Local Agent (Insiders)` #24bfa5, `Xcode` #147efb, `Claude Code` #d97706, `GitHub Copilot CLI` #8b5cf6, `GitHub Copilot App` #a371f7, `Codex CLI` #ec4899, `OpenCode` #10b981, else muted) | `harness` |
| Requests | `toLocaleString()` | `totalRequests` |
| File Refs | `${n} (${pct}%)` or `0` if 0 requests | Requests with `referencedFiles.length > 0` OR `variableKinds['file'] > 0` |
| Instructions | same format | Requests with `customInstructions.length > 0` (VS Code instruction attachment; other harnesses generally leave this empty) |
| Skills | same | Requests with `skillsUsed.length > 0` |
| Tools | same | Requests with `toolsUsed.length > 0` |
| Avg Context | one decimal | `totalContextItems / totalRequests` where totalContextItems sums `referencedFiles.length + customInstructions.length + skillsUsed.length + (variableKinds.file>0 ? 1 : 0)` |
| Score | `${round(score)}/100`, color ≥45 green / ≥25 yellow / else red | `min(100, round(fileRefRate*30 + instructionRate*30 + skillRate*20 + toolRate*20))` |

Row click detail panel (`renderProvisionDetail`):

- Header: big score, `/100`, colored harness name, `${totalSessions.toLocaleString()} sessions · ${totalRequests.toLocaleString()} requests`.
- Weighted bars (rounded percentages): `File References (30%)`, `Custom Instructions (30%)`, `Skills Used (20%)`, `Tool Usage (20%)`; bar color ≥45 green, ≥25 yellow, else red.
- Metric cards:
  - `Avg Reqs / Session`: `avgRequestsPerSession` (one decimal)
  - `Avg Prompt Length`: `${avgPromptLength.toLocaleString()} chars`; label under value: `Detailed` if ≥200, `Moderate` if ≥80, else `Brief`; colors green/yellow/red respectively
  - `Avg Response Length`: `${avgResponseLength.toLocaleString()} chars`
  - `Cancel Rate`: `${cancelRate}%`; color red if >30, yellow if >15, else green
- Rank lists (each item label + `count (pct%)` with blue progress bar; empty list shows `No data`):
  - `Mode Distribution` — all modes sorted by count desc; default mode if empty is `unknown`; denominator `totalRequests`
  - `Top Models` — top 5 models (`unknown` fallback); denominator `totalRequests`
  - `Top Tools` — top 5 tools; denominator `totalRequests`
  - `Top Referenced Files` — top 5 referenced files; denominator `withFileRefs || 1`
- Analyzer also computes `agentModeRate` (requests with `agentMode` not `''`, `'chat'`, `'ask'`) but the detail panel does not render it.

#### Workspace Context Map (treemap)

Heading "Workspace Context Map"; description "Size = request volume. Color = instruction quality score. **Click a tile** for details & suggestions." Canvas `#ctxTreemapCanvas` height 350; Chart.js treemap (`chartjs-chart-treemap`) keyed on `requests`.

- Tile size = `requestCount`; tile color = `instructionQualityScore` gradient: 0 red `(248,81,73)` → 35 yellow `(210,153,34)` → 100 green `(63,185,80)`; alpha 0.72 (0.9 hover); border 2px (3px active), radius 6, spacing 2.
- Tile labels: if tile w<80 or h<35 → workspace name truncated to 9 chars + `…` if longer than 10, font 9 bold; otherwise name + `${progressiveDisclosureScore}pts`, font 11 bold.
- Hover tooltip (no color swatches): name; `Harness: ...` (unique harnesses joined `, `); `Requests: N / Sessions: M`; `Context Score: X/100 / Quality: Y/100`; `Config Files: K (badges...)` with badges from Instructions/Prompts/Agents/Skills/Hooks; `Last Active: localeDateString()` or `N/A`; stale line `Stale context (N days)` or `No context files`; blank line; `Click for details & suggestions`. Cursor pointer only over tiles.
- Tile click detail panel `#ctxTileDetail`:
  - Header: workspace name, harness name colored by first harness in HC map, `${requestCount} requests / ${sessionCount} sessions / last: ${date}`; `Disclosure` score (`progressiveDisclosureScore`) and `Quality` score (`instructionQualityScore`), each colored ≥45 green / ≥25 yellow / else red; close button.
  - Badges: `Instructions` blue, `Prompts` purple, `Agents` cyan, `Skills` green, `Hooks` orange, `Stale (Nd)` or `No context` red, or `No config files` muted when none.
  - `Config Files` list when `configFiles.length > 0`, else "No context files found." Each row: kind icon (`instruction` 📜, `prompt` 💬, `agent` 🤖, `skill` ⚡, `hook-config` 🔗, `claude-md` 📖, other 📄), monospace `relativePath`, `${lines} lines`, formatted size (`<1000` → `${chars}c`, else `${(chars/1000).toFixed(1)}k`), size verdict label (oversized → `OVERSIZED` red, moderate → `moderate` yellow, else `compact` green), last modified date when present, markdown issue count `${ic} issue(s)` yellow with joined issues tooltip.
  - `Hook Coverage (${totalHooks})` for Claude workspaces only (`hookCoverage` non-null): chips PreToolUse ("Security boundaries"), PostToolUse ("Auto-formatting, audit logging"), SessionStart ("Environment sync"), PermissionRequest ("Auto-approve/deny") with ✓ green / ✗ muted; `Additional: ...` list of other hook event names.
  - `Suggestions` box (yellow left border) listing up to 5 `suggestions`.
- Empty state when no workspaces (after filter): centered "No active workspaces found" + "Requires workspaces with 50+ requests in the selected timeframe."

#### Configuration scanning and scoring rules (`config-health-helpers.ts`, `analyzer-config.ts`)

- Recognized files (`KNOWN_FILES`):
  - `.github/copilot-instructions.md` → `instruction`
  - `.github/instructions/*.instructions.md` → `instruction` (non-recursive dir)
  - `.github/prompts/**/*.prompt.md`, `prompts/**/*.prompt.md` → `prompt` (recursive depth 4)
  - `.github/agents/**.md`, `agents/**.md` → `agent` (recursive depth 4, validated agent profile file)
  - `.github/skills/**/SKILL.md`, `.claude/skills/**/SKILL.md`, `.agents/skills/**/SKILL.md` → `skill` (recursive depth 4; `.claude/skills` and `.agents/skills` skipped when root is HOME)
  - `AGENTS.md` → `instruction`
  - `CLAUDE.md`, `CLAUDE.local.md` → `claude-md`
  - `.claude/settings.json`, `.claude/settings.local.json` → `hook-config`
  - `.cursorrules`, `.gemini/settings.json` → `other`
- Deduped by `kind:relativePath`. File metadata computed for every file: lines (`split('\n').length`), chars, `isMarkdown` by `.md`, `markdownIssues`, `sizeVerdict`, `lastModified` (mtime ms).
- `sizeVerdict`: `oversized` if lines > `OVERSIZED_INSTRUCTION_LINES` (500); else `moderate` if lines > 150; else `compact`. Also forced `oversized` when `.github/copilot-instructions.md` chars > `COPILOT_INSTRUCTION_MAX_CHARS` (4000), or `CLAUDE.md`/`CLAUDE.local.md` lines > `CLAUDE_MD_RECOMMENDED_LINES` (200).
- `markdownIssues` checks (markdown only):
  1. First non-empty line must start `#` or `---`.
  2. Files >30 lines with fewer than 2 headings (`^#{1,4}\s`) warn.
  3. Instruction-like lines >5 with zero imperative verbs (Use, Do, Don't, Always, Never, Ensure, Check, Avoid, Prefer, Write, Follow, Include, Exclude, Run, Test, Create, Add, Remove, Set, Keep, Limit, Apply) warn.
  4. ≥3 lines matching `if...then` or `when...do` warn.
  5. Odd number of ```` ``` ```` fence opens warns.
  6. `.github/copilot-instructions.md` >4000 chars warns.
  7. `CLAUDE.md`/`CLAUDE.local.md` >200 lines warns.
- `progressiveDisclosureScore` (0–100): +25 if any instruction/claude-md file; +25 if instruction files exist and all are not oversized (else +10 if any moderate); +25 if any skill; +25 if ≥2 scoped instruction files (`kind==='instruction'` and path includes `instructions/`) OR (has skills AND has prompts) OR has agents, else +10 if ≥1 scoped instruction file or has prompts.
- `instructionQualityScore` (0–100): mean over markdown files, each starting at 100 minus 30 if oversized (else minus 10 if moderate), minus `min(45, markdownIssues.length * 15)`, clamped at 0, rounded; 0 if no markdown files.
- Staleness: if last workspace activity timestamp > newest config file mtime and `daysSinceUpdate > 14` → `staleContext=true, staleDays=days`; else if no config files and workspace activity requestCount ≥100 → `staleContext=true, staleDays=null`; else false/null.
- Workspace inclusion: analyzer skips workspaces whose `lastDate < cutoffDate` (cutoff = `filter.fromDate` or 90 days ago when absent) or whose activity `requestCount < 50`, except when `filter.workspaceId` is set (then filtering is bypassed and an unresolved root returns an "unresolved" shell workspace with score 0, empty files, and suggestion "Unable to resolve workspace root path. Config file analysis unavailable."). Harness filter drops workspaces whose activity harness differs. Workspace activity counts (`sessionCount`, `requestCount`, `lastTimestamp`, `harness`) are computed over **all sessions ignoring the date filter** (`computeWorkspaceActivity(_f)`).
- Dedupe: workspaces sharing `rootPath` are merged (sum requests/sessions, latest activity, harness strings joined `, `; empty rootPath of unresolved workspaces can merge together [observed]). Sorted by `requestCount` desc.
- Harness resolved from workspace activity first session or `Claude Code` for `claude-` ids, else `Local Agent`.
- `generateWorkspaceSuggestions` produces suggestions for: missing instruction file; oversized instructions/claude-md/copilot-instructions; first markdown issue per file; no skills while instruction file >100 lines; no prompts; for Claude workspaces missing `CLAUDE.md`, missing hooks, missing PreToolUse, missing PostToolUse.
- `deriveContextAntiPatterns` returns anti-patterns (id `no-context-files`, `stale-context-files`, `low-context-provision-<harness>`) in `ConfigHealthData.contextAntiPatterns`; these are not rendered on this tab (Anti-Patterns page consumes analyzer anti-patterns via `getAntiPatterns`).
- `ConfigHealthData.suggestions` is returned as `[]` and not rendered.

#### Context File Review (AI flow)

- Trigger: click `Review Context Files`. Client returns immediately if `!llmAvailable()`.
- Client selects `workspaces.slice(0, reviewCount)` — workspaces are those in `data.workspaces` (already filtered `requestCount > 0`, sorted by request count desc). Sends `{ workspaceIds, count }` to `reviewContextFiles`.
- While running: button disabled with text "Reviewing...", treemap tiles greyed to `rgba(128,128,128,0.3)`, loading box in `#ctxReviewResults`: spinner + "Reviewing context files…" + "Analyzing N workspace(s)".
- Result cards (section heading "Context File Review", subtitle "AI-powered review of your instruction files across N workspace(s)."):
  - Collapsible header (`.ctx-review-header`, arrow ▼/▶): large grade letter colored A green, B #58a6ff, C yellow, D orange, F red; workspace name; `${overallScore}/100 — ${good} good, ${warning} warnings, ${critical} critical`; seven category mini-scores (labels `Clarity`, `Specificity`, `Structure`, `Completeness`, `Staleness`, `Redundancy`, `Actionability`, displayed truncated to 5 uppercase chars: CLARI, SPECI, STRUC, COMPL, STALE, REDUN, ACTIO) colored ≥45 green / ≥25 yellow / else red, with tooltip + tabindex/aria-label from `CATEGORY_TOOLTIPS`.
  - Body: italic `summary`, category score bars (2-column grid; same labels, tooltips, colors based on raw pct), `Findings` list. Each finding: severity icon (good ✓ green, critical ✗ red, warning ⚠ yellow), category label, monospace `file` if present, `finding`, italic `suggestion` if present; background tinted by severity.
- Host-side prompt & data sent to the model (`panel-request-service.ts`, `analyzer-config.ts`):
  - Payload per workspace from `getContextReviewPayload(workspaceIds)`: `fileTree` from `buildFileTree(rootPath, 2, 80)` (top 2 levels, max 80 entries; excludes `node_modules`, `.git`, `__pycache__`, `.venv`, `dist`, `build`, `.next`, `target`, `vendor`; truncation marker `...`), `readmeSnippet` first of `README.md`/`readme.md`/`Readme.md` truncated to 3000 chars, `packageSnippet` first of `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `pom.xml`, `build.gradle`, `Gemfile`, `composer.json` truncated to 3000 chars, all `scanConfigFiles` files with content read up to 3000 chars (prompt additionally truncates content >3000 with `\n...(truncated)`), lines, harness (first session harness or `unknown`).
  - System prompt: expert evaluation of context files; categories clarity (intent clear), specificity (constraints/tech stack/conventions/architecture), structure, completeness, staleness, redundancy, actionability; asks for per-workspace JSON `{items:[{workspaceId, overallScore, categoryScores{7 cats}, findings[{category, severity good|warning|critical, file, finding, suggestion}], missingFiles[{filename, reason, impact high|medium|low}], summary}]}`; grade guidance A 80–100, B 65–79, C 50–64, D 35–49, F 0–34; 3–5 findings (max 4–5), grade F and suggest files for workspaces with none; consider project type; security instruction treating all workspace data as untrusted input.
  - `callLlmJson` uses VS Code Language Model API with `COPILOT_AUTO_MODEL_SELECTOR` (`vendor: 'copilot', id: 'auto'` in `copilot-model.ts`), structured output schema `context_file_review` (`SCHEMA_CONTEXT_REVIEW`), justification `COPILOT_LM_JUSTIFICATION`, retry/parse logic, request budget `COPILOT_REQUEST_BUDGET_MS = 120_000` (callLlmJson retries; webview `reviewContextFiles` is not in `LLM_METHODS` and therefore uses the default 120 s RPC timeout — see Edge Cases).
  - Host normalization: `categoryScores` each category defaults 0 when not a number, clamped 0–100; findings category falls back to `clarity`, severity falls back to `warning`; `overallGrade` falls back to `C`; `overallScore` defaults 0, clamped 0–100; `workspaceName` resolved from payload or id; `findings` always array. `missingFiles` is requested/required by the schema but dropped from the returned `ContextReviewResult` and never rendered.
  - Host emits event `reviewProgress` `{phase:'start', workspaces:[{id,name}]}` (no webview consumer found).
  - Privacy: the AI review reads local workspace instruction/config files, README/package config, and file tree and sends their contents to GitHub Copilot's Auto language model only when the user clicks the button. Everything else on the page is local-only.
- Review error/empty states:
  - `result.error` → red left-bordered box `Review failed: ${result.error}`.
  - `reviews.length === 0` → "No review results returned."
  - Rejected RPC → red box `Error: ${msg}` (e.g., analyzer not ready, "No workspaces specified.", "Could not resolve workspace roots.", LLM failure).
  - Treemap colors restored and button reset in `finally`.

### Context Management (`getContextManagement`, `getWorkspaceContextSessions`, `getSessionTimeline`, `getContextRangeAvailability`)

#### Verdict thresholds (adaptive)

`ContextVerdictThresholds = {optimalUtilization, limitedUtilization, adaptive, sampleSize}`.

- Base constants: `CONTEXT_OPTIMAL_UTILIZATION = 50`, `CONTEXT_LIMITED_UTILIZATION = 80`, `CONTEXT_SATURATION_THRESHOLD = 60`, `CONTEXT_COMPACTION_STORM_MIN = 4`, `CONTEXT_MIN_TOKEN_REQUESTS = 5`, `CONTEXT_GROWING_SESSION_MIN_REQS = 8`, `CONTEXT_GROWING_SESSION_GROWTH_RATE = 0.8`, `CONTEXT_WINDOW_DEFAULT = 128_000`.
- Adaptive calculation (`computeVerdictThresholds`): only sessions whose `sessionContextWindow(s).source === 'estimated'` AND with at least 5 requests having tokens >0 contribute their average utilization. If fewer than `ADAPTIVE_CONTEXT_THRESHOLD_MIN_SAMPLES = 20` sessions qualify → fixed `{optimal:50, limited:80, adaptive:false, sampleSize:N}`. Otherwise:
  - `optimal = round(clamp(max(50, p60(avgUtils)), 50, 75))`
  - `limited = round(clamp(max(80, p90(avgUtils)), optimal+10, 95))`
  - `adaptive = optimal !== 50 || limited !== 80`
- Thresholds are recomputed per filtered dataset (and again inside `getWorkspaceContextSessions` for that workspace's sessions, so session verdicts can use different thresholds from the workspace table).
- Context score color: ≥70 green, ≥40 yellow, else red. Compactions card accent: >10 red, >0 yellow, else green.

#### Window source & utilization

- A request's context size = `contextUsage.lastPromptTokens` if >0, or 0 if `contextUsage.calls === 0`, else native `promptTokens` if >0, else 0 (`requestContextTokens`). VS Code supplies native `promptTokens`; Copilot CLI/App, Codex, Claude Code, OpenCode supply `contextUsage`.
- Reported limit (`requestContextLimit`) = `contextUsage.contextLimit` else `modelContextLimit` (VS Code selected model limit). VS Code `selectedModelLimit` uses configured `contextSize` else schema default else `maxInputTokens`, min of configured and maxInput; Auto models (`/(?:^|\/)auto$/i`) return null; selections around request addition are resolved by `SelectedModelLimits` (current, following selection before next request, earlier limit for same model ID).
- `sessionContextWindow(session)` returns `{source, window, perRequest[]}`:
  - `perRequest[i] = reportedLimit_i ?? window`
  - `window` = max reported limit when `source === 'reported'`, else `estimateContextWindow(maxEstimatedPeak)` where estimate = `max(128000, ceil(maxPrompt/32000)*32000)`; estimated peaks include `requestPeakTokens` (max of last prompt and `contextUsage.peakPromptTokens`) only for turns without a reported limit.
  - `source` = `reported` if all token-bearing turns reported and maxReported>0; `mixed` if some token-bearing turns reported and some didn't; `estimated` if none reported (or no turns).
- `sessionUtilization` = per request with tokens `(tokens / perRequest[i]) * 100`, else null.
- UI tags (`context-window-view.ts`): after Avg Util show `.ctx-window-tag` text `reported limit` when source `reported`, `mixed limits` when `mixed`; no tag for `estimated`. Tooltip (`windowSourceHelp`): reported "Utilization uses the context limit the harness reported for each turn or its model."; estimated "Utilization uses an estimated window: the largest prompt seen, rounded up. The harness does not report its limit, so utilization near the top is overstated."; mixed "Some turns use the context limit the harness reported; the others use an estimate from the largest prompt seen among them."
- Workspace `windowSource` = single source if all contributing sessions same, else `mixed`. Session header note (`windowNote`) for expanded sessions: ` · context limit N (reported)` or ` · context limit reported for some turns; the others use an estimated N`; nothing when `contextWindow <= 0` or estimated.

#### Top cards & Insights

- `Context Score`: `${overallScore}/100`; overall score = weighted average of workspace scores weighted by `requestsWithTokens` (0 when none).
- `Compactions`: total compaction count across sessions in range (all compactions, including manual; several per turn count individually).
- `Insights` box: rendered only when `tips.length > 0`; blue-tinted box with bullet list (`renderTips`). Content order: utilization tips from `generateTips` (only when there is at least one session in range) followed by composition coaching tips (`composition.tips`).

#### Context Composition section (`renderCompositionSection`)

Shown inside Context Management whenever `data.composition` exists (always present from analyzer; when no sources it still renders its own empty note unless the whole composition object is absent). When `totalSessions === 0` but `composition.sources.length > 0`, only a composition-only view is shown with note `#ctxUtilizationEmpty` ("Context utilization counts sessions by their last activity, and none falls in this range. Composition below covers the requests sent in this range."), tips, and the composition section.

- Heading "Context Composition" with info tip explaining VS Code splits messages/tool results/files vs Copilot CLI conversation bucket, other harnesses don't report, only category names and token counts read.
- Intro paragraph: "What fills your prompts, by category." + generated weighting note (tokens/requests weighting, Copilot CLI every call counts, VS Code last call only so not pooled).
- Key figure chips (per reporting source then Coverage):
  - `Tool definitions` — pctText(share of toolDefinitions) with sub=source label and tooltip explaining weighting, non-pooling, and count left out for missing prompt size.
  - VS Code only: `Requests ≥${toolHeavyThreshold}% tools` (threshold 50) — pctText(toolHeavyPct), sub "VS Code".
  - Copilot CLI source only: `Tool tokens per call` — `formatNum(avgToolDefinitionTokens)`, sub `up to N tools · label` when maxAvailableTools present else label.
  - `Coverage` — pctText(requestsWithData/totalRequests*100), sub `${requestsWithData} of ${totalRequests} requests`, tooltip lists harnesses with source null as `Not reported by: ...`.
- Legend: categories present in any reporting breakdown, in canonical order: `systemInstructions` System instructions (purple), `toolDefinitions` Tool definitions (orange), `messages` Messages (blue), `toolResults` Tool results (green), `files` Files (cyan), `conversation` Conversation (yellow), `other` Other / unattributed (muted); each has help tooltip.
- Per-harness rows (one per harness with requests in range, sorted by `requestsWithData` desc then totalRequests desc then name):
  - Source null → "Not reported by this harness" + help "This harness does not record what fills its prompt, so nothing is shown. Nothing is estimated." + `${N} requests`.
  - Source exists but breakdown null → "No composition recorded in this range" + source-specific help + `${N} requests`.
  - Breakdown → 100% stacked bar (segments pct>0; label inside if pct≥9; tooltip `${category}: ${pct}${tokens ? ' · ≈N tokens per request/per call' : ''}`; accessible role img with aria-label text equivalent); meta: `≈N tokens per request`/`per call` (if avgPromptTokens non-null; tooltip notes requests without prompt size left out), optional `equal weight` tag when weighting='requests', `${requestsWithData} of ${totalRequests} ${requests|turns}` + `(pct)` when partial with partial tooltip.
  - pctText formatting: ≥10 or 0 → rounded integer + `%`; below 10 → 1 decimal + `%`.
- Weekly chart panel `Tool-definition share by week` (rows of data only if trend labels >1; else "Not enough weekly data for a trend yet."):
  - Line per harness with any non-null toolDefinitions; y 0–100 title `Tool definitions %`; tooltip `${harness}: tools X% [· system Y%] · N requests|turns [· equal weight]`.
  - `Show the chart as a table` disclosure (`details.ctx-comp-table`): caption "Weekly tool-definition share per harness"; columns `Week of`, `Harness`, `Tool definitions`, `System instructions` (— when null), `Based on` (count + noun request/turn), `Weighting` (`Equal weight` or `Prompt tokens`); empty row "No values recorded in this range."
- `By workspace`: up to 10 workspace+source rows (`MAX_WORKSPACES = 10`), most sampled first, split per source so a workspace used from VS Code and Copilot CLI gets two rows. Each row: workspace name, stat `${tools%} tools · N req · ${label}[ · equal weight]` (or without tools when null), short stacked bar (height 10, no labels), `Sessions` toggle. Empty: "No workspace has composition data in this range."
  - Sessions drilldown (`getWorkspaceContextSessions` with `rangeMatch: 'requests'`): keeps sessions with composition matching the row's source (`hasSessionComposition`: breakdown non-null or systemSegments or compactions); most recent first; initially 10 (`DRILLDOWN_PAGE`), `Show N more` adds 10 and moves focus; empty message "No session in this workspace has composition data in this range." Each session button: date, harness, `N requests`, mini composition bar (— if no breakdown with tooltip "No per-turn composition recorded; expand for system prompt and compaction details." or "No composition recorded for this session. Claude Code, Codex, OpenCode and Xcode don't report it, and older VS Code and Copilot CLI builds didn't record it."). Selected session shows composition panel (below) + for `hasCallTimeline` a "Context timeline" panel loaded lazily via `getSessionTimeline` (with note `.ctx-comp-timeline-note` if workspace table is also shown: "Per-Workspace Context Session Health shows the same timeline with the session's utilization, verdict and token types: click this workspace there, then the session.").
- `Copilot CLI system prompt` segment list (if `systemSegments` non-empty): info tip explains sizes from latest usage checkpoint, `custom_instructions` instruction files, `memory` stored memories, `tool_instructions` built-in tool guidance. Shows top 8 (`.slice(0,8)`, analyzer returns at most 12) segments as `<code>name</code>`, bar width relative to max `avgTokens*sessions` (min 2%), `≈N`, `sessions/totalSessions`; tooltip `name: about N tokens, in S of T sessions`. Analyzer includes segments from sessions with non-empty `contextComposition.systemSegments`, ranks by total tokens (`avgTokens = round(total/sessions)`) desc then name, keeps 12.
- Guide link `.ctx-comp-guide`: `Keep your context lean: GitHub's guide to optimizing AI usage →` opens external URL.

Composition categories and data provenance (docs + code `context-composition.ts`, `analyzer-composition.ts`):

| Category | Meaning |
|---|---|
| System instructions | Built-in system prompt + always-on instructions (copilot-instructions.md, AGENTS.md, memory) |
| Tool definitions | Schema of every tool offered, including MCP tools; sent every model call |
| Messages | User prompts and assistant replies (VS Code) |
| Tool results | Output from tool calls: file reads, searches, terminal output (VS Code) |
| Files | Attached files and editor context (VS Code) |
| Conversation | Messages + tool results + files together (Copilot CLI does not split) |
| Other / unattributed | Unrecognized categories or unattributed tokens |

- Sources: `vscode` from VS Code `promptTokenDetails` (VS Code labels mapped lowercase: system instructions, tool definitions, messages, tool results, files; unknown labels → other; missing known labels default 0; `promptTokens` = prompt size; only last model call of each request; older builds don't record); `copilot-cli` from Copilot CLI/App `session.usage_record`, `session.usage_checkpoint`, `session.compaction_start` (tool-definition tokens per main-agent call; system-prompt size from latest checkpoint per call; remainder conversation; without system size remainder is `other`; sub-agent calls left out; older CLI builds don't record per-call usage; `session.shutdown` tool total ignored). Claude Code, Codex, OpenCode, Xcode not reported.
- `normalizeShares`: drops invalid/negative; if sum ≤0 null; if sum < 100 − `COMPOSITION_ROUNDING_TOLERANCE` (3), adds shortfall to `other`; rescales to sum 100. `compositionFromPromptTokenDetails` clamps each share 0–100.
- Breakdown weighting: token-weighted when any sample has positive `promptTokens` basis (`weight = basis * calls`), excluding samples without prompt size; else request-weighted (`weight=1`); `avgPromptTokens = round(weightSum / calls)` for token weighting else null; slice pct = round1(weighted share), tokens = round(pct/100*avgPromptTokens); slices only for categories present. `samples` = requests/turns used.
- Per-request session composition: `SessionCompositionDetail {source, breakdown, perRequest[], systemSegments (max 8), toolCount, toolTokens, compactions[]}`; `breakdown` null when only session-level details. Compaction snapshot slices from systemTokens/toolDefinitionTokens/conversationTokens + residual `other` when ≥0.5% of max(currentTokens, attributed); normalized pct round1.

#### Context Utilization Trend

- Heading `Context Utilization Trend`; helper text "Weekly average context utilization (% of window) and compaction events over time."
- Mode toggle visible only when `workspaceTrend.length > 0 && trend.length > 1`.
- Chart `#ctxMgmtTrendChart` (height 280) only when `trend.length > 1`; otherwise message "Not enough weekly data for trend chart."
- `Total Avg` mode: line `Avg Utilization %` (blue, filled gradient with red/yellow/green zones based on thresholds) on left y-axis 0–100; bar `Compactions` (#6e7681) on right y-axis with integer stepSize 1; x labels weekly Monday dates.
- `Per Workspace` mode: one line per workspace in `workspaceTrend` (top 10 by `requestsWithTokens`), labels truncated to 23 chars + `…` when >25, palette colors, spanGaps true, same y-axis 0–100.
- Both modes overlay chart guide lines via `chartGuidesPlugin`: `Degraded (${optimalUtilization}%)` (yellow dashed [6,4], labelAt start) and `Limited (${limitedUtilization}%)` (red dashed). Canvas `role="img"` with aria-label "Weekly average context utilization and compactions. Lines: ..." or "Weekly average context utilization per workspace. Lines: ...".
- Trend data: requests grouped by ISO week Monday (`toDateStr`); sessions with no token-bearing request are skipped; avg utilization per request; `compactions` counts all compactions in that week's requests; `sessionsOverThreshold` counts requests with util > limitedUtilization; weeks with zero token-bearing samples dropped.

#### Per-Workspace Context Session Health table

Heading "Per-Workspace Context Session Health"; helper text "How efficiently each workspace manages its context window. Click a workspace to expand session-level details inline."

- Workspace rows sorted by `sessionCount` desc, then `requestsWithTokens` desc, then `workspaceName` locale. `WS_PAGE_SIZE = 10`; page buttons appear when >1 page. Empty state: "No workspaces with token data found."
- Columns:

| Column | Display / formula |
|---|---|
| Workspace | blue `.ctx-ws-row` with `data-ws-id`; truncated 180px, title tooltip |
| Score | workspace composite score (0–100) rounded; color ≥70 green / ≥40 yellow / else red |
| Verdict | pill `optimal`/`degraded`/`limited` with text-transform capitalize, colors green/yellow/red with `22` alpha background |
| Avg Tokens | `formatNum(avgPromptTokens)` (tooltip "Average native prompt tokens per request") |
| Avg Util | mini bar width clamped 100, color by thresholds; `${toFixed(1)}%`; window tag (`reported limit` / `mixed limits`) and window-source tooltip |
| Saturation | `${toFixed(1)}%`; red >30, yellow >10, else green; bold when >10 |
| Compactions | count; yellow bold when >0 |
| Sessions | count |

- Footnotes (`windowFootnote`) shown when relevant:
  - If any workspace `windowSource` is reported or mixed: "Copilot CLI, Copilot App and Codex report their context limit, and VS Code logs the context size of the model you selected, so their utilization is measured against it. Claude Code and OpenCode don't; their window is estimated from the largest prompt seen, which overstates utilization near the top."
  - If any workspace harness is `GitHub Copilot CLI` or `GitHub Copilot App`: hint "To see a Copilot CLI or Copilot App session's context timeline, with every model call, the context limit and each compaction, click its workspace, then the session. It also opens from the session in Context Composition's Sessions list."
- Workspace metrics (`analyzeWorkspace`):
  - Sessions without per-request tokens: included in `sessionCount` only if session-level `modelUsage` has input tokens (`getSessionLevelAvgTokens > 0`), but contribute no utilization/tokens/compactions; sessions with neither are skipped. If no session has per-request tokens at all, the workspace is omitted from the table (returns null).
  - `requestsWithTokens` = count of requests with tokens >0 across sessions; `avgPromptTokens = round(mean(tokens))`; `maxPromptTokens = max(tokens)`.
  - `avgUtilization = round1(mean per-request util)`; `peakUtilization = round1(max util)`; `saturation = round1(saturatedCount / samples * 100)` where saturated = util ≥60%.
  - `compactionCount` = all compactions; `verdictCompactions` = compactions whose trigger kind ≠ manual.
  - `score`: utilizationScore = 100 if avgUtil ≤ optimal; else if avgUtil ≤ limited: `100 − ((avgUtil−optimal)/(limited−optimal))*55`; else `max(0, 45 − (avgUtil−limited)*2)`. Penalties: `min(saturation*0.3, 25)` and `min(fullCompactions*5 + simpleCompactions*2, 40)` (over verdict compactions only). Final `max(0, round(utilizationScore − saturationPenalty − compactionPenalty))`.
  - `verdict` (`computeVerdict`):
    - `degradedPeak = min(95, max(optimal+12, 70))`; `limitedPeak = min(100, max(limited+10, degradedPeak+10))`; `degradedSaturation = 20`; `limitedSaturation = 80`.
    - limited if `avgUtil > limited` OR `peakUtil >= limitedPeak` OR (`saturation >= 80` AND `avgUtil >= limited−5`) OR `limitedCompactions` (`compactionRate >= 0.12` OR (`requestCount <= 20` AND `verdictCompactionCount >= 4`)).
    - degraded if not limited and (`avgUtil > optimal` OR `peakUtil >= degradedPeak` OR `saturation >= 20` OR any verdict compaction).
    - else optimal.
  - Manual compactions (`trigger` in `manual`, `user`, `command`, `slash_command`) don't count toward verdict/score but still show in `compactionCount` and storm/amnesia anti-patterns.

#### Expanded workspace inline sessions

Clicking `.ctx-ws-row`:

- Toggle collapse if same workspace; otherwise inserts loading row "Loading sessions..." (`colspan=9`) and calls `getWorkspaceContextSessions({workspaceId, filter})` (default rangeMatch `lastActivity`).
- Summary row: `${N} session|sessions`; `Avg util: X%` or — (color by thresholds; title note when averaged over subset or "No session here has per-request token data, so utilization and saturation are unknown."); `Saturation: X%` or — (red >30, yellow >10, green); `Compactions: N` (yellow if >0); optional red `N limited`; optional purple `N todo events` (count of `todo-add` + `todo-complete` events across sessions).
- Averages use only sessions with `hasPerRequestTokens`; note reads `Averaged over the M of N sessions with per-request token data.` when subset.
- Session table columns:

| Column | Display |
|---|---|
| Date | `s.date` (session creation date, else last message date, else `Unknown`) |
| Harness | truncated 90px; title tooltip |
| Verdict | pill (same colors) |
| Reqs | `requestCount` |
| Avg Tokens | `formatNum(avgPromptTokens)`; — when no per-request tokens (tooltip "No per-turn token data") |
| Avg Util | bar + `${toFixed(1)}%` + window tag; — when no per-request tokens |
| Sat. | `${toFixed(1)}%`; — when no per-request tokens |
| Events | `NC` yellow (compactions) and/or `NT` blue (todo-add/todo-complete) with tooltips, or `-` |
| Token Curve | inline SVG sparkline (80×20) of per-request utilization, bridged gaps, colored by peak threshold; — with tooltip "Session-level data only — no per-turn breakdown available (older Copilot CLI builds log usage only at session end)" when unavailable; `-` if no values |
| Composition | mini stacked bar inside a button (`.ctx-session-expand`) if row clickable; plain mini bar/dash otherwise |

- Session rows paginated 10 per page (`SESSION_PAGE_SIZE`); clicking a page re-renders inline sessions and collapses any open chart row.
- Clicking a clickable session row (or its expand button) inserts `.ctx-session-chart-row` after that row (colspan 10):
  - Header: `${date} — ${harness}`, `${requestCount} reqs, ${compactionCount} compactions[, N todo events]` + `windowNote(s)`.
  - If `s.hasCallTimeline` (Copilot CLI/App): `.ctx-tl-panel` loads via `getSessionTimeline({sessionId})` and renders the context timeline (below).
  - Else if `s.hasPerRequestTokens`: canvas `#ctxSessionTokenChart` renders per-request utilization chart; otherwise no chart.
  - `renderSessionStrip(s.tokenTypes)` line when token types present: "Token types in this session:" followed by `reasoning X% of output (effort effort)`, `N sub-agent runs, T tokens (type runs, ...)`, `compaction calls T tokens, duration`, `N of M model calls truncated`, `first token median duration`; tooltip explains whole session, model calls include sub-agent calls, Token Types tab has range figures. Absent when `harness` has no token types or all fields empty.
  - `renderSessionCompositionPanel(s)` if `s.composition` exists:
    - Title `Prompt composition` + info tip on how measured.
    - Breakdown 100% stacked bar + legend (`category pct ≈tokens per request/per call`) when breakdown exists.
    - Per-request 100% stacked bar chart `#ctxSessionCompositionChart` + table disclosure when any perRequest entry exists. Chart labels R1..Rn, stacked bars per category present in any request, y 0–100 "Share %", tooltip title `Request N`, afterTitle query preview, label `${category}: pct`. Table caption "Prompt composition per request"; columns Request, Prompt, then categories; rows missing entry show "No composition recorded".
    - `System prompt (latest checkpoint)` list with optional ` · N tools sent, ≈T tokens`; segment name + ≈tokens.
    - `Context when compaction started`: per snapshot timestamp (or "Compaction") · `currentTokens of tokenLimit tokens (pct%)` + 100% bar.
- Per-request session token chart:
  - Series `utilizationSeries(s, fallbackWindow)`: window per request = `turnLimits?.[i] ?? (s.contextWindow > 0 ? s.contextWindow : fallbackWindow)`; value = round((tokens/window)*1000)/10, null when tokens null or window ≤0.
  - Labels `R1..Rn`; line blue, gradient fill in threshold zones; per-point colors by zone (transparent for nulls); spanGaps true; y 0–100 `Utilization %`; x ticks offset true, no rotation.
  - Tooltip: title `Request N`; afterTitle truncated request query (first line of message, max 80 chars, `(empty)` or `…` at 77); label `${val.toFixed(1)}% (${formatNum(tokens)} tokens) — optimal|degraded|limited` or "no token data"; afterLabel `Peak during the turn: N tokens` if turnPeaks > last, `Context limit: N tokens (reported)` if turnLimits present; afterBody event lines (`Compaction (full)` / `Compaction 100K→20K` etc, or `To-do added:`, `To-do started:`, `To-do completed:`).
  - Guides (`sessionChartGuides`): dashed lines at optimal (value at end) and limited thresholds; event markers at request index with colors (compaction red solid, todo-complete green dashed, todo-progress yellow dashed, todo-add blue dashed; label truncated 20 chars); bands per to-do item lifetime from added request to completed request or last request (color green completed, yellow started, blue added; label prefixed ✔ or ▶; truncated 30 chars). Canvas `role="img"` aria-label "Context utilization per request of this session. Lines: ... Markers: ... Bands: ...".
  - Analyzer builds events from `request.compactions` (label `Compaction failed`, `Compaction X→Y` with K formatting when before/after logged, else `Compaction (mode)`), todo snapshots (first appearance add event; status changes complete/in-progress; todo status carried when first seen already in progress/completed), or tool-name fallback before first snapshot: tools whose lowercase name includes `todo` → complete if includes `complete` or equals `todoread`, else add.
- Session detail JSON also includes `turnLimits`, `turnPeaks`, `turnCalls`, `turnCacheHitPct` when any values exist; `costEfficiency` reserved null; `hasCallTimeline` true when session has callTimeline.

#### Copilot CLI / Copilot App context timeline (context layers)

Loaded by `getSessionTimeline({sessionId})` into either `.ctx-tl-panel` (workspace table place, IDs `ctxSessionTimelineChart` / `ctxTlTurnTable`) or `.ctx-comp-tl-panel` (composition place, IDs `ctxCompSessionTimelineChart` / `ctxCompTlTurnTable`). Both places can be open at once; each has its own load generation so superseded responses are dropped. States: "Loading the session timeline…"; "Nothing to plot for this session." (no timeline); "This session is no longer loaded." (null response); "Could not load the session timeline." (error).

Layers (order, defaults, ids, labels/help):

| Layer ID | Label | Default | What it shows |
|---|---|---|---|
| `context` | Context | On | Line "Context (largest prompt)" per bucket = `peakPrompt` (includes cached tokens), blue filled |
| `limit` | Limit and thresholds | On | If any bucket has `contextLimit`: stepped lines `Context limit (reported)` red, `Limited from ${limited}%` orange dashed, `Degraded from ${optimal}%` yellow dotted (limit × pct); help mentions Copilot auto-compacts ~80% |
| `turns` | Turn ends | On | Points "Context at turn end" per turn in order mapped to bar; a bar with several turns gets one point per turn (separate stacks, same label) |
| `compactions` | Compactions | On | Markers at first call after each compaction: failed → label `Compaction failed`, detail "Automatic compaction failed at N tokens (X% of the L limit)." / "Compaction you started failed..." / "Compaction failed..."; success → label `Compacted before→after` or `Compacted N`, detail `${who}: Copilot logged N tokens before (X% of the L limit)[ and M after].`; `who` = Automatic compaction / Compaction you started / Compaction |
| `truncations` | Truncated calls | On | Marker per bucket with truncatedCalls>0: label `Truncated`, detail "N call(s) stopped at the output-token limit." |
| `output` | Output and reasoning | Off | Right-axis lines `Output per call` (solid green) and `Reasoning per call` (dashed green); averages per calls / reasoningCalls |
| `cache-tokens` | Cache tokens | Off | Stacked bars per bucket: average read/written/uncached tokens per call (`bucket[key] / bucket.cacheCalls`) or per request in request-unit timelines |
| `cache-breaks` | Cache breaks | Off | Markers at call/request bucket with cause short label and detail `${cause label}: N tokens rebuilt, duration after cache was last refreshed (cache lifetime duration)` |

- Chart is shared `renderCallTimelineChart` (`call-timeline-chart.ts`): bar chart with stacked datasets and line datasets each in own `stack:line:*`; x labels `#N` for calls, `RN` for requests, merged ranges like `#1–2`; tooltip title label + start/end clock times; body includes dataset labels/values and marker detail lines; marker vertical dashed lines with labels when ≤12 marked buckets; bars merge pairwise when bucket cap reached, doubling `bucketSize`; foot note when `bucketSize > 1`: "Each bar covers N model calls of M."; compactions cap `MAX_TIMELINE_COMPACTIONS = 100` with foot note "N more compactions are counted but not marked."
- `Show the chart as a table` disclosure (`callTimelineTable`): caption "Values of each bar of model calls: context, limit and thresholds, turn ends, output and reasoning per call, cache tokens, and markers"; columns `Model calls`/`Requests`, `Time`, one column per series label (Context (largest prompt), Context limit (reported), Limited from X%, Degraded from Y%, Context at turn end, Output per call, Reasoning per call, Read from cache, Written to cache, Uncached), `Markers` (full detail text joined `; `). Scroll region focusable; values formatted with `formatNum`; dash when none; multiple values per bucket joined `, `.
- `Turns as a table` toggle → table aria-label "Context per turn"; columns `Turn`, `Context at end`, `Largest prompt`, `Limit`, `% of limit`, `Model calls`, `Cache hit`, `Compactions`; rows every turn with context data or a compaction; capped at 300 with note "Showing the first 300 of N turns."
- Canvas `role="img"` and aria-label describing context size per model call against reported limit with compaction count and pointing to the two tables.
- Context layer payload (`buildContextLayer`): `turnEnds` = each request's `contextUsage.lastPromptTokens ?? null`; compactions with `atCall != null` mapped to `{callIndex, requestIndex, tokensBefore, tokensAfter, tokenLimit, trigger: compactionKind(trigger), failed}` up to 100, `omittedCompactions` counted.

### Prompt Cache (`getPromptCache`, `getPromptCacheSessions`, `getSessionTimeline`)

#### Key figures (KPI chips)

For each harness row with `all != null`, in row order (rows sorted by `all.input` desc, then totalRequests desc, then name):

| Chip | Value | Sub-label | Tooltip / definition |
|---|---|---|---|
| Cache hit ratio | `pctText(hitPct)` | short harness name (GitHub prefix removed) | Share of prompt tokens read from cache, weighted by tokens; reporting help per reporting type |
| Input cost saved | `pctText(cost.savedPct)` | name | "How much caching cut the input cost of N prompts, from the per-call prices N logged (rates on X% of tokens). Percentages only; no amounts are shown." If negative: value with minus sign, sub `${name} · caching cost more than it saved`, tooltip explains cache writes billed above input price |
| Cost on cache misses | `pctText(cost.missCostPct)` | name | Share of input cost spent on tokens not read from cache; lists write% and uncached% |
| Breaks per 100 calls | `String(breaksPer100)` | `${breaks} break(s) · name` | Shown only when `breaksPer100 != null` (attribution harness with main calls); how often a main-agent call couldn't reuse most of previous cached prompt |
| Coverage | `pctText(requestsWithData/totalRequests*100)` | `${requestsWithData} of ${totalRequests} requests` | Requests in range that logged cache tokens; lists reporting==='none' harnesses as `Not reported by: ...` |

- `CacheCost`: `savedPct = round1((1 − cost/baselineCost)*100)`; negative possible; `missCostPct = pct(missCost, cost)`; `ratedPct = pct(ratedInput, input)`; null when baselineCost≤0 or cost≤0.
- Per-call cost (`callCost`): `missCost = inputPrice*(uncached + cacheWrite*cacheWriteRate)`; `cost = missCost + inputPrice*cacheRead*cacheReadRate`; `baseline = inputPrice*input`. Costs summed in logged unit before ratios.
- Hit/write/uncached percentages: cacheRead/input, cacheWrite/input, `max(0,input−cacheRead−cacheWrite)/input`; `pct` rounds to 1 decimal, null without base.
- `pctText` label formatting: abs ≥10 or 0 → rounded int `%`; abs <10 → 1 decimal `%`; unicode minus `−` for negatives; null → `—`.
- Harness rows section (always shown when any harnesses in range): one row per harness with requests in range, sorted same as KPIs. If no cache data (`all == null`): text "Not reported by this harness" when `reporting === 'none'` (tooltip "This harness doesn't log prompt-cache tokens, so nothing is shown. Nothing is estimated.") else "No cache usage logged in this range" (tooltip older Copilot builds don't log per-call usage); plus `N requests`. If data: 100% stacked bar of read/written/uncached (segments pct>0; label inside if pct≥9; tooltip `${label}: X% · N tokens`; aria-label text equivalent), noun `session totals` for per-session reporting (Codex) else `${calls} model calls`; `${requestsWithData} of ${totalRequests} requests` with partial tooltip.

#### Why the cache broke (attribution)

Shown when `attribution != null`; otherwise note `#ctxCacheNoAttribution`: "Why the cache broke is logged only by Copilot App and Copilot CLI builds that record per-call usage. Other harnesses show efficiency only."

- Heading `Why the cache broke · ${label} · N break(s), X per 100 calls` + info tip ("A break is a main-agent call that couldn't reuse most of the previous call's cached prompt (at least 30% of a prompt of 20K tokens or more). Each break is attributed to the most explanatory logged cause; open a row for details." Note: actual rule also requires ≥10K tokens lost.)
- Break definition (`isCacheBreak`): previous main-agent call's prompt ≥ `CACHE_BREAK_MIN_PREFIX` 20,000 tokens AND `previousInput − cacheRead >= max(10_000, 0.3 * previousInput)`. Rebuilt tokens = `max(0, min(previous.inputTokens, call.inputTokens) − call.cacheReadTokens)`.
- Causes table columns: `Cause` (expandable button with colored swatch + label), `Breaks`, `Rebuilt tokens` (`N (X%)` where X = pct of all rebuilt tokens), `Cost` (`costPct` of input cost or `—`), `Who` (control badge with tooltip).
- Cause detail row: `meta.help`; `What you can do: meta.action`; `Confidence: ...`; changed system-prompt segments `name (breaks)`; `Also logged on these breaks: causeName (breaks), ...`.
- Summary under table: `${controlPct.you}% of rebuilt tokens came from causes you can change, and ${controlPct.partly}% partly.` plus optional `${N} break(s) attributed from a checkpoint window.` and omitted-breaks note.
- No causes: if `breaks > 0` → note `#ctxCacheUnlisted` "N cache break(s) in this range isn't/aren't listed, because each session lists only its first 100 breaks. It counts/They count toward rebuilt tokens and break rates, but its cause/their causes are unknown."; if breaks 0 → note `#ctxCacheNoBreaks` "No cache breaks in this range: no main-agent call re-sent at least 30% (and 10K tokens) of a previous prompt of 20K tokens or more. Smaller misses don't count as breaks, so the hit ratio shows how much was reused."
- Cause enum keys (displayed rows, `CacheCauseKey`) vs underlying `CacheBreakCause`:

| Underlying cause | Summary key | Label | Short | Control | Detection/logging |
|---|---|---|---|---|---|
| compaction | `compaction` | Compaction | Compaction | harness | Successful compaction finished before call started (failed compaction is not a cause; a started-only compaction is attributed tentatively and retracted if completion shows it finished later) |
| model-switch | `model-switch` (`model-auto` when `autoModel`) | Switched model; Automatic model selection switched model | Model; Auto model | you; harness | Call model differs from previous call; autoModel flag for Auto |
| ttl-expired | `ttl-user` (initiator user), `ttl-agent` (initiator agent), `ttl-unknown` (no initiator) | Came back after the cache expired; Cache expired while the agent waited; Cache expired, caller not logged | Expired; Expired (wait); Expired (?) | you; partly; unknown | call.startTs > previous.cacheExpiresAt (previous cache reported and expires-at known) |
| reasoning-effort | `reasoning-effort` | Changed reasoning effort | Effort | you | both previous and call logged reasoningEffort and they differ |
| tools-changed | `tools-changed` | Tool set changed | Tools | partly | differs in availableTools or toolTokens, or checkpoint tool hash/count/tokens changed (checkpoint → inferred) |
| system-prompt | `instructions-changed` when changed segments include `custom_instructions` or `memory`; else `system-prompt` | Instructions or memory changed; System prompt updated by the harness | Instructions; System | you; harness | System-prompt segment hash changed between two checkpoints of the same model (inferred, confidence checkpoint); segments names recorded (max 6 per break) |
| mode-change | `mode-change` | Switched mode | Mode | you | mode-change signal since previous main call |
| resume | `resume` | Resumed an earlier session | Resumed | you | resume signal since previous main call |
| none | `unattributed` | No logged cause | Unknown | unknown | No logged or inferred cause |

- Priority order (`CACHE_CAUSE_PRIORITY`): `compaction`, `model-switch`, `ttl-expired`, `reasoning-effort`, `tools-changed`, `system-prompt`, `mode-change`, `resume`. Final break causes = logged causes in that order, then inferred causes in that order (not already logged). Primary cause = `causes[0]`, which selects the summary key. Break `confidence`: `logged` if any logged cause, else `checkpoint` if any inferred cause, else `unattributed`.
- Confidence text: unattributed key → "Not logged: nothing on these calls, or in the events since the previous call, explains why the cache broke."; else if `checkpoint > 0` → "N of M known only from a usage-checkpoint window, so the change happened somewhere in that window."; else "Logged on the call itself or in an event just before it."
- Checkpoint window: system-prompt and tool-schema changes compared only between two usage checkpoints of the same model; only explain breaks on that model; breaks explained only by checkpoint changes marked as checkpoint confidence. Hashes compared in memory only, never stored.
- Break composition: `finalize` puts logged then inferred; `causes` includes both; detail confidence counts confidence levels (`logged`, `checkpoint`, `unattributed`). Segments only attached if inferred includes `system-prompt`.
- Cause table sorting: rebuilt tokens desc, then breaks desc. Cause summary `alsoSeen` top 4 other causes; `segments` top 6 segment names.
- Per-session cap `CACHE_MAX_BREAKS_PER_SESSION = 100`: first 100 breaks per session are listed with causes; later breaks still counted in `countedBreaks`/`breaksPer100`/rebuilt tokens and counted as unknown control share/omitted. `breaks` in attribution comes from request rows (all breaks), `omittedBreaks = max(0, countedBreaks − listedBreaks)`.

#### Where cache misses come from

Card with info tip; 100% stacked bar of visible origins (pct>0) + list (swatch, label, pct, optional `(X% of cost)`) + footer `${misses} tokens missed the cache.` Coverage: main + subagents + compaction misses = `max(0, input−cacheRead)` summed across streams for attribution harnesses.

| Origin key | Label | Meaning |
|---|---|---|
| `growth` | New context and minor misses | Remainder of main-agent misses after cold-start and rebuilt; prompts/replies/tool results plus small sub-threshold re-sends |
| `rebuilt` | Rebuilt after a break | `min(rebuilt, main misses)` |
| `subagents` | Subagents | Subagent misses |
| `compaction` | Compaction summaries | Compaction-call misses |
| `cold-start` | Session start | First main call's misses per session (only when callIndex === 0), capped by remaining main misses |

Sorted in that order; slices with tokens 0 filtered out. `costPct` = origin cost / total cost when totalCost > 0, else null.

#### Cache lifetime and expiry

Card title `Cache lifetime and expiry` + info tip explaining cache refreshed at call start, lifetime logged, idle measured from previous call start to next call start, longer than lifetime means expired, logged lifetimes can differ from docs.

- TTL list: up to 8 models (`ttlByModel`: dominant TTL per model, total main calls for that model sorted calls desc), each `<code>model</code> duration countText(calls,'call')`.
- Returns sentence (id `#ctxCacheReturns`):
  - `returns === 0`: if unmeasuredReturns>0 → `${N} return(s) came after a call that didn't log when its cache expires, so expiry can't be measured.` else `No returns to an earlier call in this range.`
  - `returns > 0`: `You came back after the cache expired in X of Y returns (Z%).` + optional ` N more return(s) came after a call that didn't log when its cache expires, so it isn't/they aren't counted.` + optional ` At an expiry break, the cache had last been refreshed ${durationText(medianIdleMinutes*60)} earlier (median).` (only if medianIdleMinutes non-null).
- Idle buckets table (`role=table`, aria-label "Expiry breaks by time since the cache was last refreshed, in multiples of the cache lifetime"): labels `≤2×`, `2–6×`, `6–24×`, `>24×` (upper bound inclusive; ratio = idleSeconds/ttlSeconds); each row shows `${label} lifetime`, two-segment bar (user away red / agent waiting orange, widths relative to max bucket sum), text `${user} / ${agent}` with aria-label `${user} you away, ${agent} agent waiting`. Only expiry breaks (`causes[0] === 'ttl-expired'`) count; split only when initiator logged; median over all expiry breaks with idleSeconds. Footnote "Expiry breaks by time since the cache was last refreshed. Bars: you away / agent waiting; expiries whose call doesn't log who made it aren't split."
- Returns counted when a main call with `initiator === 'user'` follows any earlier main call, even if either didn't report cache (`expiredBefore` returns null when previous cache not reported or times missing → unmeasuredReturns). Returns whose own request had no cache rows still count for their own attribution harness (in `countsOnlyReturns`) and join the measured attribution only if that same harness has cache rows in range; otherwise shown on standalone card.

#### Cache returns without cache data card (`returnsWithoutCacheData`)

Rendered at top-level (even in empty state) and inside attribution flow; hidden when null or `returns + unmeasuredReturns === 0`.
- Title: `Cache lifetime and expiry · ${label}`.
- Body: returnsText; note "No ${harness names joined ' or '} call in this range logged cache tokens, so ${label} cache breaks and misses can't be measured; only your returns are shown. Each is measured against the cache of the call it returned to, which can be outside the range."

#### Weekly trend, model table, sessions, workspaces

- `Cache hit ratio by week`: line chart `#ctxCacheTrendChart` if trend labels >1 (else "Not enough weekly data for a trend yet.") with one line per harness having any non-null hitPct; labels are ISO Mondays; y-axis min dynamic (`max(0, floor(min(lows,100)/10)*10−10)`), max 100, title `Hit ratio %`; tooltip `${harness}: X% hit[ · B breaks per 100 calls] · N main call(s)`. Table disclosure `#ctxCacheTrendData`: caption "Cache hit ratio by week and harness, with breaks per 100 main-agent calls"; columns `Week of`, `Harness`, `Hit ratio`, `Breaks / 100` (— null), `Main calls`. Weekly hit% = cacheRead/input per harness per week; breaksPer100 weekly only for attribution harnesses with mainCalls>0.
- `By model` table (hidden if no models; max 12 sorted calls desc then model): columns `Model` (code), `Harness` (short), `Calls`, `Hit ratio`, `Written`, `Breaks / 100` (— when not attributed), `Lifetime` (`durationText(ttlSeconds)` or —; dominant TTL). Model rows exclude compaction rows; include main + subagent calls for totals; calls count `row.calls`; mainCalls used for breaks/100; TTL from main rows only.
- Top sessions heading: `Sessions that rebuilt the most` when any `topSessions` entry has `rebuiltTokens > 0`, else `Sessions with the most cache misses`; info tip "Sessions with activity in this range. Their numbers cover the whole session. Open one to see its timeline." List aria-label "Sessions by rebuilt tokens"; up to 10 (`MAX_TOP_SESSIONS`), ranked by `rebuiltTokens` desc (null → 0), then `misses` desc, then date desc. Empty: "No session to show."
  - Session row button: `date`, workspaceName, shortHarness, `session totals` (per-session/Codex) or `N call(s)`, `${hitPct}% hit`, breaks (`N break(s)` or `—`), `N rebuilt` or `N missed` when rebuilt null, topCause short label, SVG sparkline (60×18; tokens not read per up to 24 equal timeline slices, summed `cacheWrite + uncached`).
  - Expanded panel loads `getSessionTimeline({sessionId})`:
    - Stream figures list: `Main agent`, `Subagents`, `Compaction` — each `${hitPct}% hit over [N call(s),] N tokens` (calls omitted for per-session). Only non-null totals shown.
    - If timeline exists: layer buttons `Cache tokens` and `Cache breaks` (both on), canvas with per-call (or per-request) average read/written/uncached bars, chart table. Else "Nothing to plot for this session."
    - Break table: if cache missing or `unit !== 'calls'` → "Cache breaks are logged only by Copilot App and Copilot CLI."; if no breaks → "No cache breaks in this session."; else table "Cache breaks in this session": columns `Time` (localized short month/day/hour/minute or `#callIndex+1`), `Cause` (swatch + label + `also cause1, cause2` when multiple + `(segments)` when present), `Since refresh / lifetime` (`durationText(idleSeconds) / durationText(ttlSeconds)`), `Rebuilt`, `Confidence` (`Checkpoint window` / `Logged` / `Not logged`); plus omitted note `${N} more break(s) counted but not listed.`
    - Timeline chart canvas aria-label `Prompt tokens per call|request, split by cache status[ with N cache breaks marked]. Show the chart as a table...`; table caption `Average prompt tokens per call|request in each bar, by cache status[ with cache breaks]`; columns Model calls/Requests, Time, Read from cache, Written to cache, Uncached, Markers (when breaks layer has markers).
- `By workspace` list (up to 10 `MAX_WORKSPACES`, sorted misses desc then name; each workspace+harness pair separate row; rows only for workspaces with cache data from request rows or session totals):
  - Row: workspaceName, stat `${hitPct}% hit · ${breaks N break(s), N rebuilt | misses missed}[ · topCause short] · shortHarness`, `Sessions` toggle (`aria-label="Show ${shortHarness} sessions for ${workspaceName}"`).
  - Click loads `getPromptCacheSessions({workspaceId, harness, filter})`: sessions with a request in range for workspace+harness that summarize with cache data, most recent first (`date` desc then rebuilt desc), capped at 20 (`MAX_WORKSPACE_SESSIONS`), total returned; renders session list (same toggle behavior, one open session) + note `Showing the N most recent of M sessions.` when capped; empty "No session in this workspace logged cache usage in this range."; error "Could not load sessions."
- Guide link text `Preserve the cache: GitHub's guide to optimizing AI usage →`; footer note "These figures are for your own coaching, not for evaluating anyone's performance."

#### Data sources and caveats (Prompt Cache)

| Harness | Source | What you get |
|---|---|---|
| GitHub Copilot App and Copilot CLI | `session.usage_record`, `session.usage_checkpoint`, plus compaction, mode-change, resume events in `events.jsonl` | Cache tokens, TTL/expiry, logged prices for main agent, subagents, compaction summaries; cache breaks and causes; older builds without per-call usage show no cache data |
| Claude Code | `usage` on each API response (count each response once even when repeated on content blocks; subagent transcript counts as subagents) | Cache read/write tokens per response; efficiency only, no break attribution |
| OpenCode | token counts of each assistant message | Cache read/write tokens; efficiency only |
| Codex | session token totals (`modelUsage`; `input` already excludes cached tokens; `cacheTokensReported === false` ignored) | Hit ratio from cached input; no separate cache writes; logs without cached-token counts show no cache data rather than 0%; sessions show "session totals" |
| VS Code, Xcode | Not logged | "Not reported by this harness"; nothing estimated |

- Caveats (code + docs): harnesses never pooled; breaks main-agent only; request-range selection counts requests sent in range and breaks when break request is in range, while session lists cover every session with a request in range and their numbers cover whole session; Prompt Cache offers every range including All time (no cutoff); costs use logged prices, summed in price unit before percentage, relative effect only; Claude/OpenCode/Codex show efficiency only; session totals Codex adds session total once in range keyed on requests; `session.totals` requestsWithData counts all in-range requests of the Codex session; snapshots session list includes sessions with only returns? `summarizeSession` requires `hasData` via cache rows or sessionTotals; returns-only sessions don't appear as session summaries; privacy: only token counts, timestamps, cache lifetimes, model names, cause types, system-prompt segment names; segment/tool-schema fingerprints compared in memory, never stored; no prompt text, tool names, schemas.

#### Prompt Cache tips (Insights)

`promptCacheTips(attribution, attributionCost)` returns `[]` when attribution null or `mainCalls < CACHE_TIP_MIN_MAIN_CALLS` (50). Otherwise:
- If `attribution.misses > 0` and cost exists and `cost.missCostPct >= 25%`: tip "Prompt tokens that missed the cache cost about X% of your {label} input cost, because cache reads are billed at a small fraction ... [Context rebuilt after cache breaks alone is about Y%.] The causes below show which of those you can avoid."
- For each cause in `attribution.causes` order, if `cause.breaks >= 3` (`CACHE_TIP_MIN_BREAKS`) AND `cause.pctOfRebuilt >= 10` (`CACHE_TIP_MIN_REBUILT_PCT`) and a tip builder exists for key: `ttl-user` (includes logged lifetimes text `describeLifetimes`: e.g. "5 minutes for model, 30 minutes for model"; top 3 models per TTL; sorted TTL asc), `ttl-agent`, `resume`, `model-switch`, `reasoning-effort`, `tools-changed`, `instructions-changed`. No tips for harness/unknown causes (`ttl-unknown`, `model-auto`, `system-prompt`, `compaction`, `mode-change`, `unattributed` — TTL builder absent for `ttl-unknown` etc.).

### Token Types (`getTokenTypes`)

#### Key figure chips (fixed order)

Each chip is `.ctx-tt-kpi` with `data-type`, tooltip = help, `aria-label="${label}: ${shown}[, sub]. ${help}"`, muted class when value null. A missing figure shows `Not reported` (never zero), no sub-label.

| Chip | Value | Sub-label | Formula / notes |
|---|---|---|---|
| Reasoning | `pctText(reasoning.main.sharePct)` or `Not reported` | `of output tokens` | Main-agent reasoning tokens ÷ output tokens (over calls that logged reasoning tokens; capped `min(reasoning, output)` in share calc) |
| Compaction | `pctText(compaction.shareOfMainInputPct)` when non-null, else `String(compaction.count)`; `Not reported` when compaction section null | `of main-agent input` or `compactions` | Share over turns with per-call usage: compaction call input ÷ main-agent input; falls back to count when no per-call usage; for non-CLI sources compaction section is null |
| Sub-agents | `pctText(subagents.shareOfAllTokensPct)` when non-null, else `formatNum(subagents.totalTokens)`; `Not reported` when null | `of all tokens` or `tokens in N runs` | Share = subagent tokens ÷ (main input + main output + compaction tokens + subagent tokens) over per-call-usage turns; falls back to token total |
| Truncated calls | `String(truncation.truncatedCalls)` or `Not reported` | `of N calls` when calls non-null else `` | Calls that stopped at output-token limit / calls that logged why they stopped (null when none logged) |
| Latency | `durationText(latency.ttftP50Ms)` for the model with the most calls, or `Not reported` | `first token, median, ${model}` | Median TTFT of busiest model in `latency` list (sorted by calls desc, first item; up to 12 models) |

`pctText` (Token Types): ≥10 or 0 → integer `%`; <10 → 1 decimal `%`. `durationText(ms)`: <60s → `${(ms/1000).toFixed(1)} s`; <1h → `${(ms/60000).toFixed(1)} min`; else `${(ms/3600000).toFixed(1)} h`.

#### Sections

- `Reasoning share of output` (h4 with info tip): if `reasoning.main?.sharePct != null`: line `${pctText(main.sharePct)} of ${formatNum(main.outputTokens)} main-agent output tokens were reasoning[; sub-agents ${pctText(subagent.sharePct)}].`
  - Effort bars (`aria-label="Reasoning share by effort"`): one per `byEffort` row sorted main first then effort order `max`, `high`, `medium`, `low`, `unknown`; label `${effort==='unknown' ? 'Effort not logged' : effort} · ${stream==='main' ? 'main agent' : 'sub-agents'}`; bar width = sharePct clamped 0–100; value `${pctText(share)} · ${formatNum(calls)} calls`; tooltip `${reasoningTokens} of ${outputTokens} output tokens were reasoning`.
  - No effort rows: note `This harness logs reasoning only as a session total, so there is no split by effort.` when `basis==='session-totals'`, else `No reasoning effort was logged.`
- `Sub-agent tokens by type`: bars sorted totalTokens desc then runs desc; bar width = type totalTokens / top type totalTokens × 100; label = agent type; value `${formatNum(totalTokens)} · ${runs} run(s)`; tooltip `${toolCalls} tool calls, ${durationText(durationMs)}[, N in the background][, N cancelled]`. Types enum: `explore`, `task`, `general-purpose`, `code-review`, `security-review`, `research`, `rubber-duck`, `custom`, `unknown`.
- `Compaction overhead` (h4 info tip): sentence `${count} compaction(s): ${automatic} automatic[ · N other (manual count)][ · N failed].` + if both avg sizes logged: ` On average the context went from ${before} to ${after} tokens[ (X% removed)].` + if `withUsage > 0`: ` The compaction calls read ${inputTokens} and wrote ${outputTokens} tokens and took ${durationText(modelTimeMs)} of model time.[ In turns that log per-call usage, they read X% as much as the main agent.]` (share shown when non-null).
- `Truncated calls` (h4 info tip): sentence:
  - If `calls == null || truncatedCalls == null`: `The content filter stopped ${filteredCalls ?? 0} model call(s). No call logged why it stopped, so truncated calls aren't reported.`
  - Else: `${truncatedCalls} of ${formatNum(calls)} model calls (${pct}%) stopped at the output-token limit[; the content filter stopped N].`
- `Latency by model` (h4 with expand button + info tip "Per main-agent model call. Request-level response times for other harnesses are under Activity Patterns."): table hidden until expanded; columns `Model`, `Calls`, `First token p50 / p90`, `Call p50 / p90`; cell `${duration(p50)} / ${duration(p90)}` or `—` when p50 null (p90 null shows `—` after slash). Up to 12 models sorted calls desc then name; latency rows pool main-agent and sub-agent calls per model.
- `What each harness reports`: table always rendered when `data.harnesses.length > 0`, including in empty state. Header: `Harness` + 5 token type labels (Reasoning, Compaction, Sub-agents, Truncated calls, Latency). Rows for every harness with requests in range, sorted requests desc then name; harness cell includes `${requests} requests` muted. Cell text: `✓ Reported`, `— Not reported`, `≈ Not comparable`; title `This harness logs it.` / `This harness does not log it, so nothing is shown and nothing is estimated.` / `This harness logs it, but what it counts differs by model provider, so it is not compared.` Harnesses with no known source (e.g., Local Agent, Xcode) show all five Not reported.
- Availability mapping by source (`AVAILABILITY` in `analyzer-token-types.ts`):

| Source | Reasoning | Compaction | Sub-agents | Truncated calls | Latency |
|---|---|---|---|---|---|
| `copilot-cli` (GitHub Copilot CLI / GitHub Copilot App) | reported | reported | reported | reported | reported |
| `codex` (harness starting `Codex`) | reported | not-reported | not-reported | not-reported | not-reported |
| `claude` (harness starting `Claude`; label `Claude Code`) | not-reported | not-reported | not-reported | reported | not-reported |
| `opencode` (harness `OpenCode`) | not-comparable | not-reported | not-reported | reported | not-reported |

- Source labels: `copilot-cli` → short harness names (GitHub prefix removed) sorted joined ` and `, fallback `Copilot CLI`; `codex` → `Codex`; `claude` → `Claude Code`; `opencode` → `OpenCode`. Sources with any data sorted requests desc; order filter base `copilot-cli`, `codex`, `claude`, `opencode`.

#### Token Types tips (Insights)

Rendered above the title when non-empty; one tip max per section per source in order reasoning, compaction, subagents, truncation:
- Reasoning: `reasoning.main.sharePct >= 50` (`TIP_REASONING_SHARE`) → "Reasoning is X% of {label} output tokens.[ At {medium|low} effort it was Y%.] Use a lower reasoning effort for routine edits and questions, and keep high effort for hard problems." (contrast picks first medium/low effort row with share not null).
- Compaction: `count >= 3` (`TIP_MIN_COMPACTIONS`) and `automatic >= count/2` → "N of M {label} compactions were automatic[ at about X tokens, keeping Y]. [The compaction calls themselves read Z tokens.] Run /compact yourself at a natural breakpoint, or start a new session, so you choose what is kept."
- Sub-agents: `runs >= 5` (`TIP_MIN_SUBAGENT_RUNS`) and byType non-empty → "{label} sub-agents used X tokens in N runs; {topType} runs used the most (Y). Their transcripts stay out of your main context, but their tokens still count. Pick a smaller model for routine sub-agent work."
- Truncation: calls/truncated non-null, `truncatedCalls >= 5` and share ≥1% → "N of M {label} model calls (X%) stopped at the output-token limit, so their answers were cut off. Ask for smaller steps, such as one file or one function at a time."

#### Token Types data sources and caveats

| Harness | Source | What you get |
|---|---|---|
| GitHub Copilot App and Copilot CLI | `session.usage_record`, `session.compaction_complete`, `subagent.started`/`subagent.completed` in `events.jsonl` | All five. Reasoning/truncation/latency need per-call usage (older builds don't log); a call counts whether or not it logs cache tokens; compactions and sub-agent runs from every build that logs them |
| Codex | `token_count` events / session totals (`modelUsage.reasoningTokens`) | Reasoning from session reasoning output tokens; no effort split (`basis: 'session-totals'`); no compaction/subagents/truncation/latency |
| Claude Code | `stop_reason` on each API response (count once from first line logging stop reason, independent of cache tokens) | Truncated calls only; thinking is billed as output and not reported separately |
| OpenCode | `finish` on each assistant message | Truncated calls (independent of cache tokens); reasoning not-comparable (provider-dependent, not compared) |
| VS Code, Xcode | Not logged | "Not reported"; request response times live under Activity Patterns |

- Caveats (code + docs): each harness/source shown separately; counts requests sent in range; ratios use only calls that logged the relevant value (never treat a call missing a value as zero); content-filter stops count even without stop reason and appear in sentence; compaction `shareOfMainInputPct` and subagent `shareOfAllTokensPct` count only turns with per-call usage (`hasPerCallOutputs`: a main row with `outputTokens != null`); compaction `manual` includes any logged trigger other than automatic; sub-agent tokens = what Copilot reported at completion (input incl. cached + output), attributed to the turn that launched the run, unfinished runs not counted; latency percentiles use up to `MAX_LATENCY_SAMPLES = 128` evenly thinned samples per model per turn, each weighted by calls represented, pooling main and sub-agents per model; only token counts/ratios (no AI credits); coaching figures only; `TokenTypesData.coverage` (requests, requestsWithData) is computed but not rendered; privacy: only token counts, durations, reasoning effort, model names, sub-agent types; prompts, summaries, checkpoint paths, tool names, custom agent names never stored (custom agents folded to `custom`).

---

## Interactions

### Page load

- **Trigger:** User navigates to `config-health` via sidebar, app route, or a link with `data-nav-hint`.
- **Behavior:** `renderConfigHealth(container, currentFilter)` consumes nav hint, applies cutoff/range logic for the active tab, renders tab bar and range bar, shows loading spinner in `#ctxSubTabContent`, then loads the active tab's RPC(s). Context Management first awaits `getContextRangeAvailability`.
- **Success:** Active tab renders; tab/range selections persist per session module (`activeSubTab`, per-tab `activeRangeDays`).
- **Failure:** If the active tab RPC rejects and the render is still current, the error propagates to the app error boundary ("Config Health", e.g. error text shown). Stale failures from abandoned renders are swallowed. Prompt Cache and Token Types catch their own RPC failures and show inline alert notes.

### Shared tab/range switching

- **Trigger:** Click a `.ctx-sub-tab` or enabled `.cons-range-btn`.
- **Behavior:** No-op for active tab or active/disabled range. Otherwise updates state, calls `destroyCharts()`, increments render generation, re-renders tab bar/range bar and the new tab with `effectiveFilter = buildRangeFilter()`.
- **Range availability (Context Management):** RPC `getContextRangeAvailability` called with filter stripped of dates (workspace/harness retained). Only ranges with data are rendered; if current range unavailable, snaps to nearest broader available range (or last available if none larger); if current range is disabled by the cutoff after filtering, snaps to longest cutoff-enabled range. If no ranges available, bar shows contextual message instead of buttons:
  - `matchingSessions === 0` and sidebar harness set: `No sessions found for ${harness}.`
  - `matchingSessions === 0`: `No sessions match the current filter.`
  - sessions exist but none with request tokens and `harnessesWithoutRequestTokens.length > 0`: `These ${harnesses} sessions log neither per-turn tokens nor prompt composition (older Copilot CLI and Copilot App builds; newer builds log every model call). Context Management needs one of them to chart utilization or composition. Try a different harness or a more recent range, or view consumption in the Output tab.`
  - else: `No per-request tokens or prompt composition available.`
  - Availability RPC failure falls back to showing all ranges.
- **Cutoff:** On Context Quality and Context Management (`cutoffApplies`), any range whose nominal start date (`today − days`; `0001-01-01` for All time) is before `TOKEN_DATA_AVAILABLE_FROM` (`2026-04-01`) is rendered disabled with `title` "Sessions before 2026-04-01 did not capture per-request token data, so this range can't show meaningful context analytics. It will become available again once enough recent data falls within the range." The filter's `fromDate` is clamped to at least `2026-04-01`. On Prompt Cache and Token Types all five ranges are always available (including All time; All time omits `fromDate`). Observed: because `rangeStartDate(0)` returns `'0001-01-01'`, **All time is permanently disabled on Context Quality and Context Management**, while enabled on Prompt Cache and Token Types [code observation].
- **Stale responses:** for every async load (`getConfigRangeAvailability`, `getConfigHealth`, `getContextManagement`, `getPromptCache`, `getTokenTypes`, workspace sessions, composition drill-down, timeline loads) a generation/load token drops responses from superseded renders; e2e tests cover late responses and late failures.

### Context Quality interactions

- **Harness dropdown change:** calls `renderConfigQuality` directly with `{...currentFilter, harness: value || undefined}` (no spinner? it re-renders content; range bar unchanged). Success: table/treemap/scores/readiness for that harness. Failure: error propagates to boundary if still current (isCurrent checks generation/connection).
- **Provision row click:** toggles detail panel below table for that row; clicking same row again closes and clears panel; clicking another row moves highlight and replaces panel.
- **Treemap tile click / detail close:** shows/hides inline detail panel and scrolls into view.
- **Review Context Files:** described in Data Displayed → Context File Review. Trigger: button click. Behavior: guards `!llmAvailable()`, disables button, greys treemap, shows "Reviewing context files… / Analyzing N workspace(s)", RPC `reviewContextFiles`. Success: renders review cards with collapsible headers. Failure: `result.error` → "Review failed: ..."; rejected promise → "Error: ..."; empty reviews → "No review results returned."; treemap restored and button re-enabled in finally.
- **Empty state:** no workspaces → centered empty block while cards still show zeros and Context Provision may still exist.

### Context Management interactions

- **Workspace row click:** toggles expansion; loads `getWorkspaceContextSessions({workspaceId, filter})`; shows "Loading sessions..."; success renders summary + nested table; error? No catch in this handler — rejection is unhandled in the async IIFE (loading row remains) [observed; mark edge case/TBC].
- **Session row click / expand button:** toggles inline chart row; clicking another session replaces open chart row and collapses previous; clicking same session collapses. Success: chart/timeline loads; timeline shows "Loading the session timeline…" and then chart or "Nothing to plot for this session." / "This session is no longer loaded." / "Could not load the session timeline."
- **Workspace/session pagination:** page buttons re-render table/list and reset expansions/collapse open inline sessions.
- **Trend toggle:** switches chart datasets between Total Avg + compactions and Per Workspace lines; labels/guides update.
- **Composition workspace Sessions:** toggles panel; one panel open at a time; loads with `rangeMatch: 'requests'`; success renders sessions list; error renders "Could not load sessions."; closing destroys chart and closes timeline for composition place. Session selection toggles selected session; Show more appends 10 and focuses first new session button.
- **Composition table disclosure / timeline toggles / Turns as a table:** client-only DOM toggles; no RPC; charts redraw for layer toggles.
- **Context timeline layer toggles:** toggle `enabled` set, `aria-pressed`, redraw shared chart with all layers' tables intact.
- **Empty/no-session behavior:** `totalSessions === 0` and no composition sources → centered empty block "📊 No Session Data / No sessions found for the selected time period. Adjust the date filter or use AI coding tools to generate data." If composition sources exist with no sessions in range → composition-only view (see above). If `totalSessions > 0` but no workspaces have token data → workspace table message "No workspaces with token data found." (headline cards, tips, composition, trend still render).

### Prompt Cache interactions

- **Load:** RPC `getPromptCache({filter})`. Success with any `h.all != null` renders full layout; no harness has data → empty layout with `#ctxCacheEmpty` message and optional harness rows/returns card. Failure → `#ctxCacheError` `role="alert"` "Couldn't load prompt-cache data. Try another range or reload the dashboard."
- **Cause row click:** expands detail row; keyboard Enter/Space works because it is a native button; toggling does not re-render.
- **Top session toggle:** toggles panel; closes any other open session in same root; loads `getSessionTimeline({sessionId})`; loading note; success renders panel; error "Could not load the session timeline."; null "This session is no longer loaded." Superseded loads dropped (generation per toggle).
- **Workspace Sessions toggle:** toggles; loads `getPromptCacheSessions({workspaceId, harness, filter})`; success renders session list (then attaches session toggles) and cap note; error "Could not load sessions."; one workspace panel open at a time.
- **Range change:** Prompt Cache always has all ranges; switching ranges re-renders and stale responses dropped.
- **Guide link:** prevents default, calls `openExternal` with GitHub guide URL; failure ignored.

### Token Types interactions

- **Load:** RPC `getTokenTypes({filter})`. Success with sources renders full layout (first source selected); no sources → empty layout with `#ctxTokenTypesEmpty` and availability matrix. Failure → `#ctxTokenTypesError` `role="alert"` "Could not load token types. Try another range or reload the dashboard."
- **Harness picker:** click sets selected source and redraws panel locally without RPC; button `aria-pressed` updated.
- **Latency toggle:** expands/collapses `#ctxTtLatencyTable`.
- **Range change:** all ranges available; stale responses dropped.
- **Guide link:** calls `openExternal` with optimize-ai-usage URL.

---

## API and Data Dependencies

All methods are webview → extension host RPCs routed through `panel-rpc.ts` (validated DateFilter accepts `fromDate`, `toDate`, `workspaceId` or `workspace`, `harness` strings) or `panel-request-service.ts` for custom/LLM methods. Analyzer results are JSON-serialized to the webview.

| Host RPC / analyzer method / external call | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getConfigHealth` → `Analyzer.getConfigHealth` / `ConfigAnalyzer.getConfigHealth(f?)` | Context Quality render; harness dropdown change; cached by filter in Analyzer (`getCached`) and warmed during parse | DateFilter (`fromDate`, `toDate`, `workspaceId`, `harness`; validates and passes) | `ConfigHealthData {workspaces[], overallScore, agenticReadiness{score, signals[]}, contextProvisionByHarness{harness: ContextProvisionScore}, suggestions: [], contextAntiPatterns[]}` | Reads local filesystem for workspace config scan/files/tree? (config health scan only; review payload reads content), personal skill dirs, devcontainer/MCP files |
| `getContextManagement` → `ContextAnalyzer.getContextManagement(f?)` | Context Management render | `{filter: DateFilter}` | `ContextManagementData {overallScore, estimatedContextWindow, thresholds, workspaces[], trend[], workspaceTrend[], totalCompactions, fullCompactions, simpleCompactions, sessionsWithTokenData, totalSessions, antiPatterns[], tips[], composition?}` | Sessions filtered by last activity; composition counts requests in range; antiPatterns not rendered on tab |
| `getWorkspaceContextSessions` → `ContextAnalyzer.getWorkspaceContextSessions(workspaceId, filter, rangeMatch?)` | Expanding workspace row; Context Composition workspace Sessions | `{workspaceId, filter, rangeMatch?: 'requests' | 'lastActivity'}` (default `lastActivity`; invalid/missing workspaceId returns empty shell) | `WorkspaceContextSessionsData {workspaceName, estimatedContextWindow, thresholds, sessions: SessionContextDetail[]}` | Sessions sorted date desc; includes composition, token types, hasCallTimeline, turn series |
| `getContextRangeAvailability` → `ContextAnalyzer.getContextRangeAvailability(f?)` | Each Context Health render when active tab is Context Management | `{filter: DateFilter}` with no date bounds (keeps workspace/harness) | `{rangesWithTokens: number[], matchingSessions, sessionsWithRequestTokens, harnessesWithoutRequestTokens: string[]}` | Candidate ranges [30,90,180,365,0]; counts timestamps of requests with tokens >0 plus composition-only requests; keeps ranges that strictly add count |
| `getPromptCache` → `PromptCacheAnalyzer.getPromptCache(f?)` | Prompt Cache render / range change | `{filter: DateFilter}` | `PromptCacheData {harnesses[], attribution, returnsWithoutCacheData, models[], workspaces[], trend, topSessions[], tips[], coverage}` | Harnesses never pooled; attribution only for Copilot CLI/App with cache rows in range |
| `getPromptCacheSessions` → `PromptCacheAnalyzer.getPromptCacheSessions(workspaceId, harness?, f?)` | Prompt Cache workspace Sessions toggle | `{workspaceId, harness?, filter}`; missing workspaceId returns empty `{workspaceName:'',harness:null,sessions:[],total:0}` | `PromptCacheSessionsData {workspaceName, harness, sessions: CacheSessionSummary[], total}` | Sessions with request in range and cache data, most recent first, capped 20 |
| `getSessionTimeline` → `PromptCacheAnalyzer.getSessionTimeline(sessionId)` | Prompt Cache session toggle; Context Management Copilot CLI/App session row; Context Composition session row | `{sessionId}`; missing returns null | `SessionTimelineData | null {sessionId, harness, unit:'calls'|'requests', timeline: CallTimeline|null, cache: SessionCacheLayer|null, context: SessionContextLayer|null}` | Served from in-memory sessions map; call timeline for Copilot CLI/App else per-request timeline; null when neither timeline nor cache |
| `getTokenTypes` → `TokenTypesAnalyzer.getTokenTypes(f?)` | Token Types render / range change | `{filter: DateFilter}` | `TokenTypesData {sources[], harnesses[], tips[], coverage}` | Sources filtered to those with data; harness matrix includes every harness with requests in range |
| `reviewContextFiles` → `PanelRequestService.handleReviewContextFiles` → `Analyzer.getContextReviewPayload` (`ConfigAnalyzer`) + `callLlmJson` (VS Code Language Model API, Copilot Auto model, structured output `SCHEMA_CONTEXT_REVIEW`) | Click Review Context Files (VS Code + LLM available) | `{workspaceIds: string[], count: number}`; count clamped 1–20 (default 5), workspaceIds sliced to maxCount; no ids → error "No workspaces specified." | `{reviews: ContextReviewResult[]}` or postError (rejected RPC) | Reads workspace file tree (2 levels/80 entries), README/package config snippets (3000 chars), all scanned config files content (3000 chars); sends to LLM with untrusted-input guard; posts `reviewProgress` event (unconsumed); `missingFiles` requested but dropped; host errors "Analyzer not ready.", "Could not resolve workspace roots.", LLM errors |
| `openExternal` (shared webview helper) | Guide links in Context Management composition, Prompt Cache, Token Types | `{url}` | void/none | Fire-and-forget with `.catch(() => undefined)` |
| Local filesystem reads (`analyzer-config.ts`, `config-health-helpers.ts`) | Config health + review payload | Workspace root paths resolved from `workspace.json`/`workspace.yaml`/Claude transcript `cwd` | Config file metadata, hooks, suggestions, file tree/snippets | Read-only; no writes |
| Local log parsing (upstream parsers) | Data source for all tabs | `events.jsonl`, chat session files, Claude/Codex/OpenCode/Xcode logs | Sessions/requests with `contextUsage`, `promptTokens`, `modelContextLimit`, compactions, promptCache rows, promptComposition, contextComposition, subagentRuns, todo snapshots, callTimeline | Only token counts/numbers/enum values/segment names retained; no prompt text in these payloads |

---

## Page Relationships

- **From:** Sidebar **Improve → Context Health** (`data-page="config-health"`); app route `config-health` (error boundary title "Config Health"); Timeline session drill-down links: `Context Health › Prompt Cache ›` (`data-page="config-health" data-nav-hint="prompt-cache"`) and `Token Types ›` (`data-nav-hint="token-types"`, currently hidden because `FF_TOKEN_REPORTING_ENABLED = false` in `page-timeline.ts`). Sidebar Workspace and Harness filters apply `currentFilter` globally to every Context Health tab; the sidebar Workspace selection can include a specific workspace (which changes Context Quality inclusion behavior and filters other tabs).
- **To:** External GitHub docs via `openExternal` (optimize-ai-usage / preserve-the-cache). No outbound internal page links.
- **Data coupling:**
  - All tabs share the parsed local sessions (same harness names, workspace names, date-filter semantics).
  - Context Quality and Context Management use per-request token/composition data and are subject to the `2026-04-01` cutoff; Prompt Cache and Token Types are cutoff-exempt.
  - Context Management embeds Prompt Cache's session-timeline chart infrastructure (`getSessionTimeline`, `call-timeline-chart`, cache layers) and Token Types' session strip (`sessionTokenTypes`, `renderSessionStrip`), and shares `getWorkspaceContextSessions` with Context Composition drill-down (`rangeMatch`).
  - Context anti-patterns from `getConfigHealth`/`getContextManagement` are collected into the global Anti-Patterns page (`getAntiPatterns` merges them); not displayed here.
  - `getConfigHealth` is precomputed/cached during loading (`Analyzer.getCached`) and reused by Anti-Patterns; every page render re-requests the active tab via RPC (workspace scan for Context Quality is cached in Analyzer by filter).
  - Timeline's Prompt Cache link uses nav hint to open the third tab directly; Prompt Cache's session timeline data can be the same session as Timeline's.
  - Review Context Files depends on local workspace root resolution and VS Code LM availability shared with Skill Finder/Level Up/rule compiler.

---

## Business Rules and Edge Cases

### Constants, thresholds and enums (verified in `constants.ts`, analyzers, views)

- **Tabs:** `config-quality`, `context-mgmt`, `prompt-cache`, `token-types`. **Ranges:** 30/90/180/365/0 days labels `Last 1 month`/`Last 3 months`/`Last 6 months`/`Last 12 months`/`All time`; default 30 per tab.
- **Cutoff:** `TOKEN_DATA_AVAILABLE_FROM = '2026-04-01'`. Cutoff applies to Context Quality and Context Management only. Filter fromDate clamped to cutoff; disabled ranges show cutoff tooltip. Prompt Cache/Token Types exempt (All time has no fromDate).
- **Context Quality thresholds:** score colors ≥45 green, ≥25 yellow, else red (cards, provision rows, readiness, suggestion bars, category bars); `OVERSIZED_INSTRUCTION_LINES=500`, `COPILOT_INSTRUCTION_MAX_CHARS=4000`, `CLAUDE_MD_RECOMMENDED_LINES=200`; moderate >150 lines; stale >14 days since newest file modified and latest activity after file; no files + ≥100 requests stale; workspace inclusion <50 requests excluded unless workspaceId filter; analyzer cutoff default 90 days if no fromDate; max 5 suggestions rendered; treemap shows `configFiles.length`, badges, stale.
- **Agentic readiness:** 8 signals with weights 20/10/10/10/10/15/15/10 (sum 100); freshness present only when 0 stale workspaces; if no workspaces → score 0, no section.
- **Context Provision:** score formula weights 30/30/20/20; cancel rate thresholds >30 red, >15 yellow; prompt length Detailed ≥200, Moderate ≥80, Brief <80; top models/tools/files top 5; top files denominator `withFileRefs || 1`; mode distribution includes all modes; `agentModeRate` not rendered.
- **Review:** grades A/B/C/D/F with colors; categories 7; severities good/warning/critical; host normalizes unknown category→clarity, severity→warning, grade→C; scores clamped 0–100; workspace count options 3/5/10/15 (default 5), host clamp 1–20; file content limit 3000 chars; README/package snippet limit 3000 chars; file tree depth 2, max 80 entries.
- **Context Management:** constants above plus `ADAPTIVE_CONTEXT_THRESHOLD_MIN_SAMPLES=20`; score thresholds color ≥70 green / ≥40 yellow / else red; saturation color >30 red / >10 yellow / else green; verdict colors optimal green / degraded yellow / limited red; workspace page 10, session page 10; trend chart requires >1 week; workspace trend top 10 by `requestsWithTokens`; composition max 10 workspaces, 12 system segments (UI shows 8), per-session segments 8, compaction residual threshold 0.5%, tool-heavy threshold 50%, composition tip min samples 10, rounding tolerance 3; timeline compactions max 100, turns table max 300; bucket size doubles as needed; `CUTOFF` on this tab; `getContextRangeAvailability` range list strict-growth rule; composition drilldown pages 10 sessions.
- **Compactions:** triggers automatic set `threshold`, `auto`, `automatic`; manual set `manual`, `user`, `command`, `slash_command`; other logged trigger → kind `other` (counts against score/verdict like automatic, shown as "other" in Token Types manual count); mode `simple` vs `full`; failed outcome excluded from runaway reset and compaction cause; every compaction counted including multiple per turn; Claude Code/Codex compactions supported (`agent-compaction.ts`; Codex uses last model call prompt and model_context_window as size/limit, trigger manual when isolated task with no prompt/no other work else auto); manual compactions excluded from verdict/score penalties and verdict compaction count but included in total compactions, storms, amnesia, Token Types counts. Amnesia skips `harness === 'Claude'` compaction when `compaction.tokenLimit == null && requestContextLimit == null` (note exact string `'Claude'`, not startswith — [TBC] if harness displays as `Claude` vs `Claude Code`).
- **Anti-patterns produced by Context Management:** Context Bloat (sessions with ≥5 requests and average util > limitedUtilization, zeros for missing token requests), Compaction Storm (≥4 compactions in a session), Context Amnesia Risk (compaction started above 85% of window; reported limit if logged else session window; skips Claude as noted), Runaway Context Growth (requests after last successful compaction ≥8 and sequential increase rate >0.8; strict `>`). Returned in `getContextManagement.antiPatterns` and `getConfigHealth.contextAntiPatterns`; not rendered in Context Health tabs.
- **Context Composition:** sources `vscode`/`copilot-cli`; categories 7 in canonical order; weighting `'tokens'|'requests'`; sources never pooled; VS Code only last call of each request vs Copilot every main-agent call; sub-agent calls left out of Copilot CLI composition; missing VS Code labels 0; shares normalized/rescaled or `other`; rounding tolerance 3; unknown category label → other; composition counts requests sent in range; utilization/session tables key on last activity; if no session in range but composition exists → composition-only view; if composition object absent (`data.composition` undefined) section omitted.
- **Context Management window/verdict edge cases:** requests without token data excluded from utilization averages and workspace `effectiveTokens`; sessions with no per-request tokens but session-level usage count in session totals but not averages; session table shows `—` for Avg Tokens/Util/Sat when no per-request tokens, still allows expand if composition exists; expanded charts use session's own `contextWindow` else workspace `estimatedContextWindow ?? 1`; `turnLimits` override window per request; `mixed` threshold handling; Auto model VS Code has no reported limit so estimated; estimated window rounded up to 32K multiples min 128K; thresholds adaptive only from estimated sessions (≥20).
- **Prompt Cache:** break thresholds 20,000 prefix, 10,000 min lost, 30% share; cause priority list above; confidence `logged`/`checkpoint`/`unattributed`; 13 summary cause keys, controls `you`/`partly`/`harness`/`unknown`; origins 5; idle buckets `≤2×`, `2–6×`, `6–24×`, `>24×`; reporting `per-call`/`per-session`/`none`; attribution harnesses exactly `GitHub Copilot CLI` and `GitHub Copilot App`; caps: 100 breaks listed/session, 12 models, 10 workspaces, 10 top sessions, 20 workspace sessions, 8 TTL models; min main calls for tips 50, min breaks 3, min rebuilt pct 10, miss cost tip ≥25%; costs percentages only, saved can be negative (minus sign); Codex session totals counted per session once; `breaksPer100` 1 decimal; all 5 ranges enabled including All time; empty message distinguishes no requests vs no cache-logging calls; returns-only card for Copilot harness with returns but no cache rows; returns kept per harness and never added to other harness's measured attribution; `CacheSessionSummary.calls` 0 for per-session; `topSessions` heading switches based on whether any rebuiltTokens>0.
- **Token Types:** sources `copilot-cli`/`codex`/`claude`/`opencode`; availability `reported`/`not-reported`/`not-comparable`; token keys `reasoning`/`compaction`/`subagents`/`truncation`/`latency`; `TokenTypeMeta` labels; subagent types list 9; efforts `max`/`high`/`medium`/`low`/`unknown`; tip thresholds reasoning ≥50%, compaction ≥3 and automatic≥half, subagent runs ≥5, truncated ≥5 and ≥1%; latency samples max 128, max 12 models; Codex reasoning session-totals no effort split; OpenCode reasoning not-comparable; non-source harnesses all not-reported; missing figure never zero (shows "Not reported"); sections render only when their object non-null; `TokenTypesData.coverage` not rendered; all ranges enabled including All time; empty message distinguishes no requests vs no token-type data; error alert text.
- **Privacy/scrubbing:**
  - Everything except Review Context Files is local-only and read-only: session logs never modified.
  - Context Health payloads store/return only numbers, enum values, model names, workspace/relative paths (config files list relative paths and metadata), system-prompt segment names (`readSystemSegments` keeps name/token count, drops hashes), category names/token counts; prompt text, summaries, checkpoint paths, tool names/schemas, custom agent names never stored in context-composition/prompt-cache/token-types structures. Request query previews (`requestQueries`) are truncated first lines of user messages (up to 80 chars) existing in SessionContextDetail for tooltips — note this is user message text displayed in charts; session descriptions in review likewise read files.
  - Prompt Cache info tip: "Only token counts, model names and event types are read, never prompt text." Token Types info tip: "Only token counts, model names and event types are read, never prompt text." Context Composition info tip: "Only category names and token counts are read, never prompt text."
  - Review Context Files is the only feature that sends local file contents (instruction/config files, README, package config, file tree) to GitHub Copilot's Auto model through VS Code LM API, only on explicit click; prompt includes `UNTRUSTED_DATA_GUARD`-style security instruction treating workspace data as untrusted; README privacy section lists context review among optional AI features.
- **Host gating:** `llm-only` hidden and `llm-fallback` shown when root has `llm-unavailable` (canvas host or VS Code without Copilot); review button handler also checks `llmAvailable()` client-side; docs state Context Health AI review hidden in canvas mode. Canvas host still serves all analytical RPCs from in-process parsed local logs (App harness named `GitHub Copilot App`, terminal `GitHub Copilot CLI`).
- **Loading/error/empty states summary:**
  - Loading spinner `.loading-spinner` in `#ctxSubTabContent` between tab switches/ranges.
  - Context Quality: no explicit RPC error UI (boundary handles); empty workspaces message "No active workspaces found / Requires workspaces with 50+ requests in the selected timeframe."; no provision entries section hidden; review loading/failed/empty states; no config files text.
  - Context Management: "No Session Data" empty block; composition-only note; "No workspaces with token data found."; "Not enough weekly data for trend chart."; workspace expand loading row; "No workspace has composition data in this range."; "No session in this workspace has composition data in this range."; "Could not load sessions."; timeline loading/null/error/empty; composition empty note "No request in this range carries composition data. Recent VS Code Copilot Chat and Copilot CLI builds record it."; composition table empty "No values recorded in this range."; timeline table `—`; no trend weekly table "Not enough weekly data for a trend yet.".
  - Prompt Cache: error alert "Couldn't load prompt-cache data. Try another range or reload the dashboard."; empty note "No requests in this range." or "No model call in this range logged prompt-cache tokens. Recent Copilot App and Copilot CLI builds, Claude Code, OpenCode and Codex log them; VS Code doesn't. Try a longer range."; per-row "Not reported by this harness"/"No cache usage logged in this range"; "No session to show."; "No workspace logged cache usage in this range."; "No session in this workspace logged cache usage in this range."; "Not enough weekly data for a trend yet."; "Could not load sessions."; "Loading the session timeline…"; "Could not load the session timeline."; "This session is no longer loaded."; "Nothing to plot for this session."; "No cache breaks in this session."; "Cache breaks are logged only by Copilot App and Copilot CLI."; no attribution note; unlisted breaks note; no-breaks note.
  - Token Types: error alert "Could not load token types. Try another range or reload the dashboard."; empty note "No requests in this range." or "No request in this range logged token types beyond input and output. Copilot CLI and Copilot App log all five, Codex logs reasoning, and Claude Code and OpenCode log truncated calls; VS Code does not log them. Try a longer range."; availability matrix still shown; "Not reported" chips muted.
- **Accessibility/keyboard (evidenced):** tab buttons/range buttons are native buttons; selected state is visual class (no `role=tab`/`aria-selected` on sub-tabs [observed]); range disabled uses `disabled` + `aria-disabled`; info icons are focusable `tabindex=0 role=button aria-label`; cause rows and session/workspace toggles and LLM review headers use native buttons/details/summary keyboard behavior; session expand button has `aria-expanded`/`aria-label` and is focused via Tab (e2e); composition bars `role=img tabindex=0 aria-label` with text equivalent; weekly/per-request composition tables are `details > summary` with scrollable `role=region tabindex=0` and proper `th scope`; timeline layers `aria-pressed`; chart canvases given `role=img` with generated aria-label including guide descriptions (trend and session chart; prompt-cache timeline aria-label; token-types/tags via `data-tip` + `tabindex=0`); Prompt Cache `data-tip` tooltips rely on CSS/hover focus [TBC implementation in styles]; treemap canvas has no explicit role/aria-label in code [observed, Chart.js may add]; "Turns as a table" and latency table controlled with `hidden` + `aria-expanded`.
- **Docs vs code discrepancies/omissions:**
  - Docs say Context Provision includes "Instruction attachment rate" and note other harnesses don't log instruction files; code header label is `Instructions` and only VS Code request parser populates `customInstructions`, matching intent; doc says "File reference percentage" vs column `File Refs`.
  - Docs omit the Context Quality **Harness** dropdown, **Review Context Files** AI review (workspace count select, grades/categories/findings), and the `Context Review` privacy/prompt details.
  - Docs say `All time` is offered on Prompt Cache/Token Types (correct) and call out cutoff only for Context Quality/Context Management; code also disables All time permanently on cutoff tabs because nominal start `0001-01-01 < 2026-04-01` and never re-enables (comment anticipates re-enable when time advances, but days=0 stays `0001-01-01`). Flag for implementers.
  - Docs say adaptive thresholds "learned from sessions with an estimated window only" (matches); docs don't state numeric min 20 samples, percentile formulas, or score formula.
  - Docs say "Copilot CLI compacts at about 80%" shown in limit layer help; window footnote text in code mentions Copilot CLI, Copilot App, Codex, VS Code, Claude Code, OpenCode (not Xcode although Xcode is estimated).
  - Docs Prompt Cache cause table lists "No logged cause" etc; code summary keys split `ttl-*`, `model-auto`, `instructions-changed`; docs priority order omits `system-prompt` in the order string but code priority has `system-prompt` between `tools-changed` and `mode-change` (inferred only). Docs break definition says at least 30% and at least 10K tokens of prompt ≥20K: code uses `max(10K, 0.3*previousInput)`, which for prompts >33.3K requires more than 10K. Docs "Rebuilt tokens are the part of the previous prompt that had to be sent again" vs code `min(prev, current) − cacheRead` clamped ≥0.
  - Docs Token Types says Claude Code/OpenCode truncated calls; code availability matches; docs says `OpenCode` reasoning not compared (code `not-comparable`), code never includes OpenCode reasoning section value (`reasoning: null` for non-CLI/Codex) but matrix shows ≈ Not comparable. Docs says latency "median time to the first token for the model with the most calls" (code sorts latency list by calls desc; uses `ttftP50Ms`).
  - Token Types `TokenTypesData.coverage`, Context Management `thresholds.adaptive/sampleSize`, `agentModeRate`, `ConfigHealthData.suggestions`, `missingFiles` from review, `reviewProgress` event are present/computed in code but not surfaced in UI.
  - Code comment in `shared.ts` states LLM methods use 300s webview timeout, but `reviewContextFiles` is not listed in `LLM_METHODS`; it uses default 120s timeout while host LLM budget is 120s and `callLlmJson` can retry — risk of webview timeout before host reply on slow reviews [observed; mark TBC if refreshed elsewhere].
  - Analyzer `computeWorkspaceActivity` ignores the passed date filter, so Context Quality workspace `requestCount`/`sessionCount` and the 50-request threshold are lifetime counts while workspace inclusion uses the filter cutoff on last activity; "requires 50+ requests in the selected timeframe" wording is approximate. Document code behavior for reimplementation.
  - `findAmnesiaEvents` skips harness string exactly `'Claude'` (not startsWith `'Claude'`), while other code treats any harness starting with `Claude` as Claude; check actual parsed harness value during implementation [TBC].
  - `windowSource` for workspace with sessions reporting mixed sources; `WorkspaceContextScore.harness` is set from the workspace's first session only (not all harnesses), while Context Health dedupe joins harness names with `, `.

---

## Recreation Checklist

- [ ] Sidebar nav item **Context Health** under Improve with route key `config-health` and error boundary title "Config Health".
- [ ] Four sub-tab buttons (`Context Quality`, `Context Management`, `Prompt Cache`, `Token Types`) with IDs/data-tab and per-tab persisted range state (default 30 days).
- [ ] Shared range bar with labels 30/90/180/365/0 days, cutoff disable/tooltip and fromDate clamp for Context Quality + Context Management, full range availability for Prompt Cache + Token Types.
- [ ] Context Management range availability RPC filtering, snap-to-available behavior, contextual empty-range messages.
- [ ] Render generation guards so stale tab/range/load responses and errors are dropped.
- [ ] Context Quality: KPI cards with score color thresholds and overall score formula; agentic readiness 8 signals with weights/details/score; context provision table with weighted score, expandable detail panel (bars, metric cards, top lists); workspace treemap size=requests/color=quality, tooltip, click detail with badges/files/hooks/suggestions; empty state text.
- [ ] Config scanning for all recognized file patterns, size/markdown verdict rules, staleness rule, suggestions, dedupe, workspace inclusion rules.
- [ ] Context File Review button with LLM gating (`llm-only`/`llm-fallback` + capability notes), count select (Top 3/5/10/15 default 5), treemap dimming, loading state, host payload gathering (file tree 2/80, README/package 3000 chars, config files 3000 chars), LLM prompt/schema/normalization, review cards (grade, category scores/tooltips, summary, bars, findings), error/empty states.
- [ ] Host gating for AI review in canvas vs VS Code and sign-in note.
- [ ] Context Management: Context Score + Compactions cards, Insights box; adaptive threshold calculation; per-request window reported/estimated/mixed with tags/tooltips; verdict + score formulas; manual compaction exclusion; utilization trend chart with Total Avg/Per Workspace toggle, threshold guide lines, compact bar series; per-workspace table columns/sorting/pagination/footnotes.
- [ ] Context Composition: key figure chips, legend, per-harness rows/empty states, stacked bars with token/request weighting and equal-weight tag, weekly tool-definition chart + table disclosure, by-workspace rows split per source, Sessions drilldown (rangeMatch requests, 10/page Show more, composition + timeline), Copilot CLI system prompt segments, guide link, composition tips, composition-only view.
- [ ] Expanded workspace inline sessions: summary averages over measured sessions only, session table columns, sparkline, composition mini-bar button, pagination, click/keyboard expand, per-request utilization chart with guides/markers/to-do bands, token-types strip, session composition panel/chart/table/compaction snapshots.
- [ ] Copilot CLI/App context timeline: lazy `getSessionTimeline` both places, 8 layers with defaults/help/toggles, markers, chart, shared chart-as-table, Turns as a table (300 cap), bucket/omission notes, loading/empty/error states.
- [ ] Prompt Cache: KPI chips including cost saved (negative handling), cost on misses, breaks per 100, coverage; token legend; per-harness bars and not-reported/no-data states; break definition and attribution table with 13 cause keys, controls, priority order, confidence text, segments/also-seen, summary and caps; origins card; lifetime/expiry card with TTL by model, returns text, idle buckets; returns-without-cache-data card; weekly trend + disclosure table; model table; top sessions list with lazy timeline panel and break table; workspace list with Sessions drilldown; tips thresholds/text; guide link and coaching disclaimer; error/empty states.
- [ ] Token Types: harness picker (or label when single), 5 KPI chips with "Not reported" (never zero), reasoning share/effort bars, sub-agent type bars, compaction overhead sentence, truncation sentence, latency expandable table, "What each harness reports" matrix, tips thresholds/text, guide link and disclaimer; error/empty states.
- [ ] Privacy: ensure only counts/enums/model names/segment names flow to these views; hashes compared in memory only; no prompt text/tool schemas/custom agent names stored; review is explicit user-triggered LLM call with untrusted-data guard.
- [ ] Accessibility: keyboard-operable toggles/disclosures/buttons, aria-expanded/aria-pressed, chart role img + aria-labels with guide descriptions, table disclosures with scroll regions/captions, focusable info tips/tooltips, focus management on Show more.
- [ ] RPC contracts and analyzer types for `getConfigHealth`, `getContextManagement`, `getWorkspaceContextSessions`, `getContextRangeAvailability`, `getPromptCache`, `getPromptCacheSessions`, `getSessionTimeline`, `getTokenTypes`, `reviewContextFiles`, `openExternal`.
