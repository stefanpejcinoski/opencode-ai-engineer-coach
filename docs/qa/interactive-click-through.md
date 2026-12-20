# Interactive GUI click-through

Automated and manual click-through for the native AI Engineer Coach GUI in OpenCode Desktop.

## Automated click-through

The script launches OpenCode Desktop against the running local server in a **non-activating
background window**, drives it through Rune's JSON-RPC inspect socket (`--inspect-socket`), clicks
through every page and sub-tab, verifies the harness-free surface, captures PNG snapshots, and
writes a JSON report.

Prerequisites:

- OpenCode Desktop / the local background service is running (`~/.local/state/opencode/service.json`
  exists and is current).
- Python 3 (standard library only; no packages to install).
- Linux desktop session (uses Rune inspect-socket + snapshots).

Run from the repository root:

```bash
python3 scripts/qa/coach_clickthrough.py
```

Options:

```bash
python3 scripts/qa/coach_clickthrough.py \
  --out /tmp/opencode/coach-qa \
  --size 1400x900 \
  --app /usr/bin/opencode
# --no-snapshots   skip PNG captures
# --keep-home      keep the temporary isolated XDG home for debugging
```

Artifacts go to `--out` (default `/tmp/opencode/coach-qa`):

- `report.json` — pass/fail, checks, snapshots, window keys
- `app.log` — Desktop process output for that run
- `01-dashboard.png` … `14-level-*.png` — snapshots of pages and tabs

### How it works

- Copies the current `service.json` discovery files into a temporary isolated `XDG_CONFIG_HOME` /
  `XDG_STATE_HOME` / `XDG_DATA_HOME` so the test instance does not collide with or alter the
  already-running Desktop instance.
- Launches the Desktop binary with `--plugin-dir packages/opencode-plugin --inspect-background
  --inspect-socket ... --size 1400x900`. `--plugin-dir` loads the plugin for that one launch without
  an approval prompt; `--inspect-background` keeps the window non-activating.
- Finds the `AI Engineer Coach` titlebar button (`plugin-titlebar-ai-engineer-coach.coach`), clicks
  it, and locates the opened Coach window.
- Drives pages via nav keys (`nav-dashboard`, `nav-timeline`, …), checks page content, checks
  Context Health and Level Up tabs, expands the Playground field reference, selects and tests the
  `lazy-prompting` rule (read-only, no save), and clicks Sync.
- Asserts no `Harness` / `Harnesses` labels, headers, tabs, or `filter-harness` controls appear and
  that `harness` is not listed as a Data Explorer/Playground field.

### Headless caveat

Rune's virtual headless mode (`--snap`, `--script`, `--realtime` without a real window) starts the
app with its built-in fixture scene and does not attach the local server; the plugin then renders
its remote-only notice because `Server.IsLocal()` is false. The click-through therefore runs the
real Desktop window in the background with the inspect socket instead. `opencode --snap <png>
--tree <json> --plugin-dir packages/opencode-plugin` is still useful for quick static tree/pixel
inspection of the shell, but not for plugin data pages.

### What the automated pass covers

- Plugin titlebar entry and detached dashboard window opening from the titlebar
- Dashboard real-data load, Timeline, Coding Moments, Output, Patterns, Curiosity, Anti-Patterns
- Rules list, rule detail view, live Test Rule (example: `Flagged 5 / 74 · 7%`)
- Rule Playground field reference (39 fields, no `harness` field)
- Data Explorer (no `harness` field; selects a field and checks the capped field tables
  clip/scroll without overlapping Distribution)
- Skill Finder
- Context Health tabs: Context Quality, Context Management, Prompt Cache, Token Types
- Level Up tabs: Learning, Achievements, Agentic SDLC, Share
- Sync completion
- Harness and Copilot wording absence across all visited pages

### Not covered automatically (do these manually)

- Side-panel path when a real session is routed (opening Coach inside a session tab instead of the
  detached window)
- Workspace and date-range filter selection behavior
- Save Rule (writes to the personal rules directory; intentionally not triggered by the test)
- Plugin approval/re-approval dialog in **Settings → Extensions → Plugins**
- Chat surface: `coach` agent, slash commands (`/coach-summary`, `/coach-improve`, `/coach-flow`),
  and the 12 `coach_*` tools in a live session

## Manual click-through checklist

1. Confirm the plugin in **Settings → Extensions → Plugins** is enabled and approved (re-approve if
   the plugin file hash changed).
2. With no session open, click **Coach** in the titlebar; confirm the detached dashboard window
   opens.
3. Open a session tab, click **Coach** again; confirm the Coach tab opens in the session side panel.
4. Command palette: **AI Engineer Coach: Open dashboard** / **Open dashboard window**; slash
   `/coach` in the composer.
5. Dashboard: stats and practice scores load, **Sync** refreshes, workspace/range filters work, no
   harness selector or harness breakdown.
6. Visit all 13 pages: Dashboard, Timeline, Coding Moments, Output, Patterns, Curiosity,
   Anti-Patterns, Rules, Rule Playground, Data Explorer, Skill Finder, Context Health, Level Up.
7. Rules: select a rule, edit, **Test Rule**, **Generate from description**, **Save Rule**.
8. Playground / Data Explorer: verify `harness` is not in the field list.
9. Context Health: switch Context Quality / Context Management / Prompt Cache / Token Types; verify
   no harness tables/columns.
10. Level Up: switch Learning / Achievements / Agentic SDLC / Share; verify no harness text.
11. Chat: run `/coach-summary` and `/coach-flow`; verify 12 `coach_*` tools are available and
    `coach_harnessComparison` is gone.
12. Check `~/.local/share/opencode/log/opencode.log` for plugin errors.

## Raw Rune tooling (debugging)

```bash
# Inspect a running real window in the background
opencode --plugin-dir packages/opencode-plugin --inspect-background \
  --inspect-socket /tmp/opencode/coach.sock

# Static offscreen snapshot + accessibility tree (shell/fixture mode)
opencode --plugin-dir packages/opencode-plugin \
  --snap /tmp/opencode/coach.png --tree /tmp/opencode/coach-tree.json \
  --size 1400x900 --at 2

# List available scenes/windows
opencode --list-scenes
opencode --list-windows
```
