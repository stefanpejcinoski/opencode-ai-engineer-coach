# 17. Achievements

> **Section:** Level Up → Achievements tab
> **Route key:** `level-up` (Level Up shell tab id `achievements`, experiment key `achievements`)
> **Source files:** `src/webview/page-achievements.ts`, `src/webview/page-experiments.ts`, `src/webview/app.ts`, `src/webview/capabilities.ts`, `src/core/analyzer-dashboard.ts`, `src/core/analyzer-production.ts`, `src/core/analyzer-consumption.ts`, `src/core/analyzer-timeline.ts` (`getWorkLifeBalance`), `src/core/analyzer-patterns.ts`, `src/core/analyzer-workflows.ts`, `src/core/human-turns.ts`, `src/core/helpers.ts`, `src/core/constants.ts`, `docs/content/level-up/achievements.md`
> **Host availability:** VS Code webview only; part of Level Up, gated on host capability `llm: true` (nav hidden and route redirected when `llm` false; Level Up not rendered in canvas). Note: Achievements data itself is all local analyzer data and does not call an LLM, but it is only reachable under the Level Up gate.

## Overview

The Achievements page ("AI Engineer Roadmap") turns local AI-usage analytics into an XP-based progression system of 17 achievements across 5 categories and 4 tiers (Bronze, Silver, Gold, Diamond). It shows total/max XP, completion progress, four headline metrics (Linux Kernels, AI Lines of Code, Longest Streak, Peak Reqs/Hr), tier rarity chips, a "Latest Unlock" showcase, a category-grouped roadmap, and a filterable achievement list. Achievement unlock dates are estimated from cumulative daily history and persisted in webview state.

Level Up shell context (shared with Learning/SDLC/Share): `renderLevelUp` renders tab bar Learning / Achievements / SDLC / Share; active tab persisted in webview state `activeLabTab` (default `learning`); feature flags in `experiments` with keys `achievements`, `learning`, `sdlc`, `shareCard`, all default true. Achievements tab badge (`lu-badge-achievements`) shows `Object.keys(achievementState.unlockDates).length` (hidden at 0). Disabled tab shows an enable card and OFF badge.

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 🏆 AI Engineer Roadmap                                  {totalXP} / {maxXP} XP│
│    Your journey to mastering AI-assisted development                          │
├──────────────────────────────────────────────────────────────────────────────┤
│ [██████████░░░░░░] {unlocked}/{total} Unlocked                     {pct}%    │
├──────────────────────────────────────────────────────────────────────────────┤
│ [🐧 {k}x Linux Kernels] [</> AI Lines of Code] [📅 {n}d Longest Streak] [⚡ Peak Reqs/Hr] │
├──────────────────────────────────────────────────────────────────────────────┤
│ (Bronze u/t) (Silver u/t) (Gold u/t) (Diamond u/t)                           │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Latest Unlock]  icon  Title [Tier] [XP]  (share button)                     │
│                        Description                                           │
│                        🕒 Unlocked {relative date}                           │
├──────────────────────────────────────────────────────────────────────────────┤
│ Volume u/t                                                                    │
│  ●─●─●─●─●─●─●─●─●─●─●─●─●─●   (roadmap nodes, connectors, bars, share/lock)   │
│  ───────────────────────────────────────                                      │
│ Consistency u/t ...                                                          │
│ Diversity ... / Mastery ... / Fun & Quirky ...                                │
├──────────────────────────────────────────────────────────────────────────────┤
│ [All (17)] [Volume (u/t)] [Consistency (u/t)] [Diversity (u/t)] [Mastery] [Fun]│
├──────────────────────────────────────────────────────────────────────────────┤
│ Unlocked rows...                                                              │
│ ── 🔒 Locked (n) ──                                                          │
│ Locked rows sorted by progress descending...                                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

Regions:
1. **Hero** – left: trophy icon, title "AI Engineer Roadmap", subtitle "Your journey to mastering AI-assisted development"; right: `{totalXP}` over `/ {maxXP} XP`.
2. **XP/progress bar** – width `completePct.toFixed(1)%`; text `{unlocked.length} / {evaluated.length} Unlocked` and `{completePct.toFixed(0)}%`.
3. **Summary stat tiles** – four tiles with icons (penguin, code, calendar, zap).
4. **Tier rarity chips** – Bronze, Silver, Gold, Diamond each with `unlocked/total`.
5. **Latest Unlock showcase** – only when at least one achievement is unlocked.
6. **Roadmap** – 5 category sections in order: Volume, Consistency, Diversity, Mastery, Fun & Quirky, separated by dividers. Each section header: category icon, label, `unlocked/total`. Nodes show icon (tier color), title, tier tag, XP tag, description, progress bar (width = `result.progress`%, color green if done, else yellow ≥70, blue ≥30, else border `var(--border)`), progress label; if unlocked and date exists, relative date line; right side: share button if unlocked else lock icon. Connector between nodes uses `--progress-pct` = 100 if done else progress.
7. **Category tabs** (`#ach-tabs`) – `All (17)` + one per category with icon and `Label (unlocked/total)`.
8. **Achievement list** (`#ach-list`) – unlocked rows (in ACHIEVEMENTS definition order), then if any locked a divider `🔒 Locked (n)`, then locked rows sorted by progress descending. Each row: dimmed icon when locked, title, tier tag, XP tag, description, progress bar (same thresholds/colors), progress label, unlock date if unlocked, share button if unlocked else lock icon.

## Controls and Fields

| Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Category tabs (`.ach-tab[data-cat]`) | Buttons | `all` active (`ach-tab-active`) | `all`, `volume`, `consistency`, `diversity`, `mastery`, `humor` | Click switches active class; re-renders `#ach-list` with `evaluated` or category subset, unlocked first then locked sorted progress desc; re-wires share buttons. Roadmap is not filtered by tabs. |
| Share button (`.ach-share-btn[data-ach-id]`) | Icon button | — | Visible only on unlocked achievements (Latest Unlock, roadmap nodes, list rows) | Stops propagation; copies `I unlocked "{title}" in AI Engineer Coach! {description}` to clipboard via `navigator.clipboard.writeText`; on resolve swaps icon to check-circle + class `ach-share-copied` for 2000 ms then back to share icon. No failure handler (clipboard rejection silently ignored). Titles: "Share" on Latest Unlock, "Copy to clipboard" on roadmap/list. |
| Lock icon (`.ach-roadmap-lock` / `.ach-row-lock`) | Static element | — | Shown for locked achievements | Not interactive. |

Category labels/icons (`CATEGORY_LABELS`, `CATEGORY_ICONS`): `volume` → Volume (layers), `consistency` → Consistency (repeat), `diversity` → Diversity (compass), `mastery` → Mastery (shieldCheck), `humor` → **Fun & Quirky** (confetti). Note roadmap order is volume, consistency, diversity, mastery, humor while the category tab order follows the same `categories` array `['volume','consistency','diversity','mastery','humor']`. Tier labels/colors: `bronze` Bronze `#cd7f32`, `silver` Silver `#8b949e`, `gold` Gold `#d29922`, `diamond` Diamond `#58a6ff`.

## Data Displayed

### Headline metrics and formulas

All metrics are computed from filtered data (`currentFilter` from sidebar: workspace, harness, date range).

| Metric (UI label) | Value | Source | Formula / notes |
|---|---|---|---|
| XP (hero) | `{totalXP}` / `/ {maxXP} XP` | Achievement definitions | `totalXP = Σ xp of unlocked achievements`; `maxXP = Σ xp of all 17 achievements = 575` |
| Unlocked progress | `{u} / 17 Unlocked`, `{pct}%` | Evaluation | `completePct = unlocked.length / evaluated.length * 100`; bar width `.toFixed(1)`, label `.toFixed(0)%`. Note progress bar is based on **count of achievements**, not XP. |
| Linux Kernels | `{kernelCount.toFixed(2)}x` | `totalAiLoc` | `totalAiLoc / LINUX_KERNEL_LOC` where `LINUX_KERNEL_LOC = 27_800_000` |
| AI Lines of Code | `formatNum(totalAiLoc)` | `getCodeProduction.summary.totalAiLoc` | `formatNum`: ≥1,000,000 → one decimal `M`; ≥1,000 → one decimal `K`; else rounded integer. Counts all requests (AI code blocks, or edit-telemetry added LoC when edit index has the request). |
| Longest Streak | `{maxStreak}d` | `getWorkLifeBalance()?.maxStreak ?? 0` | Consecutive calendar days with at least one **human-typed** prompt (humanFilter; automated turns excluded). Work-life balance counts requests in filter date range; null if no human requests → 0. |
| Peak Reqs/Hr | `{hourlyPeak}` | `getHourlyDistribution().hours` | `Math.max(...hours)` where `hours` is 24 hourly counts of **human-typed** prompts in filter range (local hour). If all zeros → 0; edge: if RPC failed, allSettled fallback `{hours: []}` makes `Math.max(...[]) = -Infinity`, and the tile renders the raw value `-Infinity`. |
| Tier chips | `unlocked/total` per tier | Evaluation | Totals: Bronze 4, Silver 7, Gold 4, Diamond 2 |

### Achievement statistics input (`AchievementStats`)

| Field | Definition in `renderAchievements` | Counts human turns or every turn? |
|---|---|---|
| `totalRequests` | `getStats(filter).totalRequests` = sum of `session.requestCount` over sessions filtered by workspace/harness and last-activity date within range (`filteredSessions`) | Every turn |
| `totalAiLoc` | `getCodeProduction(filter).summary.totalAiLoc` | Every turn (all requests in filter request date range) |
| `totalSessions` | `getSessions({page:1,pageSize:1,filter}).total` = count of filtered sessions (sorted by lastMessageDate, last-activity/creation date in range) | Session count |
| `totalDays` | `dailyActivity.labels.length` (unused in UI) | Every turn daily activity labels |
| `maxStreak` | `getWorkLifeBalance(filter)?.maxStreak ?? 0` | Human-typed only |
| `uniqueLanguages` | `getCodeProduction(filter).byLanguage.labels.length` (top 15 labels returned by analyzer; not filtered for `unknown`/`text`, unlike Learning) | Every turn code block languages |
| `uniqueModels` | `Object.keys(getConsumption(filter).modelTotals).length`; `getAchievementConsumption` catches exact error message `Token reporting is temporarily disabled` → `{modelTotals:{}}` | Every turn. **Current build has `FF_TOKEN_REPORTING_ENABLED = false`, so `getConsumption` always returns that error → `uniqueModels = 0`, Model Explorer cannot unlock unless flag is enabled.** |
| `uniqueTools` | `getWorkflowOptimization(filter).clusters.length` | Workflow clusters (repeated prompt groups), **not distinct tool names** despite description "Used 20+ different AI tools" |
| `weekendRequests` | `getWorkLifeBalance(filter)?.weekendReqs ?? 0` (Saturday/Sunday local) | Human-typed only |
| `lateNightRequests` | `getWorkLifeBalance(filter)?.timeDistribution.lateNight ?? 0` (local hours 0–5, i.e. `>=0 && <6`) | Human-typed only |
| `avgSessionRequests` | `allSessions.total > 0 ? stats.totalRequests / allSessions.total : 0` | Total requests / session count |
| `totalUserLoc` | `getCodeProduction.summary.totalUserLoc` (always 0 in current analyzer) | Unused in UI |
| `cancelRate` | `antiPatterns.totalOccurrences > 0 ? antiPatterns.totalOccurrences / stats.totalRequests * 100 : 0` | Ratio of anti-pattern occurrences (evaluated over filtered requests) to total requests; can exceed 100% because one request may trigger multiple rules |
| `topLanguage` | `byLanguage.labels[0] ?? 'Unknown'` | Unused in UI |
| `oldTechCount` | Count of lowercased `byLanguage.labels` present in `LEGACY_TECH` + for each of first 100 sessions returned by `getSessions({page:1,pageSize:100,filter})` (RPC caps pageSize at 100), +1 if `firstMessage.toLowerCase()` contains any `LEGACY_KEYWORDS` (first matching keyword only, one increment per session) | Languages from every turn; legacy keyword scan from sessions' first request first 120 chars |
| `hourlyPeak` | `Math.max(...(hourly.hours ?? [0]))` from `getHourlyDistribution(filter)` | Human-typed only |
| daily cumulative fields | `buildDailyCumulative(dailyActivity.labels, dailyActivity.loc, dailyActivity.values, dailyActivity.sessions)` | Every turn (dailyActivity uses `filter`, not humanFilter) |

Legacy sets:
- `LEGACY_TECH`: `cobol, fortran, perl, basic, vb6, visualbasic, pascal, delphi, assembly, asm, ada, mumps, rpg, clipper, foxpro, tcl, awk`.
- `LEGACY_KEYWORDS`: `jquery, backbone, knockout, extjs, prototype.js, mootools, coffeescript`.

### Achievement definitions (complete list — 17)

Evaluation helper `thresholdEval(field, target, labelFn)`: `progress = Math.min(100, value / target * 100)`, `label = labelFn(value, target)`, `unlocked = progress >= 100`.

| # | ID | Title | Category | Tier | XP | Icon | Description | Requirement / evaluate formula | Progress label |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `linux-kernel-1x` | Kernel Hacker | volume | gold | 50 | penguin | Generated one Linux kernel worth of AI code (27.8M LoC) | `totalAiLoc >= 27,800,000` (`formatNum` in description renders 27.8M) | `{formatNum(v)} / {formatNum(27.8M)} LoC` → `… / 27.8M LoC` |
| 2 | `linux-kernel-5x` | Linus v2 | volume | diamond | 100 | fire | Generated 5x Linux kernels worth of AI code | `totalAiLoc >= 139,000,000` (27.8M × 5) | `{(v / 27,800,000).toFixed(1)}x kernels` |
| 3 | `thousand-sessions` | Session Marathoner | volume | silver | 25 | runner | Started 1,000 coding agent sessions | `totalSessions >= 1,000` | `{formatNum(v)} / 1,000` |
| 4 | `ten-k-requests` | 10K Club | volume | bronze | 15 | chat | Sent 10,000 requests to AI agents | `totalRequests >= 10,000` | `{formatNum(v)} / 10K` |
| 5 | `hundred-k-requests` | The Machine | volume | gold | 50 | robot | Sent 100,000 requests to AI agents | `totalRequests >= 100,000` | `{formatNum(v)} / 100K` |
| 6 | `streak-7` | Week Warrior | consistency | bronze | 10 | flexBicep | 7-day coding streak with AI | `maxStreak >= 7` | `{v} / 7 days` |
| 7 | `streak-30` | Monthly Machine | consistency | silver | 30 | fire | 30-day coding streak with AI | `maxStreak >= 30` | `{v} / 30 days` |
| 8 | `streak-100` | Centurion | consistency | diamond | 75 | crown | 100-day coding streak with AI | `maxStreak >= 100` | `{v} / 100 days` |
| 9 | `polyglot` | Polyglot | diversity | silver | 25 | globe | Used AI with 10+ programming languages | `uniqueLanguages >= 10` | `{v} / 10 languages` |
| 10 | `model-explorer` | Model Explorer | diversity | silver | 20 | microscope | Used 5+ different AI models | `uniqueModels >= 5` | `{v} / 5 models` |
| 11 | `tool-master` | Toolsmith | mastery | gold | 40 | wrench | Used 20+ different AI tools | `uniqueTools >= 20` (workflow clusters) | `{v} / 20 tools` |
| 12 | `patient-one` | The Patient One | mastery | gold | 40 | meditation | Cancel rate below 5% over 1000+ requests | If `totalRequests < 1000`: progress `min(100, totalRequests/1000*100)`, label `{formatNum(totalRequests)}/1K needed`, unlocked false. Else progress = `cancelRate < 5 ? 100 : max(0, 100 - (cancelRate - 5) * 20)`; label `{cancelRate.toFixed(1)}% cancel rate`; unlocked only `cancelRate < 5` (strict) | dynamic |
| 13 | `pair-programmer` | True Pair Programmer | mastery | silver | 25 | handshake | Average 20+ requests per session | `avgSessionRequests >= 20` | `{v.toFixed(1)} avg reqs/session` |
| 14 | `dinosaur` | Digital Dinosaur | humor | silver | 20 | dinosaur | Used AI with legacy tech (COBOL, Fortran, jQuery...) | `oldTechCount > 0` → progress 100, label `{n} legacy sessions`, unlocked; else 0 / "No legacy tech" | dynamic |
| 15 | `night-owl` | Night Owl | humor | bronze | 15 | owl | 500+ prompts you typed between midnight and 5am | `lateNightRequests >= 500` | `{v} / 500` |
| 16 | `weekend-warrior` | Weekend Warrior | humor | bronze | 15 | beach | 1,000+ prompts you typed on weekends | `weekendRequests >= 1000` | `{formatNum(v)} / 1,000` |
| 17 | `speed-demon` | Speed Demon | humor | silver | 20 | bolt | Peak hour with 50+ prompts you typed | `hourlyPeak >= 50` | `{v} / 50 peak/hr` |

XP totals: Volume 240, Consistency 115, Diversity 45, Mastery 105, Fun & Quirky 70 = **575 XP** max. Tier totals: Bronze 4 (15+10+15+15=55 XP), Silver 7 (25+30+25+20+25+20+20=165 XP), Gold 4 (50+50+40+40=180 XP), Diamond 2 (100+75=175 XP).

### "Latest Unlock" badge
- Shown only if `unlocked.length > 0`. Selected as unlocked achievement with greatest `unlockedAt` timestamp (`[...unlocked].sort((a,b)=>(b.unlockedAt??0)-(a.unlockedAt??0))[0]`).
- Displays label **"Latest Unlock"**, the achievement icon with tier color, title, tier tag, `{xp} XP`, description, clock icon + `Unlocked {formatDate(unlockedAt)}` (or "just now" if no date), and a share button (`data-ach-id`, title "Share").
- `formatDate(ts)`: `diffDays = floor((now - ts) / 86,400,000)`: 0 → `today`; 1 → `yesterday`; 2–6 → `{n} days ago`; ≥7 → `new Date(ts).toLocaleDateString('en-US', {month:'short', day:'numeric', year: currentYear ? undefined : 'numeric'})`.

### Unlock date estimation and persistence
- State stored in webview state key `achievementState: { unlockDates: Record<achievementId, epochMs> }`.
- On each render, `evaluateAchievements(stats)` evaluates all achievements. If `unlocked` and no stored date for that id, stores `estimateUnlockDate(id, stats) ?? Date.now()`. Always calls `saveAchState(achState)` (writes webview state). Dates are never cleared/revoked even if a different filter later evaluates an achievement as locked (the date is only displayed when currently unlocked).
- `estimateUnlockDate`:
  - `linux-kernel-1x`, `linux-kernel-5x`: first day in `dailyCumulativeLoc` reaching threshold (27.8M / 139M) → that date at `T12:00:00` local.
  - `ten-k-requests`, `hundred-k-requests`: first day in `dailyCumulativeReqs` (from dailyActivity `values`, **every turn**) reaching 10,000 / 100,000.
  - `thousand-sessions`: first day in `dailyCumulativeSessions` reaching 1,000.
  - `streak-7`, `streak-30`, `streak-100`: `findStreakDate` walks `dailyLabels` (days with dailyActivity values >0, all turns) computing consecutive date gaps of exactly 1 day; returns date of day when streak reaches target; null if never.
  - `polyglot`, `model-explorer`, `tool-master`, `night-owl`, `weekend-warrior`, `speed-demon`, `patient-one`, `pair-programmer`, `dinosaur` (gradual set): if dailyLabels non-empty, returns `dailyLabels[floor(len * 0.75)] + 'T12:00:00'` (a fixed estimated point at ~75% through the daily history); null if no labels → fallback `Date.now()`.
  - Any other/unextracted case → null → `now`.
- Note: estimated dates use all-turn daily labels/requests/sessions while `maxStreak` unlock criterion uses human-typed days; date estimate is approximate by design.

## Interactions

### Page load
- **Trigger:** Click Level Up → Achievements (or persisted active tab on Level Up load).
- **Behavior:** `renderAchievements(container, filter)` immediately renders `LoadingScreen` message **"Computing achievements..."**.
  - Parallel batch `rpcAllSettled` with individual fallbacks:
    - `getStats(filter)` fallback `{totalSessions:0,totalRequests:0,totalWorkspaces:0}`
    - `getCodeProduction(filter)` fallback `{summary:{totalAiLoc:0,totalUserLoc:0}}`
    - `getWorkLifeBalance(filter)` fallback `null`
    - `getAntiPatterns(filter)` fallback `{totalOccurrences:0}`
    - `getHourlyDistribution(filter)` fallback `{hours:[]}`
  - Then sequential awaited (not allSettled; failure propagates):
    - `getSessions({page:1,pageSize:100,filter})` (RPC caps pageSize to 100)
    - `getDailyActivity(filter)`
    - `getSessions({page:1,pageSize:1,filter})`
    - `getCodeProduction(filter)` again (only labels)
    - `getConsumption(filter)` via `getAchievementConsumption` (catches "Token reporting is temporarily disabled → `{modelTotals:{}}`"; other errors rethrow)
    - `getWorkflowOptimization(filter)`
  - Computes `AchievementStats`, evaluates all achievements, saves unlock dates, renders page, wires category tabs and share buttons.
- **Failure:** Any non-allSettled RPC rejection bubbles to `withErrorBoundary('Level Up', …)`: "⚠️ Failed to render Level Up / {message} / Try reloading the dashboard (Ctrl+Shift+P → "AI Engineer Coach: Reload Data")".

### Switch category tab
- **Trigger:** Click `All`, `Volume`, `Consistency`, `Diversity`, `Mastery`, or `Fun & Quirky`.
- **Behavior:** Toggles `ach-tab-active`; filters `evaluated` by category (all for `all`); splits unlocked/locked; sorts locked by progress descending; re-renders `#ach-list`; re-wires share buttons. Hero, tiles, roadmap, showcase unchanged. No state persisted for selected tab.

### Copy achievement share text
- **Trigger:** Click share icon on an unlocked achievement.
- **Behavior:** Copies text to clipboard; on success icon becomes check circle with green `ach-share-copied` class for 2 s. No toast. No error handling.

### Change global sidebar filter
- **Trigger:** Workspace/harness/date filter change in sidebar.
- **Behavior:** `app.ts` re-renders current page, re-fetching all analytics with new filter; achievement evaluation reflects new filter; unlock dates persist.

### Enable feature (if experiment disabled)
- **Trigger:** Click Achievements tab while `experiments.achievements === false`.
- **Behavior:** Shows enable card with checkbox "Disabled"; checking sets experiment true, removes OFF badge, renders Achievements.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns (used fields) | Notes |
|---|---|---|---|---|
| `getStats` → `DashboardAnalyzer.getStats` | Load | `DateFilter` | `{totalSessions,totalRequests,totalWorkspaces}` | Sessions filtered by last activity/creation date in range; `totalRequests` sums full `session.requestCount`. |
| `getCodeProduction` → `ProductionAnalyzer.getCodeProduction` (called twice) | Load | `DateFilter` | `{summary:{totalAiLoc,totalUserLoc}, byLanguage:{labels, aiLoc, userLoc}}` | Summary + labels. Top 15 languages sorted by AI LoC desc. |
| `getWorkLifeBalance` → `TimelineAnalyzer.getWorkLifeBalance` | Load | `DateFilter` | `{maxStreak, weekendReqs, timeDistribution:{lateNight,…}} \| null` | Human-typed turns only; null when no human requests in range. |
| `getAntiPatterns` → `PatternsAnalyzer.getAntiPatterns` | Load | `DateFilter` | `{totalOccurrences, patterns:[…]}` | All filtered requests; occurrence sum across active rules. |
| `getHourlyDistribution` → `DashboardAnalyzer.getHourlyDistribution` | Load | `DateFilter` | `{hours:number[24], byType}` | Human-typed prompts only. |
| `getSessions` → `TimelineAnalyzer.getSessions` | Load (twice) | `{page:1,pageSize:100,filter}` and `{page:1,pageSize:1,filter}` | `{total, sessions:[{sessionId, workspaceName, requestCount, firstMessage}]}` | `firstMessage` = first request `messageText` substring 0–120. Panel RPC caps pageSize at 100. Sessions sorted by `lastMessageDate` desc. |
| `getDailyActivity` → `DashboardAnalyzer.getDailyActivity` | Load | `DateFilter` | `{labels, values, loc, sessions, …}` | Daily labels for days with any request; values = request count (every turn); loc; session counts. |
| `getConsumption` → `ConsumptionAnalyzer.getConsumption` (wrapped) | Load | `DateFilter` | `{modelTotals: Record<string,number>}` | Disabled in current build (`FF_TOKEN_REPORTING_ENABLED=false`): RPC returns error `Token reporting is temporarily disabled`, caught → empty totals. Canvas stub for `getConsumption`? (not relevant; Level Up hidden). |
| `getWorkflowOptimization` → `WorkflowAnalyzer.getWorkflowOptimization` | Load | `DateFilter` | `{clusters:[{id,…}], totalRepetitions, estimatedTimeSavedMins, topWorkspaces}` | Clusters: prompts with trimmed length ≥15, not noise (harness-injected markers `# AGENTS.md instructions`, `<environment_context`, `<INSTRUCTIONS`, `<user_instructions`, separators, `system…`, >2000 chars, confirmations/continue/yes/no etc.), ≥2 tokens after normalization; fingerprint = sorted first 4 tokens; min 3 occurrences; max 200 clusters. `uniqueTools` uses cluster count. |
| `navigator.clipboard.writeText` (browser Clipboard API) | Share icon click | text | Promise | No fallback/error UI. |
| Level Up badge | Shell render | `getSdlcToolAnalysis` | mcp servers | Not part of this tab. |

## Page Relationships

- **From:** Sidebar Level Up → Achievements tab; persisted `activeLabTab === 'achievements'`.
- **To:** Other Level Up tabs (Learning, SDLC, Share); clipboard copy only (no external navigation).
- **Data coupling:** Uses same analyzers as Dashboard/Patterns/Timeline/Workflow. `getWorkflowOptimization` also powers the orphan `page-workflows.ts` (exists but not routed in `app.ts`; its data is exposed via RPC and chat tool `aiEngineerCoach_workflows`) and `getInsights` / `page-insights.ts` similarly orphaned (chat tool `aiEngineerCoach_insights`). `getCodeProduction`, `getStats`, `getWorkLifeBalance`, `getAntiPatterns` are also used by Share card. Achievement state is shared only with Level Up shell badge count (`achievementState.unlockDates`).

## Business Rules and Edge Cases

- **Thresholds:** See table; all thresholds inclusive `>=` except Patient One requires `cancelRate < 5` strictly and `totalRequests >= 1000` gate; Dinosaur requires `oldTechCount > 0`.
- **Human vs every turn:** `maxStreak`, `weekendRequests`, `lateNightRequests`, `hourlyPeak` count only human-typed turns (`nonHumanKind == null`; `WorkLifeBalanceResult.turnBasis` tracks excluded automated turns). Volume metrics `totalRequests`, `totalAiLoc`, `totalSessions`, `uniqueLanguages`, `uniqueModels`, `uniqueTools` count every turn as returned by their analyzers. Daily cumulative data for date estimation also uses every-turn daily activity.
- **Feature flag:** `FF_TOKEN_REPORTING_ENABLED = false` disables `getConsumption` and `getBurndown`/credits RPCs with error `Token reporting is temporarily disabled`; Achievements catches exactly that message, so Model Explorer stays at 0 progress and locked in the current build. If flag is enabled, unique models counts normalized model keys from consumption.
- **Tier colors/difficulty:** Bronze `#cd7f32`, Silver `#8b949e`, Gold `#d29922`, Diamond `#58a6ff`; used for icon color (`--rarity-color` / `--tier-color`), tags, chips, showcase.
- **Progress bar color:** In roadmap/list rows: done green; else progress ≥`PROGRESS_ALMOST` (70) yellow; ≥`PROGRESS_STARTED` (30) blue; else `var(--border)`. XP hero bar width uses `completePct.toFixed(1)`.
- **Empty states:** No data → all 0 progress, all locked, header `0 / 17 Unlocked`, `0%`, tiles `0.00x`, `0`, `0d`, `0`; no Latest Unlock showcase; list shows `Locked (17)` divider and all rows sorted by progress desc (ties preserve original order). Locked divider only rendered if locked.length > 0.
- **Filter effects:** Filtering to a narrow date/workspace range can lower metrics and lock achievements visually; stored unlock dates persist. `getSessions` filtered by last activity/creation within range, pageSize cap 100 for legacy keyword scan (sessions beyond first 100 not scanned).
- **Overflow/edge values:** `cancelRate` denominator 0 guard returns 0; Patient One label uses one decimal. `hourlyPeak` can be `-Infinity` if the RPC fails (allSettled fallback `hours: []`). `getStats` `totalRequests` sums `session.requestCount` for sessions whose last activity is in range, so it may include requests outside a requested date range (analyzer definition). `uniqueLanguages` includes whatever language labels the analyzer returns (top 15, may include `unknown`/`text`).
- **Unlock date edge:** `estimateUnlockDate` for gradual achievements picks 75% point of dailyLabels; if no daily labels returns null and caller uses `Date.now()`. `findThresholdDate` requires labels array aligned with cumulative array; if cumulative empty returns null.
- **Persistence:** Only `achievementState.unlockDates` persisted in webview state; no backend persistence. Category tab selection not persisted. Clipboard copy requires webview clipboard permission; failure unhandled.
- **Accessibility:** Native buttons for tabs/share; status changes (check icon) not announced; no ARIA labels on roadmap/list; color-coded tiers also labelled textually (tier tags); progress bars are CSS divs with text labels; keyboard activation works on native buttons.
- **Docs discrepancies:** `docs/content/level-up/achievements.md` lists "Breadth" as category vs code `Diversity`; lists summary stat tile "Longest Streak — Your longest consecutive run of days you typed a prompt" (matches); says "Session Marathoner" under Consistency though code categorizes it **Volume**; says volume badges count every turn and streaks/time-of-day only typed prompts (matches code, except date estimates); docs do not mention that Model Explorer is disabled by the token-reporting feature flag or that Toolsmith uses workflow clusters rather than distinct tools. Tier color table says Bronze Brown, Silver Gray, Gold Yellow, Diamond Blue (matches hex colors).
- **Privacy/network:** All RPCs are local analytics; no network calls; no LLM. Share text is copied only on explicit click.

## Recreation Checklist

1. Implement Level Up Achievements tab (`data-lab-tab="achievements"`) with persisted tab and experiment toggle behavior.
2. Render loading screen "Computing achievements...", then fetch the 5 allSettled metrics + 5 direct RPCs; apply fallbacks and token-disabled catch.
3. Compute AchievementStats exactly (human vs every-turn fields, legacy tech counts, cancel rate, avg reqs/session, hourly peak, daily cumulative).
4. Define all 17 achievements with id/title/category/tier/xp/icon/description/evaluate logic and tier/category labels/icons/colors.
5. Evaluate thresholds with progress 0–100, unlocked rules, sort locked desc; estimate unlock dates and persist `achievementState.unlockDates`.
6. Render hero XP (`totalXP / 575 XP`), count-based progress bar, 4 headline tiles, tier chips, Latest Unlock showcase, roadmap by category with nodes/connectors/progress, category tabs, and list with unlocked/locked divider.
7. Wire clipboard copy text and 2 s icon feedback.
8. Handle empty data, filter changes, error boundary, badge count, and edge cases (`hourlyPeak`, disabled consumption, pageSize cap).
9. Verify formulas with sample data (e.g., totalAiLoc 27.8M unlocks Kernel Hacker + estimated date from cumulative loc; 1000 requests with cancel rate <5 unlocks Patient One).
