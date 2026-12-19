# AI Engineer Coach for OpenCode Desktop

Local-first AI coding analytics and coaching plugin for OpenCode Desktop, with the full AI Engineer
Coach analytics/rules engine vendored under `packages/opencode-plugin/src/core` (MIT, adapted from
`microsoft/AI-Engineering-Coach`).

- Plugin package and usage: [`packages/opencode-plugin/README.md`](packages/opencode-plugin/README.md)
- Reverse-engineered product requirements: [`prd/README.md`](prd/README.md)
- Design and plan: [`docs/superpowers/specs/`](docs/superpowers/specs/),
  [`docs/superpowers/plans/`](docs/superpowers/plans/)

## Quick start

```bash
cd packages/opencode-plugin
npm install
npm test
npm run typecheck
```

Add the absolute plugin folder to `plugins` in `~/.config/opencode/opencode.json(c)` and approve it
in OpenCode Desktop **Settings → Extensions → Plugins**.

## Repository layout

- `packages/opencode-plugin/` — the complete OpenCode plugin package: server plugin (Coach service,
  RPC contract, tools/agent/commands), TypeScript analytics core + rule engine (`src/core/`), and
  native OpenCode Desktop GUI (`gui/`). No sidecar process or Rust toolchain is required.
- `fixtures/`, `tools/` — test fixtures and the fixture generator used by the plugin tests.
- `prd/`, `docs/` — PRD set, design doc, and historical plan.
