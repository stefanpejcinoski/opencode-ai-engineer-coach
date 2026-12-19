# Appendix — Data Sources, Parsers, Cache, Workers and Privacy

> Source of truth: code under `/tmp/opencode/ai-engineering-coach/src/core/` (unless noted). Docs (`docs/content/getting-started/supported-tools.md`, `README.md`, `README.extension.md`) were cross-checked; where docs and code differ, code is documented here and the discrepancy is noted.

## 1. Scope and Read-Only / Privacy Invariants

- **Read-only**: no parser, cache routine or image loader writes to a session log directory. Discovered paths are validated by `assertTrustedPath()` before reads (`src/core/parser-shared.ts:24-41`). The only writes are under the cache dir (`~/.copilot-analytics-cache`), `~/.agents/{skills,agents}`, rule files, and user-chosen export folders (see `api-inventory.md`).
- **No telemetry / no network in core analysis**: `AGENTS.md` ("No telemetry, no network calls in core analysis paths"). Network is limited to explicit user-invoked features (catalog fetch, GitHub API in SDLC view, LM tools) — see `api-inventory.md`.
- **Trusted roots** (`getTrustedRoots()`, `parser-shared.ts:43-80`): `$HOME`/`%USERPROFILE%`, VS Code user dirs (`~/Library/Application Support/Code[ - Insiders]` on macOS, `%APPDATA%/Code[ - Insiders]` on Windows, `~/.config/Code[ - Insiders]` on Linux), `$XDG_DATA_HOME`, `$LOCALAPPDATA`, `~/.copilot`, `~/.claude`, `~/.codex`, `~/.local/share/opencode`, `~/.config/github-copilot`, `os.tmpdir()`. `assertTrustedPath` rejects `..` segments and paths outside these roots (plus explicitly passed workspace roots for image files).
- **Hermetic-home**: tests point `HOME`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `XDG_*`, `COPILOT_HOME`, `GH_CONFIG_DIR` to a temp dir; per-user paths are resolved at call time, not module load (`AGENTS.md:76-79`, `src/test/hermetic-home.ts`).

## 2. Harness Registry (display names and identity)

All harnesses are represented by the `Session.harness` string. There is no enum; values are literal strings.

| `Session.harness` | Parser | Notes / display aliases |
|---|---|---|
| `Local Agent` | `parser-vscode.ts` | VS Code (stable) workspaceStorage; docs call it "Local Agent (VS Code)" in places |
| `Local Agent (Insiders)` | `parser-vscode.ts` | `harnessFromPath`: path includes `Code - Insiders` |
| `Local Agent (Server)` | `parser-vscode.ts` | `.vscode-server` in path (checked after `.vscode-server-insiders`) |
| `Local Agent (Server Insiders)` | `parser-vscode.ts` | `.vscode-server-insiders` in path |
| `GitHub Copilot CLI` | `parser-vscode.ts` + `parser-vscode-cli.ts` | default for `~/.copilot/session-state|history-session-state` unless workspace.yaml `client_name` says otherwise |
| `GitHub Copilot App` | `parser-vscode-cli.ts` | same event-log parser; `harnessName()` returns App when `state.isApp` (older CLI builds without `remoteSteerable`; `workspace.yaml` `client_name: github/cli` overrides to CLI) |
| `Xcode` | `parser-xcode.ts` | Docs call "GitHub Copilot for Xcode"/"Xcode Copilot Chat"; code stores `Xcode` |
| `Claude` | `parser-claude.ts` | Docs call "Claude" (Claude Code CLI/Desktop). `harnessForLauncher()` always returns `Claude` for both interactive and programmatic. External collector name is `Claude Code` (`EXTERNAL_HARNESS_NAMES`) but session harness is `Claude` |
| `Codex` | `parser-codex.ts` | External collector name `Codex CLI`; session harness `Codex` |
| `OpenCode` | `parser-opencode.ts` | External collector name `OpenCode`; session harness `OpenCode` |

`EXTERNAL_HARNESS_NAMES = ['Claude Code', 'Codex CLI', 'OpenCode']` (parser collection order) and `EXTERNAL_HARNESS_SET = {'Claude','Codex','OpenCode'}` are in `src/core/parser-harnesses.ts:31,131-135`. `Xcode` is partitioned out by path (`.config/github-copilot/xcode`) (`parser.ts:123-131`).

## 3. Per-Harness Data Sources

### 3.1 VS Code chat sessions ("Local Agent", Insiders, Server, Server Insiders)

- **Locations** (`findVsCodeDirs`, `parser-vscode.ts:30-64`):
  - macOS: `~/Library/Application Support/{Code, Code - Insiders}/User/workspaceStorage`
  - Windows: `%APPDATA%/{Code, Code - Insiders}/User/workspaceStorage`
  - Linux: `~/.config/{Code, Code - Insiders}/User/workspaceStorage`
  - Remote (non-Windows): `~/.vscode-server/data/User/workspaceStorage`, `~/.vscode-server-insiders/data/User/workspaceStorage`
  - Copilot CLI/App: `~/.copilot/session-state`, `~/.copilot/history-session-state` (only if exists)
  - Each subdirectory of workspaceStorage is one workspace entry (`wsId` = folder name).
- **Files per workspace** (`processWorkspaceEntry`/`Async`, `parser-vscode.ts:272-470`):
  - `workspace.json` (or `workspace.yaml` for CLI): workspace name and folder path (`parser-vscode-files.ts:482-540`).
  - `chatSessions/*.json` and `chatSessions/*.jsonl` — each file is a session. `.jsonl` is VS Code state-patch log reconstructed by `reconstructFromJsonl()` (`parser-vscode-files.ts:399+`); `.json` is parsed after `stripImageData()` (removes byte-array image payloads to bound memory).
  - `chatEditingSessions/<id>/state.json` — edit timeline + `initialFileContents` referencing `contents/<hash>` blobs; yields AI edit LoC per request into `EditLocIndex` (`edit-loc-diff.ts`). Parsed only if raw contains `"textEdit"`, `"create"`, `"delete"`, `"rename"`, or `"notebookEdit"`.
  - `events.jsonl` — Copilot CLI/App event log that may sit beside editor chats (if harness path is `.copilot`, only folders with `events.jsonl` are scanned).
- **Fields extracted** (`parseRawRequest`, `parser-vscode-request.ts:578+`; `parseSessionFile`, `parser-vscode.ts:513-568`):
  - Session: `sessionId` (file `sessionId` else file stem), `workspaceId`, `workspaceName`, `location` (`initialLocation` or `panel`), harness, `creationDate`, `lastMessageDate`, `requests`, `hasDevcontainer` (paths under `/workspaces/` in terminal commands/edited/referenced files or `cwd`), `customInstructionsBytes` (size of `<workspaceRoot>/.github/copilot-instructions.md`; `0` missing/empty, `undefined` if folder unresolved).
  - Request: `requestId`, `timestamp`, `messageText`/`responseText`, `isCanceled`, `agentName` (`agent.extensionDisplayName || agent.id`), `agentMode` (normalized mode; per-request `modeInfo`, else `inputState.mode.id`; built-ins `agent|ask|edit`, custom agent filename stem), `modelId`, `toolsUsed`, `editedFiles`, `referencedFiles`, `slashCommand`, `variableKinds` (counts of `#file`, `#selection`, `image`, etc. from `variableData.variables`), `customInstructions`, `skillsUsed` (from `<skill><name>` blocks, variables paths ending `/skills/<name>/SKILL.md`, tool args), `firstProgress`/`totalElapsed` (ms from `result.timings`), `toolConfirmations` (toolId, confirmationType, autoApproveScope, isTerminal, commandLine), `todoSnapshot` (from `manage_todo_list` tool calls), `promptTokens` (result.metadata.promptTokens, last agentic round only), `completionTokens` (top-level `request.completionTokens` cumulative for finalized sessions, else `metadata.outputTokens`), `cacheReadTokens`/`cacheWriteTokens` (null — VS Code chat JSON does not report cache splits), `promptComposition` (from `result.metadata.promptTokenDetails`, source `vscode`), `reasoningEffort` (per-request or `inputState` schema default canonicalized), `answerEvidence`, `endState`, `investigationDelegations` (`research|explore` from tool args), `webDomains` (hostnames from explicit URL args of web tools), `userEventId = request.requestId`, `nonHumanKind` from `vscodeNonHumanKind` (`isSystemInitiated === true` → `system`; `origin.kind === 'delegation'` → `relayed`).
  - `modelContextLimit` from selected model metadata context size (`vscode-model-limits.ts`).
- **Turn kinds**: `vscodeNonHumanKind` (`parser-turn-kinds.ts:237-241`): `system` (VS Code self-initiated, e.g. background terminal finished), `relayed` (delegated from another session). User-clicked confirmations stay human.
- **Limitations**: `promptTokens` is last-round input only (cumulative not persisted); cache read/write not reported; JSONL reconstruction capped at 50 MB (`MAX_FILE_SIZE`) including image extraction; `responseText` is cleared and `messageText` truncated to 500 chars in memory/cache (`stripSingleSession`); full text re-read on detail via `SessionSource`.

### 3.2 GitHub Copilot CLI and Copilot App (`parser-vscode-cli.ts`)

- **Locations**: `~/.copilot/session-state/<id>/events.jsonl` (active), `~/.copilot/history-session-state/<id>/events.jsonl` (legacy). Sidecars `workspace.yaml` (name, branch, repository, git_root, fork_count, client_name, folder). `.copilot/config.json` read for logged-in GitHub handles (scrub context only).
- **Format**: JSONL `{type, data, timestamp, id}`. Documented event flow: `user.message → (assistant.message → tool.execution_start/complete)* → next user.message`; one request aggregates all events between user messages. Handled event types include `session.start`, `session.usage_record`, `user.message`, `tool.execution_start/complete`, `permission.requested/completed`, `human_response.recorded`, `assistant.message`, `abort`, `subagent.started/completed`, `session.shutdown`, `session.usage_record`, `model_change`, compaction/context events (see `EVENT_HANDLERS` around `parser-vscode-cli.ts:996-1020`). Streams line-by-line asynchronously with byte progress.
- **Fields extracted**: full request fields (message/response, model, timestamps, toolsUsed, edited/referenced files, skillsUsed, investigationDelegations, webDomains, variableKinds.image count, cancel, reason, `userEventId` = native user-event ID), `aiCredits` (`copilotUsage.totalNanoAiu / 1e9`; `NANO_AIU_PER_AI_CREDIT = 1_000_000_000`), `loggedTokens`, `contextUsage` (last/peak prompt, limit), `promptComposition` (source `copilot-cli` from usage records), `promptCache` + `cacheBreaks` (per-call `CliCacheTracker`), `callRowsWithoutCacheData`, `compaction`/`compactions` (up to `MAX_COMPACTION_SNAPSHOTS = 50` context snapshots), `subagentRuns`, `userWaits`, `todoSnapshot`? (CLI has its own tool handling), `reasoningEffort` (session.start / model_change carry-forward), `answerEvidence` (`final` when explicit finalization).
- **Session-level**: `modelUsage` from `session.shutdown.modelMetrics` (authoritative per-model totals; preferred for billing), `contextComposition` (system prompt segments, tool count/tokens, compaction snapshots), `callTimeline` (buckets of main-agent calls), `promptCache` (breaks up to `CACHE_MAX_BREAKS_PER_SESSION = 100`, `omittedBreaks`), `endReason` (`shutdown` if shutdown seen; else active/aborted/unknown computed), `displayName`/`branch`/`repository`/`forkCount` from scrubbed `workspace.yaml` (`session-workspace-meta.ts`; name only if `user_named: true` and not equal to first prompt), `childSessionIds`/`childSessionCreatedAt`/`childSessionOpenedAt` (from `create_session`, `open_pr_session`, `open_issue_session` tool results), `relaySenderId` (from `from_session_id` header of first message), `workspaceRootPath` (workspace.yaml folder), `customInstructionsBytes`.
- **Turn kinds** (`cliNonHumanKind`, `parser-turn-kinds.ts:205-213`): `data.source` matching `/^autopilot$/` or `system` + `isAutopilotContinuation === true` → `autopilot`; `system` → `system`; `skill-*`/`skill` → `skill`; relay wrapper `<cross_session_message>`/`<relayed_message>` or `from_session_id:`/`sender_session_id:` header outside code/quotes → `relayed`; `agent-*`/`agent` → `agent`; else human. Relay sender ID parsed separately (`cliRelaySenderId`).
- **Images**: `user.message` `attachments` (`type: image`, mime `image/*`, or image path) and image variables; matched by `userEventId` or turn position (`extractCLIImageReferences`).
- **Limitations**: parsing is event-based; docs note Copilot CLI reports per-model token metrics at shutdown. Skipped/malformed lines counted (`recordSkippedLines`), failed files recorded.

### 3.3 Xcode Copilot Chat (`parser-xcode.ts`)

- **Location**: `~/.config/github-copilot/xcode/<machine-id>/conversations/<id>.db` (SQLite; docs Windows path is not implemented separately in `findXcodeDirs` — always `home/.config/github-copilot/xcode`).
- **Access**: shells out to `sqlite3 -readonly -json` with hardened options (`timeout 30000`, `killSignal SIGKILL`, `maxBuffer 50 MB`, `cwd os.tmpdir()`); requires `sqlite3 --version` probe (3 s) else skips. Async turn query replaces newlines in `Turn.data` (`replace(data, x'0a', x'1e')`).
- **Schema used**: `Conversation(id, title, createdAt, updatedAt)`; `Turn(rowID, id, role, data, createdAt)` ordered by rowID; `data` JSON parsed as `XcodeTurnData`.
- **Extracted**: `sessionId = conversation.id`, `workspaceId = xcode-<id>`, `workspaceName = conversation.title || 'Xcode Chat'`, `location = 'xcode'`, `harness = 'Xcode'`, creation/last dates (seconds × 1000). Requests built per user turn with assistant reply from following turns, referenced files, elapsed, image references (`imageReferencesFromXcode`), edited-file content replacements.
- **Limitations**: no token/cost capture in source DB (requests are `no-data` for coverage); not cached (always re-parsed every load); titles may be user paths (workspaceName not scrubbed? `[TBC]` — no scrub seen in `parser-xcode.ts`).

### 3.4 Claude (`parser-claude.ts`)

- **Location**: `~/.claude/projects/<encoded-project-path>/<session-uuid>.jsonl`; subagent transcripts at `<sessionId>/subagents/agent-*.jsonl` merged into parent; copies of transcripts are deduplicated (see §8.5).
- **Format**: JSONL lines `{type: 'user'|'assistant'|'queue-operation'|'last-prompt'|'system'|'attachment', uuid, parentUuid, sessionId, timestamp, cwd, version, gitBranch, entrypoint, isSidechain, isMeta, isCompactSummary, origin, promptSource, message{role, model, content[], usage, stop_reason}, subtype, compactMetadata, attachment}`. Handles `attachment` lines of type `queued_command` with `origin.kind: human` as user prompts; `system` `subtype: compact_boundary` as compaction.
- **Request extraction**: groups user line + assistant blocks (`thinking|text|tool_use`); `requestId = line.uuid || <sessionId>:claude:<sha256(path).slice(0,32)>:<index>`; `userEventId = line.uuid`; `agentName='Claude'`, `agentMode='agent'`; `modelId`; `toolsUsed`; tool file edits via `EditLocIndex` (`Write`, `Edit`, `MultiEdit`, `MultiEditTool`; reads `Read`, `View`, `Glob`, `LS`, `Find`); `skillsUsed` from SKILL.md refs in referenced files; `variableKinds.image` count; `promptTokens`/`completionTokens` = input/output of every API response counted once per `message.id`; `cacheReadTokens`/`cacheWriteTokens` when `usage.cache_*` reported; `contextUsage` from calls; `compactions`; `userWaits` from `AskUserQuestion`; `answerEvidence` final; `reasoningEffort` inferred from model suffix; `totalElapsed = lastTs - userTs`; `investigationDelegations`/`webDomains`; `loggedLive`, `historyLeadMs`.
- **Session fields**: `location = 'terminal'`, `harness = 'Claude'`, `workspaceId = claude-<encoded dir>` (or per result), `workspaceName` from recorded `cwd` else decoded encoded folder name, `workspaceRootPath = cwd`, `launcherKind` (`interactive` if entrypoint in `{cli, claude-desktop}`, else `programmatic`), `entrypoint` raw, `hasDevcontainer` (includes `cwd.startsWith('/workspaces/')`), parent/workspace fields (`parentSessionId`? via fork). Sub-agent orphan transcripts become their own programmatic sessions with `subagent` non-human turns (`parser-claude.ts:1170-1195`).
- **Turn kinds** (`claudeNonHumanKind`, `parser-turn-kinds.ts:306-319`): priority: `isSidechain` (or file under `subagents/`) → `subagent`; `isCompactSummary` → `compaction`; `origin.kind === 'task-notification'` or text starts `<task-notification>` → `system`; starts `<bash-stdout|bash-stderr|local-command-stdout|local-command-stderr>` → `output`; `origin.kind === 'peer'` → `relayed`; non-human `origin` or (`origin` absent and `promptSource === 'system'`) → `system`; `isMeta` and not an expanded typed slash command → `meta`; only `<system-reminder>` blocks → `meta`; else human.
- **Fork/dedup**: `fork-ownership.ts` + `keepEachTurnOnce` in `parser-claude.ts`: copied prompts older than transcript first line (`historyLeadMs > 0`, threshold `COPY_LEAD_MS = 1000` for lone copies), or shared prefix with source; copies removed from fork's `requests`, fork gets `forkedFromId`, `inheritedTurns`, maybe `forkSourceAmbiguous`; `SessionSource.droppedUserEventIds` tracks removed user lines. `loggedLive` distinguishes live-logged turns from copied ones.
- **Limitations**: no monetary cost captured except tokens; images extracted on demand; line cap `MAX_FILE_SIZE` (50 MB) per line via `maxChars`; docs mention Claude Desktop under interactive entrypoint.

### 3.5 Codex (`parser-codex.ts`)

- **Locations** (`findCodexDirs`): `~/.codex/sessions`, `~/.codex/archived_sessions`, `~/.codex/archived-sessions` (recursive `*.jsonl`).
- **Format**: `~/.codex/sessions/<year>/<month>/<day>/rollout-<timestamp>-<uuid>.jsonl`; lines `{type, timestamp, payload}`:
  - `session_meta`: `payload.id`, `cwd`, `cli_version`, `source`, `model_provider`, `forked_from_id`.
  - `turn_context`: `payload.model`, `payload.effort`.
  - `event_msg`: `user_message|agent_reasoning|function_call|function_call_output|task_started|task_complete|token_count|turn_aborted|error|assistant_message` (plus `context_compacted`, `item_completed` with `ContextCompaction`).
  - `response_item`: `role`, `content[]`, `phase`/`channel` (final vs commentary), item types; `compacted` line (compaction).
- **Turn grouping**: `user_message` events (harness-injected context like `# AGENTS.md instructions`, `<environment_context>`, `<INSTRUCTIONS>`, `<user_instructions>` ignored via `isHarnessInjectedContext`) + response items/events until next prompt; `task_complete`/`turn_aborted` set end/completion, `answerEvidence` final/legacy/missing.
- **Tokens**: `token_count` events carry cumulative `info.total_token_usage`; code takes deltas (`input_tokens`, `output_tokens`, `cached_input_tokens`, `reasoning_output_tokens`, `total_tokens`); calls counted only when total grows; `last_token_usage` + `model_context_window` give `contextUsage`; `cacheTokensReported=false` when no `cached_input_tokens` logged; `ModelUsage` built at session end (`computeModelUsage`); `endReason` computed.
- **Other fields**: session `workspaceId = codex-<workspaceName>-<sessionId.slice(0,8)>`, `workspaceName = basename(cwd)` (or `'terminal'`), `location = meta.source || 'terminal'`, `harness = 'Codex'`, `workspaceRootPath = cwd`, `parentSessionId` from `source.subagent.thread_spawn.parent_thread_id`, `forkedFromId` from `session_meta.forked_from_id`. Fork usage baseline subtracted (`codex-fork-usage.ts`). Turn kinds: session-level `codexSessionNonHumanKind` → every turn `subagent` when `source` has `subagent`/`internal` or string starts `subagent_`/`internal_` (`parser-turn-kinds.ts:325-329`). `skillsUsed` from SKILL.md paths in structured args and text; `investigationDelegations`; `webDomains`; images from content/local_images/file_ids; model effort canonicalized from turn_context.
- **Limitations**: cache usage may be unreported (Codex logs without `cached_input_tokens`); no compaction call token usage beyond protocol; request IDs generated `<sessionId>:codex:<index>`.

### 3.6 OpenCode (`parser-opencode.ts`)

- **Locations** (`findOpenCodeDirs`): base dirs `$XDG_DATA_HOME/opencode`, `~/.local/share/opencode`, `~/Library/Application Support/opencode` (macOS), `$LOCALAPPDATA/opencode`. If `<base>/opencode*.db` files exist and `node:sqlite` is loadable → database sources (`opencode-db`); otherwise legacy `<base>/storage` JSON tree (`opencode-storage`).
- **Legacy JSON layout**: `storage/session/global/<session-id>.json` (id, slug, version, projectID, directory, title, parentID, time.created/updated); `storage/message/<session-id>/<msg-id>.json` (role, time, parentID, modelID/providerID or model{providerID,modelID}, agent/mode, cost, tokens{input,output,reasoning,cache{read,write}}, finish, summary, variant); `storage/part/<msg-id>/<part-id>.json` (type text|tool|step-start|step-finish|compaction|file, text, synthetic, auto, mime, url, tool, callID, state{status,input,output}, tokens, cost).
- **SQLite path**: uses `node:sqlite` `DatabaseSync` read-only (Node ≥22.5; lazy require; if unavailable skips DB and falls back to legacy storage only if present). `[TBC]` exact DB table SQL not fully enumerated here; observable query functions in `parser-opencode.ts:575-680`.
- **Fields**: session `workspaceId = opencode-<rawSession.id>`, `workspaceName` from directory/title, `harness='OpenCode'`, `location='terminal'`, `parentSessionId` from `parentID`. Request: message + generated response, `agentName = msg.agent || 'OpenCode'`, `agentMode` from `mode/agent`, model id, toolsUsed (`write|edit|create|patch|apply_patch` are writes; `read|glob|grep|ls|find` reads), edited/referenced files, `skillsUsed` (subject to parser), `variableKinds.image` from file parts, `promptTokens` = input + cacheRead + cacheWrite, `completionTokens` = output, cache null unless `tokens.cache` present, `contextUsage` from last/largest prompt, `promptCache` via `RequestCacheBuilder`, `cost` fields parsed from message/part but not persisted on SessionRequest (`[TBC]` whether used elsewhere), `reasoningEffort` from model suffix or variant/message, `answerEvidence` final, `investigationDelegations`/`webDomains`.
- **Turn kinds** (`openCodeMessageNonHumanKind`, `parser-turn-kinds.ts:349-357`): part `type === 'compaction' && auto === true` → `compaction`; all parts `synthetic === true` and not the user shell marker `The following tool was executed by the user` → `system`; otherwise human (user `!` shell marker stays human).
- **Images**: file parts with `mime image/*` or image URL/path; read lazily from JSON or DB.

## 4. Common Session / Request Model

`createRequest()` (`parser-shared.ts:391-437`) supplies defaults and truncation:
- `messageText` compacted to **16,000 chars** (75% head, 25% tail minus 64-char marker `[truncated N chars]`), `responseText` to **24,000 chars**; original lengths kept in `messageLength`/`responseLength`. Code blocks extracted from first **128,000 chars** only (`MAX_CODE_SCAN_CHARS`), regex ```` ```lang\n...``` ````, language aliases from `LANG_ALIASES`.
- `workType` via `classifyWorkType(msg)` using ordered regex patterns: bug fix → refactor → code review → test → docs → style → config → feature → other (`helpers.ts:329-345`). Matching is first-match priority regardless of specificity.
- `curiosity` runs `detectCuriosity` on raw message unless `nonHumanKind` set (then `{kind:'excluded'}`); runs only in parse worker.
- `answerEvidence`: `legacy` if non-empty response, not canceled, and endState not pending/errored; else `missing` (unless caller sets `final`).
- `session` timestamps computed from request timestamps if not supplied; `location` defaults `'panel'`; `requestCount = requests.length`.
- **Memory stripping** (`stripSingleSession`): `messageText` truncated to `MEMORY_PREVIEW_CHARS = 500`, `responseText = ''`, `replyText` deleted, `todoSnapshot = null`, wait `.text` deleted (session and per-request `userWaits`). Full text stays only in the disk cache and is re-read for detail views (`loadSessionFromDisk`, `loadSessionSource`).

### 4.1 Workspace / repo / branch extraction
- VS Code: workspace name/folder from `workspace.json` (`folder`/`workspace`), or `workspace.yaml` for CLI; `workspaceRootPath` stored.
- Claude: `cwd` from user lines, else decoded project dir name (`projectNameFromEncoded` resolves lossy `-` encoding against real FS; falls back to encoded name).
- Codex: `cwd` from `session_meta`; `workspaceName = basename(cwd)`.
- OpenCode: session `directory` / title (subject to parser logic).
- CLI/App: `workspace.yaml` `name` (scrubbed; only user-named), `branch`, `repository` else `git_root` (scrubbed to repo name), `fork_count` (Copilot logs no fork source).
- Xcode: conversation `title` or `'Xcode Chat'`; no repo/branch.
- Branch for Claude (`gitBranch` in lines) is read as field but **not persisted on Session** (only `branch` from Copilot workspace.yaml is in `Session.branch`); `[TBC]` whether analyzers read Claude gitBranch (not found on `Session`).

### 4.2 Tokens / cost data
- Token fields per request: `promptTokens` (total context including cached), `completionTokens`, `cacheReadTokens`, `cacheWriteTokens`, plus new `contextUsage` (per-turn last/peak prompt, limit, calls), `promptCache` (per-stream/model rows, breaks), `subagentRuns`, `compactions`, `callRowsWithoutCacheData`, `modelUsage` (session-level authoritative).
- Harness token reporting summary:
  - VS Code: prompt (last round) + completion; no cache splits; `promptComposition` from prompt token details; `modelContextLimit`.
  - Copilot CLI/App: per-call usage records, cache read/write, credits (nano-AIU), context composition, system segments, compaction snapshots, session shutdown `modelUsage`; authoritative Aggregated source.
  - Claude: per API response (dedup by message id), cache tokens when logged, context from calls; no credits.
  - Codex: cumulative token_count deltas; cache only if `cached_input_tokens` logged; `cacheTokensReported=false` otherwise; reasoning; context window.
  - OpenCode: message tokens; cache only if `tokens.cache`; input excludes cached so prompt = input + cacheRead + cacheWrite.
  - Xcode: none (`no-data`).
- Cost math (`helpers.ts:308-326`): AI Credits = $0.01 USD. `tokenCostInCredits(model, uncachedInput, output, cacheRead, cacheWrite)` uses `MODEL_TOKEN_RATES[normalizeModel(model)]` ($/1M tokens; `cacheWrite ?? input`), multiplied by 100. If no rates: falls back to `modelMultiplier(model)` (1 PRU ≈ 1 credit), which is a unit mismatch fallback. `cost` values logged by Copilot (nano-AIU) are used for prompt-cache cost percentages, not converted to dollars except credits via `NANO_AIU_PER_AI_CREDIT`.
- `normalizeModel()` strips vendor prefixes (`copilot/`, `github.copilot-chat/`, `github/`), `-thought/-preview/-latest`, Claude `-YYYYMMDD` and first `digit-digit` → dot, and effort suffixes for allowlisted reasoning families (`EFFORT_BEARING_RE`), not for `-(fast|1m|mini|nano|micro|preview|latest|thought|turbo|flash|pro|ultra|internal)`.

### 4.3 Image extraction
- `MAX_IMAGES_PER_REQUEST = 4`, `MAX_IMAGE_BYTES = 10 MB` (`image-data.ts`). Supported formats sniffed by magic bytes: PNG, JPEG, GIF, WebP, BMP, AVIF. SVG rejected (`imageMime` null).
- Extraction runs in the parse worker (`extractSourceImages` in `session-images.ts`; request type `session-images` via `parse-worker.ts` message handler), never on extension host; raw payloads never stored in cache. VS Code raw-image reconstruction bounded to 50 MB (`MAX_FILE_SIZE`; `extractSessionImages`).
- Per-harness reference sources: VS Code image variables incl. attachment patches; CLI/App user-event attachments + image variables matched by `userEventId` else turn position; Claude inline image content (merged subagent files, fallback request IDs scoped by transcript path hash); Codex user content/local image attachments, mirror events deduped (`mergeImageReferences`); OpenCode file parts; Xcode stored image references on user turns.
- Safety (`image-data.ts:190-250`): rejects remote URLs, UNC paths (`\\`, `//`), non-local file URIs, `..` traversal; canonicalizes roots via `realpath`; opens non-blocking and rejects non-regular files (FIFO/socket); enforces trusted roots + workspace root. Deleted/oversized/unretained attachments still counted in `variableKinds.image` but can't be displayed.

### 4.4 Ordering and dedup
- **Canonical order** (`parse-order.ts`): sessions sorted by start time (`creationDate`, else first request timestamp, else +∞), then `sessionId`, `harness`, `workspaceId`, `lastMessageDate`, `requests.length`; workspaces ordered by first session appearance, then session-less workspaces by id. Every entry point (`parseAllLogs`, cached/incremental, shard parse) applies `sortParseResult` so results are deterministic.
- **Copilot CLI/App/Xcode/Claude/Codex/OpenCode are never trusted from cache**: `removeRecollectedSessions` strips them from cached results on every load and re-collects them fresh (CLI/App only changed session folders via `planVolatileHarnesses` from fingerprint diffs; Xcode all DBs; external harnesses all files).
- **Forks**:
  - Claude: `withInheritedTurnsRemoved`/`keepEachTurnOnce` (see §3.4) dedups copied turns from `--fork-session`; `historyLeadMs`, `loggedLive`; `forkSourceAmbiguous`.
  - Codex: `session_meta.forked_from_id` → `forkedFromId`; fork cumulative usage baseline subtracted (`codex-fork-usage.ts`).
  - Copilot: `fork_count` stored (`forkCount`); source not logged (`TimelineDataset.forkedSessions` counts them).

## 5. Parse Pipeline, Workers, Sharding, Phases

### 5.1 Entry points
- `parseAllLogs(logsDirs)` synchronous, used by scripts/canvas? (`parseAllLogsViaWorker` used by extension panel and canvas host).
- `parseAllLogsAsyncDetailed(logsDirs, onProgress)` → `{result, dirMetas}`; `parseAllLogsAsync` wrapper.
- `parseAllLogsViaWorker(logsDirs, onProgress, deps?)` (`parser-worker-host.ts`) forks `dist/parse-worker.js` with `child_process.fork`, `--max-old-space-size=4096` and `--expose-gc`; retries once with `--max-old-space-size=6144` when error matches `/heap out of memory|memory limit|sigabrt|sigkill|exited with code/i`; 10-minute timeout per attempt. It sends `{logsDirs}` to child; receives `progress`, `chunk`, `done`, `error`; sends `{type:'ack', seq}` for each chunk (backpressure window).
- `parse-worker.ts` runs either as `worker_threads` or forked child; also detects `--aec-parse-shard` argv to become a shard process. Also handles lazily-requested `session-images`, `session-detail`, `timeline-text` messages with `SessionSource` validation (and returns `session-detail`/`timeline-text`/`session-images`/`error`). `setCuriosityDetector(detectCuriosity)` in worker only.

### 5.2 Chunked IPC and backpressure
- `DEFAULT_SESSION_CHUNK_SIZE = 250` sessions per `chunk` message (`parse-chunking.ts`); editLoc/source entries travel with owning session chunk; orphan entries sent in `done` (`workspaceOps` no — `workspaces`, `orphanEditLoc`, `orphanSources` in done).
- Worker concurrency: `CHUNK_ACK_WINDOW = 4` unacked chunks in flight for child-process mode only (`panels on worker_threads path` never ack and skip waiting); `AckWindow.waitForSlot` blocks worker; parent `ChunkAssembler` collects.
- Progress throttle in worker: send immediately on phase change, `workspacePlan`, `workspaceDone`, or `pct >= 100`; else at most every 200 ms (pending latest flushed). Host then throttles to webview at 250 ms (`panel-progress-throttle.ts`) with same immediate conditions and queued flush.
- Telemetry every 500 ms (`createTelemetrySampler`, `worker-telemetry.ts`: rss/heap/fileBuf/cpu, skipped counts) resent with last progress minus one-shot grid fields.

### 5.3 Sharding (`parse-shard.ts`)
- Workspace parsing and external harnesses split into `ShardItem`s: each workspace folder weighted by sum of session tile sizes + `events.jsonl` size; external harnesses get weight `MAX_SAFE_INTEGER`. Large items alone; tasks bundle up to `MAX_TASK_ITEMS = 32` / `MAX_TASK_WEIGHT = 4 MiB`; `TASKS_IN_FLIGHT = 2` per shard child.
- Shards are forked child processes (`--aec-parse-shard`) with advanced serialization; each parses items into `JournalMap`s recording operations (`set`, `delete`, `setIfAbsent`, `deleteIfSame`); coordinator replays in serial item order so result equals serial parse. Crashed shard's outstanding items are re-run in-process (`runShardItemsInProcess`).
- Shard count: `AEC_PARSE_SHARDS` env var if integer ≥0 (capped `MAX_SHARDS = 16`), else `defaultShardCount()`: `floor((availableMemory - WORKER_RESERVE 2.5 GiB) / SHARD_PEAK_MEMORY 0.75 GiB)`; if <1 → 0 serial; else `max(1, min(cores - 1, floor(totalMem / 1.5 GiB), byAvailable, DEFAULT_MAX_SHARDS 8))`. `AEC_PARSE_SHARDS=0` forces serial.
- Serial parse batches workspaces (`BATCH_SIZE = 32`) with double-buffered prefetch (`PREFETCH_TIMEOUT_MS 15s`, `MAX_PREFETCH_FILES 600`, cold `COLD_PARSE_MAX_PREFETCH_FILES 100`, `MAX_PREFETCH_FILE_SIZE 20 MB`, cold total byte budget `64 MiB`, warm `1 GiB`). After each batch: yield + `maybeForceGc()` (RSS ≥1 GiB, ≥200 ms interval, needs `--expose-gc`).
- Parse warnings: `MAX_PARSE_WARNINGS = 500` detail cap; counts uncapped; sent in `done` and logged to Output channel.

### 5.4 Progress phases (`load-phases.ts`)
`LOAD_PHASES = ['Discovering log directories','Checking cache','Parsing session logs','Scanning external harnesses','Preparing analytics','Ready']`.
Starts `[0, 2, 10, 75, 85, 95]`, widths `[2, 8, 65, 10, 10, 5]`; `phasePct(phase, fraction)` clamped 0–100 rounded. `LoadItem` = `{kind: 'workspace'|'cli-session', index, total, folder, path, ms?, sessions?, status: 'reading'|'parsed'|'slow'|'skipped'}`; `SLOW_ITEM_MS = 2000`. `LoadProgress` carries phase, detail, pct, sessions, linesOfCode, toolCalls, imagesAnalyzed, filesEdited, requests, workspacePlan, workspaceDone, item, telemetry. Stepper labels in webview: `['Discover','Cache','Parse logs','Other tools','Analyze','Ready']`; time weights `[1,2,86,4,7,0]`.

### 5.5 Scale limits / OOM protection (parser-level)
| Limit | Value | Location |
|---|---|---|
| Max file read | 50 MB | `MAX_FILE_SIZE` (`parser-shared.ts:85`) |
| Stored message / response text | 16,000 / 24,000 chars | `parser-shared.ts:287-288` |
| Code-block scan window | 128,000 chars | `parser-shared.ts:289` |
| Memory preview (messageText) | 500 chars | `MEMORY_PREVIEW_CHARS` |
| JSONL streaming chunk | 1 MiB | `JSONL_READ_CHUNK` |
| JSONL async yield | every 16 MiB | `JSONL_YIELD_BYTES` |
| Prefetch batch / file cap | 600 files (100 cold), 20 MB/file, 1 GiB (64 MiB cold) | `parser.ts:133-146` |
| Parse worker heap | 4096 MB then 6144 MB retry; 10 min timeout | `parser-worker-host.ts` |
| Chunk size / ack window | 250 sessions / 4 | `parse-chunking.ts`, `parse-worker.ts` |
| Forced GC | RSS ≥1024 MB, min interval 200 ms | `parser-shared.ts:206-222` |
| Cache max sizes | parsed.json 1 GiB, meta.json 64 MiB | `cache.ts:83-84` |
| Cache write flush wait | 30 s | `CACHE_WRITE_FLUSH_TIMEOUT_MS` |
| Shards | default ≤8, max 16, 1.5 GiB memory per, peak 0.75 GiB, worker reserve 2.5 GiB | `parse-shard.ts` |
| Images | 4/request, 10 MB each, 50 MB VS Code raw reconstruction | `image-data.ts`, `parser-vscode-files.ts` |
| Curiosity scan | text >256,000 chars → unscanned; >256 sentences or >32,000 char sentence → unscanned | `curiosity.ts:242-256` |
| parse warning detail cap | 500 | `parser-shared.ts:127` |
| CLI compaction snapshots | 50 | `parser-vscode-cli.ts:622` |
| Timeline text scope turns | 50,000 | `timeline-model.ts:290` |
| Timeline timeline bucket cap | 120 buckets (`MAX_TIMELINE_BUCKETS`), compaction cap 20 per turn, subagent runs 50 per turn (`token-usage-schemas.ts`) |  |

*Note: the task brief mentions "50,000 turns" and "256k char input"; those correspond to `MAX_TEXT_SCOPE_TURNS = 50_000` (Timeline lane text) and `256_000` char curiosity scan limit, not parser turn limits.*

## 6. Cache Design (`cache.ts`, `cache-write.ts`, `cache-fingerprint.ts`, `cache-paths.ts`)

- **Cache dir**: `path.join(process.env.HOME || process.env.USERPROFILE || '', '.copilot-analytics-cache')` (`cache-paths.ts`); created `mode 0o700`; files `parsed.json`, `meta.json`, `sidebar-stats.json`, `runtime.log`. Cache dir chmod 0o700 best-effort (owner-only because transcripts may contain pasted secrets).
- **Files**:
  - `meta.json`: `{version, dirMetas, savedAt}`. `CACHE_VERSION = 34` (mismatch → full re-parse). Max 64 MiB.
  - `parsed.json`: `{workspaces, sessions, editLocIndex, sessionSourceIndex}` arrays (Maps serialized as entries). Max 1 GiB. Sessions stored **after stripping** (`stripSingleSession` during parse), so cache holds truncated message previews, empty responseText, no replyText/todoSnapshot/wait text; full text is re-read from source logs via `sessionSourceIndex` (`SessionSource`).
  - `sidebar-stats.json`: `{harnesses: string[], savedAt}` (sorted unique harness names from last parse); shown in sidebar view; best-effort write.
- **Cache hit criteria / fingerprint** (`computeDirMetas`/`Async`):
  - Per workspace dir, `DirMeta = {chatCount, chatMaxMtime, editCount, editMaxMtime, cli}`.
  - `chatSessions`: count of `.json`/`.jsonl` files + directory mtime.
  - `chatEditingSessions`: count of subdirectories + max directory/state.json mtime.
  - `cli`: `size:mtimeMs` of `events.jsonl` and `workspace.yaml` joined by `|` (`-` when absent). Fresh `workspace.yaml` change invalidates.
  - Xcode dirs skipped from metas (always re-parsed).
  - Copilot session-state dirs (`.copilot/session-state` or `history-session-state`): only folders with `events.jsonl`; fingerprint is `cli` only (empty chat/edit counts).
  - `findStaleDirs`: stale if new key not in cache or meta differs; removed if key gone. **Hit requires stale.size === 0 && removed.size === 0** for both memory and disk cache. Any difference → incremental update: cached sessions for unaffected workspace IDs kept, all affected workspace IDs (matched by folder basename across all dirs, plus all removed) removed and re-parsed; volatile re-read of changed CLI/App folders, Xcode and external harnesses; result re-sorted and cache saved. If no cache or version mismatch → cold parse.
- **Cache correctness**: all sessions loaded from cache are stripped in memory (`stripSessionsForMemory`); parsed result canonical order guaranteed by `sortParseResult`. `clearCache()` deletes parsed.json, meta.json, sidebar-stats.json and memory cache.
- **Write atomicity** (`cache-write.ts`):
  - Writes happen off-thread via `cache-write-worker.js` (worker_threads) if bundled script exists, else in-thread fallback (`writeCacheFiles`).
  - Each target file written to unique temp `<target>.<pid>-<threadId>-<8 hex>.tmp` with `mode 0o600`, flag `wx`; then renamed over target with retry on `EPERM/EACCES/EBUSY` delays `[50,100,200,400] ms`.
  - **Data file (`parsed.json`) committed before meta (`meta.json`)**. No fsync (cache only; torn file fails JSON.parse → re-parse). Leftover temp files older than `STALE_TEMP_FILE_MS = 15 min` cleaned on next write. `saveCacheData` never rejects; `flushCacheWrites(30s)` called by parse worker before sending `done` (because parent kills worker on done).
- **Reload/invalidation**: No file watcher on logs; reload is explicit via command `aiEngineerCoach.reload` / sidebar Sync, or a panel `reload()` (watcher-triggered reloads skipped within 10 s cooldown; forced reload bypasses). Cache is checked on each load (memory cache first, then disk).
- **Cache paths** for full-text detail reads: `loadSessionFromDisk(sessionId)` looks up `sessionSourceIndex` from memory or disk cache then calls `loadSessionDetails(source, sessionId)` in a worker; `loadTimelineTextFromDisk` similarly re-reads and scrubs a Timeline lane.

## 7. Privacy, Scrubbing, Redaction and Display Rules

### 7.1 Redaction (`redact-secrets.ts`) — used before data goes to LLM (MCP tools/chat) and as layer 1 of Timeline scrub
`redactSecrets(text)` masks in order with placeholders:
- Private key blocks (`-----BEGIN ... PRIVATE KEY[ BLOCK]-----...END|$`) → `[REDACTED:private-key]`
- GitHub tokens `(gh[pousr]|github_pat)_...` → `[REDACTED:github-token]`
- AWS key IDs `(AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}` → `[REDACTED:aws-key-id]`
- Slack `xox[baprs]-...`, `xapp-N-...` → `[REDACTED:slack-token]`
- Google API key `AIza...35` → `[REDACTED:google-api-key]`
- npm token `npm_...36` → `[REDACTED:npm-token]`
- GitLab `glpat-...` → `[REDACTED:gitlab-token]`
- Context7 `ctx7sk-...` and generic `sk-...` → `[REDACTED:api-key]`
- Stripe `[srp]k_(live|test)_...` → `[REDACTED:stripe-key]`
- JWT `eyJ...` → `[REDACTED:jwt]`
- Connection-string creds `scheme://user:pass@` → `$1[REDACTED]@`
- `Authorization: Bearer|Basic ...` → scheme + ` [REDACTED]`
- Quoted/doubled-quote/quoted-secret assignments for key names matching `(?<![A-Za-z0-9])(api[_-]?key|access[_-]?key|secret|token|password|passwd|credentials?)` (value 4–512 chars, quotes preserved) → value replaced with `[REDACTED]`
- Bare `key[:=]value` (8–512 chars, unquoted) → `[REDACTED]`

### 7.2 Timeline scrub (`secret-scrub.ts`, `scrubSecrets`) — runs where text is read (host), before webview
Three layers; all markers become `[secret]`:
1. `redactSecrets` then normalize any `[REDACTED...]` to `[secret]`.
2. Shape patterns: private keys; token-format regex (GitHub, AWS incl. `AGPA|AIDA|AROA|ANPA`, Google `AIza` + `ya29.`, Slack, `sk-`, Stripe, npm, GitLab, HuggingFace `hf_`, SendGrid `SG.x.y`, JWT, `dapi[0-9a-f]{32}`, `shp(at|ca|pa|ss)_[0-9a-fA-F]{32}`, `SK[0-9a-f]{32}`, `pypi-...`); Entra ID secrets (3 chars + digit + `Q~` + 31–34); auth headers (`authorization`, `proxy-authorization`, `x-api-key`, `api-key`, `ocp-apim-subscription-key`, `private-token`, `x-auth-token`, `set-cookie`, `cookie`) whole value; auth schemes `Bearer|Basic|Digest|SharedKey` + token (only if token contains digit/sign `+/=:%`); connection-string fields (`password`, `pwd`, `account key/key`, `shared access key/signature`, `client secret`); key/value assignments with strong keys (api key, secret, token, password/passwd/passphrase/passcode/pass, pwd, account/access/private/secret key, shared access key/signature, credentials, subscription key, client secret) always masked, weak keys (`key_id|key|signature|sig|auth|pat`) masked only if `keyShaped` (≥8 chars with digit/base64 sign, or ≥16); secret CLI flags (`--token`, `--password`, etc.); `-u user:pass`, `-u user -p pass`, `sshpass -p`, `pass:`; long random strings (≥32 mixed case+digit base64-like; standalone 32/64 hex except `sha256:`; 52 base32); prose secret ("the password is X") if `proseShaped` (≥6 with non-letter or ≥12).
3. Lines containing secret words (`password|passwd|passphrase|secret|token|api key|credential|private key|authorization|access key|\bpat\b`) mask any ≥16-char letters+digits run (both letter and digit) inside.
- `asksForSecret(text)` flags questions asking for credentials (answers treated as secrets in Timeline text).

### 7.3 Label scrubbing (`session-labels.ts`), display paths (`display-path.ts`)
- `localScrubContext()` (`session-workspace-meta.ts`): home dir, account basename, `os.userInfo().username`, GitHub handles from `~/.copilot/config.json` (`lastLoggedInUser.login`, `loggedInUsers[].login`) and `gh` `hosts.yml` (`$GH_CONFIG_DIR`, `%APPDATA%/GitHub CLI`, `$XDG_CONFIG_HOME/gh`, `~/.config/gh`).
- `readCliWorkspaceMeta`: display name only if `user_named: true` and not a prompt copy (`isPromptText`), scrubbed (`scrubLabel`); branch scrubbed without handle prefix (`scrubBranch`); repository normalized/scrubbed (`scrubRepository`), `personal repository` fallback; fork count >0.
- `display-path.ts`: `shortenHomePath` replaces home prefix with `~` (decodes file URIs); `redactHomePaths` replaces home anywhere in progress text; `displayFolderName` last segment; `hideAccountName` replaces path segments equal to account name (≥3 chars) with `…`. Used for loading screen and progress details (never raw home path).

### 7.4 Profanity (`profanity.ts`)
- Uses `leo-profanity` dictionary package; strips fenced code blocks and inline backticks before checking; `containsProfanity`, `extractProfaneWords` (deduped, lowercased, order-preserving).

### 7.5 Read-only / no-write invariants on log dirs
- Parser modules only call `fs.readFileSync`, `fs.readdirSync`, `fs.statSync`, streams, and `sqlite3 -readonly`. No writes to session dirs, workspace roots, `~/.claude`, `~/.codex`, `~/.local/share/opencode`, `~/.copilot` session-state, or Xcode DBs. Edits go only to rule files under `.ai-engineer-coach/` (user-invoked Save), skill installs under `~/.agents/`, export folder chosen by user, and cache dir.
- Image loader opens local files `O_RDONLY | O_NONBLOCK` (non-Windows) and never modifies them; remote URLs/network shares never fetched.

## 8. GitHub App database (local SQLite data source)

- Files: `data.db` under `$COPILOT_HOME` (resolved, else `~/.copilot`), and `session-store.db` beside it (`github-app-database.ts`). If `data.db` missing → snapshot `{status:'absent'}`; if present but `session-store.db` missing → `{status:'unavailable'}`; query failure → `{status:'unavailable'}`.
- Access: `sqlite3 -readonly -json` with `timeout 10 s`, `maxBuffer 2 MiB`, `cwd os.tmpdir()`; paths validated with `assertTrustedPath`.
- Queries: `data.db` tables `workspaces`, `workspace_repo_contexts`, `workspace_session_aliases`, `assistant_usage_events`, `sessions` (`session_type='project'`); `session-store.db` tables `sessions`, `turns`, `session_refs` (`ref_type` `issue`/`pr`), and `turns.assistant_response LIKE '%merged%'` for merge evidence. Issue-credit model links workspace issues/sessions/session usage and divides `totalNanoAiu` by `1e9` (`NANO_AIU_PER_AI_CREDIT`). Exact SQL lives in `github-app-analytics.ts`, `github-app-delivery-funnel.ts`, `github-app-issue-credits.ts`, `github-app-issue-references.ts`, `github-app-pr-references.ts`, `github-app-pr-outcomes.ts`.
- **Note**: GitHub App "Productivity"/"Issue credits" pages depend on these files; otherwise hidden (`app.ts` checks snapshot status `absent`).

## 9. Documentation vs Code Discrepancies / Uncertainties

| Topic | Docs | Code | Note |
|---|---|---|---|
| Harness names | "Local Agent (VS Code)", "Claude", "Codex", "OpenCode", "Xcode Copilot Chat", "GitHub Copilot CLI" | `Local Agent`, `Claude`, `Codex`, `OpenCode`, `Xcode`, `GitHub Copilot CLI`, `GitHub Copilot App`, Local Agent (Insiders/Server/Server Insiders) | Docs names are display-ish; stored `harness` strings are as listed in §2 |
| Remote server paths | docs say remote hosts under `~/.vscode-server` etc. | implemented only when `process.platform !== 'win32'` | Windows server path not checked in code |
| Xcode docs Windows path | `README.extension.md` table only lists `~/.config/github-copilot/xcode/` | `findXcodeDirs` always `home/.config/...` | `Path` uses `USERPROFILE` on Windows so `%USERPROFILE%\.config\github-copilot\xcode` |
| Supported tools doc says "No network requests are made" | docs | Code has network for explicit optional features (catalog/GitHub APIs/LM tools), not in parse/analyze path | Privacy claim applies to automatic analysis; see API inventory |
| Claude/Codex/OpenCode details | docs brief | code includes fork handling, subagents, per-call cache, token types | Above sections reflect code |
| OpenCode `location`, `agentName`, cost usage | not documented | partially inferred; marked `[TBC]` in §3.6 | Exact literals should be confirmed from `parser-opencode.ts` if needed |

Other `[TBC]`: exact SQL/table names in OpenCode SQLite DB; whether Xcode workspaceName is scrubbed anywhere (no scrub seen in parser); exact usage of OpenCode `cost` in analyzers outside parser.
