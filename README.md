# AI Engineer Coach for OpenCode Desktop

[![CI](https://github.com/stefanpejcinoski/opencode-ai-engineer-coach/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/stefanpejcinoski/opencode-ai-engineer-coach/actions/workflows/ci.yml)

Local-first AI coding analytics, coaching, and an editable rule engine for [OpenCode Desktop](https://opencode.ai). It reads your local OpenCode session data and renders reports, practice scores, findings, rules, and recommendations with OpenCode's native plugin UI — read-only, zero telemetry, all analysis local.

> [!NOTE]
> Unofficial community project adapted from [microsoft/AI-Engineering-Coach](https://github.com/microsoft/AI-Engineering-Coach) (MIT). Not affiliated with or endorsed by Microsoft.

[Screenshots](#screenshots) · [Features](#features) · [Install](#install) · [Privacy and data](#privacy-and-data) · [Development](#development)

## Screenshots

Screenshots use temporary seeded demo data, not real session data.

| Dashboard | Output — Token Usage |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Output — Token Usage](docs/screenshots/output-token-usage.png) |

| Output — Burndown | Patterns |
| --- | --- |
| ![Output — Burndown](docs/screenshots/output-burndown.png) | ![Patterns](docs/screenshots/patterns.png) |

| Skill Finder | Rules and trust |
| --- | --- |
| ![Skill Finder](docs/screenshots/skill-finder.png) | ![Rules and trust](docs/screenshots/rules.png) |

### Agentic SDLC

![Agentic SDLC](docs/screenshots/agentic-sdlc.png)

## Features

- **45 readiness rules** in editable markdown + DSL format: live testing, natural-language drafts and explanations, threshold sliders, per-workspace coverage heatmap, and explicit personal/project rule trust approval
- **13 native dashboard pages** across Observe, Measure, Improve, and Level Up
- **On-demand AI** with your OpenCode model: Learning quizzes/resources, Skill Finder community catalog discover/install, rule drafting/explain, and Context Health instruction reviews
- **Exports** — Markdown/JSON summary RPC, copyable summary text, and a downloadable PNG share card
- **Coaching surface** — 12 `coach_*` tools, a `coach` agent, and `/coach-summary`, `/coach-improve`, `/coach-flow` slash commands
- **Local and private** — read-only session access, no telemetry, no background network calls; model and network requests happen only after an explicit action
- **Single TypeScript plugin package** — server, analytics core, and native GUI in one package; no sidecar, native binary, or build step

### Pages

| Area | Pages |
|---|---|
| **Observe** | Dashboard (practice scores, trends, activity, breakdowns, suggestions) · Timeline (autonomy, waits, session families) · Coding Moments |
| **Measure** | Output (AI vs user code volume by language/workspace/model + Token Usage with coverage, models, top requests + monthly Token Burndown with local budget) · Patterns (work-hours heatmap, calendar, project overview) · Curiosity (inquiry balance, investigation sources, languages, sequences) |
| **Improve** | Anti-Patterns (practice scores, findings, suggestions, examples) · Rules (browse, edit source, live test, save, NL draft, explain, threshold sliders, local rule trust, coverage heatmap) · Rule Playground · Data Explorer · Skill Finder (workflow clusters + on-demand community catalog discover/install) · Context Health (Context Quality + AI review, Context Management + workspace session drilldowns, Prompt Cache, Token Types) |
| **Level Up** | Learning (focus tips + on-demand quiz/resources) · Achievements · Agentic SDLC (MCP server usage + repository scan) · Share (summary copy + PNG card download) |

Global filters: workspace and date range (7d / 30d / 90d / All). **Sync** re-reads local OpenCode data on demand.

### Tools, agent, and commands

The plugin registers 12 Coach tools in the OpenCode `coach` namespace: `summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`, `workflows`, `sessions`, `contextHealth`, and `timeline`.

Tool output is redacted before leaving the local process. `credits` returns local token/credit estimates with coverage data. Tools read the loaded dashboard data, so open Coach once or run **Sync** first.

It also adds a `coach` agent and slash commands:

- `/coach-summary` — quick usage overview
- `/coach-improve` — top improvement recommendations
- `/coach-flow` — flow and focus analysis

The UI and tool surface are OpenCode-only: there is no multi-assistant selector or per-assistant breakdown. The analytics core still tags OpenCode sessions internally so upstream rule and DSL semantics stay intact.

## Requirements

- Node.js ≥ 22
- OpenCode Desktop with native GUI plugin support (`@opencode/plugin` contract `1.22`)
- Local OpenCode session data in the current V2 SQLite schema (`session_v2` / `session_message` / `session_part`), legacy SQLite schema, or legacy JSON storage

## Install

Install from GitHub (recommended until published on npm):

```sh
opencode plugin add 'github:stefanpejcinoski/opencode-ai-engineer-coach#main::path:packages/opencode-plugin'
```

Relaunch or open OpenCode Desktop and approve the plugin in **Settings → Extensions → Plugins** (requested capabilities: `server-rpc`, `windows`).

### Manual / local install

Clone the repository, then add the absolute plugin folder to `plugins` in `~/.config/opencode/opencode.json(c)` (or a project's `opencode.json(c)`):

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-ai-engineer-coach/packages/opencode-plugin"]
}
```

Approve the plugin in **Settings → Extensions → Plugins**. OpenCode loads the TypeScript server and GUI parts directly; no build step is required.

### From npm

Once published, install with:

```sh
opencode plugin add opencode-plugin-ai-engineer-coach
```

## Usage

Open **Coach** from the titlebar, the command palette (**AI Engineer Coach: Open dashboard** or **Open dashboard window**), or `/coach`.

With a session open, Coach opens as a tab in the session side panel; with no session open, it opens the detached dashboard window. Use **Sync** after new OpenCode sessions to re-read local data. Generated plugin code changes require reloading the plugin in **Settings → Extensions → Plugins** (or restarting OpenCode Desktop); the running server may keep the previously loaded module until restarted.

## Privacy and data

All analysis data stays local. Session files are opened read-only. There is no telemetry and no hidden background network activity.

Network or model calls happen only on explicit actions:

- **Model flows** use OpenCode's configured model (`ctx.experimental.generate.text`) when available, with local fallbacks for quiz/resources/rule explain where applicable. Nothing is sent until a generate/review/explain action is pressed.
- **Skill Finder catalog** — **Find matching catalog items** fetches the public community catalog; **Install** downloads from GitHub with path validation and writes an OpenCode-discoverable item: skills install their full folder under `~/.config/opencode/skills/<skill-id>/`, agents install to `~/.config/opencode/agents/<agent>.md`, and instructions are added to `~/.config/opencode/AGENTS.md`.
- **SDLC repository scan** is read-only (git metadata and project markers in workspace roots).

Local files written by the plugin:

| Path | Purpose |
|---|---|
| `~/.ai-engineer-coach/rules/` | Personal rules saved from the Rules page |
| `~/.ai-engineer-coach/rule-trust.json` | Rule approvals and rejections |
| `~/.ai-engineer-coach/settings.json` | Monthly token budget and local settings |
| `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png` | Share card export (or configured download directory) |
| `~/.config/opencode/skills/<skill-id>/` | Explicitly installed catalog skills (including supporting files) |
| `~/.config/opencode/agents/<agent>.md` | Explicitly installed catalog agents |
| `~/.config/opencode/AGENTS.md` | Explicitly installed catalog instructions |

Token Usage and Burndown are local estimates computed from session token records, not billing-grade statements. The monthly token budget is stored in `~/.ai-engineer-coach/settings.json`.

## Development

```sh
cd packages/opencode-plugin
npm install
npm test        # 14 test files, 96 tests
npm run typecheck  # Node server + native GUI
```

Package check:

```sh
npm pack --dry-run   # includes src/, gui/, LICENSE, NOTICE, THIRD_PARTY_NOTICES.md
```

Interactive Desktop click-through:

```sh
python3 scripts/qa/coach_clickthrough.py   # see docs/qa/interactive-click-through.md
```

PRD parity audit and gap specs are in `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`; native implementation design is in `docs/superpowers/specs/2026-12-20-native-gap-implementation-design.md`.

### Project layout

```text
packages/opencode-plugin/
├── src/
│   ├── index.ts          # OpenCode server plugin (RPC, tools, agent, commands)
│   ├── coach-service.ts  # TS analytics service over the core
│   ├── rpc.ts            # Typed RPC contract (ai-engineer-coach)
│   ├── tooling.ts        # coach_* tools, agent, slash commands
│   ├── llm.ts            # Explicit model helper + capability detection
│   ├── extensions.ts     # Quiz/resources/catalog/review/SDLC helpers
│   ├── share-card.ts     # Pure-TS PNG share card encoder
│   ├── trust-store.ts    # File-backed rule trust store
│   ├── core/             # Vendored analytics/rules/DSL + OpenCode parser
│   └── mcp/formatters.ts # Tool-friendly formatters
└── gui/                  # Native OpenCode Desktop GUI (13 pages)
fixtures/                 # Test fixtures (repository root)
prd/                      # Reverse-engineered product requirements
scripts/qa/               # Interactive Desktop GUI click-through script
docs/                     # Design docs, gap specs, and QA guides
```

### Architecture

The package exposes three OpenCode plugin parts:

- `.` (`src/index.ts`) — server part: syncs OpenCode sessions into the in-process `Analyzer`, registers the `ai-engineer-coach` RPC contract, tools, agent, and commands.
- `./rpc` (`src/rpc.ts`) — shared RPC contract between server and GUI.
- `./gui-experimental` (`gui/plugin.toml`) — native OpenCode Desktop window half with panels, windows, titlebar item, commands, filters, and all dashboard pages.

## Limitations

- AI generation, catalog install/download, and PNG export require the corresponding configured model or network access; failures are surfaced as UI errors and nothing retries in the background.
- Token Usage and Burndown are local estimates, not billing-grade figures.
- Automated click-through covers the detached dashboard window, pages/tabs, charts, rule flows, catalog discovery, Context Health review/drilldown, Learning, SDLC, Share PNG export, Sync, and clean OpenCode-only UI. The side-panel session path, workspace/range filter interaction, rule save/approve/reject clicks, catalog install, plugin approval dialog, and live chat tools are on the manual checklist in `docs/qa/interactive-click-through.md`.
- The remaining PRD parity gaps are tracked in the gap spec; the native implementation design describes the planned slices.

## License and attribution

MIT License. Portions adapted from Microsoft AI Engineer Coach under the MIT License — see `LICENSE`, `NOTICE`, and `THIRD_PARTY_NOTICES.md`.

This is an unofficial community project and is not affiliated with or endorsed by Microsoft.
