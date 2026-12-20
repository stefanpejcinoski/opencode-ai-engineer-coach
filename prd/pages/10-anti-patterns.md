# 10. Anti-Patterns

> **Area:** Improve (sidebar group "Improve")
> **Route key:** `anti-patterns`
> **Source files:** `gui/page-antipatterns.ts`, `gui/app.ts`, `gui/format.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `src/rpc.ts` (`getAntiPatterns`), `src/index.ts`, `src/coach-service.ts` (`getAntiPatterns`), `src/core/analyzer.ts`, `src/core/analyzer-patterns.ts`, `src/core/detector-registry.ts`, `src/core/detectors/scoring.ts`, `src/core/rule-pipeline.ts`, `src/core/curiosity-patterns.ts`, `src/core/analyzer-config.ts`, `src/core/analyzer-context.ts`, `src/core/rules/*.md` (45 built-in rules), `tests/gui-pages.test.mjs`, `tests/coach-service.test.ts`, `tests/extensions.test.ts`
> **Host:** OpenCode Desktop native GUI plugin (contract `1.22`). Local-only; no LLM/network action on this page.

## Overview

Anti-Patterns shows four scored practice groups (Prompt Quality, Session Hygiene, Code Review, Tool Mastery), an Incomplete warning when rules fail to evaluate, and expandable finding cards (description, improvement suggestion, examples). Rules are a separate page (`rules`, see [11. Rule Editor](./11-rule-editor.md)); the page header has an **Open Rules** button that navigates there. There is no embedded Rules tab and no occurrence drill-down in the current GUI.

Findings come from:
1. **45 built-in markdown/DSL rules** in `src/core/rules/*.md` — 16 `prompt-quality`, 9 `session-hygiene`, 8 `code-review`, 12 `tool-mastery`, 0 `context-management` — plus trusted personal/project rules loaded through the trust gate.
2. **Native curiosity checks** appended under `prompt-quality` (activity balance and repeated inquiry wording).
3. **Native Context Health findings** appended under `tool-mastery`.
4. **Native Context Management findings** appended under `context-management`.

## Layout and Regions

```
Anti-Patterns                           [Open Rules]
<totalOccurrences> occurrence(s) across <patterns.length> finding(s)
[Findings] [Total occurrences] [Practice groups] [Failed rules]
(optional warning notice + "Rules Not Evaluated" list)
Practice Group Scores
  [group card] [group card] [group card] [group card]
  (optional "Curiosity tier: <tier>")
Findings
  ▸ <name> · <severity> · <N> occurrence(s)   [<group label>]
```

Empty state (when `patterns`, `groupScores`, and `failedRules` are all empty): header + `No anti-pattern findings for this filter — nice work, or widen the range.`

## Controls and Fields

| Control / Element | Type / Key | Behavior |
|---|---|---|
| Open Rules | Button, small outline | `ctx.actions.navigate("rules")` |
| Stat cards | Text cards | `Findings` (`patterns.length`), `Total occurrences` (`d.totalOccurrences`), `Practice groups` (`groupScores.length`), `Failed rules` (`failedRules.length`; value colored `status-warning` when > 0) |
| Failed-rules notice | Warning banner | Shown when `failedRules.length > 0`: `<N> rule(s) could not be evaluated — group scores and findings below are incomplete.` |
| Rules Not Evaluated | Section + bullet list | One line per failure: `• <ruleName ?? ruleId ?? "Rule"> (<group label>): <error ?? "evaluation failed">` |
| Group card | Frame key `ap-score-<group>` | Score `round(score)` + `/100` in `scoreTone`, group label, `scoreLabel(score)`, WoW/MoM badges, `<patternCount> finding(s)`, incomplete note if the group has `failedRules`, improvements/topIssue text |
| Finding card | Collapsible key `finding-<id>` | Collapsed unless `ctx.ui.openPatterns[id] === true`; title `<name> · <severity> · <occurrences> occurrence(s)`; badge = practice group label; toggles via `actions.togglePattern(id, open)` |

### Group card details

- Score tone: `>=80` `status-success`; `>=40` `status-warning`; `<40` `status-danger`.
- Score label (`format.ts`): `>=80` "Excellent", `>=60` "Good", `>=40` "Needs Work", else "Critical" (the tone for 40–59 is warning, so "Needs Work" and "Good" both use warning tone).
- Trend badges: `trendLabel(pct, "WoW")` and `"MoM"` — rounded integer, `0%`, `+N%`, or `-N%`.
- Incomplete line if `group.failedRules` non-empty: `Incomplete: <rule names> not evaluated`.
- Text: first two `improvements` joined with space, else `topIssue`, else nothing.
- After the card row, if `d.curiosityTier` is present: `Curiosity tier: <tier>`.

### Finding card body

- Severity badge: `high` → danger, `medium` → warning, else subtle; shows `N occurrence(s)` and group label.
- `description` text (wrapped).
- If `suggestion`: info-colored frame labeled **How to improve** with the suggestion.
- If `examples.length > 0`: heading `Examples (N)` and up to 8 bullets.

## Data and Backend Semantics

### RPC

| RPC | Input | Output consumed by page |
|---|---|---|
| `getAntiPatterns` | `{ filter: { fromDate?, toDate?, workspaceId? } }` (shell wraps global filter) | `{ patterns: AntiPattern[], totalOccurrences, groupScores: GroupScore[], failedRules: RuleFailure[], curiosityTier? }` |

`AntiPattern` fields: `id, name, severity, group, occurrences, description, suggestion, examples, details[], weeklyHist{labels,counts}, aggregate?`. `GroupScore` fields: `group, score, wowPct, momPct, topIssue, improvements[], patternCount, failedRules[]`. `RuleFailure` fields: `ruleId, ruleName, group, error`.
The page ignores `weeklyTrend`, `weeklyScores`, `pattern.details`, `pattern.weeklyHist`, and `pattern.aggregate`.

### Filters

Global header filters (workspace select + range segmented `7d`/`30d`/`90d`/`All`, default `30d`) produce `filter.fromDate` (local date, `now - (days-1)*86_400_000`, omitted for `All`) and optional `filter.workspaceId`. Page reports are cached per `page|range|workspace`; changing a filter clears that cache and refetches. There is no page-local filter bar.

### Detection pipeline

`Analyzer.getAntiPatterns(filter)` filters requests by timestamp and sessions by last activity, enriches requests with `sessionId`/`workspaceName`, and runs `detectAntiPatterns(reqs, sessions, skipIdeDetectors, requestSessionMap)`. The current plugin has no harness filter, so `skipIdeDetectors` is false and all rules run (10 built-in rules carry `requiresIdeContext: true` but are not skipped). Each rule is resolved through `resolveInheritance` (frontmatter `extends`), parsed by `parsePipeline` from its fenced ```detect block, and executed against either request rows (`scan: requests`, request rows copied with session `harness` and derived `humanTurn`) or raw sessions (`scan: sessions`).

Pipeline directives: `scan: requests|sessions`; `match:` DSL filter; `aggregate: count|ratio`; `check:` trigger DSL over `count`, `total`, `ratio`, `extra`; `examples:` template; `severity:` expression that upgrades severity to `high` when truthy; any other `key: expr` becomes a reduce expression exposed in `extra` (with `emitCount`/`emitTotal`/`emitRatio` overriding aggregates). Thresholds are substituted textually from `thresholds.<key>`. Missing detect block or missing both `match:` and `check:` never triggers. A rule that throws is recorded in `failedRules` and skipped; other rules still run.

Triggered rules become anti-patterns with templates filled (`{{count}}`, `{{total}}`, `{{pct}}`, `{{extra.key}}`, `{{thresholds.key}}`), examples (up to 3, template expanded), `details` capped at 200 (workspace details from `extra.workspaces`, else matched rows; request message truncated to 120 chars), and continuous weekly histogram (max 12 ISO weeks).

### Group scores, WoW/MoM

- `SEVERITY_PENALTIES`: `low = 3`, `medium = 7`, `high = 12`.
- Active detector count per group = count of rules in that group from `getActiveDetectors(skipIdeDetectors)` minus `failedRules` for the group (fallback 8 when zero/falsy).
- Score = `max(0, round(100 * (1 - penalty / (maxDetectors * 12))))` where `penalty` sums severity penalties of the group's patterns. Scores are computed only for `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`.
- Weekly base score per group (`detectors/scoring.ts`): `100 - rate*100` (0 empty week), where `prompt-quality` penalizes `0 < messageLength < 30` (+1) and no file reference/`variableKinds.file`/edited files (+0.5); `session-hygiene` penalizes cancellation over all turns (+1) plus late-night hour < 5 (+0.3) and weekend (+0.2) over human-typed turns only; `code-review` penalizes AI code with `0 < totalElapsed < 5000ms` (+0.5); `tool-mastery` penalizes no tools and empty slash command (+0.3). Curiosity weekly observations subtract `severityPenalty * 100 / (detectors * 12)`.
- WoW: percent change last weekly score vs previous when ≥2 weekly points and previous >0, rounded, else 0. MoM: average of last 4 weekly scores vs previous 4 when ≥5 points, rounded, else 0.
- `topIssue` = first group pattern's suggestion. `improvements` includes `Score improved N% this week.` (wow >5), `Score up N% compared to last month.` (mom >5), and `All checks passing -- no anti-patterns detected.` when no patterns and no failed rules.

### Native findings appended after scoring

They are added to `patterns` and `totalOccurrences`, so the page lists them in Findings, but they do **not** change any group score.

- **Curiosity** (`curiosity-patterns.ts`, group `prompt-quality`, `aggregate: true`): `curiosity-balance` only when balance tier is `needs-review` (medium) or `strongly-skewed` (high), occurrences 1; `curiosity-repeated-wording` when repeated normalized questions appear across sessions, low, occurrences = repeated group count. Both include `details`/`weeklyHist` (ignored by GUI) and `examples`.
- **Context Health** (`analyzer-config.ts`, group `tool-mastery`, workspace details, empty weeklyHist): `no-context-files` ("Active Workspaces Without Context Files", high; workspaces with ≥100 requests and no instruction files); `stale-context-files` ("Stale Context Files", medium; context files >14 days old with newer activity); `low-context-provision-<harness>` ("Low Context Provision (<harness>)", high when ≥200 requests else medium; provision score <20 with ≥50 requests).
- **Context Management** (`analyzer-context.ts`, group `context-management`, session details, empty weeklyHist): `context-bloat` (high; sessions with ≥5 token requests whose average utilization exceeds the limited threshold); `compaction-storm` (high; ≥4 compactions in a session); `context-amnesia` (medium; compaction started above 85% of window); `runaway-context` (medium; ≥8 requests since last successful compaction with >80% sequential increases).

### Practice group labels

`prompt-quality` → Prompt Quality; `session-hygiene` → Session Hygiene; `code-review` → Code Review; `tool-mastery` → Tool Mastery; `context-management` → Context Management; unknown/empty → Other.

## States and Edge Cases

- Loading/idle/error/refresh are handled by the app shell (`Loading Anti-Patterns`, Retry on error, indeterminate refresh bar while refetching); page data errors on the initial fetch surface as the shell error view.
- No patterns + no group scores + no failed rules → empty state. Otherwise the group score row and heading still render; Findings shows `No findings for this filter.` when sorted list is empty.
- Failed rules are listed both globally and per group card; group scores exclude failed rules from their detector budget.
- Long lists are rendered in full (no pagination) and finding cards can be individually expanded; open state is in-memory for the session.
- No external text or network data is requested from this page; all analysis is local.

## Privacy / Network / LLM

- Read-only local OpenCode session data; no telemetry; no background network calls.
- No LLM controls or prompts on this page. The page does not call `getCuriosity` directly; the analyzer internally computes curiosity findings using the same global filter.

## Deferred / Upstream-Only

These are not in the current plugin GUI and are intentionally deferred/upstream-only:
- Practice score rings, score sparklines, colored group dots, per-group collapsible sections, group descriptions, clean-state banners, and separate improvements banners.
- Occurrence drill-down panel using pattern `details`/`weeklyHist` (workspace/session rows, weekly histogram, View example timeline links), aggregate example actions, and AI "Why?" occurrence explanations.
- Upstream two-tab Anti-Patterns/Rules layout and merged Rule Editor tab; current plugin uses separate `anti-patterns` and `rules` pages.
- Page-local date/workspace/harness filters and weekly trend chart.
- Rules list preview stats/triggered counters and harness filter behavior.

## Recreation Checklist / File Map

- [ ] Register page id `anti-patterns`, label "Anti-Patterns", group "Improve", icon `warning` (`gui/app-model.ts`).
- [ ] Fetch `getAntiPatterns({filter})` from the shell; render header with **Open Rules** navigation, stat cards, failed-rule notice/list, group cards, curiosity tier, and findings collapsibles.
- [ ] Implement `practiceGroupLabel`, `scoreLabel`, `scoreTone`, `trendLabel`, `formatNum` in `gui/format.ts`.
- [ ] Backend: keep 45 built-in rule markdown files, detector pipeline, scoring formulas, curiosity/context/context-management contributions in `src/core`; expose `getAntiPatterns` via `CoachRpc` and `CoachService`.
- [ ] Keep failed-rule isolation (one bad rule never blocks others) and report `failedRules` per group and globally.
- [ ] Tests: assert group cards, incomplete warning, finding collapse/expand, description/suggestion/examples, Open Rules navigation (`tests/gui-pages.test.mjs`), and scoring/failure behavior in core/service tests.
