# 08. GitHub App Productivity (Intentionally Omitted in the OpenCode Plugin)

> **Section:** GitHub App (absent in the OpenCode plugin)
> **Route key:** none — no `github-app` page or route exists in `PAGE_DESCRIPTORS`
> **Source files (current runtime):** `packages/opencode-plugin/gui/app-model.ts` (`PAGE_DESCRIPTORS`), `packages/opencode-plugin/src/rpc.ts`, `packages/opencode-plugin/src/index.ts`, `packages/opencode-plugin/src/coach-service.ts`, `packages/opencode-plugin/src/tooling.ts`, `packages/opencode-plugin/gui/init.ts`
> **Retained vendored core (present but unused by the OpenCode runtime):** `packages/opencode-plugin/src/core/github-app-analytics.ts`, `github-app-database.ts`, `github-app-delivery-funnel.ts`, `github-app-pr-outcomes.ts`, `github-app-pr-references.ts`, `github-app-issue-references.ts`, `core/types/github-app-types.ts`, `core/types/rpc-types.ts` (`getGitHubAppMetrics` type entry only)
> **Host availability:** **None.** This is an intentional OpenCode-only deviation/non-goal. It is not conditionally hidden — the feature, route, RPCs, UI, tools, commands, database discovery, and network behavior simply do not exist in the plugin.

## Overview

The original product page summarized how project sessions in an external desktop app progressed from starting context to delivered pull requests. It read that app's local SQLite databases through the `sqlite3` CLI (delivery funnel, issue/PR/merge evidence, seven-day PR cohort chart) and displayed a read-only dashboard.

**The OpenCode plugin intentionally does not implement this page.** OpenCode is the only supported session source in this release, and the plugin does not discover or read any external app database, does not require the `sqlite3` executable, and makes no network calls for this feature. The GitHub App sidebar group, Productivity page, route, snapshot states, badges, funnel, chart, and RPCs are absent.

The vendored analytics core still contains `github-app-*` loader modules and type declarations because the core was adapted from the upstream open-source core. They are not imported by the OpenCode server plugin entry (`src/index.ts`), RPC contract (`src/rpc.ts`), `CoachService` (`src/coach-service.ts`), tooling (`src/tooling.ts`), or native GUI (`gui/`). A recreation should leave them unwired unless product scope explicitly reopens this feature.

## Layout and Regions

**Current UI:** none. There is no GitHub App sidebar group, no **Productivity** navigation item, no route in `PAGE_DESCRIPTORS`, no page renderer, no badge, and no absent/unavailable/ready state card. Sidebar navigation contains only the 13 OpenCode-native pages listed in `gui/app-model.ts` (Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health, Level Up).

**Current server surface:** none. `CoachRpc` does not declare `getGitHubAppMetrics`; `src/index.ts` does not register a handler for it; no chat tool, agent prompt line, or slash command references GitHub App productivity data.

## Controls and Fields

This page has no controls because it is not built. The following former controls are intentionally absent:

| Former control / field | Current OpenCode plugin status |
|---|---|
| Sidebar group **GitHub App** and **Productivity** nav item | Absent from `PAGE_DESCRIPTORS` and `gui/app.ts` |
| Badge showing `totalProjectSessions` | Absent |
| Header **Last activity** block | Absent |
| Delivery funnel card, stages, origin breakdown, merge-rate pill | Absent |
| `PR merge ratio · last 7 days` card, chart, stats, footnote | Absent |
| Unavailable state card and reload guidance | Absent (no route can reach it) |
| `getGitHubAppMetrics` RPC | Absent from `src/rpc.ts` and `src/index.ts` |
| External database path resolution, trust check, and `sqlite3 -readonly` invocation | Absent from runtime paths |
| Local database queries for project sessions, workspace delivery, session refs, merge evidence, PR cohorts | Absent from runtime paths |

## Data Displayed

Nothing is displayed in the OpenCode plugin for this feature. There is no `absent` / `unavailable` / `ready` snapshot consumed by the GUI, no Last activity value, no delivery funnel, no funnel percentage, and no PR merge ratio chart. No database file is opened, no `sqlite3` process is spawned, and no badge or status is emitted.

The retained core modules contain the former loader/query definitions for compatibility, including `loadGitHubAppMetrics`, `loadGitHubAppDeliveryFunnel`, workspace-created-PR CTE helpers, and issue/PR reference parsers. Because nothing in the plugin imports or invokes them, they have **no runtime effect** and produce no user-facing output.

## Interactions

- **Startup / rendering:** `init.ts` registers the native panel/window/titlebar item and commands only. It does not request GitHub App snapshots, does not call any GitHub App RPC, and does not gate any navigation on an external database.
- **Navigation:** there is no Productivity route to navigate to. No redirect-back-to-dashboard logic for `absent` snapshots exists.
- **Data loading / sync:** `sync` reads OpenCode session sources and reloads local rules. It does not touch an external app database.
- **Chat / tools:** no tool, agent heuristic, or slash command exposes GitHub App productivity data.
- **Network:** no request is made by this feature. The remaining network-capable actions are explicitly user-triggered elsewhere (model-backed actions and Skill Finder catalog install), not background GitHub App activity.

## API and Data Dependencies

| Surface | Present in OpenCode plugin? | Notes |
|---|---|---|
| RPC `getGitHubAppMetrics` | **No** | Type entry exists only in the vendored `core/types/rpc-types.ts`; not in `src/rpc.ts`, `src/index.ts`, or `CoachService`. |
| GUI page / route / nav | **No** | `github-app` is not a `PageId` or `PAGE_DESCRIPTORS` entry; `gui/app.ts` has no case for it. |
| Tool namespace `coach` | **No** | `COACH_TOOL_DEFS` contains only the 12 OpenCode-native tools; no `githubAppProductivity` tool exists. |
| Agent / slash commands | **No** | `coach` agent prompt and `coach-summary` / `coach-improve` / `coach-flow` never reference this page. |
| Local database files / `sqlite3` CLI | **No** | Not discovered, not executed, not required. |
| External network | **No** | No calls, no avatar requests, no telemetry. |

## Page Relationships

- **From:** nothing. There is no navigation entry, deep link, command, chat tool, or agent reference to this page.
- **To:** nothing.
- **Data coupling:** none. The page is not part of the OpenCode dashboard cache, filter model, RPC handler map, or tool formatters.
- **Companion page:** [09. GitHub App Issue Credits](./09-github-app-issue-credits.md) is also intentionally omitted for the same reason.

## Business Rules and Edge Cases

- **Accepted deviation:** tracked in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md` under accepted intentional deviations: “GitHub App Productivity / Issue Credits pages — Absent from navigation/RPC/UI (core loaders exist, unused).”
- **OpenCode-only scope:** the plugin reads local OpenCode session data only; adding an external app database would violate the single-source, OpenCode-native v1 scope.
- **No hidden conditional UI:** unlike the original product, there is no trust check or file-existence check that could reveal the section. No external path is even resolved.
- **Privacy and security:** because no external database code is imported or invoked, the plugin has zero filesystem access to external app data and spawns no `sqlite3` process for this feature. The retained core modules should not be imported accidentally without a new design/security review, since they contain external-database and CLI-execution paths.
- **No dependency on `sqlite3`:** the plugin works without that executable on `PATH`.
- **No external-app branding in the OpenCode UI:** the feature is not surfaced as an external-app-specific integration.
- **Limitations / deferred:** if this capability is ever reopened, it requires an explicit OpenCode-native data source and product decision; reusing the external app database is not part of the current roadmap. Do not treat the retained core loaders as an active feature or add a nav placeholder.

## Recreation Checklist

A faithful recreation of the **current** OpenCode plugin must:

- [ ] Do **not** add a GitHub App sidebar group, **Productivity** nav item, badge, or `github-app` route to `PAGE_DESCRIPTORS`, `gui/app-model.ts`, or `gui/app.ts`.
- [ ] Do **not** add a Productivity page renderer, layout, `absent`/`unavailable`/`ready` snapshot state, funnel, chart, or unavailable card.
- [ ] Do **not** register `getGitHubAppMetrics` in `CoachRpc`, `src/index.ts`, or `CoachService`.
- [ ] Do **not** add external-app database path resolution, trust validation, `sqlite3 -readonly` execution, SQL queries, or a `sqlite3` runtime requirement.
- [ ] Do **not** add a `github-app` tool, agent heuristic, slash command, or command-palette entry.
- [ ] Do **not** fetch external data or avatars for this feature.
- [ ] Keep the vendored `core/github-app-*.ts` modules unwired from runtime entry points unless a separate explicit scope decision reopens the feature.
- [ ] Verify the page list in `gui/app-model.ts` contains only the 13 OpenCode-native pages and that `src/index.ts` handlers/RPC methods match the OpenCode-only contract.
