# AI Engineer Coach — OpenCode plugin (foundation thin slice)

OpenCode Desktop plugin that shows a local coaching dashboard for OpenCode sessions. The TypeScript
package has three parts:

- `.` (`src/index.ts`): server plugin with id `ai-engineer-coach` that spawns the Rust sidecar and
  registers the `ai-engineer-coach` RPC contract (`sync`, `getStats`, `getWorkspaces`, `getHarnesses`).
- `./rpc` (`src/rpc.ts`): portable RPC contract shared with the GUI half.
- `./gui-experimental` (`gui/plugin.toml`): native GUI panel/window/commands, contract `1.22`,
  capabilities `["server-rpc", "windows"]`.

## Prerequisites

- Rust stable (`rustc`, `cargo`)
- Node.js ≥ 22 and npm

## Build and test

```bash
cd packages/opencode-plugin
npm install
npm run build:sidecar   # cargo build --release -p coach-sidecar, copies binary to bin/
npm test
npm run smoke           # runs the sidecar against fixtures/golden/thin-slice.json
npm run typecheck
```

`bin/` is gitignored; each checkout must run `npm run build:sidecar` before loading the plugin or
running smoke. Set `AICOACH_SIDECAR_BIN=/path/to/coach-sidecar` to override the bundled binary during
development.

## Dev load in OpenCode Desktop

From the repository root:

```bash
opencode-desktop --plugin-dir packages/opencode-plugin --plugin-hot
opencode-desktop --plugin-index   # or the build's documented equivalent
```

The plugin `ai-engineer-coach` must be approved to load with capabilities `server-rpc` and `windows`
(no filesystem/network/embeds access is requested beyond the server half spawning the sidecar). On
load, a `Coach` titlebar item appears, the palette commands `AI Engineer Coach: Open dashboard` and
`AI Engineer Coach: Open dashboard window` are registered, and `/coach` opens the dashboard. Stopping
or disabling the plugin removes all GUI contributions and the server disposes the sidecar process.

### Manual verification record

**Blocked — OpenCode Desktop is not installed in this environment.** `which opencode-desktop` returns
nothing; only the `/usr/bin/opencode` CLI (`opencode-rune 2.6.4`) is present, which does not provide
the Desktop plugin host or `--plugin-dir`/`--plugin-index`. The exact command still to run on a machine
with an OpenCode Desktop build that supports GUI plugins:

```bash
opencode-desktop --plugin-dir packages/opencode-plugin --plugin-hot
```

Blocked checks: plugin approval and capability display (`server-rpc`, `windows`), `Coach` titlebar
item, palette commands and `/coach`, side-panel tab with a routed session vs detached window without
one, live dashboard data with fixture/real OpenCode data, and removal of contributions on
stop/disable. Desktop verification has **not** been performed.

## Thin-slice scope and limitations

- Read-only parsing of OpenCode SQLite and legacy storage sources only.
- Dashboard shows session/request/workspace totals plus workspace rows and harness list; tool/edit/
  image extraction, prompt timelines, filters, caching, and coaching rules are deferred.
- `toolsUsed`, `editedFiles`, and `referencedFiles` are always empty in this slice.
- Sidecar logs go to stderr; stdout carries JSON-RPC only.

## Privacy

All data stays local. The plugin reads OpenCode's local data stores and never writes to session data,
and it has no telemetry or network calls.
