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
# --allow-llm-errors  accept a clean error state for LLM-backed actions (seeded/offline runs)
```

Artifacts go to `--out` (default `/tmp/opencode/coach-qa`):

- `report.json` — pass/fail, checks, snapshots, window keys
- `app.log` — Desktop process output for that run
- `01-dashboard.png` … `14-level-*.png` — snapshots of pages and tabs (including catalog
  results, context review, learning results, and share export confirmation)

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
  `lazy-prompting` rule (read-only, no save), clicks Explain Rule, checks threshold sliders, trust
  panel, and coverage heatmap, and clicks Sync.
- Exercises explicit on-demand flows and verifies real outcomes: clicking a Dashboard workflow
  suggestion opens Skill Finder with matching installable catalog items, Skill Finder community
  catalog discovery must return installable matches (or a named fetch failure), Context Health
  review must render a `review-*` workspace review card, Learning must render quiz and resource
  cards, Share must export a valid PNG file (PNG signature + non-trivial size), SDLC must render
  MCP and repo scan sections, and Context Management must open a workspace Session Drilldown.
- Asserts no `Harness` / `Harnesses` labels, headers, tabs, or `filter-harness` controls appear,
  no Copilot wording appears, and `harness` is not listed as a Data Explorer/Playground field.

### Headless caveat

Rune's virtual headless mode (`--snap`, `--script`, `--realtime` without a real window) starts the
app with its built-in fixture scene and does not attach the local server; the plugin then renders
its remote-only notice because `Server.IsLocal()` is false. The click-through therefore runs the
real Desktop window in the background with the inspect socket instead. `opencode --snap <png>
--tree <json> --plugin-dir packages/opencode-plugin` is still useful for quick static tree/pixel
inspection of the shell, but not for plugin data pages.

### What the automated pass covers

- Plugin titlebar entry and detached dashboard window opening from the titlebar
- Dashboard real-data load and clickable workflow suggestion → Skill Finder catalog matches,
  Timeline, Coding Moments, Output (Code Output, Token Usage with totals/chart/models/top
  requests, and Burndown with chart/budget input/projection), Patterns, Curiosity, Anti-Patterns
- Rules list, rule detail view, live Test Rule (example: `Flagged 5 / 74 · 7%`)
- Rule Explain result, threshold sliders, Local Rules & Trust panel, Rule Coverage Heatmap
- Rule Playground field reference (39 fields, no `harness` field)
- Data Explorer (no `harness` field; selects a field and checks the capped field tables
  clip/scroll without overlapping Distribution)
- Skill Finder community catalog discovery (installable matches rendered)
- Context Health tabs (Context Quality, Context Management, Prompt Cache, Token Types), AI
  instruction review render, and workspace Session Drilldown
- Level Up tabs (Learning, Achievements, Agentic SDLC, Share), quiz/resource results, SDLC MCP +
  repository scan sections, and valid PNG share card export
- Sync completion
- Harness and Copilot wording absence across all visited pages

### Not covered automatically (do these manually)

- Side-panel path when a real session is routed (opening Coach inside a session tab instead of the
  detached window)
- Workspace and date-range filter selection behavior
- Save Rule (writes to the personal rules directory; intentionally not triggered by the test)
- Rule Approve/Reject and catalog Install clicks (they write to the local home; covered by unit
  tests with temporary homes instead of the live Desktop run)
- Threshold slider drag persistence and saving a token budget (rendered and unit-tested; budget
  save writes `~/.ai-engineer-coach/settings.json`)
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
7. Rules: select a rule, edit, **Test Rule**, **Generate from description**, **Explain Rule**,
   move a threshold slider, **Save Rule**; verify the saved rule appears under Local Rules & Trust
   pending approval, then **Approve** it and confirm it loads; check Rule Coverage Heatmap.
8. Skill Finder: **Find matching catalog items**, then **Install** one and verify the file lands
   under `~/.config/opencode/{skills,agents,instructions}`.
9. Playground / Data Explorer: verify `harness` is not in the field list.
10. Context Health: switch Context Quality / Context Management / Prompt Cache / Token Types; press
    **Review Context Files** and confirm workspace grades/findings; click a Context Management
    workspace row and confirm Session Drilldown; verify no harness tables/columns.
11. Level Up: switch Learning / Achievements / Agentic SDLC / Share; generate quiz + resources,
    verify MCP/repository scan tables, download PNG card and open the file; verify no harness text.
12. Chat: run `/coach-summary` and `/coach-flow`; verify 12 `coach_*` tools are available and
    `coach_harnessComparison` is gone.
13. Check `~/.local/share/opencode/log/opencode.log` for plugin errors.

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
