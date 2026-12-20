# AI Engineer Coach for OpenCode Desktop

Local-first AI coding analytics and coaching for [OpenCode Desktop](https://opencode.ai). It reads
your local OpenCode session logs, runs the AI Engineer Coach analytics and editable rule engine,
and renders the reports in OpenCode's native plugin UI. Read-only, zero telemetry, all analysis local.

> **Unofficial community project.** Adapted from
> [microsoft/AI-Engineering-Coach](https://github.com/microsoft/AI-Engineering-Coach) (MIT). Not
> affiliated with or endorsed by Microsoft.

## Highlights

- **45 readiness rules** with editable markdown + DSL rule files, live testing, NL drafting/explain,
  threshold sliders, per-workspace coverage heatmap, and personal/project rule trust approvals
- **13 native dashboard pages** across Observe, Measure, Improve, and Level Up
- **AI features on demand** — Learning quizzes/resources, Skill Finder community catalog
  discover/install, rule drafting/explain, and Context Health instruction reviews with your
  configured model
- **Exports** — Markdown/JSON summary, copyable summary text, and a downloadable PNG share card
- **12 `coach_*` tools**, a `coach` agent, and `/coach-summary|improve|flow` slash commands
- **Single TypeScript plugin package** — backend, analytics core, and native frontend; no sidecar or
  native binary
- **OpenCode data support** — current V2 SQLite schema (`session_v2` / `session_message` /
  `session_part`), older SQLite schema, and legacy JSON storage
- **Local and private** — read-only session access, no telemetry, no background network calls;
  network/LLM requests happen only after an explicit button or action

## Features

| Area | Pages |
|---|---|
| **Observe** | Dashboard (practice scores, trends, activity, breakdowns, suggestions), Timeline (autonomy, waits, session families), Coding Moments |
| **Measure** | Output (AI vs user code volume by language/workspace/model + Token Usage with coverage/models/top requests + monthly Token Burndown with local budget), Patterns (work-hours heatmap, calendar, project overview), Curiosity (inquiry balance, investigation sources, languages, sequences) |
| **Improve** | Anti-Patterns (practice scores, findings, suggestions, examples), Rules (browse, view/edit source, live test, save, NL draft, explain, threshold sliders, local rule trust approvals, coverage heatmap), Rule Playground, Data Explorer, Skill Finder (workflow clusters + on-demand community catalog discover/install), Context Health (Context Quality + AI instruction review, Context Management + workspace session drilldowns, Prompt Cache, Token Types) |
| **Level Up** | Learning (local focus tips + on-demand quiz/resources), Achievements, Agentic SDLC (MCP server usage + repository scan), Share (summary copy + PNG card download) |

Global filters: workspace and date range (7d / 30d / 90d / All). Sync re-reads local
OpenCode data on demand.

### Tools and chat integration

The plugin registers 12 Coach tools in the OpenCode `coach` namespace:
`summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`,
`workflows`, `sessions`, `contextHealth`, `timeline`.

Because this plugin reads OpenCode data only, the UI and tool surface omit harness selection,
harness comparison, and per-harness breakdowns. The analytics core still tags sessions with
`harness: "OpenCode"` internally so upstream rule and DSL semantics stay intact.

It also adds a `coach` agent and slash commands:
- `/coach-summary` — quick usage overview
- `/coach-improve` — top improvement recommendations
- `/coach-flow` — flow and focus analysis

Tools read the loaded dashboard data (open Coach once or run Sync first). Tool output is redacted
before leaving the local process; `credits` returns local token/credit estimates with coverage data.

## Installation

Requirements:
- Node.js ≥ 22
- OpenCode Desktop with GUI plugin support (plugin contract `1.22`)

### Install from GitHub (recommended until published on npm)

```bash
opencode plugin add 'github:stefanpejcinoski/opencode-ai-engineer-coach#main::path:packages/opencode-plugin'
```

Then relaunch/open OpenCode Desktop and approve the plugin in **Settings → Extensions → Plugins**
(requested capabilities: `server-rpc`, `windows`).

### Install from npm (after publishing)

```bash
cd packages/opencode-plugin
npm publish --access public
opencode plugin add opencode-plugin-ai-engineer-coach
```

### Install from a local clone

Clone the repository, then add the absolute plugin folder to `plugins` in
`~/.config/opencode/opencode.json(c)` (or a project's `opencode.json(c)`):

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-ai-engineer-coach/packages/opencode-plugin"]
}
```

Then approve the plugin in **Settings → Extensions → Plugins**.

### Using Coach

Open **Coach** from the titlebar, the command palette (**AI Engineer Coach: Open dashboard** or
**Open dashboard window**), or `/coach`. With a session open it opens the Coach tab in the session
side panel; without one it opens the detached dashboard window.

## Development

```bash
cd packages/opencode-plugin
npm install
npm test        # 12 test files, 89 tests
npm run typecheck  # Node server + native GUI projects
```

Package check:

```bash
npm pack --dry-run   # includes src/, gui/, LICENSE, NOTICE, THIRD_PARTY_NOTICES.md
```

Interactive GUI click-through:

```bash
python3 scripts/qa/coach_clickthrough.py   # see docs/qa/interactive-click-through.md
```

PRD parity audit and gap specs are tracked in
`docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`.

No build step is required: OpenCode loads the TypeScript server and GUI parts directly.

### Repository layout

```text
packages/opencode-plugin/
├── src/
│   ├── index.ts          # OpenCode server plugin (RPC, tools, agent, commands)
│   ├── coach-service.ts  # TS analytics service over the core
│   ├── rpc.ts            # Typed RPC contract (ai-engineer-coach)
│   ├── tooling.ts        # coach_* tools, agent, slash commands
│   ├── llm.ts            # Explicit LLM helper + capability detection
│   ├── extensions.ts     # Quiz/resources/catalog/review/SDLC helpers
│   ├── share-card.ts     # Pure-TS PNG share card encoder
│   ├── trust-store.ts    # File-backed rule trust store
│   ├── core/             # Vendored Coach analytics/rules/DSL + V2 OpenCode parser
│   └── mcp/formatters.ts # LLM-friendly tool formatters
├── gui/                  # Native OpenCode Desktop GUI (13 pages)
├── fixtures/             # Test fixtures (repository root)
├── prd/                  # Reverse-engineered product requirements
├── scripts/qa/           # Interactive Desktop GUI click-through script
└── docs/                 # Design doc, historical plan, and QA guide
```

### Architecture

One TypeScript package exposes three OpenCode plugin parts:

- `.` (`src/index.ts`) — server part running in OpenCode's server: syncs OpenCode sessions into the
  in-process `Analyzer`, registers the `ai-engineer-coach` RPC contract, tools, agent, and commands.
- `./rpc` (`src/rpc.ts`) — shared RPC contract between server and GUI.
- `./gui-experimental` (`gui/plugin.toml`) — native OpenCode Desktop window half with panels,
  windows, titlebar item, commands, filters, and all 13 dashboard pages.

All analysis data stays local. Session files are opened read-only. Network calls happen only on
explicit user actions:

- LLM flows use OpenCode's configured model (`ctx.experimental.generate.text`) when available, with
  local/heuristic fallbacks for quiz/resources/rule explain where applicable. Nothing is sent until
  a generate/review/explain button is pressed.
- Skill Finder's **Find matching catalog items** fetches the public awesome-copilot catalog; **Install**
  downloads the selected file from raw GitHub and writes it under `~/.config/opencode/` (skills,
  agents, or instructions) with path validation.
- Rule saves write only to `~/.ai-engineer-coach/rules/` after parse validation. New personal and
  project rule files load only after explicit **Approve** in the Rules trust panel; approvals are
  stored in `~/.ai-engineer-coach/rule-trust.json`.
- Share PNG export writes `ai-engineer-coach-share-YYYY-MM-DD.png` to `~/Downloads` (or the
  configured download directory).
- SDLC repository scan is read-only (git metadata + project markers in workspace roots).
- The monthly token budget is stored locally in `~/.ai-engineer-coach/settings.json`. Token usage and
  burndown figures are local estimates, not billing-grade statements.

## Known limitations

- Generated GUI/plugin code changes require reloading the plugin in **Settings → Extensions →
  Plugins** (or restarting OpenCode Desktop); running server code may keep the previously loaded
  module until the server restarts.
- AI generation, catalog install/download, and PNG export require the corresponding configured model
  or network access; without them the UI reports an error and does not retry in the background.
- Automated GUI click-through covers the detached dashboard window, all pages/tabs, rule test,
  rule explain, threshold/trust/coverage UI rendering, playground/explorer field hiding, catalog
  discovery, Context Health review + session drilldown, Learning quiz/resources, SDLC sections,
  Share PNG export, Sync, and harness/Copilot-free UI. The side-panel session path,
  workspace/range filter interaction, rule save, rule approval/rejection clicks, catalog install,
  plugin approval dialog, and live chat tools remain on the manual checklist in
  `docs/qa/interactive-click-through.md`.

## Privacy, license, and attribution

- Read-only local analysis; no telemetry; no network calls from the GUI.
- MIT License. Portions adapted from Microsoft AI Engineer Coach (MIT) — see `LICENSE`, `NOTICE`,
  and `THIRD_PARTY_NOTICES.md`.
- This is an unofficial community project and is not affiliated with or endorsed by Microsoft.
