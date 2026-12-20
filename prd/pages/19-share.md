# 19. Share

> **Section:** Level Up → Share tab
> **Route key:** `level-up` (Level Up tab id `share`)
> **Source files:** `packages/opencode-plugin/gui/page-levelup.ts` (`shareTab`), `gui/app.ts` (`exportShareCard`, `copyText`), `gui/format.ts` (`buildShareSummary`, `dedupeLanguages`, `formatNum`), `gui/shell-controller.ts` (`fetchPage` case `level-up`), `gui/host.ts` (system/toast adapter), `src/coach-service.ts` (`getLevelUpData`, `exportShareCard`), `src/share-card.ts` (`ShareCardData`, `buildShareCardPng`, internal PNG encoder), `src/index.ts`, `src/rpc.ts`, `tests/gui-pages.test.mjs`, `tests/extensions.test.ts`.

## Overview

The Share tab displays a native text/stat card summarizing local OpenCode usage for the active global filter, a copyable Markdown-ish summary text block, and a **Copy summary** action plus a **Download PNG card** action. The PNG is generated server-side in pure TypeScript and saved by the server into a local folder (`~/Downloads` by default). The GUI itself never draws a canvas; the on-screen card is a `ui.frame` built from `statCard` components.

There are **no social share buttons, no clipboard image copy, no URL opening, no Export Summary button, no folder picker/dialog, and no current-streak calculation** in this tab. All data comes from the already-fetched `getLevelUpData` page payload; PNG export recomputes the filtered metrics through the `exportShareCard` RPC. No model or network calls occur.

### Level Up shell context (shared)

- Header "Level Up" / "Grow your agentic engineering practice"; pill tabs `levelup-tabs`: Learning, Achievements, Agentic SDLC, Share; `levelTab` persisted in host Preferences (`ai-engineer-coach.preferences.v1`), default `learning`.
- Page load fetches `getLevelUpData({filter})` plus SDLC calls (with empty-array catch fallbacks) via `shell-controller`; merged payload drives Share. Page-level loading `Loading Level Up`; page-level error view + **Retry** if `getLevelUpData` fails.
- Global filter: range (`7d`/`30d`/`90d`/`all`, default `30d`) + optional workspace; wire filter contains `fromDate` (unless `all`) and `workspaceId`.
- Level Up is not gated on `capabilities.llm`; Share works with LLM off.

## Layout and Regions

```
Level Up                                  [Learning] [Achievements] [Agentic SDLC] [Share]
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ ┌ Agentic Engineering Stats  [12d streak] ┐                                            │
│ │ Since 2026-12-01 · 2 active day(s)       │                                            │
│ │ [AI Lines of Code] [Sessions] [Flow Score]                                              │
│ │ [Requests] [Best Streak] [Active Days]   │                                            │
│ │ Top Languages  [ts] [TypeScript] [py]    │                                            │
│ └──────────────────────────────────────────┘                                            │
│ [Copy summary] [Download PNG card]                                                       │
│ shareMessage (success) / shareError (danger)                                             │
│ Summary Text                                                                             │
│ ┌ markdown code block: buildShareSummary text ┐                                          │
│ └──────────────────────────────────────────────┘                                         │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

`shareTab(ctx, d)` returns, in order:
1. Card `ui.frame` (`direction: col`, gap 10, pad 16, fill `surface-1`, border `border-weak`, radius 10, minW 320):
   - Title row: text **"Agentic Engineering Stats"** (18px semibold strong) and, only if `maxStreak >= 7`, warning badge **`${maxStreak}d streak`**.
   - Subtitle text: **`Since ${firstDay} · ${activeDays} active day(s)`** (12px weak).
   - Row of 6 `statCard`s.
   - Top Languages row: label "Top Languages" plus accent badges for `dedupeLanguages(byLanguage.labels, 5)`, or `"—"` when empty.
2. Action row: `share-copy-button` and `share-download-button`.
3. `levelUi.shareMessage` success line if present; `levelUi.shareError` danger line if present.
4. Section **"Summary Text"** with `ui.code({ content: summaryText, language: "markdown", wrap: true, maxLines: 12 })`.

No inputs exist on the tab; it reads the global filter and current Level Up payload.

## Controls and Fields

| Control | Key | Type | Default | Behavior |
|---|---|---|---|---|
| Copy summary | `share-copy-button` | Primary button, icon `copy` | Enabled; label **"Copy summary"**, or **"Copied summary"** once `uiState.copied["share-summary"]` is true | `onPress` calls `ctx.actions.copyText("share-summary", summaryText)`: `app.ts` ignores empty text, calls `options.system?.CopyText(text)` (OpenCode GUI `System` service), sets `copied[id] = true`, bumps revision. Flag is in-memory only and never reset by a timer; label stays "Copied summary" until app/window reload. No error handling/toast for clipboard failure. |
| Download PNG card | `share-download-button` | Outline button, icon `download` | Enabled; disabled + `loading` while `uiState.level.shareStatus === "loading"` | `onPress` calls `ctx.actions.exportShareCard()`: sets status `loading`, clears `shareError`/`shareMessage`, calls RPC `exportShareCard` with `{ filter: wire() }`. On `result.ok`: status `done`; `shareMessage = result.path ? "PNG card saved to ${result.path}" : "PNG card exported."`; host toast success **"PNG card saved"** with description `result.path ?? "Share card exported"`. On `result.ok === false`: status `error`; `shareError = result.error ?? "Export failed."`. On RPC rejection: status `error`; `shareError = error message`. |
| Share message / error | — | Text | — | `shareMessage` rendered `status-success` 11px wrapped; `shareError` rendered `status-danger` 11px wrapped. |
| Summary text | — | `ui.code` | — | Read-only block showing exact `summaryText`. |

`shareStatus`/`shareMessage`/`shareError` live in `uiState.level` memory (not host preferences); they persist across tab switches/filter changes until the next export starts or app reloads.

## Data Displayed

### Inputs from `getLevelUpData(filter)` payload

- `codeProduction.summary.totalAiLoc` → `totalAiLoc`
- `codeProduction.byLanguage.labels` → `topLanguages` via `dedupeLanguages(labels, 5)`
- `stats.totalSessions` → `sessions`
- `stats.totalRequests` → `requests`
- `workLifeBalance?.maxStreak ?? 0` → `maxStreak` (human-typed prompt streak; null WLB → 0)
- `flowState?.overallFlowScore` → `flowScore = Math.round(asFiniteNumber(...))`
- `dailyActivity.labels` / `dailyActivity.values` → `activeDays = values.filter(v => asFiniteNumber(v) > 0).length`; `firstDay = labels[0] ?? "Unknown"`

`dedupeLanguages(labels, 5)`: trims labels, drops empty and `unknown`/`text`/`plaintext`/`other` (case-insensitive); canonical alias map `py/python3/pyw/pyi/pyx→python`, `ts/tsx→typescript`, `js/jsx→javascript`, `rb→ruby`, `rs→rust`, `cs→csharp`, `cpp/cxx→cpp`, `sh/bash/zsh→shell`, `yml→yaml`, `golang→go`, `kt→kotlin`; preserves first-seen original casing; max 5. Order comes from `byLanguage.labels` (analyzer returns languages sorted by AI LoC descending, top 15).

### Card stat grid (6 `statCard`s, exact order)

| Card label | Value | Tone |
|---|---|---|
| AI Lines of Code | `formatNum(totalAiLoc)` | `status-success` |
| Sessions | `formatNum(sessions)` | default |
| Flow Score | `String(flowScore)` | `status-info` |
| Requests | `formatNum(requests)` | `status-info` |
| Best Streak | `${maxStreak}d` | `status-warning` |
| Active Days | `String(activeDays)` | default |

- Header streak badge appears only when `maxStreak >= 7` (`warning` variant), text `${maxStreak}d streak`; no color tiers.
- Active Days uses all-turn daily activity (`values > 0`); Best Streak/maxStreak uses human-typed WLB data.
- No Current Streak metric, no UTC streak walk, no active workspace, no anti-pattern count, no calendar activity, no daily quality data.

### Summary text (`buildShareSummary`)

Exact lines joined with `\n`:
```
AI Engineer Coach — Agentic Engineering Stats
AI Lines of Code: ${formatNum(aiLoc)}
Sessions: ${formatNum(sessions)}
Requests: ${formatNum(requests)}
Longest streak: ${asFiniteNumber(maxStreak)}d
Flow score: ${Math.round(asFiniteNumber(flowScore))}
Top languages: ${topLanguages.join(", ") || "—"}
```
`formatNum`: non-negative ≥1e9 → `X.XB`, ≥1e6 → `X.XM`, ≥1e3 → `X.XK`, else rounded integer; negative → rounded string; non-finite → `"0"`.

### PNG export backend (`CoachService.exportShareCard(filter)`)

- Handler `src/index.ts` validates input with `validateDateFilter(input)` (accepts `{filter}` or flat; invalid real calendar dates throw). `CoachService` method also validates.
- Recomputes from the analyzer (not from GUI payload): `getStats(f)`, `getCodeProduction(f)`, `getWorkLifeBalance(f)`, `getFlowState(f)`, `getDailyActivity(f)`.
- `topLanguages` for PNG: pairs `byLanguage.labels[i]` with `aiLoc[i] + userLoc[i]`, excludes labels `"unknown"` and `"text"`, sorts by combined total descending, slices **5**, maps labels (no alias deduplication). This can differ from the GUI card's `dedupeLanguages` result.
- Calls `buildShareCardPng({ aiLoc: summary.totalAiLoc, sessions: totalSessions, requests: totalRequests, maxStreak: wlb?.maxStreak ?? 0, flowScore: flow.overallFlowScore ?? 0, activeDays: daily.values.filter(v => v > 0).length, topLanguages })`.
- Output location: constructor option `downloadDir` if provided (tests inject temp dir); otherwise `path.join(home, "Downloads")` where `home = process.env.HOME || process.env.USERPROFILE || os.homedir()`. Default plugin setup constructs `new CoachService()` with no options, so production writes to `~/Downloads`.
- Filename: **`ai-engineer-coach-share-${new Date().toISOString().slice(0, 10)}.png`** (UTC date; one per day, existing file silently overwritten).
- Creates directory recursively, writes PNG synchronously with `fs.writeFileSync`; returns `{ ok: true, path, filename, bytes }`. On filesystem error returns `{ ok: false, error: message }` (no throw). No folder picker, confirmation, or "open folder" action.

### PNG card format (`src/share-card.ts`)

Pure TypeScript raster + PNG encoder; no canvas/DOM dependency:
- **Canvas:** 900 × 500 pixels RGBA; row filter 0; 8-bit RGBA PNG (color type 6) with IHDR/IDAT(zlib deflate level 9)/IEND and CRC32; no alpha blending (pixels written opaque).
- **Palette:** background RGB `[11,18,32]`; panel `[20,30,48]`; accent `[56,189,248]`; text `[240,246,252]`; muted `[148,163,184]`.
- **Layout:** fill entire background; accent strip `fillRect(0,0,900,10)`; panel `fillRect(40,54,820,406)`.
- **Bitmap font:** 3×5 glyph table for uppercase `A-Z`, `0-9`, and `. : - / % ( ) ! ? + ,` plus space. Text is uppercased; unknown characters (including `·`) fall back to the 5-row space glyph; glyph drawing advances `4 * scale` px. No lowercase, accents, or antialiasing.
- **Text (scale = pixel multiplier):**
  - `"AI Engineer Coach"` at (64, 84), scale 5, text color.
  - `"AGENTIC ENGINEERING STATS"` at (64, 134), scale 3, accent.
  - Seven rows from y = 184 step 40: label at x=64 scale 3 muted; value at x=460 scale 3 text:
    1. `AI LINES OF CODE` → `compact(aiLoc)`
    2. `SESSIONS` → `compact(sessions)`
    3. `REQUESTS` → `compact(requests)`
    4. `BEST STREAK` → `${Math.round(maxStreak)}D`
    5. `FLOW SCORE` → `String(Math.round(flowScore))`
    6. `ACTIVE DAYS` → `String(Math.round(activeDays))`
    7. `TOP LANGUAGES` → `(topLanguages.join(", ") || "NONE").slice(0, 35)`
  - `compact(n)`: non-finite → 0; clamp negative to 0; round; `>=1e9` → `X.XB`; `>=1e6` → `X.XM`; `>=1e3` → `X.XK`; else integer string.
  - Footer `"LOCAL-FIRST · OPENCODE"` at (64, 460), scale 2, muted (the `·` renders as a blank glyph).
- No wrapping or overflow protection beyond the 35-character language slice; rows are fixed position.

## Interactions

### Page load

- **Trigger:** select Level Up → Share of the active tab, change range/workspace, or refresh.
- **Behavior:** Share renders synchronously from the `getLevelUpData` payload already fetched by the shell. No extra RPC on render. Existing quiz/resource/share state is retained in memory.

### Copy summary

- Click **Copy summary** → `copyText("share-summary", summaryText)` → `options.system?.CopyText(text)` (host `System` service); `copied["share-summary"] = true`; button text becomes **"Copied summary"**. No toast, no timeout reset, no clipboard error handling.

### Download PNG card

1. GUI sets `shareStatus = "loading"`, clears previous message/error; button disables/labels loading.
2. Calls RPC `exportShareCard` with `{ filter: wire() }` where wire uses current controller range/workspace (`fromDate?`, `workspaceId?`).
3. Server writes PNG to `~/Downloads` (or configured `downloadDir`) and returns result; GUI sets success message/toast or error text as listed above; on thrown RPC error uses error message. No browser download, no anchor click, no canvas.

### Filter change

- Range/workspace change invalidates cached pages and refetches `getLevelUpData`; Share card values and summary text update. Existing export message/error remains until next export.

## API and Data Dependencies

| RPC / host service | Trigger | Input | Return | Notes |
|---|---|---|---|---|
| `getLevelUpData` → `CoachService.getLevelUpData(filter)` | Level Up page fetch | valid DateFilter nested/flat | stats, codeProduction, workLifeBalance, flowState, dailyActivity, etc. | Local analyzer bundle; antiPatterns/insights/workTypes/workflowOptimization included but unused by Share. |
| `exportShareCard` → `CoachService.exportShareCard(filter)` | Download PNG click | `{ filter: { fromDate?, workspaceId? } }` | `{ ok: true, path, filename, bytes }` or `{ ok: false, error }` | Validates filter; recomputes metrics; writes file synchronously; no network. |
| `getCapabilities` | Shell refresh | `{}` | `{ host: "opencode", llm }` | Not used by Share; no LLM gate. |
| Host `System.CopyText` | Copy summary | summary text | void | Wrapped by `createHostSystem`; no result/error path. |
| Host `Toast.Success` (via `options.system.Toast`) | Successful PNG export | title/description | void | `host.ts` uses OpenCode `Toast` service if available (`Success`), else falls back to `System.Toast`, else undefined. |

No `getSummaryExport` call exists in the GUI (see page 25); no social URL/openExternal call exists on Share.

## Business Rules and Edge Cases

- **Streak semantics:** card uses `workLifeBalance.maxStreak` only (human-typed, all-time within filter); no dependency on current day and no `bestStreak = max(maxStreak, currentStreak)` adjustment. Badge only at `maxStreak >= 7`, warning variant, no color tiers.
- **Sparse data:** all numeric fields coerce to 0; `firstDay` falls back `"Unknown"`; `Top Languages` shows `—`; summary text still generated; PNG still writes zeros/`NONE`. No empty-state page for Share.
- **`formatPct` not used here;** values use `formatNum`/rounded integers. `flowScore` rounded in GUI and PNG.
- **Filter validation:** invalid dates (e.g. `2026-02-30`) throw RPC error; GUI shows error message. Range `7d`/`30d`/`90d` sends local-date `fromDate` (days-1 offset); `all` sends none.
- **Same-day overwrite:** filename is UTC-date-stamped; repeated exports overwrite without confirmation. Directory creation happens before write. Failure returns `{ok:false,error}` rather than throwing, displayed in `shareError`.
- **Copy state:** no auto-reset timer; "Copied summary" persists in memory; `CopyText` failure not detected or surfaced.
- **No `openExternal`** on this tab; no external URLs in copy text/PNG.
- **Privacy:** all metrics local; copy text includes only aggregate stats and language names; PNG includes aggregate stats/language names and footer text; file written only to local Downloads/config dir when user clicks export; no network/model calls.
- **Accessibility:** buttons are native `ui.button`s with text labels; card is read-only text/stat cards (not an unlabelled canvas), summary text is selectable/code block; success/error messages are plain text without live-region metadata.

## Current Limitations / Deferred (Upstream-Only)

Not implemented in this OpenCode plugin; do not describe as current:
- On-screen 600×280 canvas card drawn with 2D context and 1200×560 backing store; gradient background/border/accent bar; conditional colored streak badge (≥7/30/100 tiers); specific card footer with repo URL + UTC date; browser `toDataURL` download anchor.
- "Copy image to clipboard" (`canvas.toBlob` + `ClipboardItem`/`navigator.clipboard.write`), LinkedIn image pre-copy, error/success toasts for copying, shared 2.5 s toast timers.
- Social share buttons/URLs for X, LinkedIn, Reddit, Hacker News via `openExternal`; HTTPS-only URL validation in GUI exists in `app.ts` (`openExternal`) but no Share button calls it.
- **Export Summary** button, folder picker dialog, writing `.md` + `.json`, success notification with "Open Folder", export toasts, and upstream top-level export command (only backend `getSummaryExport` RPC exists; see [25-summary-export.md](./25-summary-export.md)).
- Current-streak UTC algorithm over human calendar activity, `bestStreak = max(...)`, active workspace/anti-pattern fields, "Since" behavior beyond `dailyActivity.labels[0]`, Refresh button, feature flag `shareCard`/OFF badge, LLM navigation gate.
- PNG branding/language pills/current-streak variants beyond the pixel layout documented above.

## Recreation Checklist

1. Ensure Level Up shell fetches `getLevelUpData` with current wire filter; implement Share tab rendering in `page-levelup.ts` with title/badge, subtitle, 6 stat cards, Top Languages badges (`dedupeLanguages`, 5), Copy summary + Download PNG card row, message/error text, Summary Text code block.
2. Implement `buildShareSummary` exactly (7 lines) and `copyText` behavior: host `CopyText`, `uiState.copied` memory flag, label toggles to "Copied summary" without timer.
3. Implement `exportShareCard` GUI action: loading state, RPC `{filter: wire()}`, success message/toast, error handling; register `exportShareCard` RPC in `rpc.ts`/`index.ts` bound to `CoachService.exportShareCard`.
4. Implement `CoachService.exportShareCard`: recompute filtered metrics, filter/sort top 5 languages by ai+user LoC excluding unknown/text, build `ShareCardData`, write UTC-dated PNG to `downloadDir ?? $HOME/Downloads/ai-engineer-coach-share-YYYY-MM-DD.png`, return `{ok,path,filename,bytes}` or `{ok:false,error}`.
5. Implement `src/share-card.ts`: 900×500 raster, palette/layout/bitmap glyph font, seven rows with `compact` and 35-char language slice, footer; hand-written RGBA PNG encoder with CRC32 and zlib level 9.
6. Do not add social links, clipboard image copy, folder picker, Export Summary button, or canvas UI for this version.
7. Verify: `tests/gui-pages.test.mjs` (Share tab shows title, "Copy summary", "Download PNG card"; copy calls `CopyText` with text containing "AI Lines of Code"; export calls `exportShareCard` and shows `PNG card saved to /tmp/ai-engineer-coach-share-2026-12-20.png`); `tests/extensions.test.ts` (PNG has signature bytes `[137,80,78,71,13,10,26,10]` and length > 1000; file path set).
