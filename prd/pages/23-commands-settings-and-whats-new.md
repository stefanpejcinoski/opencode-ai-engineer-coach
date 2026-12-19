# 23. Commands, Settings, Trust Prompts and What's New

> **Section:** VS Code extension contribution surface (commands, configuration, activation, capabilities, output/logging, local rule trust, build stamp, changelog)
> **Route key / command / participant:** commands `aiEngineerCoach.open`, `aiEngineerCoach.reload`, `aiEngineerCoach.exportSummary`, `aiEngineerCoach.reviewLocalRules`, `aiEngineerCoach.showReleaseNotes`, hidden `aiEngineerCoach.showOutput`; setting `aiEngineerCoach.showReleaseNotesAfterUpdate`; activity-bar view `aiEngineerCoach.welcome`
> **Source files:** `package.json` (`activationEvents`, `capabilities`, `contributes`, `engines`, `categories`, `keywords`), `src/extension.ts`, `src/whats-new-vscode.ts`, `src/core/whats-new.ts`, `src/core/build-info.ts`, `src/core/runtime-debug.ts`, `src/core/cache-paths.ts`, `src/core/rule-trust.ts`, `src/summary-export-vscode.ts`, `src/webview/panel-sidebar.ts`, `src/webview/build-info-footer.ts`, `scripts/build-changelog.mjs`, `scripts/build-info.mjs`, `esbuild.mjs`, `CHANGELOG.md`, `changelog.d/README.md`, `docs/content/getting-started/installation.md`, `README.extension.md`, `README.md`
> **Host availability:** VS Code extension only. None of these commands/settings/ephemeral prompts run in the canvas host (the canvas only serves the dashboard webview; see page 24).

## Overview

The VS Code extension contributes five visible commands, one hidden internal command, one boolean application-scoped setting, an activity-bar webview view, and an activation/capability declaration. During activation it initializes runtime logging to both the `AI Engineer Coach` output channel and `~/.copilot-analytics-cache/runtime.log`, gates personal and project rule/metric markdown files behind an explicit on-device approval ("trust on first use"), registers the dashboard panel, chat participant, language-model tools, and What's New logic, and stamps every bundle and artifact with the build identity (version, commit, dirty flag, branch, build time). What's New opens the changelog bundled in the extension and offers it once after an update whose newest dated changelog section is newer than the last date the user saw.

## Layout and Regions

Non-UI, with these VS Code surfaces:

- **Command Palette / keybindings**: the five contributed commands with icons in the Command Palette (`$(graph)`, `$(refresh)`, `$(export)`, `$(shield)`, `$(megaphone)`). No default keybindings are contributed.
- **Activity Bar container** `aiEngineerCoach` titled “AI Engineer Coach” with icon `$(graph)`; contains webview view `aiEngineerCoach.welcome` named “Dashboard” (`type: "webview"`), implemented by `DashboardSidebarProvider` (layout on page 20).
- **Settings UI**: section title “AI Engineer Coach”, one property `aiEngineerCoach.showReleaseNotesAfterUpdate`.
- **Output channel** “AI Engineer Coach” (VS Code Output panel).
- **Notifications / modal dialogs / QuickPicks**:
  - What's New information notification with “What's New” / “Don't Show Again”.
  - Trust review modal warning (“Review & Approve” / “Skip”) and multi-select QuickPick.
  - Revoke approval multi-select QuickPick.
  - Information messages for approvals/revocations/no files/update/export.
  - Notification progress for Export Summary and a folder picker.
- **Files on disk**:
  - `~/.copilot-analytics-cache/runtime.log` (rotated/truncated at > 10 MB).
  - `~/.copilot-analytics-cache/sidebar-stats.json` (sidebar stats, used by What's New `hasPriorUse`).
  - `dist/build-info.json` inside the installed extension folder.
  - Bundled/created changelog `CHANGELOG.md` (packaged by vsce as `changelog.md`; matched case-insensitively).
  - Rules/metrics read from built-in, personal (`~/.ai-engineer-coach/rules|metrics/`), and project (`<workspace>/.ai-engineer-coach/rules|metrics/`) layers.
  - Trust approvals stored in `globalState` key `aiEngineerCoach.ruleTrust.v1` (`{ [canonicalPath]: { hash, approvedAt } }`); What's New watermark in `globalState` key `aiEngineerCoach.lastSeenChangesDate`; model budgets in `globalState` key `modelBudgets`.

## Controls and Fields

### Contributed commands (`package.json` + handlers in `src/extension.ts` / `whats-new-vscode.ts`)

| Command ID | Title | Icon | Contributed? | Behavior |
|---|---|---|---|---|
| `aiEngineerCoach.open` | `AI Engineer Coach: Open Dashboard` | `$(graph)` | Yes | Logs `command-open`; awaits rule/metric `ready`; if pending untrusted local files exist, runs `promptAndReload()` (review modal → optional QuickPick approval → reload layers/panel); lazy-imports `webview/panel`; `DashboardPanel.createOrShow(extensionUri, context)` (reveals existing panel or creates one; loads data) |
| `aiEngineerCoach.reload` | `AI Engineer Coach: Reload Data` | `$(refresh)` | Yes | Logs `command-reload`; awaits `ready`; pending trust review as above; `DashboardPanel.createOrShow(extensionUri, context, true)` — force reload clears caches, rebuilds webview HTML and re-parses; existing panel `reload(true)` |
| `aiEngineerCoach.exportSummary` | `AI Engineer Coach: Export Summary` | `$(export)` | Yes | Logs `command-export-summary`; awaits `ready`; pending trust review; `exportSummaryFromLogs()` (overview below; details on page 25) |
| `aiEngineerCoach.reviewLocalRules` | `AI Engineer Coach: Review Local Rule Approvals` | `$(shield)` | Yes | Logs `command-review-trust`; awaits `ready`. If `getPending().length === 0`: lists approved files from `globalState`; if none → info message “No pending or approved local rule files.”; else shows revoke QuickPick (below) and revokes selected, then info “Revoked N approval(s). Reload the dashboard to re-scan.” If pending > 0 → `promptAndReload()` |
| `aiEngineerCoach.showReleaseNotes` | `AI Engineer Coach: What's New` | `$(megaphone)` | Yes | Registered by `registerWhatsNew`; logs `command-whats-new`; `showReleaseNotes(extensionUri)` — finds bundled `changelog.md` (case-insensitive) in the extension folder, opens via `markdown.showPreview`; if that fails logs `whats-new-preview-unavailable` and opens `showTextDocument(uri, { preview: true })`; if no changelog → warning “This AI Engineer Coach build does not include a changelog.” |
| `aiEngineerCoach.showOutput` | (none) | — | **No** (hidden; not in `contributes.commands`, not an activation event) | Registered unconditionally in `activate()`: `outputChannel.show(true)` (shows the “AI Engineer Coach” output channel preserving focus). Invoked by webview RPC `showOutput` (skipped-history banner “View details”) |

### Settings (`contributes.configuration`)

| Key | Type | Default | Scope | Description | Behavior |
|---|---|---|---|---|---|
| `aiEngineerCoach.showReleaseNotesAfterUpdate` | boolean | `true` | `application` | “Show a notification that links to the changelog the first time AI Engineer Coach runs a build with newer dated changes.” | Read by `announceUpdate` via `workspace.getConfiguration('aiEngineerCoach').get('showReleaseNotesAfterUpdate', true)`; if false the notification is suppressed but the last-seen date is still recorded. Choosing “Don't Show Again” sets it to `false` at `vscode.ConfigurationTarget.Global` |

Only this one setting is contributed. `docs/content/getting-started/installation.md` mentions “Optional settings ... control cache behavior, date ranges, and workspace filtering” — no such contributed settings exist in `package.json` (trust the code).

### Manifest metadata

| Manifest field | Value |
|---|---|
| `name` / `displayName` / `version` | `ai-engineer-coach` / `AI Engineer Coach` / `0.1.0` |
| `publisher` / `license` | `ai-engineer-coach` / `MIT` |
| `description` | “Analyze your AI coding assistant usage across VS Code, Xcode, Claude, Codex, and OpenCode. Read-only, zero telemetry.” |
| `engines.vscode` | `^1.125.0` |
| `categories` | `["Other", "Visualization"]` |
| `keywords` | `["copilot", "analytics", "harness", "claude", "codex", "opencode", "productivity", "github"]` |
| `main` | `./dist/extension.js` |
| `icon` | `assets/icon.png` |
| `activationEvents` | `onCommand:aiEngineerCoach.open`, `onCommand:aiEngineerCoach.reload`, `onCommand:aiEngineerCoach.exportSummary`, `onCommand:aiEngineerCoach.reviewLocalRules`, `onCommand:aiEngineerCoach.showReleaseNotes`, `onView:aiEngineerCoach.welcome` (6 events) |
| `capabilities.untrustedWorkspaces` | `{ "supported": "limited", "description": "In untrusted workspaces, project-level rules and metrics (.ai-engineer-coach/) are not loaded. Built-in and personal rules still work." }` |
| `viewsContainers.activitybar[0]` | `{ id: "aiEngineerCoach", title: "AI Engineer Coach", icon: "$(graph)" }` |
| `views.aiEngineerCoach[0]` | `{ id: "aiEngineerCoach.welcome", name: "Dashboard", type: "webview" }` |
| `contributes.chatParticipants` | 1 entry (`aiEngineerCoach.aicoach`) — see page 21 |
| `contributes.languageModelTools` | 13 entries — see page 22 |
| Repo metadata | `repository.url: https://github.com/microsoft/AI-Engineering-Coach.git`; `bugs.url: https://github.com/microsoft/AI-Engineering-Coach/issues` |
| Discrepancy | `README.extension.md` badge says “VS Code 1.85+”, `README.md` badge says “1.115+”; `package.json` requires `^1.125.0` (code authoritative) |

### Trust review modal and QuickPick (approve)

Triggered when `getPending().length > 0` and the user runs `open`, `reload`, `exportSummary`, or `reviewLocalRules` (`reviewPendingTrust`).

| Element | Content |
|---|---|
| Modal warning | `showWarningMessage(summary, { modal: true, detail }, 'Review & Approve', 'Skip')` |
| summary | `{N} local rule/metric file{s} {was/were} found on disk but have not been approved to run. These files execute custom DSL expressions and could be malicious. Review before loading?` (singular “1 local rule/metric file was”, plural “N local rule/metric files were”) |
| detail | One line per pending entry: `- [{layer}/{kind}] {filePath}` (layer e.g. personal/project; kind rules/metrics) |
| Buttons | `Review & Approve` (continues) / `Skip` (returns empty set; dashboard/proceeding feature continues without loading those files; pending list remains) |
| QuickPick (multi-select) | `showQuickPick(items, { canPickMany: true, title: 'Approve local rule/metric files', placeHolder: 'Select files to approve. Unselected files will remain blocked.', ignoreFocusOut: true })` |
| QuickPick item `label` | `$(file-code) {basename}` |
| QuickPick item `description` | `{layer} {kind} · {status} · sha256 {first 12 hex}` where status is `never approved` or `modified since approval on {localeDateString}` if a prior approval exists for the path |
| QuickPick item `detail` | full `filePath` |
| QuickPick item `picked` | `false` (nothing preselected) |
| On selection | For each picked entry: `approveTrust(globalState, filePath, content)` (stores SHA-256 hash + `approvedAt` timestamp under canonical path); info message `Approved {N} file{s}. Reloading rules...`; returns approved path set |
| After approval (`promptAndReload`) | If approved set non-empty: `clearPending()`, reload `loadAllRuleLayersAsync(workspaceRoot, trustGate)` and `loadAllMetricLayersAsync(workspaceRoot, trustGate)`, `invalidateDetectorRegistry()` (dynamic import, errors ignored), lazy-load panel module, `DashboardPanel.current?.reload(true)` |

### Revoke approval QuickPick (`reviewLocalRules` when no pending entries)

| Element | Content |
|---|---|
| Pre-check | `listApproved(globalState)` keys; if empty → information message “No pending or approved local rule files.” |
| QuickPick | `showQuickPick(items, { canPickMany: true, title: 'Revoke approval for local rule/metric files', placeHolder: '{N} file(s) approved. Selected files will be revoked and re-prompt on next load.', ignoreFocusOut: true })` |
| Item `label` | `$(file-code) {basename}` |
| Item `description` | `approved {localeDateString} · sha256 {first 12 hex}` |
| Item `detail` | full path |
| On selection | `revokeTrust(globalState, filePath)` for each; information message `Revoked {N} approval{s}. Reload the dashboard to re-scan.` |
| Cancel/empty | returns without change |

### What's New notification controls

| Element | Text / action |
|---|---|
| Notification | Information message `AI Engineer Coach was updated with changes from {YYYY-MM-DD}.` |
| Action 1 | `What's New` → opens the bundled changelog via `showReleaseNotes` |
| Action 2 | `Don't Show Again` → sets `aiEngineerCoach.showReleaseNotesAfterUpdate` to `false` globally |
| Dismiss (X) | Nothing else; the date watermark was already updated before the notification appeared |

## Data Displayed

### Build stamp

Build stamp fields (`BuildInfo`): `version` (package.json version at build time), `commit` (short 7-char git SHA, or `unknown`), `dirty` (tracked files had uncommitted changes; untracked files ignored), `branch` (source branch, empty when detached outside CI), `builtAt` (ISO-8601 UTC; empty when unbundled).

- **Computation** (`scripts/build-info.mjs` `computeBuildInfo`):
  - If env `AIC_BUILD_INFO` is set and non-empty, parse/validate it as JSON with exactly string `version`, string `commit`, boolean `dirty`, string `branch`, string `builtAt`; invalid JSON/shape throws `AIC_BUILD_INFO is not a valid build stamp: …`; valid override is used as-is (packaging computes once before swapping READMEs and passes it to nested build).
  - Otherwise `version` from `package.json`; `commit` from `git rev-parse --short=7 HEAD`, else first 7 chars of `GITHUB_SHA`, else `unknown`; `dirty` from non-empty `git status --porcelain --untracked-files=no`; `branch` from `git rev-parse --abbrev-ref HEAD` when not `HEAD`, else `GITHUB_HEAD_REF` or (`GITHUB_REF_TYPE === 'branch' ? GITHUB_REF_NAME : ''`), else `''`; `builtAt` = current time ISO string. Git failures are swallowed (fallbacks used); never fails the build when git is missing.
  - `describeBuildInfo` console line: `v{version}, commit {commit}[-dirty][ on {branch}], built {builtAt}`.
- **Injection**: `esbuild.mjs` uses `buildInfoOptions` to inject virtual module `virtual:aic-build-info` exporting global `__AIC_BUILD_INFO__` into every bundle (extension host, warm-up worker, parse worker, cache write worker, canvas host, webview); writes `dist/build-info.json` (pretty JSON + trailing newline). Watch mode uses `createWatchStamp` to keep bundles and `dist/build-info.json` in agreement and restamp on CSS-only changes.
- **Fallback in unbundled code** (`src/core/build-info.ts`): `{ version: '0.0.0', commit: 'unknown', dirty: false, branch: '', builtAt: '' }`.
- **Formatted strings** (`src/core/build-info.ts`):
  - `formatCommit`: `{commit}` or `{commit}-dirty`.
  - `formatBuildTime`: regex `^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})` → `YYYY-MM-DD HH:MM UTC`; otherwise returns input unchanged (empty stays empty).
  - `formatBuildDetails`: `v{version} · {commit}[-dirty][ · {branch}][ · built {time}]`.
  - `formatBuildTooltip`: newline-joined `AI Engineer Coach {version}`, `Commit {commit}[ with uncommitted changes]`, optional `Branch {branch}`, optional `Built {time}`.
  - `formatBuildLogFields`: `version={version} commit={commit} dirty={dirty} branch={branch || '-'} builtAt={builtAt || '-'}`.
- **Where the stamp appears**:
  1. Dashboard sidebar footer (page 20): `footer#build-info` with `title = formatBuildTooltip(BUILD_INFO)`, version line `v{version}`, meta line `{formatCommit} · {formatBuildTime}` (empty parts filtered and joined by ` · `), and hidden `#build-info-status` slot for host notices (e.g. available update; set via `setBuildInfoStatus`).
  2. Activity-bar sidebar view (`panel-sidebar.ts`): `<p class="sidebar-note sidebar-build" id="build-info" title="{formatBuildTooltip}">{formatBuildDetails}</p>`.
  3. `[extension] activate` line in `runtime.log` (and output channel): `runtimeDebug('extension', 'activate', formatBuildLogFields() + ' runtimeLog=' + getRuntimeDebugLogPath())` → e.g. `version=0.1.0 commit=abc1234 dirty=false branch=main builtAt=2026-… runtimeLog=/home/…/.copilot-analytics-cache/runtime.log`.
  4. `dist/build-info.json` in the installed extension folder (same values).

### Logging: runtime.log and output channel

- **Paths**: cache dir = `path.join(process.env.HOME || process.env.USERPROFILE || '', '.copilot-analytics-cache')` resolved on every call (follows current HOME); log = `<cacheDir>/runtime.log`; dir created best-effort on first log. Docs quote `~/.copilot-analytics-cache/runtime.log`.
- **Output channel**: created at activation `vscode.window.createOutputChannel('AI Engineer Coach')`; pushed to `context.subscriptions`; `setOutputHook(msg => outputChannel.appendLine(msg))` so every `runtimeDebug` line is mirrored to the channel. Hook cleared to `null` on deactivate. `aiEngineerCoach.showOutput` reveals it with `show(true)`.
- **Line format**: `{ISO timestamp} pid={process.pid} [{scope}] {message} | rss={MB}MB heap={MB}/{MB} ext={MB}[ | {detail}]` where detail is `Error.stack || message`, string, number/boolean/bigint as string, or JSON.stringify (fallback `Object.prototype.toString`); memory from `process.memoryUsage()` with 1 decimal MB.
- **Rotation**: before appending, if file size > `10 * 1024 * 1024` (10 MB), truncate to 0. All file operations best-effort (swallowed errors).
- **Process hooks** (`installRuntimeDebugHooks('extension-host')`, once per process via global `__aiEngineerCoachRuntimeHooksInstalled`): logs `process-hooks-installed`, then hooks `uncaughtException`, `unhandledRejection`, `warning`, `beforeExit` (`code=`), `exit` (`code=`).
- **Observed scopes/messages**: `extension` (`activate`, `rules-loaded`, `rules-load-error`, `metrics-loaded`, `metrics-load-error`, `workspace-trust-granted`, `command-open`, `command-reload`, `command-export-summary`, `command-review-trust`, `command-whats-new`, `whats-new-offered`, `whats-new-reset`, `whats-new-error`, `whats-new-preview-unavailable`), `panel` (`constructor`, `view-state`, `disposed`, `reveal-existing`, `create-new`, `reload`, `reload-skipped-loading`, `reload-skipped-cooldown`, `loadData-start`, `loadData-cache-hit`, `loadData-no-dirs`, `logs-dirs-found`, `parse-complete`, `analyzer-built`, `warmUp-done`, `data-ready-sent`, `sync-timing` with cold breakdown or warm-cache total, `webview-ready`, `capabilities-changed`, `loadData-error`, `dispose`), plus worker/core logs (e.g. `warmUp`).

### What's New / changelog output

- **Command**: opens the changelog in VS Code's Markdown preview (fallback text preview); the content is the changelog bundled at package time (dated sections grouped newest first, see below).
- **Notification**: shown once per newer changelog date (logic below).
- **Changelog source format** (`CHANGELOG.md` + `changelog.d/README.md`):
  - Keep a Changelog-style headings (`### Added`, `### Changed`, `### Deprecated`, `### Removed`, `### Fixed`, `### Security`; breaking changes marked `**Breaking:**`) with bullet entries ending in PR/issue numbers.
  - Changes grouped by the UTC date they reached `main` under `## YYYY-MM-DD` headings, newest first, instead of by release version (builds all share the package.json version). Unmerged fragments show under `[Unreleased]`.
  - Fragments live in `changelog.d/<name>.md` (PR number or branch name; `README.md` excluded).
  - `npm run changelog [-- --out <file>]` runs `scripts/build-changelog.mjs`: dates come from git first-parent add commits on `origin/main` (fallback `main`) touching `changelog.d/`; shallow clone/no git/no main → all fragments `[Unreleased]` with warning; a fragment commit date after today is clamped to today with warning; fragments sorted by date then name; merged with existing `CHANGELOG.md` via `renderChangelog` (`scripts/changelog.mjs`). `npm run package` computes the changelog and swaps `README.extension.md`→README and built changelog→CHANGELOG during VSIX packaging, restoring originals afterward (staged/restore-interrupted). `vsce` packages it as `changelog.md` (hence case-insensitive lookup).
  - Current `CHANGELOG.md` header notes the date-based grouping and that the extension is built from source without versioned releases; latest dated sections in repo include `## 2026-11-23`, `## 2026-11-01`, `## 2026-10-30` etc.

### Export Summary command output (overview; full detail page 25)

1. If `findLogsDirs()` returns no directories → error notification `No AI coding session log directories found.` and stops (note: does not check external-only harness sources here, unlike dashboard load).
2. Shows notification progress (`ProgressLocation.Notification`, title `Exporting AI Engineer Coach summary`, `cancellable: false`) while parsing all logs via worker (reporting `update.detail ?? 'Reading session logs'`) and constructing an `Analyzer`.
3. `exportSummaryFiles(analyzer)` builds summary export (markdown + JSON) and shows a folder picker: `showOpenDialog({ canSelectFiles:false, canSelectFolders:true, canSelectMany:false, defaultUri: first workspace folder, openLabel:'Export Summary', title:'Choose a folder for the AI Engineer Coach summary' })`. Cancelling returns `{ ok:false, cancelled:true }` with no message.
4. Writes both files into the chosen folder; shows information message `Exported AI Engineer Coach summary to {folder path}` with action `Open Folder` (opens the folder externally).
5. Also exposed to the webview as RPC `exportSummary` (with optional `filter`) and documented on page 25.

## Interactions

### Activation flow (`activate(context)`)

1. `installRuntimeDebugHooks()`; `runtimeDebug('extension','activate', formatBuildLogFields() + ' runtimeLog=' + path)`.
2. Create output channel, connect output hook, register hidden `aiEngineerCoach.showOutput`.
3. `workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath`.
4. Create trust gate from `globalState`, set default trust gate/store and workspace trust provider `() => vscode.workspace.isTrusted`, `clearPending()`.
5. Start `loadAllRuleLayersAsync(workspaceRoot, trustGate)` and `loadAllMetricLayersAsync(workspaceRoot, trustGate)` in parallel (`ready` promise); load errors logged (`rules-load-error`/`metrics-load-error`); successful counts logged (`builtin/personal/project/pending`, plus `root=` for rules).
6. Register `vscode.workspace.onDidGrantWorkspaceTrust` handler: when trust is granted, reload both layers, invalidate detector registry, reload dashboard panel (`DashboardPanel.current?.reload(true)`); logs `workspace-trust-granted`.
7. Register the five contributed commands (handlers described above).
8. `registerWhatsNew(context)` (registers `showReleaseNotes` command and kicks off `announceUpdate` asynchronously, errors logged `whats-new-error`).
9. `registerTools(context, () => panelCache.analyzerInstance)` and `registerChatParticipant(context)`.
10. After `ready`, lazy-load `webview/panel` and register `DashboardSidebarProvider` for `aiEngineerCoach.welcome`; push disposable.
11. `deactivate()` logs `extension/deactivate` and clears the output hook.

### Trust / workspace-trust scenarios

| Scenario | Trigger | Behavior | Success | Failure / edge |
|---|---|---|---|---|
| Untrusted workspace | Workspace is not trusted | `isTrusted` false → project layer files are not loaded (per capability description); built-in and personal rules still load | — | Project files remain ineligible until trust granted |
| Grant workspace trust | User grants trust (`onDidGrantWorkspaceTrust`) | Reload rule + metric layers; project files surface but are still gated by TOFU approval (`pending`) | Reload dashboard `reload(true)` picks up new layers/rules | Approval prompt appears on next `open`/`reload`/`exportSummary`/`reviewLocalRules` when pending > 0 |
| New or modified local rule file | Personal/project layer file has no matching approved hash | Loader skips file and queues it as pending | Prompt on next command; user can approve in QuickPick | Skipped files never execute until approved; edits invalidate prior approval (hash mismatch → status “modified since approval on …”) |
| User declines modal | Chooses “Skip” or dismisses modal | `reviewPendingTrust` returns empty set; `promptAndReload` returns early; pending files remain blocked | Command proceeds (dashboard open / reload / export) | Pending prompt reappears next time |
| Approve subset | QuickPick picks some files | Approves only picked files with current content hashes; info `Approved N file(s). Reloading rules...`; layers reloaded; panel force reloaded | Approved files become active | Unselected files remain pending |
| No storage access / no files | Review command with no pending and no approved | Info “No pending or approved local rule files.” | — | — |
| Revoke approval | Review command with pending = 0 and approved files | Multi-select QuickPick; revoke writes removal in globalState; info “Revoked N approval(s). Reload the dashboard to re-scan.” | Next load will re-prompt | No automatic reload on revoke |
| Rule/metric load throws | Loader error | Logged `rules-load-error` / `metrics-load-error`; activation continues | Extension/commands still available | — |

### What's New scenarios (`announceUpdate` at activation)

| Scenario | Condition | Behavior |
|---|---|---|
| Fresh install | No stored date (`aiEngineerCoach.lastSeenChangesDate` absent) and `loadSidebarStats() === null` | `previous = undefined`, `hasPriorUse = false`; `shouldAnnounceUpdate` returns false; date is still recorded silently to `current` (if valid) |
| Existing user upgrading with no stored date | No stored date but sidebar stats file exists (read before awaiting the changelog) | `previous = undefined`, `hasPriorUse = true`; baseline treated as `DATE_BEFORE_TRACKING = '2026-05-06'`; announces when `current > '2026-05-06'` |
| Same changes | Stored date equals newest changelog date | Returns early; no notification |
| Newer changes | Stored (or baseline) date < current newest date | Record date first; if setting enabled → info message `AI Engineer Coach was updated with changes from {current}.` with `What's New` / `Don't Show Again` |
| Older build opened after a newer one | `previous` defined and `current < previous` | Returns early without overwriting stored newest date (so returning to newer build does not re-offer) |
| Invalid stored date (malformed or future beyond tomorrow) | `isChangelogDate(stored, now)` false | Treated as no previous date; logs `whats-new-reset untrusted={stored} to={current}` and replaces it |
| Invalid/future changelog date | Date malformed, impossible calendar date, or > now + 1 day UTC | `latestChangelogDate` ignores it; if none valid `current` undefined → nothing recorded, no notification. If stored was a future date it is replaced once a valid current exists |
| No changelog file | Extension folder has no `changelog.md` (case-insensitive) | `current` undefined → nothing recorded; command shows warning “This AI Engineer Coach build does not include a changelog.” |
| Setting off | `aiEngineerCoach.showReleaseNotesAfterUpdate` false | Date still recorded/updated; no notification. `whats-new-offered` log not emitted |
| “What's New” clicked | Notification action | Opens bundled changelog via markdown preview (fallback text editor) |
| “Don't Show Again” clicked | Notification action | Updates setting to `false` with `ConfigurationTarget.Global` |

`isChangelogDate(value, now)`: matches `/^(\d{4})-(\d{2})-(\d{2})$/`, must round-trip as UTC calendar date (rejects 2026-02-30), and be ≤ now + 24 h. `latestChangelogDate(markdown, now)`: scans lines matching `/^## (\d{4}-\d{2}-\d{2})[ \t]*\r?$/gm`, keeps the lexicographically greatest trusted date (ignores `[Unreleased]` and dates in other text). `findChangelogName(names)`: first name matching `/^changelog\.md$/i`.

### Export Summary notification scenario

| Trigger | Behavior | Success | Failure |
|---|---|---|---|
| `aiEngineerCoach.exportSummary` | Await ready → pending trust review if needed → `exportSummaryFromLogs()` | Progress notification, parse, analyzer, folder picker, two files written, info message with “Open Folder” | No log dirs → error message `No AI coding session log directories found.`; cancel folder picker → silent cancel `{ ok:false, cancelled:true }`; parse/write errors propagate from the command handler (VS Code shows error notification; `[TBC]` exact message text) |

## API and Data Dependencies

| Host API / VS Code API / file | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `vscode.commands.registerCommand` | Activation | ids above | Disposables | Hidden `showOutput` registered before contributed commands |
| `vscode.window.createOutputChannel('AI Engineer Coach')` | Activation | name | OutputChannel | Mirrored with runtime log via `setOutputHook` |
| `vscode.workspace.getConfiguration('aiEngineerCoach')` | Activation (What's New notification) / Don't Show Again | key `showReleaseNotesAfterUpdate` | boolean | Default true; global update on Don't Show Again |
| `vscode.workspace.onDidGrantWorkspaceTrust` | User grants trust | callback | Disposable | Reloads rule/metric layers, invalidates detector registry, reloads panel |
| `loadAllRuleLayersAsync(workspaceRoot, trustGate)`, `loadAllMetricLayersAsync(...)` | Activation, after approval, after trust grant | workspaceRoot, trustGate | layer counts `{ builtin, personal, project }`; pending tracked separately | Pending files via `getPending()`, `clearPending()` |
| `approveTrust` / `revokeTrust` / `listApproved` / `canonicalApprovalKey` (`rule-trust.ts`) | Approve/revoke flows | `globalState`, path, content | updates `aiEngineerCoach.ruleTrust.v1` | Hash = SHA-256 of content; path canonicalized (case-folded on Windows) |
| `invalidateDetectorRegistry()` (dynamic import) | After approval / trust grant | — | — | Dynamic import failures ignored |
| `DashboardPanel.createOrShow` / `current?.reload(true)` / lazy `import('./webview/panel')` | open/reload/approve/trust grant | extensionUri, context, forceReload | Panel singleton | Panel internals on page 20 |
| `vscode.window.showWarningMessage` (modal) / `showQuickPick` / `showInformationMessage` | Trust review and revoke flows | texts above | choice / items | `ignoreFocusOut: true` on both QuickPicks |
| `vscode.workspace.fs.readDirectory` / `readFile` (extensionUri) | `showReleaseNotes`, `announceUpdate` | extension folder | file names / changelog text | Local only, no network; decodes UTF-8 via `TextDecoder` |
| `vscode.commands.executeCommand('markdown.showPreview', changelogUri)` | What's New open | file URI | — | Fallback `vscode.window.showTextDocument(uri, { preview: true })` |
| `context.globalState.get/update` | What's New watermark; trust approvals; model budgets | keys above | — | `LAST_SEEN_CHANGES_KEY = 'aiEngineerCoach.lastSeenChangesDate'`, trust `aiEngineerCoach.ruleTrust.v1`, budgets `modelBudgets` |
| `loadSidebarStats()` | `announceUpdate` (`hasPriorUse`) and sidebar render | cache file `~/.copilot-analytics-cache/sidebar-stats.json` | `{ harnesses, savedAt } \| null` | Called before awaiting changelog read to avoid race with an opened dashboard writing stats |
| `runtimeDebug` / `getRuntimeDebugLogPath` / `installRuntimeDebugHooks` | Throughout | scope, message, detail | writes `~/.copilot-analytics-cache/runtime.log` + output channel | Appends sync; truncates at 10 MB; never throws |
| `findLogsDirs()`, `parseAllLogsViaWorker()`, `Analyzer`, `exportSummaryFiles()` | Export Summary | dirs, progress callback, analyzer, optional filter | export write result | Folder picker + file writes in `summary-export-vscode.ts`; detailed page 25 |
| `vscode.window.withProgress` / `showOpenDialog` / `showErrorMessage` | Export Summary | see above | — | Progress notification title `Exporting AI Engineer Coach summary`, not cancellable |
| `vscode.workspace.workspaceFolders?.[0]` | Activation, export picker default | — | root path / defaultUri | Only the first workspace folder is used for project rules |
| `registerWhatsNew`, `registerTools`, `registerChatParticipant` | Activation | context | — | Pages 21/22 |
| `vscode.workspace.isTrusted` | Trust gate provider | — | boolean | Untrusted workspaces: project layer not loaded |

## Page Relationships

- **Commands feed the dashboard** (`aiEngineerCoach.open`/`reload` → page 20); the activity-bar view buttons post exactly `aiEngineerCoach.open`, `aiEngineerCoach.reload`, `aiEngineerCoach.showReleaseNotes` to trigger these commands.
- **Hidden `showOutput`** is invoked by the skipped-history banner on page 20 (“View details”) and by webview RPC `showOutput`.
- **Build stamp** is displayed in the dashboard sidebar footer (page 20) and the activity-bar view, logged at activation, and shipped as `dist/build-info.json`; formatting functions shared via `src/core/build-info.ts`.
- **What's New** is linked from the activity-bar view (`What's new` link) and the Command Palette; it uses the same changelog bundle described in Installation docs.
- **Trust approvals** gate personal/project rule and metric layers that feed Anti-Patterns and rule engine pages; RPC `reviewLocalRules` from the webview executes the review command (`panel-rpc.ts` requires `vscode` at call time; in canvas it would fail — `[TBC]` exact canvas behavior since handler dynamically requires `vscode`).
- **Export Summary** command shares `exportSummaryFiles` with webview RPC `exportSummary`; detailed on page 25.
- **Chat participant and tools** registration is part of this activation sequence (pages 21, 22).

## Business Rules and Edge Cases

- **Activation events do not include** `onChatParticipant`, `onLanguageModelTool`, or `onCommand:aiEngineerCoach.showOutput`; the extension activates only via the six listed events (opening the activity-bar view or running the five contributed commands). Until activated, chat participant/tools are not registered.
- **Command gating on `ready`**: all command handlers except `showReleaseNotes` and hidden `showOutput` await rule/metric layer loading (`ready`) before proceeding; failures in those layers are caught/logged so `ready` still resolves.
- **Trust**: local rule/metric files are untrusted by default unless their current content SHA-256 matches an approved entry for the canonical path. Pending review is required before dashboard creation on `open`/`reload` and before `exportSummary`; `reviewLocalRules` handles pending review or revocation when none pending (not both in one run). Approving triggers layer reload + detector registry invalidation + panel force reload. Revoking requires a manual dashboard reload to re-scan (per message). Workspace trust grant triggers layer reload + registry invalidation + panel force reload; project files still need TOFU approval.
- **Untrusted workspace capability**: `supported: "limited"` with exact description: “In untrusted workspaces, project-level rules and metrics (.ai-engineer-coach/) are not loaded. Built-in and personal rules still work.”
- **Settings**: only `aiEngineerCoach.showReleaseNotesAfterUpdate` exists; scope `application`; default true; setting false suppresses notification but never blocks watermark updates.
- **What's New watermark**: written whenever a valid `current` differs from stored, even if setting is off, fresh install, or older-build check; never written for invalid/future dates; stored valid newer date is preserved when running an older build; stored invalid date is replaced (`whats-new-reset` log); fresh install with prior dashboard use (`sidebar-stats.json` exists) uses `2026-05-06` baseline; `hasPriorUse` sampled before awaiting read to avoid a race with a dashboard opened concurrently.
- **Changelog dates**: UTC dates; valid calendar dates only; future dates > tomorrow UTC ignored for trust, while build-time git dates after build date are clamped to build date with warning; dates read from `## YYYY-MM-DD` headings only; `[Unreleased]` ignored for announcement; `findChangelogName` case-insensitive so repo `CHANGELOG.md` and packaged `changelog.md` both work.
- **Build stamp edge cases**: dirty ignores untracked files; detached HEAD uses CI env vars or blank branch; `AIC_BUILD_INFO` override must be complete JSON matching the 5-field shape or the build throws; unbundled code shows `0.0.0 · unknown`; watch mode restamps all bundles and `dist/build-info.json` together; `formatBuildTime` strips seconds/timezone to minute + “UTC”.
- **Logging**: synchronous appendFileSync on every runtimeDebug; 10 MB truncation; never throws; mirrors to output channel only while hook set (cleared on deactivate); process hooks installed once per process.
- **Export summary differences**: command checks only `findLogsDirs()` (not external harness sources), so a machine with only external harness logs (e.g. only Claude Code) would hit “No AI coding session log directories found.” here even though the dashboard load would proceed (`panel.ts` checks `hasExternalHarnessSources()`); noted as code behavior.
- **Hidden command**: `aiEngineerCoach.showOutput` is intentionally absent from `contributes.commands`; calling it from the palette is not possible; it is invoked by the webview.
- **Docs vs code**:
  - Installation docs “Configuration” implies additional cache/date/workspace settings; none are contributed in code.
  - README/installation badges state older VS Code minimum versions than `package.json` `engines.vscode` `^1.125.0`.
  - `README.extension.md` “Getting Started” says “The bottom of the dashboard sidebar shows the installed version and build” — matches footer; installation doc says hover for branch and build time — matches tooltip.
- **Uncertainty**: `[TBC]` exact VS Code error notification text when export parsing/writing throws (not caught in `exportSummaryFromLogs`); `[TBC]` behavior of `aiEngineerCoach.reviewLocalRules` executed from the canvas host via RPC `reviewLocalRules` (handler dynamically requires `vscode`, would reject with error result).

## Recreation Checklist

- [ ] Contribute commands with exact ids/titles/icons; register hidden `aiEngineerCoach.showOutput`; handle `ready`, pending trust review, panel creation/reload, export summary, review/revoke flows.
- [ ] Contribute single setting `aiEngineerCoach.showReleaseNotesAfterUpdate` (boolean, default true, application scope, exact description).
- [ ] Manifest: 6 activation events, limited untrustedWorkspaces capability with exact description, activity-bar container/view, chat participant, 13 LM tools, categories/keywords/engines, activity-bar icon.
- [ ] Output channel “AI Engineer Coach” + runtime.log at `~/.copilot-analytics-cache/runtime.log`, line format, process hooks, 10 MB truncation.
- [ ] Rule/metric layer loading with trust gate, workspace trust provider, approval/revocation globalState map (`aiEngineerCoach.ruleTrust.v1`), modal + QuickPick texts and selection rules, layer reload + detector registry invalidation + panel reload.
- [ ] What's New: changelog discovery (case-insensitive), preview with text fallback/warning, date parsing/trust rules, watermark persistence (`aiEngineerCoach.lastSeenChangesDate`), `hasPriorUse` baseline `2026-05-06`, notification wording/actions, Don't Show Again sets setting globally.
- [ ] Changelog build script and packaging swap (`changelog.d` fragments dated from git, `[Unreleased]`, future clamp, `--out`, README swap/restore).
- [ ] Build stamp computation (`AIC_BUILD_INFO` override, package.json version, git commit/dirty/branch, ISO builtAt), esbuild virtual module injection into all bundles, `dist/build-info.json`, formatting helpers, display in sidebar footer/activity-bar view/activation log.
- [ ] Export Summary command flow with exact messages/progress/folder dialog and reference to page 25.
