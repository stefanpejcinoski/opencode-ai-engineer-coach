# AI Engineer Coach — OpenCode Desktop plugin

Local-first AI coding analytics, coaching, and an editable rule engine for [OpenCode Desktop](https://opencode.ai). Reads local OpenCode session data, runs the Coach analytics core in-process, and renders native reports, practice scores, rules, and recommendations. Read-only, zero telemetry, all analysis local.

> [!NOTE]
> Unofficial community project adapted from [microsoft/AI-Engineering-Coach](https://github.com/microsoft/AI-Engineering-Coach) (MIT). Not affiliated with or endorsed by Microsoft.

## Screenshots

Screenshots use temporary seeded demo data, not real session data.

| Dashboard | Output — Token Usage |
| --- | --- |
| ![Dashboard](../../docs/screenshots/dashboard.png) | ![Output — Token Usage](../../docs/screenshots/output-token-usage.png) |

| Output — Burndown | Patterns |
| --- | --- |
| ![Output — Burndown](../../docs/screenshots/output-burndown.png) | ![Patterns](../../docs/screenshots/patterns.png) |

| Skill Finder | Rules and trust |
| --- | --- |
| ![Skill Finder](../../docs/screenshots/skill-finder.png) | ![Rules and trust](../../docs/screenshots/rules.png) |

### Agentic SDLC

![Agentic SDLC](../../docs/screenshots/agentic-sdlc.png)

## Features

- **Native OpenCode Desktop UI** (`gui/plugin.toml`, contract `1.22`): session side-panel tab, detached dashboard window, `Coach` titlebar item, command palette entries, and `/coach`.
- **13 pages**: Dashboard, Timeline, Coding Moments, Output (Code Output + Token Usage + monthly Token Burndown), Patterns, Curiosity, Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health (four tabs), and Level Up (Learning, Achievements, Agentic SDLC, Share).
- **45 readiness rules** with markdown + DSL source editing, live testing, NL drafting/explain, threshold sliders, coverage heatmap, and explicit rule trust approvals.
- **On-demand AI**: Learning quizzes/resources, Skill Finder community catalog discover/install, rule drafting/explain, and Context Health instruction review with OpenCode's configured model.
- **Coaching surface**: 12 `coach_*` tools (`summary`, `activity`, `credits`, `codeProduction`, `flow`, `patterns`, `insights`, `wellbeing`, `workflows`, `sessions`, `contextHealth`, `timeline`), a `coach` agent, and `/coach-summary`, `/coach-improve`, `/coach-flow`.
- **Exports**: Markdown/JSON summary RPC, Share page copy action, and a PNG share card written to `~/Downloads`.
- **OpenCode-only surface**: no multi-assistant selector or per-assistant breakdowns; the analytics core keeps its internal OpenCode tagging for rule and DSL semantics.
- **Data sources**: OpenCode SQLite databases (current `session_v2` / `session_message` / `session_part` schema and older `session` / `message` / `part` schema) plus legacy JSON storage under `~/.local/share/opencode/storage` (and Windows/macOS equivalents).

## Requirements

- Node.js ≥ 22
- OpenCode Desktop with native GUI plugin support (`@opencode/plugin` contract `1.22`)
- No build step or sidecar: OpenCode loads the TypeScript server and GUI parts directly

## Install

Install from GitHub:

```sh
opencode plugin add 'github:stefanpejcinoski/opencode-ai-engineer-coach#main::path:packages/opencode-plugin'
```

Or add the plugin folder to `plugins` in `~/.config/opencode/opencode.json(c)` (or a project's `opencode.json(c)`):

```jsonc
{
  "plugins": ["/absolute/path/to/opencode-ai-engineer-coach/packages/opencode-plugin"]
}
```

Approve the plugin in **Settings → Extensions → Plugins** (capabilities `server-rpc`, `windows`). Once published, install with `opencode plugin add opencode-plugin-ai-engineer-coach`.

## Usage

Open **Coach** from the titlebar, the command palette (**AI Engineer Coach: Open dashboard** / **Open dashboard window**), or `/coach`. With a session open it opens in the session side panel; otherwise it opens the detached dashboard window. Use **Sync** to re-read OpenCode logs after new sessions. Reload the plugin in **Settings → Extensions → Plugins** (or restart Desktop) after updating the source.

## Privacy and data

- Read-only access to OpenCode session data; no telemetry and no background network calls.
- All analysis and rule evaluation runs locally.
- Network/model access happens only on explicit actions:
  - Learning quiz/resources, rule drafting/explain, and Context Health review use OpenCode's configured model.
  - Skill Finder catalog discover/install fetches the public community catalog and installs OpenCode-discoverable items under `~/.config/opencode/` (`skills/<skill-id>/` with supporting files, `agents/<agent>.md`, or an instruction block in `AGENTS.md`) with path and size validation.
- Rule saves write only to `~/.ai-engineer-coach/rules/` after parse validation. New personal/project rules load only after explicit approval in the Rules trust panel; approvals and rejections live in `~/.ai-engineer-coach/rule-trust.json`.
- Share PNG export writes `~/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png`.
- Token Usage and Burndown are local estimates, not billing-grade figures. The monthly token budget is stored in `~/.ai-engineer-coach/settings.json`.

## Development

```sh
npm install
npm test          # 14 test files, 96 tests
npm run typecheck # Node server + native GUI
```

From the repository root, run the real Desktop click-through:

```sh
python3 scripts/qa/coach_clickthrough.py
```

See [`docs/qa/interactive-click-through.md`](../../docs/qa/interactive-click-through.md) for the automated run and manual checklist, and [`docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`](../../docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md) for PRD parity status.

## Limitations

- Model, catalog, and export actions require the corresponding configured model or network access; failures are shown as UI errors and nothing retries in the background.
- The side-panel session path, workspace/range filters, rule trust click flows, catalog install, plugin approval dialog, and live chat tools remain on the manual QA checklist.
- Remaining PRD parity gaps are tracked in the gap spec linked above.

## License and attribution

The analytics core, built-in rules/metrics, formatters, and summary export are adapted from [Microsoft AI Engineer Coach](https://github.com/microsoft/AI-Engineering-Coach) under the MIT License. See the repository `LICENSE`, `NOTICE`, and `THIRD_PARTY_NOTICES.md`.
