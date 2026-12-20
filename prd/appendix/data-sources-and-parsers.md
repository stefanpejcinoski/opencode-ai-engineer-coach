# Appendix — Data Sources, OpenCode Parser, Normalization and Limits

> Source of truth: `packages/opencode-plugin/src/core/parser-opencode.ts`, `src/coach-service.ts`, `src/core/parser-shared.ts`, `src/core/parser-turn-kinds.ts`, `src/core/edit-tool-diff.ts`, `src/core/prompt-cache-usage.ts`, `src/core/image-data.ts`, `src/core/helpers.ts`, `src/core/rule-loader.ts`, `src/core/config-health-helpers.ts`, `src/index.ts`. Rule/metric formats are in `rule-dsl-and-rules.md`; runtime/privacy model in `architecture-and-build.md`.

## 1. Scope and Read-Only Invariants

- The runtime sync path parses **only OpenCode** data. `CoachService.sync()` calls `findOpenCodeDirs()` (unless constructed with explicit `sources`) and `parseOpenCodeSessions(source)` for each source. The vendored `src/core/` contains upstream multi-source modules, but they are not called by the OpenCode server plugin.
- Parsing is **synchronous, in-process, uncached**, and runs on every `sync` RPC (first render and Sync/Retry buttons). There is no parse worker, shard, warm-up worker, disk cache or file watcher. Parse work executes inside the async RPC handler; the GUI shows indeterminate loading.
- Session sources are opened read-only: SQLite via `node:sqlite` `DatabaseSync(path, { readOnly: true })`; JSON via `fs.readFileSync`. No parser writes to OpenCode directories.
- Path safety: `assertTrustedPath()` rejects any path with a `..` segment and paths outside trusted roots (`$HOME`/`%USERPROFILE%`, platform editor config/data dirs, `$XDG_DATA_HOME`, `$LOCALAPPDATA`, `~/.local/share/opencode`, `os.tmpdir()`, and explicit absolute additional roots; full literal list in `getTrustedRoots()`). Database and JSON reads call it; a rejected path is skipped (DB warns and returns `[]`; JSON helper returns `null`).
- No telemetry/network in parse or analysis. Model/network calls happen only via explicit RPC actions (see `api-inventory.md`).

## 2. Source Discovery (`findOpenCodeDirs`)

Base directories are collected in a `Set` in this order:

1. `$XDG_DATA_HOME/opencode` (when `XDG_DATA_HOME` set)
2. `$HOME/.local/share/opencode` (or `%USERPROFILE%`)
3. `$HOME/Library/Application Support/opencode`
4. `$LOCALAPPDATA/opencode` (when set)

For each existing base:

- List regular files whose name matches `/^opencode(?:-[A-Za-z0-9._-]+)?\.db$/` (e.g. `opencode.db`, `opencode-<suffix>.db`).
- If at least one database exists **and** `node:sqlite` loads, add every matching `.db` path and skip `storage/` for that base (`loadSqlite` is lazy via `require('node:sqlite')`; absence logs a warning and disables DB support).
- Otherwise, if `<base>/storage` exists, add that directory (legacy JSON layout).
- Missing/unreadable bases are ignored. A base can yield multiple DB sources; ordering follows `readdirSync` results.

Source type is chosen by path suffix: `source.endsWith(".db")` → SQLite; otherwise legacy JSON storage. Session IDs are validated by `/^[\w-]+$/` for DB session rows and `loadOpenCodeSession` / image-reference lookups.

## 3. Supported Source Formats

### 3.1 Current V2 SQLite schema (`session_v2` / `session_message` / `session_part`)

Detected when `sqlite_master` contains all three tables (`hasOpenCodeV2Tables`). Opened read-only; all rows are queried into memory per source. Queries:

```sql
-- sessions
SELECT id, project_id AS projectID, parent_id AS parentID, directory, title, slug,
       time_created AS created, time_updated AS updated
FROM session_v2 [WHERE id = ?] ORDER BY time_created;

-- messages
SELECT id, session_id AS sessionID, type, seq,
       time_created AS created, time_updated AS updated, data
FROM session_message
WHERE type IN ('user', 'assistant') [AND session_id = ?]
ORDER BY session_id, seq, time_created, id;

-- parts
SELECT session_id AS sessionID, message_id AS messageID, ordinal, type AS partType, data
FROM session_part [WHERE session_id = ?]
ORDER BY session_id, message_id, ordinal;
```

Decoding rules (`decodeV2Message`, `decodeV2Part`):

- `data` is JSON text; malformed/non-object rows are skipped. `time.created`/`time.completed` come from JSON `data.time` when numeric, else row `time_created`/`time_updated`.
- `type = 'user'` row becomes `{ id: row.id, sessionID, role: "user", agent: data.metadata.agent ?? data.agent, time }`. User text is **not** stored on parts by V2: if `data.text` is a non-empty string, a synthetic text part `{ id: "<msgId>:text", type: "text", text }` is added to that message only when no `session_part` rows already exist for the message.
- `type = 'assistant'` row becomes an assistant message preserving parsed fields (`agent`, `finish`, `tokens`, etc.), with `modelID` from `data.model.id` or `data.model.modelID`; when `data.model.providerID` exists, `model = { providerID, modelID }`. `role` is forced to `"assistant"`.
- Part rows decode `data` JSON, fall back `type` to column `partType`, and assign `id = "<messageID>:<ordinal>"`. For `type: "tool"`: `tool` falls back to `data.name`; `state` is normalized to `{ status?, input (object or {}), output (string; falls back to data.state.content) }`.
- Only session rows with ID matching `/^[\w-]+$/` are built. Session `parent_id` becomes `parentID` (non-empty different value becomes `Session.parentSessionId`).

### 3.2 Legacy SQLite schema (`session` / `message` / `part`)

Used when V2 tables are not all present. Schema tolerates older databases without `session.parent_id` (`PRAGMA table_info(session)` includes it only when present). Queries:

```sql
SELECT id, project_id AS projectID, [parent_id AS parentID,] directory, title, slug,
       time_created AS created, time_updated AS updated
FROM session [WHERE id = ?] ORDER BY time_created;

SELECT id, session_id AS sessionID, time_created AS created,
       time_updated AS completed, data
FROM message [WHERE session_id = ?] ORDER BY session_id, time_created, id;

SELECT id, session_id AS sessionID, message_id AS messageID,
       time_created AS created, time_updated AS completed, data
FROM part [WHERE session_id = ?] ORDER BY session_id, time_created, id;
```

- `message.data` and `part.data` are JSON objects; fields `id`, `sessionID`, `role`/`type`, `messageID`, `time` are overlaid from columns when absent/missing time values (`time.created`/`completed` fall back to row columns).
- Parts are grouped by `part.sessionID` and `part.messageID`. Tool/text/token fields follow the legacy OpenCode message/part JSON described below.
- Legacy `session.id` filter uses `/^[\w-]+$/`; malformed JSON rows are skipped.

### 3.3 Legacy JSON storage

When no usable DB exists for a base, `<base>/storage` is parsed:

```text
storage/session/global/<session-id>.json     # session metadata
storage/message/<session-id>/<msg-id>.json   # messages, one JSON object per file
storage/part/<msg-id>/<part-id>.json         # parts, one JSON object per file
```

- Session directory is scanned for all `*.json` files (or `loadOpenCodeSession(source, sessionId)` reads `<session-id>.json` only when requested with matching `sessionId`). Each message file under `storage/message/<sessionId>/` becomes a message; parts for each message are scanned from `storage/part/<messageId>/` into `Map<messageId, OcPart[]>`.
- `readJsonSafe` calls `assertTrustedPath`, reads the whole file and parses JSON; failures return `null` (file skipped). Directory listings use filesystem order (`fs.readdirSync`), not sorted; messages are later sorted by `time.created`; parts retain readdir order within a message.
- JSON shapes:
  - **Session** `OcSession`: `{ id, slug?, version?, projectID?, directory?, title?, parentID?, time?: { created?, updated? } }`.
  - **Message** `OcMessage`: `{ id, sessionID, role: "user"|"assistant", time?: { created?, completed? }, parentID?, modelID?, providerID?, mode?, agent?, cost?, tokens?: { input?, output?, reasoning?, cache?: { read?, write? } }, finish?, summary?: { title?, diffs?: { file?, path?, patch?, additions?, deletions? }[] }, variant?, model?: { providerID?, modelID? } }`.
  - **Part** `OcPart`: `{ id, sessionID, messageID, type: "text"|"tool"|"step-start"|"step-finish"|"compaction"|"file" (or other), text?, synthetic?, auto?, mime?, url?, tool?, callID?, state?: { status?, input?, output? }, tokens?, cost?, reason? }`.

### 3.4 Single-session and image-reference helpers

- `loadOpenCodeSession(source, sessionId)` validates the ID and parses one session (DB query with `WHERE id`/`session_id`, or the one legacy JSON session file). Not called by `CoachService` RPCs today.
- `readOpenCodeImageReferences(source, sessionId, requestId)` reads user-message image references (legacy JSON: message file must be role `user` and matching session, reads its parts; DB: joins `part` and `message` with `json_extract(message.data,'$.role')='user'`). **This DB query targets the legacy `part`/`message` tables only**; it is not exposed by any current RPC and is not used for V2 sources.

## 4. Session and Request Normalization

### 4.1 Message grouping and ordering

1. Session messages are sorted ascending by `time.created` (missing → 0). Sessions with no messages or no user messages produce no `Session` and are skipped.
2. `assistantMessagesByUser(messages)` makes one time-sorted pass: an assistant message with `parentID` equal to a user message ID belongs to that user message; otherwise it belongs to the most recent preceding user message. A late answer naming an earlier prompt is therefore attributed to the right turn.
3. Each user message creates one `SessionRequest`; all its assistant messages are aggregated.

### 4.2 Workspace and session fields

- `workspaceId = "opencode-" + rawSession.id`
- `workspaceName = basename(rawSession.directory)` when `directory` exists (backslashes normalized, trailing slashes stripped; last path segment), else `rawSession.title || rawSession.slug || "unknown"`.
- `CoachService.sync()` also builds a workspace map for analyzers: key = resolved `workspaceRootPath` if present else workspace name/id; ID = `opencode-<key>` (legacy prefixes are recognized in the helper for vendored code but never emitted by this parser); `{ id, name: workspaceName, path: workspaceRootPath ?? "" }`. `getWorkspaces` RPC instead returns analyzer workspaces keyed by `workspaceName` (top 5 recent first).
- Session: `sessionId = rawSession.id`, `location = "terminal"`, `harness = "OpenCode"`, `workspaceRootPath = rawSession.directory || undefined`, `parentSessionId = rawSession.parentID` when non-empty and different from own id, `hasDevcontainer = true` if `directory` starts `/workspaces/` or request edited/referenced files or terminal command lines contain `/workspaces/`.
- Timestamps: `creationDate = first user timestamp` else `rawSession.time.created` else `null`; `lastMessageDate = max assistant completion/creation timestamp` (fallback updated via latest request) else `rawSession.time.updated` else `null`.
- Workspace filter semantics in analyzers: a `workspaceId` filter matches `session.workspaceId === filter` or `session.workspaceName === filter` (so GUI workspace IDs, which are workspace names, filter correctly).

### 4.3 User request construction

`createRequest()` defaults (`src/core/parser-shared.ts`) plus OpenCode overrides:

| Field | Value |
|---|---|
| `requestId`, `userEventId` | User message `id` |
| `timestamp` | User `time.created` if > 0, else `null` |
| `messageText` | Concatenation of user `text` parts joined by `\n`, else `msg.summary.title`, else `""`; stored compacted to **16,000 chars** (75% head, 25% tail minus 64-char marker `[truncated N chars]`); `messageLength` keeps raw length |
| `responseText` | All assistant text parts plus synthetic fenced code blocks appended from successful write tools, joined by `\n`; stored compacted to **24,000 chars** (same algorithm); `responseLength` raw length |
| `replyText` | Assistant `text` parts only (no tool code blocks); removed only by upstream `stripSingleSession`, which the plugin does not call |
| `answerEvidence` | For each assistant message in order: `final` if it has non-whitespace text and `finish` is `stop`/`end_turn`; `legacy` if it has text, no `finish`, and no `tool` part; else `missing` |
| `agentName` / `agentMode` | `msg.agent || "OpenCode"` / `msg.agent || "build"` (both from the user message) |
| `modelId` | First assistant message's `modelID` (V2 decode supports `model.id`/`model.modelID`; legacy uses `modelID`, not `model.modelID`) |
| `toolsUsed` | Tool names from all assistant `tool` parts |
| `editedFiles` | If user message `summary.diffs` is an array (even empty), keys from diff file/path or parsed patch; otherwise unique union of tool-edited files and exact edit map keys |
| `referencedFiles` | Unique file paths from read-tool parts |
| `totalElapsed` | Latest assistant completion/creation timestamp minus user timestamp, when both exist |
| `variableKinds` | `{ image: count }` when user-message parts contain image references (`imageReferencesFromContent`), else `{}` |
| `investigationDelegations` / `webDomains` | Derived from tool name/input via `recordedInvestigation` / `recordedWebDomains`; domains deduplicated |
| `workType` | `classifyWorkType(compacted messageText)` from `helpers.ts` ordered patterns: bugfix → refactor → code review → test → docs → style → config → feature → other |
| `userCode` / `aiCode` | Fenced code blocks (` ```lang\n...``` `) extracted from first **128,000 chars** of message/response; language lowercased and normalized with `LANG_ALIASES`; block `loc` = trimmed content line count |

Tool handling (`applyOpenCodePart`):

- Write tools: `write`, `edit`, `create`, `patch`, `apply_patch`; read tools: `read`, `glob`, `grep`, `ls`, `find`.
- A tool part is considered succeeded when `state.status` is missing or `"completed"`; failed write tools are skipped (before edit recording).
- `patch`/`apply_patch`: patch text from `state.input.patch` or `state.input.input`; `parseApplyPatch` supports `*** Begin Patch`/`*** Add|Update|Delete File:`/`*** Move to:`, ordinary unified diffs (`---`+`+++` pair, `@@` hunks) and counts added/removed lines.
- File path from `input.filePath`, `input.file_path`, or `input.path`. For other write tools: replacement counts from `old_string`/`old_str` and `new_string`/`new_str` (line diff), or created content line count from `input.content`/`input.code`.
- Edited files recorded; code content (`input.content`, `input.code`, `input.new_string`, or `state.output`) is appended to the response as a fenced block using the file extension as language tag, so code blocks/LoC detection sees AI-written code.
- Read tools add their file path to `referencedFiles`.

### 4.4 Tokens, cache and context

OpenCode writes one assistant message per model call/step; `tokens.input` excludes cached tokens.

- `promptTokens` = sum over assistant messages with `tokens` of `input + cache.read + cache.write` (null when no assistant message logged tokens). `completionTokens` = sum of `output` (null when none logged).
- `cacheReadTokens`/`cacheWriteTokens`: `null` if no assistant message carried `tokens.cache`; otherwise numeric sums (0 allowed when cache reported with no hits/writes).
- `contextUsage`: `TurnContextAccumulator` fed each logged call as main stream `{ inputTokens: prompt, maxPromptTokens: null }`; result carries last/peak prompt and call count.
- `promptCache` / `callRowsWithoutCacheData`: built by `RequestCacheBuilder` over the request's assistant messages:
  - Messages with `tokens` but no `tokens.cache`: add a call row without cache data (`input = tokens.input`, stop-reason sample) when input > 0; not treated as uncached cache usage.
  - Messages with `tokens.cache`: `addCall("main", cacheModelName(modelID), { input: input+read+write, cacheRead, cacheWrite, outputs: stopReasonSample(finish === "length") })`; stop reason is `true` for `finish:"length"`, `false` for other non-empty finish, `null` when absent. First main call also records `addColdStart(missTokens(sample))`.
- `reasoningEffort`: `canonicalizeReasoningEffort(userMessage.variant)` else inferred from assistant `modelId` suffix.
- Note: `cost` and `reasoning` token fields from source are parsed but not mapped onto SessionRequest request cost fields; token types/credits use token fields and analyzer rates/estimates.

### 4.5 Edit deltas and LoC

- Per-request exact edit deltas from tool parts/summary diffs are accumulated in `FileEditLocMap`; when `parseOpenCodeSessions` receives an `EditLocIndex`, `mergeRequestEditLoc` stores them unless already present (authoritative summary diffs overwrite). **The plugin sync passes no `EditLocIndex`**, so exact edit-index deltas are discarded there; production LoC falls back to `aiCode` fenced blocks (including code appended from write tools). `summary.diffs` still determines `editedFiles` when present.

### 4.6 Human vs non-human turns and child sessions

`markOpenCodeTurns` applies `openCodeMessageNonHumanKind(userMessageParts)`:

1. Any part `type === "compaction"` with `auto === true` → `compaction` (user-typed `/compact` has `auto:false` and remains human).
2. All parts have `synthetic === true` and none has trimmed text equal to `"The following tool was executed by the user"` → `system` (OpenCode's generated continuation prompts; the user `!` shell marker stays human).
3. Otherwise undefined; if the session has `parentID` (child session created by a parent task tool), undefined becomes `subagent`.

`markNonHuman` sets `humanTurn=false` / `nonHumanKind` on the request. `createRequest` marks curiosity as `{ kind: "excluded" }` only when `nonHumanKind` is set; human turns get whatever the global curiosity detector returns. The plugin never calls `setCuriosityDetector`, so human turns carry no `analyzed` signal and the Curiosity analyzer counts them as unscanned.

### 4.7 Images and memory stripping

- Image count comes from `imageReferencesFromContent` over user-message parts: part types `image`, `input_image`, `local_image`, or `file` with image MIME or image URL/path. Only count is stored in `variableKinds.image`; image bytes are not decoded during sync.
- Core image-loading safety limits (used only if the image helpers are invoked): max 4 images/request, 10 MB/image, magic-byte sniff of PNG/JPEG/GIF/WebP/BMP/AVIF, SVG rejected, local regular files only, remote/UNC/traversal rejected. The plugin has no RPC exposing image bytes.
- `stripSingleSession` (500-char message preview, empty response, no `replyText`/todo/wait text) is **not** called by the plugin; requests retain compacted message/response text (≤16k/≤24k) and replyText in memory.

## 5. Limits and Failure Handling

Parser-level limits and behaviors relevant to OpenCode:

| Area | Current behavior |
|---|---|
| File size cap | `MAX_FILE_SIZE = 50 MB` exists in `parser-shared.ts` for upstream readers, but `parser-opencode.ts` uses `readFileSync` directly for legacy JSON with **no size cap** and `node:sqlite` for DBs with no query/window limit |
| Stored text | `messageText` ≤16,000 chars, `responseText` ≤24,000 chars (head 75% + marker + tail); code-block scan only first 128,000 chars |
| Truncation marker | `\n\n[truncated <N> chars]\n\n`; original lengths retained in `messageLength`/`responseLength` |
| DB access | `node:sqlite` read-only, optional lazy load; Node ≥22 required; queries load full result sets; each table query failure logs a warning and returns `[]` |
| IDs | DB session IDs must match `/^[\w-]+$/`; `loadOpenCodeSession`/image helper validate session/message IDs similarly |
| Malformed rows | DB JSON parse/object failures skip that row; legacy JSON read/parse failures return `null` and skip file silently (no parse-warning list) |
| Session/workspace dedupe | Session skipped if no ID/messages/user turns; requests only one per user message; assistant messages grouped by `parentID`/preceding user |
| Ordering | DB sources return sessions `ORDER BY time_created`; legacy JSON sources follow `readdirSync` order; `CoachService.sync()` concatenates parsed sessions per source in `sources` order. Within a session requests follow time-sorted user messages; assistant/turns grouped as above; list RPCs sort as needed (e.g. session list by lastMessageDate desc) |
| Edits/tools | Write tool success required unless status undefined; unknown tool names still counted in `toolsUsed`; failed write tool still listed in `toolsUsed` |
| Prompt cache caps | `RequestCacheBuilder` keeps ≤12 model rows per stream (`MAX_ROWS = 12`, overflow goes to `other`); upstream turn schemas cap compactions 20 and subagent runs 50 per turn |
| Curiosity | NLP detector not installed in plugin sync → human turns have no analyzed signal; non-human turns are `excluded` |
| Context/workspace scans | Config health scans workspace roots only when resolved and existing; workspace files read fresh on each call; file snippets truncated (context review payload default 3000 chars/file); config file list is the fixed set of known patterns in `config-health-helpers.ts` (`AGENTS.md`, instruction/prompt/agent/skill markdown directories, hook settings) |
| Rule/metric loading | Max 200 files per directory; built-in 45 rules and 10 metrics; personal/project files require trust approval; rejected file hidden while path+hash matches rejection |

## 6. Analytics Data Inputs and Summaries

- `sync()` creates `Analyzer(sessions, undefined, workspaces)`. Analyzer filters by `DateFilter` (`fromDate`, `toDate`, `workspaceId`) and strips no further harness data itself; OpenCode requests all have `harness = "OpenCode"`. RPC wrappers remove `byHarness`, `dailyByHarness`, `dailyRemovedByHarness` from daily activity and code production outputs; DSL `harness` field is removed from schema/explorer/playground; rules still evaluate with internal OpenCode tagging.
- Token/credit analytics use message token fields and `src/core/consumption`/model rate tables; results are local estimates. `getOutputData.burndown` uses `monthlyTokenBudget` from `~/.ai-engineer-coach/settings.json`, current month, `sku: "pro"`, and ignores workspace filter when computing burndown.
- Summary export (`getSummaryExport`) builds schemaVersion 1 JSON + Markdown from stats, code production, daily activity, work-life balance, flow state, anti-patterns, and Timeline autonomy counts (no prompt/session names; top 10 languages/anti-patterns; top flow suggestions 5; not-evaluated rules listed).
- Timeline labels/session names are produced by existing label scrubbing/analysis; tool `timeline` uses formatter masking and the timeline `date` argument validates calendar date.

## 7. Documentation Notes

- The upstream PRD/appendix describes a multi-source parser, parse worker/shard/cache architecture and another host's surfaces. This OpenCode plugin does **not** run those paths: it calls only `parser-opencode.ts` directly in `CoachService.sync()`, has no cache/worker, and uses only OpenCode discovery.
- Legacy JSON fixture data (`fixtures/opencode/storage/`) exists for manual/parser use, but the current test suite exercises SQLite fixtures (`fixtures/opencode/opencode.db` and `fixtures/opencode-v2/opencode.db`) through `CoachService`; no unit test currently loads the legacy JSON storage fixture.
- The parser's `imageReferencesFromContent` count is not capped to 4 during parsing; the 4-image/10 MB limits apply to image-loading helpers that the GUI does not invoke.
