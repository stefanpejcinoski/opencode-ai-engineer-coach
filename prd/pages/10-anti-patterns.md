# 10. Anti-Patterns

> **Section:** Improve (sidebar group "Improve")
> **Route key:** `anti-patterns` (the router also sends `rule-editor` to the same renderer; see [11. Rule Editor](./11-rule-editor.md))
> **Source files:** `src/webview/page-antipatterns.ts`, `src/webview/page-antipatterns-editor.ts`, `src/webview/rule-form-markdown.ts`, `src/webview/page-antipatterns-heatmap.ts`, `src/webview/page-dsl-reference.ts`, `src/webview/occurrence-explain.ts`, `src/webview/app.ts`, `src/webview/panel-rpc.ts`, `src/webview/panel-llm.ts`, `src/core/analyzer.ts`, `src/core/analyzer-patterns.ts`, `src/core/analyzer-config.ts`, `src/core/analyzer-context.ts`, `src/core/detectors/scoring.ts`, `src/core/detector-registry.ts`, `src/core/curiosity-patterns.ts`, `src/core/curiosity-balance.ts`, `src/core/rule-engine.ts`, `src/core/rule-loader.ts`, `src/core/rule-trust.ts`, `src/extension.ts`, `src/core/rules/*.md` (45 files), `src/core/metrics/*.metric.md` (10 files), `docs/content/improve/anti-patterns.md`
> **Host availability:** Works in VS Code extension and in the read-only Copilot app canvas (on-disk analysis is host-independent). Only the AI "Why?" explanation controls depend on the language model and are hidden while GitHub Copilot is unavailable.

## Overview

The Anti-Patterns page is the product's improvement engine. It has two top-level tabs in one page:

1. **Anti-Patterns** — four scored practice areas (Prompt Quality, Session Hygiene, Code Review, Tool Mastery) with 0–100 health cards, week-over-week and month-over-month trends, and expandable group sections listing every detected finding with Problem / Action text, examples, and occurrence drill-downs. A fifth practice group, Context Management, contributes native findings (Context Bloat, Compaction Storm, Context Amnesia Risk, Runaway Context Growth) but has no score card and is not scored in this snapshot.
2. **Rules** — browse, inspect, create, edit, live-test, and trust detection rules. The Rule Editor UI is merged into this tab; it is documented separately in [11. Rule Editor](./11-rule-editor.md). This document covers the page shell, scoring, findings, and the Anti-Patterns tab; the Rules tab is summarized here and fully specified in the Rule Editor doc.

Findings come from four sources:
- Editable markdown/DSL rules shipped built-in (45 files, `src/core/rules/`).
- Native **Curiosity checks** (activity balance and repeated inquiry wording), injected under Prompt Quality (not editable DSL rules).
- Native **Context Health** anti-patterns (Tool Mastery group: active workspaces without context files, stale context files, low context provision per harness).
- Native **Context Management** anti-patterns (Context Bloat, Compaction Storm, Context Amnesia Risk, Runaway Context Growth).

Everything is computed from local session logs through the host RPC layer; the AI "Why?" explainer is the only optional LLM call on this tab.

## Layout and Regions

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ h1: Anti-Patterns                                                           │
│ intro: "Review health scores across practice groups and drill into         │
│ individual findings. Curiosity balance and repeated inquiry wording appear  │
│ under Prompt Quality. Use Rules to browse, create, or edit DSL detection    │
│ rules."                                                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│ [Anti-Patterns (N)]  [Rules (M)]          ← .ap-tab-bar, two tabs           │
├─────────────────────────────────────────────────────────────────────────────┤
│ TAB: Anti-Patterns (#tab-antipatterns)                                      │
│ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐    │
│ │ (ring) Prompt │ │ (ring) Session│ │ (ring) Code   │ │ (ring) Tool   │    │
│ │ Quality       │ │ Hygiene       │ │ Review        │ │ Mastery       │    │
│ │ Great/Good/.. │ │ ...           │ │ ...           │ │ ...           │    │
│ │ WoW  MoM      │ │ WoW  MoM      │ │ WoW  MoM      │ │ WoW  MoM      │    │
│ │ sparkline     │ │ sparkline     │ │ sparkline     │ │ sparkline     │    │
│ │ Curiosity: X  │ │               │ │               │ │               │    │
│ │ tip/improve   │ │ tip/improve   │ │ tip/improve   │ │ tip/improve   │    │
│ └───────────────┘ └───────────────┘ └───────────────┘ └───────────────┘    │
│ #apDetails: <details> per group (collapsed by default)                     │
│   ▸ ● Prompt Quality            72/100   3 findings  ▾                     │
│       description sentence                                                 │
│       [optional Incomplete notice]                                         │
│       [optional improvements banner]                                       │
│       ┌ finding card ─────────────────────────────────────────────┐       │
│       │ ! Finding name                                             │       │
│       │ Problem  ...                                               │       │
│       │ Action   ...                                               │       │
│       │ ▸ 5 occurrences across 3 sessions [histogram]              │       │
│       │    session rows / workspace rows, examples                 │       │
│       └────────────────────────────────────────────────────────────┘       │
│       ...                                                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│ TAB: Rules (#tab-rules, hidden by default) — see 11-rule-editor.md        │
│ header: [Total n][Triggered k]  [DSL Reference][Coverage][? Help][+ New]  │
│ search bar + Local only chip; pending banner; grouped rule cards;          │
│ hidden rule detail panel; modals (editor, AI prompt, DSL ref, coverage,   │
│ Help)                                                                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

Region list:

| Region | Element / ID | Notes |
|---|---|---|
| Page header | `.ap-page-header`, `h1` "Anti-Patterns", `.ap-page-intro` | Fixed copy including curiosity note |
| Tab bar | `.ap-tab-bar` → `.ap-tab[data-tab="antipatterns"]`, `.ap-tab[data-tab="rules"]` | Each tab has `.ap-tab-badge` showing `patterns.length` and `rules.length` |
| Anti-Patterns tab | `#tab-antipatterns` | Contains score grid + `#apDetails` |
| Score grid | `.ap-score-grid` → `.ap-score-card[data-group]` | One card per entry returned in `groupScores` (4 in code: Prompt Quality, Session Hygiene, Code Review, Tool Mastery) |
| Findings container | `#apDetails` | One `<details class="ap-group-details">` per group, always in order Prompt Quality, Session Hygiene, Code Review, Tool Mastery |
| Finding card | `.ap-finding` | Header, Problem, Action, occurrence panel or examples block |
| Occurrence panel | `details.ap-occurrences` | Session or workspace occurrence list with weekly histogram |
| Rules tab | `#tab-rules` | See [11. Rule Editor](./11-rule-editor.md) |
| Rule modals | `#rule-editor-modal`, `#rule-ai-prompt-modal`, `#rule-dsl-ref-modal`, `#rule-coverage-modal`, `#rule-help-modal` | All rendered in the page DOM hidden until opened |

## Controls and Fields

### Tabs

| Control | Type | Default | Options / Values | Behavior |
|---|---|---|---|---|
| Anti-Patterns tab | Button `.ap-tab[data-tab="antipatterns"]` | Active | Label "Anti-Patterns" + badge (`patterns.length`) | Shows `#tab-antipatterns`, hides `#tab-rules` |
| Rules tab | Button `.ap-tab[data-tab="rules"]` | Inactive | Label "Rules" + badge (`rules.length`) | Shows `#tab-rules`, hides `#tab-antipatterns` |

There is no separate Curiosity tab (`#tab-curiosity` does not exist; verified by `tests/e2e/antipatterns.spec.ts`).

### Score cards (one per `groupScores` entry)

| Element | Format / Values | Notes |
|---|---|---|
| Score ring | `ScoreRing` SVG, size 64, value 0–100, stroke color from `scoreColor` | Color thresholds: ≥80 green, ≥60 yellow, ≥40 orange, <40 red |
| Card name | `PRACTICE_GROUPS[group]` | "Prompt Quality", "Session Hygiene", "Code Review", "Tool Mastery" (also "Context Management" exists in enum but no score is emitted; see Business Rules) |
| Score label | `scoreLabel(score,'antipatterns')` | ≥80 "Great", ≥60 "Good", ≥40 "Fair", else "Needs Work" |
| WoW badge | `PctBadge` label "WoW" | `0` → "WoW 0%" neutral; positive → "+N% WoW" green; negative → "N% WoW" red |
| MoM badge | `PctBadge` label "MoM" | Same format, label "MoM" |
| Sparkline | 120×32 SVG polyline of last 8 weekly scores + last-point circle | Hidden if fewer than 2 weekly points; stroke is the group color |
| Curiosity tip | Only on `prompt-quality` card when `apData.curiosityTier` set: "Curiosity: **<tier label>**" | Tooltip: "Activity balance has three levels: Balanced, Needs review, Strongly skewed. This does not measure question quality or learning." Labels also include "More evidence needed" |
| Incomplete tip | `IncompleteScoreTip`: "Incomplete: 1 rule not evaluated (Rule Name)" or "Incomplete: N rules not evaluated (A, B)" | Hover title lists each `Rule Name: error`; hidden when `failedRules` empty |
| Tip / improvements | If `improvements` non-empty: each improvement line (green); else if `topIssue`: first pattern's suggestion; else if no failed rules: muted "No issues detected" | When `failedRules` present and no improvements/topIssue, nothing is shown (so it never says all clear) |

### Findings group sections (`#apDetails`)

| Element | Format | Notes |
|---|---|---|
| Group summary | Colored dot, group name, `<score>/100` colored by score, right side "N finding(s)" and ▾ | Native `<details>`/`<summary>`, collapsed by default; nav hint can auto-open |
| Group description | `GROUP_DESCS[group]` sentence | Shown under summary |
| Incomplete notice | `.ap-group-incomplete`: "Incomplete: 1 rule couldn't be evaluated, so this score and these findings leave it out." / "Incomplete: N rules couldn't be evaluated, so this score and these findings leave them out." + list `**Rule Name** (code ruleId): error` | Shown before findings/clean message |
| Clean state | `.ap-group-clean` "All checks passing -- no anti-patterns detected." | Only when zero patterns and zero failed rules |
| Improvements banner | `.ap-improvements-banner` with each improvement line | Shown when group has patterns and improvements |
| Finding card | Severity icon + name; "Problem" label + `p.description`; "Action" label + `p.suggestion`; occurrence panel | Severity icon: `!` High impact red (title "High impact"), `~` Medium impact yellow, `-` Low impact muted |
| Examples block | `<details class="ap-examples">` summary "N example(s)" / "1 example", list of strings | Appears inside occurrence body; if no details AND no histogram, it is the only content |
| Occurrence summary | `<details class="ap-occurrences">` summary with count text + optional weekly histogram | See occurrence text rules below |
| Why? button | `<button class="occ-explain-btn llm-only" data-rule-id data-session-id title="Ask AI why this session triggered the rule">Why?</button>` | Only in session occurrence rows of non-aggregate patterns; hidden when `llm-unavailable` class on root |
| View example link | `<a class="occ-session-link" data-page="timeline" data-nav-hint="<YYYY-MM-DD>">View example</a>` | Replaces Why? for `aggregate: true` findings (Curiosity checks), navigates to Timeline at that date |
| Explain result | `.occ-explain-result[data-session-id]` | States: loading "Asking AI for an explanation...", success text (newlines as `<br/>`), error message |

### Rules tab controls (summary — full tables in [11. Rule Editor](./11-rule-editor.md))

`DSL Reference`, `Coverage`, `? Help`, `+ New Rule` buttons; stats pills `Total` and `Triggered`; search input placeholder "Search rules by name, group, or tag..."; `Local only` checkbox; pending banner "N local rule file(s) blocked pending approval..." with `Review & Approve`; grouped rule cards; rule detail with `← Back` and `Edit Source`; editor modal with Form/Source tabs, AI Assist bar (`Generate`, `?`), Test Rule, Save Rule, Cancel.

## Data Displayed

### Practice groups

Defined in `src/core/types/analytics-types.ts` (`PRACTICE_GROUPS`) and `page-antipatterns.ts`:

| Group key | Display name | Card color | Description shown in findings section |
|---|---|---|---|
| `prompt-quality` | Prompt Quality | blue | "How effectively you write prompts, provide context, and structure tasks for AI." |
| `session-hygiene` | Session Hygiene | cyan | "How well you manage session length, pacing, and work-life balance." |
| `code-review` | Code Review | purple | "How carefully you review, validate, and sandbox AI-generated output." |
| `tool-mastery` | Tool Mastery | green | "How broadly you use AI features, models, and editor capabilities." |
| `context-management` | Context Management | orange | "How well you manage context window size, avoid bloat, and handle compaction." |

### Score formulas (0–100)

Source: `src/core/analyzer-patterns.ts` (`buildAntiPatternResult`), `src/core/detectors/scoring.ts`.

- Severity penalty units (`SEVERITY_PENALTIES`): **low = 3, medium = 7, high = 12**.
- Per-group detector count (`evaluatedDetectorCounts`): count of active DSL detectors in the group (after `skipIdeDetectors` filtering) **minus** each failed rule in that group. Fallback `8` if count is falsy/undefined.
- Group score: `penalty = Σ SEVERITY_PENALTIES[p.severity]` over the group's detected patterns; `maxPenalty = maxDetectors × 12`; `score = max(0, round(100 × (1 − penalty / maxPenalty)))`.
- Only four groups are scored (`allGroups` in `analyzer-patterns.ts`): `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`.
- Patterns contributed by Curiosity checks are appended before scoring and therefore reduce the Prompt Quality score and consume its detector budget.
- Native Context Health and Context Management patterns are appended in `Analyzer.getAntiPatterns` **after** group scores are computed, so they do not alter any score.

### Weekly score series, WoW and MoM

Source: `src/core/detectors/scoring.ts` and `analyzer-patterns.ts`.

- Weekly base score per group (`weekScore`), computed from requests with timestamps in each ISO week (`isoWeek`):
  - `prompt-quality`: per-request penalty +1 if `0 < messageLength < 30`; +0.5 if no `referencedFiles`, no `file` variable kind, and no `editedFiles`. Score = `max(0, round(100 − rate × 100))`.
  - `session-hygiene`: cancellation +1 over **all** turns; late-night (hour < 5) +0.3 and weekend (Sat/Sun) +0.2 over **human-typed turns only** (`isHumanTurn`). Rate = cancellation rate + typed work-hours rate; score = `max(0, round(100 − rate × 100))`.
  - `code-review`: +0.5 if `aiCode.length > 0` and `0 < totalElapsed < 5000 ms`.
  - `tool-mastery`: +0.3 if no `toolsUsed` and empty `slashCommand`.
  - Empty week = 100.
- Curiosity weekly observations subtract `SEVERITY_PENALTIES × 100 / (detectors × 12)` from the weekly score (`computeWeeklyScores`).
- **WoW**: percent change of last weekly score vs previous weekly score, when ≥2 weekly points and previous > 0; rounded integer; otherwise 0.
- **MoM**: average of last 4 weekly scores vs average of the 4 before them, when ≥5 weekly points and previous average > 0; rounded integer; otherwise 0.
- **Sparkline**: last 8 weekly scores; draws nothing with <2 points; y-axis padded by `max(5, range×0.2)` clamped to 0–100.

### Finding occurrence drill-down

Source: `page-antipatterns.ts` (`renderOccurrencePanel`, `renderWorkspaceOccurrences`, `renderSessionOccurrences`).

- If `details.length === 0` and `weeklyHist.counts.length === 0`: only the examples `<details>` block is shown.
- Occurrence panel includes a weekly histogram SVG (240×48) when `weeklyHist.counts.length > 0`. Bars have title `<week label>: <count>`; labels shorten `YYYY-Www` to `Www`; x-axis text shown for first, last and middle bar when >4 bars. Zero-count bars are dim (opacity 0.15, min height 1).
- Detail rows are capped server-side at 200 (`MAX_DETAILS`), 120-char message truncation (`truncatedText`).
- **Workspace-level** (first detail `kind === 'workspace'`, e.g. Context Health checks or rules emitting `extra.workspaces`):
  - Summary: `"{occurrences} workspace(s) affected out of {details.length}"`.
  - If any detail has `stats.isLow` or `stats.ratio`: flagged = `stats.isLow` or `stats.ratio < 0.05`; others are "Healthy". Otherwise all are flagged.
  - Shows up to 30 flagged, then divider "Healthy workspaces" and up to 10 healthy, then "+ N more workspaces".
  - Row: workspace name truncated to 35 chars (`33 + "..."`); stats label prefers `codeLoc/code` and `mdLoc/md` as `"{code} code, {md} md ({pct}%)"` else `key: value` pairs with `fmtK` (k suffix ≥1000); optional message; progress bar when total > 0 (width max(pct, 1)%, group color). Flagged class `occ-ws-flagged` when pct < 5.
- **Session-level** (requests and sessions):
  - Grouped by `sessionId` (falls back to workspace or "unknown"), sorted by most recent `lastTs` descending.
  - Shows up to 15 sessions; then "+ N more sessions".
  - Summary for normal rules: `"{occurrences} occurrence(s) across {totalSessions} session(s)"`; for `aggregate` findings: `"Recorded examples from {totalSessions} session(s)"`.
  - Row shows workspace truncated to 30 chars (`28 + "..."`), date "Mon D" (e.g. "Sep 29") and 24h time "HH:MM" in en-US, count `"{n}x"`, title = session id; up to 3 message previews (each >80 chars truncated to 78 + "...").
  - Action: aggregate → "View example" timeline link; otherwise "Why?" LLM button (hidden when LLM unavailable).
- `fmtK`: values ≥1000 rendered `(n/1000).toFixed(1)` without trailing `.0` + `k`.

### Built-in rules and native checks feeding findings

- **45 built-in DSL rules** in `src/core/rules/*.md`, grouped by frontmatter `group:`:
  - `prompt-quality`: 16 (lazy-prompting, no-file-context, caps-lock, profanity, frustration-signals, repeated-prompts, context-engineering-gaps, instruction-bloat, verbose-output, verbose-prompt-no-compression, agent-mode-for-asks, excessive-file-context, low-constraint-usage, low-markdown-ratio, no-spec-driven-development, no-spec-structure).
  - `session-hygiene`: 9 (abandon-sessions, late-night-coding, weekend-overwork, mega-sessions, runaway-agent-loops, broken-flow-state, high-cancellation, session-drift, slow-responses).
  - `code-review`: 8 (auto-approve-terminal, no-devcontainer, speed-accept, copy-paste-blindness, vibe-coding, yolo-mode, no-language-exploration, tunnel-vision).
  - `tool-mastery`: 12 (no-slash-commands, no-plan-mode, agentic-no-tools, no-skills, no-custom-instructions, premium-waste, model-overreliance, premium-for-lookup-questions, mcp-tool-bloat, auto-avoidance, cache-hit-starvation, reasoning-effort-overuse).
  - `context-management`: **0 rule files** in the repo despite the catalog/docs naming context rules (docs also list "Context Window Saturation / Compaction Storms / Runaway Growth"; the actual native findings have different IDs/names below).
- **10 built-in metrics** in `src/core/metrics/*.metric.md` (agentic-no-tools, canceled-requests, capslock-messages, late-night-requests, mega-sessions, no-custom-instructions, no-file-refs, short-messages, slow-responses, weekend-requests) — available to the DSL and Rule Playground, not direct page cards.
- **Curiosity checks** (native, group `prompt-quality`, `aggregate: true`):
  - `curiosity-balance`, name `"Curiosity balance: {Balanced|Needs review|Strongly skewed}"`; severity high when tier `strongly-skewed`, medium when `needs-review`, no finding when `balanced`/`insufficient`. Occurrences = 1. Description lists inquiry vs task-execution turns and percentages, inquiry mix (model knowledge/web/repository), warning titles, coaching ranges (10–50% inquiry, no single inquiry type above 80%), and "This measures activity balance, not question quality or learning." Suggestion joins warning recommendations. Examples aggregate up to 20 sessions formatted `"{date} / {workspace}: {name}"`; occurrence rows "View example" timeline links.
  - `curiosity-repeated-wording`, name `"Repeated inquiry wording"`, severity low; occurrences = number of repeated normalized question groups; description: `"{n} recorded normalized question group(s) repeat across distinct sessions. This is exact wording reuse, not semantic similarity or proof of forgetting."`; suggestion: try answering yourself before asking again; reuse can be intentional. Examples: `"{text} ({count} occurrences across {sessions} sessions)"`.
  - Evidence thresholds (`CURIOSITY_BALANCE_THRESHOLDS`): checks need 50 total classified turns, 7 active dates, 70% coverage of human turns; investigation mix needs 20 inquiry turns; inquiry outside 10–50% or one type >80% → Needs review; inquiry <5% or >95%, or one type >95% → Strongly skewed. Insufficient evidence shows tier "More evidence needed" and is ungraded (not Balanced).
  - Data source: `getCuriosity` is called inside the analyzer when building `getAntiPatterns`; the page does not call `getCuriosity` itself (test asserts this).
  - Findings use the dashboard global filters, not Curiosity's local date/language selections.
- **Context Health native anti-patterns** (`analyzer-config.ts`, group `tool-mastery`, `kind: 'workspace'` details, empty weekly histogram):
  - `no-context-files`: "Active Workspaces Without Context Files", high; workspaces with ≥100 requests and no instruction files.
  - `stale-context-files`: "Stale Context Files", medium; workspaces whose context files are >2 weeks stale despite active use.
  - `low-context-provision-<harness-slug>`: "Low Context Provision (<Harness>)", high if ≥200 requests else medium; harness context score <20 with ≥50 requests; occurrences = total requests.
- **Context Management native anti-patterns** (`analyzer-context.ts`, group `context-management`, `kind: 'session'` details, empty weekly histogram):
  - `context-bloat`: "Context Bloat", high; sessions with ≥`CONTEXT_MIN_TOKEN_REQUESTS` token requests and average utilization above `limitedUtilization` threshold.
  - `compaction-storm`: "Compaction Storm", high; sessions with ≥`CONTEXT_COMPACTION_STORM_MIN` compaction events.
  - `context-amnesia`: "Context Amnesia Risk", medium; compaction events starting above 85% of window.
  - `runaway-context`: "Runaway Context Growth"; sessions after last compaction with enough requests and majority-increasing token growth.
  - These patterns are appended to `patterns` (visible in tab badge and `totalOccurrences`) but are **not rendered** in the findings accordions because `renderFindings` only iterates the four scored groups.

### Filtering by date, workspace, harness

- The page itself has no date/workspace/harness controls; it receives `currentFilter: DateFilter` (`fromDate`, `toDate`, `workspaceId`/`workspace`, `harness`) from the dashboard shell and passes it to `getAntiPatterns` and `getRuleEditor`.
- Sidebar shell filters present in `dashboard-shell.ts`: Workspace combobox ("Current"/"All", search) and Harness select ("All Harnesses" default). No date-picker control was found in the webview shell (`currentFilter` starts as `{}`); RPCs nevertheless accept and validate `fromDate`/`toDate`.
- Harness filter side effect: when `harness` is set and does not start with `"Local Agent"` and is not `"Xcode"`, host sets `skipIdeDetectors = true`, which filters out rules with `requiresIdeContext: true` from detector execution, from previews, and from coverage. The Rules list (`getRuleEditor.rules`) still lists all rules, but `previews` only includes non-skipped rules.
- Dates filter requests by timestamp and sessions by last activity (via `filterRequests`/`filterSessions`); this applies to both findings and rule previews.

### Empty / error / loading states

| State | Where | What is shown |
|---|---|---|
| Initial page load | App router (`renderPage`) | `unmount(content)`, spinner + "Loading…" until `renderAntiPatterns` resolves |
| Render failure | `withErrorBoundary('Anti-Patterns', …)` | `.error-boundary`: "⚠️ Failed to render Anti-Patterns", error message, hint "Try reloading the dashboard (Ctrl+Shift+P → \"AI Engineer Coach: Reload Data\")" |
| Group with no findings and no failures | Findings accordion | "All checks passing -- no anti-patterns detected." |
| Group with failed rule(s) | Score card + findings | "Incomplete: … not evaluated (name)" tip; findings accordion incomplete list with rule name, id, error; clean message suppressed |
| Pattern with no details and no histogram | Finding card | Only collapsible examples block (or nothing if no examples) |
| Empty findings globally | Score cards | Server still returns the 4 scored groups in `groupScores` (score 100 when no patterns/failures); cards show "No issues detected", and each findings section renders "All checks passing -- no anti-patterns detected." (unless its rules failed) |
| AI explanation loading | Occurrence row | Button disabled, text "Thinking...", result box "Asking AI for an explanation..." |
| AI explanation error | Occurrence row | Error text from host or `"Failed to get explanation."`; empty success text → "The AI returned an empty explanation. Try again." |
| LLM unavailable | Root `.llm-unavailable` | All `.llm-only` controls hidden (Why? buttons, Skill Finder/Level Up nav). Page is not rebuilt when capabilities change; expanded occurrence lists and unsaved rule-editor drafts survive |

## Interactions

### Page load

- **Trigger:** Navigate to Anti-Patterns (sidebar `data-page="anti-patterns"`, dashboard card link, Curiosity "Curiosity checks" link, or route key `rule-editor`), or filter change (workspace/harness) re-renders the current page.
- **Behavior:** Fires `getAntiPatterns(currentFilter)` and `getRuleEditor(currentFilter)` in parallel via `Promise.all`. Renders header, tabs, score cards, findings, rules list, and all hidden modals. Group sections start collapsed. `#apDetails` is rendered after the main markup.
- **Nav hint:** If a consumed `data-nav-hint` matches one of the four scored group keys (e.g. `prompt-quality` from dashboard cards or Curiosity page), that group `<details>` is set `open = true` and scrolled into view after 100 ms (`scrollIntoView({behavior:'smooth', block:'start'})`).
- **Success:** Score grid, findings, and Rules tab populated; sidebar badge `badge-antipatterns` (populated separately by `refreshNavBadges` via `getAntiPatterns`) shows `patterns.length`.
- **Failure:** Rejected RPC rejects the page render and the app error boundary shows the fallback error panel.

### Switch tabs

- **Trigger:** Click `.ap-tab`.
- **Behavior:** Toggles `.active` on tabs and sets `display` of `#tab-<data-tab>`; both tab bodies stay mounted. Rules tab interactions are described in [11. Rule Editor](./11-rule-editor.md).

### Expand / collapse a practice group

- **Trigger:** Click `<summary class="ap-group-summary">`.
- **Behavior:** Native `<details>` toggle; arrow rotates via CSS. Summary/description always visible; body expands.

### Expand occurrence list and examples

- **Trigger:** Click `details.ap-occurrences > summary` or `details.ap-examples > summary`.
- **Behavior:** Native disclosure. Session rows have `title` = session id. Message previews and examples are rendered as text nodes (escaped; no HTML injection — e2e test asserts `<img>` in a repeated-wording example renders as text).

### AI "Why?" explanation

- **Trigger:** Click `.occ-explain-btn` ("Why?") on a session occurrence row (available only when LLM is available and pattern is not aggregate).
- **Loading:** Button disabled, label becomes "Thinking..."; result container shown with `occ-explain-result occ-explain-loading` and text "Asking AI for an explanation...".
- **Request:** RPC `explainOccurrence` with `{ ruleId, sessionId }` (plus filter when called from rule detail wiring). `rpc()` uses the 300 s LLM timeout.
- **Success:** Container class `occ-explain-result occ-explain-ok`, explanation split by newline with `<br/>`; `data-loaded="true"`. Button restored to enabled "Why?".
- **Toggle:** Clicking "Why?" again while the loaded result is visible hides the container; the next click requests a fresh explanation.
- **Failure:** Host returns `{ok:false, error}` (e.g. rule/session not found, LLM unavailable message) or RPC rejects; container class `occ-explain-error` shows the message.
- **Host logic:** `explainOccurrence` loads the rule and session, builds `buildOccurrenceSessionSummary` (sessionId, workspaceName, requestCount, harness, firstMessage truncated to 500 chars and spotlighted, up to 5 referenced files, agent mode, slash command, totalAiLoc, up to 5 models, up to 5 message previews of 120 chars), calls GitHub Copilot with a system prompt requesting 2–4 sentences under 80 words plus `UNTRUSTED_DATA_GUARD`, and `callLlm` redacts credential-shaped substrings before sending. Errors are returned as `{ok:false, explanation:'', error}`.
- **LLM unavailable:** "Why?" buttons hidden via `.llm-unavailable .llm-only { display:none }`. Capability changes push a `capabilities` message; the root class toggles without re-rendering, so open details stay open.

### View example (aggregate / Curiosity findings)

- **Trigger:** Click "View example" link (`.occ-session-link`).
- **Behavior:** Global click handler reads `data-page="timeline"` and `data-nav-hint=<last timestamp date YYYY-MM-DD>`, navigates to Timeline with that hint. No RPC on this page.

### Navigate from dashboard / curiosity cards

- **Trigger:** Click a dashboard practice card (`data-page="anti-patterns" data-nav-hint="<group>"`) or the Curiosity page "Curiosity checks" link (`data-nav-hint="prompt-quality"`).
- **Behavior:** Navigates to Anti-Patterns, consumes hint, opens and scrolls to that group section.

### Rules tab interactions (summary)

All Rules tab flows — search/filter, pending review, rule detail, threshold tuning in detail, editor modal (Form/Source sync, Test Rule with sliders, AI Generate, Save), DSL Reference, Coverage heatmap, Help — are documented in [11. Rule Editor](./11-rule-editor.md).

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getAntiPatterns` → `Analyzer.getAntiPatterns(f?)` (then `PatternsAnalyzer.getAntiPatterns`) | Page load; filter change; sidebar badge (`refreshNavBadges`) | `DateFilter` (`fromDate?`, `toDate?`, `workspaceId?`/`workspace?`, `harness?`) | `AntiPatternData`: `patterns[]`, `totalOccurrences`, `weeklyTrend`, `groupScores[]`, `weeklyScores{labels,series[]}`, `curiosityTier?`, `failedRules[]` | Builds curiosity contribution, DSL detections, then appends config-health and context-management native patterns; cached when no filter. `AntiPattern` fields: id, name, severity, group, occurrences, description, suggestion, examples[], details[], weeklyHist{labels,counts}, aggregate? |
| `getRuleEditor` | Page load; filter change | `DateFilter` | `{rules[], previews[], layers[], dateHistograms?, pending[]}` | Runs `detectAntiPatterns`, `runEmitters`, `getRulePreviewStats`; builds 8-week per-rule histograms when ≥2 weeks exist; includes pending trust entries. Details in [11. Rule Editor](./11-rule-editor.md) |
| `explainOccurrence` → `Analyzer` + `getRule` + `buildOccurrenceSessionSummary` + `callLlm` | Click "Why?" | `{ruleId, sessionId, filter?}` | `{ok, explanation, error?}` | LLM method; 300 s client timeout; redacts secrets; uses `UNTRUSTED_DATA_GUARD`; returns structured error instead of throwing |
| `getCuriosity` (not called by page directly) | Analyzer internal during `getAntiPatterns` | `CuriosityFilter` (date/workspace/harness + optional language) | `CuriosityData` | `curiosityPatternContribution` produces the two native findings and weekly observations |
| `getStats`, `getCodeProduction` (shell badges) | Data ready / filter change | `DateFilter` | stats / code production summaries | Sidebar badges only; unrelated to page body |

Host-side computation details worth noting:
- `getAntiPatterns` validates the date filter, enriches requests with sessionId/workspaceName, runs active detectors (skipping IDE-context rules per harness filter), and returns failures separately.
- Rule execution is wrapped per rule (`emitOrFail`): a throwing rule becomes a `RuleFailure {ruleId, ruleName, group, error}` and is logged once via `runtimeDebug`; other rules still run.
- Curiosity patterns are flagged `aggregate: true`; session-scoped details use `kind: 'session'` for aggregated examples and workspace/request details otherwise.

## Page Relationships

- **Inbound:**
  - Sidebar "Improve" → "Anti-Patterns" (`data-page="anti-patterns"`), with badge `badge-antipatterns`.
  - Dashboard "Anti-Patterns Summary" score cards and "View All Anti-Patterns →" link (`data-page="anti-patterns"`, each card passes `data-nav-hint=<group>`).
  - Curiosity page "Curiosity checks" link (`data-page="anti-patterns" data-nav-hint="prompt-quality"`; title explains it uses dashboard filters, not Curiosity local selections).
  - Route keys `anti-patterns`, `rule-editor` (and legacy comment) all invoke `renderAntiPatterns`.
- **Outbound:**
  - Timeline via "View example" links on aggregate findings (`data-page="timeline"`, `data-nav-hint=<date>`).
  - Rule Editor (same page, Rules tab) — [11. Rule Editor](./11-rule-editor.md); link from editor/playground DSL Reference modal; Playground page (`rule-playground`) is a separate route and is the canonical full DSL catalog.
  - No direct links to Insights, Workflows, or Config Health pages from this page (observed).
- **Data coupling:**
  - Shares `DateFilter` with the whole dashboard shell; changing workspace or harness re-renders the current page and refreshes badges.
  - Saving a rule triggers a full `renderAntiPatterns` re-render, which re-fetches `getAntiPatterns` and `getRuleEditor` (findings and scores reflect saved/edited rules immediately).
  - `refreshNavBadges` calls `getAntiPatterns` separately for the sidebar badge count (`patterns.length`).

## Business Rules and Edge Cases

### Scoring and completeness
- Severity weights are fixed: low 3, medium 7, high 12; max penalty per group is `detectorCount × 12` (fallback 8 detectors).
- A rule that throws during evaluation is excluded from both detector count and findings; its group score and findings are marked **Incomplete** and the clean message is suppressed. `failedRules` is attached per group and at the top level.
- **Discrepancy (code vs docs):** Docs (`docs/content/improve/anti-patterns.md`, README) say **five** practice score cards/categories and describe Context Management rules (Context Window Saturation, Compaction Storms, Runaway Growth). Code scores and renders findings sections for only **four** groups (Prompt Quality, Session Hygiene, Code Review, Tool Mastery); Context Management has no score card and its native findings are not rendered in `#apDetails` (they still count in `patterns.length`/tab badge). E2E tests assert 4 score cards. Trust code; flag for recreation decision.
- **Discrepancy (code vs docs):** Docs say the Context Management findings section shows five categories; actual native IDs/names differ (`context-bloat`, `compaction-storm`, `context-amnesia`, `runaway-context`).
- Score formula uses DSL detector count as denominator, but native Curiosity findings add penalty without adding to detector count (they share the Prompt Quality budget), while native Context Health findings are added after scoring.
- Score color/label thresholds: label boundaries ≥80/≥60/≥40 on this page ("Great"/"Good"/"Fair"/"Needs Work"); host `scoreToStatus` elsewhere uses ≥70/≥40 but is not used for display here.
- Weekly scores only include weeks that have requests with timestamps. WoW/MoM are 0 when there is insufficient history or previous value is 0.
- Trend badge semantics: on a health score, positive percent = improving (green), negative = worsening (red).

### Findings content and privacy
- Finding descriptions and suggestions are rule templates filled with `{{count}}`, `{{total}}`, `{{pct}}`, `{{extra.*}}`, `{{thresholds.*}}`; non-integer numbers format with one decimal (`fillTemplate`).
- Examples and messages are derived from local logs and shown as escaped text; message previews truncated (>80 chars to 78 + "..."), examples server-side limited per rule (default max examples 3 in `evaluateRule`; test rule live slices 5; occurrence details capped at 200 server-side).
- Example strings are not sent anywhere unless the user clicks "Why?". That request sends rule name/description/DSL plus a compact session summary (first message 500 chars, up to 5 message previews 120 chars, up to 5 referenced files, models, counts) to GitHub Copilot via VS Code LM API with secret redaction and an untrusted-data guard. Core analysis makes no network calls.
- "Why?" explanations are per session occurrence and hidden for aggregate findings (Curiosity checks) and when LLM is unavailable.

### Filters and harness behavior
- Harness filter skipping IDE-context rules applies only when `harness` is set and is neither `Local Agent*` nor `Xcode`. If a workspace selection is incompatible with the chosen harness, the shell clears the workspace selection (`app.ts`).
- Curiosity findings follow global dashboard filters, not Curiosity's own local date/language controls (explicit in intro copy and docs).
- RPC validation (`validateDateFilter`) accepts `fromDate`, `toDate`, `workspaceId` (or `workspace` alias), `harness`; unknown keys ignored.

### Error handling and loading
- No per-section loading skeletons: the whole page waits for both RPCs; app-level spinner covers load.
- `withErrorBoundary` catches synchronous throws and rejected promises from `renderAntiPatterns`; fallback text tells user to run the reload command.
- Explain errors are inline and recoverable (button re-enabled); empty explanation text shows a retry message.
- Capability changes update CSS classes only to avoid destroying open state/drafts.

### Accessibility / keyboard
- Group and occurrence accordions use native `<details>`/`<summary>` (keyboard operable).
- Buttons/inputs are native elements; score card deltas and occurrences expose `title` tooltips.
- Tabs are `<button>` elements but no `role="tablist"`/`aria-selected` attributes are present; modals in the Rules tab have no Escape-key/focus-trap handlers observed. `aria-live` badges exist on sidebar links.
- Sidebar workspace combobox supports Escape to close; workspace toggle buttons.

### Legacy / unreferenced
- `src/webview/page-rule-editor.ts` is a legacy standalone renderer not imported anywhere (only an import comment in `app.ts`). Its behaviors are superseded by the merged Rules tab; documented in [11. Rule Editor](./11-rule-editor.md).

## Recreation Checklist

- [ ] Render page header with exact title "Anti-Patterns" and intro copy mentioning Curiosity under Prompt Quality and Rules tab.
- [ ] Two tabs with live count badges (`patterns.length`, `rules.length`), no Curiosity tab.
- [ ] Load `getAntiPatterns(filter)` and `getRuleEditor(filter)` in parallel on mount/filter change.
- [ ] Render one score card per `groupScores` entry: ring (0–100, 64 px), name, "Great/Good/Fair/Needs Work" label, WoW/MoM `PctBadge` ("±N% label", 0 neutral), 8-week sparkline when ≥2 points, Curiosity tier tip on Prompt Quality card, Incomplete tip when failed rules, improvement/topIssue/"No issues detected" precedence.
- [ ] Render findings for the four scored groups as collapsible `<details>` with summary (dot, name, score/100 or 100 fallback, finding count), description, incomplete notice (rule name + id + error), clean state only when no patterns and no failures, improvements banner, finding cards (severity icon, Problem, Action).
- [ ] Implement occurrence panel: fallback to examples only; workspace vs session rendering; grouping/sorting/limits (30+10 workspaces, 15 sessions); weekly histogram; "View example" for aggregate; "Why?" LLM button for non-aggregate session rows.
- [ ] Implement "Why?" flow with loading/ok/error states, toggle-hide behavior, 300 s timeout, LLM-only visibility via root `llm-unavailable` class without page rebuild.
- [ ] Apply score formula with low=3/medium=7/high=12 and detector-count budget excluding failed rules; implement weekly base-score penalties and WoW/MoM calculations.
- [ ] Inject Curiosity findings/observations and expose `curiosityTier`; document that they follow dashboard filters.
- [ ] Append Context Health and Context Management native patterns server-side; decide and document whether to score/render Context Management (code currently does not).
- [ ] Respect harness filter `skipIdeDetectors` logic and date/workspace filter passthrough.
- [ ] Escape all example/message text; keep examples local unless "Why?" is triggered; redact secrets in LLM prompts and include untrusted-data guard.
- [ ] Preserve nav-hint auto-open/scroll behavior for group links from Dashboard and Curiosity.
