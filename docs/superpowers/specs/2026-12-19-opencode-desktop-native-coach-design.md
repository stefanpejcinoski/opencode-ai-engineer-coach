# AI Engineer Coach for OpenCode Desktop — Native GUI, OpenCode-First, Rust Core

**Date:** 2026-12-19
**Status:** Draft for approval (design gate; no implementation until approved)
**Behavioral source:** `prd/` in this repository (the reverse-engineered PRD set for `microsoft/AI-Engineering-Coach`, commit `f8117e9`, 2026-12-01)
**Decisions already made by the owner:**
1. UI approach: **Native OpenCode Desktop GUI rebuild** (not embedding the existing webview).
2. First-release data scope: **OpenCode-only** (other harness parsers come later).
3. Backend core: **Rust sidecar from day one**.

---

## 1. Intent and Why

Bring AI Engineer Coach to OpenCode Desktop as a first-class, local-first plugin: the same reports, scores, findings, rules and suggestions for a developer's OpenCode sessions, rendered with OpenCode Desktop's native plugin UI, backed by a portable Rust core that later harness adapters (VS Code, Claude Code, Codex, TUI/CLI) can reuse.

The product must keep Coach's promises: read-only access to session data, all analysis local, zero telemetry, network/LLM calls only on explicit user action, and an editable markdown + DSL rule engine.

## 2. Goals

- **G1 — Parity of analysis:** For OpenCode sessions, reproduce Coach's reports, metric definitions, thresholds, practice scores, findings, recommendations, rules, and empty/error states as specified in `prd/pages/*` and `prd/appendix/analytics-models.md`, `rule-dsl-and-rules.md`, `enum-dictionary.md`.
- **G2 — Native Desktop presence:** Register an OpenCode Desktop plugin that provides a session side-panel tab, a titlebar/command entry point, an optional detached dashboard window, and plugin settings — all using native `ui.*` primitives.
- **G3 — Rust core service:** Parse and analyze OpenCode data in a Rust sidecar that exposes a stable JSON-RPC API; the TS OpenCode plugin is a thin adapter (lifecycle, RPC proxy, tools, LLM bridge, GUI).
- **G4 — OpenCode-only v1:** Read OpenCode's local data (legacy JSON storage and SQLite databases). No other harness parsers in v1, but interfaces keep them pluggable.
- **G5 — Local-only and opt-in AI:** No telemetry; no writes to OpenCode/session files; LLM features use OpenCode's model API only when invoked and are hidden/disabled when no model is available; external catalog/GitHub calls only on explicit action.
- **G6 — Rule extensibility:** Keep the markdown rule/metric format, the DSL semantics, inline `# Tests`, layered rules (built-in/personal/project), and the trust flow (pending → review → approve → reload; edits revoke trust).

## 3. Non-Goals and Anti-Goals

- **Not in v1:** parsers for VS Code, Claude Code, Codex, GitHub Copilot CLI/App, or Xcode; the GitHub App Productivity and Issue Credits pages (they depend on the local GitHub Copilot app SQLite database; mimic Coach's `absent` snapshot: hidden, no page); Burndown/Token Usage UI (Coach's `FF_TOKEN_REPORTING_ENABLED=false` disables them; keep the same disabled behavior/messages); remote OpenCode servers (v1 blocks with a clear native notice, see Constraints); the unused `getSdlcGitHubData` integration (Coach's SDLC page never calls it and it relies on VS Code's GitHub auth provider — SDLC v1 uses local tool/MCP/repo/session analysis only).
- **Not in v1:** cloud sync, team dashboards, accounts, server-hosted telemetry, mobile/web (wasm32) GUI plugin support.
- **Not building:** an embedded webview via `ui.embed` (the owner chose native); a TUI part (can be added later on the same RPC/sidecar contract); a native binary inside the GUI plugin folder (forbidden by the Desktop loader).
- **Anti-goals:** modifying OpenCode core behavior or user session files; silently sending session content to any model/network endpoint; breaking Coach's local-only promise; risky shortcuts that diverge from documented report semantics without recording a deviation.

## 4. Constraints (OpenCode Desktop, V2, plugin contract 1.22)

- Plugin package parts: server (`.` / `./server`), RPC (`./rpc`), GUI (`./gui-experimental` → `plugin.toml`), optional TUI (`./tui`). Server and GUI parts are TypeScript/JavaScript only; **no Rust plugin part exists**.
- GUI plugin API is **experimental** (current target contract `1.22`); plugin declares `contract` in `plugin.toml`. Minor versions are additive within 1.x. Pin/test the target OpenCode Desktop release.
- GUI plugin folder rules: loads only `plugin.toml`, `*.js|jsx|ts|tsx|json|html|css|wgsl`, `icons/**/*.svg` up to three folders deep; **never loads native binaries from the plugin folder**; each file < 2 MiB; target ES2021 (no `#private`, `static {}`). No compile step on desktop (types stripped, JSX lowered).
- GUI capabilities are default-deny and approved by file SHA-256: `process`, `network`, `workspace-write`, `terminal`, `server-write`, `server-rpc`, `servers`, `secrets`, `embeds`, `windows`, `microphone`, `clipboard-read`, `power`, `shaders`. Approval prompts per file hash.
- GUI services relevant here: `Server.RpcAsync` / `OnEvent` / `Connect` state, `Sessions`, `Layout` (`OpenPanel`/`TogglePanel`), `Windows` (`Open`/`Close`), `Commands`, `Store`, `Dialog`, `Popover`, `Toast`, `System` (`CopyText`, `OpenExternal`), `Images` (`FromEncoded`/`FromSvg`), `Workspace` (read/pick), `App.PluginDataDir`, `I18n`, `Theme`.
- GUI contributions: `AddPanel` (**tabs in a session's side region**), `AddWindow` (**auxiliary window**, needs `windows`), `AddTitlebarItem`, `AddCommand` (palette/keybind/slash), `AddMenuItem`, `AddSlot` (19 shell slots), `AddDialog`, `AddPopover`, `AddComposerPill`, `AddSettingsPage`, `AddSetting`, `AddMentionProvider`, etc.
- UI toolkit: `ui.*` nodes (box/row/col/frame, text, button, field, tabs, collapsible, progressBar, slider, table, tree, segmented, badge, icon, markdown, virtualList, chart [line, bar, sparkline], canvas [2D vector], image, surface, native nodes). Sorting, pagination and data-heavy logic are owned by plugin code.
- Server plugin context: OpenCode server client API, transforms (`tool.transform` to add tools, `command.transform`, `agent.transform`), hooks, events, storage, RPC registration (`ctx.rpc.register` with JSON Schema/Standard Schema), `ctx.experimental.generate.*` (text/image/decisions) for model calls without a session.
- Server and sidecar run on the **OpenCode server machine**. v1 supports a **local server only**: when `Server.IsLocal()` is false the GUI shows a native blocking/notice state ("AI Engineer Coach analyzes local OpenCode data only") and does not call the sidecar or display session data. Remote-server analysis is deferred.
- Rust sidecar constraints: must be spawned by the TS server plugin (Node `child_process`; built via platform npm packages). Sidecar runs on the server host with local filesystem access. No network access needed by the core; it must open SQLite read-only and never write session data.

## 5. Approaches Considered

### 5.1 UI approach
1. **Embed existing webview (not chosen):** host the Preact/Chart.js dashboard via `ui.embed` + loopback host. Fastest parity, least code, but not native and inherits the experimental embed surface.
2. **Native GUI rebuild (chosen):** implement all pages with `ui.*` widgets/charts in the GUI window half. Best integrated look/feel and native panel/window behavior; higher UI effort; chart gaps (doughnut/radar/treemap/heatmap/Gantt) require `ui.canvas` or table/bar equivalents.
3. **Hybrid (not chosen for v1):** embed heavy reports, native shell/pills later. Rejected because the owner wants native.

### 5.2 Backend language/distribution
1. **TypeScript port (not chosen):** fastest reuse, but owner chose Rust.
2. **Rust sidecar over JSON-RPC (chosen):** a standalone Rust binary spawned by the TS server plugin; transport newline-delimited JSON-RPC 2.0 over stdio. Reusable by future host adapters and the CLI/TUI; isolates parsing/analytics from the OpenCode server process; cross-platform binary packages.
3. **Rust→WASM / napi-rs (rejected):** portable WASM or Node-AIB addon; WASM complicates FS/SQLite/threads and performance; napi ties the core to Node ABIs and hinders reuse. Sidecar has the cleanest boundary.

### 5.3 Data scope
- **OpenCode-only (chosen):** port `parser-opencode` behavior (legacy JSON and SQLite sources) and the analyzers/rules needed for parity on OpenCode data.
- All harnesses from day one (deferred): the normalized `Session`/`SessionRequest` model and parser registry stay extensible so other parsers can be added without changing the RPC or GUI.

## 6. Architecture

```
OpenCode Desktop (window)
  └─ GUI plugin half (TS/TSX, contract 1.22)
       ├─ AddPanel "coach" (session side-region tab), AddWindow "coach-dashboard" (detached)
       ├─ AddTitlebarItem + AddCommand (+ slash) to open/toggle
       ├─ native pages (ui.*), filters, dialogs, settings
       └─ Server.RpcAsync('ai-engineer-coach', method, params) + event subscription
                 │  typed RPC contract (./rpc)
OpenCode Server
  └─ Server plugin part (TS)
       ├─ ctx.rpc.register: validates inputs, proxies to sidecar, emits progress events
       ├─ Lifecycle: locate/spawn/health-check/cancel/restart Rust sidecar
       ├─ ctx.tool.transform: 13 Coach tools (coach_summary, ...); ctx.agent/command for "coach" chat
       ├─ LLM bridge: ctx.experimental.generate.text with Coach prompts (explicit actions)
       ├─ Rule trust: Store + Dialog + SHA-256 hashes; personal/project rules directories
       └─ Optional network features (catalog fetch, GitHub API) on explicit action
                 │  newline-delimited JSON-RPC 2.0 over stdio (stdin/stdout)
Rust sidecar: ai-engineer-coach-core (single binary)
  ├─ coach-model: normalized Session/SessionRequest/analysis types (serde)
  ├─ coach-parse: OpenCode source discovery + legacy JSON + SQLite (rusqlite, read-only) + edit LOC + call/token/image extraction
  ├─ coach-analytics: analyzers/formulas/thresholds from analytics-models.md
  ├─ coach-rules: markdown frontmatter + DSL lexer/parser/interpreter + safe regex + metrics + 45 built-in rules + inline tests
  ├─ coach-export: Markdown/JSON summary, share-card SVG/PNG
  └─ coach-sidecar: JSON-RPC server, progress/cancel, cache read/write (atomic)
```

### 6.1 Data flow
1. Plugin activates (GUI window opened / server plugin loaded). Sidecar path is resolved from platform npm package; binary is spawned lazily on first data request.
2. `sync`/`prepare` request discovers OpenCode data sources: `$XDG_DATA_HOME/opencode`, `~/.local/share/opencode`, `~/Library/Application Support/opencode`, `$LOCALAPPDATA/opencode`; `opencode*.db` SQLite databases (`session`, `message`, `part` tables, with older-schema tolerance such as optional `session.parent_id`) else legacy `storage/{session/global,message,part}` JSON (exact semantics from `src/core/parser-opencode.ts`, PRD `data-sources-and-parsers.md`).
3. Sidecar parses into the Coach normalized `Session`/`SessionRequest` model (filters, workspace, token/cache/compaction/call timeline fields, edit LOC, images, human turns), writes a compact cache atomically into the plugin-scoped data dir (TS passes `cacheDir`; default under OpenCode's data/plugin-data directory). Cache invalidates by fingerprint (source path/size/mtime + schema version) and by explicit reload.
4. **Workspace semantics (parity decision):** preserve Coach's OpenCode parser behavior exactly — each session carries `workspaceId = opencode-<session.id>` and `workspaceName` = basename of its `directory` (falling back to title, slug, then `unknown`); workspace filters and breakdowns match by `workspaceId` **or** `workspaceName`, and the workspace picker groups by `workspaceName` (as Coach's dashboard does). The "Current workspace" filter maps `PanelProps.directory` basename to a matching `workspaceName`; if none matches, it falls back to All. Do not invent directory-grouped workspace IDs in v1 (it would change the normalized model, cache, per-workspace reports, Context Health roots, SDLC scans and parity oracle).
5. Sidecar runs analyzers/rules and answers report queries by method name mirroring Coach's RPC map (`getWorkspaces`, `getHarnesses`, `getDailyActivity`, `getCodeProduction`, `getPatterns`→`getAntiPatterns`, `getTimelineData`, `getCuriosity`, `getConfigHealth`, `getContextManagement`, `getPromptCache`, `getTokenTypes`, `getRuleEditor`, `getRuleSource`, `saveRule`, `testRuleLive`, `getRuleCoverage`, `getDataExplorerFields`, `getDataExplorer`, `getImageGallery`, `getSessionImages`, `getFlowState`, `getWorkflowOptimization`, etc.) plus `sync`/progress notifications. Method/field shapes follow `prd/appendix/api-inventory.md`; trim to what the native UI needs only where explicitly documented as a deviation.
6. Progress is streamed as plugin RPC/event messages (phases 0–5, percent, detail, workspace plan/done, telemetry where useful) and surfaced in the native loading view.
7. GUI keeps only view state (selected page, filters, open dialogs, expanded groups) via local state + `Store`; data comes from RPC/RPC events. The panel's default "Current workspace" resolves from `PanelProps.directory` to a matching `workspaceName`; the detached window defaults to All. Each surface keeps its own filter/view state in v1 (no cross-window filter sync).

### 6.2 Rust core details
- **Workspace layout:** Cargo workspace (`crates/coach-model`, `coach-parse`, `coach-analytics`, `coach-rules`, `coach-export`, `coach-sidecar`) with strict clippy and unit tests.
- **Dependencies:** `serde`/`serde_json`; `rusqlite` (bundled SQLite, read-only); `regex`/`fancy-regex` as needed by rule patterns (JS-regex compatibility tested); `chrono`/`time` for local-day/ISO-week logic; `rayon` for parallel parsing; `sha2`; `tiny-skia`/`resvg` for share-card rasterization. No network dependency in the core crate set.
- **Rule DSL port:** tokenizer/parser/interpreter matching Coach's `core/dsl` + `metric-engine` + rule parser semantics (scan/match/aggregate/check/examples/emitTotal/extra, patterns, thresholds, templating/truncate). Built-in 45 rules and 10 metric markdown files are embedded from the same files (`include_str!`) or copied with their MIT notice. Rule scoping includes `requests`/`sessions`/`both`, `humanTurn`, harness gating (`requiresIdeContext` skipped for non-IDE harnesses as Coach does).
- **Parity oracle and tests:** the existing TypeScript Coach implementation is the oracle. Generate golden fixtures (synthetic sessions/requests using the Coach test factories + fixture logs) and compare every analyzer/RPC output field-by-field; port inline `# Tests` and add Rust integration tests for all 45 rules plus all analyzers. Where JS semantics cannot match exactly (e.g., regex corner cases, number formatting, `compromise` question detection for Curiosity), record an explicit deviation list and keep it in the parity report; question detection uses golden fixtures from `compromise` and documented fallback heuristics.
- **Rule trust:** sidecar enumerates built-in/personal (`~/.ai-engineer-coach/rules|metrics`) /project (`<workspace>/.ai-engineer-coach/rules|metrics`) files and returns pending files with SHA-256. The TS adapter stores approvals in plugin `Store` keyed by canonical path + hash and shows a native review dialog; approving reloads; editing a file invalidates approval. Because OpenCode has no Workspace Trust: **personal rules** use per-file TOFU approval only; **project rules** require an explicit per-workspace opt-in (recorded in plugin `Store`, with its own native consent dialog) **plus** per-file approval; opening a directory never implies trust. `saveRule` writes only into the allowed rules directories after parse validation; not auto-approved for future loads (same as Coach).
- **Exports:** summary Markdown + JSON text generated by the sidecar (same sections as Coach; autonomy section counts only, no prompt text). Share card rendered as SVG and PNG by the sidecar; file writes go to a user-selected directory (dialog) or Downloads, with confirmation; clipboard image write is attempted via OS clipboard support if available, else fallback to PNG download + text clipboard (recorded deviation). Skill Finder **Install** is kept for parity: it writes only under `~/.agents/skills/` or `~/.agents/agents/` after an explicit per-install confirmation showing the target path, and those two directories are added to the allowed-write list (only for this action).
- **IPC protocol:** JSON-RPC 2.0 over stdio; methods + notifications (`progress`, `log`), cancellation via JSON-RPC `notifications/cancelled` or request-id abort; protocol version handshake; errors mapped to `{error}` responses; bounded payloads; progress throttled. Sidecar stdout is strictly protocol (logs to stderr).

### 6.3 TS OpenCode plugin parts
- **Package exports:** `"."` server plugin (`Plugin.define({ id: "ai-engineer-coach", setup(ctx) })`), `"./rpc"` typed RPC contract (`Rpc.define` with schemas matching the sidecar/RPC surface), `"./gui-experimental"` → `"gui/plugin.toml"`. Optional `"./tui"` later.
- **`plugin.toml`:** **working identity** id `ai-engineer-coach`, name "AI Engineer Coach", version, `contract = "1.22"`, `entry = "init.ts"`, `capabilities = ["server-rpc", "windows"]` (plus additions only if proven necessary; avoid `process`, `network`, `embeds` in GUI). `[[stores]]` for GUI preferences (view state, dismissed tips, filters) where needed. Naming/package publishing is a working title: Store keys, cache dirs, RPC namespace and `opencode plugin add` instructions derive from the plugin id, so finalize the public name, npm name and Share/repository URL before the first publish; the Share card links to this project's repository, not Microsoft's.
- **Surface defaults:** the titlebar pill, palette command and `/coach` slash command open (or toggle) the **session side panel** by default; a separate command/menu item "Open dashboard window" opens the detached `AddWindow` dashboard. With no routed session, the default command opens the detached window. Panel and detached window can coexist and read the same server RPC data; each owns its view/filter state in v1. Small/mobile windows use `PanelSpec.mobile` (switcher tab or More drawer row).
- **Server lifecycle:** resolve bundled sidecar binary from platform optional dependency; spawn on demand; handle crash/restart with backoff; terminate on plugin dispose; expose `getCapabilities` (llm availability, host info, sidecar version).
- **RPC contract:** mirrors Coach's client-facing methods used by the native UI and tools, with validated params (date filters validated as real calendar dates, page/pageSize limits, safe paths). Sidecar responses may be cached per session/filter as Coach does. Register RPC via `ctx.rpc.register`; GUI calls via `Server.RpcAsync('ai-engineer-coach', method, params)`.
- **Tools/chat/commands:** register a `coach` tool namespace via `ctx.tool.transform` with the 13 Coach query tools (names mapped to `coach_summary`, `coach_activity`, `coach_credits`, `coach_codeProduction`, `coach_flow`, `coach_patterns`, `coach_insights`, `coach_wellbeing`, `coach_workflows`, `coach_harnessComparison`, `coach_sessions`, `coach_contextHealth`, `coach_timeline`; same input schemas, redacted/masked outputs, credits flag-off notice). Add a `coach` agent via `ctx.agent.transform` using Coach's persona/tool heuristics prompt; add commands (`coach-summary`, `coach-improve`, `coach-compare`, `coach-flow` or a single parameterized command) via `ctx.command.transform` to mirror `@aicoach` slash behavior. Tool results are scrubbed through the sidecar/redaction layer.
- **LLM features:** server-side helper calls `ctx.experimental.generate.text` for rule AI generation, "Why?" explanations, Skill Finder triage (custom skill classification + catalog matching), Learning Center quiz/code-comparison/did-you-know/resources, and Context Health context-file review — prompts ported verbatim from Coach (`panel-llm.ts`/`panel-request-service.ts`), JSON validation/retry behavior preserved. **Model selection:** optional plugin setting `aiEngineerCoach.model` (`{providerID, modelID}`); when unset, use OpenCode's default/current model (`ctx.model.default()` or the session's selected model). AI action prompts show which model will be used; per-action model override is deferred. Availability is checked and pushed to GUI as capability state; when unavailable, hide/disable AI controls with the native equivalent of Coach's LLM-unavailable messaging. All actions are explicit; no session content is sent without user action.
- **Network features:** Skill Finder catalog feeds/raw downloads and SDLC GitHub API calls stay in TS server plugin (optional, explicit, with same auth flow); in v1 these work only if reachable and are surfaced as errors/empty states otherwise.
- **Native GUI mapping:** every PRD page maps to a native view under the `coach` panel/window. Heavy custom visuals use `ui.canvas` or tables:
  - Shell/loading/navigation/filters (PRD 20): native loading view with phase/progress and cancellable sync, section nav (Observe/Measure/Improve/Level Up), workspace/date/harness filters, empty/error states.
  - Observe: Dashboard (01), Timeline (02; canvas lanes + virtualized day/family list + detail popover/table), Coding Moments (03; `ui.image` grid with lazy loads via sidecar byte RPC and `Images.FromEncoded`, limits preserved).
  - Measure: Output (04), Patterns (06; heatmap via canvas or grid, project tables), Curiosity (07). Burndown (05) hidden per flag.
  - Improve: Anti-Patterns (10), Rule Editor (11; form fields + `ui.field` source editor, live test sliders, AI Generate gated), Rule Playground (12), Data Explorer (13), Skill Finder (14), Context Health (15; four sub-tabs, native charts/tables, composition and session timeline on canvas, context review gated).
  - Level Up: Learning Center (16), Achievements (17), Agentic SDLC (18), Share (19) — native quizzes/cards/progress, share card preview via sidecar-rendered image, download/clipboard/export actions.
  - Chat/tools (21–22) map to OpenCode agent/tools/commands; commands/settings (23) map to `AddCommand`/`AddSettingsPage`; Canvas host (24) is replaced by the OpenCode plugin host; Summary export (25) via sidecar + native folder picker.
  - GitHub App pages (08–09) absent; Token Usage/Burndown disabled; `data-explorer`/`rule-playground` gain real navigation entries in the native app (source Coach had routed-but-unlinked pages; note as intentional improvement).
- **State/persistence:** GUI preferences via `Store`; rule approvals via server plugin `Store`; cache only in plugin data dir; no writes to session files or outside user-chosen export paths/rules dirs.

## 7. Security, Privacy, and Trust

- Read-only OpenCode session files/DBs (SQLite read-only) and read-only access to rule markdown; writes limited to: plugin cache/data dir, personal/project rules dirs on explicit save, export targets chosen by the user, `~/.agents/skills/` and `~/.agents/agents/` on explicit per-install confirmation, plugin stores.
- No telemetry. No network calls from GUI plugin half (capabilities exclude `network`); network only in server plugin for explicit Skill Finder/SDLC actions; LLM only via explicit user actions and OpenCode's model API.
- Path safety: validate paths for rule writes/exports; reject writes outside allowed directories; read-local-files rules preserved for images/attachments (local regular files only, max 4 images/turn, 10 MB/image, no SVG rendering, no remote fetch).
- Secret scrubbing/redaction from Coach preserved for timeline text and LM tool output; model tool results go through the same redaction at egress.
- Capability approval: GUI plugin declares minimal capabilities; document requested capabilities in plugin README. Sidecar is spawned by trusted server plugin code from an installed npm package; verify binary provenance/hash and avoid PATH hijacking (resolve from own package directory).
- Licensing: MIT attribution for Coach code/rules; do not use Microsoft marks in a way that implies official sponsorship; product name should follow trademark guidelines or use a clearly community name.

## 8. Packaging, Build, and Distribution

- Repo: new project (alongside `prd/`) with Rust workspace + `packages/opencode-plugin/` TS package.
- Build: `cargo build --release` for targets (`x86_64-unknown-linux-gnu`, `aarch64-unknown-linux-gnu`, `aarch64-apple-darwin`, `x86_64-apple-darwin`, `x86_64-pc-windows-msvc`); publish per-platform binary packages as `optionalDependencies` of the plugin package (pattern like esbuild). GUI TS/TSX loaded directly by Desktop; keep files ES2021 and <2 MiB; no native binaries inside `gui/`.
- Install: `opencode plugin add <package>` / `plugins` in `opencode.json(c)`; Desktop approval prompt lists source/capabilities. Dev loop: `opencode-desktop --plugin-dir packages/opencode-plugin --plugin-hot` and `--plugin-index`.
- CI: cargo fmt/clippy/test, TS typecheck/lint, golden parity suite, cross-build binaries, package smoke test; manual/e2e checklist against OpenCode Desktop target version. (OpenCode docs do not document a GUI plugin test harness; verify harness availability or script manual checks.)

## 9. Milestones (phased)

1. **Scaffold + contract harness (thin slice):** Rust model/parse fence for OpenCode SQLite/legacy JSON; JSON-RPC sidecar skeleton; TS plugin package with server/RPC/GUI skeleton; panel + titlebar + detached window; sidecar spawn/packaging across dev platform; `sync` + `getStats`/`getWorkspaces` end-to-end; golden fixture tooling from the TS oracle.
2. **Core reports (P0):** full OpenCode parser parity, cache, all core analyzers + 4 scored practice groups + native context findings, 45 rules/DSL, Dashboard, Output, Patterns, Anti-Patterns, Timeline, loading/progress/filters.
3. **Coaching depth (P1):** Context Health (all four tabs), Curiosity, Rule Editor/Playground/Data Explorer, Coding Moments, Skill Finder (LLM), summary export/Share.
4. **Level Up + agentic surface (P2):** Learning Center, Achievements, Agentic SDLC, Share polish; 13 OpenCode tools, `coach` agent, slash commands; LLM capability gating; settings page.
5. **Hardening:** cross-platform packaging/notarization/signing, parity deviation report closed, performance/memory checks, privacy/security audit, docs, target Desktop version compatibility matrix.

## 10. Risks and Open Items (builder to verify)

- **Experimental GUI API:** contract 1.22 may change; pin target version, test on the owner's installed OpenCode Desktop build, guard unsupported optional API features.
- **Sidecar distribution:** confirm npm `optionalDependencies` binary delivery and spawning from an OpenCode server plugin; Linux glibc/musl coverage; plugin approval/hashes only cover GUI files; sandbox/antivirus concerns.
- **Native chart/export limits:** `ui.chart` lacks doughnut/pie/radar/treemap; `ui.canvas` shape/size limits (2,048 shapes, 32 KiB path string) affect Timeline/heatmap rendering; share-card PNG/copy-image relies on sidecar SVG/PNG + OS clipboard; verify clipboard image support and file-save UX.
- **OpenCode V2 data schema:** confirm V2 local storage/DB layout against the current installed build (the ported parser covers legacy JSON and SQLite `session`/`message`/`part`; newer OpenCode builds may use a different schema or storage location).
- **Rule DSL/NLP parity:** JS regex semantics, template/number formatting, and `compromise` question detection must match golden fixtures; explicitly budget parity work and record any accepted deviations.
- **LLM access (verify during build):** `ctx.experimental.generate.text` availability, model selection and credential handling; verify feature gating and user consent. If unavailable, AI-only surfaces hide (as in Coach's canvas mode).
- **Panel placement:** `AddPanel` is a session side-region tab, not an app-level tab; the detached dashboard uses `AddWindow` (`windows` capability). Verify small-window behavior (`PanelSpec.mobile`) in the target build.
- **Share/copy/export:** verify OS clipboard image support; folder picker/path write behavior; accessibility equivalents for charts/tables (`App.Announce`, labels).

## 11. What Is Left to the Builder

- Detailed native view layouts, component breakdown and TS view-model structure per PRD page (follow each `prd/pages/*.md` layout/fields/interactions/edge cases).
- Exact Rust module/API design, serde schemas, JSON-RPC method catalog and cache format; golden-fixture generator details.
- Concrete rule DSL port test plan and deviation log; parser edge-case test matrix derived from `parser-opencode.test.ts` and PRD data-source appendix.
- Packaging/CI details (target matrix, binary naming, npm publish config, smoke tests) and the user-facing install/readme/privacy notes.
- Implementation task breakdown and estimates (next step after design approval: writing plan).

## 12. Builder-Review Calls (owner can override)

Resolved from the independent builder check; these are my calls, recorded so they can be checked while reading:

1. **Workspace model:** preserve Coach's OpenCode parser semantics (`workspaceId = opencode-<session.id>`, `workspaceName` = directory basename; filter matches id or name; picker groups by name) instead of introducing directory-grouped workspace IDs. Current-workspace default maps `PanelProps.directory` basename to `workspaceName`, else All.
2. **Skill Finder Install:** kept; allowed only under `~/.agents/skills` and `~/.agents/agents` with explicit per-install path confirmation.
3. **Project rule trust:** personal rules use per-file TOFU approval; project rules require per-workspace opt-in plus per-file approval; no implicit trust from opening a folder.
4. **SDLC GitHub API:** excluded from v1 (unused by Coach's UI and depended on VS Code auth); SDLC stays local tool/MCP/repo/session analysis.
5. **Remote server:** v1 blocks remote servers with a clear native notice; no sidecar call or data display.
6. **Surface behavior:** titlebar/command/slash opens or toggles the session side panel by default; separate command opens the detached dashboard window; with no session, default opens the detached window; each surface owns its filter/view state in v1.
7. **Naming:** working title/id `ai-engineer-coach` / "AI Engineer Coach"; finalize public name, npm package name and repository/share URL before first publish (all persisted keys/paths/RPC namespace derive from the plugin id).
8. **AI model:** optional `aiEngineerCoach.model` setting; otherwise OpenCode default/current model; the model is shown on AI actions; no per-action override in v1.
