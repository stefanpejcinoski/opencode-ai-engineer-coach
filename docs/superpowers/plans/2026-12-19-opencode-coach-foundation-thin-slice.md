# AI Engineer Coach OpenCode Plugin — Foundation Thin Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the first vertical slice of the OpenCode Desktop plugin: a Rust sidecar parses OpenCode SQLite/legacy storage, answers `sync`/`getStats`/`getWorkspaces`/`getHarnesses` over JSON-RPC, a thin TS OpenCode server plugin proxies those calls through a typed RPC contract, and a native OpenCode Desktop GUI plugin shows the dashboard in a session side-panel tab and a detached window.

**Architecture:** Rust workspace (`coach-model`, `coach-parse`, `coach-sidecar`) owns parsing/analytics; the sidecar is a newline-delimited JSON-RPC 2.0 process over stdio. The TS package `packages/opencode-plugin` exports server (`.`), RPC (`./rpc`), and GUI (`./gui-experimental` → `gui/plugin.toml`) parts. GUI half calls the server RPC via `Server.RpcAsync` and renders native `ui.*` nodes. This is Plan 1 of 5 (design milestone 1); later plans cover full analytics/rules, native page set, tools/LLM/exports, and hardening.

**Tech Stack:** Rust (stable, serde, rusqlite bundled, regex), Node 22 TypeScript (`@opencode/plugin`, `vitest`, `typescript`), OpenCode Desktop plugin contract `1.22`, JSON-RPC 2.0 over stdio.

**Spec:** `docs/superpowers/specs/2026-12-19-opencode-desktop-native-coach-design.md` (behavioral source: `prd/`)

## Global Constraints

- OpenCode Desktop GUI contract `1.22`; GUI plugin id working title `ai-engineer-coach`; capabilities in `gui/plugin.toml` are exactly `["server-rpc", "windows"]`.
- GUI folder may contain only `plugin.toml`, `*.js|jsx|ts|tsx|json|html|css|wgsl`, `icons/**/*.svg`, up to three folders deep; each file < 2 MiB; target ES2021; no native binaries inside `gui/`.
- Rust core must not be loaded inside the GUI; the TS server part spawns the sidecar binary via Node `child_process`. GUI never gets `process`/`network`/`embeds` capabilities.
- OpenCode-only data for v1. Read-only access to OpenCode files/SQLite; no writes to session data; no telemetry.
- Preserve Coach OpenCode semantics: `harness = "OpenCode"`, `location = "terminal"`, `workspaceId = "opencode-<session.id>"`, `workspaceName` = basename of session `directory` (fallback title, slug, `unknown`), sessions require at least one user request, IDs must match `^[\w-]+$`.
- Source discovery bases/order: `$XDG_DATA_HOME/opencode`, `$HOME/.local/share/opencode`, `$HOME/Library/Application Support/opencode`, `$LOCALAPPDATA/opencode`; per base, matching `opencode(?:-[A-Za-z0-9._-]+)?\.db` files win over legacy `storage/`.
- Thin-slice parser scope: text parts, timestamps, model, token totals (`prompt = input + cache.read + cache.write`; cache fields `null` unless a `tokens.cache` object was logged), user/assistant linkage by `parentID` else current user turn. Tool/edit/image extraction, prompt cache/call timelines, filters, caching, and rules are deferred to later plans — keep `toolsUsed`, `editedFiles`, `referencedFiles` empty in this slice.
- Sidecar stdout carries only JSON-RPC messages; logs go to stderr. Errors use JSON-RPC codes `-32601` (unknown method) and `-32602` (invalid params).
- Remote servers (`Server.IsLocal() === false`) show the blocking `remote-unsupported` state and never call RPC.
- Default surface: with a routed session, titlebar/command/slash toggles the session side panel; with no routed session it opens the detached window; a separate command always opens the detached window.
- Existing repo has `prd/` and `docs/`; initialize git before Task 1 commits. Tooling prerequisites (install if missing): Rust stable (`rustc`, `cargo`), Node ≥ 22, npm; OpenCode Desktop build exposing the plugin dev CLI (`opencode-desktop --plugin-dir`, `--plugin-index`, `--plugin-hot` per OpenCode docs) is needed for Task 6's manual step only.

## Review Focus

- **No OpenCode data present:** opening Coach with no sources must yield a ready empty dashboard (`totalSessions: 0`, empty workspaces/harnesses), not a crash or infinite loading — covered in Task 3 and Task 5 tests.
- **Corrupt/unreadable OpenCode files:** one malformed legacy JSON file or a bad DB row must be skipped while other sessions parse, and the sidecar must still answer — covered in Task 2 tests.
- **Repeated load clicks / double sync:** clicking Sync or remounting the view during a load must not start a second overlapping load or overwrite newer state — covered in Task 5 reducer tests and `ensureLoaded` guard.
- **Remote server:** `Server.IsLocal() === false` must render the blocking notice and make zero RPC calls — covered in Task 5 state tests and Task 6 wiring.
- **Missing/crashing sidecar or failed RPC:** server handlers must surface a structured RPC error; GUI must show error state with Retry and recover on success — covered in Task 4 client tests, Task 5 reducer tests, and Task 7 smoke/manual checks.

---

### Task 1: Workspace bootstrap and normalized model

**Files:**
- Create: `.gitignore`, `Cargo.toml`, `crates/coach-model/Cargo.toml`, `crates/coach-model/src/lib.rs`
- Create: `crates/coach-parse/Cargo.toml`, `crates/coach-parse/src/lib.rs` (placeholder module), `crates/coach-sidecar/Cargo.toml`, `crates/coach-sidecar/src/main.rs` (placeholder)

**Interfaces:**
- Consumes: nothing.
- Produces (crate `coach-model`, all `#[serde(rename_all = "camelCase")]`):
  - `Session { session_id: String, workspace_id: String, workspace_name: String, location: String, harness: String, creation_date: Option<i64>, last_message_date: Option<i64>, request_count: usize, requests: Vec<SessionRequest> }`
  - `SessionRequest { request_id: String, timestamp: Option<i64>, message_text: String, response_text: String, is_canceled: bool, agent_name: String, agent_mode: String, model_id: String, tools_used: Vec<String>, edited_files: Vec<String>, referenced_files: Vec<String>, prompt_tokens: Option<u64>, completion_tokens: Option<u64>, cache_read_tokens: Option<u64>, cache_write_tokens: Option<u64> }`
  - `StatsResult { total_sessions: usize, total_workspaces: usize, total_requests: usize }`
  - `WorkspaceInfo { id: String, name: String, recent: Option<bool>, harnesses: Option<Vec<String>> }` (`recent` omitted when `None`; `harnesses` always serialized when `Some`).

- [ ] **Step 1: Verify/install toolchains and initialize git**

Run:
```bash
rustc --version && cargo --version && node --version
```
Expected: cargo/rustc print stable versions; Node prints `v22.x`. If Rust is missing, install rustup stable and re-run. Then run `git init` in the workspace root.

- [ ] **Step 2: Write the failing model serialization test**

Create `crates/coach-model/src/lib.rs` with the four structs above plus a `#[cfg(test)] mod tests`:
```rust
#[test]
fn json_uses_camel_case_and_omits_missing_recent() {
    let s = Session { session_id: "s1".into(), workspace_id: "opencode-s1".into(), workspace_name: "alpha".into(), location: "terminal".into(), harness: "OpenCode".into(), creation_date: Some(1), last_message_date: Some(2), request_count: 0, requests: vec![] };
    let v = serde_json::to_value(&s).unwrap();
    assert_eq!(v["sessionId"], "s1");
    assert_eq!(v["workspaceId"], "opencode-s1");
    assert!(v.get("requests").is_some());
    let w = WorkspaceInfo { id: "alpha".into(), name: "alpha".into(), recent: None, harnesses: Some(vec!["OpenCode".into()]) };
    let wv = serde_json::to_value(&w).unwrap();
    assert_eq!(wv["harnesses"][0], "OpenCode");
    assert!(wv.get("recent").is_none());
}
```
Create root `Cargo.toml` workspace with members `crates/coach-model`, `crates/coach-parse`, `crates/coach-sidecar`, `.gitignore` (`target/`, `node_modules/`, `packages/opencode-plugin/bin/`), and minimal Cargo packages for the two other crates so the workspace builds.

- [ ] **Step 3: Run the test to verify it fails, then implement and pass**

Run:
```bash
cargo test -p coach-model
```
Expected first: compile error because the structs/tests are not complete. Add `serde = { version = "1", features = ["derive"] }` and dev-dep `serde_json = "1"` to `coach-model/Cargo.toml`, implement the final structs, and re-run; expected: `1 passed`.

- [ ] **Step 4: Commit**

```bash
git add .gitignore Cargo.toml crates/coach-model crates/coach-parse crates/coach-sidecar Cargo.lock
git commit -m "chore: bootstrap Rust workspace and Coach model types"
```

---

### Task 2: OpenCode fixtures, Oracle golden, and Rust parser

**Files:**
- Create: `tools/make-fixtures.mjs`, `tools/oracle/generate-golden.ts`
- Create (generated, committed): `fixtures/opencode/opencode.db`, `fixtures/opencode/storage/session/global/ses-b.json`, `fixtures/opencode/storage/message/ses-b/{m-u2.json,m-a2.json}`, `fixtures/opencode/storage/part/{m-u2/p-u2.json,m-a2/p-a2.json}`, `fixtures/golden/thin-slice.json`
- Modify: `crates/coach-parse/Cargo.toml`, `crates/coach-parse/src/lib.rs`
- Create: `crates/coach-parse/src/opencode.rs`, `crates/coach-parse/tests/opencode.rs`

**Interfaces:**
- Consumes: `coach-model` types from Task 1.
- Produces (re-exported from `coach_parse`):
  - `pub enum OpenCodeSource { Sqlite(PathBuf), LegacyStorage(PathBuf) }`
  - `pub struct ParseError(pub String);`
  - `pub fn discover_sources_from(home: &Path, xdg_data_home: Option<&Path>, local_app_data: Option<&Path>) -> Vec<OpenCodeSource>`
  - `pub fn discover_sources() -> Vec<OpenCodeSource>`
  - `pub fn parse_source(source: &OpenCodeSource) -> Result<Vec<Session>, ParseError>`
  - `pub fn parse_all(sources: &[OpenCodeSource]) -> Vec<Session>`
- Fixture expectations:
  - SQLite `fixtures/opencode/opencode.db`: tables `session(id TEXT PRIMARY KEY, project_id TEXT, parent_id TEXT, directory TEXT, title TEXT, slug TEXT, time_created INTEGER, time_updated INTEGER)`, `message(id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT)`, `part(id TEXT PRIMARY KEY, session_id TEXT, message_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT)`.
  - SQLite session `ses-a` (`directory = /work/alpha`, `title = Alpha task`); user message `m-u1` (data `{"role":"user","agent":"build","time":{"created":1767225600000}}`) with text part `Explain the parser`; assistant `m-a1` (data contains `"role":"assistant"`, `"parentID":"m-u1"`, `"agent":"build"`, `"modelID":"claude-sonnet-4"`, `"model":{"providerID":"anthropic","modelID":"claude-sonnet-4"}`, `"tokens":{"input":100,"output":50,"cache":{"read":20,"write":10}}`, `"time":{"created":1767225610000,"completed":1767225620000}`) with text part `Here is the answer`.
  - Legacy session `ses-b` (`directory = /work/beta`, `title = Beta task`, created `1767225700000`, updated `1767225780000`), user `m-u2` created `1767225700000` text part `Legacy prompt`, assistant `m-a2` parentID `m-u2` with `modelID: gpt-5.4-mini`, `tokens: {input: 10, output: 5}` and no cache object, completed `1767225780000`, text part `Legacy answer`.
  - Result: `2` sessions (`opencode-ses-a`/`alpha`, `opencode-ses-b`/`beta`), `2` requests, `harnesses = ["OpenCode"]`; alpha request: timestamp `1767225600000`, `modelId "claude-sonnet-4"`, `promptTokens 130`, `completionTokens 50`, `cacheReadTokens 20`, `cacheWriteTokens 10`, `agentName "build"`, `agentMode "build"`, `creationDate 1767225600000`, `lastMessageDate 1767225620000`; beta request: `promptTokens 10`, `completionTokens 5`, `cacheReadTokens null`, `cacheWriteTokens null`, `creationDate 1767225700000`, `lastMessageDate 1767225780000`, `workspaceName "beta"`.

- [ ] **Step 1: Write and run the fixture generator**

Create `tools/make-fixtures.mjs` (ESM, uses `node:sqlite` `DatabaseSync`, writes both fixture layouts deterministically with the exact rows above). Run:
```bash
node tools/make-fixtures.mjs
```
Expected: files listed above exist (DB plus legacy JSON tree).

- [ ] **Step 2: Generate the golden stats/workspaces/harnesses from the Coach oracle**

Create `tools/oracle/generate-golden.ts` that imports `parseOpenCodeSessions` and `Analyzer` from `process.env.COACH_ORACLE_DIR` (default `/tmp/opencode/ai-engineering-coach`), parses `fixtures/opencode/opencode.db` and `fixtures/opencode/storage`, builds `new Analyzer(sessions)`, and writes `fixtures/golden/thin-slice.json` with keys `stats` (`Analyzer.getStats()`), `workspaces` (`Analyzer.getWorkspaces()`), `harnesses` (`Analyzer.getHarnesses()`). Run:
```bash
COACH_ORACLE_DIR=/tmp/opencode/ai-engineering-coach npx tsx tools/oracle/generate-golden.ts
```
Expected: golden JSON contains `totalSessions: 2`, `totalWorkspaces: 2`, `totalRequests: 2`; two workspaces ordered by recent activity (`beta` before `alpha`), both with `recent: true` and `harnesses: ["OpenCode"]`; `harnesses: ["OpenCode"]`. Commit this golden file; tests must not need the oracle at runtime.

- [ ] **Step 3: Write failing parser tests**

Add deps with `cargo add rusqlite --features bundled -p coach-parse`, `cargo add regex -p coach-parse`, and dev-dep `tempfile`. Create `crates/coach-parse/tests/opencode.rs` with tests:
```rust
#[test]
fn parses_sqlite_fixture() {
    let src = OpenCodeSource::Sqlite(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/opencode/opencode.db"));
    let sessions = parse_source(&src).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-a");
    assert_eq!(s.workspace_id, "opencode-ses-a");
    assert_eq!(s.workspace_name, "alpha");
    assert_eq!(s.harness, "OpenCode");
    assert_eq!(s.request_count, 1);
    let r = &s.requests[0];
    assert_eq!(r.message_text, "Explain the parser");
    assert_eq!(r.response_text, "Here is the answer");
    assert_eq!(r.model_id, "claude-sonnet-4");
    assert_eq!((r.prompt_tokens, r.completion_tokens, r.cache_read_tokens, r.cache_write_tokens), (Some(130), Some(50), Some(20), Some(10)));
    assert_eq!((r.agent_name.as_str(), r.agent_mode.as_str()), ("build", "build"));
}
#[test]
fn parses_legacy_fixture_and_missing_cache_stays_none() {
    let src = OpenCodeSource::LegacyStorage(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/opencode/storage"));
    let sessions = parse_source(&src).unwrap();
    assert_eq!(sessions.len(), 1);
    let r = &sessions[0].requests[0];
    assert_eq!(r.message_text, "Legacy prompt");
    assert_eq!(r.response_text, "Legacy answer");
    assert_eq!((r.prompt_tokens, r.completion_tokens, r.cache_read_tokens, r.cache_write_tokens), (Some(10), Some(5), None, None));
}
#[test]
fn discovers_sqlite_over_legacy_and_skips_corrupt_json() {
    // temp XDG dir with opencode/storage only -> LegacyStorage; then add opencode/opencode.db -> Sqlite only (sorted names).
    // corrupt legacy JSON file is ignored and other session still parses.
}
#[test]
fn empty_directories_produce_no_sources_and_no_sessions() {
    let dir = tempfile::tempdir().unwrap();
    assert!(discover_sources_from(dir.path(), None, None).is_empty());
    assert!(parse_all(&[]).is_empty());
}
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `cargo test -p coach-parse`
Expected: FAIL — missing `OpenCodeSource` / parser functions.

- [ ] **Step 5: Implement the parser**

In `crates/coach-parse/src/opencode.rs`: implement discovery per Global Constraints; SQLite read-only via `Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)`; PRAGMA `table_info(session)` for optional `parent_id`; query sessions/messages/parts grouped in memory; legacy parse reads `session/global/*.json`, `message/<sid>/*.json`, `part/<mid>/*.json` with malformed files skipped; `build_session` implements the fixture expectations and Coach's `assistantMessagesByUser` fallback rule; skip invalid session IDs and sessions with zero user requests. Re-export API from `lib.rs`.

- [ ] **Step 6: Run tests to verify pass and commit**

Run: `cargo test -p coach-parse`
Expected: all tests PASS.
```bash
git add tools fixtures crates/coach-parse
git commit -m "feat(rust): parse OpenCode SQLite and legacy sessions with oracle fixtures"
```

---

### Task 3: Sidecar JSON-RPC binary

**Files:**
- Modify: `crates/coach-sidecar/Cargo.toml`, `crates/coach-sidecar/src/lib.rs` (new), `crates/coach-sidecar/src/rpc.rs` (new), `crates/coach-sidecar/src/main.rs`
- Create: `crates/coach-sidecar/tests/stdio.rs`

**Interfaces:**
- Consumes: `coach-parse` (`discover_sources`, `parse_all`), `coach-model` types.
- Produces (crate `coach_sidecar`):
  - `pub struct ServerState { pub sessions: Vec<Session> }`
  - `pub struct ProgressParams { pub phase: u8, pub pct: u8, pub detail: String }` (serde camelCase)
  - `pub fn stats(sessions: &[Session]) -> StatsResult` (`total_workspaces` = distinct `workspace_name`s)
  - `pub fn workspaces(sessions: &[Session]) -> Vec<WorkspaceInfo>` (Coach ordering: top 5 by most recent request timestamp descending, `recent: Some(true)`, then remaining alphabetically; `id` and `name` = `workspace_name`; `harnesses: Some(sorted distinct harnesses)`)
  - `pub fn harnesses(sessions: &[Session]) -> Vec<String>` (sorted distinct)
  - `pub fn handle_request(state: &mut ServerState, method: &str, params: Option<Value>, notify: &mut dyn FnMut(ProgressParams)) -> Result<Value, RpcError>`
  - Methods (all input `{}` unless noted): `initialize` → `{ protocolVersion: 1, sidecarVersion }`; `sync` → discovers sources, parses, sets state, emits `phase:0,pct:0,detail:"Discovering OpenCode data"` before parse and `phase:5,pct:100,detail:"Ready"` after, returns `{ sessions: number }`; `getStats` → `StatsResult`; `getWorkspaces` → array; `getHarnesses` → string array.
  - Binary `coach-sidecar`: newline-delimited JSON-RPC 2.0 over stdin/stdout; responses `{ "jsonrpc":"2.0", "id":..., "result":... }` or `{ "jsonrpc":"2.0", "id":..., "error":{ "code":..., "message":... } }`; progress notifications `{ "jsonrpc":"2.0", "method":"progress", "params":{...} }`; stderr logs only.

- [ ] **Step 1: Write failing unit + stdio tests**

In `crates/coach-sidecar/tests/stdio.rs`:
```rust
#[test]
fn stdio_round_trip_matches_golden() {
    // spawn env!("CARGO_BIN_EXE_coach-sidecar") with XDG_DATA_HOME=<repo>/fixtures, HOME=<empty tempdir>
    // send {"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}
    // send id 2 "sync", id 3 "getStats", id 4 "getWorkspaces", id 5 "getHarnesses"
    // parse stdout lines; expect a progress notification before the sync response
    // compare result id 3/4/5 to fixtures/golden/thin-slice.json stats/workspaces/harnesses
}
#[test]
fn unknown_method_and_bad_params_return_jsonrpc_errors() {
    // expect error.code -32601 for "nope"; -32602 for params [] on "getStats"
}
#[test]
fn empty_data_returns_zero_stats_without_errors() {
    // XDG_DATA_HOME points at an empty temp dir; sync -> {"sessions":0}, getStats -> all zero, workspaces/harnesses empty arrays
}
```
Unit tests in `rpc.rs` for `stats`, `workspaces` ordering (fixture sessions), and progress emission.

- [ ] **Step 2: Run tests to verify fail**

Run: `cargo test -p coach-sidecar`
Expected: FAIL — binary/lib not implemented.

- [ ] **Step 3: Implement sidecar**

Add dependency on `coach-parse`, `coach-model`, `serde`, `serde_json` (dev-dep `tempfile`). Implement `lib.rs`, `rpc.rs`, and `main.rs` line loop (flush after each line; parse errors answered with `-32700` where an id is available/`null`).

- [ ] **Step 4: Run tests to verify pass and commit**

Run: `cargo test -p coach-sidecar`
Expected: all PASS (including golden match and progress notification).
```bash
git add crates/coach-sidecar
git commit -m "feat(rust): add Coach JSON-RPC sidecar with sync and dashboard queries"
```

---

### Task 4: TypeScript RPC contract and sidecar client

**Files:**
- Create: `packages/opencode-plugin/package.json`, `packages/opencode-plugin/tsconfig.json`, `packages/opencode-plugin/vitest.config.ts`
- Create: `packages/opencode-plugin/src/rpc.ts`, `packages/opencode-plugin/src/sidecar-client.ts`, `packages/opencode-plugin/src/handlers.ts`
- Create: `packages/opencode-plugin/tests/fake-sidecar.mjs`, `packages/opencode-plugin/tests/sidecar-client.test.ts`, `packages/opencode-plugin/tests/handlers.test.ts`

**Interfaces:**
- Consumes: sidecar stdio protocol from Task 3.
- Produces:
  - `src/rpc.ts` exports `CoachRpc = Rpc.define({ id: "ai-engineer-coach", methods: {...}, events: { progress: { schema: {...} } } })` with `initialize`, `sync`, `getStats`, `getWorkspaces`, `getHarnesses` input/output JSON Schemas matching Task 3, and event `progress` schema `{ phase, pct, detail }`.
  - `src/sidecar-client.ts` exports:
    - `resolveSidecarPath(pluginRoot: string, env?: NodeJS.ProcessEnv, platform?: NodeJS.Platform): string` — `env.AICOACH_SIDECAR_BIN` if set, else `<pluginRoot>/bin/coach-sidecar(.exe)`.
    - `class SidecarClient { constructor(opts: { binPath: string; env?: NodeJS.ProcessEnv; requestTimeoutMs?: number }, spawnFn?: typeof spawn); start(): void; request<T>(method: string, params?: unknown): Promise<T>; onNotification(handler: (method: string, params: unknown) => void): void; dispose(): void }` — newline framing, id correlation, timeout rejection, stderr passthrough/console.error, reject pending on exit; notifications forwarded (`progress`).
  - `src/handlers.ts` exports `createHandlers(client: SidecarClient)` returning `{ initialize, sync, getStats, getWorkspaces, getHarnesses }` each calling `client.request(method, {})`; `sync` handler accepts optional progress emitter parameter `onProgress?: (p: { phase: number; pct: number; detail: string }) => void` wired from client notifications while sync is pending (or `handlers.connectProgress(emit)` helper; keep exact: `createHandlers(client, emitProgress?: (p: ProgressParams) => void)` and register `client.onNotification` there).

- [ ] **Step 1: Create package config and install**

Create `package.json` with `"type": "module"`, exports `{ ".": "./src/index.ts", "./rpc": "./src/rpc.ts", "./gui-experimental": "./gui/plugin.toml" }`, dependencies `@opencode/plugin` (latest per OpenCode docs), devDependencies `typescript`, `vitest`. `tsconfig.json` extends/uses strict, target ES2021, moduleResolution Bundler, includes `src`, `gui`, `tests`. Run `npm install` in `packages/opencode-plugin`. (If `@opencode/plugin` is unavailable, record the error and use the documented API declarations from the OpenCode plugin reference; do not silently change the contract.)

- [ ] **Step 2: Write failing tests**

`tests/fake-sidecar.mjs`: a node script reading stdin lines, replying out of order to two `request` calls, emitting a `progress` notification, returning JSON-RPC error for method `"fail"`, and for `"hang"` never replying.
`tests/sidecar-client.test.ts` cases: resolves correlated responses including out-of-order; forwards progress notification; rejects with error on JSON-RPC error; rejects after timeout (`requestTimeoutMs: 200`) with message containing `timeout`; `resolveSidecarPath` env override/win32 `.exe`.
`tests/handlers.test.ts`: fake client object asserts each handler calls the right method and the `sync` handler forwards progress via the emitter.

- [ ] **Step 3: Run tests to verify fail**

Run: `npm test -- --run tests/sidecar-client.test.ts tests/handlers.test.ts`
Expected: FAIL — modules missing.

- [ ] **Step 4: Implement and pass, typecheck**

Implement `rpc.ts`, `sidecar-client.ts`, `handlers.ts`. Run:
```bash
npm test -- --run tests/sidecar-client.test.ts tests/handlers.test.ts
npm run typecheck --if-present
```
Expected: tests PASS; `tsc --noEmit` reports no errors (add `"typecheck": "tsc --noEmit"` script).

- [ ] **Step 5: Commit**

```bash
git add packages/opencode-plugin
git commit -m "feat(ts): add Coach RPC contract, sidecar client, and handlers"
```

---

### Task 5: Native GUI thin slice

**Files:**
- Create: `packages/opencode-plugin/gui/plugin.toml`, `gui/rpc.ts`, `gui/view-model.ts`, `gui/dashboard-view.ts`, `gui/init.ts`
- Create: `packages/opencode-plugin/tests/gui-rpc.test.ts`, `tests/gui-view-model.test.ts`

**Interfaces:**
- Consumes: server plugin RPC id `ai-engineer-coach` methods from Task 4 (`initialize`, `sync`, `getStats`, `getWorkspaces`, `getHarnesses`) through `Server.RpcAsync`.
- Produces:
  - `gui/rpc.ts`: `type ServerLike = { RpcAsync: (rpcId: string, method: string, input?: any) => Promise<{ ok: boolean; json?: any; error?: string }> }`; `rpcClient(server: ServerLike): <T>(method: string, input?: Record<string, unknown>) => Promise<T>` — throws `Error(res.error ?? "Request failed")` when `!res.ok`, returns `res.json as T`.
  - `gui/view-model.ts`:
    - `interface DashboardState { status: "idle" | "loading" | "ready" | "error" | "remote-unsupported"; stats?: { totalSessions: number; totalWorkspaces: number; totalRequests: number }; workspaces?: { id: string; name: string; recent?: boolean; harnesses?: string[] }[]; harnesses?: string[]; error?: string }`
    - `initialDashboardState(isLocal: boolean): DashboardState` (`remote-unsupported` when `!isLocal`, else `idle`)
    - `dashboardReducer(state, event)` with events `{ type: "load" }`, `{ type: "loaded", stats, workspaces, harnesses }`, `{ type: "failed", error }`, `{ type: "retry" }`; `load` only from `idle`/`error` (ignored while `loading`/`ready`/`remote-unsupported`); `retry` only from `error` → `loading`; `failed` → `error`; `loaded` → `ready`; `remote-unsupported` ignores all load/retry/loaded/failed events.
    - `defaultOpenTarget(hasRoutedSession: boolean): "panel" | "window"` (`true` → `"panel"`, `false` → `"window"`)
    - `workspaceRows(workspaces)` → `{ id, name, harnessCount: number, harnesses: string }[]` (harnesses joined `", "`).
  - `gui/dashboard-view.ts`: `renderDashboard(view: View, state: DashboardState, onSync: () => void): UiNode` — native `ui.frame`/`ui.col`/`ui.row`/`ui.text`/`ui.button`/`ui.table`; header `AI Engineer Coach`; loading indicator using `ui.progressBar` indeterminate or `ui.text("Loading…")`; remote-unsupported notice `"AI Engineer Coach analyzes local OpenCode data only."`; error message + `Retry` button; ready state shows 3 stat cards (Sessions, Requests, Workspaces), `Sync` button, and `ui.table` columns `name` ("Workspace") and `harnesses` ("Harnesses"), `rowKey: "id"`.
  - `gui/init.ts`: `export default plugin.defineWindow((ctx) => {...})` using `Server`, `Layout`, `Windows`, `Sessions` services; signal via `ctx.CreateSignal()`; state from `initialDashboardState(Server.IsLocal())`; `ensureLoaded(force = false)` with single-flight guard: if `loading` or (`ready` and not force) return; dispatch `load`/`retry`, `task.spawn` calls `sync` then `Promise.all([getStats, getWorkspaces, getHarnesses])`, dispatch `loaded`/`failed`, fire signal. Registers:
    - `AddPanel({ id: "dashboard", title: "Coach", render: (view, props) => { ensureLoaded(); return renderDashboard(view, state, () => ensureLoaded(true)); } })`
    - `AddWindow({ id: "dashboard-window", title: "AI Engineer Coach", width: 960, height: 700, minWidth: 420, minHeight: 360, render: (view) => { ensureLoaded(); return renderDashboard(view, state, () => ensureLoaded(true)); } })`
    - `AddTitlebarItem({ id: "coach", alwaysInTitlebar: true, show: () => ({ label: "Coach", title: "AI Engineer Coach", busy: state.status === "loading" }), run: () => openDefault() })`
    - `AddCommand({ id: "open", title: "AI Engineer Coach: Open dashboard", slash: { name: "coach" }, run: () => openDefault() })`
    - `AddCommand({ id: "open-window", title: "AI Engineer Coach: Open dashboard window", run: () => Windows.Open("dashboard-window") })`
    - `openDefault()`: if `Sessions.Routed()` then `Layout.TogglePanel("dashboard")`, else `Windows.Open("dashboard-window")`.
    - `plugin.toml`: exact keys from design (`id = "ai-engineer-coach"`, `name = "AI Engineer Coach"`, `version = "0.1.0"`, `contract = "1.22"`, `entry = "init.ts"`, `description`, `capabilities = ["server-rpc", "windows"]`, schema comment).

- [ ] **Step 1: Write failing GUI tests**

`tests/gui-rpc.test.ts`: success returns `json`; `{ok:false,error:"boom"}` rejects with `"boom"`; missing error uses `"Request failed"`.
`tests/gui-view-model.test.ts`: initial local vs remote; full transition chain `idle→loading→ready`; `load` during loading ignored; `failed→retry→loading`; `loaded` after failure clears error; remote ignores load/retry/loaded; `defaultOpenTarget(true/false)`; `workspaceRows` formatting.

- [ ] **Step 2: Run tests to verify fail**

Run: `npm test -- --run tests/gui-rpc.test.ts tests/gui-view-model.test.ts`
Expected: FAIL — GUI modules missing.

- [ ] **Step 3: Implement GUI files**

Write `gui/rpc.ts`, `gui/view-model.ts`, `gui/dashboard-view.ts`, `gui/init.ts`, `gui/plugin.toml` per Interfaces. Keep render callbacks synchronous; wrap dashboard in `view.Memo("coach-dashboard", versionString, () => ...)` with status + serialized stats/workspaces in the version; only call RPC from `task.spawn`; no direct DOM/webview APIs.

- [ ] **Step 4: Run tests and typecheck to verify pass**

Run:
```bash
npm test -- --run tests/gui-rpc.test.ts tests/gui-view-model.test.ts
npm run typecheck
```
Expected: PASS; typecheck clean (if `@opencode/ui`/global `View`/`task` types are missing, add an ambient `src/opencode.d.ts` declaring only the documented types used; do not use `any` in production code).

- [ ] **Step 5: Commit**

```bash
git add packages/opencode-plugin/gui packages/opencode-plugin/tests packages/opencode-plugin/src
git commit -m "feat(gui): add native Coach panel, titlebar item, commands, and window"
```

---

### Task 6: Server plugin wiring and dev build script

**Files:**
- Create: `packages/opencode-plugin/src/index.ts`
- Create: `packages/opencode-plugin/scripts/build-sidecar.mjs`, `scripts/smoke-sidecar.mjs`
- Create: `packages/opencode-plugin/README.md`
- Modify: `packages/opencode-plugin/package.json`

**Interfaces:**
- Consumes: `CoachRpc` (Task 4), `SidecarClient`/`resolveSidecarPath`/`createHandlers` (Task 4), built Rust binary from Task 3.
- Produces:
  - `src/index.ts`: default export `Plugin.define({ id: "ai-engineer-coach", async setup(ctx) { ... } })`; resolves sidecar path via `resolveSidecarPath(pluginRoot, process.env)` where `pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))` (works from `src/` or bundled path; validate on dev load); creates `SidecarClient`; starts it lazily on first RPC; registers `CoachRpc` via `ctx.rpc.register(CoachRpc, handlers)` where handlers come from `createHandlers(client, p => void registration.events.emit("progress", p))` (attach handlers before emit; `initialize` call can also trigger start); returns cleanup function `() => client.dispose()`.
  - `scripts/build-sidecar.mjs`: runs `cargo build --release -p coach-sidecar` from repo root and copies `target/release/coach-sidecar(.exe)` to `packages/opencode-plugin/bin/coach-sidecar(.exe)` (chmod 755 on POSIX); fails loudly if binary missing.
  - `scripts/smoke-sidecar.mjs`: spawns `bin/coach-sidecar`, sets `XDG_DATA_HOME=<repo>/fixtures` and empty `HOME`, sends `initialize`, `sync`, `getStats`, `getWorkspaces`, `getHarnesses`, asserts the stats/workspaces/harnesses equal `fixtures/golden/thin-slice.json`, exits non-zero on mismatch.
  - `package.json` scripts: `"build:sidecar": "node scripts/build-sidecar.mjs"`, `"smoke": "node scripts/smoke-sidecar.mjs"`, `"test": "vitest run"`, `"typecheck": "tsc --noEmit"`.
  - `README.md`: prerequisites (Rust stable, Node ≥22), `npm install`, `npm run build:sidecar`, `npm test`, `npm run smoke`, dev load with `opencode-desktop --plugin-dir packages/opencode-plugin --plugin-hot`, `--plugin-index`, approval/capabilities note (`server-rpc`, `windows`), thin-slice scope/limitations, privacy note.

- [ ] **Step 1: Write build script and smoke test, run to verify they fail before build exists**

Create both scripts and package scripts. Run:
```bash
cd packages/opencode-plugin && npm run smoke
```
Expected: FAIL with missing `bin/coach-sidecar` (before `build:sidecar`).

- [ ] **Step 2: Implement server plugin and build wiring**

Write `src/index.ts` and finish build script. Run:
```bash
cd packages/opencode-plugin
npm run build:sidecar
npm run smoke
npm test
npm run typecheck
```
Expected: sidecar builds; smoke passes against golden; all vitest tests pass; typecheck clean.

- [ ] **Step 3: Manual OpenCode Desktop verification (record result in README or commit message)**

With an OpenCode Desktop build that supports GUI plugins, run:
```bash
opencode-desktop --plugin-dir packages/opencode-plugin --plugin-hot
```
Then run `opencode-desktop --plugin-index` (or the build's documented equivalent) and confirm: plugin `ai-engineer-coach` loads/approves with capabilities `server-rpc`, `windows`; a `Coach` titlebar item appears; palette commands `AI Engineer Coach: Open dashboard` and `AI Engineer Coach: Open dashboard window` and slash `/coach` exist; opening with a session shows the side-panel tab `Coach`; with no session the command opens the detached window; with fixture/real OpenCode data the dashboard shows Sessions/Requests/Workspaces and workspace rows; Stop/disable removes contributions. If the local environment lacks OpenCode Desktop, record the blocked verification and exact command in README; do not claim manual verification.

- [ ] **Step 4: Commit**

```bash
git add packages/opencode-plugin
git commit -m "feat(opencode): wire server plugin, sidecar build, smoke test, and docs"
```

---

## Self-Review Notes (completed during authoring)

- **Spec coverage (milestone 1):** Rust model/parse fence (Tasks 1–2), sidecar JSON-RPC (Task 3), TS contract/client/server wiring (Tasks 4, 6), native panel/window/titlebar/commands + remote gate + loading/error/empty states (Task 5), golden oracle + fixture tooling (Task 2), dev build/smoke/docs (Task 6). Later-plan items (full parser parity, cache, analyzers/rules/DSL, all native pages, tools/LLM/exports, packaging/hardening) are intentionally absent from this plan.
- **Type consistency:** Rust camelCase JSON keys align with TS `StatsResult`/`WorkspaceInfo`/`Session` field names; RPC id `ai-engineer-coach`, method names, event `progress`, and panel/window ids (`dashboard`, `dashboard-window`) are identical in Tasks 3–6; `defaultOpenTarget` matches the wiring in `openDefault()`.
- **Review Focus coverage:** empty data (Task 2 test, Task 3 stdio test), corrupt files (Task 2 test), double load (Task 5 reducer test + single-flight guard), remote server (Task 5 state test + `Server.IsLocal()` wiring), sidecar/RPC failure (Task 4 client tests + Task 5 reducer retry test + Task 6 smoke).
