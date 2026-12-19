# 08. GitHub App Productivity

> **Section:** GitHub App (sidebar group between "Measure" and "Improve")
> **Route key:** `github-app` (sidebar label: **Productivity**; page H1: **GitHub App**)
> **Source files:** `src/webview/page-github-app.ts`, `src/webview/styles-github-app.css`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/panel-rpc.ts`, `src/core/github-app-analytics.ts`, `src/core/github-app-database.ts`, `src/core/github-app-delivery-funnel.ts`, `src/core/github-app-pr-outcomes.ts`, `src/core/github-app-pr-references.ts`, `src/core/github-app-issue-references.ts`, `src/core/types/github-app-types.ts`, `src/core/github-app-analytics.test.ts`, `src/webview/shared.ts` (`createChart`, `formatNum`)
> **Host availability:** Both (VS Code panel and GitHub Copilot app canvas) when the local GitHub Copilot app database exists on the host; conditionally visible. Requires the `sqlite3` command-line tool. Hidden on canvas? No — the canvas host serves the same RPC handlers and this route is not in the canvas `AGENT_ONLY` list, so visibility depends only on local database availability.

## Overview

The GitHub App Productivity page summarizes how the developer's **project sessions in the local GitHub Copilot app** progress from starting context to delivered pull requests. It reads the Copilot app's local SQLite databases (read-only) — it does not call GitHub APIs or the language model.

It shows two things:
1. A **Delivery funnel** of project sessions: total project sessions, how many carry an issue link (and how many do not), how many are linked to a pull request, and how many have a **locally confirmed** merge.
2. A **PR merge ratio · last 7 days** cohort trend: pull requests raised by project workspaces grouped by each workspace's creation day, and the share of those PRs currently marked merged.

The page is one of two pages in the GitHub App section; the companion page is [09. GitHub App Issue Credits](./09-github-app-issue-credits.md).

## Layout and Regions

```
┌───────────────────────────────────────────────────────────────────────────┐
│ GitHub App                                              LAST ACTIVITY     │
│ Follow project sessions from their starting context    Aug 23, 2026, ... │
│ through pull request delivery.                                            │
├───────────────────────────────────────────────────────────────────────────┤
│ Delivery funnel                                        [ NN% reach merge ]│
│ Follow project sessions through issue links, PR links, and locally       │
│ confirmed merges.                                                         │
│                                                                           │
│   ┌───────────────────────────────────────────────────────────────────┐   │
│   │  N   Project sessions                    With issue ref  | Without│   │
│   │      100% started                        N                | N      │   │
│   └───────────────────────────────────────────────────────────────────┘   │
│        ┌──────────────────────────────────────────────────────────────┐   │
│        │  N   Sessions linked to a PR                                 │   │
│        │      NN% of sessions                                         │   │
│        └──────────────────────────────────────────────────────────────┘   │
│            ┌──────────────────────────────────────────────────────────┐   │
│            │  N   Sessions with a confirmed merge                     │   │
│            │      NN% of PR sessions                                  │   │
│            └──────────────────────────────────────────────────────────┘   │
├───────────────────────────────────────────────────────────────────────────┤
│ PR merge ratio · last 7 days                                              │
│ Current merged share of PRs from project workspaces created on each      │
│ completed day.                                                            │
│ ┌──────────────────────────────────────────┐ ┌──────────────────────────┐ │
│ │  210px-high mixed bar/line chart         │ │ 7-day merge ratio   NN%  │ │
│ │  githubAppMergeRatioChart                │ │   N of N PRs             │ │
│ │  bars: PRs raised (right axis)           │ │ PRs raised          N    │ │
│ │  line: Merge ratio % (left axis)         │ │   Last 7 completed days  │ │
│ │                                          │ │ PRs merged          N    │ │
│ │                                          │ │   From these daily ...   │ │
│ └──────────────────────────────────────────┘ └──────────────────────────┘ │
│ Days are grouped by project-workspace creation date. Ratios update when  │
│ those PRs merge.                                                          │
└───────────────────────────────────────────────────────────────────────────┘
```

Regions:
1. **Page header** — title, subtitle, and a right-aligned "Last activity" block.
2. **Delivery funnel card** — heading, description, pill showing "% reach merge", and either the three-stage funnel or an inline empty message.
3. **PR merge ratio card** — heading and description, a chart + 3-stat side panel (or inline empty message), and a methodology note.
4. **Unavailable state** — replaces the whole body when the snapshot status is `unavailable`; the page header uses the alternate subtitle from the unavailable renderer.

Sidebar behavior: when either GitHub App page is active, the body gets class `github-app-view`, which hides the sidebar Workspace/Harness filter block (`.sidebar-filters`, `styles-github-app.css:8`). The GitHub App filters are global/date-agnostic; the sidebar filter does not affect this page.

## Controls and Fields

This page has **no editable inputs, buttons, or filters**. It is a read-only dashboard.

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Sidebar nav item **Productivity** | Link (`data-page="github-app"`) | Hidden until snapshot known | Hidden when snapshot `status === 'absent'` | Shows badge `#badge-github-app` with `delivery.totalProjectSessions` (`app.ts:134`). `<= 9999` rendered as plain number; `> 9999` as `x.xk` via `setBadge` (`app.ts:92-98`). |
| Sidebar nav item **Issue credits** | Link (`data-page="github-app-issue-credits"`) | Hidden until snapshot known | Same `.github-app-nav-item` visibility as Productivity | Badge `#badge-github-app-issue-credits` = `metrics.issues.length` (`app.ts:145`). |
| **Last activity** | Read-only text | — | `null` → "No activity yet"; invalid date → "Unknown"; otherwise `toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})` | Value is `metrics.delivery.lastActivityAt` (max `updated_at` string across project sessions; ISO timestamp). |
| Funnel stage widths | CSS variable `--funnel-width` | — | Start 100%; PR stage `max(46, round(prSessions/total*100))%`; merged stage `max(34, round(merged/total*100))%` | Width enforces minimum visible widths (46% / 34%) even for low conversion. On viewports ≤800px CSS overrides to 100% / 88% / 76% (`styles-github-app.css:329-331`). |
| Merge ratio chart | Chart.js mixed bar+line canvas (`#githubAppMergeRatioChart`, height 210) | — | Shown only when at least one of the 7 cohort days has `pullRequestsRaised > 0` | Destroyed/re-created on each page render via shared chart registry. |
| **Sort by** | — | — | Not present on this page | (Sort exists only on the Issue credits page.) |

### Actions

| Action/Button | Visibility | Behavior |
|---|---|---|
| Sidebar **Productivity** / **Issue credits** links | Visible whenever snapshot status is not `absent` (both items share the gating of the Productivity snapshot) | Navigate via `[data-page]` click handler (`app.ts:288-298`) to `renderGitHubApp` / `renderGitHubAppIssueCredits`. |
| No in-page buttons | — | Chart is non-interactive beyond Chart.js default hover tooltip (`interaction: { mode: 'index', intersect: false }`). |

## Data Displayed

### Snapshot states (`GitHubAppSnapshot`)

| Status | Meaning | UI result |
|---|---|---|
| `absent` | Path failed trust check, OR `data.db` does not exist | Both GitHub App nav items hidden; if current page is a GitHub App page, auto-navigate to `dashboard`. Page renderer would show unavailable, but route is normalized to dashboard before render. Badges cleared. |
| `unavailable` | `data.db` exists but `session-store.db` is missing, OR a query/parse failed, OR RPC errored/timed out (`app.ts` catches RPC errors as `{status:'unavailable'}`) | Nav items **remain visible** (section appears, pages show the unavailable state), badges cleared. |
| `ready` | Both DBs readable and all queries parsed | Metrics rendered; badges shown. |

### Header metrics

| Metric | Source | Format | Definition |
|---|---|---|---|
| **Last activity** | `metrics.delivery.lastActivityAt` | Locale medium date + short time; `null` → "No activity yet"; invalid → "Unknown" | Maximum `sessions.updated_at` among sessions with `session_type = 'project'` (lexicographic max in `buildDeliveryFunnel`). |

### Delivery funnel

Section heading: **Delivery funnel**; description: "Follow project sessions through issue links, PR links, and locally confirmed merges."; heading pill: `${mergeRate}% reach merge` where `mergeRate = round(sessionsWithMergedPullRequest / totalProjectSessions * 100)`, 0 when total is 0. If `totalProjectSessions === 0`, the funnel is replaced by inline message: **"Create a project session in the GitHub Copilot app to start this delivery path."**

The `<ol class="gha-funnel" aria-label="Project session delivery funnel">` has three stages:

| Stage (UI label) | Count | Detail text | Notes |
|---|---|---|---|
| **Project sessions** (stage 1, "start") | `totalProjectSessions` | "100% started" | Also renders an origin breakdown list: **With issue reference** (`sessionsWithIssue`, blue dot) and **Without issue reference** (`totalProjectSessions - sessionsWithIssue`, purple dot). Container has an `aria-label` giving the total, with-issue and without-issue counts in sentence form. |
| **Sessions linked to a PR** | `sessionsWithPullRequest` | `${pullRequestRate}% of sessions` where `pullRequestRate = round(sessionsWithPullRequest / totalProjectSessions * 100)` | Width `max(46, pullRequestRate)%`. |
| **Sessions with a confirmed merge** | `sessionsWithMergedPullRequest` | `${pullRequestMergeRate}% of PR sessions` where `pullRequestMergeRate = round(sessionsWithMergedPullRequest / sessionsWithPullRequest * 100)` (0 if no PR sessions) | Width `max(34, mergeRate)%`; count colored green. A merged session is also added to the PR-session set (`github-app-delivery-funnel.ts:174-178`), so merged ≤ PR ≤ total. |

All counts are formatted with `formatNum` (`1,000+` → `x.xK`, `1,000,000+` → `x.xM`; otherwise rounded integer string).

#### Funnel metric definitions (host: `github-app-delivery-funnel.ts`)

Project session universe: rows of `sessions` in `data.db` where `session_type = 'project'` (`PROJECT_SESSIONS_QUERY`).

**Direct evidence from `session-store.db`:**
- **Issue reference** (`sessionsWithIssue`): any `session_refs` row with `ref_type = 'issue'` whose `ref_value` parses as either (a) a bare positive integer issue number using the session's `repository` column, or (b) a qualified `owner/repo#N`, `owner/repo/N`? — exact accepted form is `(https://github.com/)?owner/repo(#|/issues/)N` (`parseIssueReference`, `github-app-issue-references.ts:68-90`); **or** a pasted GitHub issue URL (`https://github.com/owner/repo/issues/N`) found in `turns.user_message` for `turn_index IN (0, 1)` only (early turns; later links excluded as likely research links).
- **PR reference** (`sessionsWithPullRequest`): `session_refs` row with `ref_type = 'pr'` and numeric `ref_value` matching `/^[1-9]\d*$/` (trimmed). A structured PR reference alone never implies merge.
- **Merge evidence** (`sessionsWithMergedPullRequest`): a turn whose `assistant_response` matched SQL `LIKE '%merged%'` AND the same session has a PR reference, AND the response text matches one of the explicit regexes in `hasMergeEvidence` (`github-app-pr-references.ts:46-53`): `(has been|was|is) merged`, `successfully merged`, `merged successfully`, `(state|status)[:=] merged` (optional quotes), or a line starting `merged pull request` (case-insensitive). Negations such as "is not merged" or future "can merge" do not match. A merged session is always also counted as a PR session.

**Workspace evidence from `data.db`** (`WORKSPACE_DELIVERY_QUERY`), attributed only to the workspace's **primary session**:
- Session resolution: `workspaces.session_id`, else the most recent `workspace_session_aliases.session_id` ordered by `created_at DESC LIMIT 1`. Only counted if that session id is a project session.
- `hasDirectIssue`: `workspaces.source_issue_number IS NOT NULL` OR any `workspace_repo_contexts.source_issue_number IS NOT NULL` for the workspace.
- `hasPullRequest`: a created PR in the PR-outcomes CTE (see below) OR `workspaces.source_pr_number IS NOT NULL` OR any `workspace_repo_contexts.source_pr_number IS NOT NULL`.
- `hasMergedPullRequest`: the workspace's created-PR CTE row has `MAX(merged)=1`, OR `workspaces.source_pr_number IS NOT NULL` with `source_pr_merged_at IS NOT NULL` or `lower(source_pr_state)='merged'`, OR any repo context has `source_pr_number IS NOT NULL` with `source_pr_merged_at IS NOT NULL` or `lower(source_pr_state)='merged'`.

Workspace-created PR CTE (`WORKSPACE_CREATED_PULL_REQUESTS_CTE`, `github-app-pr-outcomes.ts`): one row per repository context that has `created_pr_number` (carrying `workspace_id`, `workspaceCreatedAt = workspaces.created_at`, and `merged = 1` when `created_pr_merged_at` is set or `lower(created_pr_state)='merged'`), UNION ALL one row per workspace that has `created_pr_number` but **no** context with a created PR (legacy fallback). A workspace with context PRs does not also count its legacy workspace `created_pr_*` fields (test: "uses context PRs without also counting legacy workspace fields"). Merge state without a created PR number is ignored (the CTE requires `created_pr_number IS NOT NULL`; test "requires a created PR number before counting merge metadata").

**Last activity**: max `updated_at` across project sessions (`null` when none).

### PR merge ratio · last 7 days

Section heading: **PR merge ratio · last 7 days**; description: "Current merged share of PRs from project workspaces created on each completed day."

If every cohort day has `pullRequestsRaised === 0`, chart area shows inline message: **"No PRs were raised in the last seven completed days."** Stats then show 7-day merge ratio `—` and "0 of 0 PRs".

Stats panel (`<dl class="gha-merge-ratio-stats">`):

| Label | Main value | Sub-text | Definition |
|---|---|---|---|
| **7-day merge ratio** | `percentage(recentMerged, recentRaised)%` or `—` when `recentRaised === 0` | `${formatNum(recentMerged)} of ${formatNum(recentRaised)} PRs` | `round(sum(pullRequestsMerged) / sum(pullRequestsRaised) * 100)` across the 7 daily cohorts. |
| **PRs raised** | `formatNum(recentRaised)` | "Last 7 completed days" | Sum of `pullRequestsRaised` across cohort days. |
| **PRs merged** | `formatNum(recentMerged)` | "From these daily cohorts" | Sum of `pullRequestsMerged` across cohort days. Note: "merged" is current merge state of those cohort PRs, not only merges that happened in the 7 days. |

Footnote under the card: **"Days are grouped by project-workspace creation date. Ratios update when those PRs merge."**

#### Cohort query and chart (`github-app-analytics.ts:21-40`, `page-github-app.ts:162-208`)

- Cohort days: recursive CTE generates `date('now','-7 days')` through `date('now','-1 day')` inclusive — **7 completed UTC days ending yesterday** (today excluded). Each day row is left-joined against `workspace_created_pull_requests` on `date(workspaceCreatedAt) = days.date`, returning `date`, `cohortPullRequestsRaised`, `cohortPullRequestsMerged` ordered by date ascending. Every day appears, including zero days.
- Chart (`createChart('githubAppMergeRatioChart', 'line', ..., options)`):
  - Labels: `MM/DD` parsed from `date` (`YYYY-MM-DD`).
  - Dataset 1 (bar, order 2): **PRs raised**, right `count` axis, background blue (`COLORS.blue + '3D'`), border blue, borderWidth 1, borderRadius 2.
  - Dataset 2 (line, order 1): **Merge ratio**, left `ratio` axis 0–100 with `%` tick callback; value per day = `round(pullRequestsMerged / pullRequestsRaised * 100)` when raised > 0, else `null` (gaps not spanned: `spanGaps: false`); green fill (`COLORS.green + '1F'`), border green width 2, point radius 3, tension 0.28.
  - Options: `interaction: { mode: 'index', intersect: false }`; legend bottom; x grid hidden; right `count` axis begins at zero, right position, no grid lines, integer ticks (`precision: 0`).
- If no day has raised PRs, `renderMergeRatioChart` returns early (no chart instance).

### Unavailable state

Shown when `snapshot.status !== 'ready'` and the page is rendered (i.e. status `unavailable`, or `absent` if reached directly before navigation redirect):
- Header H1 **GitHub App**, subtitle **"Project-session productivity from the local GitHub Copilot app."**
- Status card (`role="status"`, warning icon "!") with heading **"Productivity data is not available"** and body: **"The GitHub Copilot app is installed, but its local database could not be read. Make sure the `sqlite3` command is available, then reload the dashboard."** (`sqlite3` shown in `<code>`).
- No funnel, no chart, no retry button.

## Interactions

### Page load

- **Trigger:** The dashboard finishes initial data load (`onDataReady`) and the content page is rendered, or the user clicks **Productivity**.
- **Behavior:** During `onDataReady`, `refreshGitHubAppSnapshot()` fires both `getGitHubAppMetrics` and `getGitHubAppIssueCredits` in parallel (each `.catch` → `{status:'unavailable'}`), before `navigateTo(currentPage)` renders the page. The snapshot is stored in module-level state (`githubAppSnapshot` in `app.ts`) for the lifetime of the webview; navigating away and back re-renders from the stored snapshot without re-querying. If page is opened before snapshot resolves, initial state is `absent`, so route normalization and nav visibility reflect that until the snapshot arrives.
- **Success:** `renderGitHubApp` draws header, funnel, merge-ratio card, then creates the chart. Body class `github-app-view` hides sidebar filters. Active nav link highlighted.
- **Failure:** RPC rejection is converted to `unavailable`; page renders the unavailable state (if navigated to it) and badges are cleared. If `data.db` is missing/untrusted, snapshot is `absent`, nav items stay hidden, and any GitHub App page request redirects to `dashboard`.

### Availability gating at app startup / snapshot application

- **Trigger:** Snapshot resolves (`applyGitHubAppSnapshot`) or RPC fails.
- **Behavior:** `.github-app-nav-item` elements (the "GitHub App" group header, Productivity, Issue credits) get `hidden = !visible` where `visible = status !== 'absent'`. If not visible and the current page is a GitHub App page, `navigateTo('dashboard')` is called.
- **Success (`ready`):** badge on Productivity = `totalProjectSessions`; Issue credits badge updated separately from its own snapshot (`issues.length` on ready, cleared otherwise).
- **Failure (`unavailable`):** section stays visible, no badges, pages render unavailable message.

### Empty project sessions

- **Trigger:** `status === 'ready'` and `delivery.totalProjectSessions === 0`.
- **Behavior:** Funnel card shows "Create a project session in the GitHub Copilot app to start this delivery path." pill "0% reach merge"; chart area likely shows the no-PRs empty message unless cohort data exists (cohort PRs can exist even with zero `project` sessions since cohorts are based on `workspaces`), stats show `—`.

### Empty recent PRs

- **Trigger:** ready snapshot, `workspacePrCohorts` all have `pullRequestsRaised === 0` (common when only older workspaces raised PRs).
- **Behavior:** chart replaced by "No PRs were raised in the last seven completed days."; stats: ratio `—`, "0 of 0 PRs", raised 0, merged 0.

### Navigation away

- **Trigger:** User clicks another sidebar item.
- **Behavior:** `navigateTo` removes `github-app-view` class, destroys charts via `renderPage` (`destroyCharts()`), renders target page. Sidebar filters reappear. Snapshot is not refreshed.

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| RPC `getGitHubAppMetrics` (`panel-rpc.ts:817` → `loadGitHubAppMetrics()`) | Once per webview data load (`refreshGitHubAppSnapshot` in `app.ts:151-159`) | none | `GitHubAppSnapshot`: `{status:'absent'}` \| `{status:'unavailable'}` \| `{status:'ready', metrics: GitHubAppMetrics}` | Webview RPC timeout 120s (`shared.ts:13`). RPC error mapped to `unavailable` in `app.ts`. |
| External process: `sqlite3 -readonly -json <db> <sql>` (`github-app-database.ts:43-60`) | Inside each loader query | DB path = `$COPILOT_HOME/data.db` (if `COPILOT_HOME` non-empty, resolved) or `~/.copilot/data.db`; session store = `session-store.db` in same directory | JSON rows on stdout | `execFile('sqlite3', ...)`, timeout **10s**, `maxBuffer` **2 MiB**, cwd `os.tmpdir()`. Any non-zero exit rejects. Both paths must pass `assertTrustedPath` or result is `absent`. |
| Local DB query: project sessions (`PROJECT_SESSIONS_QUERY`) | `loadGitHubAppDeliveryFunnel` | — | `{sessionId, updatedAt}` rows | `SELECT id, updated_at FROM sessions WHERE session_type = 'project'` in `data.db`. Empty result is valid (empty funnel). |
| Local DB query: workspace delivery (`WORKSPACE_DELIVERY_QUERY`) | same, in parallel with 5 queries | — | rows `{sessionId|null, hasDirectIssue 0/1, hasPullRequest 0/1, hasMergedPullRequest 0/1}` | Uses `workspaces`, `workspace_repo_contexts`, `workspace_session_aliases` + PR-outcome CTE in `data.db`. |
| Local DB query: session issues (`SESSION_ISSUES_QUERY`) | same | — | `{sessionId, repository, refValue, source:'reference'\|'pasted-link'}` | `session-store.db`: `session_refs` ref_type='issue' UNION ALL `turns` with `turn_index IN (0,1)` and `user_message LIKE '%github.com/%/issues/%'`. |
| Local DB query: session PRs (`SESSION_PULL_REQUESTS_QUERY`) | same | — | `{sessionId, refValue}` | `session-store.db`: `SELECT DISTINCT session_id, ref_value FROM session_refs WHERE ref_type='pr'`. |
| Local DB query: merge evidence (`SESSION_MERGE_EVIDENCE_QUERY`) | same | — | `{sessionId, response}` | `turns.assistant_response LIKE '%merged%'` AND session has a PR ref. |
| Local DB query: 7-day PR cohorts (`WORKSPACE_PR_COHORT_QUERY`) | `loadGitHubAppMetrics` (parallel with funnel) | — | 7 rows `{date, cohortPullRequestsRaised, cohortPullRequestsMerged}` | `data.db`. Parser rejects empty or malformed rows (`parseGitHubAppWorkspacePrCohorts` throws → `unavailable`). |
| External network | — | — | — | **None.** No network calls; entirely local read-only SQLite. |

Empty query output (`''`) parses as `[]`; malformed JSON or non-array throws → loader returns `unavailable`. Unexpected row shapes in project sessions/workspace delivery throw → `unavailable` (no fallback metrics).

## Page Relationships

- **From:** Sidebar **Productivity** link (only when GitHub App snapshot not `absent`); direct page routing `data-page="github-app"`; initial page always starts on dashboard/timeline/curiosity, so this page is reached by navigation (no deep-link URL parameter). Dashboard/shell `app.ts` stores snapshot shared with Issue credits.
- **To:** Sidebar links to any other page; **Issue credits** (`github-app-issue-credits`) sibling. Clicking **Issue credits** uses the separately fetched snapshot.
- **Data coupling:** Both GitHub App pages are refreshed together at `onDataReady` via `Promise.all` of `getGitHubAppMetrics` and `getGitHubAppIssueCredits`; both read the same two SQLite files (`~/.copilot/data.db`, `session-store.db`). Productivity snapshot controls nav visibility for **both** pages and the dashboard-redirect behavior. Data is not recomputed when the webview's workspace/harness sidebar filter changes (filters hidden on these pages). A full extension reload / dataReady refresh (e.g., force reload) refetches snapshots.

## Business Rules and Edge Cases

- **Feature gating:** Nav group and both pages hidden when `status === 'absent'` (missing `data.db` or rejected/untrusted path). Visible but degraded when `unavailable`. Docs/README say "This section appears only when the local GitHub Copilot app is installed" — code precisely gates on the presence/trust of `$COPILOT_HOME/data.db` (or `~/.copilot/data.db`) and does not verify app installation otherwise. The unavailable message itself says "The GitHub Copilot app is installed, but…" regardless of actual cause.
- **Read-only, local:** sqlite3 is invoked with `-readonly`; no writes and no network.
- **`sqlite3` CLI dependency:** missing binary or error → all queries fail → `unavailable` (if `data.db` exists) with guidance to install `sqlite3` and reload.
- **`session-store.db` missing** while `data.db` exists → `unavailable` (not `absent`), because funnel needs session-store issue/PR/merge evidence.
- **Early pasted links only:** only user messages on turn indexes 0 and 1 are scanned for GitHub issue URLs; later turns excluded. Structured `session_refs` issue refs count regardless of turn. Pasted prose like "Issue 789" does not count.
- **Merge is "locally confirmed":** requires explicit assistant wording regex (or workspace `merged_at`/state fields), not mere `LIKE '%merged%'`; structured PR refs never imply merge. Workspace `source_pr_*` fields without a created PR number do not count in the cohort CTE; legacy `created_pr_*` on `workspaces` is ignored when any `workspace_repo_contexts` row for that workspace has `created_pr_number`.
- **Workspace outcome attribution:** each workspace contributes at most to its primary session (`workspaces.session_id`) or latest alias if no primary; other aliases do not inherit the outcome (test: "attributes a workspace outcome only to its primary session").
- **Cohort window uses SQLite `date('now')` (UTC)**; "today" is excluded; 7 rows always expected. Invalid/malformed cohort response (empty string parses `[]`) causes `unavailable` for the whole Productivity page.
- **No retry button:** user is instructed to reload the dashboard; a fresh webview load retries.
- **Formatting:** counts use `formatNum`; percentages rounded to whole numbers; chart ratios on 0–100 axis.
- **Accessibility evidenced:** funnel is an ordered list with `aria-label="Project session delivery funnel"`; start stage has descriptive `aria-label`; unavailable card `role="status"`; badges `aria-live="polite" aria-atomic="true"` with `aria-label`s; chart canvas relies on Chart.js (no explicit table fallback).
- **Responsive:** ≤800px header stacks vertically, funnel widths fixed to 100/88/76%, merge-ratio layout becomes one column, stats become three columns.

## Recreation Checklist

- [ ] Add hidden-by-default sidebar group **GitHub App** with nav items **Productivity** (`data-page="github-app"`, badge `badge-github-app`) and **Issue credits** (`data-page="github-app-issue-credits"`, badge `badge-github-app-issue-credits`).
- [ ] Fetch snapshots once at data-ready in parallel; catch RPC errors as `unavailable`; treat `absent` as hide + redirect to dashboard; keep visible for `unavailable`.
- [ ] Resolve DB paths: `$COPILOT_HOME/data.db` or `~/.copilot/data.db`, `session-store.db` sibling; validate trusted paths; check `data.db` existence → absent, session-store existence → unavailable; run `sqlite3 -readonly -json` with 10s timeout and 2 MiB buffer.
- [ ] Implement project session query (`session_type = 'project'`), workspace delivery query with primary/latest-alias attribution, and session-store issue/PR/merge-evidence queries with exact regexes and early-turn pasted link rule.
- [ ] Implement workspace-created PR CTE (contexts first, legacy workspace fallback only when no context PR; merged when `*_merged_at` set or state `merged`) and 7 completed-day cohort query.
- [ ] Render unavailable state with exact text and `role="status"`.
- [ ] Render header with Last activity formatting (`No activity yet` / `Unknown` / locale medium+short) and exact subtitles for ready vs unavailable.
- [ ] Render delivery funnel with merge pill, origin breakdown, three stages, correct detail percentages and min widths; handle zero sessions inline message.
- [ ] Render PR merge ratio card: empty message when no raised PRs, stats with `—` fallback, mixed bar/line chart (axes, colors, spanGaps false, 210px height), and footnote.
- [ ] Hide sidebar filters (`.github-app-view`) on both GitHub App pages; format counts via `formatNum`; set nav badges with `x.xk` cap behavior.
- [ ] Verify with unit fixtures from `github-app-analytics.test.ts` (availability, early pasted links, explicit merge only, alias attribution, context-vs-legacy PR precedence).
