# AI Engineer Coach — OpenCode Desktop plugin

> Unofficial community project, adapted from [microsoft/AI-Engineering-Coach](https://github.com/microsoft/AI-Engineering-Coach) (MIT). Not affiliated with or endorsed by Microsoft.

A local-first coaching dashboard for AI coding sessions, built for OpenCode Desktop. It reads your
local OpenCode session data, runs the AI Engineer Coach analytics and editable rule engine, and
renders the reports with OpenCode's native plugin UI. Nothing leaves your machine.

## What is included

- **Server plugin** (`src/index.ts`): runs the vendored AI Engineer Coach TypeScript core in-process
  and registers the `ai-engineer-coach` RPC contract (`src/rpc.ts`) for the GUI and tools.
- **Native GUI** (`gui/plugin.toml`, contract `1.22`): a session side-panel tab and a detached
  dashboard window, opened from the `Coach` titlebar item, the command palette
  (**AI Engineer Coach: Open dashboard** / **Open dashboard window**), or `/coach`.
- **Pages**: Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns,
  Rules (list, source editor, live test, save, NL draft), Rule Playground, Data Explorer,
  Skill Finder opportunities, Context Health (Context Quality, Context Management, Prompt Cache,
  Token Types), and Level Up (Learning, Achievements, Agentic SDLC, Share).
- **Coaching agent surface**: 12 `coach_*` tools (summary, activity, credits, codeProduction, flow,
  patterns, insights, wellbeing, workflows, sessions, contextHealth, timeline), a `coach` agent, and
  `/coach-summary`, `/coach-improve`, `/coach-flow` commands.
- **OpenCode-only surface**: no harness selector, harness comparison, or per-harness breakdowns. The
  analytics core still tags sessions as `harness: "OpenCode"` internally for rule semantics.
- **Exports**: summary Markdown/JSON via the `getSummaryExport` RPC and the Share page copy action.
- **Data sources**: OpenCode SQLite databases (both the current `session_v2` / `session_message` /
  `session_part` schema and the older `session` / `message` / `part` schema) plus legacy JSON
  storage under `~/.local/share/opencode/storage` (and the Windows/macOS equivalents).

## Prerequisites

- Node.js ≥ 22 and npm (for development/tests).
- OpenCode Desktop with GUI plugin support (contract `1.22`).

The whole backend and frontend ship as one TypeScript OpenCode plugin package; there is no Rust
sidecar, native binary, or extra build step.

## Build and test

```bash
cd packages/opencode-plugin
npm install
npm test
npm run typecheck
```

## Install / load in OpenCode Desktop

Install from GitHub:

```bash
opencode plugin add 'github:stefanpejcinoski/opencode-ai-engineer-coach#main::path:packages/opencode-plugin'
```

Or add the plugin folder to `plugins` in `~/.config/opencode/opencode.json(c)` (or a project's
`opencode.json(c)`):

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-ai-engineer-coach/packages/opencode-plugin"]
}
```

Or after publishing to npm: `opencode plugin add opencode-plugin-ai-engineer-coach`.

Approve the plugin in **Settings → Extensions → Plugins** (capabilities `server-rpc`, `windows`).
Open **Coach** from the titlebar, the command palette, or `/coach`. Use **Sync** in the dashboard to
re-read OpenCode logs after new sessions.

### Verification notes

- `npm test`: 11 test files, 78 tests (server RPC/core, tools/LLM capability detection, GUI
  controllers/pages with mocked host).
- `npm run typecheck`: both the Node server project and the GUI project (shipped
  `@opencode/plugin/gui-experimental/tsconfig.json`) pass.
- Live OpenCode server RPC verified against the local OpenCode V2 database (session/request counts,
  dashboard bundles, anti-patterns, context health, summary export) and the 12 Coach tools appeared
  in the session tool catalog.
- Interactive GUI click-through is scripted with `python3 scripts/qa/coach_clickthrough.py`
  (drives the real Desktop window through Rune's inspect socket, checks all pages/tabs and
  harness-free UI, saves snapshots + report). See
  [`docs/qa/interactive-click-through.md`](../../docs/qa/interactive-click-through.md) for the
  automated run and the manual checklist (side-panel path, filters, rule save, chat tools).

## Privacy and safety

- Read-only access to OpenCode session data; no telemetry or background network calls.
- All analysis and rule evaluation runs locally.
- Rule saves write only into `~/.ai-engineer-coach/rules/` after parse validation; project/personal
  rule trust is not yet wired into the OpenCode host (only built-in rules load by default).
- LLM capability is detected from OpenCode's configured model; explicit generation features
  (Learning Center quizzes/resources, Skill Finder catalog matching/install, Share PNG export,
  rule coverage heatmap, Context Health session drilldowns, SDLC MCP/repo scans) are not yet
  implemented and show available data or notices rather than calling out to the network.

## Attribution

The analytics core, built-in rules/metrics, formatters, and summary export are adapted from
[Microsoft AI Engineer Coach](https://github.com/microsoft/AI-Engineering-Coach) under the MIT
License. See the repository `LICENSE` and `THIRD_PARTY_NOTICES.md`.
