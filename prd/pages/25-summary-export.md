# 25. Summary Export

> **Section:** Level Up → Share tab action, plus VS Code command palette command
> **Route key:** none (no webview page). Entry points: Level Up → Share tab button `#share-export-summary-btn` (RPC `exportSummary`) and VS Code command `aiEngineerCoach.exportSummary` ("AI Engineer Coach: Export Summary")
> **Source files:** `src/core/summary-export.ts`, `src/summary-export-vscode.ts`, `src/webview/panel-request-service.ts` (`handleExportSummary`), `src/webview/page-peers.ts` (Share button handler), `src/webview/shared.ts` (`rpc`), `src/extension.ts` (`exportSummaryFromLogs`, command registration), `package.json` (`contributes.commands`, `activationEvents`), `src/core/analyzer.ts`, `src/core/analyzer-timeline.ts` (`getTimelineData`), `src/core/timeline-model.ts` (`WIDE_FAN_OUT`, `prepareTimeline`, `buildLanes`, `buildFamilies`, `buildViewFamilies`, `timelineKpis`), `src/core/summary-export.test.ts`, `README.md` (Privacy), `docs/content/observe/timeline.md` (Autonomy note)
> **Host availability:** VS Code extension host only. Command reads local logs itself and opens a native folder dialog; webview entry works in VS Code webview (Level Up gate applies to the Share button). Canvas host hides Level Up and stubs `exportSummary: () => ({ ok: false, cancelled: true })`. No network calls; no LLM.

## Overview

Summary Export writes a human-readable Markdown report and a matching machine-readable JSON file summarizing local AI coding usage, either for the current dashboard filter (Share tab button) or for all loaded logs (command palette, no filter). It covers totals, code production, activity/streak, flow, anti-patterns (including rules that could not be evaluated), and—when Timeline data is available—an Autonomy and Delegation section containing counts only. The report excludes prompt/response text, session names, repository/branch names, and timeline text; autonomy is count-only. Output files are date-stamped in UTC and written to a user-chosen folder. Existing files with the same date-stamped names are overwritten (no overwrite confirmation in code).

## Layout and Regions

There is no dedicated page. The export surface consists of:

**(A) Share tab button and toast** (see [19-share.md](./19-share.md) for full Share layout):

```
┌──────────────────────────────────────────────────────────────┐
│  [canvas card]                                               │
│  [↗ Download PNG]  [📋 Copy]  [↗ Export Summary]  ← click    │
│  …                                                           │
│  (toast: "Summary exported." / "Export cancelled." / "Export failed.") │
└──────────────────────────────────────────────────────────────┘
```

**(B) Native VS Code folder picker** (modal, invoked by `vscode.window.showOpenDialog`):

```
┌ Choose a folder for the AI Engineer Coach summary ──────────┐
│  [workspace folder tree]                                     │
│  Open label: "Export Summary"                                │
│  canSelectFiles: false · canSelectFolders: true              │
│  canSelectMany: false · defaultUri: first workspace folder   │
│                                            [Export Summary]  │
└──────────────────────────────────────────────────────────────┘
```

**(C) Native notifications:**

- Command path progress notification: Location Notification, title **"Exporting AI Engineer Coach summary"**, `cancellable: false`, message = latest parse update detail or **"Reading session logs"**.
- Success notification (both entry points): **`Exported AI Engineer Coach summary to {folder.fsPath}`** with action button **"Open Folder"**; clicking it calls `vscode.env.openExternal(folder)`.
- Command path no-logs error: **`No AI coding session log directories found.`**
- Webview toasts (Share): `Summary exported.`, `Export cancelled.`, `Export failed.` (auto-hide 2.5 s).

## Controls and Fields

| Entry point / control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Command palette: **AI Engineer Coach: Export Summary** (`aiEngineerCoach.exportSummary`, icon `$(export)`) | VS Code command | — | No arguments | Awaits extension `ready`; if pending unapproved local rule files exist, runs `promptAndReload` trust prompt first; then `exportSummaryFromLogs()`: finds log dirs; if none → error message; else shows progress notification, parses all logs via worker, constructs `new Analyzer(parsed.sessions, parsed.editLocIndex, parsed.workspaces)`, calls `exportSummaryFiles(analyzer)` with **no filter** (all data). |
| Share tab **Export Summary** (`#share-export-summary-btn`, class `btn btn-secondary`, share icon) | Button | Enabled | — | RPC `exportSummary` with `{ filter: currentFilter }`. Handler requires analyzer ready. Result: cancelled → silent; `ok:true` → toast "Summary exported."; `ok:false` → toast "Export cancelled."; RPC rejection → toast "Export failed." |
| Folder picker (`showOpenDialog`) | Native folder dialog | `defaultUri = vscode.workspace.workspaceFolders?.[0]?.uri` (undefined if no workspace) | Folders only, single select, no files | `title: 'Choose a folder for the AI Engineer Coach summary'`, `openLabel: 'Export Summary'`. Cancel/close → `{ok:false, cancelled:true}`. |
| Success notification action **Open Folder** | Notification button | — | — | Opens chosen folder via `vscode.env.openExternal(folder)` (a `vscode.Uri`). |

### Filter handling

- **Share button:** `panel-request-service.handleExportSummary`:
  - If analyzer not available → RPC error **"Dashboard data is still loading. Try again once the dashboard is ready."** (webview shows "Export failed.").
  - `params = msg.params ?? {}`; `filter = isRecord(params.filter) ? validateDateFilter(params.filter) : validateDateFilter(params)`.
  - `validateDateFilter` keeps string `fromDate`, `toDate`, `workspaceId` (or `workspace` alias mapped to `workspaceId`), `harness`; returns `undefined` if none valid. `buildSummaryExport` uses `input.filter ?? {}`; report `filter` is that object (e.g., `{}` when no filter).
  - Since Share passes `{ filter: currentFilter }`, the export reflects the sidebar workspace/harness/date filter active at click time.
- **Command:** `exportSummaryFiles(analyzer)` called without filter → `filter` undefined → report `filter: {}`, Markdown `Filter: All data`. The command does not read the dashboard's sidebar filter.
- Filter is applied consistently through analyzer getters (`getStats`, `getCodeProduction`, `getDailyActivity`, `getWorkLifeBalance`, `getFlowState`, `getAntiPatterns`, `getTimelineData`).

## Data Displayed

### Report object (`SummaryExportReport`, `schemaVersion: 1`)

Top-level fields in order: `schemaVersion` (always `1`), `generatedAt` (ISO 8601 string; `new Date()` in VS Code export; default `new Date().toISOString()` in builder), `filter` (`DateFilter`, `{}` if none), `totals`, `production`, `activity`, `flow`, `antiPatterns`, `autonomy`.

| Section | Field | Type | Source / formula | Notes |
|---|---|---|---|---|
| `totals` | `sessions` | number | `stats.totalSessions` | Filtered sessions (by last activity/creation date & workspace/harness). |
| | `requests` | number | `stats.totalRequests` | Sum of `session.requestCount` across filtered sessions (all turns). |
| | `workspaces` | number | `stats.totalWorkspaces` | Distinct workspace names in filtered sessions. |
| `production` | `totalAiLoc` | number | `codeProduction.summary.totalAiLoc` | All requests in filter range (AI blocks or edit-telemetry added LoC). |
| | `totalUserLoc` | number | `codeProduction.summary.totalUserLoc` | Always 0 in current analyzer (`analyzer-production.ts` sets `totalUserLoc: 0`). |
| | `totalLoc` | number | `codeProduction.summary.totalLoc` | Equals `totalAiLoc` in current analyzer. |
| | `aiRatio` | number | `codeProduction.summary.aiRatio` | `ProductionAnalyzer.getCodeProduction` currently always sets `aiRatio: 1` (AI-only production), so Markdown renders `AI ratio: 100%`. Rendered as `Math.round(value * 100)%`. |
| | `topLanguages` | array `{language, aiLoc, userLoc}` | `byLanguage.labels/aiLoc/userLoc` | Filter entries where `aiLoc > 0 || userLoc > 0`; sort `aiLoc` desc, then `userLoc` desc, then `language.localeCompare`; limit **10**. |
| `activity` | `activeDays` | number | `dailyActivity.labels.filter((_,i)=> values[i] > 0).length` | Days with any activity (dailyActivity counts all turns). |
| | `firstActivityDate` | string \| null | `dailyActivity.labels[0] ?? null` | First day label in filtered range. |
| | `lastActivityDate` | string \| null | `dailyActivity.labels[last] ?? null` | Last day label in filtered range. |
| | `maxStreak` | number \| null | `workLifeBalance?.maxStreak ?? null` | Human-typed prompt streak; null when WLB is null (no human requests). |
| `flow` | `overallScore` | number | `flowState.overallFlowScore` | 0–100 from typed prompts. |
| | `deepFlowDays` | number | `flowState.deepFlowDays` | Days with label `deep` (score ≥70). |
| | `totalDays` | number | `flowState.totalDays` | Flow-eligible days. |
| | `avgBlockMin` | number | `flowState.avgBlockMin` | Average longest work block per day (minutes). |
| | `suggestions` | string[] | `flowState.suggestions.slice(0, 5)` | At most 5 flow tips. |
| `antiPatterns` | `totalOccurrences` | number | `antiPatterns.totalOccurrences` | Sum of occurrences across detected patterns. |
| | `topPatterns` | array `{id,name,severity,group,occurrences,description,suggestion}` | `antiPatterns.patterns` | Sort `occurrences` desc, then severity rank `high:0, medium:1, low:2` (unknown 99), then `name.localeCompare`; limit **10**. Excludes `examples`, `details`, weekly hist. |
| | `notEvaluated` | array `{id,name,group,error}` | `antiPatterns.failedRules.map(r => ({id:r.ruleId, name:r.ruleName, group:r.group, error:r.error}))` | All rules that could not be evaluated (no limit). |
| `autonomy` | `SummaryAutonomy \| null` | see below | Built from `timeline` if present and at least one session `!s.ctx`; else null | Counts only, no names. |

### `autonomy` fields (from Timeline dataset; counts only)

Returned `null` when `input.timeline` absent, `sessions` empty, or every session record is a context record (`s.ctx`). Otherwise `prepareTimeline(data)` → `buildLanes(p, -Infinity, Infinity)` → `buildFamilies(p)` totals → `timelineKpis(lanes, buildViewFamilies(lanes, p))`. Hours helper: `Math.round(ms / 360_000) / 10` (one decimal hour).

| Field | Formula | Description |
|---|---|---|
| `typedTurns` | `Σ lane.typed` | Turns the user typed in range (across lanes). |
| `automatedTurns` | `Σ lane.automated` | Automated/agent/relay/child turns. |
| `agentHours` | `hours(kpis.agentMs)` | Agent working time (turn span minus wait-on-you time) in hours, 1 decimal. |
| `waitsOnYou` | `kpis.waits` | Waits on you that started in range. |
| `waitsOnQuestionOrPermission` | `kpis.waits - kpis.idleWaits` | Of those, waits on a question or permission prompt (excluding idle/other waits). |
| `questionsAndPermissionsAnswered` | `kpis.answered` | Every question/permission prompt answered in range (counted when answered). |
| `waitHours` | `hours(kpis.waitMs)` | Time waiting on you in range (includes waits that began earlier), hours 1 decimal. |
| `families` | `totals.families` | Session families (parent + delegated child sessions). |
| `childSessions` | `totals.children` | Child sessions across families. |
| `childSessionsWithYourInput` | `totals.childrenNeedingYou` | Child sessions in which you typed or answered a question/permission prompt. |
| `familyCreditSharePct` | `totals.totalCredits > 0 ? Math.round(totals.creditShare) : null` | Percent of credits used by families; **null when no credits were logged**. |
| `noInputInChildren` | `totals.alone.families` | Families with no input from you in their children. |
| `youSteppedIn` | `totals.needed.families` | Families where you stepped into a child. |
| `wideFanOut` | `totals.wide.families` | Families that started `WIDE_FAN_OUT` (= **8**) or more child sessions at any depth. |

Timeline model notes: `prepareTimeline` builds bounds `[data.from ?? -Infinity, data.to ?? Infinity]`; `buildLanes(p, -Infinity, Infinity)` uses full lanes; `buildFamilies` groups parent/child links; totals are derived from timeline lanes/families. The summary contains no session names, branches, repos, prompts, or replies; `TimelineDataset` itself carries named fields but `buildAutonomy` reads only counts/timings/credits. Tests assert names ("Secret coordinator", "Secret child") never appear in Markdown.

### Markdown rendering (`renderSummaryMarkdown`)

Formatting: numbers via `Intl.NumberFormat('en-US')` on `Math.round(value)`; percents via `formatPercent(value)` = `Math.round(value * 100)%` (or `0%` if non-finite). `summarizeFilter(filter)` joins present parts in order: `workspace={workspaceId}`, `harness={harness}`, `from={fromDate}`, `to={toDate}` with `, `; else `All data`.

Exact section/bullet layout:

```markdown
# AI Engineer Coach Summary

Generated: {report.generatedAt}
Filter: {summarizeFilter(report.filter)}

## Totals
- Sessions: {n}
- Requests: {n}
- Workspaces: {n}
- AI-generated LoC: {n}
- User LoC observed: {n}
- AI ratio: {pct}

## Activity
- Active days: {n}
- First activity date: {firstActivityDate ?? 'n/a'}
- Last activity date: {lastActivityDate ?? 'n/a'}
- Max streak (days you typed a prompt): {maxStreak === null ? 'n/a' : n}

## Flow (from the prompts you typed)
- Overall flow score: {n}
- Deep-flow days: {deepFlowDays} of {totalDays}
- Average block length: {avgBlockMin} min

### Flow Suggestions            (only when suggestions.length > 0)
- {suggestion}

## Autonomy and Delegation (Timeline)    (only when report.autonomy != null)
- Turns you typed: {typed} of {turns}{turns ? ` (${formatPercent(automated/turns)} automated)` : ''}
- Agent time: {agentHours} h
- Waits on you that started in range: {waitsOnYou} ({waitsOnQuestionOrPermission} on a question or permission prompt); time waiting on you in range: {waitHours} h, including waits that began earlier
- Questions and permission prompts you answered: {answered}
- Session families: {families} ({childSessions} child sessions, {childSessionsWithYourInput} with a prompt or answer from you{familyCreditSharePct == null ? '' : `; ${pct}% of credits`})
- Families: {noInputInChildren} with no input from you in their children, {youSteppedIn} where you stepped into a child; {wideFanOut} of these with 8+ children

## Top Languages
- {language}: {aiLoc} AI LoC, {userLoc} user LoC      (or "- No language data available.")

## Top Anti-Patterns
- {name} ({severity}, {occurrences} occurrence[s]): {suggestion}
  (or "- No anti-patterns detected." when no patterns and no failed rules;
   or "- No anti-patterns detected by the rules that ran." when no patterns and some failed rules)

### Rules Not Evaluated          (only when notEvaluated.length > 0)
The anti-patterns above leave out these rules, which could not be evaluated:
- {name} ({id}): {error}
```

- `turns = typedTurns + automatedTurns`. The automated percent suffix is omitted when `turns === 0`.
- Occurrence word is `occurrence` when exactly 1, else `occurrences`.
- Document ends with a single trailing newline.
- Sections `Flow Suggestions`, `Autonomy and Delegation (Timeline)`, and `Rules Not Evaluated` are omitted when empty/null.

### JSON rendering (`renderSummaryJson`)

`JSON.stringify(report, null, 2) + '\n'` (pretty 2-space, trailing newline). Deterministic property order as defined in `SummaryExportReport` / `buildSummaryExport`.

### Output filenames

`getSummaryExportFilenames(generatedAt)` uses the UTC date `toIsoString(generatedAt).slice(0, 10)`:
- Markdown: `ai-engineer-coach-summary-YYYY-MM-DD.md`
- JSON: `ai-engineer-coach-summary-YYYY-MM-DD.json`

Example (test): `ai-engineer-coach-summary-2026-05-25.md` / `.json`.

## Interactions

### Export from Share tab (webview flow)
- **Trigger:** Click **Export Summary** on Level Up → Share.
- **Behavior:**
  1. Webview calls `rpc('exportSummary', { filter: currentFilter })`. RPC timeout is `RPC_TIMEOUT_MS = 120_000` (method is not in `LLM_METHODS`).
  2. Host `PanelRequestService.tryHandle` routes to `handleExportSummary`: if `!analyzer` posts error **"Dashboard data is still loading. Try again once the dashboard is ready."**; otherwise validates filter and awaits `exportSummaryFiles(this.analyzer, filter)`; posts response `{ok:true, folder, markdownPath, jsonPath}` or `{ok:false, cancelled:true}`; any thrown error posts error with message or fallback `'Failed to export summary'`.
  3. `exportSummaryFiles` builds the report synchronously with `generatedAt = new Date()`, computes filenames, opens folder picker with `defaultUri = first workspace folder URI`.
  4. **Cancel:** returns `{ok:false, cancelled:true}` → webview silently returns (no toast).
  5. **Folder chosen:** writes Markdown file then JSON file (`vscode.workspace.fs.writeFile` with UTF-8 Buffer). JSDoc/in-code order: writeFile(markdownUri), writeFile(jsonUri). Then shows information message **`Exported AI Engineer Coach summary to ${folder.fsPath}`** with action **"Open Folder"**; if clicked, `vscode.env.openExternal(folder)` opens folder externally. Returns `{ok:true, folder: folder.fsPath, markdownPath, jsonPath}`.
  6. Webview receives result: `cancelled` → nothing; `ok:true` → toast **"Summary exported."**; `ok:false` → toast **"Export cancelled."**; rejection → toast **"Export failed."**.
- **Validation:** no additional UI validation; folder selection is native dialog. Analyzer readiness checked by handler.
- **Success:** Markdown + JSON files in chosen folder; native info notification with Open Folder; webview toast.
- **Failure:** If `vscode.workspace.fs.writeFile` throws (permissions/disk), error propagates to `handleExportSummary` catch → RPC error → webview toast "Export failed." No partial-file cleanup (if Markdown succeeds and JSON fails, Markdown remains; files may be partially overwritten).

### Export from Command Palette
- **Trigger:** Run command **AI Engineer Coach: Export Summary** (`aiEngineerCoach.exportSummary`). `activationEvents` includes `onCommand:aiEngineerCoach.exportSummary`.
- **Behavior:** Command awaits `ready`; if pending local rule/metric files are unapproved, `promptAndReload()` asks the user to review/approve or skip; then `exportSummaryFromLogs()`:
  1. `findLogsDirs()`; if empty → `vscode.window.showErrorMessage('No AI coding session log directories found.')` and return (no dialog, no files).
  2. `vscode.window.withProgress({ location: Notification, title: 'Exporting AI Engineer Coach summary', cancellable: false }, async progress => { parseAllLogsViaWorker(dirs, update => progress.report({ message: update.detail ?? 'Reading session logs' })); const parsed = …; const analyzer = new Analyzer(parsed.sessions, parsed.editLocIndex, parsed.workspaces); await exportSummaryFiles(analyzer); })`.
  3. `exportSummaryFiles` with filter `undefined` → report `filter: {}` (`Filter: All data`), same folder picker/write/notification flow as above.
- **Failure/edge:** No logs → error notification described. Parse errors handled by worker/parser behavior (not summary-export specific). Folder cancel → returns `{ok:false, cancelled:true}`; progress ends, no success notification. `exportSummaryFiles` write/dialog errors are not caught in `exportSummaryFromLogs` (propagate out of the command; VS Code surfaces command rejection — [TBC] exact UI). Progress is non-cancellable; duration proportional to log parsing.

### Open exported folder
- **Trigger:** Click **"Open Folder"** on the success info notification.
- **Behavior:** `vscode.env.openExternal(folder)` opens the chosen folder with OS default handler. If dismissed/other action, nothing happens.

### What is included / excluded

| Included | Excluded |
|---|---|
| Filter object (`fromDate`, `toDate`, `workspaceId`, `harness`) and summary string | Prompt text, response text, chat transcripts |
| Totals: sessions, requests, workspaces | Session IDs/names, repository names, branch names, file paths, user identifiers |
| Production totals + top 10 languages by AI/user LoC | Per-session or per-request breakdowns |
| Activity active days, first/last date, max streak (human prompts) | Timeline text, turn-level text, names of children/families |
| Flow score, deep-flow days, total days, avg block minutes, up to 5 suggestions | Flow session lists, hourly/distribution data, charts |
| Anti-patterns total occurrences, top 10 patterns (id, name, severity, group, occurrences, description, suggestion), failed rules details | Anti-pattern examples, occurrence details/messages, weekly histograms |
| Autonomy counts: typed/automated turns, agent/wait hours, waits/answers, family/child counts, credit share %, no-input/stepped-in/wide fan-out family counts | Session/family names, repo/branch, credits amounts, message content |
| `schemaVersion`, `generatedAt`, `filter` | Raw log files, settings, model budgets, skills, images |

- **Privacy:** Report is generated locally from local logs; no network requests. Files are only written to the user-picked folder. Because `filter.workspaceId` may contain a workspace name, the chosen filter appears in the report/Markdown (`workspace=…`). Autonomy section deliberately carries counts only (no session names), per test assertion. Existing same-date files are overwritten silently by `writeFile`.
- **README privacy statement:** "Local analysis — all parsing and analytics run entirely on your machine", "Read-only — the extension never modifies your session files", "No proprietary telemetry". Summary export only writes new report files into a user-chosen directory.

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| Command `aiEngineerCoach.exportSummary` | Command palette / keybinding | none | — | Parses all logs via `parseAllLogsViaWorker` (progress notification), builds `Analyzer`, calls `exportSummaryFiles`. |
| RPC `exportSummary` → `handleExportSummary` | Share tab button | `{ filter?: DateFilter }` or DateFilter directly | `SummaryExportWriteResult = {ok, cancelled?, folder?, markdownPath?, jsonPath?}` or RPC error | Requires analyzer; validates filter; calls `exportSummaryFiles(analyzer, filter)`. |
| `exportSummaryFiles(analyzer, filter)` → `buildSummaryExportFromAnalyzer` | Both flows | analyzer, filter?, generatedAt = new Date() | report + files | Calls analyzer getters below. |
| `analyzer.getStats(filter)` | Report build | DateFilter | `StatsResult {totalSessions,totalRequests,totalWorkspaces}` | DashboardAnalyzer; filtered sessions by last activity/creation; totalRequests sums session requestCount. |
| `analyzer.getCodeProduction(filter)` | Report build | DateFilter | `CodeProductionData` | ProductionAnalyzer; summary + byLanguage arrays. |
| `analyzer.getDailyActivity(filter)` | Report build | DateFilter | `DailyActivity {labels, values, loc, sessions, …}` | All-turn daily activity. |
| `analyzer.getWorkLifeBalance(filter)` | Report build | DateFilter | `WorkLifeBalanceResult \| null` | Human-typed only; null when no human requests → `maxStreak: null`. |
| `analyzer.getFlowState(filter)` | Report build | DateFilter | `FlowStateData` | Typed prompts; suggestions ≤5 (analyzer already caps 5; exporter slices 5). |
| `analyzer.getAntiPatterns(filter)` | Report build | DateFilter | `AntiPatternData` | Includes `patterns`, `totalOccurrences`, `failedRules`. |
| `analyzer.getTimelineData?.(filter)` | Report build | DateFilter | `TimelineDataset` | Optional method on `SummaryExportAnalyzer`; builds autonomy counts via timeline-model. Wrapped in `buildAutonomy`; returns null if no real sessions. |
| `vscode.window.showOpenDialog` | `exportSummaryFiles` | folder options | `Uri[] \| undefined` | Native dialog; cancel → undefined. |
| `vscode.workspace.fs.writeFile` | After folder chosen | Uri + UTF-8 content | — | Writes markdown then JSON; errors throw. |
| `vscode.window.showInformationMessage` | After successful write | message + `'Open Folder'` | action string \| undefined | If 'Open Folder', `vscode.env.openExternal(folder)`. |
| `findLogsDirs`, `parseAllLogsViaWorker` (`src/core/parser`) | Command flow | dirs, progress callback | parsed sessions/editLocIndex/workspaces | Local log discovery/parsing; no network. |
| `vscode.env.openExternal` | Open Folder action | folder Uri | boolean | OS opens folder. |

No mock/stub data: report is built from real local analyzers; tests use fixtures.

## Page Relationships

- **From:** [19-share.md](./19-share.md) → **Export Summary** button (Level Up → Share tab, requires `llmAvailability` gate for Level Up and webview host); VS Code Command Palette command **AI Engineer Coach: Export Summary**.
- **To:** Native folder picker → OS folder (Open Folder); toast on Share tab.
- **Data coupling:** Reads the same analyzers as Dashboard (stats/daily activity), Output (code production), Timeline/Work Life Balance (maxStreak), Flow (Learning/Share), Anti-Patterns page, and Timeline (autonomy). Uses the active Share filter; command ignores dashboard filters and uses all logs. Related analyzers `getInsights`/`getWorkflowOptimization` power orphan `page-insights.ts`/`page-workflows.ts` (not routed in `app.ts`) and chat tools `aiEngineerCoach_insights`/`aiEngineerCoach_workflows`; they are not part of the summary export.

## Business Rules and Edge Cases

- **No analyzer/no data:** Share export before analyzer ready → error (webview "Export failed."); command with no log directories → VS Code error "No AI coding session log directories found."; empty analyzer (zero sessions) still exports a report with zeros, `No language data available.`, `No anti-patterns detected.` (or "…by the rules that ran." if failed rules exist), `n/a` dates/streak; autonomy null if no sessions.
- **Cancel handling:** Folder dialog cancel returns `{ok:false, cancelled:true}`; Share UI shows no toast (`if (result.cancelled) return;`), command simply finishes. Any `{ok:false}` without `cancelled` on Share shows "Export cancelled."; RPC rejections show "Export failed.".
- **Filter validation:** Only string `fromDate`, `toDate`, `workspaceId`/`workspace`, `harness` accepted; empty → undefined → report filter `{}`. Share passes nested `{filter}`; handler also accepts flat DateFilter params. Command uses `{}` and prints `Filter: All data`.
- **Determinism/formatting:** `generatedAt` default now ISO; filenames UTC date; Markdown uses en-US number formatting rounded; percentages rounded whole; JSON two-space pretty with trailing newline; report schema version 1. Rule `notEvaluated` appears even when no patterns detected; wording adjusts to "by the rules that ran." Top languages excludes zero/zero entries; ties deterministic by localeCompare.
- **Autonomy edge cases:** `familyCreditSharePct` is `null` when no credits logged (Markdown omits the `; N% of credits` clause); `turns === 0` omits automated percentage; waits-on-question counts `waits - idleWaits`; hours rounded to 0.1; wide fan-out threshold `WIDE_FAN_OUT = 8` children at any depth; if all timeline sessions are `ctx` (context-only records), autonomy null and section omitted.
- **File writing:** Writes to chosen folder directly; no confirmation before overwriting existing same-date files; Markdown written before JSON, so a failure on JSON leaves a possibly updated Markdown. Errors on write propagate to RPC error (Share toast) or command rejection.
- **Command trust prompt:** If unapproved local rule/metric files exist, command triggers `promptAndReload()` before parsing; user can skip/review. Command is async, non-cancellable progress.
- **Privacy/security:** Local-only; no network; no prompt text or session names in report; autonomy counts only; filter may include workspaceId; files user-chosen. Untrusted local files are not executed by export unless rule approval flow triggers (rules already approved can be evaluated by `getAntiPatterns`, and failed rules are reported with error text).
- **Feature flag notes:** `FF_TOKEN_REPORTING_ENABLED = false` disables token/credit reporting RPCs; summary export does not use them directly, but `getAntiPatterns`/other analyzers may depend on available data; `familyCreditSharePct` comes from Timeline credits (may be null).
- **Accessibility:** Command discoverable in palette with title; native folder dialog and notification accessible via VS Code; webview button native. Error/success toasts are not `aria-live` (Share limitation).
- **Tests (`src/core/summary-export.test.ts`):** verifies report shape/values/filter/top languages/activity/top anti-pattern ordering; Markdown contains header, totals, `Max streak … n/a`, Flow heading, Top Anti-Patterns, `Mega Sessions`; JSON round-trip and `"schemaVersion": 1`; filenames date-stamped; failed rule listed in `notEvaluated` and Markdown wording/Rules Not Evaluated; Markdown omits "Rules Not Evaluated" when all rules ran; autonomy typed/automated turns, agent hours, waits, families, credit share 100%, no "Secret" names; autonomy null without timeline.
- **Docs discrepancies:** `docs/content/level-up/share.md` says Export Summary saves "a Markdown report and matching JSON data file"; matches. No separate docs page for summary export; Timeline doc mentions "The summary export adds an **Autonomy and Delegation** section with counts only." Matches code. `README.md` privacy matches local-only behavior.

## Recreation Checklist

1. Implement `buildSummaryExport` and `buildSummaryExportFromAnalyzer` with exact report schema/ordering and helper formulas (top languages/top anti-patterns sorting/limits, activity dates, flow suggestions limit 5, notEvaluated mapping, autonomy builder with `WIDE_FAN_OUT=8` and hours rounding).
2. Implement `renderSummaryMarkdown` with exact headings/bullets/conditional sections/wording and `renderSummaryJson` pretty 2-space + newline; implement `getSummaryExportFilenames` UTC date names.
3. Implement `exportSummaryFiles`: generatedAt now, folder picker with exact options/labels/defaultUri, cancel result, write markdown then json, success notification with Open Folder action, return paths.
4. Wire Share tab **Export Summary** button + toast outcomes via RPC `exportSummary` handler with analyzer-ready check and filter validation (nested or flat).
5. Register VS Code command `aiEngineerCoach.exportSummary` ("AI Engineer Coach: Export Summary", icon `$(export)`, activation event) with ready wait, trust prompt check, no-logs error, progress notification, worker parse of all logs, analyzer creation, and unfiltered export.
6. Ensure exclusions/privacy (no prompt text/session names; autonomy counts only) and verify with `src/core/summary-export.test.ts` plus manual Share/command flows.
