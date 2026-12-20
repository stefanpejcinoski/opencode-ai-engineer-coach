# 14. Skill Finder

> **Area:** Improve (sidebar group "Improve")
> **Route key:** `skills`
> **Source files:** `gui/page-skills.ts`, `gui/app.ts`, `gui/data-types.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `src/rpc.ts` (`getWorkflowOptimization`, `discoverCatalog`, `installCatalogItem`, `getCapabilities`), `src/index.ts`, `src/coach-service.ts` (`getWorkflowOptimization`, `discoverCatalog`, `installCatalogItem`), `src/extensions.ts` (`discoverCatalog`, `installCatalogItem`, `getCatalogItems`, `clearCatalogCache`, `neutralizeProviderText`), `src/core/analyzer-workflows.ts`, `tests/gui-pages.test.mjs`, `tests/extensions.test.ts`
> **Host:** OpenCode Desktop native GUI plugin. Workflow clustering is local; community catalog discover/install are explicit-click network actions.

## Overview

Skill Finder has two data sources:
1. **Custom Skill Opportunities** — locally clustered repeated prompts from `getWorkflowOptimization`, each with repetitions, sessions, workspace/date metadata, example prompts, and a local starter `skillDraft` markdown template that can be copied. Clusters are not AI-triaged, dismissed, or installed as custom skills in the current GUI.
2. **Community Catalog** — on-demand keyword matching against a public community catalog of skills, agents, and instructions, with one-click **Install** that writes an OpenCode-discoverable item after path validation: full skill folders to `~/.config/opencode/skills/<skill-id>/`, agents to `~/.config/opencode/agents/<slug>.md`, and instructions into `~/.config/opencode/AGENTS.md`.

Community catalog matching is keyword/heuristic only; no model ranks items, summarizes reasons, or filters findings on the client. No network request occurs until the user presses **Find matching catalog items** or **Install**.

## Layout and Regions

```
Skill Finder
Discover repeated, workflow-like prompts that could become reusable skills
[info notice: community catalog matching is on demand]
[Workflow clusters] [Total repetitions] [Estimated time saved] [Community catalog]

Community Catalog
  [Find matching catalog items] (status message)
  (query line / error / empty text / catalog cards)
Top Workspaces (if present)
  [Workspace | Clusters]
Custom Skill Opportunities
  (empty state OR "Showing N of M cluster(s)..." + collapsible cluster cards)
  (+N more cluster(s) hidden...)
```

## Controls and Data

### Header and stat cards

- Header: title `Skill Finder`, subtitle `Discover repeated, workflow-like prompts that could become reusable skills`.
- Info notice: `Community catalog matching is available on demand. Clicking Find matching items fetches the public community catalog; no network calls happen from this view otherwise.`
- Stat cards:
  - `Workflow clusters`: `formatNum(clusters.length)`
  - `Total repetitions`: `formatNum(d.totalRepetitions)`
  - `Estimated time saved`: `${Math.round(asFiniteNumber(d.estimatedTimeSavedMins))} min`
  - `Community catalog`: `ctx.llm ? "On demand" : "Available"` (display-only; does not gate the discover button)

### Community Catalog section

| Element | Key / behavior |
|---|---|
| Find matching catalog items button | `skills-discover-button`, primary, icon `search`, disabled/loading while `catalogStatus === "loading"`; calls `actions.discoverCatalog()` (no query). |
| Status message | `catalogMessage` weak text (used for install progress/result; discover does not set it). |
| Query line | If `catalogQuery`: `Showing catalog matches for “<neutralized query>”.` |
| Error | `catalogError` danger text (thrown discover RPC errors). |
| Empty state | If no items: when `catalogStatus === "done"` → `No matching catalog items found for the current workflow patterns.`; else `Search the community catalog for skills, agents, and instructions that match your repeated workflows.` |
| Catalog card | Frame key `catalog-<id ?? index>`: row with kind badge (if present), neutralized title, neutralized category (if present), spacer, **Install** button key `catalog-install-<index>` calling `installCatalogItem(item.path ?? "", item.kind, item.title)` (disabled while any install is in flight, loading on the active item); diagnosis below: neutralized description, then neutralized `matchReasons.join(" · ")` when non-empty. |

Discover action (`actions.discoverCatalog(query?)`):
- Sets `catalogStatus="loading"`, clears `catalogError`, stores trimmed optional query as `catalogQuery`.
- Calls `discoverCatalog` RPC with `{ filter: wire() }` plus `query` when present (the page itself never passes query; app exposes the optional path).
- On success stores `result.items` (array or `[]`), status `done`; on thrown error stores message, status `error`.

Install action (`actions.installCatalogItem(path, kind, title)`):
- Sets `catalogInstallingPath=path`, `catalogMessage="Installing catalog item…"`; all Install buttons disable while in flight and the active one shows loading.
- Calls `installCatalogItem({path, kind, title})`.
- Success → `catalogMessage = result.message ?? "Installed to <result.path ?? 'OpenCode skills'>"` and host Toast `Catalog item installed` / path or message (success); failure → error string or thrown message in `catalogMessage`.
- Clears `catalogInstallingPath`; no per-card installed state; card list is unchanged.

### Top Workspaces

Shown only when `d.topWorkspaces` non-empty: table `Workspace | Clusters`, rows keyed `ws-<index>`, empty message `No workspace summary.` Backend returns up to 10 workspaces by number of clusters involving them.

### Custom Skill Opportunities

- Empty (`clusters.length === 0`): `No repeated patterns found. Try extending the look-back range or selecting a different workspace.`
- Otherwise: text `Showing <visible.length> of <clusters.length> cluster(s) — expand a card to inspect examples and the skill draft.` where `visible = clusters.slice(0, 50)`.
- Cluster collapsible key `skill-<id>` where `id = cluster.id ?? cluster.label ?? "cluster-<index>"`; title `label || canonicalPrompt || "Workflow <index+1>"`; badge `<occurrences>×`; arrow end; open state from `ctx.ui.openSkills[id]` toggled by `toggleSkill(id, open)`.
- Body:
  - Badges: `<occurrences> repetitions` (accent), `<sessions> sessions` (subtle), `<round(cancelRate)>% cancelled` (warning) when cancelRate > 0; text `avg correction turns <value>` when > 0.
  - `Workspaces: <workspaces joined ", ">` when non-empty.
  - `Canonical prompt: <canonicalPrompt>` when present.
  - `Examples (N)` with up to 5 bullet examples.
  - If `skillDraft`: heading `Skill draft` + **Copy skill draft** button (key `copy-draft-<id>`, icon `copy`, text becomes `Copied` after press via `ctx.ui.copied["draft-<id>"]`) calling `copyText(draftKey, draft)`; markdown code block of draft (wrapped, max 24 lines).
  - If no draft: `No skill draft was generated for this cluster.`
  - If `firstSeen` or `lastSeen`: `Seen <firstSeen ?? "?"> → <lastSeen ?? "?>">`.
- If more than 50 clusters: `<N> more cluster(s) hidden from this view.`

## Backend Semantics

### Clustering (`src/core/analyzer-workflows.ts`)

`getWorkflowOptimization(filter)` runs over filtered sessions:
- Keep requests whose trimmed prompt length ≥ 15, non-noise (skips harness-injected context, separator lines, `system...` text, >2000-char pasted content, continue/retry/yes/no/abort-style turns, short confirmations), and normalized tokens ≥ 2.
- Normalize lowercase: inline code → `CODE`, single/double-quoted strings → `STR`, file paths → `PATH`, digits → `NUM`, strip punctuation/collapse whitespace; remove stop words.
- Fingerprint = sorted first 4 tokens joined by `|`; buckets with ≥3 occurrences qualify; sort size descending, cap 200 clusters.
- Cluster fields: `id = wf-<index>`, `label` (canonical prompt truncated to 80 chars; shortest ≥20 chars else shortest), `canonicalPrompt`, `occurrences`, `sessions` (unique), `workspaces`, `harnesses`, `avgCorrectionTurns` (average member count in sessions with >1 member, rounded 1 decimal), `totalTurns`, `cancelRate` (rounded %), `firstSeen`/`lastSeen` local `YYYY-MM-DD` or null, `examples` (up to 5 distinct normalized, truncated 150 chars), `skillDraft` (local markdown with title, When to use, 3 placeholder Steps, top 3 example prompts truncated 120).
- Aggregates: `totalRepetitions = sum(cluster.occurrences)`, `estimatedTimeSavedMins = totalRepetitions * 2`, `topWorkspaces` up to 10 by distinct cluster count.

### Catalog discovery (`discoverCatalog`)

RPC:
- `CoachService.discoverCatalog(input)`: accepts `{filter, query?, clusters?, limit?}`. If `clusters` array provided, maps up to each `{label, canonicalPrompt, examples}` (strings); else if no query, uses `getWorkflowOptimization(filter).clusters.slice(0,30)` mapped similarly; if query present without clusters uses empty cluster list. Calls extension `discoverCatalogItems({query, clusters, limit: limit ?? 20})`.
- Extension `getCatalogItems()` fetches three public JSON feeds in parallel: `${CATALOG_BASE}/data/skills.json` (kind `skill`), `${CATALOG_BASE}/data/agents.json` (kind `agent`), `${CATALOG_BASE}/data/instructions.json` (kind `instruction`), with `redirect: "error"`. `CATALOG_BASE` and the raw-download repository host/path are hard-coded constants in `src/extensions.ts`; keep them configurable/as shipped. Each feed max 5 MiB; non-OK, oversized, bad JSON, or missing `items` array throws. Item validation: non-empty title; path = `skillFile` for skills else `path`; must start `${slug}/`, end `.md`, every segment `^[A-Za-z0-9._-]+$` and not `.`/`..`; invalid entries are skipped. Skill items may include a `files` array of `{path, size?}` supporting files (each path must start `${slug}/` with safe non-`.`/`..` segments; `.md` not required); invalid file entries are skipped. Result item: `{kind, id: "<kind>:<path>", title, description, category, path, files?, relevanceScore:0, matchReasons:[]}`.
- Legacy brand tokens in title/description/category and query/reasons are **neutralized** to `AI assistant` via `neutralizeProviderText` before return and display; tests assert no legacy brand text remains.
- Module-level cache `catalogCache` stores flattened items after first successful fetch; no TTL/expiry; errors are not cached. `clearCatalogCache()` exists for tests/reset (no user UI).
- Matching: tokenize query + cluster text (`label`, `canonicalPrompt`, `examples`) lowercased on non-alphanumerics, words length ≥3, minus stop words. Score each item: shared word count *10 + shared title words *15 + 25 if query substring occurs in `title description category` (lowercased). `matchReasons`: query match → `Matches query "<neutralized query>"`; else shared tokens → `Matches: <top 4 neutralized tokens>`; none → `[]`. If wanted token set non-empty, filter score > 0; else keep all. Sort relevance desc then title locale compare; limit clamp 1..50 default 20. Returns `{items, totalScanned}`.
- If `discoverCatalog` has no query and clusters empty (e.g. no repeated workflows and no filter matches), wanted set empty keeps all items (capped by limit). Page displays matches. Network only on click.

### Catalog install (`installCatalogItem`)

RPC `installCatalogItem {path, kind?, title?}`:
- Validation: path required; reject contains `..`, leading `/` or `\`, or any segment not `^[A-Za-z0-9._-]+$` → `Invalid catalog path`. Builds raw download URLs from the hard-coded catalog repository `main/<path>`; verifies URL hostname and path prefix (redirect disabled); non-OK throws `Failed to fetch <path>: <status>`; per-file cap 5 MiB (`Catalog file too large`).
- Destination: home = `HOME || USERPROFILE || os.homedir()`; `kind = params.kind || "skill"`.
- **Skill**: skill ID = slugified directory name of the `skills/<dir>/SKILL.md` catalog path; fetches `SKILL.md` plus all supporting files listed in the item's `files` array under that skill folder (max 200 files, 12 MiB total, safe relative paths, containment under skill base). Adds a frontmatter `description` (from title or spaced ID) when `SKILL.md` lacks one. Writes folder to `~/.config/opencode/skills/<skill-id>/`; OpenCode discovers the skill by folder ID.
- **Agent**: fetches the catalog `.agent.md`; slug = lowercased slugified basename without `.agent.md`/`.md`; rewrites frontmatter to OpenCode agent format (`description` from source frontmatter or title, `mode: subagent`, original body; strips catalog-specific fields such as `model`/`tools`). Writes `~/.config/opencode/agents/<slug>.md`.
- **Instruction**: fetches the catalog `.instructions.md`; slug = lowercased slugified basename without `.instructions.md`/`.md`; inserts/replaces a marker-delimited block (`<!-- ai-engineer-coach:instruction:<slug>:start/end -->`, `## Installed instruction: <heading>`, body without source frontmatter/`applyTo`) in `~/.config/opencode/AGENTS.md`, preserving existing content and keeping one block per instruction slug.
- Every target must resolve under its allowed base + separator (`Invalid install path` otherwise). Creates directories recursively and writes UTF-8.
- Returns `{ok:true, kind, path, directory, filename, files?, message}` or `{ok:false, error}`; `path` is the installed file (`SKILL.md`, agent file, or `AGENTS.md`).

## States and Edge Cases

- Initial page: clusters loaded from shell `getWorkflowOptimization({filter})`; catalog empty with initial instructional text. Top Workspaces only if present.
- Discover: button disabled with loading while RPC in flight; success with zero items shows no-match text; thrown errors show danger text; results persist until next discover or filter-driven rerender? Changing global filter triggers shell refetch of `getWorkflowOptimization` but `ctx.ui.skills` catalog items/query/status are in-memory app state and are not cleared by filter change.
- Install: `catalogInstallingPath` drives per-item loading and disables all Install buttons while in flight; `catalogMessage` is global (last action wins); no installed state and no confirmation step. Install path validation rejects traversal/absolute paths.
- Copy draft: uses host `CopyText`; button changes to `Copied` from `ctx.ui.copied`, which is not reset while app lives.
- All catalog title/description/category/query/matchReasons are passed through `neutralizeProviderText` before rendering; cluster labels/drafts are shown as local prompt text.

## Privacy / Network / LLM

- Local clustering, labels, drafts, and copy are local-only; no telemetry/background network.
- Network calls happen only on explicit **Find matching catalog items** (fetch three catalog JSON feeds; cached in process) and **Install** (fetch the selected Markdown file; skills also fetch their listed supporting files). No retries/background polling.
- Catalog install writes only under `~/.config/opencode/skills/<skill-id>/`, `~/.config/opencode/agents/<slug>.md`, or `~/.config/opencode/AGENTS.md` with path allowlist and size limits.
- No LLM calls on this page; `ctx.llm` only changes the 4th stat card label (`On demand` vs `Available`). Catalog matching is keyword heuristic, not semantic/AI.

## Deferred / Upstream-Only

- AI triage of custom workflow clusters (verdict/reason/suggested skill name, top-N), dismiss persistence, and custom skill generation/preview/install (`generateSkillContent`/`installSkill` flow).
- AI-ranked catalog picks/reasons and any model gating of Skill Finder when LLM unavailable.
- Catalog query input field on the page, page-local workspace/lookback toolbar, explicit cache TTL, per-item installed/error state and progress, no-match/error UX beyond current inline text, external link to the catalog browser, and branded catalog UI.
- Dashboard Skill Finder preview/scan/cache actions and `openSkillSuggestion` handoff (app action exists; page itself has no query/triage workflow).
- Install destination remains OpenCode config paths (intentional deviation from upstream agent paths).

## Recreation Checklist / File Map

- [ ] Register `skills` page id/label "Skill Finder"/group "Improve"/icon `post-skill`; shell fetches `getWorkflowOptimization({filter})` and normalizes `clusters`/`topWorkspaces`.
- [ ] Implement `renderSkillsPage`: notice, stat cards, Community Catalog discover/install UI with neutralized text, Top Workspaces table, Custom Skill Opportunities collapsibles (first 50, copy draft with copied state, examples/seen metadata).
- [ ] Implement `discoverCatalog(query?)` and `installCatalogItem(path,kind,title)` actions in `app.ts`, plus `toggleSkill`/`copyText` state; use host Toast for install success.
- [ ] Implement `getWorkflowOptimization` clustering exactly (normalization, noise filtering, fingerprint buckets ≥3, top 200, skillDraft template, topWorkspaces).
- [ ] Implement extension catalog fetch/cache/validation (including skill `files`), keyword scoring/matching, brand neutralization, raw download validation, and OpenCode-format install paths (`skills/<skill-id>/`, `agents/<slug>.md`, `AGENTS.md` block); expose RPCs `getWorkflowOptimization`, `discoverCatalog`, `installCatalogItem`.
- [ ] Tests: clustering output, discover matching/reasons/neutralization, safe install path and invalid traversal rejection, UI discover/install flow, copy draft, card collapse/open (`tests/gui-pages.test.mjs`, `tests/extensions.test.ts`).
