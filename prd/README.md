# AI Engineer Coach — Product Requirements Document Set

> **Source analyzed:** [microsoft/ai-engineering-coach](https://github.com/microsoft/ai-engineering-coach)
> **Snapshot:** commit `f8117e9a53ddbcf09b7ddc4fa079d09b310c32ed` (2026-12-01), package version `0.1.0`
> **License:** MIT (open-source community effort by Microsoft employees; not an official Microsoft product)
> **Generated:** 2026-12-19
> **Purpose:** Recreate the product from product requirements without access to the original source.

---

## 1. System Overview

**AI Engineer Coach** is a local-first analytics and coaching product for developers who use AI coding assistants. It reads the session logs that AI coding tools already write on the user's machine, parses them into a normalized session/request model, and turns them into an interactive dashboard of activity, output, anti-pattern findings, context-health analysis, and progress gamification.

The primary distribution is a **VS Code extension** (contributed activity-bar view, a main webview panel titled "AI Engineer Coach", a chat participant `@aicoach`, 13 language-model tools, and Command Palette commands). The exact same dashboard bundle also runs as a **canvas** inside the GitHub Copilot app, served from a loopback HTTP server, with language-model-dependent features hidden or read-only.

The product is organized around a continuous improvement loop:

| Area | Question it answers |
|---|---|
| **Observe** | What did I do, when, in which sessions, and how much did my agents work autonomously? |
| **Measure** | How much code did AI produce, when do I work, and how curious/investigative am I? |
| **Improve** | What habits are holding me back, and how do I configure context and reusable skills better? |
| **Level Up** | How do I practice, progress, and share what I have learned? |

Three product invariants shape every requirement:

1. **Local and read-only** — parsing and analytics run entirely on the user's machine; session logs are never modified; there is zero proactive telemetry.
2. **No data leaves the machine by default** — network calls and LLM calls happen only for explicitly invoked features (AI rule drafting, skill finder/catalog, learning content, context-file review, "Why?" explanations, SDLC GitHub lookups, community avatars), and raw session content is scrubbed before reaching the language model.
3. **Extensible detection** — anti-pattern rules and metrics are markdown + YAML + a small pipeline DSL, editable in-app, live-testable against local data, and layered (built-in / personal / project) behind an explicit trust gate.

### 1.1 Primary Users

- Individual developers using Copilot, Claude Code, Codex, OpenCode, or GitHub Copilot CLI/App who want to improve how they work with AI.
- Team leads/engineers evaluating tool usage and context engineering practices locally (no team server or account system).
- Rule authors who want to add or tune detection logic without recompiling the extension.

### 1.2 Supported AI Coding Tools ("harnesses")

| Harness display name(s) | Default data source |
|---|---|
| Local Agent (VS Code) / Local Agent (Insiders) | `workspaceStorage/` chat session logs under VS Code / VS Code Insiders user data |
| Local Agent (Server) / Local Agent (Server Insiders) | `~/.vscode-server/data/User/workspaceStorage/` (or insiders variant) |
| GitHub Copilot for Xcode | `~/.config/github-copilot/xcode/` SQLite (requires `sqlite3`) |
| Claude (Claude Code) | `~/.claude/projects/` |
| Codex | `~/.codex/sessions/` |
| OpenCode | `~/.local/share/opencode/` |
| GitHub Copilot CLI | `~/.copilot/session-state/` and `~/.copilot/history-session-state/` |
| GitHub Copilot App | Same event-log format as Copilot CLI, distinguished by `workspace.yaml` / session markers |

Exact paths per OS, formats, extracted fields, and limitations are in [appendix/data-sources-and-parsers.md](./appendix/data-sources-and-parsers.md).

---

## 2. Module Overview

| Module | Surfaces | Core functionality |
|---|---|---|
| **Observe** | Dashboard, Timeline, Coding Moments | Practice score summary, daily activity and breakdowns, autonomy/delegation timeline with session families, screenshot gallery from sessions |
| **Measure** | Output, Burndown (disabled), Patterns, Curiosity | AI code output (gross/net LoC) by language/workspace/model/harness, work-hours heatmap/calendar/project overview, inquiry classification and investigation sources |
| **GitHub App** (conditional) | Productivity, Issue credits | Project-session delivery funnel, PR merge conversion, 7-day merge trend, rough per-issue AI usage estimates from local Copilot app SQLite data |
| **Improve** | Anti-Patterns, Rule Editor, Rule Playground, Data Explorer, Skill Finder, Context Health | 45 editable built-in markdown rules across four scored practice groups plus native Context Management checks (and Curiosity checks in Prompt Quality); scores/findings/examples; markdown+DSL rule authoring with live test and AI drafting; DSL REPL; field distributions; repeated-prompt/community-skill discovery; context quality/management/prompt cache/token types |
| **Level Up** | Learning Center, Achievements, Agentic SDLC, Share | Personalized quizzes and code-comparison rounds, XP/tier achievements, SDLC work-type/MCP/repo/GitHub analysis, shareable stat card and summary export |
| **Platform surfaces** | App shell + loading, Chat participant, Language-model tools, Commands/settings/What's New, Canvas host, Summary export | Activation, sync progress, global filters and navigation, `@aicoach` agentic chat, 13 LM tools, commands/config, Copilot app canvas host, Markdown/JSON export |

---

## 3. Page and Surface Inventory

| # | Surface | Route key / trigger | Module | PRD |
|---|---|---|---|---|
| 01 | Dashboard | `dashboard` (default page) | Observe | [pages/01-dashboard.md](./pages/01-dashboard.md) |
| 02 | Timeline | `timeline` (`#view=day\|week\|range\|families`) | Observe | [pages/02-timeline.md](./pages/02-timeline.md) |
| 03 | Coding Moments | `image-gallery` | Observe | [pages/03-coding-moments.md](./pages/03-coding-moments.md) |
| 04 | Output | `output` | Measure | [pages/04-output.md](./pages/04-output.md) |
| 05 | Burndown | `burndown` (feature-flag disabled) | Measure | [pages/05-burndown.md](./pages/05-burndown.md) |
| 06 | Patterns | `patterns` | Measure | [pages/06-patterns.md](./pages/06-patterns.md) |
| 07 | Curiosity | `curiosity` (also `?page=curiosity` start) | Measure | [pages/07-curiosity.md](./pages/07-curiosity.md) |
| 08 | GitHub App Productivity | `github-app` (conditional) | GitHub App | [pages/08-github-app-productivity.md](./pages/08-github-app-productivity.md) |
| 09 | GitHub App Issue Credits | `github-app-issue-credits` (conditional) | GitHub App | [pages/09-github-app-issue-credits.md](./pages/09-github-app-issue-credits.md) |
| 10 | Anti-Patterns | `anti-patterns` (alias `rule-editor`) | Improve | [pages/10-anti-patterns.md](./pages/10-anti-patterns.md) |
| 11 | Rule Editor | Rules tab inside Anti-Patterns | Improve | [pages/11-rule-editor.md](./pages/11-rule-editor.md) |
| 12 | Rule Playground | `rule-playground` | Improve | [pages/12-rule-playground.md](./pages/12-rule-playground.md) |
| 13 | Data Explorer | `data-explorer` | Improve | [pages/13-data-explorer.md](./pages/13-data-explorer.md) |
| 14 | Skill Finder | `skills` (LLM-only) | Improve | [pages/14-skill-finder.md](./pages/14-skill-finder.md) |
| 15 | Context Health | `config-health` (4 tabs) | Improve | [pages/15-context-health.md](./pages/15-context-health.md) |
| 16 | Learning Center | `level-up` → Learning tab (LLM-only) | Level Up | [pages/16-learning-center.md](./pages/16-learning-center.md) |
| 17 | Achievements | `level-up` → Achievements tab | Level Up | [pages/17-achievements.md](./pages/17-achievements.md) |
| 18 | Agentic SDLC | `level-up` → SDLC tab | Level Up | [pages/18-agentic-sdlc.md](./pages/18-agentic-sdlc.md) |
| 19 | Share | `level-up` → Share tab | Level Up | [pages/19-share.md](./pages/19-share.md) |
| 20 | App shell, loading, navigation, filters | all pages; sidebar view `aiEngineerCoach.welcome` | Platform | [pages/20-app-shell-loading-and-navigation.md](./pages/20-app-shell-loading-and-navigation.md) |
| 21 | Chat participant | `@aicoach` (`aiEngineerCoach.aicoach`) | Chat | [pages/21-chat-participant.md](./pages/21-chat-participant.md) |
| 22 | Language-model tools | 13 `aiEngineerCoach_*` tools | Chat/Tools | [pages/22-language-model-tools.md](./pages/22-language-model-tools.md) |
| 23 | Commands, settings, What's New | 5 contributed commands (+ hidden `showOutput`) + 1 setting | Platform | [pages/23-commands-settings-and-whats-new.md](./pages/23-commands-settings-and-whats-new.md) |
| 24 | Canvas host (GitHub Copilot app) | `apm` canvas `dashboard` | Platform | [pages/24-canvas-host.md](./pages/24-canvas-host.md) |
| 25 | Summary export | Share button + `aiEngineerCoach.exportSummary` | Level Up/Platform | [pages/25-summary-export.md](./pages/25-summary-export.md) |

**Routed but not linked in the shipped sidebar:** `rule-playground` (Rule Playground) and `data-explorer` (Data Explorer) are implemented routes in `app.ts` and appear in the E2E harness navigation, but `dashboard-shell.ts` contains no nav items and no page contains links to them (the Data Explorer's "Open in Playground" button looks for a `[data-page="rule-playground"]` element that does not exist in the shipped shell). See [appendix/page-relationships.md](./appendix/page-relationships.md).

**Unrouted / legacy UI modules:** `src/webview/page-insights.ts` and `src/webview/page-workflows.ts` exist but are not routed in `app.ts`; their backing analyzers are exposed through the `aiEngineerCoach_insights` and `aiEngineerCoach_workflows` chat tools. `src/webview/page-rule-editor.ts` is a legacy implementation superseded by the Rules tab in `page-antipatterns.ts`. `src/webview/vibe-roles.ts` is unrouted/unimported and ignored by knip; it has no product surface. See [appendix/architecture-and-build.md](./appendix/architecture-and-build.md) and [appendix/test-and-quality.md](./appendix/test-and-quality.md).

---

## 4. Platforms and Hosts

| Host | What it provides | Key constraints |
|---|---|---|
| **VS Code extension** (`ai-engineer-coach`, engines.vscode `^1.125.0`, extension ID `aiEngineerCoach.*`) | Dashboard webview panel, activity-bar sidebar view, commands, chat participant, language-model tools, output channel | Full feature set; AI features depend on GitHub Copilot Auto model availability (`vscode.lm`) and are hidden/disabled without it; project-layer rules require Workspace Trust plus explicit approval |
| **GitHub Copilot app canvas** (`.apm/extensions/ai-engineer-coach/`) | Same dashboard bundle via loopback HTTP + SSE shim; setup card + build detection | No VS Code language model: `llm=false` so Skill Finder, Level Up, context review are hidden/read-only; requires Node 22/24 on PATH and built `dist/`; two-minute analytics limit; Ollama-free, local-only data path |
| **VS Code Chat** (`@aicoach`) | Conversational coaching via an agentic tool loop over the 13 LM tools | Requires dashboard data to be loaded once in the sidebar; question + tool results go to the selected chat model; tools return scrubbed JSON |
| **VS Code Language Model Tools** | 13 `aiEngineerCoach_*` tools callable by Copilot Chat/agents | Return redacted JSON text; `credits` tool gated by `FF_TOKEN_REPORTING_ENABLED`; timeline tool always masks session/repository names |

---

## 5. Global Notes

### 5.1 Global Filters and Time Ranges

- The sidebar (inside the dashboard shell) exposes **Workspace** (`Current` / `All` toggle plus a searchable combobox with Recent/All Workspaces sections, capped at 100 rendered items with a "keep typing" hint, scoped by selected harness) and **Harness** (`All Harnesses` plus detected harness names).
- Changing the workspace or harness filter re-renders the current page and refreshes sidebar badges. Selecting a harness that doesn't contain the selected workspace resets the workspace to All. Selecting "Current" selects the VS Code workspace matched by name among workspaces, when found.
- Individual pages add their own **date range** controls (e.g., 7d/4w/3mo/6mo/All, or day/week/range for Timeline, or range availability lists for context tabs) and page-specific filters (language, project, search, etc.). Date filters use `fromDate`/`toDate` ISO dates (`YYYY-MM-DD`).
- Harness data is **never pooled** where harnesses log different fields (Context Composition, Prompt Cache, Token Types): each harness is shown separately with "Not reported" rather than estimated or zeroed.

### 5.2 Permission, Security, and Trust Model

- **Read-only** access to all session logs and attachments; cache files are written only under the user's cache directory (`~/.copilot-analytics-cache/`).
- **No telemetry** and **no network calls** in parsing/analysis paths. LLM calls go through the VS Code language-model API only on explicit user action. Network calls are limited to community catalog feeds, GitHub API lookups (with user auth for SDLC), and GitHub avatars on the issue-credits page.
- **Webview hardening:** strict CSP with nonce, Trusted Types, local resource roots restricted to `dist/`, no remote scripts; external links opened only for validated HTTPS URLs.
- **Local rule trust gate:** built-in rules are trusted; personal (`~/.ai-engineer-coach/rules/`) and project (`<workspace>/.ai-engineer-coach/rules/`) rule/metric markdown files are subject to TOFU approval by content hash. Pending files block rule loading and prompt a modal + multi-select QuickPick; edits revoke approval; workspace trust is required for the project layer; untrusted workspaces skip project rules/metrics. Local rules execute DSL expressions only (no arbitrary code).
- **PII/secret scrubbing:** session/repository/model names can be masked on Timeline; timeline prompt text is re-read from disk on demand and scrubbed (secrets → `[secret]`, links/emails/home paths/names redacted); the Timeline LM tool always masks names; LM tool output is passed through `redactSecrets` at a single egress point.
- **Image safety:** only local regular files; remote URLs/network shares never fetched; SVG not rendered; 10 MB/image and 4 images/turn limits; special files rejected; filesystem-root workspaces rejected.

### 5.3 Feature Flags and Capability Gating

| Gate | Effect |
|---|---|
| `FF_TOKEN_REPORTING_ENABLED = false` | Hides Burndown/Token Usage UI, redirects `burndown` route to `dashboard`, returns "Token reporting is temporarily disabled" for token-reporting RPCs, and makes the `credits` LM tool return a fixed notice instead of data |
| `llmAvailable()` (`host.llm` capability) | Hides/restricts Skill Finder (`skills`) and Level Up (`level-up`) navigation (routes redirect to Dashboard when navigating directly); greys out AI-only controls across pages using `llm-only`/`llm-unavailable`; host pushes capability changes on `vscode.lm.onDidChangeChatModels` |
| GitHub Copilot app installed / readable (SQLite) | Controls visibility of the **GitHub App** nav group (Productivity, Issue credits); absent → hidden; unavailable → hidden nav or unavailable empty state depending on snapshot status |
| Workspace Trust + rule trust | Project-layer rules/metrics load only in trusted workspaces and after per-file approval |
| Host `canvas` vs `vscode` | Canvas shows read-only notice text for LLM features ("Open in VS Code with the local Copilot agent to use this.") vs VS Code's "Sign in to GitHub Copilot in VS Code to use this." |

### 5.4 Common Interaction Patterns

- The dashboard opens on a **loading screen** until parsing and initial analysis finish; cached sessions appear first, and a 0.4 s+ load shows a short "ready" summary before the page renders.
- All pages are rendered client-side in a single webview; navigation is by `data-page` links handled in `app.ts`, with optional `data-nav-hint` to open a specific tab/group (e.g., score card → Anti-Patterns group; Timeline session → Context Health › Prompt Cache).
- Standard states expected on every page: loading spinner, empty state with explanatory copy, RPC error surfaced via `withErrorBoundary` or an inline error message, and "Not reported by this harness" where a harness lacks data.
- Charts use Chart.js (bar, line, doughnut, radar, treemap via `chartjs-chart-treemap`) with VS Code theme color variables; keyboard-focusable controls and ARIA labels are present in custom widgets (calendar, timeline lanes, tables).
- Destructive/ephemeral UI state persists in `vscode.setState` where noted per page; host-persistent settings use `context.globalState` keys (e.g., `modelBudgets`, rule approvals).

### 5.5 Documentation Map (Appendices)

| Appendix | Contents |
|---|---|
| [appendix/enum-dictionary.md](./appendix/enum-dictionary.md) | Every enum/union/constant/literal value with meanings, thresholds, model rates/costs |
| [appendix/api-inventory.md](./appendix/api-inventory.md) | Complete host RPC + extension method map, message protocol, VS Code contributions, LM tools, network endpoints, file-system I/O, canvas HTTP routes |
| [appendix/page-relationships.md](./appendix/page-relationships.md) | Navigation map, cross-page links/hints, shared state and filters, data coupling |
| [appendix/data-sources-and-parsers.md](./appendix/data-sources-and-parsers.md) | Per-harness log locations/formats/fields/limitations, cache/worker design, scrubbing/redaction, image extraction |
| [appendix/rule-dsl-and-rules.md](./appendix/rule-dsl-and-rules.md) | Rule file anatomy, DSL grammar/fields/functions, metric primitives, trust flow, rule engine/scoring, all 45 built-in rules and 10 metrics |
| [appendix/analytics-models.md](./appendix/analytics-models.md) | Exact metric definitions, formulas, thresholds, sampling, caveats, and surfacing for every analyzer |
| [appendix/architecture-and-build.md](./appendix/architecture-and-build.md) | Repository/module map, runtime architecture, workers/cache, state, security, build/package/CI/docs, dependencies, limits |
| [appendix/test-and-quality.md](./appendix/test-and-quality.md) | Test suites, CI gates, feature-to-test mapping, PRD quality-checklist validation, gaps/orphan modules |

---

## 6. Suggested Recreation Order (Scoping Guide)

| Phase | Scope | Why first |
|---|---|---|
| **P0 — Core loop** | Parsers for at least VS Code + one external harness, cache/worker pipeline, normalized session model, webview shell + loading/navigation + filters, Dashboard, Output, Patterns, Anti-Patterns with built-in rule engine, Data Explorer | Proves the read-only local analytics pipeline and the primary value loop |
| **P1 — Coaching depth** | Rule Editor + trust gate + Playground, Context Health (Quality/Management/Prompt Cache/Token Types), Timeline, Curiosity, Skill Finder (LLM), Coding Moments | Delivers the differentiation: editable detection, context/cache coaching, autonomy visibility |
| **P2 — Engagement + platform** | Level Up (Learning, Achievements, SDLC, Share), Summary export, Chat participant + 13 LM tools, GitHub App pages, Burndown when billing data is validated, Canvas host, What's New/build stamp | Completes the product and alternate hosts |

---

## 7. PRD Quality Gates

Every page PRD follows the code-to-prd template: overview, layout/regions, controls/fields, data displayed, interactions (trigger/behavior/success/failure), API/data dependencies, page relationships, business rules/edge cases, and a recreation checklist. Appendices cover enums, APIs, data sources, rule DSL, analytics formulas, architecture, and tests. Validation status and known gaps are tracked in [appendix/test-and-quality.md](./appendix/test-and-quality.md).

**Uncertainty convention:** items that could not be determined from the source snapshot are marked `[TBC]` with what was observed; when repository docs and source code disagree, the PRDs follow the source code and note the discrepancy.
