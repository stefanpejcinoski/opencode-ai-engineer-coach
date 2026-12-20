# 03. Coding Moments

> **Section:** Observe
> **Route key:** `moments` (sidebar label "Coding Moments"; native OpenCode Desktop GUI page)
> **Source files:** `packages/opencode-plugin/gui/page-moments.ts`, `gui/app.ts`, `gui/app-model.ts`, `gui/shell-controller.ts`, `gui/format.ts`, `gui/components.ts`, `gui/page-utils.ts`, `gui/data-types.ts`, `src/rpc.ts`, `src/index.ts`, `src/coach-service.ts`, `src/core/analyzer-images.ts`, `src/core/analyzer.ts`
> **Host availability:** Local OpenCode Desktop only. Non-local sessions render the static remote notice (page 20).

## Overview
Coding Moments reports image-attachment activity from local OpenCode sessions for the global Workspace + Date Range filter. It renders:
- a header with total image/session counts and date range,
- six summary stat cards,
- a Gallery section showing up to 24 image previews when the payload supplies an image source (otherwise a notice that previews are not embedded),
- a Stories table (sessions with 2+ image moments),
- a Moments table (every image-bearing request),
- a Quality Flags list when the analyzer detected any.

The current page is a read-only table/card report. There is no local time-range bar, workspace filter pills, story reels/player, lazy loading, infinite scroll, pagination, keyboard card navigation, or image-extraction RPC (`getSessionImages` is not registered in the current RPC contract). The analytics core computes `journeys` and `summary.dailyImages`, but the page does not render them.

## Route and Entry
- Sidebar entry: group `Observe`, label `Coding Moments`, icon `photo` (`PAGE_DESCRIPTORS` in `gui/app-model.ts`).
- Loaded by `shell-controller.ts` `fetchPage("moments", filter, now)` → `rpc("getImageGallery", { filter: buildWireFilter(filter, nowMs) })`.
- Uses global filter only: `range` (`7d`/`30d`/`90d`/`all`, default `30d`) and optional `workspaceId`.

## Layout and Regions
Rendered top-to-bottom in the scrollable content column:

```
pageHeader "Coding Moments"
  subtitle: "{formatNum(totalImages)} image(s) across {formatNum(totalSessions)} session(s)[ · {dateRange}]"
[ StatCard: Images ][ Moments ][ Sessions ][ Avg images / moment ][ Top workspace ][ Top model ]

Section "Gallery"
  wrap row of up to 24 image cards (only when a moment has src/url/imagePath)
  OR one-line non-embedded previews notice

Section "Stories"
  table: Workspace | Date | Model | Images | AI LoC
  OR "No stories in this range."

Section "Moments"
  table: Date | Workspace | Model | Images | AI LoC | Prompt | Edited files
  OR "No moments in this range."

[Section "Quality Flags" — only when qualityFlags.length > 0]
  bullet lines
```

If `moments.length === 0 && (summary.totalImages ?? 0) === 0`, the page renders only:
- `pageHeader("Coding Moments", "Image moments from your sessions")`
- `emptyState("No coding moments with images in this range. Attach an image in a prompt to capture one.")`

Shared components from `gui/components.ts`: `pageHeader`, `statCard`, `section`, `emptyState`, `dataTable`. Native `ui.image` is used in Gallery cards.

## Controls and Fields
| Control | Where | Behavior |
|---|---|---|
| Workspace filter | Global header (page 20) | `select` `filter-workspace`; clears page cache and refetches `getImageGallery` with `workspaceId`. |
| Date range filter | Global header (page 20) | Segmented `filter-range` (`7d`/`30d`/`90d`/`all`); refetches with `fromDate`. |
| `Sync` | Global header (page 20) | Calls `sync`, reloads shell metadata and current page; busy state disables/loads button and marks titlebar busy. |
| Sidebar navigation | App shell | Switches pages; cached page result reused without RPC. |
| `Retry` | Page error state | `actions.retry()` → forced shell refresh. |

No page-local inputs, buttons, tabs, filters, story player, or clickable cards/rows exist. `dataTable` has no `onRowPress`.

## Data Received and Displayed
### RPC payload (`ImageGalleryData`)
`getImageGallery({ filter })` returns:
```ts
{
  moments?: ImageMoment[],
  stories?: ImageStory[],
  journeys?: { workspace?, totalAiLoc?, moments? }[],
  qualityFlags?: { kind?, label?, description?, severity?, moments? }[],
  summary?: {
    totalImages?, totalMoments?, totalSessions?, avgImagesPerMoment?,
    topWorkspace?, topModel?, dateRange?, dailyImages?: { date, count }[]
  }
}
```
`ImageMoment`: `id?`, `timestamp?`, `date?`, `promptExcerpt?`, `responseExcerpt?`, `imageCount?`, `model?`, `workspace?`, `agent?`, `editedFiles?`, `aiLoc?`, `turnNumber?`, `sessionTurns?`, plus optional preview fields `src?`, `imagePath?`, `url?` (mirrored in `gui/data-types.ts`; note the server-side `ImageMoment` in `src/core/analyzer-images.ts` does **not** currently emit any of these three source fields).

`ImageStory`: `sessionId?`, `workspace?`, `date?`, `model?`, `totalImages?`, `totalAiLoc?`, `moments?`.

### Server behavior (`ImageAnalyzer.getImageGallery`)
- Selects filtered requests where `r.variableKinds["image"] > 0` (no explicit human-turn filter). For each such request with a found session, creates a moment:
  - `id = requestId`; `timestamp = r.timestamp ?? 0`; `date = r.timestamp ? toDateStr(r.timestamp) : ""`;
  - `promptExcerpt` = normalized whitespace, first 120 chars with trailing `…` if truncated; `responseExcerpt` = first 200 chars;
  - `imageCount = variableKinds["image"]`; `model = r.modelId || "unknown"`; `workspace = session.workspaceName || "Unknown"`; `workspaceId = session.workspaceId`; `sessionId`; `agent = r.agentMode || r.agentName || ""`;
  - `editedFiles = r.editedFiles.slice(0, 10)`; `aiLoc = requestLoc(r)`; `turnNumber = index in session.requests + 1`; `sessionTurns = session.requests.length`.
- Moments sorted by `timestamp` descending (newest first).
- Stories group moments by `sessionId`, require ≥2 moments, sort by `turnNumber` ascending; `workspace` = first moment workspace; `date` = first sorted moment date; `model` = most frequent model (insertion-order tie-break) fallback first model; `agent = first.agent || "Chat"`; `totalImages` = sum `imageCount`; `totalAiLoc` = sum `aiLoc`; `editedFiles` = unique files (max 15). Stories sorted by moment count descending.
- Journeys group by `workspaceId || workspace` with ≥2 moments, chronological; not rendered.
- Summary:
  - `totalImages` = Σ `moment.imageCount`;
  - `totalMoments` = `moments.length`;
  - `totalSessions` = distinct `moment.sessionId` count;
  - `avgImagesPerMoment` = `+(totalImages / moments.length).toFixed(1)` or `0`;
  - `topWorkspace` / `topModel` = entry with highest summed `imageCount` (insertion-order tie-break) or `""`;
  - `dateRange` = `"{oldestDate} – {newestDate}"` from dated moments (or `""`);
  - `dailyImages` = per-date image counts ascending; not rendered.
- Quality flags (max 10 moments attached each):
  - `too-many-per-turn` when moments have `imageCount > 3`: label `Too many images per prompt`, severity `warn`, description `${N} prompt(s) included 4+ images. Models process each image separately and can lose focus. Try sending fewer, more targeted screenshots.`
  - `image-without-context` when `promptExcerpt.length < 20`: label `Images without text context`, severity `warn`, description `${N} image prompt(s) had fewer than 20 characters of text. Always describe what the screenshot shows and what you want changed -- the model may misinterpret UI elements without guidance.`

### Exact page calculations
- **Header subtitle:** `${formatNum(summary.totalImages)} image(s) across ${formatNum(summary.totalSessions)} session(s)` plus ` · ${summary.dateRange}` when `summary.dateRange` is truthy.
- **Stat cards:**
  - `Images` = `formatNum(summary.totalImages)`;
  - `Moments` = `formatNum(summary.totalMoments ?? moments.length)`;
  - `Sessions` = `formatNum(summary.totalSessions)`;
  - `Avg images / moment` = `(summary.avgImagesPerMoment ?? 0).toFixed(1)` (always one decimal);
  - `Top workspace` = `summary.topWorkspace || "—"`;
  - `Top model` = `summary.topModel || "—"`.
- **Image source resolution:** `imageSource(moment)` takes `moment.src ?? moment.url ?? moment.imagePath`; returns it only if it is a string with non-empty trimmed content; otherwise undefined. (An empty string `src` blocks fallback to `url`/`imagePath` because of `??`.)
- **Gallery:** `withImages = moments.filter(m => imageSource(m) !== undefined)`. If non-empty, `Section("Gallery")` renders a wrapping row of the first 24 `withImages` cards. Each card (width 150, key `moment-img-{id ?? i}`) contains:
  - `ui.image({ src, w: 134, h: 86, fit: "cover", radius: 4, placeholder: "surface-2" })`;
  - text `m.promptExcerpt || m.workspace || "Moment"` (`size 11`, `maxLines: 2`);
  - text `"{m.date || '—'} · {m.imageCount ?? 0} image(s)"` (`size 10`).
  If `withImages` is empty, `Section("Gallery")` shows text:
  `Image previews are not embedded in the desktop payload — showing {moments.length} moment(s) as entries.`
  Because the current server analyzer never adds `src`/`url`/`imagePath`, this notice is the real-runtime path; the preview-card path is exercised by mock UI tests that supply `src`.
- **Stories section:** if `stories.length === 0`, text `No stories in this range.`; otherwise table columns `Workspace` (`full`), `Date` (110), `Model` (150), `Images` (80, end), `AI LoC` (80, end). Rows (key `story-{sessionId ?? i}-{i}`): `workspace || "—"`, `date || "—"`, `model || "—"`, `totalImages ?? 0`, `formatNum(totalAiLoc)`. Empty message also `No stories in this range.`
- **Moments section:** table columns `Date` (100), `Workspace` (140), `Model` (140), `Images` (70, end), `AI LoC` (80, end), `Prompt` (`full`), `Edited files` (160). Rows (key `{id ?? "moment"}-{i}`): `date || "—"`, `workspace || "—"`, `model || "—"`, `imageCount ?? 0`, `formatNum(aiLoc)`, `promptExcerpt || "—"`, `(editedFiles ?? []).join(", ") || "—"`. Empty message `No moments in this range.`
- **Quality Flags section:** only rendered when `asArray(d.qualityFlags).length > 0`. Each flag line: `• {label || kind || "Flag"}{description ? " — "+description : ""}{severity ? " ("+severity+")" : ""}`.
- `formatNum` (`gui/format.ts`): ≥1B `x.xB`, ≥1M `x.xM`, ≥1K `x.xK`, else rounded integer; negative rounded.

## Interactions and RPC Calls
- **Navigation to Coding Moments:** `setPage("moments")` + `ensureLoaded()`. If `moments|range|workspaceId` is cached ready, no RPC; otherwise one `getImageGallery` call with current wire filter.
- **Filter change:** `setRange`/`setWorkspace` clear page caches and reload current page (`getImageGallery`) without calling `sync`.
- **Sync:** forced shell refresh runs `sync`, `getWorkspaces`, `getCapabilities`, and `getImageGallery`; previous content remains visible with a `Refreshing Coding Moments` progress bar when already ready.
- **Retry:** error UI only; triggers forced refresh (`ensureLoaded(true)`), never automatic.
- **No image loading calls:** no `getSessionImages` RPC exists in `src/rpc.ts`/`src/index.ts`, and the page never issues per-image requests. Image previews are rendered only if the gallery payload itself contains a source string.

## States
| State | Condition | Rendering |
|---|---|---|
| Shell loading/error | shell `idle`/`loading` or error | Loading view / error text + `Retry`. |
| Page loading/idle | no ready cache entry | `loadingView("Loading Coding Moments")` / `loadingView("Coding Moments")`. |
| Page error | `getImageGallery` rejects | Error text + `Retry` button. |
| Refreshing | forced refresh while ready | `Refreshing Coding Moments` indeterminate bar above retained content. |
| No moments | `moments.length === 0 && (summary.totalImages ?? 0) === 0` | Header `Image moments from your sessions` + empty state copy; no stats/sections. |
| Partial empty payload | `moments.length === 0` but `summary.totalImages > 0` (or vice versa) | Full page renders; gallery notice shows `0 moment(s)`, stories empty text, moments table empty message; stats reflect payload. |
| No preview sources | moments exist, none has `src`/`url`/`imagePath` | Gallery section shows non-embedded previews notice; Stories/Moments tables still render. |
| No stories | `stories.length === 0` | `No stories in this range.` |
| No flags | `qualityFlags` empty/absent | Quality Flags section omitted. |

## Persistence and Preferences
- No page-local persisted state or filters.
- Detailed field extraction and memoization do not exist in the GUI: every render formats the cached payload directly.
- Global `page` preference is persisted by navigation (`ai-engineer-coach.preferences.v1`); range/workspace filter and page cache are in-memory and reset on plugin restart.
- Page cache key: `moments|{range}|{workspaceId ?? ""}`.

## Privacy, LLM, and Network Behavior
- The page displays metadata and short prompt/response-derived excerpts computed locally by the analyzer from local OpenCode session data. It makes no network request and no LLM call; `llm: false` does not change it.
- No raw image bytes are read or embedded by the current server analyzer or sent over RPC. `getImageGallery` payload contains only metadata plus `promptExcerpt` (first 120 chars) and `responseExcerpt` (first 200 chars; not displayed); the server-side image extraction/worker path and `MAX_IMAGES_PER_REQUEST`/10 MB limits are not wired to this GUI page.
- If a payload provides a preview source string, it is passed directly to native `ui.image`; the page itself does not validate or restrict that source.
- Read-only: no session files or attachments are modified. Non-local sessions show only the remote notice with no RPC.

## Current Limitations / Deferred (NOT part of current version)
- **Not implemented:** `getSessionImages` RPC and local image extraction; image previews in real server payloads; time-range bar (7/28/90/180/All) with persisted local range; workspace filter pills; moment/story ranking (`rankMomentsForGallery`/`pickTopStories`); story reels; Story Player overlay with auto-advance/tap/progress/caption; lazy loading (`IntersectionObserver`); infinite scroll and 30-per-page paging; keyboard card activation; hiding failed-image cards; journeys view; daily images sparkline; per-workspace drilldown; host image-safety limits in the GUI path.
- Gallery preview rendering only works when the payload happens to include `src`, `url`, or `imagePath` (currently only test mocks do); real OpenCode payloads show the "not embedded" notice.
- No harness filter or harness-specific breakdown (OpenCode-only surface).

## Page Relationships
- **From:** sidebar Observe → Coding Moments.
- **To:** none (no outbound links or clickable rows).
- **Shared state:** global filter + page cache; Sync/Retry via shell.
- **Server coupling:** `CoachService.getImageGallery(filter)` → `Analyzer.getImageGallery(filter)` → `ImageAnalyzer.getImageGallery` (`src/core/analyzer-images.ts`).

## Recreation Checklist and File Map
- [ ] Register page `{ id: "moments", label: "Coding Moments", group: "Observe", icon: "photo" }`.
- [ ] Fetch `getImageGallery` with `{ filter: buildWireFilter(filter, now) }`; cache per page+range+workspace.
- [ ] Empty condition + exact empty header/copy when no moments and `totalImages === 0`.
- [ ] Header subtitle with image/session counts and optional date range; six stat cards with exact formatting (`avgImagesPerMoment.toFixed(1)`).
- [ ] Gallery: resolve source via `src ?? url ?? imagePath` non-empty string; render first 24 cards with 134×86 cover image, prompt/workspace label, date + image count; otherwise exact non-embedded notice.
- [ ] Stories table with Workspace/Date/Model/Images/AI LoC and empty text.
- [ ] Moments table with Date/Workspace/Model/Images/AI LoC/Prompt/Edited files and empty text.
- [ ] Quality Flags bullets with label/description/severity formatting; section hidden when none.
- [ ] Shell loading/error/refreshing/Retry integration; no automatic retry.
- **File map:** `gui/page-moments.ts` (render/formatting/source resolution), `gui/format.ts` (`formatNum`), `gui/components.ts`, `gui/page-utils.ts`, `gui/app-model.ts`, `gui/shell-controller.ts` (`getImageGallery` dispatch/cache), `gui/data-types.ts` (`ImageMoment`, `ImageStory`, `ImageGalleryData`), `src/coach-service.ts` (`getImageGallery`), `src/core/analyzer-images.ts`.
- **Tests:** `tests/gui-pages.test.mjs` (mock preview card + stories/moments/quality flags, sparse empty state), `tests/gui-init.test.mjs` (empty gallery default), `tests/gui-shell-controller.test.ts` (shell behavior).
