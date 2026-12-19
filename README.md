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

- `packages/opencode-plugin/` — server plugin (Coach service, RPC contract, tools/agent/commands),
  built-in rule engine (`src/core/`), and native OpenCode Desktop GUI (`gui/`).
- `crates/`, `tools/`, `fixtures/` — earlier Rust sidecar/parser foundation and its golden fixtures
  (still tested, not used by the current TypeScript server plugin).
- `prd/`, `docs/` — PRD set, design doc, and implementation plan.
