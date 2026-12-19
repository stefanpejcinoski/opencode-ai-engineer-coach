# 14. Skill Finder

> **Section:** Improve (sidebar label **Skill Finder**, item class `llm-only`)
> **Route key:** `skills` (page H1: **Skill Finder**)
> **Source files:** `src/webview/page-skills.ts`, `src/webview/styles-skills.css`, `src/webview/panel-request-service.ts` (handlers `generateSkillContent`, `installSkill`, `installCatalogItem`, `triageSkills`, `discoverCatalog`, `triageCatalog`, `getUserContext`), `src/webview/panel-catalog.ts`, `src/webview/skill-cache.ts`, `src/webview/panel-llm.ts`, `src/webview/panel-llm-model.ts`, `src/core/analyzer-workflows.ts`, `src/core/spotlight.ts`, `src/core/redact-secrets.ts`, `src/core/types/catalog-types.ts`, `src/core/types/analytics-types.ts` (`WorkflowCluster`, `WorkflowOptimizationData`), `src/core/types/rpc-types.ts`, `src/webview/page-dashboard.ts` (dashboard preview/scan), `src/webview/capabilities.ts`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/panel.ts`, `src/canvas/host.ts`, `src/webview/shared.ts`, `src/webview/panel-shared.ts` (`safeJoinUnder`), `src/webview/panel-rpc.ts` (`getWorkflowOptimization`, `validateDateFilter`), `docs/content/improve/skill-finder.md`, `README.md`, `tests/e2e/skills.spec.ts`, `src/webview/panel-catalog.test.ts`
> **Host availability:** VS Code panel only in practice; requires GitHub Copilot's **Auto** model (LLM). Hidden in the GitHub Copilot app canvas (`getDashboardShellHtml({includeSkillFinder:false})`), hidden while Copilot is unavailable, and LLM RPC methods return a graceful error in canvas mode. Conditional on LLM availability.

## Overview

Skill Finder analyzes the developer's own prompt history to discover two kinds of recommendations:
1. **Custom Skill Opportunities** — repeated, workflow-like prompts clustered locally, triaged by AI as worth turning into a reusable `SKILL.md`, with an Install flow that generates the markdown, shows a preview, and saves it to `~/.agents/skills/`.
2. **Community Skills & Agents** — matching picks from the open-source `awesome-copilot` catalog (skills, agents, instructions), fetched as JSON feeds, triaged by AI against the developer's top repeated patterns, with one-click install that downloads the markdown from `raw.githubusercontent.com` and writes it to `~/.agents/skills/` or `~/.agents/agents/`.

It is explicitly user-invoked (Analyze button), sends prompt examples and developer context to GitHub Copilot's Auto model through the VS Code Language Model API, and shares a 10-minute results cache with the Dashboard's compact Skill Finder preview.

## Layout and Regions

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Skill Finder                                                              │
│ Analyze your repeated prompts to discover custom skill opportunities and │
│ matching community skills.                                                │
├───────────────────────────────────────────────────────────────────────────┤
│ ┌─ toolbar ──────────────────────────────────────────────────────────────┐│
│ │ Workspace [All workspaces ▾]                                           ││
│ │ Look back [6 months ▾]                                                 ││
│ │ [ Analyze ]                                            status text      ││
│ └────────────────────────────────────────────────────────────────────────┘│
│ Custom Skill Opportunities                                                │
│ ┌───────────────────────────────────────────────────────────────────────┐ │
│ │ (initial empty) Select a workspace and click Analyze to find repeated  │ │
│ │ patterns that could become skills.                                     │ │
│ │ OR cards grid:                                                         │ │
│ │ ┌──────────────────────────────────┐ ┌───────────────────────────────┐ │ │
│ │ │ (1) run-focused-tests         × │ │ (2) ...                       │ │ │
│ │ │ reason sentence (clamped 3)      │ │                               │ │ │
│ │ │ 6 repetitions  3 sessions        │ │                               │ │ │
│ │ │ "example prompt..." (up to 3)    │ │                               │ │ │
│ │ │ [Install Skill]  preview area    │ │                               │ │ │
│ │ └──────────────────────────────────┘ └───────────────────────────────┘ │ │
│ └───────────────────────────────────────────────────────────────────────┘ │
│ Community Skills & Agents                                                 │
│ Matching picks from awesome-copilot based on your repeated activities.    │
│ ┌───────────────────────────────────────────────────────────────────────┐ │
│ │ N curated from M catalog items                                         │ │
│ │ ┌──────────────────────────────────┐ ┌───────────────────────────────┐ │ │
│ │ │ [S] Focused Testing              │ │ [A] Code Reviewer             │ │ │
│ │ │     SKILL  CATEGORY              │ │     AGENT                     │ │ │
│ │ │ description (clamped 200 chars) │ │                               │ │ │
│ │ │ [reason chip]                    │ │                               │ │ │
│ │ │ [Install]  Installed as ...      │ │                               │ │ │
│ │ └──────────────────────────────────┘ └───────────────────────────────┘ │ │
│ └───────────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────────┘
```

Regions:
1. **Header** — H1 **Skill Finder**, subtitle.
2. **Toolbar** — three stacked rows: Workspace select, Look back select, Analyze button + status text (`#analyzeStatus`, right-aligned).
3. **Custom Skill Opportunities section** (`#customSection` / `#customResults`) — initial/empty/loading/error/result states.
4. **Community Skills & Agents section** (`#catalogSection` / `#catalogResults`) — description with external link, then initial/loading/error/empty/list states.
5. **Sidebar** — nav item **Skill Finder** (`data-page="skills"`, class `llm-only`, badge `#badge-skills`); sidebar Workspace/Harness filters remain visible on this page and affect the **sidebar** filter context (`currentFilter`), but the page has its own Workspace and Look back controls.

## Controls and Fields

| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| **Workspace** (`#skWorkspaceSelect`) | `<select>` | `""` ("All workspaces") unless sidebar `currentFilter.workspaceId` matches a loaded workspace, in which case that workspace is preselected | `""` = **All workspaces**; one option per `getWorkspaces` result (`value=ws.id`, label `ws.name`) | Populated on page render via RPC `getWorkspaces`. Read only when Analyze is clicked; changing it does not auto-run or re-render. If a workspace id is selected, filter gets `workspaceId` and the selected option's text is passed to AI as `workspace` name. |
| **Look back** (`#lookbackSelect`) | `<select>` | `6` (6 months) | `1` = **1 month**, `3` = **3 months**, `6` = **6 months**, `12` = **12 months**, `0` = **All time** | On Analyze, if value > 0 computes `fromDate = new Date(); d.setMonth(d.getMonth() - N); d.toISOString().slice(0,10)` (UTC `YYYY-MM-DD`). No `toDate` sent. Docs only list 1/3/6 months — code also offers 12 months and All time (trust code). |
| **Analyze** (`#analyzeBtn`, class `sk-btn sk-btn-primary`) | `<button>` | enabled, text **Analyze** | Disabled while a run is in progress (guard `btn.disabled`, text **Analyzing...**); `current()` guards against stale runs after navigation/re-render | Runs analysis flow. Does not include sidebar harness filter in the `getWorkflowOptimization` params (observed: filter only has `fromDate` and optional `workspaceId`). |
| **Analyze status** (`#analyzeStatus`) | Text span | empty | — | Set to "Found N patterns — sending top M to AI triage...", "N skill opportunity/opportunities found", "No strong skill opportunities found.", or cached status (below). Cleared at start of a run. |
| **Dismiss** (`.sk-btn-dismiss`, text `×`) | Icon button (title **Dismiss**) per custom card | — | — | Adds cluster id to module-level `dismissed` Set (persists for the session across page navigation and cached renders) and re-renders the custom grid without it. Cleared at start of every new Analyze run. When all dismissed, shows **"All suggestions dismissed. Run analysis again to refresh."** |
| **Install Skill** (`.sk-btn-install`) | `<button>` per custom card | text **Install Skill** | Disabled during generation/preview; becomes **Generating...** → **Review Below**; after install **Installed** (class `sk-btn-done`, stays disabled) | Calls `generateSkillContent`; opens inline preview with **Save & Install** / **Cancel**. See interactions. |
| **Preview: {filename}** (`.sk-preview-details`, `<details open>`) | Collapsible block | open when generated | Summary label `Preview: {res.filename}`, `<pre class="sk-preview-code">` content | Rendered into card's `.sk-card-preview` beside the button. |
| **Save & Install** (`.sk-btn-confirm`) | Button in preview | — | — | Calls `installSkill({filename, content})`; on success replaces preview area with **"Skill installed to ~/.agents/skills/"** and sets card button to **Installed** (class `sk-btn-done`). On failure replaces preview area with error text (button remains disabled **Review Below**). |
| **Cancel** (`.sk-btn-cancel`) | Button in preview | — | — | Clears preview and restores card button to enabled **Install Skill**. |
| **Install** (`.sk-btn-install-catalog`) | Button per catalog card | text **Install** | Disabled during download; text **Fetching...** → **Installed** (class `sk-btn-done`, stays disabled) | Calls `installCatalogItem({path, kind, title})`; no preview/confirm step. Inline message next to it. |
| **Catalog install message** (`.sk-install-msg`) | Span per catalog card | empty | — | Success: **`Installed as {res.filename}`**; failure: error message + class `sk-error`; button reset to enabled **Install**. |
| Filter/category display fields (read-only) | — | — | — | Catalog card shows kind badge (`Skill`/`Agent`/`Instruction`/`Hook` capitalized) + optional category badge; custom card meta shows repetitions, sessions, `% cancelled` only when `cancelRate > 0`. |

### Actions

| Action/Button | Visibility | Behavior |
|---|---|---|
| Sidebar **Skill Finder** link | Only in VS Code shell (omitted in canvas shell); hidden when root has `llm-unavailable` (`.llm-only {display:none}`) | Sets current page; `navigateTo` additionally redirects `skills` → `dashboard` if `!llmAvailable()`. |
| **Analyze** | Always rendered on page (page itself unreachable via UI when LLM unavailable) | Starts run described below. |
| **Open Full View →** / **Explore details in Skill Finder →** / **Open Skill Finder for full analysis →** (Dashboard) | In dashboard Skill Finder section (`llm-only`) when results/empty | Navigate to `data-page="skills"` (no nav hint set by these links). |
| **Scan for Skills** / **Retry Scan** (Dashboard) | When no cached results / on catalog error | Runs dashboard `loadDashSkills` (see Dashboard preview section). |

## Data Displayed

### Custom Skill Opportunities (derived from `WorkflowOptimizationData` + `SkillTriageResult`)

**Clustering (local, `WorkflowAnalyzer.getWorkflowOptimization`, `src/core/analyzer-workflows.ts`):**
- Input: sessions filtered by `DateFilter` (`fromDate`, `workspaceId`, optional harness from sidebar; page sends only `fromDate`+`workspaceId`).
- Each request prompt is kept if trimmed length ≥ 15 (`MIN_PROMPT_LEN`), not noise, and after normalization has ≥ 2 tokens. Noise rules: harness-injected context, separator lines of 10+ `═─━=-_*`, text starting with "system", length > 2000, continuations/yes/no/retry/abort/stop etc., "continue to iterate" under 80 chars, ≤3-char y/n punctuation.
- Normalization: lowercase; inline backtick code → ` CODE `; single/double quoted strings → ` STR `; file paths `/...` → ` PATH `; digits → ` NUM `; strip non-letters; collapse whitespace. Stop words removed (`tokenize`).
- Fingerprint clustering: sorted tokens first 4 joined by `|`. Buckets with ≥ 3 occurrences (`MIN_OCCURRENCES`) qualify; sorted by size descending; max 200 (`MAX_CLUSTERS`).
- Cluster fields returned: `id` = `wf-${index}` (index after sort), `label` = canonical (shortest prompt ≥ 20 chars else shortest) truncated to 80 chars (`77 + '...'`), `canonicalPrompt`, `occurrences` (member count), `sessions` (unique session count), `workspaces`, `harnesses`, `avgCorrectionTurns` (average count among sessions with >1 member, rounded 1 decimal), `totalTurns`, `cancelRate` (rounded %), `firstSeen`/`lastSeen` (`YYYY-MM-DD` or null), `examples` (up to 5 distinct-by-normalized prompts, each truncated to 150 chars), `skillDraft` (starter markdown template with heading, When to use, 3 placeholder Steps, top 3 example prompts truncated 120).
- Also computed (not displayed on this page): `totalRepetitions`, `estimatedTimeSavedMins = repetitions * 2`.

**AI triage (`triageSkills`):**
- Client sends **top 20 clusters** (original order, which is already occurrence-descending from host): `{id, label, occurrences, sessions, cancelRate, avgCorrectionTurns, workspaces, examples: examples.slice(0,5)}` plus `workspace: selectedWorkspaceName || undefined`.
- Host accepts up to 200 clusters; per cluster keeps `id`, `label` (spotlighted), `occurrences`, `sessions`, `cancelRate`, `avgCorrectionTurns`, `workspaces`, `examples` capped at **3** and spotlighted.
- Response `result.triaged` mapped: `{id, label (looked up from sent clusters), verdict ∈ strong|maybe|skip (invalid → maybe), reason, suggestedSkillName|null}`. Note: the host's `clusterSummaries` labels are already spotlighted (whitespace replaced by `^`), so a fallback `t.label` displayed when `suggestedSkillName` is null can show `^` markers (observed; the prompt tells the model not to reproduce them, but the host uses its own mapped label).
- Client filters `verdict === 'strong'`, slices first **10**.
- Custom card display fields:

| Element | Value | Format/Notes |
|---|---|---|
| Rank | `index + 1` | Circular blue badge. |
| Title | `t.suggestedSkillName \|\| t.label` | Suggested kebab name preferred. |
| Reason | `t.reason` | Clamped to 3 lines with CSS ellipsis. |
| Meta | `{cluster.occurrences} repetitions`, `{cluster.sessions} sessions`, optional `{cluster.cancelRate}% cancelled` (only >0) | Derived from cluster lookup by `t.id`; card body (including Install) only rendered if cluster exists. |
| Examples | First 3 of `cluster.examples`; each >120 chars truncated to 117 + `...` | Italic single-line ellipsis styling. |

**Prompt behavior (`handleTriageSkills`, summary):**
- System prompt: expert at identifying repeatable activities in a developer's AI assistant usage; receives groups of similar prompts with counts/examples; looks at actual wording; classify repeated activities (log/data parsing, build/package, scaffolding, deployments/migrations, boilerplate, data transforms) and skip generic coding questions, one-off debugging, standard refactoring, conversational/vague prompts; respond JSON `{"items":[{"id","verdict":"strong","reason":"one sentence","suggestedSkillName":"short-kebab-name"}]}`, only "strong", max 10; appends `UNTRUSTED_DATA_GUARD`.
- User prompt: Developer context (top 10 languages by loc excluding `unknown`/`text`, unique harnesses, top 15 keyword topics from a fixed keyword list, up to 10 workspace names), optional "Currently filtering: {workspace}", then JSON of cluster summaries.
- Output schema `SCHEMA_TRIAGE` (`skill_triage`): strict object with `items[]` requiring `id`, `verdict` (`strong|maybe|skip`), `reason`, `suggestedSkillName` (possibly empty string; mapped to null if falsy). All prompt text sent through `redactMessages` (secret redaction).

**Skills page status/empty/error texts (custom):**
- Initial: **"Select a workspace and click Analyze to find repeated patterns that could become skills."**
- Loading: **"Scanning for repeated prompts..."** (class `sk-loading`).
- No clusters: **"No repeated patterns found. Try extending the lookback period or selecting a different workspace."**
- Triage in-progress status: **`Found ${clusters.length} patterns — sending top ${top20.length} to AI triage...`**
- No strong: status **"No strong skill opportunities found."**; body **"No repeating agent tasks detected. Your prompts may already be well-served or too diverse."**
- Strong found: status **`${strong.length} skill opportunity/opportunities found`** (singular/plural at 1).
- Cached no strong: status **`Found ${clusters.length} patterns — no strong skill opportunities.`**; body **"No repeating agent tasks detected."**
- Cached strong: status **`${strong.length} skill opportunity/opportunities found (from dashboard scan)`**.
- Triage error: **`Error: ${msg}`** (class `sk-error`); catalog section still runs afterward.
- All dismissed: **"All suggestions dismissed. Run analysis again to refresh."**

### Community Skills & Agents

Section description: "Matching picks from **awesome-copilot** based on your repeated activities." — `awesome-copilot` links to `https://awesome-copilot.github.com/` with `target="_blank"` (no `rel` attribute).

**Catalog loading (`panel-catalog.ts`):**
- Base `CATALOG_BASE = 'https://awesome-copilot.github.com'`.
- Three JSON feeds fetched in parallel via `fetch(url, { redirect: 'error' })`:
  - `https://awesome-copilot.github.com/data/skills.json` (`kind: 'skill'`, slug `skills`)
  - `.../data/agents.json` (`kind: 'agent'`, slug `agents`)
  - `.../data/instructions.json` (`kind: 'instruction'`, slug `instructions`)
  - No hooks feed is fetched even though `hook` is a supported `CatalogItemKind`/icon mapping.
- Each response capped at **5 MiB** (`CATALOG_FEED_MAX_BYTES`, message "Catalog feed too large"); non-OK → `Failed to fetch {slug} catalog: HTTP {status}`; invalid JSON → `Invalid {slug} catalog JSON`; shape must be record with `items` array else `Invalid {slug} catalog format: expected an items array`; empty items array → `The {slug} catalog is empty. The catalog format may have changed.`
- Per item validation: object with non-empty trimmed `title` (string), string `description`, optional string `category`; path = `item.skillFile` for skills else `item.path`; must be a string starting with `${slug}/`, ending `.md`, and every `/` segment must match `^[A-Za-z0-9._-]+$` and not be `.`/`..`; failures throw `Invalid {feed.slug} catalog item {n}` or `Invalid markdown path in {feed.slug} catalog item {n}` (1-based).
- Normalized `RawCatalogItem`: `kind`, `id` = `${kind}:${path}`, trimmed `title`, trimmed `description`, trimmed `category` (or `''`), `path`, `url` = `https://github.com/github/awesome-copilot/blob/main/${path}`.
- In-memory cache (`catalogCache`) with in-flight promise sharing; cached until `clearCatalogCache()` (called on host force reload in `panel.ts:225`), not on normal page navigation. Errors are not cached.

**Catalog discovery RPC (`discoverCatalog`):** returns all cached items enriched with `relevanceScore: 0, matchReasons: []` and `totalScanned: items.length`. If fetching fails → RPC error.

**AI catalog matching (`triageCatalog`):**
- Page shows loading **"AI is reviewing all {result.items.length} catalog items against your patterns..."** (`sk-loading`).
- Client builds `topClusters` from clusters sorted by occurrences descending, first 20: `{label, occurrences, workspaces, examples: examples.slice(0,3)}`; sends `{items: result.items, clusters: topClusters, workspace: workspaceName || undefined}`.
- Host candidates: each item `{id, kind, title, description.slice(0,120), category}`. Cluster context: up to 30 clusters `{label spotlighted, occurrences, workspaces, examples: first 2 spotlighted}`.
- System prompt summary: expert recommending GitHub Copilot customization files (skills, agents, instructions, hooks); developer context + top repeated workflow patterns with examples + FULL catalog of N items; consider analyzing workspace ("{name}" or "all workspaces"); find items directly helping actual repeated tasks/tech stack; **reject non-matches** (e.g., .NET skill for VS Code extension dev, React skill for Python CLI dev); each pick needs a concrete reason referencing actual workflow patterns (example: "You repeatedly package VS Code extensions (seen 47 times) — this skill automates VSIX packaging."); respond JSON `{"items":[{"id","reason"}]}`; **max 5 items**, fewer if fewer genuinely match, empty array if nothing matches, no padding; appends `UNTRUSTED_DATA_GUARD`.
- User prompt: Developer context (languages, harnesses, topics), "Analyzing workspace: {workspace || 'all workspaces'}", top repeated workflow patterns JSON (if any), full catalog JSON.
- Output schema `SCHEMA_CATALOG_PICKS` (`catalog_picks`): strict `items[]` requiring `id`, `reason`.
- Host enrichment: each pick matched to the raw sent item by `id`; returns `{id, kind, title, description, category, path, url, relevanceScore: 100, matchReasons: [pick.reason]}`; picks with empty title (unknown id) filtered out. No host-side slice to 5 (prompt asks max 5).
- Response with `items.length === 0` → page message **`No community items matched your workflow patterns (${result.totalScanned} reviewed).`** (successful reviewed-no-match state, distinct from error).
- Non-empty response → list header **`${items.length} curated from ${totalScanned} catalog items`**, then card grid.

**Catalog card display:**

| Element | Value | Format/Notes |
|---|---|---|
| Kind icon | `kindIcons`: `skill`→`S`, `agent`→`A`, `instruction`→`I`, `hook`→`H`; unknown → `?` | Colored square: skill `COLORS.green`, agent `COLORS.purple`, instruction `COLORS.blue`, hook `COLORS.yellow`; unknown fallback blue. |
| Title | `item.title` | Link to `https://github.com/github/awesome-copilot/blob/main/${encodeURI(item.path)}`, `target="_blank"` (no `rel`). |
| Badges | Capitalized kind label (first letter upper) + category if non-empty | Category just text badge. |
| Description | `item.description`, truncated to 200 chars + `...` | Clamped 3 lines CSS. |
| Match reasons | `item.matchReasons[]` chips (green pill per reason) | Hidden when empty. |
| Install action | **Install** button + message span | See install flow. |

**Catalog status/empty/error texts:**
- Initial: **"Run the analysis to get personalized community recommendations."**
- Loading (before RPC): **"Loading community catalog..."**; during AI review: **"AI is reviewing all N catalog items against your patterns..."**
- No clusters: **"No patterns to match against."**
- No match: **"No community items matched your workflow patterns (N reviewed)."**
- Error: **"Catalog error: {msg}"** (class `sk-error`); custom opportunities remain visible.
- Cached no matches: **"No community items matched your workflow patterns (N reviewed)."** (uses stored `catalogTotalScanned`).

### Dashboard preview (data coupling)

- Dashboard section **Skill Finder** (`dash-section llm-only`), header link **Open Full View →** (`data-page="skills"`), description "Scans your prompt history for repeated patterns that waste time re-explaining the same tasks."
- No cache: card shows "Analyze your prompt history to discover skill opportunities." + button **Scan for Skills**.
- With cache: renders compact 2-column result: **Custom Opportunities** (top 2 strong cards showing `suggestedSkillName || label` and `{occurrences} repetitions / {sessions} sessions`; "+N more" if >2 strong) and **Community Matches** (top 2 catalog card title + description first 80 chars or kind; "+N more"; if none and no error "None matched"; if catalog error: **`Catalog error: {error}`** + **Retry Scan** button while custom opportunities remain).
- No results and no error: "No skill opportunities found. Your prompts may already be well-served or too diverse." + link **Open Skill Finder for full analysis →**; otherwise link **Explore details in Skill Finder →**.
- Scan sequence: loading spinner "Scanning prompt history..." → `getWorkflowOptimization` with `{...currentFilter}` (includes sidebar harness and workspace) → if clusters > 0: "AI triage in progress..." then **in parallel** `triageSkills` (top 20 clusters; **no `workspace` passed**) and `discoverCatalog`; triageSkills failures swallowed (no custom results, no error); discoverCatalog failure captured as catalog error; if catalog items present: "Matching community catalog..." then `triageCatalog` with items + clusters (examples slice 0,3; no workspace); catalog triage failure captured as catalog error; discover empty items → error "Community catalog returned no items. Please try again.".
- Cache write: if `catalogError` → `clearSkillCache(filter)`, else `setSkillCache({clusters, triaged: triagedResults, catalogMatches, catalogTotalScanned, timestamp}, filter)`. Dashboard does **not** slice strong triaged to 10 before caching (Skill Finder slices to 10 on cached render). Scan-level failure (e.g., `getWorkflowOptimization` rejects) → "Scan failed. Try again later." (not cached written).
- Dashboard shows error text but `renderSkillResults` is called without the cache; **Retry Scan** calls `loadDashSkills(filter)`.

## Interactions

### Page load

- **Trigger:** User navigates to Skill Finder (sidebar link) or page re-renders due to sidebar filter change / returning from another page.
- **Behavior:** `renderSkills(container, currentFilter)` stores `activeFilter = currentFilter`; calls `getWorkspaces`; renders header, toolbar with workspace preselected from `currentFilter.workspaceId` if present, lookback default 6 months, Analyze button listener, initial empty states. Then checks `getSkillCache(currentFilter)`.
- **Success (cache hit with `clusters.length > 0`):** calls `renderCachedResults`: strong = triaged strong first 10; renders custom cards/empty, catalog cards or no-match message using cached `catalogTotalScanned`; sets badge `badge-skills` = strong.length + catalogMatches.length; returns (does not auto-run). Sorting is fixed to cache order. Dismissed set is not involved until dismiss clicked.
- **Success (no cache / cache has zero clusters):** consumes nav hint; if hint is `'auto-run'`, schedules `triggerRunAnalysis` after 100 ms (`setTimeout`). No producer of `'auto-run'` found in current source (only consumer in `page-skills.ts:102`) — deep-auto-run path appears dormant.
- **Failure:** `getWorkspaces` rejection would reject `renderSkills`; app's `withErrorBoundary('Skills', …)` catches render errors. Cached empty-cluster entry is ignored for rendering and falls through to hint/auto-run; its status stays empty.

### Run analysis (Analyze)

- **Trigger:** Click **Analyze**.
- **Behavior:** Guard returns if button missing or disabled. Reads workspaceId/workspaceName (selected option text) and lookback. Captures `cacheFilter = {...activeFilter}` (sidebar workspace/harness at run start). Disables button, text **Analyzing...**, clears status, shows loading messages in both sections, clears `dismissed`. Builds filter: if lookback > 0 sets `fromDate` (current date minus N months, UTC date string); if workspaceId selected sets `workspaceId`.
- **Step 1:** `getWorkflowOptimization(filter)`.
  - If stale view (`current()` false) returns silently.
  - Zero clusters → custom empty "No repeated patterns found…", catalog "No patterns to match against.", returns from try block; **then** `loadCatalog` still runs? No — `return` inside inner `try` exits `runAnalysis`'s try block? It is inside the inner `try` nested in outer `try`; `return` exits the whole `runAnalysis`, and `finally` re-enables button. So catalog is **not** loaded when zero clusters; cache is not cleared/written. (Observed code lines 184-188 inside try; `finally` still executes.)
  - Clusters > 0 → status "Found N patterns — sending top M to AI triage...".
- **Step 2:** `triageSkills({clusters: top20 fields with examples.slice(0,5), workspace: workspaceName})`. Stale check. Strong = verdict strong, first 10. Render cards, set module `lastTriaged`, `lastClusters`, `lastResultsEl`; set status; or no-strong message.
  - If `getWorkflowOptimization` or `triageSkills` throws → custom section `<p class="sk-error">Error: {msg}</p>`; execution continues to catalog load.
- **Step 3:** `loadCatalog(catalogEl, clusters, current, workspaceName)`:
  - `discoverCatalog({})`; stale check; empty items → throw "Community catalog returned no items. Please try again.".
  - Render "AI is reviewing all N catalog items against your patterns...".
  - Sort clusters by occurrences desc, first 20 mapped `{label, occurrences, workspaces, examples.slice(0,3)}`; call `triageCatalog({items, clusters, workspace})`; stale check.
  - `items = triaged.items || []`; empty → no-match message with `result.totalScanned`; else catalog list with count and binds install buttons. Returns `{items, totalScanned: result.totalScanned}`.
  - Any error (discover/triage/empty-items) → stale check; render **`Catalog error: {msg}`**; return `undefined`.
- **Step 4 (after catalog):** stale check; if `catalog` defined → `setSkillCache({clusters, triaged: lastTriaged, catalogMatches: catalog.items, catalogTotalScanned: catalog.totalScanned, timestamp: Date.now()}, cacheFilter)`; else → `clearSkillCache(cacheFilter)`. Update badge `badge-skills` = `lastTriaged.length + (catalog?.items.length ?? 0)`.
  - Note: `lastTriaged` may still be from a previous successful run if the current triage step failed before assignment? `runAnalysis` does not reset `lastTriaged` at start; on triage error it keeps the previous value, so with a later successful catalog the cache/badge can include stale custom triage. [Observed behavior — recreate or fix intentionally; mark as known edge case.]
- **Finally:** if still current, re-enable button and restore text **Analyze**.
- **Success:** both sections show results; cache stored for sidebar filter context; badge updated.
- **Failure:** custom error and/or catalog error shown; failed catalog clears cache for captured filter; Analyze always re-enabled for the live view. Stale runs (navigated away/re-rendered) make no UI/cache/badge changes after their next `current()` check (note: stale results after a check but before write could still write cache if view changes mid-flight? `cacheFilter` and `current()` checked after awaits before writes; e2e tests assert newer result survives older failure).

### Install custom skill (generate → preview → save)

- **Trigger:** Click **Install Skill** on a custom opportunity card.
- **Behavior:** Button disabled → **Generating...**; calls `generateSkillContent({label: suggestedSkillName || label, pattern: cluster.label, occurrences, sessions, examples: cluster.examples.slice(0,5), skillDraft: cluster.skillDraft})`.
- **Host generation:** system prompt: expert writing `SKILL.md` for VS Code GitHub Copilot; include YAML frontmatter with `name`, `description`, `applyTo` glob; "## When to Use"; "## Steps" numbered; "## Guidelines"; respond ONLY markdown; appends `UNTRUSTED_DATA_GUARD`. User prompt: name (raw label, not spotlighted), pattern (spotlighted), occurrences/sessions, example prompts (up to 5, spotlighted, quoted), starting draft (spotlighted). Calls plain `callLlm` (Copilot Auto). Trims output; strips leading ```` ```markdown ````/```` ```md ````/```` ``` ```` fence and trailing ```` ``` ```` if present. Filename slug = lowercase label → non-alphanumerics to `-` → collapse `-` → trim `-`; returns `{content, filename: `${slug}/SKILL.md`}`.
- **Success:** preview `<details open>` labeled **Preview: {filename}** with markdown content in `<pre>` and **Save & Install** / **Cancel**; button text becomes **Review Below** (still disabled).
- **Save & Install:** calls `installSkill({filename, content})`. Host validates both non-empty; resolves home from `process.env.HOME || process.env.USERPROFILE`; target = `safeJoinUnder(path.join(home, '.agents', 'skills'), filename.split('/'), {allowedExts:['.md']})` (rejects empty/`.`/`..`/unsafe segments and non-`.md`); creates parent dir via `vscode.workspace.fs.createDirectory`; writes UTF-8 via `vscode.workspace.fs.writeFile`; returns `{ok:true, path}`. Overwrites existing file silently (no confirmation). On success preview area replaced with **"Skill installed to ~/.agents/skills/"**, card button becomes **Installed** + `sk-btn-done` (no re-enable). On error preview area shows error message text (class `sk-error`); card button remains **Review Below** disabled.
- **Failure at generate:** button restored to enabled **Install Skill**; preview area shows error message (class `sk-error`).
- **Cancel:** clears preview inner HTML; restores button enabled **Install Skill**.
- **Edge cases:** if selected label is an empty string (e.g. empty suggestedSkillName and empty label), slug becomes `''` → filename `/SKILL.md` → `installSkill` rejects with "Invalid filename"; missing home → "Cannot determine home directory"; invalid filename → "Invalid filename". RPC timeout for `generateSkillContent` is **300 s** (`LLM_METHODS` in `shared.ts`); host model budget 120 s + 90 s per-attempt timeout.

### Install community catalog item

- **Trigger:** Click **Install** on a catalog card.
- **Behavior:** Button disabled → **Fetching...**; calls `installCatalogItem({path, kind, title})`.
- **Host behavior:** rejects empty path, path containing `..`, or starting `/` or `\` with **"Invalid catalog path"**. Builds `https://raw.githubusercontent.com/github/awesome-copilot/main/${catalogPath}`; verifies URL hostname is `raw.githubusercontent.com` and pathname starts `/github/awesome-copilot/` (else "Invalid catalog URL"); `fetch(url, {redirect:'error'})`; non-OK → `Failed to fetch: {status}`; reads body capped at **1 MiB** (`Catalog item too large`). Resolves home; `subDir = kind === 'agent' ? 'agents' : 'skills'`; slug from title (lowercase, non-alnum → `-`, collapse/trim); filename = last `/` segment of `catalogPath` or `${slug}.md`; target = `safeJoinUnder(path.join(home, '.agents', subDir), [slug, filename], {allowedExts:['.md']})`; creates directory and writes UTF-8; returns `{content, filename: `${slug}/${filename}`}`. Overwrites silently; no preview; downloads content even though response returned to UI is used only for filename message.
- **Success:** button text **Installed** + `sk-btn-done` (stays disabled); card's `.sk-install-msg` becomes **`Installed as {filename}`** (e.g. `Installed as focused-testing/SKILL.md`).
- **Failure:** error message placed in `.sk-install-msg` with class `sk-error`; button reset to enabled **Install**. Errors include HTTP failure, size cap, invalid path/URL, missing home, filesystem errors.
- **Documentation discrepancy:** `docs/content/improve/skill-finder.md` says the Install button adds it "to your workspace"; code writes to the user's global `~/.agents/skills/` or `~/.agents/agents/` directory (not the project workspace).

### Dismiss / re-show custom opportunities

- **Trigger:** Click `×` on a custom card.
- **Behavior:** Adds `t.id` to module `dismissed`; re-renders `lastTriaged` filtered by `lastClusters` into `lastResultsEl`. Ranks compress (1..visible). Other cards keep their state? Re-rendering recreates DOM, losing in-progress previews and restoring Install buttons.
- **Success:** Card removed; if none left shows "All suggestions dismissed. Run analysis again to refresh."
- **Persistence:** In-memory only for the session; survives page navigation and cached renders; cleared on next Analyze run.

### Changing filters / sidebar

- **Trigger:** Change page Workspace or Look back select → no immediate action. Change sidebar Workspace/Harness → `app.ts` calls `renderPageLater(currentPage)` and refreshNavBadges.
- **Behavior:** Sidebar filter change re-invokes `renderSkills` with new `currentFilter`; cached results for that `currentFilter` (keyed by sidebar workspaceId + harness) render if present within 10 min; otherwise empty states. Page Workspace select defaults to sidebar workspace if it matches. An in-flight analysis from the old view is left to finish; its `current()` check fails because the Analyze button element was replaced, so it makes no UI/cache/badge updates (e2e tests assert isolation by workspace and harness and that stale failures don't overwrite newer results).

### Analyze gating and LLM availability

- **Trigger:** App startup capability probe / Copilot sign-in or sign-out.
- **Behavior:** `loadCapabilities()` calls RPC `getCapabilities`; VS Code host probes Copilot Auto model (`selectChatModels({vendor:'copilot', id:'auto'})`, timeout 15 s) and returns `{host:'vscode', llm}`; host pushes `{type:'capabilities', host, llm}` on later flips. `applyCapabilities` toggles `llm-unavailable` class on `<html>`.
- **Unavailable:** `.llm-only` elements hidden by CSS (including sidebar Skill Finder nav item and dashboard Skill Finder section); `navigateTo('skills')` rewrites page to `dashboard`; canvas host serves shell without Skill Finder and returns graceful errors for `triageSkills`, `discoverCatalog`, `triageCatalog`, `generateSkillContent`, `installSkill`, `installCatalogItem` (all in canvas `AGENT_ONLY`; shell omits Skill Finder entirely and canvas `getCapabilities` returns `{host:'canvas', llm:false}`).
- **Model failure messages:** Copilot Auto unavailable → "GitHub Copilot isn't available. Sign in to GitHub Copilot in VS Code to use AI features."; NoPermissions → "AI Engineer Coach isn't allowed to use GitHub Copilot. Run 'Chat: Manage Language Model Access' to allow it, then try again."; Blocked → "GitHub Copilot blocked the request (rate limit or quota). Try again later."; NotFound → "GitHub Copilot's Auto model is no longer available. Reload the window and try again."; timeout → "GitHub Copilot did not respond in time. Try again."; empty response → "GitHub Copilot returned an empty response. Try again."; JSON failure after 3 attempts → "LLM returned invalid JSON after 3 attempts. Please try again."; model select timeout "Timed out waiting for GitHub Copilot to load. Try again in a moment.". These strings surface in the page's `Error:` / `Catalog error:` messages.

### Dashboard scan (cross-page)

- **Trigger:** Click **Scan for Skills** or **Retry Scan** on Dashboard.
- **Behavior:** Described in Dashboard preview section; shares `skill-cache` with Skill Finder. **Success:** cache stored (if no catalog error), results preview shown with links to Skill Finder; navigating to Skill Finder renders cached results and badge. **Failure:** catalog error shown inline with Retry and cache cleared; scan-level failure shows "Scan failed. Try again later.".

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| RPC `getWorkspaces` | Skills page render | — | `{id, name}[]` | Populates Workspace select. |
| RPC `getWorkflowOptimization` → `Analyzer.getWorkflowOptimization(validateDateFilter(params))` | Analyze (and dashboard scan) | `DateFilter`: `fromDate?`, `toDate?`, `workspaceId?` (or `workspace`), `harness?` | `WorkflowOptimizationData {clusters, totalRepetitions, estimatedTimeSavedMins, topWorkspaces}` | Local clustering; 120 s RPC timeout. Page sends `fromDate` + `workspaceId` only. |
| RPC `triageSkills` → `handleTriageSkills` | After clusters found (page: sequential after workflow; dashboard: parallel with discover) | `{clusters: [{id,label,occurrences,sessions,cancelRate,avgCorrectionTurns,workspaces,examples}], workspace?}` | `{triaged: [{id,label,verdict,reason,suggestedSkillName}]}` | Host LLM `callLlmJson` with `SCHEMA_TRIAGE`; **not** in webview `LLM_METHODS`, so 120 s webview timeout vs host 120 s budget/90 s per-attempt. |
| RPC `discoverCatalog` → `handleDiscoverCatalog` | After custom triage (page) / parallel (dashboard); also Retry | `{}` | `{items: CatalogItem[], totalScanned}`; each raw item has `relevanceScore: 0, matchReasons: []` | Fetch feeds (these 3 URLs), cache in host memory. RPC timeout 120 s. |
| RPC `triageCatalog` → `handleTriageCatalog` | After discovery | `{items, clusters: [{label,occurrences,workspaces,examples}], workspace?}` | `{items: CatalogItem[]}` with `relevanceScore: 100`, `matchReasons:[reason]` | LLM `callLlmJson` with `SCHEMA_CATALOG_PICKS`; 120 s RPC timeout. |
| RPC `generateSkillContent` → `handleGenerateSkillContent` | Custom card **Install Skill** | `{label, pattern, occurrences, sessions, examples, skillDraft}` | `{content, filename: `${slug}/SKILL.md`}` | Plain-text LLM (`callLlm`); webview timeout **300 s** (listed in `LLM_METHODS`). |
| RPC `installSkill` → `handleInstallSkill` | Preview **Save & Install** | `{filename, content}` | `{ok:true, path}` | Writes UTF-8 to `~/.agents/skills/<filename segments>` (`.md` only); validates via `safeJoinUnder`; creates directories; overwrites. |
| RPC `installCatalogItem` → `handleInstallCatalogItem` | Catalog card **Install** | `{path, kind, title}` | `{content, filename}` | Download + write to `~/.agents/agents/<slug>/<file>` for `kind==='agent'`, else `~/.agents/skills/<slug>/<file>`. |
| External HTTP GET `https://awesome-copilot.github.com/data/skills.json` | `discoverCatalog` (first call; cached afterwards) | — | `{items:[...]}` JSON | `redirect:'error'`; 5 MiB cap; skills use `skillFile`. |
| External HTTP GET `https://awesome-copilot.github.com/data/agents.json` | same | — | `{items:[...]}` JSON | `redirect:'error'`; 5 MiB cap. |
| External HTTP GET `https://awesome-copilot.github.com/data/instructions.json` | same | — | `{items:[...]}` JSON | `redirect:'error'`; 5 MiB cap. |
| External HTTP GET `https://raw.githubusercontent.com/github/awesome-copilot/main/{catalogPath}` | Catalog card **Install** | `catalogPath` from item | Markdown text | `redirect:'error'`; 1 MiB cap; host/path verified; path must not contain `..` or start `/`/`\`. |
| External link `https://github.com/github/awesome-copilot/blob/main/{path}` | Catalog card title click | — | Browser page | Opened in new tab (`target="_blank"`). |
| External link `https://awesome-copilot.github.com/` | Section description "awesome-copilot" | — | Browser page | `target="_blank"`. |

No RPC or analyzer endpoint for Skill Finder invokes the network from the webview; catalog/download happens in the extension host process. LLM calls go through VS Code `vscode.lm` to GitHub Copilot's Auto model (`vendor:'copilot', id:'auto'`) with justification string `COPILOT_LM_JUSTIFICATION` ("AI Engineer Coach uses GitHub Copilot to explain anti-pattern detections, review context files, and generate skills, rules, and quizzes when you ask."). Retry policy: `LLM_MAX_RETRIES = 2` (up to 3 attempts), 90 s per streaming request, total budget `COPILOT_REQUEST_BUDGET_MS = 120_000` for `callLlm`, model selection capped at 15 s; JSON mode drops `response_format` after first failure and appends a "respond ONLY with valid JSON" nudge; `parseLlmJson` strips fences/comments, repairs trailing commas/smart quotes/single-quoted strings/control chars, balances truncated JSON, or retries.

## Page Relationships

- **From:** Sidebar **Skill Finder** link (`data-page="skills"`, only VS Code + LLM available); Dashboard **Open Full View →**, **Explore details in Skill Finder →**, **Open Skill Finder for full analysis →** links (`data-page="skills"`, no nav hint). Any generic `[data-page="skills"]` click; if LLM unavailable, `navigateTo` redirects to `dashboard`. `data-nav-hint="auto-run"` is consumed if present on the link, though no producer currently sets it.
- **To:** Sidebar other pages; external links to `awesome-copilot.github.com` and GitHub blob file of each catalog item (new tab). Installed skills are written to `~/.agents/skills/` and `~/.agents/agents/` for use by the Copilot agent outside the dashboard.
- **Data coupling:** Shares `skill-cache` (in-memory Map, max age 10 minutes, keyed `${workspaceId||'*'}|${harness||'*'}`, not persisted across webview reloads) with Dashboard; both read/write `clusters`, `triaged`, `catalogMatches`, `catalogTotalScanned`, `timestamp`; both update `badge-skills`. Dashboard scan populates cache; Skill Finder renders cached results on load; Skill Finder Analyze refreshes cache. Catalog host cache shared across all `discoverCatalog` calls (cleared on host force reload). Sidebar workspace/harness filter changes re-render both pages and switch cache scope. Skills page has its own Workspace/Lookback search controls independent of the sidebar filter, except defaults.

## Business Rules and Edge Cases

- **LLM gating:** Feature requires GitHub Copilot Auto model in VS Code. Hidden in canvas shell, hidden by `llm-unavailable` CSS on sign-out/consent loss, route redirects to dashboard. Canvas host lists all Skill Finder RPCs in `AGENT_ONLY` and returns errors.
- **User-triggered only:** No automatic catalog download or LLM call on page load; only cached render or dormant auto-run hint. Dashboard scan also explicit button click.
- **Privacy / scrubbing:** Optional AI features privacy note in README: Skill Finder uses GitHub Copilot's Auto model when explicitly invoked. Before LLM calls, all message text passes `redactMessages` (`redactSecrets`) to strip credential-shaped substrings. Untrusted free text (cluster labels, prompt examples, skill drafts in triage/generation/catalog prompts) is **spotlighted**: existing `^` markers normalized to spaces, secrets redacted first, then every whitespace run replaced by `^`; system prompts include `UNTRUSTED_DATA_GUARD` explaining `^`-marked content is data only. `generateSkillContent` spotlights pattern/examples/skillDraft but **not** the name/label; `triageSkills` spotlights labels and examples; `triageCatalog` spotlights cluster labels/examples but catalog item title/description/category and workspace name are sent inside JSON/context without datamarking (guarded by `UNTRUSTED_DATA_GUARD` text). Developer context includes up to 10 languages, harness names, up to 15 topics derived from fixed keyword list, up to 10 workspace names.
- **Network endpoints:** `https://awesome-copilot.github.com/data/{skills,agents,instructions}.json` (5 MiB cap each, redirect error, 3 feeds must all succeed — any failure fails catalog discovery), `https://raw.githubusercontent.com/github/awesome-copilot/main/{path}` (1 MiB cap, redirect error, strict path validation), plus external links. Catalog feed errors/empty feeds are surfaced as `Catalog error: ...` and are not cached.
- **File write locations and safety:** Custom skill → `~/.agents/skills/<slug>/SKILL.md`; catalog agent → `~/.agents/agents/<slug>/<filename>`; catalog skill/instruction/hook → `~/.agents/skills/<slug>/<filename>`. `safeJoinUnder` enforces relative safe segments (`SAFE_SEGMENT` regex), no `.`/`..`/empty, `.md` extension, resolved path inside base. Overwrites existing files silently. Requires `HOME` or `USERPROFILE`; failure message "Cannot determine home directory".
- **Install semantics mismatch:** Catalog install downloads and saves immediately with no preview/confirmation (unlike custom skill flow which previews and confirms).
- **Cache behavior:** 10-minute TTL; stale entries deleted on read; no persistence across webview reload; keyed only by sidebar workspace+harness (not lookback, not page workspace select); cached results skip auto-run and show "(from dashboard scan)" wording; failed catalog discovery/triage clears the cache for that filter; successful reviewed-with-no-matches result is cached with its total count. Dashboard scan ignores `triageSkills` failures but preserves catalog errors; Skill Finder shows both custom and catalog errors independently.
- **Stale response isolation:** Every await followed by `current()` check comparing `#analyzeBtn` to original button; navigation/filter change replaces DOM so in-flight responses don't overwrite new view; e2e tests cover older failures not clobbering newer results for workspace/harness and both `discoverCatalog` and `triageCatalog`.
- **Disable gating:** Analyze stays disabled and labeled **Analyzing...** until workflow + custom triage + catalog discovery + catalog triage complete (or error), re-enabled in `finally` for live view. Install buttons disable while generating/fetching; after success they stay disabled labeled Installed.
- **Empty vs error distinction:** reviewed-with-no-matches is a success message with "(N reviewed)"; catalog failures show `Catalog error:` and never the no-match text (e2e tested).
- **Dismiss state:** session-scoped module Set; cleared at start of a run; re-render after dismissal resets card UI state.
- **Documentation discrepancies to note:** (1) `docs/content/improve/skill-finder.md` states look-back options are 1/3/6 months; UI adds 12 months and All time. (2) Docs say Install adds catalog item "to your workspace"; code installs globally under `~/.agents/`. (3) Docs say "queries the community skill catalog"; code fetches three separate JSON feeds for skills, agents, instructions (no hooks). (4) README says Skill Finder hidden in canvas; code additionally hides when Copilot unavailable. (5) In docs "AI matching failures appear as Catalog error messages" matches.
- **Editorial/UX details:** Custom card reason and catalog description CSS-clamped to 3 lines; examples single-line ellipsis; rank badge blue circle; install buttons green; preview `<details>` native keyboard toggle; sort/order of custom list is triage response order filtered strong (not re-sorted by occurrences); catalog list order is model pick order. Status text `#analyzeStatus` has no `aria-live` attribute (observed). External links use `target="_blank"` without `rel="noopener noreferrer"` (observed).
- **Timeout mismatch:** Only `generateSkillContent` is in `LLM_METHODS` (300 s); `triageSkills`, `triageCatalog`, `discoverCatalog` use default 120 s webview timeout while host LLM budget is also 120 s and request per-attempt 90 s — a slow triage may hit the webview timeout first. [Observed in `shared.ts:18-20`; recreate carefully or align timeouts.]
- **Tests:** E2E `tests/e2e/skills.spec.ts` covers install + count retention across navigation, discovery/empty-catalog/triage error scenarios on both Skill Finder and Dashboard, no-match vs failure distinction, stale-request isolation by workspace/harness and method, Analyze disabled until finish. Unit `panel-catalog.test.ts` covers feed URL usage, normalization, path/format validation, and cache behavior.

## Recreation Checklist

- [ ] Add **Skill Finder** sidebar item (`data-page="skills"`, `llm-only`, badge `badge-skills`), omitted in canvas shell; redirect route to dashboard when LLM unavailable; CSS toggle on `llm-unavailable`.
- [ ] Implement shared 10-minute `skill-cache` keyed by sidebar workspace+harness, with set/get/clear; use in both Skill Finder and Dashboard.
- [ ] Build page header, toolbar (Workspace select from `getWorkspaces`, Look back 1/3/6/12/0 months with 6 default, Analyze + status), and two sections with exact initial copy and external awesome-copilot link.
- [ ] Implement local workflow clustering per `WorkflowAnalyzer` rules (length/noise filters, normalization, token stop words, 4-token sorted fingerprint, ≥3 occurrences, ≤200 clusters, canonical label truncation 80, examples ≤5 unique 150-char, skillDraft template).
- [ ] Implement host RPCs with exact validation/limits: `triageSkills` (≤200 clusters, examples ≤3 spotlit, workspace context, SCHEMA_TRIAGE, label lookup mapping), `discoverCatalog` (3 feeds, 5 MiB, validation, normalized items, in-memory cache, totalScanned), `triageCatalog` (description 120, clusters ≤30, examples ≤2 spotlit, full catalog JSON, SCHEMA_CATALOG_PICKS, enriched picks relevanceScore 100, filter empty title), `generateSkillContent` (SKILL.md prompt, spotlight fields, fence strip, slug -> `slug/SKILL.md`), `installSkill` (`~/.agents/skills/`, safeJoinUnder `.md`, create/write), `installCatalogItem` (raw.githubusercontent fetch 1 MiB, agent→`~/.agents/agents/` else `~/.agents/skills/`, safeJoinUnder).
- [ ] Implement LLM helpers: Auto model selector, 15 s select timeout, 90 s request timeout, 3 attempts, 120 s budget, secret redaction on all messages, JSON schema structured output + fallback parsing/repair, permanent-error mapping.
- [ ] Render custom triage cards (rank, title, dismiss ×, reason, meta, examples ≤3 truncated 120, Install Skill → Generating → Review Below → preview details → Save & Install/Cancel → Installed / error, dismiss Set and empty copy).
- [ ] Render catalog section (loading, error, no-match with reviewed count, "N curated from M catalog items", cards with kind icon/color/label, category, description trunc 200, reason chips, Install → Fetching → Installed + filename / error).
- [ ] Wire full run flow: disabled Analyze, loading states, status messages, custom error handling, sequential catalog load after custom, cache set/clear with captured sidebar filter, badge update, stale-response guard, finally re-enable. Handle zero-cluster early return.
- [ ] Implement Dashboard compact preview + scan (top 2 custom/catalog, Scan/Retry, parallel triage+discover, sequential catalog triage, cache write/clear rules, error preservation, links to Skill Finder).
- [ ] Verify against `tests/e2e/skills.spec.ts`, `panel-catalog.test.ts`, and manually check edge cases (empty slug, silent overwrite, stale triaged on custom failure, dormant `auto-run` hint).
