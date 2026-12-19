# AI Engineer Coach for OpenCode Desktop

Local-first AI coding analytics and coaching for [OpenCode Desktop](https://opencode.ai). It reads
your local OpenCode session logs, runs the AI Engineer Coach analytics and editable rule engine,
and renders the reports in OpenCode's native plugin UI. Read-only, zero telemetry, all analysis local.

> **Unofficial community project.** Adapted from
> [microsoft/AI-Engineering-Coach](https://github.com/microsoft/AI-Engineering-Coach) (MIT). Not
> affiliated with or endorsed by Microsoft.

## Highlights

- **45 readiness rules** with editable markdown + DSL rule files, live testing, and a rule playground
- **13 native dashboard pages** across Observe, Measure, Improve, and Level Up
- **12 `coach_*` tools**, a `coach` agent, and `/coach-summary|improve|flow` slash commands
- **Single TypeScript plugin package** — backend, analytics core, and native frontend; no sidecar or
  native binary
- **OpenCode data support** — current V2 SQLite schema (`session_v2` / `session_message` /
  `session_part`), older SQLite schema, and legacy JSON storage
- **Local and private** — read-only session access, no telemetry, no background network calls

## Features

| Area | Pages |
|---|---|
| **Observe** | Dashboard (practice scores, trends, activity, breakdowns, suggestions), Timeline (autonomy, waits, session families), Coding Moments |
| **Measure** | Output (AI vs user code volume by language/workspace/model), Patterns (work-hours heatmap, calendar, project overview), Curiosity (inquiry balance, investigation sources, languages, sequences) |
| **Improve** | Anti-Patterns (practice scores, findings, suggestions, examples), Rules (browse, view/edit source, live test, save, NL draft), Rule Playground, Data Explorer, Skill Finder opportunities, Context Health (Context Quality, Context Management, Prompt Cache, Token Types) |
| **Level Up** | Learning (local focus tips), Achievements, Agentic SDLC, Share (summary copy) |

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
before leaving the local process; `credits` returns a fixed notice while token reporting is disabled.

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
npm test        # 11 test files, 78 tests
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

All data stays local. Session files are opened read-only. Rule saves write only to
`~/.ai-engineer-coach/rules/` after validation.

## Known limitations

- AI generation flows for Learning quizzes/resources, Skill Finder community catalog matching/install,
  LLM rule drafting/explain, and Context Health instruction review are not wired yet; the plugin
  detects model availability and uses local/heuristic paths where available.
- Share page copies the text summary; PNG card export/download is not implemented.
- Personal/project rule layers load in the analytics core but the OpenCode host approval/trust flow
  is not wired yet (built-in rules are always loaded).
- Rule coverage heatmap, threshold sliders, Context Health session drilldowns, and SDLC MCP/repo
  scans are not implemented.
- Automated GUI click-through covers the detached dashboard window, all pages/tabs, rule test,
  playground/explorer field hiding, Sync, and harness-free UI. The side-panel session path,
  workspace/range filter interaction, rule save, approval dialog, and live chat tools remain on the
  manual checklist in `docs/qa/interactive-click-through.md`.

## Privacy, license, and attribution

- Read-only local analysis; no telemetry; no network calls from the GUI.
- MIT License. Portions adapted from Microsoft AI Engineer Coach (MIT) — see `LICENSE`, `NOTICE`,
  and `THIRD_PARTY_NOTICES.md`.
- This is an unofficial community project and is not affiliated with or endorsed by Microsoft.
