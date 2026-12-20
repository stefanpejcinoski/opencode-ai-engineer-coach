# AI Engineer Coach — PRD Parity Gap Spec

**Date:** 2026-12-20  
**Status:** Audit complete; implementation backlog spec  
**Behavioral source:** `prd/README.md`, `prd/pages/*.md`, `prd/appendix/*.md` (reverse-engineered PRD set for `microsoft/AI-Engineering-Coach`, snapshot `f8117e9a`).  
**Compared against:** `packages/opencode-plugin` (`src/`, `gui/`, tests, QA script).

This spec records the gap analysis from the full e2e/requirements audit. Items marked **Intentional deviation** are accepted OpenCode-host changes and are not missing work. Everything under **Gap specs** is missing or partial parity work with concrete acceptance criteria.

## 1. Verification performed in this pass

- `npm run typecheck` — clean (Node server + GUI).
- `npm test` — 12 files / 89 tests passing, including a new mock-data end-to-end GUI suite that traverses every page/tab, asserts all eight chart payloads against the mock source values, verifies table/stat values, and exercises trust/threshold/explain, catalog install, context review + drilldown, quiz/resources, and share export actions.
- `python3 scripts/qa/coach_clickthrough.py` — 27 real Desktop checks passing, including Token Usage, Burndown, workspace session drilldown sessions, clickable Learning Resources, SDLC scans, and valid PNG export.
- Mock data expanded in `packages/opencode-plugin/tests/gui-pages.test.mjs` to cover every page/tab/chart/table/action response (rules trust + coverage, explain, thresholds, catalog install, context review/drilldown, token usage/burndown, SDLC MCP/repo scan, quiz/resources, share PNG, image gallery).

### Bugs fixed in this pass

1. **Context Management workspace drilldown was broken** — `gui/app.ts` called `getWorkspaceContextSessions`, but the RPC was absent from `src/rpc.ts`, `src/index.ts`, and `CoachService`. Added the validated service method + RPC handler; QA now requires real `ses_*` session rows rather than just a heading.
2. **LLM prompt egress redaction** — `generateCoachText` now runs every outgoing prompt through `redactSecrets` before calling the model, covering quiz/resource/rule/context-review prompts.
3. **External link validation** — `openExternal` now accepts only `https:` URLs, rejecting credentials and control characters.
4. **Mock/e2e coverage** — filled missing mock responses and added data-equality assertions for all graphs/views/functions.

## 2. Accepted intentional deviations (not gaps)

| PRD surface/requirement | OpenCode implementation | Reason |
|---|---|---|
| Multi-harness filter, harness comparison/breakdowns | OpenCode-only sessions; harness columns stripped from user-facing RPC/schema/tools | Owner decision: OpenCode-only surface |
| 13th LM tool `harnessComparison` + `coach-compare` command | 12 `coach_*` tools, 3 slash commands; `credits` enabled | Harness comparison removed with harness surface |
| GitHub App Productivity / Issue Credits pages | Absent from navigation/RPC/UI (core loaders exist, unused) | Local Copilot app SQLite not part of OpenCode v1 |
| VS Code canvas host / loopback HTTP+SSE | Native OpenCode panel/window + server RPC | Host replacement |
| Rust sidecar architecture | Single TypeScript plugin package with vendored TS core | Delivered architecture decision |
| Burndown/Token Usage disabled by upstream flag | `FF_TOKEN_REPORTING_ENABLED = true`; Output has Code Output / Token Usage / Burndown tabs | Owner explicitly requested enabling feature |
| Rule Playground / Data Explorer routed-but-unlinked | Linked directly in Improve sidebar | Intentional UX improvement |
| Skill Finder install destination | `~/.config/opencode/{skills,agents,instructions}` with validation | OpenCode paths instead of `~/.agents/*` |
| Rule trust storage | `~/.ai-engineer-coach/rule-trust.json` | OpenCode has no VS Code `globalState` |
| Timeline name masking | Parser scrubs names; LM tool masks; no GUI Mask toggle | Stronger local privacy, weaker local fidelity |

## 3. Gap summary by surface

Legend: **P** = Partial, **M** = Missing, **D** = Different implementation.

| Surface | Status | Main gaps |
|---|---|---|
| App shell / loading / navigation | P/M | No 6-phase progress screen/ETA/details/workspace plan; no badges/build footer; no persisted view state/deep links; plain workspace select (no Current/All, search, recent, cap); no per-page range bars; no build/What's New/reload/export commands |
| Dashboard | P/M | No score ring/language pills; no daily metric tabs; table instead of workspace donut/modal; score-card `activeGroup` deep link is a no-op; no dashboard Skill Finder preview scan/triage/cache |
| Timeline | P/M/D | No day/week/families toolbar or lanes/selection; page recomputes KPIs differently from `timeline-model.ts` (includes ctx sessions, union/overlap/wait math differences); no session/family detail panel; no prompt read/scrub RPC; no family view, filters, calendar dialog, mask toggle |
| Coding Moments | P/M | No local range/workspace pills; no story player; gallery is always empty because `ImageMoment` has no source and `getSessionImages` RPC is not wired; no lazy loading/pagination/keyboard |
| Output (Code) | P/M | No page-local range bar (7/28/90/180/All); charts reduced to one daily line + tables; no gross/net by model/workspace/language charts; no prompt viewer; no full token models/top-request details |
| Token Usage | P | Only single daily token line chart + tables; missing per-model/workspace/harness stacked charts, breakdown bar, coverage badges/popups, empty-state variants, source/harness columns, full-prompt modal |
| Burndown | P/D | Single tab with one custom budget, current month only; missing month navigation, model filter, per-model budgets/discovery auto-fill/apply, per-model stacked chart, days-to-exhaustion/overage pills, coverage badges |
| Patterns | P/M | No tabs/lazy loading/local range; missing calendar heatmap, weekly trend, turn-basis notes; Weekday/Weekend second series dropped by host bar chart; projects table only (no cards/Explore detail); no gauge/legend |
| Curiosity | P/M/D | Only stat cards + flat tables; missing WoW/MoM comparison RPCs/badges, exploration chart, interactive source/language filters, inspected-session panel/pagination, prompt preview/reader, about/disclaimer, hover previews; extra balance/repeated wording sections not in PRD |
| Anti-Patterns | P/M | Group cards are text-only (no ring/sparkline); no per-group collapsible sections; backend `details`/`weeklyHist` discarded by GUI; no occurrence panel/Why explain/View example |
| Rules | P/M/D | No live previews/triggered stats/history; no Form+Source editor modal/sync; no threshold override sliders in live test (persisted sliders write file + auto-approve); no DSL Reference/Layers help; reject pending is not durable; metric trust layer never loaded; project rules lack workspace trust gate; no revoke approved rule |
| Rule Playground | P/M | No Ctrl/Cmd+Enter, no reference field search/click-to-insert, no Save as Rule from expression; heuristic compiled template still lacks `detect` block |
| Data Explorer | P | Fill-rate colour thresholds missing; "Open in Playground" doesn't pass field/expression |
| Skill Finder | P/M | No AI triage/custom skill install/dismiss; catalog matching is keyword heuristic (no AI triage/reasons); no per-item install state/progress; no catalog query input on page; no LLM gating |
| Context Health | P/M | Tables-only composition/trends; missing composition bars/weekly chart/session composition, prompt cache KPI/weekly chart/session timeline, token-types picker/matrix/insights, context provision table, range availability UI, treemap/detail; review card lacks category scores |
| Level Up — Learning | P/M | Quiz is static reveal (no answer/scoring/streak/difficulty/review/persistence); missing Did You Know, Slop or Not comparison, learning path/knowledge gaps, caching; resource prompt lacks workspace/deps/gaps |
| Level Up — Achievements | P/M | 14 definitions (missing model-explorer/patient-one/dinosaur/speed-demon; adds flow-70); no unlock dates/showcase/filters/category/share |
| Level Up — SDLC | P/M | Simplified score (max 70), MCP map differs and renders non-relevant servers, repo scan misses `.github/*` files/remotes/recency/recommendations; no GitHub data integration (accepted v1 deviation) |
| Level Up — Share | P/M | Native frame vs 600×280 card; PNG export lacks branding/language pills; no clipboard image copy, Export Summary UI/command/file write (backend render exists), social intents, current-streak UTC algorithm |
| Summary export | P | Backend render/JSON exists; no GUI Export Summary button, folder picker, write paths, command, or toast |
| Tools / agent / commands | P | 12 tools/3 commands implemented; no 13th harness tool (intentional), no `compare` command, model selection UI, follow-up provider, max-round/history handling exposed |
| Privacy/security | P | Prompt redaction fixed centrally; no workspace-trust gate for project rules; no approved-rule revocation UI; `scrubSecrets` stronger scrub not applied to all prompt paths; no image UI loader path |
| Platform settings/What's New | P/M | No settings page/model choice, reload command, release notes/What's New, output channel, build info |

## 4. Gap specifications (actionable)

Each item states what is missing and the minimum acceptance criteria to close it.

### 4.1 P0 — correctness and trust

**S1. Context Health drilldown (closed in this pass)** — `getWorkspaceContextSessions` exposed and validated; QA asserts real session rows. Keep mock and real tests.

**S2. Rule trust durability and metric layers**
- `rejectRuleFile` currently removes pending in memory but the file reappears after `sync()`. Persist rejections by path+hash in `rule-trust.json` and suppress until file content changes.
- Load personal/project metric markdown files through the same trust gate (`loadPersonalMetrics`/metric registration) so metric approvals and coverage work.
- Add `revokeRuleFile` action/UI to remove an approval and reload rules.
- Project-layer rules require explicit per-workspace opt-in stored separately from opening a folder; no implicit trust.
- Acceptance: rejected file stays hidden across sync; edited file re-enters pending; revoked approved rule stops loading; metric file appears in pending and loads after approval.

**S3. Threshold/save persistence semantics**
- Separate "preview threshold override" (in-memory for Test Rule) from "save threshold" (explicit user action that writes file and queues approval).
- `saveRule` must queue pending approval and never auto-load until approved; reject invalid rules without writing.
- Acceptance: changing a live-test slider does not write disk; Save Rule creates pending entry; Approve loads; Reject does not load.

**S4. Privacy and safety**
- Central LLM redaction added in `generateCoachText`. Extend context review/rule prompts to use `scrubSecrets` for session-derived snippets, and document datamarking/guard behavior.
- Keep HTTPS-only external link validation.
- Acceptance: secret-shaped strings in any LLM prompt are replaced before host call (tests for sk-/ghp-/Bearer/JWT/private key).

### 4.2 P1 — core dashboard/observe parity

**S5. App shell/navigation/filters**
- Add server progress streaming phases 0–5 (discover/parse/analyze/cache) throttled with actual detail; loading screen shows phase, %, detail, cancel/retry, found-session count.
- Add sidebar badges (sessions, findings, output LoC) and build/version footer.
- Workspace picker: Current/All toggle (Current maps panel directory basename → workspaceName, fallback All), searchable list with recent/alphabetical groups, 100-item cap; keep global range in header and add local range controls on pages that specify them.
- Persist active page/tabs/filters via host Store; support deep links (`?page=curiosity`, Timeline `#view=day|week|range|families`, nav hints that actually open/filter target group).
- Acceptance: loading shows real phases; badges update on filter/sync; filter changes re-fetch current page; deep links route to target tab/view; none of this sends data off-machine.

**S6. Dashboard**
- Add hero score ring, fun rating label, top-language pills (fetch via existing `getCodeProduction`/dashboard payload), daily activity metric tabs (Requests/Sessions/LoC/Workspaces) with matching charts.
- Replace plain workspace table with top-20 workspace list/donut-like breakdown + click detail; keep table fallback if host chart lacks donut (use horizontal bars).
- Make practice card deep link open Anti-Patterns scoped/pre-filtered to that group (`activeGroup` consumer).
- Add dashboard Skill Finder preview action (explicit click) using existing `discoverCatalog`/workflow data, with cache/retry/empty states.
- Acceptance: all four practice cards navigate/select their group; daily metric switch changes chart series; workspace detail opens; dashboard never calls network without click.

**S7. Timeline**
- Use `src/core/timeline-model.ts` (`prepareTimeline`, `timelineKpis`, `buildLanes`, `viewInsights`, `buildViewFamilies`, `VERDICTS`, `WIDE_FAN_OUT`) as the single source for KPIs/callouts instead of ad-hoc sums; exclude context-only sessions where PRD does.
- Add Day/Week/Range/Families segment control, previous/next + date label, family/flat toggle, filters (query, typed, waited, subagents, one-turn), day strip bars.
- Render native lane/list view (rows/tracks with work/wait spans, family grouping, subagent badges; use canvas only where useful) and family table (sessions, turns, typed, agent, waiting, tokens, span, verdict/share).
- Add session row selection → detail panel (mini KPIs, turns table, links to Context Health tabs); add family selection.
- Expose `getTimelineSessionText` RPC with scrubbing + 50k cap, render on-demand prompts reader. Add optional name mask toggle; LM tool always masks.
- Acceptance: KPI values equal `timelineKpis` on fixture; filters change visible lanes/rows; selecting a session opens detail; prompt text loads only on demand and secrets are scrubbed.

**S8. Coding Moments**
- Wire `getSessionImages` (or include image references in payload) using core `session-image-loader`/`image-data` limits, expose local image bytes/URL safely to `ui.image`.
- Add local range bar + workspace filter pills; story ranking/player (top 5 stories, sequential cards, progress, next/prev) and gallery grid with loaded/broken states; summary/quality flags optional.
- Acceptance: fixture with local image renders `ui.image`; broken files hide card with empty-state message; no remote URL/SVG fetched.

### 4.3 P1 — measure parity

**S9. Output / Token Usage / Burndown**
- Add page-local range control (7/28/90/180/All) with token tab disabling ranges starting before `TOKEN_DATA_AVAILABLE_FROM`; clamp token filter; keep global workspace filter.
- Code Output: render daily net/gross line per model/workspace (top-N + Other), horizontal bar/table equivalents for language/workspace; preserve tables as fallbacks where chart API can't stack.
- Token Usage: use full `AiCreditData`: coverage badges/popups (counted/partial/pending/no-data/finalizable), three empty-state variants, stacked per-model consumption chart (top 12 + Other) + cumulative line, workspace/harness breakdown, model table with source/cache/missing/source harness, top requests with source/status/full-prompt modal.
- Burndown: month navigation (future disabled), model filter, per-model budget editor with discovery across 4 months, auto-fill (+20% peak), clear/apply, per-model budget table/pills; chart cumulative by model + projected + flat budget; status/days-to-exhaustion/overage/coverage badges. Persist per-model budgets in settings file.
- Acceptance: token card values equal `getAiCredits` fields; chart labels/values match fixture after K/M/B scaling; budget save affects next burndown payload; empty/pending-only states match spec.

**S10. Patterns**
- Add local range bar and Work Hours / Calendar / Projects tabs (lazy fetch per tab or segmented local view).
- Add Turn Basis note/popup from `turnBasis`; add Weekly Trend chart and weekday/weekend/streak/break annotation.
- Render calendar activity as compact heat grid (7 columns or month grid) with cell tooltips/legend and table fallback.
- Fix Weekday/Weekend chart: host bar chart plots first series only — render two separate mini-charts or a combined single series with legend/table.
- Projects: card/table with relative hours bar, LoC conditional >0, language tags, git path, pattern, hot files, expandable detail.
- Acceptance: each chart values match fixture; both weekday and weekend values visible; calendar cells show tooltips; turn-basis copy present.

**S11. Curiosity**
- Add local range bar (7/28/90/180/All) and language filter; add summary WoW/MoM comparison badges via prior-period calls.
- Add exploration-over-time chart (stacked direct/web/repository/action + share line; use bar/line per host capability) and measure switch.
- Add interactive investigation source/language/follow-up selection → inspected session panel with prompt preview/read via `getSessionDetail`, pagination/back, workspace/date/model context, link to Timeline.
- Add about/disclaimer panel and link to Anti-Patterns curiosity group; keep/rework extra balance/repeated sections as optional.
- Acceptance: chart values equal daily fixture; selecting source/language filters inspected sessions; prompt previews truncate at 80 and expand on demand; no hidden untrusted HTML.

### 4.4 P1 — improve parity

**S12. Anti-Patterns / Rule editor / Playground**
- Anti-Patterns: per-group collapsible sections with score ring/trend/sparkline; show `details`/`weeklyHist` occurrence panel (top 30 workspace/top 15 session rows), aggregate example action, and "Why?" explain occurrence RPC.
- Rules list: preserve active search; add rule preview stats (`getRulePreviewStats`: triggered/flagged/total/rate + 8-week histogram); surface tags/version/source file.
- Rule detail/editor: add Form + Source editor with 13 frontmatter fields/detect template, sync preserving unknown frontmatter, Save/Test; preserve raw editor for advanced users.
- Live Test: allow in-memory threshold overrides via sliders without writing disk, then explicit Save.
- DSL Reference modal/tabs: fields/functions/metrics/parser coverage/search; layers help modal.
- Playground: Ctrl/Cmd+Enter run, reference search/click-to-insert, "Save as Rule" from expression, ensure heuristic fallback emits a valid `detect` block.
- Acceptance: save/test generate valid rules; thresholds can be previewed without file writes; occurrence detail rows render from fixture; all interactive paths call existing/new RPCs.

**S13. Skill Finder**
- Add optional AI triage RPC for custom clusters (verdict/reason/suggested name/top-10, dismiss persisted) and custom-skill install flow (preview → Save & Install) with explicit path confirmation.
- Catalog: add query input, per-item loading/installed/error state, AI-ranked reasons when LLM available (keyword fallback allowed and labeled), no-match/empty/error states, explicit cache TTL.
- Keep onboarding/LLM gating: when LLM unavailable, allow catalog browsing/install (explicitly documented) or disable AI-only triage.
- Acceptance: discover → install → file exists under allowed OpenCode path; path traversal rejected; no network before click.

**S14. Context Health**
- Use range availability (`contextRangeAvailability`) to show/disable range options; add review count selector (Top 3/5/10/15).
- Quality: agentic readiness signal cards; context provision-by-harness table; workspace detail tile/list with config file metadata/suggestions; review results show category score bars, loading/error boxes.
- Management: composition stacked bar/legend/table, per-harness breakdown, weekly composition chart/table, per-workspace composition/session panel, utilization trend chart + avg/workspace toggle; workspace drilldown uses real RPC/session table + optional session composition detail.
- Prompt Cache: KPI chips (hit ratio, saved cost share, miss cost, breaks/100, coverage), per-harness token bars, weekly hit-ratio chart, expandable cause table + miss-origin bars, TTL buckets, session timeline drilldown (`getSessionTimeline`/`getPromptCacheSessions` RPCs).
- Token Types: source picker, latency stat card, reasoning-effort/subagent bars, "what each harness reports" matrix, insights/tips.
- Acceptance: all four tabs render populated fixture data; every row/selection triggers defined RPC and renders result/error; no harness column leaks.

### 4.5 P1 — level up and platform

**S15. Level Up**
- Learning: interactive quiz state (select answer → correctness/explanation → score/streak/best, next/skip; persisted state); add Did You Know and code-comparison (Slop or Not) generators/prompts; expand context fields (languages/workspaces/deps/gaps); cache per-section results; redact prompts (done centrally).
- Achievements: align 17 definitions (add model-explorer/patient-one/dinosaur/speed-demon, restore toolsmith semantics), max XP 575; persist unlock dates; latest unlock showcase, category filter/roadmap, share buttons.
- SDLC: implement full score formula/range, filter MCP table to relevant servers (or label all + relevance), expand repo scan (`.github/workflows`, `.github/aw`, agents/copilot instructions, git remote, recency/top-20), add recommendations; keep GitHub API out of v1.
- Share: add Export Summary action/command using `getSummaryExport` + write `.md`/`.json` to chosen/Downloads folder with confirmation/toast; add Copy PNG image or document fallback; social intents only via validated HTTPS; improve PNG card branding/language pills/current-streak algorithm.
- Acceptance: quiz scoring persists; 17 achievements match thresholds; SDLC score formula unit-tested; export writes both files and shows paths; invalid destinations rejected.

**S16. Platform/tools/commands/settings**
- Add `Export Summary` command (all-data filter) and GUI command; optional `reload`/`showOutput` equivalents; `compare` slash command intentionally omitted unless harness comparison returns; settings persistence for model selection (or document host default model only).
- Add What's New/release notes/build info only if host supports native contribution; otherwise document omission.
- Ensure tools remain redacted; `credits` enabled with flag true.
- Acceptance: command palette entries register; no errors when host lacks optional services; settings file round-trips budget/settings.

## 5. Suggested implementation order

1. **P0 trust/security** (S2–S4) — prevents wrong rule loading and secret egress.
2. **P1 correctness + navigation** (S5–S8) — progress loading, Timeline model parity, working image gallery, deep links/filters.
3. **P1 measure/improve visual parity** (S9–S14) — Output/Token/Burndown charts, Patterns calendar/weekday, Curiosity interactivity, Rules form/preview/trust, Context Health visuals.
4. **P1 Level Up/platform** (S15–S16) — Learning interaction, Achievements parity, SDLC scans, Summary export, settings/commands.
5. **Polish** — score rings, popovers, tooltips, persistence, copy parity.

Each item must keep: read-only session access, no background network, explicit-action LLM/network, no harness leakage in OpenCode UI, and passing mock GUI e2e + Desktop QA.
