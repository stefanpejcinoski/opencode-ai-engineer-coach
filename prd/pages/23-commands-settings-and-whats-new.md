# 23. Commands, Settings and Persistence

> **Section:** OpenCode Desktop plugin contribution surface — native titlebar/commands, GUI Store preferences, server file-backed settings and rule trust, plugin setup
> **Route key / command / participant:** GUI commands `open` (`AI Engineer Coach: Open dashboard`, slash `/coach`) and `open-window` (`AI Engineer Coach: Open dashboard window`); titlebar item `coach`; panel `dashboard`; window `dashboard-window`; server agent commands `coach-summary`, `coach-improve`, `coach-flow` (page 21); settings/trust RPCs `setTokenBudget`, `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`, `updateRuleThreshold`
> **Source files:** `packages/opencode-plugin/gui/plugin.toml`, `gui/init.ts`, `gui/host.ts`, `gui/host-types.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/page-rules.ts`, `gui/page-output.ts`, `src/index.ts`, `src/rpc.ts`, `src/coach-service.ts`, `src/trust-store.ts`, `src/core/rule-trust.ts`, `src/core/rule-loader.ts`, `src/llm.ts`, `README.md`, `packages/opencode-plugin/README.md`; tests `packages/opencode-plugin/tests/gui-init.test.mjs`, `tests/gui-host.test.ts`, `tests/gui-rpc.test.ts`, `tests/coach-service.test.ts`, `tests/index.test.ts`, `tests/llm.test.ts`
> **Host availability:** OpenCode Desktop native GUI (`@opencode/plugin` window contract `1.22`) plus the OpenCode server plugin. There are no separate editor-extension commands, configuration contributions, activity-bar view, output channel, or What's New machinery in the current OpenCode plugin.

## Overview

The OpenCode plugin exposes two native GUI commands and one titlebar item that open the Coach dashboard in the session side panel or in a detached window. There is no separate application settings page yet: the plugin contributes no `AddSettingsPage`/`AddSetting` entries and no What's New / release-notes flow.

State is split across two persistence mechanisms:

1. **GUI view preferences** — stored through OpenCode's `Store` service under a single key (`ai-engineer-coach.preferences.v1`), with graceful fallback to `system.Preferences` and safe degradation if optional host services are absent. Persisted keys are `page`, `contextTab`, `levelTab`, and `outputTab`.
2. **Server-side local files** — `~/.ai-engineer-coach/settings.json` for the monthly token budget, and `~/.ai-engineer-coach/rule-trust.json` for rule/metric trust approvals and rejections. Additional explicit actions write personal rules (and existing project rule files) under `~/.ai-engineer-coach/rules/` or `<workspace>/.ai-engineer-coach/rules/`, share-card PNGs under `~/Downloads/`, and explicitly installed catalog items under `~/.config/opencode/`.

No telemetry, no background network, and no writes to OpenCode session data occur. LLM availability and model configuration are host-provided; the plugin has no settings UI for choosing a model yet.

## Layout and Regions

Native OpenCode Desktop surfaces contributed by the GUI plugin half:

- **Titlebar item** (`ctx.AddTitlebarItem`): id `coach`, `alwaysInTitlebar: true`, label **Coach**, tooltip/title **AI Engineer Coach**, icon `graduation-cap`, `busy` reflects local loading/refreshing. Clicking opens the default target.
- **Command palette / slash commands** (`ctx.AddCommand`):
  - `open` — title `AI Engineer Coach: Open dashboard`, slash `{ name: "coach" }` (types `/coach`), opens default target.
  - `open-window` — title `AI Engineer Coach: Open dashboard window`, opens the detached window directly.
- **Session side panel** (`ctx.AddPanel`): id `dashboard`, title **Coach** (page 24).
- **Detached window** (`ctx.AddWindow`): id `dashboard-window`, title **AI Engineer Coach**, 1200×820, minimum 720×480 (page 24).
- **Rules page “Local Rules & Trust” panel:** layer counts, pending local rule/metric cards with preview and **Approve** / **Reject** buttons, approved paths with **Revoke** buttons, and inline success/error status.
- **Output → Burndown → Monthly Budget:** numeric token-budget field and **Save budget** button, with “Stored locally in ~/.ai-engineer-coach/settings.json.” note.
- **Level Up → Share:** copyable summary text and **Download PNG card** action writing to `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png`.
- **Plugin approval (host-owned):** installed plugins are approved/reloaded in OpenCode **Settings → Extensions → Plugins**; the plugin declares capabilities `server-rpc` and `windows` in `plugin.toml`.

Absent in this version (explicitly deferred): settings page, model-selection setting/UI, What's New/release-notes notification and changelog viewer, build/version footer or build-info display, output/log channel, dedicated Export Summary command/folder picker, separate Reload command (the dashboard header has **Sync**), and rule-review command (review lives in the Rules page trust panel).

## Controls and Fields

### GUI commands and titlebar item

| Surface | ID | Title / label | Behavior |
|---|---|---|---|
| `AddTitlebarItem` | `coach` | label `Coach`; title `AI Engineer Coach`; icon `graduation-cap`; `alwaysInTitlebar: true` | `run()` calls `openDefault()`; `show().busy` = `Server.IsLocal() && coachBusy(controller.state())` |
| `AddCommand` | `open` | `AI Engineer Coach: Open dashboard`; `slash: { name: "coach" }` | `run()` calls `openDefault()` |
| `AddCommand` | `open-window` | `AI Engineer Coach: Open dashboard window` | `run()` calls `Windows.Open("dashboard-window")` |

`openDefault()` routing:

| Condition | Target |
|---|---|
| `Sessions.Routed()` is truthy (a session is open/routed) | `Layout.TogglePanel("dashboard")` (toggles the session side-panel tab) |
| No routed session | `Windows.Open("dashboard-window")` (opens detached dashboard window) |

`open-window` always opens the detached window regardless of routed session. Titlebar/command `busy` is false on a remote server (`Server.IsLocal()` false). `coachBusy(state)` is true when the shell or current page is loading or refreshing.

### Server agent slash commands

The server plugin also registers `coach-summary`, `coach-improve`, and `coach-flow` via `ctx.command.transform` (see page 21 for descriptions, default prompts, tool-guidance suffix, and `session.prompt` behavior). These are separate from the GUI `/coach` command.

### GUI Store preferences (`gui/host.ts` + `gui/app.ts` + `gui/init.ts`)

`createPreferences(store)` uses OpenCode `Store`:

- Key: `ai-engineer-coach.preferences.v1`.
- Default value: `{}`.
- `get(name, fallback)` returns `data[name]` when present, else fallback; non-object stored data is ignored by `set`.
- `set(name, value)` reads current object, merges `{ ...base, [name]: value }`, and writes it back without clobbering other keys.

`createHostSystem` chooses `createPreferences(sources.store) ?? sources.system.Preferences` so the plugin degrades to the host system preferences adapter when `Store` is unavailable, and omits `Preferences` entirely when neither exists.

| Preference key | Default | Validation / allowed values | Set when | Restored when |
|---|---|---|---|---|
| `page` | `dashboard` (`init.ts` `get("page", "dashboard")`) | `isCoachPage` checks membership in `PAGE_DESCRIPTORS` (13 pages); `init.ts` only restores saved page if valid and not `dashboard`; invalid falls back to default | `actions.navigate(page, group)` sets `preferences?.set("page", page)` | Plugin window setup in `init.ts`: valid non-dashboard saved page applied via `controller.setPage(savedPage)`; dashboard is already the default |
| `contextTab` | `quality` | `quality`, `management`, `cache`, `token-types`; invalid saved value ignored | `actions.setContextTab(tab)` | `createCoachApp` initialization |
| `levelTab` | `learning` | `learning`, `achievements`, `sdlc`, `share`; invalid saved value ignored | `actions.setLevelTab(tab)` | `createCoachApp` initialization |
| `outputTab` | `code` | `code`, `tokens`, `burndown`; invalid saved value ignored | `actions.setOutputTab(tab)` | `createCoachApp` initialization |

Not persisted in GUI preferences: selected date range (`7d`/`30d`/`90d`/`all`, default `30d`), workspace filter, search text, open collapsible rows, copied state, transient messages, rule/playground/explorer editor contents, or per-window filter state. `Preferences` lives in OpenCode's Store; exact physical storage is host-owned.

### Host system services (`gui/host.ts`)

`createHostSystem({ system, store, dialog, toast })` builds the `AppSystem` used by the GUI app:

| AppSystem member | Source | Behavior / degradation |
|---|---|---|
| `CopyText(text)` | `system.CopyText` | Pass-through; used by Share copy action |
| `OpenExternal(url)` | `system.OpenExternal` | Pass-through; app validates URL is `https://`, has a non-empty authority, no `@` userinfo, and no control characters before calling |
| `Preferences` | `createPreferences(store)` else `system.Preferences` | Undefined when neither available; UI skips persistence |
| `Confirm({title,message,confirmLabel})` | `Dialog.ConfirmAsync` if available else `system.Confirm` | Maps `message` → `body` (only if present) and `confirmLabel`; used e.g. before Reject rule file; absent → reject proceeds without confirmation |
| `Prompt({title,message,placeholder})` | `Dialog.PromptAsync` if available else `system.Prompt` | Maps `message` → `body`, `placeholder`; result `null`/`undefined` normalized to `null` |
| `Toast(title, description?, tone?)` | `Toast.Success` / `Error` / `Info` by tone (`success`/`error`/default `info`) else `system.Toast` | Absent → toast is skipped (inline status messages remain) |

Required host services used in `init.ts`: `Server`, `Layout`, `Windows`, `Sessions`, `System`. Optional services fetched via `optionalService` (catching throws): `Store`, `Dialog`, `Toast`.

### Server settings file: `~/.ai-engineer-coach/settings.json`

Path: `path.join(home, ".ai-engineer-coach", "settings.json")` where `home = process.env.HOME || process.env.USERPROFILE || os.homedir()`. `CoachService` accepts a `settingsFile` override for tests.

| Field | Type | Default | Validation / behavior |
|---|---|---|---|
| `monthlyTokenBudget` | number (non-negative) | `0` when missing/invalid/negative | `getTokenBudget()` reads JSON object, returns value only when finite number `>= 0`, else `0`. `setTokenBudget({ budget })` accepts a number or a non-empty string with commas, underscores, and whitespace stripped; rejects non-finite or negative with `{ ok: false, error: "Invalid token budget: expected a non-negative number" }` |
| Other keys | unchanged | — | `setTokenBudget` reads existing object, updates `monthlyTokenBudget`, preserves unrelated keys, creates parent directory, writes pretty JSON with 2-space indent + trailing newline. Read/parse failures act as `{}`. |

GUI Burndown action (`saveTokenBudget(raw)` in `app.ts`): strips `[_\\s,]` per the RPC layer, validates `Number.isFinite(budget) && budget >= 0`; local error `Enter a non-negative monthly token budget.`; during save shows `Saving token budget…`; calls RPC `setTokenBudget` with `{ budget }`; on success shows `Monthly token budget set to ${budget.toLocaleString()}.`, clears the editor, invalidates the cached `output` page so Burndown reloads with the new budget; on RPC `ok:false` shows its error or `Could not save token budget.`; exceptions show the error message. The saved budget feeds `getOutputData().burndown.budget`.

### Server trust file: `~/.ai-engineer-coach/rule-trust.json`

Path: `path.join(home, ".ai-engineer-coach", "rule-trust.json")` (`getRuleTrustPath()`), overridable via `CoachService({ trustFile })`. `createFileTrustStore` is a file-backed Memento:

- `get(key, defaultValue)` parses JSON; missing/malformed/non-object file returns `{}`; returns value when key exists, else default.
- `update(key, value)` re-reads current file, sets key, creates parent directory, writes pretty JSON + trailing newline. Writes are best-effort read-modify-write (not locked/atomic; treat as a single-user local store).
- Storage keys inside the JSON file:
  - `aiEngineerCoach.ruleTrust.v1`: approval map `{ [canonicalPath]: { hash: sha256Hex, approvedAt: epochMs } }`.
  - `aiEngineerCoach.ruleTrust.rejected.v1`: rejection map `{ [canonicalPath]: sha256Hex }`.

Trust semantics (`src/core/rule-trust.ts` + `CoachService`):

- Canonical path = `path.resolve(filePath)`, lowercased on `win32`; legacy raw-path approvals are also accepted/removed.
- `hash = sha256(content, utf8)`; an approval matches only when stored hash equals current file content hash, so editing a file invalidates prior approval.
- `reloadLocalRules()` clears the in-memory pending list, recreates the trust gate from the file store, loads personal rules through the gate, clears/loads project rules for each existing workspace root (`workspaceRootPath` from synced sessions plus configured roots; reads only `*.md` under `<root>/.ai-engineer-coach/rules`), clears/loads personal and project metric files through the same gate, then hides rejected pending entries whose path+hash match the persisted rejection map.
- Rule layers: built-in (shipped), personal (`~/.ai-engineer-coach/rules/`), project (`<workspace>/.ai-engineer-coach/rules/`). Precedence: project overrides personal overrides built-in by rule ID. Metrics: personal `~/.ai-engineer-coach/metrics/`, project `<workspace>/.ai-engineer-coach/metrics/`. File cap per directory: 200 (`warnCore` when exceeded).
- Saved personal/project rules are parse-validated; `saveRule` writes only inside the personal rules dir or an existing personal/project rule file path (checked with `isPathUnder` or project `.ai-engineer-coach/rules/*.md` path shape), refuses writes outside rules directories, and creates parent directories.
- Trust UI on Rules page (`gui/page-rules.ts` section **Local Rules & Trust**, shown when pending/approved/layers data exists):
  - Layer summary line: `built-in: N rule(s) (directory) · personal: N rule(s) (directory)` and project layer when first workspace root is known.
  - Empty pending text: `No local rule files are waiting for approval.`
  - Pending card: layer badge, monospace file path, **Approve** primary button, **Reject** ghost button, optional markdown preview code block (max 8 lines; server sends first 400 chars).
  - Approved list: heading `Approved local rules`, path, **Revoke** button.
  - Inline success/error status (`trustMessage` / `trustError`).
  - Action feedback messages: `Rule approved.`, `Rule rejected.`, `Rule approval revoked.`, or RPC error; success also emits toast `Rule approved` / `Rule rejected` / `Rule approval revoked`.

### Other local files written

| Path | Purpose | Trigger | Safety / notes |
|---|---|---|---|
| `~/.ai-engineer-coach/rules/<id>.md` | Saved personal rule markdown | Rules page Save / Rule Playground save (RPC `saveRule`) | Parse validation before write; path constrained under rules dirs; write adds pending entry for approval |
| `<workspace>/.ai-engineer-coach/rules/<id>.md` | Updated existing project rule | Rules page Save on an existing project rule | Existing `sourceFilePath` validated as project rule path shape; else refuses |
| `~/.ai-engineer-coach/settings.json` | Monthly token budget | Burndown **Save budget** (`setTokenBudget`) | Non-negative number validation |
| `~/.ai-engineer-coach/rule-trust.json` | Approvals + rejections | Trust panel actions / threshold update | SHA-256 content binding; malformed file tolerated |
| `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` | Share card PNG | Level Up → Share **Download PNG card** (`exportShareCard`) | `downloadDir` override in tests; creates directory; error returned as `{ ok:false, error }` |
| `~/.config/opencode/skills/<skill-id>/` | Installed community skill folder (`SKILL.md` + supporting files) | Skill Finder catalog **Install** (`installCatalogItem`) | Explicit action; catalog path validation; HTTPS raw fetches only; ≤5 MiB/file, ≤12 MiB and 200 files per skill; path traversal rejected |
| `~/.config/opencode/agents/<slug>.md` | Installed agent (`description`, `mode: subagent`) | Same | Same validations; catalog-specific fields stripped |
| `~/.config/opencode/AGENTS.md` | Installed instruction block (marker-delimited, idempotent per slug) | Same | Same validations; preserves existing file content |

Session data is read-only. No cache directory is created by the OpenCode plugin for its own analysis (in-process `Analyzer`), and there is no telemetry/background log file.

### Model / LLM availability (no settings page yet)

- `detectLlmAvailability(ctx)` returns true only if `ctx.experimental.generate.text` is a function and `ctx.model.default()` resolves with truthy `.data`; failures return false.
- Server plugin setup sets `CoachService` `llmAvailable` and a generator `generateCoachText` when available; `getCapabilities()` returns `{ host: "opencode", llm: boolean }`.
- `generateCoachText(ctx, prompt, model?)` model precedence: explicit `model` argument → `ctx.options.model` (string `"providerID/id"` or object `{ providerID, id | modelID, variant? }`) → `ctx.model.default()` resolved `{ providerID, id }`. Missing generator throws `LLM generation is unavailable in this OpenCode host`; missing resolved model throws `No default model is available`.
- Every prompt is passed through `redactSecrets(prompt)` before `ctx.experimental.generate.text({ prompt, model })`.
- No GUI settings page, no `aiEngineerCoach.model` setting, no per-action model override, and no model label on AI actions yet; the `coach` agent chat uses the OpenCode host's selected model. See gap spec S16.

## Data Displayed

### Setup / capabilities

- `initialize` RPC returns `{ protocolVersion: 1, engineVersion: "in-process" }`.
- `sync` RPC parses OpenCode session sources with `parseOpenCodeSessions` (per-source errors logged with `console.error`), constructs `Analyzer`, sets `synced = true`, calls `reloadLocalRules()`, and returns `{ sessions: number }`.
- `getCapabilities` returns `{ host: "opencode", llm: boolean }`.
- Plugin setup emits RPC progress event `{ phase: 5, pct: 100, detail: "Coach ready" }` once after handler registration. Other progress phases are not emitted by the current server setup.

### Build / version / release notes

No build-info UI, no `dist/build-info.json`, no output channel, and no What's New view are exposed by the OpenCode plugin. `src/core/whats-new.ts` and `src/core/build-info.ts` exist as vendored core helpers but have no OpenCode glue or runtime callers. `plugin.toml` carries static `version = "0.1.0"`; `package.json` version is `0.1.0`.

### Persistence state examples

`~/.ai-engineer-coach/settings.json`:

```json
{
  "monthlyTokenBudget": 500000000
}
```

`~/.ai-engineer-coach/rule-trust.json`:

```json
{
  "aiEngineerCoach.ruleTrust.v1": {
    "/home/user/.ai-engineer-coach/rules/my-rule.md": {
      "hash": "<sha256 hex>",
      "approvedAt": 1766000000000
    }
  },
  "aiEngineerCoach.ruleTrust.rejected.v1": {
    "/home/user/.ai-engineer-coach/rules/blocked.md": "<sha256 hex>"
  }
}
```

GUI Store preference object (opaque to OpenCode; plugin reads/writes through `Store`):

```json
{
  "page": "rules",
  "contextTab": "management",
  "levelTab": "learning",
  "outputTab": "burndown"
}
```

## Interactions

### Plugin setup and activation flow

1. OpenCode loads the server plugin export `.` (`src/index.ts`) and GUI plugin half `./gui-experimental` (`gui/plugin.toml`).
2. `Plugin.define({ id: "ai-engineer-coach", setup(ctx) })` creates `CoachService` (loads built-in rules/metrics lazily, sets trust store + settings path) and runs `detectLlmAvailability(ctx)`, then wires `setLlmAvailable` / `setLlmGenerator` when available.
3. Registers tools, agent, and commands in order; each wrapped in `try/catch` (error logs `coach surface registration failed:`). Missing host transforms cause silent early return.
4. Registers 50 `CoachRpc` handlers with `ctx.rpc.register(CoachRpc, handlers)`; emits `progress` ready event.
5. GUI window half setup (`plugin.defineWindow`) builds host system adapter, controller, editors, app; restores saved `page` preference if valid/non-dashboard; registers panel, window, titlebar item, two commands.
6. First render calls `controller.ensureLoaded()` which calls RPC `sync`, then `getWorkspaces`, `getCapabilities`, and current page data.

### Token budget save scenario

| Step | Behavior |
|---|---|
| Trigger | User enters value in Burndown **Monthly Budget** field and presses **Save budget** or submits field |
| Validation | GUI strips commas/underscores/whitespace; non-finite or negative → inline error `Enter a non-negative monthly token budget.`; no RPC |
| Request | Inline `Saving token budget…`; RPC `setTokenBudget { budget }` |
| Server | Re-reads `settings.json`, sets `monthlyTokenBudget`, writes pretty JSON + newline, preserves other keys; invalid → `{ ok:false, error }` |
| Success | Inline `Monthly token budget set to N.`; clears editor; invalidates `output` page cache so Burndown refetches; budget appears in `getOutputData().burndown.budget` |
| Failure | RPC `ok:false` shows server error or `Could not save token budget.`; thrown error shows message |

### Rule trust scenarios

| Scenario | Trigger | Behavior | Success | Failure / edge |
|---|---|---|---|---|
| New/modified local rule or metric | `sync` reloads layers; file's hash not in approval map | Loader skips file; gate queues pending entry (filePath, layer, kind, hash, content) | Shown in **Local Rules & Trust** with preview; loader returns in-memory pending list | Edits invalidate approval; old approval hash no longer matches |
| Pending appears in UI | Rules page loads `getRules` + `getRuleCoverage` + `getRuleTrust` in parallel (`getRuleTrust` errors fall back to empty trust) | Pending cards and layer info render | User can Approve/Reject | If `getRules` fails page shows error/retry |
| Approve | User clicks **Approve** | RPC `approveRuleFile { filePath }`: find pending entry, write approval map entry with hash/approvedAt, delete any rejection entry for canonical path, remove pending, call `reloadLocalRules()` | Returns `{ ok:true }`; toast `Rule approved`; inline `Rule approved.`; Rules page invalidated/reloaded; rule/metric loads | Unknown path → `{ ok:false, error: "No pending rule file with that path" }`; shown as inline error, no toast |
| Reject | User clicks **Reject**; optional host Confirm `{ title: "Reject rule file?", message: "Keep <path> blocked until its contents change.", confirmLabel: "Reject" }`; cancel aborts | RPC `rejectRuleFile { filePath }`: store rejection map `[canonicalPath] = entry.hash`, remove pending, do not reload (stays hidden until next reload) | Returns `{ ok:true }`; toast `Rule rejected`; inline `Rule rejected.`; Rules page invalidated | Rejected file remains hidden across `sync()` while content hash unchanged; editing content produces new hash, re-enters pending. If no confirm service, proceeds without confirmation |
| Revoke | User clicks **Revoke** on approved path | RPC `revokeRuleFile { filePath }`: validate non-empty string, remove approval keys (canonical + legacy raw), `reloadLocalRules()` | Returns `{ ok:true }`; toast `Rule approval revoked`; inline `Rule approval revoked.`; file becomes pending again if still present and unapproved | Empty path → `{ ok:false, error: "Invalid rule file path" }` |
| Save new rule | Rules page Save / Playground save | RPC `saveRule { markdown, ruleId? }`: parse-validate, resolve target within personal rules dir or existing personal/project rule file, write file, add pending entry (current hash/content), register rule in memory, return `{ ok:true, filePath }` | UI shows `Saved to <path>`; rule saved pending for future reloads | Current behavior registers the rule in the active in-memory engine immediately while also queuing pending; on next reload it requires approval. Invalid markdown returns `{ ok:false, error: "Failed to parse rule. Check frontmatter and detection logic." }` |
| Update threshold | Rules page threshold slider action | RPC `updateRuleThreshold { ruleId, key, value }`: validate, patch source, write target (`personal` or existing personal/project path; else personal dir), **approve the patched file automatically**, reload rules, update thresholds; returns `{ ok, thresholds, source }` | UI shows `Threshold <key> updated.` + toast `Threshold updated`; source editor updated | Known gap: threshold write auto-approves rather than queuing review. Invalid/unknown rule/parse failure returns `{ ok:false, error }` |
| Project rules | Synced sessions/workspaces provide existing roots | `reloadLocalRules` scans `<root>/.ai-engineer-coach/rules/*.md` (and metrics) and applies same trust gate | Approved project rule loads | No explicit per-workspace opt-in gate in current code (`setWorkspaceTrustProvider` defaults to trusted; `CoachService` does not set a provider). Gap S2 tracks per-workspace opt-in |
| No workspaces/root | No synced sessions/configured roots | Project layer not scanned; personal layer still loads | `getRuleTrust().layers` reports built-in/personal only (layers info uses first workspace root when available) | — |

### Preferences scenario

| Scenario | Behavior |
|---|---|
| Navigate pages | `actions.navigate(page, group)` updates state and `preferences.set("page", page)`; if same page bumps UI; otherwise `controller.setPage(page)` loads/fetches page if needed and saves |
| Reopen plugin surface | `init.ts` reads `get("page", "dashboard")`; if valid and not `dashboard`, sets page before first render; tabs restored at app creation if valid |
| Invalid stored page/tab | Ignored; defaults `dashboard`, `quality`, `learning`, `code` |
| No Store service | Falls back to `system.Preferences` if present, else no persistence (feature still works) |
| Missing Dialog/Toast | Actions still run; reject proceeds without confirm; inline status messages still show; toasts skipped |
| Remote server | `renderSurface` returns remote notice (`AI Engineer Coach analyzes local OpenCode data only.`); no RPC/spawn; titlebar busy false; preferences not relevant |

## API and Data Dependencies

| OpenCode host API / plugin function / file | Trigger | Params | Returns / effect | Notes |
|---|---|---|---|---|
| `ctx.AddTitlebarItem({ id:"coach", alwaysInTitlebar:true, show, run })` | GUI window setup | — | titlebar item | `show()` returns `{ label, title, icon, busy }` |
| `ctx.AddCommand({ id:"open", title, slash:{name:"coach"}, run })` | GUI window setup | — | command palette + `/coach` slash | calls `openDefault()` |
| `ctx.AddCommand({ id:"open-window", title, run })` | GUI window setup | — | command palette | calls `Windows.Open("dashboard-window")` |
| `Sessions.Routed()` / `Layout.TogglePanel("dashboard")` / `Windows.Open("dashboard-window")` | `openDefault()` / `open-window` | — | opens/toggles surface | Routed truthy → panel; otherwise window |
| `Store.Value("ai-engineer-coach.preferences.v1", {})` | `createPreferences` | key, default | `Get()`/`Set()` | Holds `page`, `contextTab`, `levelTab`, `outputTab`; merges keys |
| `Dialog.ConfirmAsync` / `Dialog.PromptAsync` | `createHostSystem` | mapped opts | boolean / string\|null | `message`→`body`, `confirmLabel`, `placeholder`; fallback to system adapter |
| `Toast.Info/Success/Error` | `createHostSystem` | title, description | — | maps tone `info`/`success`/`error` |
| `System.CopyText` / `System.OpenExternal` | app actions | text / validated https URL | — | `openExternal` URL validation in app |
| `config/plugin.toml` + package `.` / `./rpc` / `./gui-experimental` | OpenCode plugin load | — | server/GUI plugin parts | capabilities `server-rpc`, `windows`; contract `1.22` (page 24) |
| `CoachService.setTokenBudget` / `getTokenBudget` | RPC `setTokenBudget`, `getOutputData` | `{ budget }` | `{ ok, budget?, error? }` / number | Reads/writes `~/.ai-engineer-coach/settings.json` `monthlyTokenBudget` |
| RPC `getRuleTrust` | Rules page load | — | `{ pending:[{filePath,layer,kind,hash,preview}], approved:[{filePath,approvedAt}], layers }` | Pending preview first 400 chars; layers info via `getRuleLayerInfo(firstWorkspaceRoot)` |
| RPC `approveRuleFile` / `rejectRuleFile` / `revokeRuleFile` | Trust panel actions | `{ filePath }` | `{ ok, error? }` | File-backed Memento writes; reload rules on approve/revoke |
| RPC `saveRule` / `updateRuleThreshold` | Rules/Playground actions | markdown/ruleId; ruleId/key/value | `{ ok, filePath?, error? }`; `{ ok, thresholds?, source?, error? }` | Validation + path safety; write files under rules dirs; addPending; threshold auto-approve limitation |
| `sync()` / `reloadLocalRules()` | RPC `sync` | — | `{ sessions }` | Parses OpenCode sessions and reloads gated personal/project rules + metrics |
| `detectLlmAvailability` / `generateCoachText` | Server plugin setup / explicit LLM RPCs | ctx; prompt, model? | boolean; text | Checks `ctx.experimental.generate.text` + `ctx.model.default()`; redacts prompt; model precedence explicit → `ctx.options.model` → default |
| `createFileTrustStore` / `getRuleTrustPath` | CoachService constructor | trustFile? | Memento | `~/.ai-engineer-coach/rule-trust.json` |
| `extension catalog install` (`installCatalogItem`) | Skill Finder explicit Install | `{ path, kind, title }` | `{ ok, kind?, path?, directory?, filename?, files?, message?, error? }` | Writes `~/.config/opencode/skills/<skill-id>/`, `agents/<slug>.md`, or an `AGENTS.md` block with path validation |
| `exportShareCard` | Share page Download PNG card | filter | `{ ok, path?, filename?, bytes?, error? }` | Writes `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` (or configured download dir) |

## Page Relationships

- **Commands/titlebar** open the native surface described on [24. Native OpenCode Desktop Host](./24-canvas-host.md): session side panel (`dashboard`) when a session is routed, or detached window (`dashboard-window`) otherwise. `open-window` always opens the window.
- **Server slash commands** `coach-summary` / `coach-improve` / `coach-flow` and the `coach` agent are documented on [21. Conversational Coaching](./21-chat-participant.md); `coach_*` tools on [22. Language Model Tools](./22-language-model-tools.md).
- **Rules page trust panel** persists approvals/rejections used by the rule engine that powers Anti-Patterns, Rules, Rule Playground, and Data Explorer; `getRuleTrust` is fetched alongside `getRules`/`getRuleCoverage` by the shell controller.
- **Output → Burndown** reads `monthlyTokenBudget` from `~/.ai-engineer-coach/settings.json` via `getOutputData`; saving budget invalidates the cached Output page.
- **Level Up → Share** uses `CopyText` and `exportShareCard`; Summary export exists as RPC `getSummaryExport` (Markdown/JSON text payload) rather than a folder-writing command/UI in this version (page 25).
- **Plugin capabilities/approval** (`server-rpc`, `windows`) and GUI host services are wired by `plugin.toml`/`init.ts` (page 24); plugin reload happens through OpenCode **Settings → Extensions → Plugins** rather than a plugin command.
- **Deferred surfaces:** What's New/release notes, settings page/model selection, build info/footer, output channel, dedicated export/reload/review-local-rules commands, per-workspace rule-trust opt-in. Core files `whats-new.ts`/`build-info.ts` remain unused.

## Business Rules and Edge Cases

- **Commands:** only two GUI `AddCommand` entries (`open` with `/coach` slash, `open-window`) and one titlebar item (`coach`); no default keybindings declared in plugin code. Server slash commands are three `coach-*` commands.
- **Default open target:** `Sessions.Routed()` truthy → toggle panel `dashboard`; falsy → open `dashboard-window`. `open-window` bypasses routing.
- **No settings page / What's New yet:** no `AddSettingsPage`, `AddSetting`, `AddMenuItem`, settings UI, release-notes viewer, update notification, changelog bundling, build info, or output channel exist in the OpenCode plugin. Do not recreate old command/setting surfaces; model selection and settings UI remain deferred (gap spec S16/S5).
- **Preferences:** Store key `ai-engineer-coach.preferences.v1`; only `page`, `contextTab`, `levelTab`, `outputTab` persisted with allow-list validation; merge writes preserve other keys; optional host services degrade without crashing. Workspace/range filters are not persisted.
- **Settings file:** `~/.ai-engineer-coach/settings.json`; only `monthlyTokenBudget` known; reads tolerate missing/corrupt/non-object; writes preserve unknown keys; non-negative finite validation in both GUI and server; pretty JSON + newline; parent dir created.
- **Rule trust durability:** decisions stored in `~/.ai-engineer-coach/rule-trust.json`; approvals keyed by canonical path + SHA-256 content hash (`approvedAt` epoch ms); rejections keyed by canonical path + hash; editing content invalidates approval and reopens pending; rejecting hides pending across `sync()` until content changes; approving removes rejection; revoking removes approval and reloads rules.
- **Rule save/threshold semantics (current behavior + known gaps):** `saveRule` validates parse, confines writes to personal/project rule paths, adds pending, and also registers the rule in memory immediately (so it can be used this session before approval; on reload it is pending until approved). `updateRuleThreshold` writes the source and auto-approves the file. Gap S3 tracks separating preview override vs explicit save/approval; keep these behaviors documented/recreated only if matching current state, and fix in parity work if required.
- **Workspace/project trust gap:** `rule-loader` supports a workspace trust provider (defaults to trusted) but OpenCode `CoachService` does not set one or collect explicit per-workspace opt-in; project rule/metric files require per-file TOFU approval only. Personal/project metric files are loaded through the trust gate (S2 gap updated).
- **Path safety:** `saveRule`/`updateRuleThreshold` refuse writes outside personal rules dir or valid project `.ai-engineer-coach/rules/*.md` path; catalog install validates non-`..`/non-absolute segments, host/path prefix, max 5 MiB per file (12 MiB and 200 files per skill), and target under allowed base; `openExternal` requires `https://`, no userinfo, no control chars.
- **Privacy/security:** read-only OpenCode session access; no telemetry; explicit model calls only; every server LLM prompt passes through `redactSecrets`; no GUI `network` capability; catalog/Share writes only on explicit actions; no writes to OpenCode session files or outside documented paths. Approval/rejection maps are plain JSON files (local user files) — protect via filesystem permissions as for any local config; writes not locked/atomic.
- **Build/What's New helpers:** `core/whats-new.ts` and `core/build-info.ts` are retained vendored modules with no plugin glue; `plugin.toml`/`package.json` version `0.1.0` is static.
- **Remote server:** GUI renders only the remote-only notice and performs no RPC/spawn; titlebar busy false. Local analysis is required.
- **Tests:** `gui-init.test.mjs` verifies panel/window/titlebar/command ids and default routing, remote notice/no RPC, local load/cache/sync/busy, page navigation/filter/caching, rules/test/save, playground, share copy. `gui-host.test.ts` verifies Store preference round-trip/merge, host service mappings and optional degradation. `gui-rpc.test.ts` verifies RPC envelope unwrap/error. `coach-service.test.ts` verifies token budget persistence/validation/application to Burndown, rule save/validation/path, trust behavior, sync, LLM fallback. `llm.test.ts` verifies detection/model/redaction. Manual QA checklist covers side-panel path, filter interactions, trust click flows, catalog install, plugin approval dialog, live chat tools.

## Recreation Checklist

- [ ] Register exactly two GUI `AddCommand` entries: `open` (`AI Engineer Coach: Open dashboard`, slash `{ name: "coach" }`) and `open-window` (`AI Engineer Coach: Open dashboard window`), and one `AddTitlebarItem` `coach` (`alwaysInTitlebar: true`, label `Coach`, title `AI Engineer Coach`, icon `graduation-cap`, busy = local && coachBusy) — all routing through `openDefault()` / `Windows.Open("dashboard-window")`.
- [ ] Implement default open routing: routed session → `Layout.TogglePanel("dashboard")`; otherwise `Windows.Open("dashboard-window")`.
- [ ] Keep `plugin.toml` capabilities `server-rpc`, `windows`; contract `1.22` (page 24).
- [ ] Implement GUI Store preferences under `ai-engineer-coach.preferences.v1` with merge-preserving `get`/`set`, fallback to `system.Preferences`, and optional degradation; persist/restore only `page`, `contextTab`, `levelTab`, `outputTab` with allow-list validation (`page` restored in `init.ts` only when valid and not default `dashboard`).
- [ ] Implement `createHostSystem` mappings for CopyText, OpenExternal, Preferences, Confirm/Prompt, Toast with graceful absence handling and no crash when `Store`/`Dialog`/`Toast` are missing.
- [ ] Implement `~/.ai-engineer-coach/settings.json` with `monthlyTokenBudget`: tolerant read (default 0), non-negative number or string-with-separators validation, merge-preserving pretty write + newline, GUI validation/messages, and Burndown cache invalidation.
- [ ] Implement `~/.ai-engineer-coach/rule-trust.json` file store with keys `aiEngineerCoach.ruleTrust.v1` (SHA-256 content-bound approvals with `approvedAt`) and `aiEngineerCoach.ruleTrust.rejected.v1` (path+hash rejections), canonical path (Windows lowercase), tolerant read, merge-safe update.
- [ ] Implement Rules page **Local Rules & Trust** panel: layer summary, pending preview + Approve/Reject, approved list + Revoke, optional confirm before reject, inline status and toasts; RPCs `getRuleTrust`, `approveRuleFile`, `rejectRuleFile`, `revokeRuleFile`; reload layers on approve/revoke; keep rejections hidden across `sync()` until content changes.
- [ ] Implement `saveRule` parse validation, path confinement to personal/project rules dirs, write + pending queue (document current in-memory registration behavior); keep `updateRuleThreshold` path validation (and note/fix its auto-approve gap only under explicit parity work).
- [ ] Implement `sync` rule/metric layer reload with trust gate and rejection filtering; keep session data read-only and no telemetry.
- [ ] Keep server LLM availability detection and `generateCoachText` prompt redaction/model precedence; do not add a settings page/model picker/What's New/build info/output channel in this version.
- [ ] Verify with `gui-init.test.mjs`, `gui-host.test.ts`, `gui-rpc.test.ts`, `coach-service.test.ts`, `llm.test.ts` and manual QA checklist notes.
