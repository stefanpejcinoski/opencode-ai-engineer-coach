# Appendix — Testing, QA and Quality Gates

> Verified from the current repository: `packages/opencode-plugin/tests/`, `vitest.config.ts`, `scripts/qa/coach_clickthrough.py`, `docs/qa/interactive-click-through.md`, `.github/workflows/ci.yml`, `tools/make-fixtures.mjs`. Current verified counts: **14 test files / 96 tests** passing (`npm test`, Node 22) and **27 Desktop QA checks** when the automated click-through succeeds.

## 1. Test Strategy and Layers

The project uses two automated layers plus a manual checklist:

| Layer | Command / location | Runner | What it verifies |
|---|---|---|---|
| **Server/core unit + integration** | `packages/opencode-plugin/tests/*.test.ts` | Vitest `node` environment (`include: tests/**/*.test.ts`, `tests/**/*.test.mjs`; no setup files) | `CoachService` over real SQLite fixtures, parser/analytics/rule/DSL/export behavior, RPC wiring, tools/agent/commands, LLM helper, catalog network mocks, rule trust/thresholds, PNG export |
| **GUI mock-host tests** | `tests/gui-*.test.ts` and `tests/gui-*.test.mjs` | Vitest `node` with `@opencode/plugin` mocked (`defineWindow: setup => setup`) and `@opencode/ui` mocked as a proxy returning `{type, args}` nodes | Plugin window contributions, controller loading/caching/races, every page renderer against sparse and rich mock payloads, actions producing expected RPC calls, preferences persistence, host-service adapter, view-model reducer, formatters, native visual helpers |
| **Real Desktop click-through** | `scripts/qa/coach_clickthrough.py` | Python 3 stdlib + Rune JSON-RPC inspect socket against a real OpenCode Desktop background window | Titlebar/window opening, every page/tab, charts/tables text, rule test/explain/sliders/trust/coverage, playground/explorer field lists, catalog discovery, context review/drilldown, learning quiz/resources, SDLC scans, valid PNG export, Sync, absence of harness and third-party brand wording |
| **Manual checklist** | `docs/qa/interactive-click-through.md` | Human in OpenCode Desktop | Side-panel route path, filters, Rule Save/Approve/Reject/Revoke/Install writes, budget save, plugin approval dialog, live chat/tools/commands |

There is no browser E2E, no packaged-host/desktop-runner suite, no visual snapshot diff suite, no lint/spellcheck/knip gate, no coverage configuration, and no JS/TS build step in this repository.

## 2. Unit and Mock-GUI Test Inventory (14 files / 96 tests)

Counts below are `it(...)`/`test(...)` cases per file as of the current tree.

| Test file | Count | Coverage |
|---|---|---|
| `tests/coach-service.test.ts` | 14 | Empty sources and per-source parse-error isolation; sync of legacy SQLite + V2 SQLite fixtures and stats/workspaces; `getDashboardData`/`getOutputData`/`getPatternsData`/`getContextHealth`/`getLevelUpData` shapes and JSON serializability; date/workspace filter validation, harness ignored, `{filter}` envelope, invalid calendar dates; session pagination/search/detail; built-in rules and source lookup; live `testRule` (valid/filtered/invalid/empty); `saveRule` to temp home + in-memory registration + invalid rejection; DSL catalogs, metric list, expression evaluation; Data Explorer field fill/distributions/unknown/harness rejection; analyzer null before sync + summary export Markdown/JSON/filenames/date error; workspace context drilldown + missing workspace error; monthly token budget persistence/validation/applied to burndown; NL rule heuristic compile + empty prompt |
| `tests/extensions.test.ts` | 5 | Mocked model generator produces quiz/resources/rule compile/explain/context review; local fallbacks without model; catalog feeds fetch/neutralization/matching/install into temp home + traversal rejection; personal/project rule and metric trust (pending, approve, durable reject across sync, edited content resurfaces, metric approve/revoke, revoke rule); `updateRuleThreshold`, rule coverage, SDLC repo scan, PNG share export signature/size |
| `tests/gui-format.test.ts` | 12 | Number/percent/trend/score labels and tones, catalog text neutralization, duration, language alias dedupe, truncation, Linux kernel multiple, share summary text, wire filter/date range/filter summary, page cache key/busy/current state helpers |
| `tests/gui-view-model.test.ts` | 16 | Legacy dashboard reducer transitions (idle/loading/ready/error/refresh/retry/failure/empty), busy flag, `defaultOpenTarget` panel vs window, workspace rows |
| `gui-shell-controller.test.ts` (in `tests/`) | 9 | Sync → shell/page load, page switching/cache without re-sync, filter change clears cache and reloads with wire filter, shell error no auto-retry/forced retry, page error no auto-retry/forced refresh, normalization of rules/playground/explorer payloads (array and wrapped forms), `invalidatePage`, capability failure fallback, remote gating no RPC |
| `tests/gui-controller.test.ts` | 3 | Legacy dashboard controller load failure no auto-retry/forced retry, failed refresh remains error until retry, remote gating |
| `tests/gui-pages.test.mjs` | 12 | Sparse payloads render every page without throwing; explicit Retry after page error; populated dashboard/timeline/moments/output/patterns; dashboard workflow suggestion opens Skill Finder with catalog matches; curiosity/anti-patterns and finding collapse; rules filter, NL draft generation, playground reference panels; learning resource URL open; data explorer field select and skill draft copy; context/level tabs; mock-data end-to-end verifies every graph/tab/table against payload values; preferences restore/persist through host adapter; rule trust/threshold/explain, catalog install, context review + drilldown, quiz/resources, share export actions and RPC logs/messages |
| `tests/gui-init.test.mjs` | 6 | Registers panel/window/titlebar/commands with expected IDs/size; remote notice with no RPC/spawn; local load once on render, forced Sync refresh and busy state; page navigation/caching and filter reload; rules test/save actions; playground expression evaluation and share copy |
| `tests/gui-host.test.ts` | 2 | Store preferences persist under key without clobbering other keys; copy/open/dialog/toast mapping and graceful degradation when optional services absent |
| `tests/gui-native-visuals.test.ts` | 3 | `chartScale` K/M/B scaling; clamped `ringShapes` track+arc; bounded `sparklineShapes` for empty/single/multi points |
| `tests/gui-rpc.test.ts` | 4 | `rpcClient` unwraps `{output}` for object and array results; rejects with server error or fallback "Request failed" |
| `tests/index.test.ts` | 3 | Exact 50-handler registration + ready progress event, fixture RPC calls (`initialize`, `sync`, `getStats`, `getWorkspaces`, `getCapabilities`, rules, sessions, explorer fields, summary export), invalid filter/pagination rejection; tool namespace/12 tools, agent update, commands and prompts, LLM capability true; progress emit failure logged without unhandled rejection |
| `tests/llm.test.ts` | 2 | Availability detection when generate/model exist or fail; `generateCoachText` default and `options.model` string resolution, prompt secret redaction, unavailable error |
| `tests/tooling.test.ts` | 5 | Namespace + 12 tool names and input property sets; all fixtures tool outputs parse as JSON, credits coverage, sessions detail, timeline invalid date error; pre-sync no-data message and `redactSecrets` egress; system prompt content/date/12 tools and agent update; slash command defaults/overrides/preserve delivery/files and absent-service no-op |

Total: 14 + 5 + 12 + 16 + 9 + 3 + 12 + 6 + 2 + 3 + 4 + 3 + 2 + 5 = **96**.

### What the tests do not exercise directly

- No dedicated `parser-opencode.test.ts`; parser behavior is covered indirectly via `CoachService` fixtures (legacy SQLite and V2 SQLite). The legacy JSON storage fixture (`fixtures/opencode/storage/`) is **not** loaded by current tests.
- No direct unit tests for `share-card.ts` encoding internals (only PNG signature/length via export), `trust-store.ts` alone, `rule-loader`/metric trust rejected path UI details beyond `extensions.test.ts`, or `extensions.ts` browser-format helpers except via GUI tests.
- No tests for V2 edge cases (tool parts, compaction/synthetic turns, `summary.diffs`, cache rows, child parent attribution, image reference helper), for curiosity detector wiring (none wired), or for parser error paths beyond top-level source failures.
- GUI tests use mocked host/UI modules; they assert node props/data/actions rather than real layout/pixel rendering or native `ui.chart`/`ui.table` behavior.
- No live model or network tests; extensions tests stub `fetch` and inject a fake LLM generator.

## 3. Fixtures (`fixtures/`, generated by `tools/make-fixtures.mjs`)

All fixtures are deterministic synthetic data generated with Node's `node:sqlite` (no real session data):

| Path | Format | Content |
|---|---|---|
| `fixtures/opencode/opencode.db` | Legacy SQLite (`session`, `message`, `part`) | Session `ses-a`, project `proj-a`, directory `/work/alpha`, title `Alpha task`; user `m-u1` text part "Explain the parser"; assistant `m-a1` parent `m-u1`, agent `build`, model metadata, tokens input 100/output 50/cache read 20/write 10, text part "Here is the answer"; times 1767225600000–1767225620000 |
| `fixtures/opencode/storage/` | Legacy JSON storage | `session/global/ses-b.json` directory `/work/beta`, title `Beta task`; messages `m-u2`/`m-a2` (assistant model metadata, tokens input 10/output 5); parts `p-u2` "Legacy prompt", `p-a2` "Legacy answer"; times 1767225700000–1767225780000 |
| `fixtures/opencode-v2/opencode.db` | V2 SQLite (`session_v2`, `session_message`, `session_part`) | Session `ses-v2`, project `proj-v2`, directory `/work/gamma`, title `V2 task`; user `session_message` type `user`, seq 1, data text "V2 prompt" with metadata agent `build`, model `opencode-go/gpt-5.4-mini`; assistant seq 2, model `{id:"gpt-5.4-mini", providerID:"opencode-go"}`, tokens input 10/output 5/reasoning 2/cache read 3/write 1, finish `stop`; `session_part` text "V2 answer"; times 1767225800000–1767225820000 |

Fixture usage: `coach-service.test.ts`, `tooling.test.ts`, `index.test.ts` point `HOME`/`XDG_DATA_HOME` at the repository fixtures or pass explicit source paths; tests that write files use `fs.mkdtempSync` temp homes and restore `HOME` in `finally`. Regenerate with `node tools/make-fixtures.mjs` from repo root.

## 4. Real Desktop Click-Through and Manual Checklist

### 4.1 Automated script (`scripts/qa/coach_clickthrough.py`)

Prerequisites: running local OpenCode Desktop/background service (`~/.config/opencode/service.json` or `~/.local/state/opencode/service.json`), Python 3 stdlib, Linux desktop session with a display and Rune inspect socket support. Run from repository root:

```bash
python3 scripts/qa/coach_clickthrough.py \
  --out /tmp/opencode/coach-qa \
  --size 1400x900 \
  --app /usr/bin/opencode
# flags: --no-snapshots, --keep-home, --allow-llm-errors
```

How it runs:

- Copies current `service.json` into a temporary isolated `XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `XDG_STATE_HOME` / `XDG_CACHE_HOME` so it does not collide with or alter the running instance.
- Launches the Desktop binary with `--plugin-dir packages/opencode-plugin --inspect-background --inspect-socket <socket> --size <size>` (no plugin approval prompt; non-activating background window).
- Connects over Rune JSON-RPC (`find`, `action` click, tree/revision polling) to the Coach window, waits for expected text per page, takes PNG snapshots via Rune, writes artifacts:
  - `report.json` — `{ok, checks[], snapshots[], window keys, startedAt/finishedAt, error?}`
  - `app.log` — Desktop output for the run
  - `01-dashboard.png` through `14-level-*.png` snapshots (dashboard, dashboard→Skill Finder, timeline, moments, output code/tokens/burndown, patterns, curiosity, anti-patterns, rules test, playground, data explorer fields/selected, skill finder, context quality + tabs, level learning/achievements/sdlc/share).
- Base URL/window/titlebar key: clicks `plugin-titlebar-ai-engineer-coach.coach`.

**27 checks performed** (all must pass; one passing run yields `PASS 27 checks`):

| # | Check |
|---|---|
| 1 | Plugin titlebar item appears |
| 2 | Titlebar click opens Coach dashboard window |
| 3 | Dashboard loads real data with no harness filter/table |
| 4 | Dashboard workflow suggestion opens Skill Finder with install matches |
| 5 | Timeline renders without harness column |
| 6 | Coding Moments renders |
| 7 | Output renders without harness breakdown |
| 8 | Output Token Usage tab renders totals, chart, models, and top requests |
| 9 | Output Burndown tab renders chart, budget input, and projection |
| 10 | Patterns renders |
| 11 | Curiosity renders |
| 12 | Anti-patterns renders |
| 13 | Rules list, detail view, and live Test Rule work (read-only on `lazy-prompting`) |
| 14 | Rule explanation flow renders |
| 15 | Rule threshold sliders, trust panel, and coverage heatmap render |
| 16 | Rule playground hides harness from field reference |
| 17 | Data explorer hides harness field and selection has no overlap |
| 18 | Community catalog returns installable matches (or clean empty result if catalog returns none; fetch failures fail) |
| 19 | Context review returns workspace grades and findings (or, with `--allow-llm-errors`, surfaces model error state cleanly) |
| 20 | Context health quality tab renders with no harness section |
| 21 | Context health workspace session drilldown loads real sessions (`ses_*` rows) |
| 22 | Context health tabs render with no harness tables/labels |
| 23 | Learning quiz and resource generation return clickable resource cards |
| 24 | SDLC MCP and repository scan sections render |
| 25 | Share PNG card exports a valid PNG file (exists, PNG signature, >1000 bytes) |
| 26 | Level Up tabs render with no harness labels |
| 27 | Sync completes and dashboard remains rendered |

The script also asserts on visited pages that no harness labels/controls (`filter-harness`, `harness-*` keys) or third-party provider branding wording appear, and that `harness` is absent from Data Explorer/Playground fields; it never clicks Save Rule, Approve/Reject/Revoke, Install, or budget save on the live home.

Headless caveat: Rune's virtual headless mode (`--snap`, `--script`, `--realtime` without a real window) uses a fixture scene and does not attach the local server; the plugin then shows its remote-only notice. `opencode --snap <png> --tree <json> --plugin-dir packages/opencode-plugin` remains useful for static shell tree/pixel inspection only.

### 4.2 Manual checklist (`docs/qa/interactive-click-through.md`)

Not covered automatically because they need routed sessions, live user interaction, or persistent writes:

1. Confirm plugin in **Settings → Extensions → Plugins** is enabled/approved (re-approve if plugin file hash changed).
2. With no session open, click **Coach** in titlebar → detached dashboard window opens.
3. Open a session tab, click **Coach** → Coach tab opens in the session side panel.
4. Command palette **AI Engineer Coach: Open dashboard** / **Open dashboard window**; slash `/coach` in composer.
5. Dashboard stats/practice scores load; **Sync** refreshes; workspace/range filters work; no harness selector/breakdown.
6. Visit all 13 pages: Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health, Level Up.
7. Rules: select rule, edit, **Test Rule**, **Generate from description**, **Explain Rule**, move threshold slider, **Save Rule**; verify saved rule appears in Local Rules & Trust pending; **Approve** and confirm load; check coverage heatmap.
8. Skill Finder: **Find matching catalog items**, then **Install** one; verify file under `~/.config/opencode/{skills,agents,instructions}`.
9. Playground / Data Explorer: `harness` absent from field list.
10. Context Health: switch all four tabs; press **Review Context Files** and confirm grades/findings; click Context Management workspace row and confirm Session Drilldown; no harness tables/columns.
11. Level Up: switch Learning / Achievements / Agentic SDLC / Share; generate quiz + resources; verify MCP/repo scan tables; download PNG card and open file; no harness text.
12. Chat: run `/coach-summary` and `/coach-flow`; verify 12 `coach_*` tools available (no `coach_harnessComparison`).
13. Check `~/.local/share/opencode/log/opencode.log` for plugin errors.

Manual-only specifics from the QA guide: side-panel path, workspace/range filter behavior, Save Rule writes, Approve/Reject and Install clicks, threshold drag persistence and token-budget save (`~/.ai-engineer-coach/settings.json`), plugin approval/re-approval dialog, and live chat agent/commands/tools.

## 5. Coverage Map by Surface

| Surface | Server tests | Mock GUI tests | Desktop QA |
|---|---|---|---|
| Plugin setup / RPC / tools / agent / commands | `index`, `tooling`, `coach-service` | `gui-init`, `gui-rpc` | Tools/agent/commands manual |
| Parser / sync / analyzer bundles | `coach-service`, `tooling`, `index` (SQLite fixtures) | mock payloads only | Dashboard/real data load |
| Dashboard | `coach-service` bundle shapes | `gui-pages` (sparse/populated/e2e values/actions) | checks 1–4, Sync |
| Timeline | `coach-service` JSON serializable | `gui-pages` payload rendering | check 5 |
| Coding Moments | `coach-service` bundle | `gui-pages` sparse/populated | check 6 |
| Output (Code/Token/Burndown) | `coach-service` bundle + budget test | `gui-pages` tabs/chart/budget action | checks 7–9 |
| Patterns / Curiosity | `coach-service` bundle | `gui-pages` populated | checks 10–11 |
| Anti-Patterns | `coach-service` bundle/ap shape | `gui-pages` collapse/populated | check 12 |
| Rules / trust / coverage / thresholds | `coach-service`, `extensions` (trust, threshold, coverage, save) | `gui-pages` trust/threshold/explain actions; `gui-init` test/save | checks 13–15; manual write clicks |
| Rule Playground | `coach-service` DSL catalogs/eval, `extensions` compile | `gui-pages` refs/actions; `gui-init` evaluate | check 16 |
| Data Explorer | `coach-service` fields/distributions | `gui-pages` select field | check 17 |
| Skill Finder / catalog | `extensions` discover/install/traversal | `gui-pages` install action; `gui-init` suggestion opens Skill Finder | check 18; manual Install |
| Context Health (all tabs + review + drilldown) | `coach-service` bundle/drilldown, `extensions` review | `gui-pages` tabs + review/drilldown action | checks 19–22 |
| Level Up (Learning/Achievements/SDLC/Share) | `coach-service` bundle, `extensions` quiz/resources/PNG/SDLC repo | `gui-pages` tabs/quiz/resources/share action; `gui-init` copy | checks 23–27 (SDLC/share inside 24–25) |
| Preferences / host services | — | `gui-host`, `gui-pages`, `gui-init` | manual |
| Formatting / view-model / visuals | — | `gui-format`, `gui-view-model`, `gui-controller`, `gui-native-visuals` | — |
| Catalog text neutralization | `extensions` test | `gui-format` test | QA page wording assertions |

## 6. CI Gates and Commands

`.github/workflows/ci.yml` runs on push to `main`, pull requests and manual dispatch with `contents: read` permissions:

- **`unit`** (ubuntu-latest, Node 22, npm cache on `packages/opencode-plugin/package-lock.json`): `python3 -m py_compile scripts/qa/coach_clickthrough.py` → `npm ci` → `npm run typecheck` → `npm test` (14 files / 96 tests).
- **`e2e-desktop`** (needs `unit`): checks for executable `OPENCODE_DESKTOP`/`opencode-desktop`/`opencode`, `opencode-cli`, `~/.local/state/opencode/service.json`, and `DISPLAY`/`WAYLAND_DISPLAY`; when absent, writes a summary note and skips; when present, runs `python3 scripts/qa/coach_clickthrough.py --out /tmp/opencode/coach-qa` and uploads `coach-desktop-e2e` artifact always if available.

Local developer commands: see `architecture-and-build.md` §8. There are no coverage thresholds, lint rules, spellcheck, knip, lockfile-lint, package-size, or packaged-artifact smoke gates in CI or package scripts.

## 7. Current Test/Quality Gaps and Deferred Checks

- Parser unit coverage is sparse: no direct `parser-opencode` tests; legacy JSON fixture unused; V2 tool parts, compaction/system/subagent turn kinds, parent attribution, cache rows, summary diffs, malformed DB/JSON rows and image references are unverified by automated tests.
- No direct tests for curiosity classification (detector not wired), image gallery previews (metadata-only), or `getSessionDetail` beyond fixture session lookup.
- Share card checked only by PNG signature/size in tests and QA; no pixel/golden comparison.
- Rule trust UI click paths (Approve/Reject/Revoke, Save Rule, Install) are tested at service/action levels with mocks/temp homes and left manual on real Desktop. Threshold updates auto-approve and no per-workspace project opt-in test beyond single approval flow.
- GUI render assertions are structural/prop-based through a `@opencode/ui` proxy; native layout, chart rendering edges (`ui.chart` bar first-series limitation), keyboard focus, and visual screenshots are only exercised by the real Desktop QA script when available.
- CI's Desktop e2e is conditional and skipped on standard runners without OpenCode Desktop binary/display; the automated script does not cover side-panel routed path, filter clicks, Save/Install/Approve/Reject clicks, plugin approval dialog, or live chat/tools/commands (manual checklist).
- No lint/type-style or coverage measurement; large vendored core files are not separately gated. Known remaining feature parity gaps are tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`.
