# 17. Achievements

> **Section:** Level Up → Achievements tab
> **Route key:** `level-up` (Level Up tab id `achievements`)
> **Source files:** `packages/opencode-plugin/gui/page-levelup.ts` (`achievementsTab`, `buildAchievements`, `threshold`, `tierVariant`), `gui/format.ts` (`LINUX_KERNEL_LOC`, `formatNum`, `linuxKernels`, `sum`), `gui/components.ts` (`statCard`, `section`), `gui/shell-controller.ts` (`fetchPage` case `level-up`), `gui/data-types.ts` (`LevelUpData`), `src/coach-service.ts` (`getLevelUpData`), `src/core/analyzer-insights.ts` (`getInsights` consumed by SDLC tab), `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`.

## Overview

The Achievements tab is a read-only XP progression summary computed entirely client-side from the `getLevelUpData` payload for the active global filter. It evaluates **14 achievements** (not the upstream 17), with a maximum of **515 XP**, across four tier badges (Bronze, Silver, Gold, Diamond). The current implementation has **no categories, no sorting/filter controls, no unlock dates, no persistence, no "Latest Unlock" showcase, no icon set, no roadmap, and no share buttons**.

All data is local analytics; no model or network calls. Level Up is not gated on `capabilities.llm`; Achievements renders even when LLM features are off.

### Level Up shell context (shared)

- Route page `level-up`, label "Level Up", group "Lab", icon `graduation-cap`.
- Header "Level Up" / "Grow your agentic engineering practice"; pill tabs `levelup-tabs`: Learning, Achievements, Agentic SDLC, Share. Active tab persisted via host Preferences (`ai-engineer-coach.preferences.v1` → `levelTab`), default `learning`.
- Loading: `shell-controller` fetches `getLevelUpData({filter})`, `getSdlcToolAnalysis({filter})`, `getSdlcRepoScan({})`; only `getLevelUpData` failure errors the page (error view + Retry). Page title loading text `Loading Level Up`.
- No experiment/OFF cards, no tab badges, no per-tab agent or model calls, no canvas host variant.
- Global filter: range (`7d`/`30d`/`90d`/`all`, default `30d`) + workspace; wire filter contains `fromDate` (unless `all`) and `workspaceId` only.

## Layout and Regions

```
Level Up                                  [Learning] [Achievements] [Agentic SDLC] [Share]
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ [XP  unlockedXp / 515  (n of 14 unlocked)] [AI Lines of Code] [Linux Kernels]           │
│ [Longest Streak] [Flow Score] [Sessions] [Requests]                                     │
├────────────────────────────────────────────────────────────────────────────────────────┤
│ Achievements                                                                             │
│ ┌ Locked|Unlocked  Title  [Tier]  50 XP                    {progressLabel} ┐             │
│ │ Description                                                              │             │
│ │ [progress bar, 0..100]                                                   │             │
│ └──────────────────────────────────────────────────────────────────────────┘             │
│ … one frame per achievement in fixed definition order                                   │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

`achievementsTab(d)` returns only two regions: a wrapping row of **7 stat cards**, then a section titled **"Achievements"** containing one `ui.frame` per achievement (`key: "ach-${row.id}"`) in the fixed order of `buildAchievements`.

Row contents:
- Top row: badge "Unlocked" (`success`) or "Locked" (`subtle`); title (13px semibold, strong if unlocked else weak); tier badge via `tierVariant` (`Gold → warning`, `Silver → accent`, `Diamond → accent`, else `subtle`); `${xp} XP`; spacer; right-aligned `progressLabel`.
- Description line (11px `text-weaker`, wrapped).
- `ui.progressBar({ value: row.progress, max: 100, height: 4, tone: unlocked ? "success" : "accent", label: "${title} progress" })`.

No tabs, filters, unlock dates, relative dates, icons, copy/share buttons, or category grouping are rendered.

## Controls and Fields

This tab has **no interactive controls** of its own. Only the shared Level Up tab bar and global header controls (range/workspace/Sync) affect it.

| Element | Type | Behavior |
|---|---|---|
| Level Up tabs | Native `ui.tabs` | Switch to Learning / Agentic SDLC / Share; persists `levelTab` preference. |
| Stat cards | Display | 7 cards described below. |
| Achievement rows | Display | Fixed order; progress bar label `${title} progress`. No click handler, tooltip, or copy action. |
| Global range/workspace | Shell selectors | Trigger cache invalidation + `getLevelUpData` refetch for the new filter; all values recompute immediately from the new payload. |

## Data Displayed

### Headline stat cards (exact order and formulas)

| Card label | Value | Sub | Tone / notes |
|---|---|---|---|
| XP | `${unlockedXp} / ${totalXp}` | `${unlocked.length} of ${rows.length} unlocked` | default; `totalXp = sum(all 14 xp) = 515`; `unlockedXp = sum(unlocked xp)` |
| AI Lines of Code | `formatNum(totalAiLoc)` | — | `codeProduction.summary.totalAiLoc` |
| Linux Kernels | `linuxKernels(totalAiLoc)` = `${(totalAiLoc / 27_800_000).toFixed(2)}x` | `"27.8M LoC each"` | `LINUX_KERNEL_LOC = 27_800_000` |
| Longest Streak | `${workLifeBalance?.maxStreak ?? 0}d` | — | `status-warning`; human-typed prompt streak (nullable WLB) |
| Flow Score | `Math.round(asFiniteNumber(flowState.overallFlowScore))` | — | `status-info`; typed-prompt flow score 0–100 |
| Sessions | `formatNum(stats?.totalSessions)` | — | filtered session count |
| Requests | `formatNum(stats?.totalRequests)` | — | filtered request count |

`asFiniteNumber(value, fallback = 0)` returns the value only if it is a finite number, else 0. `formatNum`: finite/non-negative: `≥1e9` one-decimal `B`, `≥1e6` one-decimal `M`, `≥1e3` one-decimal `K`, otherwise rounded integer; negatives shown as `String(Math.round(n))`; non-finite → `"0"`.

### Achievement evaluation helpers

`threshold(id, title, tier, xp, description, value, target, label)` returns:
- `progress = Math.min(100, target > 0 ? (value / target) * 100 : 0)` (not clamped at lower bound; missing values are coerced to 0 before this call).
- `unlocked = progress >= 100` (all conditions inclusive `>=`).
- `progressLabel = label(value, target)`.
- `value` sources are coerced with `asFiniteNumber`, except `wlb?.timeDistribution?.lateNight` and `wlb?.weekendReqs` which are also passed through `asFiniteNumber`.

Shared inputs:
- `totalAiLoc = codeProduction.summary.totalAiLoc`
- `totalSessions = stats.totalSessions`
- `totalRequests = stats.totalRequests`
- `maxStreak = workLifeBalance.maxStreak`
- `languages = (codeProduction.byLanguage.labels ?? []).length`
- `avgReqs = totalSessions > 0 ? totalRequests / totalSessions : 0`
- `clusters = (workflowOptimization.clusters ?? []).length`
- `flowScore = flowState.overallFlowScore`
- `lateNight = workLifeBalance.timeDistribution.lateNight`
- `weekendReqs = workLifeBalance.weekendReqs`

### Complete achievement definitions (14)

| # | ID | Title | Tier | XP | Description | Value / threshold | Progress label |
|---|---|---|---|---|---|---|---|
| 1 | `linux-1x` | Kernel Hacker | Gold | 50 | Generated one Linux kernel worth of AI code (27.8M LoC) | `totalAiLoc / 27_800_000` (unlock ≥) | `${formatNum(v)} / 27.8M LoC` |
| 2 | `linux-5x` | Linus v2 | Diamond | 100 | Generated 5x Linux kernels worth of AI code | `totalAiLoc / 139_000_000` (27.8M × 5) | `linuxKernels(v)` → `${(v / 27_800_000).toFixed(2)}x` |
| 3 | `sessions-1k` | Session Marathoner | Silver | 25 | Started 1,000 coding agent sessions | `totalSessions / 1000` | `${formatNum(v)} / 1,000` |
| 4 | `requests-10k` | 10K Club | Bronze | 15 | Sent 10,000 requests to AI agents | `totalRequests / 10000` | `${formatNum(v)} / 10K` |
| 5 | `requests-100k` | The Machine | Gold | 50 | Sent 100,000 requests to AI agents | `totalRequests / 100000` | `${formatNum(v)} / 100K` |
| 6 | `streak-7` | Week Warrior | Bronze | 10 | 7-day coding streak with AI | `maxStreak / 7` | `${v} / 7 days` |
| 7 | `streak-30` | Monthly Machine | Silver | 30 | 30-day coding streak with AI | `maxStreak / 30` | `${v} / 30 days` |
| 8 | `streak-100` | Centurion | Diamond | 75 | 100-day coding streak with AI | `maxStreak / 100` | `${v} / 100 days` |
| 9 | `polyglot` | Polyglot | Silver | 25 | Used AI with 10+ programming languages | `languages / 10` where `languages = byLanguage.labels.length` | `${v} / 10 languages` |
| 10 | `toolsmith` | Toolsmith | Gold | 40 | Repeated workflows worth turning into skills | `clusters / 20` (`workflowOptimization.clusters.length`) | `${v} / 20 workflows` |
| 11 | `pair` | True Pair Programmer | Silver | 25 | Average 20+ requests per session | `avgReqs / 20` (`totalRequests / totalSessions`, 0 sessions → 0) | `${v.toFixed(1)} avg reqs/session` |
| 12 | `flow-70` | In the Zone | Gold | 40 | Reached a flow score of 70+ | `flowScore / 70` | `${Math.round(v)} / 70 flow score` |
| 13 | `night-owl` | Night Owl | Bronze | 15 | 500+ prompts you typed between midnight and 5am | `lateNight / 500` | `${formatNum(v)} / 500` |
| 14 | `weekend` | Weekend Warrior | Bronze | 15 | 1,000+ prompts you typed on weekends | `weekendReqs / 1000` | `${formatNum(v)} / 1,000` |

XP totals: **Gold 180** (50+50+40+40), **Diamond 175** (100+75), **Silver 105** (25+30+25+25), **Bronze 55** (15+10+15+15), **Total 515 XP**. Counts by tier: Bronze 4, Silver 4, Gold 4, Diamond 2. There are no category assignments or category icons in the current code.

### Metric semantics (from analyzers)

- `stats.totalSessions` / `stats.totalRequests`: filtered sessions by workspace/date; requests are `session.requestCount` summed over filtered sessions.
- `totalAiLoc`: filtered production total (AI code blocks/edit telemetry).
- `maxStreak`, `lateNight`, `weekendReqs`: `TimelineAnalyzer.getWorkLifeBalance(filter)` over human-typed turns only; WLB returns `null` when no human requests → fields become 0. `lateNight` counts local hours `0–5`; weekend is local Saturday/Sunday.
- `languages`: number of label entries returned by `getCodeProduction` (top languages list; not normalized/deduped here).
- `clusters`: count of repeated-prompt workflow clusters returned by `WorkflowAnalyzer.getWorkflowOptimization(filter)`.
- `flowScore`: `FlowAnalyzer.getFlowState(filter).overallFlowScore` (0–100, 0 when no eligible days).

## Interactions

### Page load / filter change

- **Trigger:** select Level Up → Achievements, reload/refresh, or change global range/workspace while on Level Up.
- **Behavior:** shell fetches `getLevelUpData({filter})` (plus SDLC calls); `achievementsTab` computes rows synchronously from the payload. Loading shows `Loading Level Up`; fatal `getLevelUpData` failure shows error view with **Retry**.
- **Data freshness:** no client-side persistence; unlocking/relocking follows the current payload each render. Switching away and back does not refetch if the page is cached for the same filter key; changing filter refetches.

### Tab switch

- **Trigger:** click another Level Up tab.
- **Behavior:** `setLevelTab(tab)` updates `uiState.levelTab`, writes `levelTab` to host Preferences, bumps revision; no RPC.

## API and Data Dependencies

| RPC / method | Trigger | Input | Used fields | Notes |
|---|---|---|---|---|
| `getLevelUpData` → `CoachService.getLevelUpData(filter)` | Level Up page fetch | `{ filter: { fromDate?, workspaceId? } }` (nested or flat accepted; date strings must be real `YYYY-MM-DD`, else RPC error) | `stats`, `codeProduction.summary.totalAiLoc`, `codeProduction.byLanguage.labels`, `workLifeBalance`, `flowState.overallFlowScore`, `workflowOptimization.clusters` | Synchronous local analyzer bundle. `getLevelUpData` also returns `insights`, `dailyActivity`, `antiPatterns`, `workTypes` used by other Level Up tabs. |
| `getCapabilities` | Shell load/refresh | `{}` | `llm` | Not used by Achievements; fallback treats undefined as LLM available. |
| Host Preferences (`Store` service) | Tab change / app start | key `ai-engineer-coach.preferences.v1` field `levelTab` | — | Only persisted Achievements-related state is the selected Level Up tab. |

No clipboard, filesystem writes, network, or model calls are performed by Achievements.

## Business Rules and Edge Cases

- **Threshold inclusive:** unlock requires `progress >= 100`, equivalent to `value >= target` for all 14; zero/missing values yield 0 progress and "Locked".
- **Progress display:** capped at 100; `progressBar` receives value 0–100, green (`success`) when unlocked, accent otherwise. No yellow/blue intermediate color tiers.
- **Empty/sparse payload:** absent fields coerce to 0/empty arrays; all 14 achievements locked; XP `0 / 515`, `0 of 14 unlocked`; cards show 0; labels render 0 values (e.g. `0 / 27.8M LoC`, `0.0 avg reqs/session`).
- **No unlock memory:** no `achievementState`, no persisted unlock dates; a narrow filter can lock an achievement that is unlocked under a wider filter.
- **`languages` not filtered:** includes every label the analyzer returns (unlike Learning's `dedupeLanguages`).
- **`toolsmith` semantics:** counts repeated-prompt workflow clusters, not distinct tools.
- **`night-owl`/`weekend`:** human-typed prompt counts only (non-human/automated turns excluded by WLB analyzer). `maxStreak` also human-only.
- **`flow-70`:** replaced upstream mastery/humor achievements in this implementation; `flowState.overallFlowScore` is used directly.
- **No loading/error state inside tab:** only the shared page loading/error view; errors from other merged SDLC calls are swallowed.
- **Accessibility:** all rows are non-interactive `ui.frame`s with text labels and `progressBar` labels; tier is conveyed by text badge ("Gold" etc.), not color alone.

## Current Limitations / Deferred (Upstream-Only)

Not implemented; do not recreate as current:
- Upstream 17-definition list (includes model-explorer, patient-one, dinosaur, speed-demon and different IDs/semantics for toolsmith and achievement IDs). Current exact IDs are the 14 above (`linux-1x`, `linux-5x`, `sessions-1k`, `requests-10k`, `requests-100k`, `streak-7`, `streak-30`, `streak-100`, `polyglot`, `toolsmith`, `pair`, `flow-70`, `night-owl`, `weekend`).
- Category grouping (Volume/Consistency/Diversity/Mastery/Fun & Quirky), category tabs/filters, category icons/labels.
- Unlocked-first ordering, locked sorted by progress, `Locked (n)` divider.
- Estimated unlock dates, `achievementState.unlockDates` persistence, "Latest Unlock" showcase, relative date formatting, share/copy buttons and 2 s copied feedback.
- Individual achievement icons (penguin, fire, runner, etc.), tier hex color styling, roadmap connectors/nodes, tier rarity chips.
- Peak Reqs/Hr headline tile, `totalDays`/`topLanguage`/`oldTechCount`/`cancelRate`/`uniqueModels`/`uniqueTools`/`hourlyPeak` stats, token-reporting feature flag handling, export summaries from Achievements tab.

## Recreation Checklist

1. In `page-levelup.ts`, implement `buildAchievements(d)` returning the 14 rows in the exact definition order with exact IDs, titles, tiers, XP, descriptions, thresholds, and label functions; implement `threshold` progress/unlock math and `tierVariant`.
2. Render the 7 stat cards with exact labels/formulas and the "Achievements" section rows (`ach-${id}` frame, Unlocked/Locked badge, title, tier badge, XP text, spacer, progressLabel, description, progress bar with `${title} progress` label).
3. Ensure the shared Level Up shell persists `levelTab` in host Preferences and fetches `getLevelUpData` with the wire range/workspace filter; keep loading/error handled by shell.
4. Do not add categories, filters, unlock dates, icons, sharing, or persistence for this version.
5. Verify with `tests/gui-pages.test.mjs` (Achievements tab shows "Kernel Hacker", "Unlocked", "1.08x" for 30M LoC mock; XP/unlocked counts from mock payload) and `tests/coach-service.test.ts` (`getLevelUpData` includes required keys and `workTypes`).
