# 09. GitHub App Issue Credits (Intentionally Omitted in the OpenCode Plugin)

> **Section:** GitHub App (absent in the OpenCode plugin)
> **Route key:** none — no `github-app-issue-credits` page or route exists
> **Source files (current runtime):** `packages/opencode-plugin/gui/app-model.ts` (`PAGE_DESCRIPTORS`), `packages/opencode-plugin/src/rpc.ts`, `packages/opencode-plugin/src/index.ts`, `packages/opencode-plugin/src/coach-service.ts`, `packages/opencode-plugin/src/tooling.ts`, `packages/opencode-plugin/gui/init.ts`
> **Retained vendored core (present but unused by the OpenCode runtime):** `packages/opencode-plugin/src/core/github-app-issue-credits.ts`, `github-app-issue-credit-model.ts`, `github-app-issue-references.ts`, `github-app-pr-references.ts`, `github-app-database.ts`, `core/types/github-app-types.ts`, `core/types/rpc-types.ts` (`getGitHubAppIssueCredits` type entry only)
> **Host availability:** **None.** This is an intentional OpenCode-only deviation/non-goal. No Issue credits page, route, RPC, tool, database query, or network request exists.

## Overview

The original product page showed rough relative estimates of where AI usage was spent across GitHub issues, derived from an external desktop app's local databases. It reconciled workspace IDs, session aliases, creator IDs, local issue references, and issue URLs pasted in early turns; summed locally recorded usage; displayed approximate spend share, coverage, a ranked table, a sort control, and GitHub avatar images loaded over HTTPS.

**The OpenCode plugin intentionally does not implement this page.** There is no local external-app database integration in the OpenCode-only v1 scope, so the Issue credits page is omitted entirely. No absolute credit/estimate values are computed or displayed, no SQLite queries run, and no GitHub avatar requests are made. The sidebar has no **Issue credits** item and no GitHub App group.

Retained vendored `github-app-*` modules and type declarations exist in `src/core/` only because the core was adapted from the upstream open-source core. They are not imported or called by the OpenCode server plugin (`src/index.ts`), RPC contract (`src/rpc.ts`), `CoachService`, tooling, or native GUI. (`NANO_AIU_PER_AI_CREDIT` is imported by a vendored parser CLI module as a numeric constant, but no GitHub App issue-credit feature is surfaced.) A recreation should leave these modules unwired unless scope is explicitly reopened.

## Layout and Regions

**Current UI:** none. There is no **Issue credits** sidebar item, badge, header, “Rough estimate only” pill, summary overview card, leader card, facts list, **Approximate spend by issue** table card, **Sort by** select, empty state, method footnote, or unavailable state card. `github-app-issue-credits` is not a `PageId` and has no renderer in `gui/app.ts`.

**Current server surface:** none. `CoachRpc` does not declare `getGitHubAppIssueCredits`; `src/index.ts` registers no handler for it; no `coach_*` tool returns issue-credit data; no agent prompt or slash command mentions it.

## Controls and Fields

This page has no controls because it is not built. Former controls intentionally absent:

| Former control / field | Current OpenCode plugin status |
|---|---|
| Sidebar **Issue credits** nav item and issue-count badge | Absent |
| Header pill **Rough estimate only** | Absent |
| Summary overview: **Mapped usage share**, **Highest rough share**, facts | Absent |
| **Sort by** select (`credits`, `sessions`, `issue`) | Absent |
| Issue table with rank, organization avatar, coverage meter, spend bar, missing-usage warning | Absent |
| Method footnote | Absent |
| Unavailable state card | Absent (no route can reach it) |
| External HTTPS avatar image requests (`github.com/{owner}.png`) | Absent |
| `getGitHubAppIssueCredits` RPC | Absent from `src/rpc.ts` and `src/index.ts` |
| External database path/trust checks and SQLite queries | Absent from runtime paths |

## Data Displayed

Nothing is displayed for this feature in the OpenCode plugin. No issue keys, linked-session counts, priced-session counts, usage coverage, estimated credits, shares, or table rows are computed. No `total_nano_aiu` usage aggregation is performed, and no repository owner names leave the machine for avatar loading.

The retained core files contain the former parsing/estimation helpers (`githubIssueKey`, `normalizeGitHubRepository`, `parseIssueReference`, `linkIssuesToSessions`, estimated-credit model, `loadGitHubAppIssueCredits`) and type shapes, but they are dead code at runtime in this plugin and produce no output.

## Interactions

- **Startup / rendering:** no issue-credit snapshot fetch occurs in `gui/init.ts`, `gui/shell-controller.ts`, or `gui/app.ts`. Navigation and page rendering are unaffected.
- **Navigation:** no Issue credits route or redirect exists.
- **Filters:** no sidebar filters exist for this feature; the page is not in the filter/cache model.
- **Network:** no avatar or API request is made. Local analysis remains local; only explicit user-triggered model/catalog actions described elsewhere can use the network.
- **Chat / tools:** no tool, agent heuristic, or slash command exposes issue-credit estimates.

## API and Data Dependencies

| Surface | Present in OpenCode plugin? | Notes |
|---|---|---|
| RPC `getGitHubAppIssueCredits` | **No** | Type entry exists only in vendored `core/types/rpc-types.ts`; not in `src/rpc.ts`, `src/index.ts`, or `CoachService`. |
| GUI page / route / nav | **No** | Not in `PAGE_DESCRIPTORS`; `gui/app.ts` has no renderer case. |
| Tools / agent / commands | **No** | No tool definition, prompt line, or command references it. |
| Local database files / `sqlite3` CLI | **No** | Not discovered, not executed, not required. |
| External HTTP GET for organization avatars | **No** | No `<img>` requests, no owner-name egress. |

## Page Relationships

- **From:** nothing; no nav link, command, deep link, chat tool, or agent reference.
- **To:** nothing.
- **Data coupling:** none. It is absent from the RPC contract, dashboard shell, page cache, tool formatters, and persistence files.
- **Companion page:** [08. GitHub App Productivity](./08-github-app-productivity.md) is likewise intentionally omitted.

## Business Rules and Edge Cases

- **Accepted deviation:** listed in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md` as an intentional OpenCode-only deviation: GitHub App Productivity / Issue Credits pages are absent from navigation, RPC, and UI; core loaders exist but are unused.
- **OpenCode-only scope:** the plugin reads local OpenCode session data only. It does not read an external app's database or resolve external-app home directories.
- **Privacy and security:** omitting the feature removes both the external SQLite read path and the outbound avatar requests (which would otherwise disclose repository owner names to `github.com`). No issue URL parsing or usage reconciliation runs on user data.
- **No placeholder UI:** do not show a disabled nav item, hidden group, “unavailable” card, or “rough estimate” footnote. The feature is completely absent.
- **No billing-style claims:** because the page is not built, no rough-estimate disclaimer or credit total is surfaced.
- **Limitations / deferred:** if issue-level usage attribution is ever reopened for OpenCode, it needs a new OpenCode-native design and data source rather than the external-app SQLite model; no issue-credit tool, RPC, or page is planned in the current parity slice.
- **Retained core caution:** do not import `github-app-issue-credits.ts` or related database helpers without an explicit feature decision, because they spawn `sqlite3` and read external local databases.

## Recreation Checklist

A faithful recreation of the **current** OpenCode plugin must:

- [ ] Do **not** add an **Issue credits** nav item, GitHub App group, badge, route, page renderer, or `github-app-issue-credits` `PageId`.
- [ ] Do **not** add the summary cards, highest-share leader, ranked table, **Sort by** select, empty state, unavailable state, header pill, or method footnote.
- [ ] Do **not** register `getGitHubAppIssueCredits` in `CoachRpc`, `src/index.ts`, or `CoachService`.
- [ ] Do **not** read external app SQLite databases, resolve external-app home directories, run `sqlite3`, or parse `total_nano_aiu` issue-credit estimates.
- [ ] Do **not** issue HTTPS avatar requests or send repository owner names anywhere.
- [ ] Do **not** add an issue-credit tool, agent heuristic, slash command, or command-palette entry.
- [ ] Keep retained `core/github-app-*` modules unwired from runtime entry points unless a separate explicit scope decision reopens the feature.
- [ ] Verify the OpenCode RPC/tool/page lists exclude this feature (OpenCode-only contracts and the 13-page native navigation).
