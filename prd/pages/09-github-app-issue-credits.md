# 09. GitHub App Issue Credits

> **Section:** GitHub App (sidebar group; nav label **Issue credits**)
> **Route key:** `github-app-issue-credits` (page H1: **Issue credits**)
> **Source files:** `src/webview/page-github-app-issue-credits.ts`, `src/webview/styles-github-app-issue-credits.css`, `src/webview/page-github-app-issue-credits.test.ts`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/panel-rpc.ts`, `src/core/github-app-issue-credits.ts`, `src/core/github-app-issue-credit-model.ts`, `src/core/github-app-issue-references.ts`, `src/core/github-app-database.ts`, `src/core/types/github-app-types.ts`, `src/core/github-app-issue-credits.test.ts`, `src/webview/shared.ts` (`formatNum`)
> **Host availability:** Both (VS Code panel and GitHub Copilot app canvas) when the local GitHub Copilot app database exists; conditionally visible via the Productivity snapshot. Requires `sqlite3`. Makes outbound HTTPS requests to `github.com` for organization avatar images only.

## Overview

The Issue credits page shows **rough relative estimates of where AI usage was spent across GitHub issues**, based entirely on local GitHub Copilot app data. It links GitHub issues to local workspace sessions (via workspace IDs, session aliases, creator/coordinating creator IDs, local issue references, and issue URLs pasted in the first two turns), sums locally recorded `total_nano_aiu` usage per linked session, and converts that to normalized share-of-mapped-spend percentages and session coverage.

All figures are explicitly presented as rough relative estimates, **not** accurate AI Credit or billing figures, and absolute credit totals are intentionally never displayed.

## Layout and Regions

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Issue credits                                            [Rough estimate] │
│ Roughly compare where AI usage was spent across related local sessions.   │
├───────────────────────────────────────────────────────────────────────────┤
│ ┌─────────────────────┬───────────────────────────┬─────────────────────┐ │
│ │ MAPPED USAGE SHARE  │ HIGHEST ROUGH SHARE       │ 3 facts             │ │
│ │ 100%                │ [avatar] owner/repo       │ Issues found     N  │ │
│ │ Normalized across N │          #123      75.0%  │ Usage coverage  NN% │ │
│ │ unique issue-linked │                           │ Usage records   N / N│
│ │ sessions            │                           │                     │ │
│ └─────────────────────┴───────────────────────────┴─────────────────────┘ │
│ ┌───────────────────────────────────────────────────────────────────────┐ │
│ │ Approximate spend by issue                         Sort by [select▾]   │ │
│ │ Sessions are reconciled through workspace IDs, aliases, creator IDs,  │ │
│ │ coordinating creator IDs, local issue references, and issue links      │ │
│ │ pasted when a session starts.                                          │ │
│ │                                                                        │ │
│ │ ISSUE                                SESSION COVERAGE  APPROX SPEND    │ │
│ │ (1) [av] repo  #123                  6 of 6  ▓▓▓▓▓▓    75.0% ▓▓▓▓▓      │ │
│ │ (2) [av] repo  #456                  2 of 2  ▓▓▓▓▓▓    25.0% ▓▓▓▓       │ │
│ │                                                                        │ │
│ └───────────────────────────────────────────────────────────────────────┘ │
│ Method footnote: "These percentages are rough relative estimates, not    │
│ accurate AI Credit or billing figures. ..."                              │
└───────────────────────────────────────────────────────────────────────────┘
```

Regions:
1. **Header** — H1 **Issue credits**, subtitle, pill badge **"Rough estimate only"** (ready state).
2. **Summary overview card** (`aria-label="Issue credit summary"`) — 3 columns: Mapped usage share, Highest rough share (conditional), and three fact stats.
3. **Issue credit table card** — heading, explainer text, **Sort by** select, and either an inline empty message or a table of ranked issue rows.
4. **Method footnote** — permanently visible below the table card in ready state.
5. **Unavailable state** — replaces body when snapshot is not `ready`.

Sidebar filters (Workspace / Harness) are hidden because `github-app-view` is applied to the body for this route (`styles-github-app.css:8`). All metrics are global across the local Copilot app database; no page-level filter exists.

## Controls and Fields

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| **Sort by** (`#gha-credit-sort`) | `<select>` with label "Sort by" | `credits` ("Approximate spend share") | `credits` = **Approximate spend share**; `sessions` = **Linked sessions**; `issue` = **Repository and issue** | On `change`, accepts only those three values; updates module-local `sort` and re-renders the whole page (re-binds listener). No persistence of sort choice across navigation. |
| **Organization avatar** | `<span class="gha-org-avatar">` with fallback initial + `<img>` | — | Image URL `https://github.com/{encodeURIComponent(owner)}.png?size={2*size}`; `alt=""`, `loading="lazy"`, `referrerPolicy="no-referrer"` | Owner = repository substring before first `/`. Fallback letter = uppercase first character of owner rendered behind the image. `onerror` hides the `<img>` (fallback letter stays visible). Sizes: 26px in Highest rough share, 20px in table rows (requested image sizes 52 and 40). |
| Rank badge | Derived, not an input | — | Top 3 get classes `gha-issue-rank-1/2/3` (purple / blue / green); others neutral | Rank = current sorted row index + 1. |
| No search/filter controls | — | — | — | Page shows every linked issue; no pagination, no limit, no date/workspace filter (sidebar filters hidden). |

### Actions

| Action/Button | Visibility | Behavior |
|---|---|---|
| Sidebar **Issue credits** link (`data-page="github-app-issue-credits"`) | Visible when Productivity snapshot status is not `absent` (same `.github-app-nav-item` gate as Productivity). Badge shows `issues.length` when ready, hidden/cleared otherwise. | Navigates to this page; renders from stored snapshot (`githubAppIssueCreditsSnapshot`). |
| Sidebar **Productivity** link | Same gate | Navigates to [08. GitHub App Productivity](./08-github-app-productivity.md). |
| Links inside issues (repository / avatar / `#number`) | — | Not links; plain text. No drill-through, no modal. |
| Table rows | — | No click action; CSS hover only highlights row background. |

## Data Displayed

### Snapshot states (`GitHubAppIssueCreditsSnapshot`)

| Status | Meaning | UI |
|---|---|---|
| `absent` | DB path failed trust check OR `data.db` missing | Nav hidden (via Productivity snapshot); pages redirect to dashboard. Loader returns `{status:'absent'}`. |
| `unavailable` | `session-store.db` missing OR query/parse failure OR RPC rejection/timeout | Nav stays visible; page shows unavailable card; Issue credits badge cleared. |
| `ready` | All four queries succeeded and parsed | Metrics rendered; badge = number of issues. |

### Unavailable state

- Header H1 **Issue credits**, subtitle **"Rough relative usage estimates for GitHub issues from local GitHub Copilot app sessions."** (no "Rough estimate only" pill).
- Status card (`role="status"`, warning icon "!") with heading **"Issue credit data is not available"** and message: **"The GitHub Copilot app is installed, but its local session or usage database could not be read. Make sure the `sqlite3` command is available, then reload the dashboard."**

### Ready header

- H1 **Issue credits**; subtitle **"Roughly compare where AI usage was spent across related local sessions."**
- Right pill: **"Rough estimate only"**.

### Summary overview (`summary()` in `page-github-app-issue-credits.ts:91-121`)

1. **Mapped usage share** block (`.gha-credit-total`):
   - Label: "Mapped usage share"
   - Big value: **"100%"** when `metrics.issues.length > 0`, otherwise **"0%"** (hardcoded normalized total — not a computed metric).
   - Caption: "Normalized across {formatNum(metrics.linkedSessionCount)} unique issue-linked sessions".
2. **Highest rough share** block (only rendered when at least one issue exists):
   - Label: "Highest rough share".
   - Top issue selected by `compareIssues('credits')` (estimatedCredits desc, then linkedSessionCount desc, then repository asc, then issueNumber asc).
   - 26px org avatar, `{repository}` followed by bold `#{issueNumber}`, and italic share value in 1 decimal `%`: `estimatedCredits / totalIssueEstimate(issues) * 100`, where `totalIssueEstimate` is the sum of every issue's `estimatedCredits` (so a session shared by two issues is counted in both, and shares across issues sum to 100%).
3. **Facts** (`<dl class="gha-credit-facts">`):

| Label | Value | Definition |
|---|---|---|
| **Issues found** | `formatNum(metrics.issues.length)` | Number of distinct issue keys (`lowercase(repository)#issueNumber`) reconstructed. |
| **Usage coverage** | `{coverage}%` | `round(pricedSessionCount / linkedSessionCount * 100)`, or 0 if `linkedSessionCount === 0`. |
| **Usage records** | `formatNum(pricedSessionCount)` followed by small `/ {formatNum(linkedSessionCount)}` | Unique priced sessions (with a usage record) over unique linked sessions across all issues. |

Note: `metrics.estimatedCredits` (absolute AI-credit equivalent from unique sessions) is computed by the host but **not displayed anywhere** (test asserts absolute figures 180/240 do not appear in rendered text).

### Issue table — "Approximate spend by issue"

Heading: **Approximate spend by issue**. Explainer under heading: **"Sessions are reconciled through workspace IDs, aliases, creator IDs, coordinating creator IDs, local issue references, and issue links pasted when a session starts."**

Empty state (when `metrics.issues.length === 0`): inline message **"No GitHub issues are linked to local project sessions yet."** — table is not rendered.

Columns: **Issue** | **Session coverage** | **Approximate spend share** (first column left-aligned, others right-aligned; wrapper scrolls horizontally on narrow viewports; table `min-width: 620px` below 560px).

| Column | Cell contents | Formats / definitions |
|---|---|---|
| **Issue** | Rank circle (`index + 1`), 20px org avatar, repository string (muted small text), bold `#{issueNumber}` | Rank top 3 styled purple/blue/green. Repository casing is preserved as first seen; identity dedupe is case-insensitive (`githubIssueKey` lowercases repository). |
| **Session coverage** | Bold `formatNum(pricedSessionCount)` + muted ` of {formatNum(linkedSessionCount)}`; thin green meter with `width: coverage%` and `aria-label="{Math.round(coverage)}% usage coverage"`; if `pricedSessionCount < linkedSessionCount`, orange warning `Usage missing for {formatNum(linkedSessionCount - pricedSessionCount)}` | `coverage = pricedSessionCount / linkedSessionCount * 100` (0 if none). |
| **Approximate spend share** | Bold `formatPercentage(creditShare)` where creditShare = `estimatedCredits / totalIssueEstimate(all issues) * 100`, formatted with `toLocaleString` 1 decimal + `%`; muted "of mapped spend"; purple bar with `width: creditShare%` | Percentages are relative to the sum of per-issue estimates (shared sessions can count in multiple issues before normalization). |

Sorting comparators (`compareIssues`, `page-github-app-issue-credits.ts:52-70`):

| Sort value | Label | Order |
|---|---|---|
| `credits` (default) | Approximate spend share | `estimatedCredits` desc → `linkedSessionCount` desc → repository `localeCompare` asc → issueNumber asc |
| `sessions` | Linked sessions | `linkedSessionCount` desc → `estimatedCredits` desc → repository asc → issueNumber asc |
| `issue` | Repository and issue | repository asc → `issueNumber` **desc** |

Default host order matches `credits` (`github-app-issue-credit-model.ts:188-193`).

### Method footnote (always shown in ready state)

> "These percentages are rough relative estimates, not accurate AI Credit or billing figures. They normalize locally recorded `total_nano_aiu` usage across linked issues to show approximately where usage was spent. Each issue counts a linked session once; shared sessions can contribute to more than one issue before the percentages are normalized. Pasted links are accepted from the first two turns so later research links do not create unrelated issue entries. Organization avatars are loaded directly from GitHub."

(`total_nano_aiu` and `sqlite3` are rendered in `<code>`.)

### Issue credit estimation model (host)

**Constants:** `NANO_AIU_PER_AI_CREDIT = 1_000_000_000` (`github-app-issue-credit-model.ts:18`).

**Data sources — four parallel SQLite queries** (`github-app-issue-credits.ts`):

1. `WORKSPACE_ISSUES_QUERY` (from `data.db`):
   - `workspace_repo_contexts` rows where `source_issue_number IS NOT NULL`: `workspaceId = workspace_id`, `repository = repo_full_name`, `issueNumber = source_issue_number`.
   - UNION ALL legacy `workspaces` rows where `source_issue_number IS NOT NULL` **and no** `workspace_repo_contexts` row for that workspace has `source_issue_number` (avoids double counting; prefers context rows): `workspaceId = id`, `repository = source_issue_repo_full_name`, `issueNumber = source_issue_number`.
2. `WORKSPACE_SESSIONS_QUERY` (from `data.db`): distinct `(workspaceId, sessionId)` pairs drawn from four sources:
   - `workspaces.session_id`
   - `workspaces.creator_session_id`
   - `workspaces.coordinating_creator_session_id`
   - `workspace_session_aliases (workspace_id, session_id)`
3. `SESSION_ISSUES_QUERY` (from `session-store.db`, shared with the Productivity funnel):
   - `session_refs` rows with `ref_type = 'issue'`, joined to `sessions.repository`, source `'reference'`.
   - `turns.user_message` for `turn_index IN (0, 1)` containing `LIKE '%github.com/%/issues/%'`, source `'pasted-link'`.
4. `SESSION_USAGE_QUERY` (from `session-store.db`): `SELECT session_id, SUM(total_nano_aiu) AS totalNanoAiu FROM assistant_usage_events WHERE total_nano_aiu IS NOT NULL AND total_nano_aiu >= 0 GROUP BY session_id`. Multiple rows per session are summed; negative/NULL ignored. Missing usage record = session unpriced.

**Parsing / normalization** (`github-app-issue-references.ts`):

- `normalizeGitHubRepository`: trims, removes leading `https://github.com/` or `http://github.com/` (case-insensitive), trailing `.git`, leading/trailing slashes; requires exactly two non-empty segments (`owner/repo`), else invalid.
- `githubIssueKey`: `${repository.toLowerCase()}#${issueNumber}` (case-insensitive dedupe).
- Structured issue reference (`source: 'reference'`): accepts `^\d+$` (uses session's `repository`, issue number must be > 0 safe integer) or `(https://github.com/)?owner/repo(#|/issues/)N` (case-insensitive). Anything else (e.g. "mentioned #13") is ignored.
- Pasted link (`source: 'pasted-link'`): regex `/https?:\/\/github\.com\/([^/\s]+\/[^/#?\s]+)\/issues\/(\d+)/gi` extracts all issue URLs from the user message; duplicates within a message deduped; repository comes from URL, not session.
- Workspace issue rows: non-empty workspaceId, valid normalized repository, positive safe-integer issue number; invalid rows ignored.
- Workspace session rows: non-empty workspaceId & sessionId.
- Session usage rows: non-empty sessionId, non-negative safe-integer `totalNanoAiu`; invalid rows ignored.

**Linking issues to sessions** (`issueCandidates` + `linkIssuesToSessions`):

For each workspace (union of workspaces with session rows and workspaces with direct issue rows):
1. If the workspace has one or more **direct** issue rows, those are its candidates (session-level references cannot replace/augment a direct workspace issue — test "does not replace a direct issue with unrelated session references").
2. Otherwise collect all issue references/pasted links found in **any** of the workspace's sessions:
   - If any are explicit pasted links (`source === 'pasted-link'`), use those.
   - Else if there is **exactly one** distinct referenced issue, use it.
   - Else (two or more non-pasted references, i.e. ambiguous) attribute **none** (test "does not attribute an ambiguous workspace to every referenced issue").
3. Every candidate issue gets all of the workspace's session IDs added to its `Set` (a session shared across workspaces is counted once per issue).

**Per-issue estimate:**

- `linkedSessionCount = issue.sessionIds.size`
- `pricedSessionCount` = number of those sessions with an entry in `usageBySession`
- `estimatedCredits = (sum of totalNanoAiu over priced session IDs) / 1_000_000_000`
- `allLinkedSessions` = union of all issues' session IDs → `metrics.linkedSessionCount`
- `allPricedSessions` = union of priced session IDs → `metrics.pricedSessionCount`
- `metrics.estimatedCredits = sum(totalNanoAiu of allLinkedSessions) / 1e9` (unique-session total; unused by UI)
- Issues sorted by `estimatedCredits` desc, `linkedSessionCount` desc, repository asc, issueNumber asc.

**Caveats captured by the model/UI:** percentages normalize relative spend, not billing; shared sessions can contribute to multiple issues; coverage shows missing usage; pasted links limited to first two turns; ambiguous multi-issue workspaces are skipped; no double counting of context vs legacy workspace issue fields; case-insensitive repo dedupe.

## Interactions

### Page load

- **Trigger:** Initial dashboard data-ready or sidebar navigation to **Issue credits**.
- **Behavior:** Reads already-fetched `githubAppIssueCreditsSnapshot` from module state (`app.ts:52`, populated in `refreshGitHubAppSnapshot` alongside Productivity with `getGitHubAppIssueCredits`). Renders `renderGitHubAppIssueCredits`.
- **Success (`ready`):** renders header, summary, table sorted `credits`, footnote; binds `#gha-credit-sort` change handler; body gets `github-app-view` (hides sidebar filters); nav badge shows issue count.
- **Failure (`unavailable`/`absent`):** renders unavailable state (for `unavailable`); for `absent`, nav hidden and page request redirects to dashboard.

### Change sort order

- **Trigger:** User changes the **Sort by** select to Linked sessions or Repository and issue.
- **Behavior:** `change` handler validates value in `['credits','sessions','issue']`, updates local `sort`, calls `renderPage()` which re-renders the entire page with rows sorted by the chosen comparator and the select option marked `selected`. Listener is reattached after re-render.
- **Success:** Rows, rank numbers (1..N) and top-3 highlight classes reorder; **"Highest rough share"** summary does not change (always computed with credits comparator). Avatar images are recreated (may re-request or use cache).
- **Failure:** Invalid values ignored; page unchanged.

### Empty dataset (no linked issues)

- **Trigger:** `status === 'ready'` with `metrics.issues = []`.
- **Behavior:** Summary shows **0%** mapped share, caption "Normalized across 0 unique issue-linked sessions", no "Highest rough share" block, facts Issues found 0, Usage coverage 0%, Usage records 0 / 0. Table card shows **"No GitHub issues are linked to local project sessions yet."** Method footnote remains. Badge cleared (since `issues.length === 0` sets badge "0" actually: `setBadge` is called on ready with 0, showing `0` — not cleared; only non-ready clears).
- **Note on contradiction:** Mapped usage share is `0%` while the pill "Rough estimate only" remains.

### Missing usage for some sessions

- **Trigger:** Some linked sessions have no `assistant_usage_events` row.
- **Behavior:** Usage coverage below 100%; per-row orange **"Usage missing for N"** under the meter; priced counts lower than linked counts; estimated credits computed only from priced sessions.

### Shared session across multiple issues

- **Trigger:** One session belongs to workspaces linked to different issues, or a pasted message references multiple issue URLs.
- **Behavior:** Session counted once within each issue; appears in multiple issue rows; per-issue estimates share computed over all issues may double-count the session in the denominator; top-level `linkedSessionCount`/`pricedSessionCount` count unique sessions; footnote explains.

### Network avatar load / failure

- **Trigger:** Rendering summary top issue or table rows.
- **Behavior:** Browser requests `https://github.com/{owner}.png?size=40|52` directly, `no-referrer`, lazy loading. Only the repository owner name is sent; no session content or usage data.
- **Success:** Avatar covers the fallback letter.
- **Failure (blocked/offline/404):** `onerror` hides the image; colored initial letter stays visible. No error UI.

### Navigation away / back

- **Trigger:** Sidebar navigation.
- **Behavior:** Chart-free page; re-render on return uses stored snapshot and resets sort to `credits`. No refetch.

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| RPC `getGitHubAppIssueCredits` (`panel-rpc.ts:818` → `loadGitHubAppIssueCredits()`) | Once per webview data load (`refreshGitHubAppSnapshot`, `app.ts:151-159`) | none | `GitHubAppIssueCreditsSnapshot`: `{status:'absent'}` \| `{status:'unavailable'}` \| `{status:'ready', metrics:{issues: GitHubAppIssueCreditEstimate[], linkedSessionCount, pricedSessionCount, estimatedCredits}}` | 120s webview RPC timeout; RPC rejection mapped to `unavailable`. |
| `sqlite3 -readonly -json <db> <sql>` | Inside loader, 4 queries in parallel | DB/session-store paths as in Productivity (`$COPILOT_HOME` or `~/.copilot`); 10s timeout, 2 MiB buffer, cwd tmpdir | JSON rows | Trusted-path failure → `absent`; missing `data.db` → `absent`; missing `session-store.db` → `unavailable`; any query/parse failure → `unavailable` (logged via `warnCore`). |
| Local DB query: workspace issues (`WORKSPACE_ISSUES_QUERY`) | Loader | — | `{workspaceId, repository, issueNumber}` | `data.db`: `workspace_repo_contexts` UNION ALL legacy `workspaces` guarded by `NOT EXISTS` context issue. |
| Local DB query: workspace sessions (`WORKSPACE_SESSIONS_QUERY`) | Loader | — | `{workspaceId, sessionId}` | `data.db`: workspaces `session_id`, `creator_session_id`, `coordinating_creator_session_id`, `workspace_session_aliases`. |
| Local DB query: session issues (`SESSION_ISSUES_QUERY`) | Loader | — | `{sessionId, repository, refValue, source}` | `session-store.db`; structured refs + first-two-turn pasted GitHub issue URLs. |
| Local DB query: session usage (`SESSION_USAGE_QUERY`) | Loader | — | `{sessionId, totalNanoAiu}` | `session-store.db`: `SUM(total_nano_aiu)` from `assistant_usage_events` where non-null and ≥ 0, grouped by session. |
| External HTTP GET `https://github.com/{owner}.png?size=40` / `?size=52` | Page render (summary leader avatar 26px → size 52; table rows 20px → size 40) | `owner` = `encodeURIComponent(repo owner)` | Avatar image | Browser-side `<img>`, `loading="lazy"`, `alt=""`, `referrerPolicy="no-referrer"`; failure hides img. |

## Page Relationships

- **From:** Sidebar **Issue credits** link (visible when GitHub App snapshot not `absent`), direct routing `data-page="github-app-issue-credits"`.
- **To:** Sidebar links; sibling [08. GitHub App Productivity](./08-github-app-productivity.md). No outbound links from issues/rows.
- **Data coupling:** Shares SQLite database files and the session-issue parsing with Productivity; fetched in the same `refreshGitHubAppSnapshot` batch. Visibility gate is driven by Productivity's snapshot status, while badge and render state come from this page's own snapshot. Neither page's data is affected by sidebar Workspace/Harness filters (hidden on both). Both re-fetch only on a fresh dataReady/reload.

## Business Rules and Edge Cases

- **Positioning / billing disclaimer:** must always label as rough estimate only; never show absolute credit values; footnote and header pill are mandatory.
- **Availability and gating:** mirrors Productivity (`absent` hidden, `unavailable` shown with guidance, path trust validated, `sqlite3` required, read-only). Issue credits badge = issues count on `ready` (including `0` displayed), cleared when not ready.
- **Reconciliation precedence:** direct workspace issue (repo context preferred over legacy workspace fields) > explicit pasted links in workspace sessions > single unambiguous session reference; ambiguous multiple non-pasted references yield no issue (session usage not attributed).
- **Pasted links only in turns 0 and 1**; all URLs within that message are extracted; later turn links ignored.
- **Usage sums:** negative/NULL `total_nano_aiu` excluded; multiple usage events per session summed; sessions without a non-negative usage row count as linked but not priced.
- **Shared sessions:** counted once per issue (Set), may contribute to multiple issues; per-issue shares normalized over summed issue estimates; aggregate linked/priced counts are unique sessions.
- **Percent precision:** `formatPercentage` uses `toLocaleString` with exactly 1 decimal (`75.0%`, `100.0%`); overview usage coverage is rounded integer; top-3 rank styling.
- **External privacy:** only GitHub org avatar requests leave the machine; no usage/session content included. README privacy section emphasizes local, read-only reconciliation and avatars loaded directly from GitHub.
- **Empty vs unavailable:** empty is a ready state with zero issues and its own message; unavailable is an error state with different wording.
- **Accessibility:** summary `<section aria-label="Issue credit summary">`; sort select has visible `<span>Sort by</span>` label (not `for`/`id`-associated label); meters have `aria-label`; unavailable card `role="status"`; rank visuals decorative text; avatar `alt=""`.
- **Responsive:** ≤800px summary becomes 2 columns with facts spanning full width and table heading stacks; ≤560px summary single column and table min-width 620px with horizontal scroll.
- **Test evidence:** `page-github-app-issue-credits.test.ts` verifies 75.0%/25.0% shares, absence of absolute numbers 180/240, disclaimer text, avatar src `https://github.com/microsoft.png?size=52` and `referrerpolicy="no-referrer"`. `github-app-issue-credits.test.ts` covers alias de-duplication, cross-workspace aggregation, session issue fallback, direct-issue precedence, ambiguity skip, pasted link dedupe, multiple pasted links, malformed row tolerance, availability states.

## Recreation Checklist

- [ ] Add nav item **Issue credits** under hidden-by-default GitHub App group with badge `badge-github-app-issue-credits`; gate visibility on Productivity snapshot; hide sidebar filters on route.
- [ ] Implement loader: path resolution/trust checks, `data.db` vs `session-store.db` existence semantics, 4 parallel read-only SQLite queries, malformed-row tolerance, unavailable on failure.
- [ ] Implement aggregation exactly: repo normalization, case-insensitive issue key, workspace issue precedence, pasted-link-first fallback, single-reference or skip, session Set per issue, usage sums, 1e9 nano-AIU conversion, aggregate unique counts and sorted output.
- [ ] Render unavailable state with exact copy and `role="status"`.
- [ ] Render ready header with pill "Rough estimate only"; summary with hardcoded 100%/0% mapped share, conditional highest-share leader, facts (Issues found, Usage coverage, Usage records `x / y`).
- [ ] Render table card with explainer, Sort by select (`credits`/`sessions`/`issue` labels and comparators exactly), empty message, 3 columns with rank styling, avatars (fallback initial, lazy, no-referrer, onerror hide), coverage meter + missing-usage warning, share percent + purple bar.
- [ ] Render method footnote verbatim including `<code>total_nano_aiu</code>`.
- [ ] Wire sort change to re-render; keep no absolute credit figures in DOM.
- [ ] Verify against `page-github-app-issue-credits.test.ts` and `github-app-issue-credits.test.ts`.
