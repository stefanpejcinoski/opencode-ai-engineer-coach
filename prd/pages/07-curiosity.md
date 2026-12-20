# 07. Curiosity

> **Section:** Measure
> **Route key:** `curiosity` (native OpenCode Desktop sidebar item `Curiosity`, group Measure, icon `help`; no URL/deep-link route)
> **Source files:** `packages/opencode-plugin/gui/page-curiosity.ts`, `gui/app-model.ts`, `gui/app.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `gui/data-types.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts` (`getCuriosity`, `validateCuriosityFilter`, `getSessionDetail`), `src/core/analyzer-curiosity.ts`, `src/core/curiosity-activity.ts`, `src/core/curiosity.ts`, `src/core/curiosity-context.ts`, `src/core/curiosity-sequences.ts`, `src/core/curiosity-balance.ts`, `src/core/curiosity-patterns.ts`, `src/core/analyzer.ts` (`getAntiPatterns`), `src/core/analyzer-base.ts`, `src/core/helpers.ts`, `src/core/types/curiosity-types.ts`, `tests/gui-pages.test.mjs`, `scripts/qa/coach_clickthrough.py`
> **Host availability:** Native OpenCode Desktop panel and detached window, local RPC only. Always enabled; no feature flags. Remote server shows the local-only notice instead of data.

## Overview
The current Curiosity page is a **single read-only native page** rendered from one `getCuriosity` RPC response. It shows classified conversation activity as summary stat cards, balance warning text, three tables (investigation sources, languages, repeated wording), follow-up sequence cards/examples, and a coverage line. The server performs the full local NLP/classification/balance analysis; the page does **not** render charts, comparisons, hover previews, prompt readers, or interactive filters.

- Header: title **Curiosity**, subtitle `${formatNum(data.sessions)} session(s) · balance: ${tierLabel}${data.balance?.activeDays != null ? " · N active day(s)" : ""}`.
- Tier labels map: `balanced` → `Balanced`, `needs-review` → `Needs review`, `strongly-skewed` → `Strongly skewed`, `insufficient` → `More evidence needed`; unknown tier falls back to raw string; missing tier defaults to `insufficient`.
- If `tier === "insufficient"`, a warning notice renders: `More evidence needed: there are not enough classified turns in this range to assess balance confidently.`
- Empty-state guard: only when `d.sessions == null && classified === 0 && (d.languages?.length ?? 0) === 0` does the page return header + `emptyState("No curiosity data available for this filter.")`. A real server response has `sessions: 0` (not null), so no-data from the server still renders the full page with zero cards/tables; only a missing/sparse `sessions` field triggers the empty state.
- All time/workspace filtering comes from the global shell header; there is no local range, language filter, measure switch, or page persistence beyond stored `page` preference.

## Layout and Regions
```text
+----------------------------------------------------------------------------------+
| Curiosity                                                                         |
| N session(s) · balance: <tier label>[ · N active day(s)]                          |
| [warning notice only if tier == "insufficient"]                                   |
|----------------------------------------------------------------------------------|
| Card row 1: [Sessions with inquiry][Inquiry turns][Explore share][Balance]         |
|             [Action turns][Question-led actions]                                  |
| Card row 2: [Direct inquiry][Web][Repository][Action]                              |
|----------------------------------------------------------------------------------|
| Section "Balance Warnings" (only when warnings length > 0)                        |
|   • Title — recommendation                                                         |
|----------------------------------------------------------------------------------|
| Section "Investigation Sources"                                                   |
|   table: Source | Turns | Sessions | Within action (3 fixed rows)                  |
|----------------------------------------------------------------------------------|
| Section "Languages"                                                               |
|   table: Language | Sessions | Inquiry sessions | Inquiry turns | Files            |
|----------------------------------------------------------------------------------|
| Section "Follow-up Sequences"                                                     |
|   cards: [Sequences][Sustained][Exchanges]                                        |
|   • <workspace|name|Session> — N exchanges [over duration] [· promptPreview]       |
|----------------------------------------------------------------------------------|
| Section "Repeated Wording"                                                        |
|   table: Wording | Count | Sessions | Example workspace                            |
|----------------------------------------------------------------------------------|
| Section "Coverage"                                                                |
|   "Classified X of Y typed turns · excluded N · unclassified N · unscanned N"      |
+----------------------------------------------------------------------------------+
```

## Controls and Fields
- Page-local controls: **none** (no buttons, inputs, selects, tabs, range bar, clickable rows/cards, popovers, pagination, or navigation links).
- Global shell controls:
  - Workspace select (`filter-workspace`) sends `workspaceId` in `filter`; changing clears all cached page reports and reloads.
  - Range segmented control (`filter-range`) `7d` → `fromDate = local today − 6d`, `30d` → `−29d`, `90d` → `−89d`, `all` → no `fromDate`; no `toDate` is sent.
  - `Sync` runs `sync`, re-parses local OpenCode data, refreshes shell metadata and current page; prior content stays visible with `Refreshing Curiosity` progress bar.
- Page states: loading `loadingView("Loading Curiosity")`; error view with message + `Retry` button (`actions.retry()` forced refresh, no auto-retry); result cached by key `curiosity|<range>|<workspaceId>`; refresh error replaces with error view.
- Formatting: `formatNum` (K/M/B abbreviations; negative raw rounded), `pctText` (0 or ≥10 rounded integer %, below 10 one decimal %, non-finite `—`), `formatDuration` (`N ms` <1s, `N.N s` <60s, `N.N min` <1h, `N.N h` else; non-finite/negative `—`).

## Data Displayed

### Summary cards
| Card | Value | Tone / sub-text |
|---|---|---|
| Sessions with inquiry | `formatNum(d.sessionCounts?.inquiry)` | Default. |
| Inquiry turns | `formatNum(inquiry)` where `inquiry = counts.direct + counts.web + counts.repository` (`asFiniteNumber`, missing = 0). | Default. |
| Explore share | `pctText(exploreShare)` where `classified = inquiry + counts.action`, `exploreShare = classified > 0 ? inquiry / classified * 100 : 0` (no data shows `0%`, not `—`). | Sub-text: `${inquiry} inquiry vs ${action} action` (raw numbers). |
| Balance | `tierLabel` | Tone `status-success` if `balanced`, `status-warning` if `insufficient`, else `status-danger`. |
| Action turns | `formatNum(counts.action)` | Default. |
| Question-led actions | `formatNum(d.questionLedActions)` | Default. |
| Direct inquiry | `formatNum(counts.direct)` | Default. |
| Web | `formatNum(counts.web)` | Default. |
| Repository | `formatNum(counts.repository)` | Default. |
| Action | `formatNum(counts.action)` | Default. |

### Balance Warnings
- Shown only when `balance.warnings` is an array with length > 0.
- Each warning rendered as one text node (`ui.text`, 12px, `text-base`, wrapped): `• ${w.title || w.id || "Warning"}${w.recommendation ? " — " + w.recommendation : ""}` inside a vertical column. Missing fields are tolerated defensively.

### Investigation Sources table
- Rows are always three fixed entries in order `web`, `repository`, `delegated` (missing source object → zeros):
  - `web` label `Web search`
  - `repository` label `Repository exploration`
  - `delegated` label `Delegated research`
- Row fields: `id: key`, `source: label`, `turns`, `sessions`, `withinAction` (`asFiniteNumber`).
- Columns: `Source` full, `Turns` 90 end, `Sessions` 90 end, `Within action` 110 end. Empty message (unreachable with 3 fixed rows but defined): `No investigation source breakdown.`

### Languages table
- Rows from `d.languages` filtered to objects: `id: lang-${language ?? i}-${i}`, `language: l.language || "—"`, `sessions`, `inquirySessions`, `inquiryTurns = direct + web + repository` of `l.counts`, `files`. Sorted server-side by total classified activity descending then language ascending; no cap.
- Columns: `Language` full, `Sessions` 90 end, `Inquiry sessions` 120 end, `Inquiry turns` 110 end, `Files` 80 end.
- Empty: `No language context for this filter.` Rows are not clickable/filterable.

### Follow-up Sequences
- Stat cards: `Sequences` = `formatNum(chains.total)`, `Sustained` = `formatNum(chains.sustained)`, `Exchanges` = `formatNum(chains.exchanges)`.
- Examples: if `chains.examples` (array) length 0 → text `No follow-up sequence examples.`. Otherwise first 8 (`slice(0, 8)`) rendered as text nodes:
  `• ${ex.session?.workspace || ex.session?.name || "Session"} — ${ex.exchanges ?? 0} exchanges${ex.elapsedMs != null ? " over " + formatDuration(ex.elapsedMs) : ""}${ex.session?.promptPreview ? " · " + ex.session.promptPreview : ""}`.
- No elapsed-time custom label, title, hover preview, inspection panel, or prompt expansion.

### Repeated Wording table
- Rows from `d.repeated` filtered to objects: `id: repeat-${i}`, `text: r.text || "—"`, `count`, `sessions`, `workspace: r.example?.workspace || "—"`.
- Columns: `Wording` full, `Count` 70 end, `Sessions` 80 end, `Example workspace` 140.
- Empty: `No repeated wording detected in this range.`

### Coverage line
- Text (11px `text-weak`): `Classified ${formatNum(coverage?.classified)} of ${formatNum(coverage?.human)} typed turns · excluded ${formatNum(coverage?.excluded)} · unclassified ${formatNum(coverage?.unclassified)} · unscanned ${formatNum(coverage?.unscanned)}`. Other coverage fields (`duplicates`, `withoutLanguage`, `legacyAnswers`, `reasons`) are not shown.
- Fields in `CuriosityData` returned but not rendered on this page: `daily`, `weeklyChecks`, `evidence`, `research[*].sessionSamples`, `languages[*].sessionSamples/context`, `chains.examples[*].session.context/promptTruncated/etc.`, balance `status/workStatus/investigationStatus/thresholds`; note `data.balance` warnings/tier/activeDays are rendered.

## Server Data and Calculations (`getCuriosity`)

### RPC, validation, cache
- `getCuriosity` (`filterMethod` any input/output): GUI calls `rpc("getCuriosity", { filter: buildWireFilter(filter, now) })`. Handler uses `validateCuriosityFilter(input)`: accepts `{filter}` or flat; `validateDateFilter` validates real `YYYY-MM-DD` `fromDate`/`toDate`, workspace string trimmed (ignores source-tag/unknown keys); optional `language` must be string and non-empty to be forwarded; returns `undefined` if no base filter and no language; throws on invalid values. No comparison/WoW/MoM calls are made by the page.
- `CuriosityAnalyzer.getCuriosity(filter)` caches in-memory `Map` keyed by `JSON.stringify([fromDate||null, toDate||null, workspaceId||null, null (source tag unused), language||null])`; cache clears when local date `toDateStr(Date.now())` changes; max 32 entries (oldest key evicted when size ≥ 32 before set).
- `computeCuriosity`: `this.filter(filter)` selects requests matching workspace/date (and internal source tag if provided, though validation drops it); groups by session; sorts sessions by `creationDate` asc then `sessionId` asc; runs `CuriositySummary.addSession`; daily rows gap-filled via `fillDayRange(anchorFromDate(dailyKeys, filter))` when any daily data; otherwise `daily = []`.
- Overall fields: `counts {direct,web,repository,action}`, `coverage {human,classified,excluded,unscanned,unclassified,duplicates,withoutLanguage,legacyAnswers,reasons{noQuestion,noAnswer,unknownTool,clarification,canceled}}`, `sessions` (sessions with ≥1 classified activity), `sessionCounts {human,inquiry,action,mixed}`, `research`, `questionLedActions`, `daily`, `languages`, `balance`, `weeklyChecks`, `chains`, `evidence`, `repeated`.

### Turn identity, filtering, coverage
- `eventKey` = `JSON.stringify([source, userEventId, timestamp])` when request has `userEventId`, else `JSON.stringify([source, workspaceId, sessionId, index])`; `source` is the session's internal source tag; wording is deliberately absent. Duplicate keys increment `coverage.duplicates` and are skipped (counted once). Sessions processed deterministically.
- `CuriositySummary.addSession`: builds language profile and context tags for all requests (context/profile independent of selected language); `selected = !language || profile.has(language) || (language === 'unrecorded' && !profile.size)`; requests sorted by timestamp for processing. `addLanguageFiles` and `recordLanguages` run for every filtered session/request (adding language rows and file/session evidence); when `!selected`, the loop `continue`s and skips `recordUniqueTurn` and `sequences.add`, so unselected sessions do not contribute summary counts, sequences, or daily/evidence data.
- `recordUniqueTurn`: if `request.curiosity?.kind === "excluded"` → `coverage.excluded++` and return (no human/source/weekly accounting; `sequences.add` is called separately after this and ignores tool-free excluded turns). Else `coverage.human++`, marks session human; if no profile languages `coverage.withoutLanguage++`; records sources; computes local date + ISO week; if signal missing or `unscanned` → `coverage.unscanned++` and return; if `classifyCuriosityActivity` is not one of four activities → `coverage.unclassified++` and `coverage.reasons[reason]++` and return; else increment overall/daily/weekly counts, mark evidence activity, keep daily session sample, `recordActivity` (legacy answer count, question-led action count, latest evidence, repeated candidates, weekly repeated groups).
- `sessionCounts`: for each selected session, `human` if any human evidence; `inquiry` if any activity in direct/web/repository; `action` if action; `mixed` if both inquiry and action; `sessions++` if any activity. Research source session counts increment per session with evidence.

### Parser signal (`detectCuriosity` in `curiosity.ts`)
- Computed on raw request message before truncation/compaction; returns `{kind:"excluded", excerpts}` (non-human/marked excluded, code-only/empty, sidechain/meta/compaction), `{kind:"unscanned", excerpts}` (too large), or `{kind:"analyzed", features:{question:{count, excerpts≤3 each ≤240 chars}}, repeatedQuestions≤3}`.
- Clean: if text length > 256,000 → `unscanned`. If transcript contains role labels `User:|Human:|Assistant:|AI:|Model:|Bot:|You( ...):`, keep only latest user/human turn. Remove `<tag>...</tag>` wrapper blocks for snake_case/kebab-case tags plus `context`, `instructions`, `attachments` and leftover wrapper marks; remove fenced code blocks (``` or ~~~); drop lines that are only an inline code span; unwrap backticked identifiers in prose; strip blockquote lines, inline code spans, double-quoted text, and `http(s)://` URLs. Trim; empty → `excluded`.
- Fast path: cleaned length ≤ 32,000, no possible question trigger, and ≤256 sentence pieces → analyzed with 0 questions. Otherwise sentence-split; if >256 sentences or any sentence > 32,000 chars → `unscanned`.
- Question detection uses native `compromise` (`nlp`) with ASCII/Unicode pre-filters; sentence is question if trailing `?`/`？` or `isQuestion` grammar; no keyword lists/topic classifiers/model calls. Normalised repeated candidate when sentence text length < 240 and `sentence.terms().length >= 5`: `sentence.text('normal').replace(/[?!.]+$/, '').trim()`, only recorded when cleaned message length ≤ 500 and max 3 per message. Excerpts: first 3 question sentences truncated to 240 chars.
- Non-human turns get `curiosity = {kind:'excluded'}`; `answerEvidence` is `'final'`, `'legacy'`, or `'missing'` from parser. `legacyAnswers` increments for analyzed legacy-answer non-action turns.

### Activity classification (`curiosity-activity.ts`)
Evaluated in order on request:
1. `action` if `editedFiles.length > 0` OR any `toolsUsed` capability is `write` or `command` OR any `toolConfirmations[].isTerminal`. Action takes precedence over canceled/unknown/no-question.
2. `canceled` if `isCanceled` or `endState === 'errored'`.
3. `clarification` if any tool capability `clarification`.
4. `unknownTool` if any tool capability `unknown`.
5. `noQuestion` if `curiosity.kind !== 'analyzed'` or `features.question.count === 0`.
6. `noAnswer` if `!answerEvidence || answerEvidence === 'missing' || endState === 'pending'`.
7. `repository` if any capability `repository` (takes precedence over web).
8. `web` if any capability `web`.
9. `direct` otherwise.

`toolIdentity(name)` = substring after last `.` lowercased. Capability sets after prefix strip:
- repository (`READ_TOOLS`): `view, read, read_file, readfile, show_file, rg, grep, glob, ls, find, list_dir, list_directory, file_search, grep_search, semantic_search, codebase, get_errors, search_workspace_symbols, lexical_code_search` plus a legacy prefixed readfile alias.
- web (`WEB_TOOLS`): `web_search, web_fetch, websearch, webfetch, fetch_webpage, search_web` plus documentation search/fetch/code-sample aliases.
- write (`WRITE_TOOLS`): `edit, create, write, edit_file, write_file, create_file, overwrite, multiedit, multiedittool, multi_edit, replace_string_in_file, insert_edit_into_file, apply_patch, apply_diff, patch`.
- command (`COMMAND_TOOLS`): `bash, terminal, shell, shell_command, exec, exec_command, execute_command, run_command, run_in_terminal, run_terminal_command, execute, read_bash, read_process, get_terminal_output, stop_bash, powershell, read_powershell, stop_powershell`.
- neutral (`NEUTRAL_TOOLS`): `report_intent, skill, manage_todo_list, todowrite, todoread, rename_session, list_bash, list_powershell, task_complete` (do not block classification).
- clarification (`CLARIFICATION_TOOLS`): `ask_user, askuserquestion` plus one editor-specific alias.
- investigation (`INVESTIGATION_TOOLS`): `task, agent, spawn_agent`; `recordedInvestigation` only records role `research` or `explore` from `args.agent_type ?? args.subagent_type` (lowercase).
- `recordedTools("multi_tool_use.parallel")` expands up to 64 `tool_uses` entries with string `recipient_name` and `parameters`; malformed/unexpanded remains unknown. `recordedWebDomains`: web tools/parallel, read `url`, `uri`, `urls[]` values starting `http://` or `https://`, keep lowercased hostname without trailing dot (no path/credentials/query). `recordedToolFiles`: only write/repository tools; `apply_patch` string parses `*** (Add|Update|Delete) File:` / `*** Move to:` lines; other tools read `path`, `file_path`, `filePath`, `filename`, `uri`, `paths[]`; edited for write, referenced for repository; never scans prompts/terminal commands.

### Investigation sources, languages, sequences, repeated wording
- **Sources** (`research[web|repository|delegated]`): on each unique human turn, `web` evidence if capabilities include `web`; `repository` if include `repository`; `delegated` if `request.investigationDelegations` non-empty. Increments `turns`, `withinAction` when `curiosity.kind === 'analyzed' && activity === 'action'`, keeps latest 8 `sessionSamples` (dedupe by session/source-tag/workspace, newest wins); `sessions` counted per selected session that had that source evidence. Sources overlap each other and activity categories; a recorded tool does not prove success.
- **Languages**: `sessionLanguageFiles` scans `editedFiles` + `referencedFiles` of non-excluded requests; skips paths containing `*`/`?`; normalizes `\` to `/`, file URIs to paths, resolves relative paths against session workspace root; lowercases Windows drive paths for dedupe; maps file tech via `techFromPath` (React → JavaScript), keeps only the 27 `SOURCE_LANGUAGES`: TypeScript, JavaScript, Python, Java, C#, Go, Rust, Ruby, PHP, Swift, Kotlin, Scala, C, C++, HTML, CSS, SQL, Shell, PowerShell, Terraform, Bicep, R, Lua, Dart, Vue, Svelte (config/doc types excluded). Language rows: `language`, `sessions` (distinct sessions with unique non-excluded turn touching), `inquirySessions` (sessions with ≥1 classified inquiry turn), `files` (distinct workspace-scoped paths), `counts` (per-activity counts deduped by event id), `sessionSamples` (latest 8). `recordLanguages` runs for every request of filtered sessions **before** the `language` selection filter, so rows/stats are computed over the date/workspace filter regardless of selected language; the `language` param only narrows which sessions contribute to summary/counts/sequences.
- **Follow-up sequences** (`InquirySequences`): consecutive **answered classified inquiry** turns (direct/web/repository) in the same session, each ≤ 24h (86,400,000 ms) from previous inquiry timestamp. Runs break on `action`, unclassified/non-analyzed/canceled/errored/pending turns, clarification gates, or `excluded` turns that carry tools/editedFiles; excluded turns without tools/files are ignored. Runs stored in prefix tree keyed by event IDs so identical ID sequences merge; leaf runs length ≥2 retained. Output: `total` (runs ≥2), `sustained` (runs ≥3), `exchanges` (distinct event IDs across runs), `examples` latest 8 by last question timestamp desc `{exchanges, session, elapsedMs?}`. `elapsedMs = max(turn.timestamp + totalElapsed) − firstTurn.timestamp` only if every turn has finite positive `totalElapsed`, last question timestamp > first, and elapsed > 0; otherwise omitted (session `totalElapsed` null/≤0 marks timing incomplete).
- **Repeated wording**: groups by exact normalized repeated question text across selected analyzed non-action turns; group `{text, count, sessions (distinct), example (= latest occurrence's sessionReference with text = first question excerpt or messageText.slice(0,240))}`. Keep groups with `sessions > 1`; sort count desc then example timestamp desc; take top 8. Weekly tracking counts per ISO week the number of repeated groups with >1 distinct session (`repeatedGroups`).

### Balance, tiers and anti-pattern linkage
Thresholds (`CURIOSITY_BALANCE_THRESHOLDS`): `minTurns 50`, `minDays 7`, `minCoverage 0.7`, `lowInquiry 0.05`, `highInquiry 0.95`, `suggestedLowInquiry 0.1`, `suggestedHighInquiry 0.5`, `minInquiries 20`, `maxInvestigationShare 0.8`, `strongInvestigationShare 0.95`.
`curiosityBalance(counts, human, days)`:
1. Return `insufficient` (`status/tier/workStatus/investigationStatus` all insufficient, no warnings) if `human <= 0` OR classified total < 50 OR active days < 7 OR `total / human < 0.7`.
2. Work warnings (at most one, first match on inquiry share = inquiries/total): `<0.05` → `little-inquiry` title `Little inquiry recorded`; `<0.10` → `build-heavy` `Project work dominates`; `>0.95` → `little-execution` `Little execution recorded`; `>0.50` → `inquiry-heavy` `Inquiry outweighs project work`; each has fixed recommendation copy. `workStatus = warnings.length ? 'flagged' : 'clear'`.
3. If `inquiries >= 20`, `investigationStatus = 'clear'`; for each `direct/web/repository` if `counts[a] / inquiries > 0.8` add `investigation-concentrated` warning with `activity`, title `One investigation type dominates`, activity-specific recommendation, and `investigationStatus = 'flagged'`. If inquiries <20 stays `insufficient`.
4. `status = warnings.length ? 'flagged' : 'clear'`.
5. `stronglySkewed = share <0.05 || share >0.95 || (inquiries >=20 && max(direct,web,repository)/inquiries >0.95)`.
6. `tier = stronglySkewed ? 'strongly-skewed' : warnings.length ? 'needs-review' : investigationStatus === 'insufficient' ? 'insufficient' : 'balanced'`.
7. `activeDays` is distinct daily dates with classified activity in range; weekly checks compute same balance per ISO week with that week's counts/human/distinct active dates plus `repeatedGroups`.
- `Analyzer.getAntiPatterns(f)` feeds `curiosityPatternContribution(curiosity)` into the pattern engine and sets `data.curiosityTier = curiosity.balance.tier`; the Curiosity page itself does not call `getAntiPatterns`. Contributions: `curiosity-balance` (only when tier `needs-review` severity `medium` or `strongly-skewed` `high`; id/name `Curiosity balance: <tier label>`, group `prompt-quality`, occurrences 1, aggregate true, description with activity/inquiry mixes + warning titles + coaching ranges, suggestion = warning recommendations, examples up to 20 latest unique relevant sessions formatted `${date} / ${workspace}: ${name}`, details, weeklyHist weeks with severity); `curiosity-repeated-wording` when repeated groups exist (severity `low`, occurrences = repeated groups, group `prompt-quality`, description/suggestion/examples `{text} ({count} occurrences across {sessions} sessions)`, details, weeklyHist); weekly observations for Prompt Quality score (one per week with balance severity and low-severity repeatedGroups occurrence). Anti-patterns page surfaces `Curiosity: <tier label>` in the Prompt Quality card with explanatory tip.

### Sampling and references
- `sessionReference`: `name` = first non-excluded session message whitespace-normalized 80 chars or `Untitled session`; `promptPreview` = sampled request message whitespace-normalized 80 chars; `promptTruncated` true when normalized length >80 or stored `messageText.length < messageLength`; `date` local `YYYY-MM-DD`; fields `sessionId, requestId, workspaceId, name, promptPreview, promptTruncated, date, timestamp, workspace, internal source tag, context?`.
- Context tags (`sessionContext`): web hostnames only from explicit web-tool URL args; repository relative path areas (first two directory segments + `/`) from structured repository file args; skips wildcards/control chars/non-file schemes/`..`/root or single-segment paths; counts unique non-excluded turns per distinct label; sorted turns desc then label asc; top 2 per kind (max 2 web + 2 repository). Returned on session references but not rendered by the current page.
- Limits: daily session samples latest 8 per activity; activity `evidence` latest 20; source/language samples latest 8; chains examples latest 8; repeated groups top 8; anti-pattern examples top 20; messages stored truncated by parser at 16,000 chars.

## Interactions and States
- Load/navigation: sidebar `Curiosity` (`nav-curiosity`) or restored `page` preference; shell first-load `sync` then parallel `getWorkspaces` + `getCapabilities` + `getCuriosity`; loading view; cached result reused for same filter. No page-local fetch on any click (there are no clicks).
- Filter change: clears all page caches, increments generation, reloads current page; stale async responses ignored by controller generation check; loading view displayed.
- Sync/refresh: re-parses local data and refreshes; prior content shown under `Refreshing Curiosity` progress bar; error view with Retry on failure.
- No hover, expand, inspect, paginate, prompt-read, language-filter, comparison, or navigation actions on the page.

## API and Data Dependencies
| RPC | Trigger | Input | Returns | Notes |
|---|---|---|---|---|
| `getCuriosity` | Page load, global filter change, Sync/refresh | `{ filter: { fromDate?, workspaceId?, language? } }`, validated by `validateDateFilter`/`validateCuriosityFilter` | `CuriosityData` (full shape in `src/core/types/curiosity-types.ts`): `counts`, `coverage`, `sessions`, `sessionCounts`, `research {web,repository,delegated:{turns,sessions,withinAction,sessionSamples}}`, `questionLedActions`, `daily[{date,counts,sessions?}]`, `languages[]`, `balance`, `weeklyChecks[]`, `chains{total,sustained,exchanges,examples[]}`, `evidence`, `repeated[]` | Page only sends date/workspace; language supported by server (`profile.has(language)` or `'unrecorded'`) but never sent by GUI. No comparison calls. |
| `getSessionDetail` | Not called by Curiosity page (RPC exists `{sessionId}` → `Session \| null`) | `{sessionId: string}` | Session object or null | No prompt reader or full-prompt display on this page. |
| `getAntiPatterns` | Anti-Patterns page, not Curiosity | filter | AntiPatternData incl. `curiosityTier` | Consumes `curiosityPatternContribution(getCuriosity(f))` server-side. |

## Page Relationships, Privacy and Limitations
- **From:** sidebar Measure group `Curiosity`; restored page preference. No URL/canvas query route.
- **To:** no outbound links/actions (no Anti-Patterns link, no Timeline link, no prompt modal).
- **Coupling:** global filter (`range`, `workspaceId`) applies to main `getCuriosity`; server cache key also includes date/workspace/language. Anti-Patterns consumes the same `getCuriosity` analysis plus balance/repeated-wording contributions and `curiosityTier`. Module/app state: no local range/language/measure state; page result cached in shell controller; `getCuriosity` server cache 32 entries reset daily; no local persistence for Curiosity filters.
- **Privacy/network/LLM:** parse worker uses local `compromise` NLP; no network, telemetry, model calls, or downloads; session files read-only. Prompt previews limited to 80 normalized characters; full session request text is read by analyzer for excerpts/repeated wording but not shown on this page; no prompt reader RPC called. Native `ui.text` renders strings as text (no HTML injection path). Remote host renders local-only notice.
- **Current limitations / deferred (upstream PRD items not implemented):**
  - No local range bar (7/28/90/180/All with default 28) or sidebar date intersection logic; only global `7d/30d/90d/All`.
  - No WoW/MoM `PctBadge`/`New`/`--` comparison badges or 4 comparison RPC calls.
  - No Activity over time chart, measure switch (Explore/All turns), stacked bars, Explore share line, legend, bucket inspection, empty classified chart state, keyboard chart navigation, or external tooltip hover previews.
  - No hover/focus preview overlay (`#curiosity-hover`), session sampling preview list, hover durations, about/disclaimer panel, navigation drawer, or Escape precedence.
  - No source/language/follow-up click-through, inspected-session panel, pagination, prompt preview toggle/reader (`getSessionDetail` not called), context tags, `Open in Timeline` link, or `Curiosity checks` link to Anti-Patterns.
  - No language filter/Clear; language rows are display-only. No follow-up sequence examples click/preview; page displays only text examples. Balance warnings/tier/notice are shown (current page extension beyond upstream display, where balance was not rendered directly), but there is no anti-pattern finding section here.
  - No page-specific Turn Basis note, loading skeleton text `Loading recorded activity...`, or disclaimer sentence; only generic shell loading.

## Recreation Checklist and File Map
- [ ] `PAGE_DESCRIPTORS` entry `{id:"curiosity", label:"Curiosity", group:"Measure", icon:"help"}`; render via `renderCuriosityPage(ctx)`.
- [ ] Header + subtitle exact format; tier label map/default; insufficient warning notice; sparse empty guard exact condition and message `No curiosity data available for this filter.`.
- [ ] Stat cards exact labels/values/tones/subtext; `inquiry`/`classified`/`exploreShare` formulas; `pctText` behavior at 0.
- [ ] Balance Warnings section only when warnings array non-empty; exact bullet format with fallback fields.
- [ ] Investigation Sources fixed rows/labels/columns/fields; Languages table rows/columns/counts formula; Follow-up Sequences cards + 8 example text format + empty text; Repeated Wording table/columns/empty; Coverage line exact fields.
- [ ] Server `validateCuriosityFilter`, `getCuriosity` cache/rate rules, `CuriositySummary` formulas: eventKey dedupe, coverage counting, parser signal cleaning/limits/question detection, classification precedence/tool capability sets/parallel expansion, source counting, language profile/filter-before-selection, sequence detection/elapsed rule, repeated grouping, balance thresholds/evaluator, weekly checks, pattern contribution.
- [ ] Shared shell integration: cached `curiosity|range|workspace` fetch, filter clearing, loading/error/Retry/refresh, remote notice.
- [ ] Tests/QA mirror: `gui-pages.test.mjs` sparse renders `No curiosity data available`; populated asserts `More evidence needed`, `Investigation Sources`, `Repository exploration`, `TypeScript`, `fix tests`, `Ask more questions first`, `Investigation Sources`; `scripts/qa/coach_clickthrough.py` accepts `Sessions with inquiry`, `Inquiry turns`, `No curiosity data available`.
- [ ] File map: `gui/page-curiosity.ts` (entire page), `gui/data-types.ts` (`CuriosityData`, `CuriosityCounts`, `CuriositySession`), `gui/format.ts` (`formatNum`, `pctText`, `formatDuration`), `gui/shell-controller.ts` (`fetchPage("curiosity")`), `src/coach-service.ts` (`getCuriosity`, `validateCuriosityFilter`, `getSessionDetail`), `src/core/analyzer-curiosity.ts`, `src/core/curiosity-activity.ts`, `src/core/curiosity.ts`, `src/core/curiosity-context.ts`, `src/core/curiosity-sequences.ts`, `src/core/curiosity-balance.ts`, `src/core/curiosity-patterns.ts`, `src/core/analyzer.ts`.
