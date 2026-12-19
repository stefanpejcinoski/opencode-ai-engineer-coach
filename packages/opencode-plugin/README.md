# AI Engineer Coach — OpenCode Desktop plugin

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
- **Coaching agent surface**: 13 `coach_*` tools (summary, activity, credits, codeProduction, flow,
  patterns, insights, wellbeing, workflows, harnessComparison, sessions, contextHealth, timeline),
  a `coach` agent, and `/coach-summary`, `/coach-improve`, `/coach-compare`, `/coach-flow` commands.
- **Exports**: summary Markdown/JSON via the `getSummaryExport` RPC and the Share page copy action.
- **Data sources**: OpenCode SQLite databases (both the current `session_v2` / `session_message` /
  `session_part` schema and the older `session` / `message` / `part` schema) plus legacy JSON
  storage under `~/.local/share/opencode/storage` (and the Windows/macOS equivalents).

## Prerequisites

- Node.js ≥ 22 and npm (for development/tests).
- OpenCode Desktop with GUI plugin support (contract `1.22`).
- The Rust toolchain is only needed for the experimental `crates/` sidecar code kept in this
  repository; the installed OpenCode plugin runs entirely from TypeScript.

## Build and test

```bash
cd packages/opencode-plugin
npm install
npm test
npm run typecheck
```

The separately maintained Rust sidecar experiment still builds with `npm run build:sidecar` /
`npm run smoke` from the repository root using Cargo, but it is not used by the OpenCode plugin.

## Install / load in OpenCode Desktop

Add the plugin folder to `plugins` in `~/.config/opencode/opencode.json(c)` (or a project's
`opencode.json(c)`), or use `opencode plugin add` with a published package:

```jsonc
{
  "plugins": ["/absolute/path/to/packages/opencode-plugin"]
}
```

Approve the plugin in **Settings → Extensions → Plugins** (capabilities `server-rpc`, `windows`).
Open **Coach** from the titlebar, the command palette, or `/coach`. Use **Sync** in the dashboard to
re-read OpenCode logs after new sessions.

This machine is set up with the global config entry:

`/home/stefan/Documents/Projects/ai-eng-coach-opencode/packages/opencode-plugin`

### Verification notes

- `npm test`: 13 test files, 94 tests (server RPC/core, tools/LLM capability detection, GUI
  controllers/pages with mocked host).
- `npm run typecheck`: both the Node server project and the GUI project (shipped
  `@opencode/plugin/gui-experimental/tsconfig.json`) pass.
- Live OpenCode server RPC verified against the local OpenCode V2 database (session/request counts,
  dashboard bundles, anti-patterns, context health, summary export) and the 13 Coach tools appeared
  in the session tool catalog.
- The native GUI host rendering (panel/window lifecycle, click-through flows in the real Desktop
  window) is covered by mocked tests and static typechecking; interactive Desktop click-through
  verification has not been performed in this headless environment.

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
