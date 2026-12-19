# 03. Coding Moments

> **Section:** Observe
> **Route key:** `image-gallery` (sidebar label "Coding Moments"; page title "💗 Coding Moments")
> **Source files:** `src/webview/page-image-gallery.ts`, `src/webview/shared.ts`, `src/webview/dashboard-shell.ts`, `src/webview/panel-rpc.ts`, `src/core/analyzer-images.ts`, `src/core/image-data.ts`, `src/core/session-images.ts`, `src/core/session-image-loader.ts`, `src/core/parser-vscode-files.ts`, `src/core/parser-shared.ts`, `docs/content/getting-started/supported-tools.md`
> **Host availability:** Both (VS Code panel and Copilot app canvas). The analyzer and thumbnail RPCs are pure host handlers; actual image bytes are extracted from local session logs/files by a parse worker on the host, so availability depends on local file access (canvas host runs in a local Node process with the same parse result/worker).

## Overview
Coding Moments is a visual gallery of image attachments from AI coding sessions. It extracts "image moments" — user turns that included one or more image attachments — and presents them as:
- a **story reels** row of the most interesting multi-image sessions (top 5, from up to 8 ranked stories),
- a **workspace filter** pill row (hidden when ≤1 workspace),
- a **time-range bar** (Last 7 days / Last 4 weeks / Last 3 months / Last 6 months / All time) with a moment count,
- a **responsive gallery grid** of square moment cards with lazy-loaded first screenshots and infinite scroll (30 per page, prefetch batches of 8),
- a **Story Player** overlay (Instagram-stories style) with auto-advancing 5-second frames, progress bars, tap prev/next regions, and prompt caption.

Images are loaded on demand from the original local files/data via `getSessionImages`; raw payloads are never stored in the analytics cache and never fetched from the network. Safe extraction limits apply (max 4 images per turn, 10 MB per image, supported formats only, local regular files only).

## Layout and Regions

```
+-------------------------------------------------------------------------------------------+
| 💗 Coding Moments                                                                         |
| Relive the screenshots that shaped your code                                             |
| [Last 7 days][Last 4 weeks][Last 3 months][Last 6 months][All time]   12 moments           |
| (Story Reels row — hidden if none)                                                        |
|  (1)      (3)      (2)                                                                    |
| workspace  workspace  workspace    <- reel circles with moment count + short ws label     |
| (Workspace filter pills — hidden if <=1 workspace)                                        |
| [All 12] [● wsA 7] [● wsB 5]                                                              |
| +---------+ +---------+ +---------+ +---------+ +---------+ +---------+                    |
| | img     | | img     | | img     | | img     | | img     | | img     |   <- .img-grid    |
| | overlay | | overlay | | overlay | | ...     | | ...     | | ...     |   ws short name   |
| +---------+ +---------+ +---------+ +---------+ +---------+ +---------+                    |
|                    (spinner sentinel #img-sentinel while more can load)                    |
| (Empty states: No Coding Moments Yet / No Coding Moments In This Range /                  |
|  No Loadable Images Found)                                                                 |
+-------------------------------------------------------------------------------------------+

STORY PLAYER OVERLAY (when open)
+-------------------------------------------------------------------------------------------+
| progress bars: ▬▬▬▬ ■□□□ □□□□                                                            |
| [avatar] workspace-short           date "Oct 19, 2:15 PM"                         [×]      |
| +-------------------------------------------------------------------------------------+   |
| | current frame screenshot (lazy loaded, gradient placeholder + spinner)             |   |
| | < left tap region                                            right tap region >     |   |
| +-------------------------------------------------------------------------------------+   |
| prompt excerpt caption                                                                    |
+-------------------------------------------------------------------------------------------+
```

### Regions
1. **Loading screen** (`.img-loading-screen` inside `.img-gallery-page`): spinner, label ("Finding coding moments..." or "Loading screenshots..."), subtitle "Preparing screenshots for the gallery.", optional progress bar + "`{checked} / {total}` checked" when total > 0.
2. **Header** `.img-header`: `<h1>💗 Coding Moments</h1>` and slogan "Relive the screenshots that shaped your code".
3. **Range bar** `#img-range` (`.cons-range-bar.img-range-bar`): five range buttons + `.img-range-count` text ("N moment" / "N moments").
4. **Story reels** `.img-story-reels`: horizontal list of `.img-reel-circle` buttons.
5. **Workspace filter** `.img-ws-filter`: `All` pill + one pill per workspace.
6. **Gallery grid** `.img-grid` / `#img-grid`: `.img-card` tiles.
7. **Infinite scroll sentinel** `#img-sentinel`: spinner observed by IntersectionObserver (`rootMargin: 300px`).
8. **Empty states** `.page-empty` with icon/heading/message.
9. **Story Player overlay** `.img-story-overlay` > `.img-story-player` (appended inside `.img-gallery-page`; overlay click on backdrop closes).

## Controls and Fields

### Range bar
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Range buttons (`.cons-range-btn`) | Buttons; `IMAGE_TIME_RANGES` | `0` ("All time"); module-level `activeRangeDays` persists across re-renders/navigation | `7` "Last 7 days", `28` "Last 4 weeks", `90` "Last 3 months", `180` "Last 6 months", `0` "All time" | Clicking a different range sets `activeRangeDays`, resets `visibleCount = 30`, shows loading screen with "Loading screenshots..." progress, discovers images until `visibleCount` confirmed, re-renders. Clicking active range is a no-op. Client-side filter on `timestamp >= now - days*86_400_000` (0 = no lower bound). |
| Moment count `.img-range-count` | Text | — | Uses `getFilterBase().length` | Counts moments after time range + workspace filter, **before** confirming images load; singular/plural "moment"/"moments". |

### Story reels
| Control | Visibility | Behavior |
|---|---|---|
| `.img-reel-circle` button | Only when `getConfirmedStories()` non-empty | Tooltip `title="{shortWorkspace} - {totalImages} images"`; colored ring/avatar hue hashed from sessionId; avatar shows `.img-reel-count` = (filtered) story moment count; label = `shortWorkspace(story.workspace)`. Click opens Story Player at frame 0 (calls `openStoryPlayer`). |

### Workspace filter
| Control | Visibility | Behavior |
|---|---|---|
| `All {N}` pill (`.img-ws-pill`) | Shown when `shown.length > 1` | Active when `galleryFilter === 'all'`; click sets filter to `'all'`, resets `visibleCount = 30`, triggers image discovery + loading screen + re-render. Count `N` = moments in current time-filtered range (all workspaces). |
| Workspace pill `● {shortWorkspace} {count}` | Shown when `shown.length > 1`; shown workspaces = time-filtered moments' unique workspaces, narrowed to `workspacesWithImages` if that set is non-empty, else all | Dot color `hsl(hashToHue(workspace), 55%, 50%)`; active when selected; count = moments with `m.workspace === ws` in range. Click sets `galleryFilter = ws` (exact workspace string match) and reloads/renders. Hidden when only one workspace is shown (no pills, no way to switch). |

### Gallery cards
| Control | Behavior/Notes |
|---|---|
| `.img-card` (`data-request-id`, `tabindex="0"`) | Square visual with gradient placeholder + spinner until lazy image loads; `.img-card-overlay` shows `shortWorkspace(m.workspace)` at bottom. Click or Enter key opens the story for that card's session if one exists and has ≥2 confirmed image moments; otherwise does nothing. Card gets `display:none` if its image loads as empty. |
| Lazy loading | `setupLazyImages` observes every `.img-lazy:not(.img-loaded)` with `IntersectionObserver({ rootMargin: '400px' })`; on intersect, unobserve, call `loadImages(sessionId, requestId)` (cached per `[sessionId, requestId]` JSON key), mark `.img-loaded`, and append the first image (`images[0]`) as `<img class="img-card-img" alt="Screenshot" loading="lazy">`; on empty result add key to `noImageSet` and hide closest `.img-card`. Errors in `loadImages` are logged (`console.error('Could not load Coding Moments images', error)`) and cached as `[]` + `noImageSet` (card hidden, no retry until page reload). |
| Infinite scroll | Sentinel `#img-sentinel` observed with `IntersectionObserver({ rootMargin: '300px' })`; when intersecting and `canLoadMore()`, `visibleCount += 30` and `loadMoreAndRender()` runs `discoverImagesUntil(visibleCount)` then re-renders. Existing observer disconnected on each render. |

### Story Player overlay
| Control | Behavior/Notes |
|---|---|
| Progress bar row `.img-story-progress` | One bar per story moment: `.done` for frames before current, `.active` for current; inner `.img-story-progress-fill` animated via CSS. |
| Header avatar `.img-story-player-avatar` | Gradient hue from `hashToHue(story.sessionId)`; decorative (no initials/text). |
| Header name `.img-story-player-name` | `shortWorkspace(story.workspace)` ("Unknown" if empty). |
| Header time `.img-story-player-time` | `formatDate(moment.timestamp)` → e.g. "Oct 19, 2:15 PM" (en-US month short, day, 12-hour time); empty when timestamp 0. |
| Close button `.img-story-player-close` (`×`) | Closes player, clears timer, resets frame, re-renders gallery. |
| Visual `.img-story-player-visual` (lazy) | Gradient placeholder + spinner; eagerly loads current frame after each render via `loadAndRender` (same `getSessionImages` cache); displays first image with `alt="Screenshot"`; marks `.img-loaded` to avoid re-loading. |
| Left tap region `.img-story-tap-prev` | `advanceStoryFrame(-1)`: if next < 0 closes player; else sets frame, clears/restarts 5s timer, re-renders. |
| Right tap region `.img-story-tap-next` | `advanceStoryFrame(1)`: advances or closes when past last frame. |
| Auto-advance timer | `setTimeout(..., 5000)` after open and after each frame change; advances one frame; closes at end. |
| Caption `.img-story-player-caption-text` | `moment.promptExcerpt || ''` (first 120 chars of prompt, normalized whitespace). |
| Backdrop `.img-story-overlay` | Click on overlay itself (not children) closes player; no Escape-key handler and no keyboard arrow navigation observed. |

## Data Displayed

### Image moment model (server `getImageGallery`)
An **ImageMoment** is created for every request in the filtered set (workspace/harness/date via `currentFilter`; note the page sends only global `currentFilter`, and its own time range is applied client-side) where `request.variableKinds['image'] > 0`:
- `id` = `requestId` (unique per session? — the page keys images by `[sessionId, requestId]` to avoid collisions across harnesses where request IDs overlap; see e2e test "renders loadable moments for every harness even when their request IDs overlap").
- `timestamp`, `date` (`YYYY-MM-DD`), `promptExcerpt` (first 120 chars, whitespace collapsed, trailing `…` if truncated), `responseExcerpt` (first 200 chars; not currently displayed), `imageCount` = `variableKinds['image']`, `model` (`modelId || 'unknown'`), `workspace` (`workspaceName || 'Unknown'`), `workspaceId`, `sessionId`, `agent` (`agentMode || agentName || ''`), `editedFiles` (first 10), `aiLoc` (request LoC), `turnNumber` (1-based index in session), `sessionTurns`.
- Moments sorted newest first by `timestamp`.
- Gallery code filters all requests with `variableKinds.image > 0`; it does **not** apply the `isHumanTurn` filter used by Patterns (docs say "counts image attachments on user turns"; code treats any request with an image variable as a moment).

### Rules, stories, journeys, flags, summary (returned by analyzer; only a subset is rendered)
- **Stories** (`buildStories`): group moments by `sessionId`; require ≥2 image moments; sort by `turnNumber`; `workspace`, `workspaceId`, `moments`, `totalAiLoc`, `date`, `model` (most frequent model), `agent` (`sorted[0].agent || 'Chat'`), `totalImages` (sum of imageCount), `editedFiles` (unique, max 15); stories sorted by moment count descending.
- **Story selection for reels (`getConfirmedStories`)**: `pickTopStories(data.stories, 8)` filters stories with ≥2 moments and scores them (`scoreStory`):
  - `+min(totalImages * 5, 35)`;
  - `+min(moments.length * 3, 20)`;
  - `totalAiLoc > 100` → `+20`, else `> 20` → `+10`;
  - age of `moments[0].timestamp` relative to now: `<3d` → `+35`, `<7d` → `+25`, `<14d` → `+12`;
  - `editedFiles.length > 5` → `+10`;
  - `moments.length >= 3 && totalImages >= 5` → `+15`.
  Top 8 by score, then filtered to moments whose images are confirmed loadable and within the active time range; stories with <2 remaining moments dropped; `.slice(0, 5)` shown. (`totalImages` is replaced by remaining moment count in the returned story copy, which is what the reel tooltip/count displays.)
- **Moment ranking for the grid (`rankMomentsForGallery`)**: score each moment within its session:
  - session image-moment count `>=5` `+30`, `>=3` `+20`, `>=2` `+10`;
  - age `<3d` `+25`, `<7d` `+18`, `<14d` `+10`, `<30d` `+5`;
  - `aiLoc > 50` `+10`, `> 0` `+3`;
  - `promptExcerpt.length > 30` `+3`;
  sorted by score descending. Gallery displays ranked moments filtered to confirmed images, capped at `visibleCount`.
- **Journeys** (`buildJourneys`): per workspace cluster with ≥2 moments, chronological moments, totalAiLoc, dateRange, distinctModels, distinctPrompts, sorted by moment count. **Not displayed** by the page.
- **Quality flags** (`detectQualityFlags`): `too-many-per-turn` (moments with `imageCount > 3`; label "Too many images per prompt"; severity `warn`; description "`N` prompt(s) included 4+ images. Models process each image separately and can lose focus. Try sending fewer, more targeted screenshots."; first 10 moments) and `image-without-context` (moments with `promptExcerpt.length < 20`; label "Images without text context"; description "`N` image prompt(s) had fewer than 20 characters of text. Always describe what the screenshot shows and what you want changed -- the model may misinterpret UI elements without guidance."; first 10). **Not displayed** by the page.
- **Summary** (`totalImages`, `totalMoments`, `totalSessions`, `avgImagesPerMoment`, `topWorkspace`, `topModel`, `dateRange`, `dailyImages`): **not displayed** by the page.

### Empty and loading states
| State | Condition | Content |
|---|---|---|
| Initial loading | Immediately on render before RPC resolves | `.img-loading-screen`: spinner, heading "Finding coding moments...", subtitle "Preparing screenshots for the gallery."; no progress bar while total = 0. |
| Image discovery loading | Initial discovery (`discoverImagesUntil(30, true)`) or range/workspace change (`loadMoreAndRender(true)`) | Heading "Loading screenshots...", progress bar width = `round(checked/total*100)%`, text "`{checked} / {total}` checked" where checked = moments already confirmed or known no-image in base. Updated each 8-moment batch. |
| No moments at all | `!data || data.moments.length === 0` (from `getImageGallery`) | `.page-empty` with image icon, heading "No Coding Moments Yet", body "Start using screenshots and images in your AI coding sessions to see them here." No range bar/story controls rendered. |
| No moments in selected range | `inRange.length === 0` after filtering by `activeRangeDays` (moments exist overall) | `.page-empty`: heading "No Coding Moments In This Range", body "No screenshots were captured in the selected time range. Try a wider range." (Header, range bar, story reels/ws filter still rendered above.) |
| No loadable images | `filtered.length === 0 && !canLoadMore()` (moments exist in range/workspace filter but none have loadable images) | `.page-empty`: heading "No Loadable Images Found", body "These sessions referenced images, but the raw screenshots could not be loaded." Moment count in range bar still reflects total moments (e.g. "9 moments" in e2e). |
| Story hidden cards | Individual moment returns `images: []` or RPC error | Its gallery card is set `display:none`; other sessions with the same requestId remain unaffected (e2e "a missing image does not hide another session with the same request ID"). |
| Reel hidden | No story with ≥2 confirmed images in range | `.img-story-reels` block not rendered (`null`). |
| Workspace pills hidden | ≤1 workspace in shown list | Filter block not rendered (`null`). |
| Sentinel | `canLoadMore()` false | Sentinel/spinner not rendered. |

## Interactions

### Page load
- **Trigger:** Navigate to `image-gallery` (sidebar "Coding Moments") or change workspace/harness filter.
- **Behavior:** Shows initial loading screen "Finding coding moments..."; calls `getImageGallery(currentFilter)`; if no moments → empty state and stop. Otherwise builds ranked moments, story lookup, caches; runs `await discoverImagesUntil(30, true)` showing "Loading screenshots..." progress with batch size 8 (sequential batches; each batch calls `loadImages` for up to 8 unconfirmed moments in parallel); populates `workspacesWithImages`; then `rerenderPage()` renders header/range bar/reels/ws filter/grid and wires lazy observers, story frame eager load, infinite scroll.
- **Success:** Confirmed images are shown (first image per moment), cards with unavailable images hidden; first page of confirmed moments appears.
- **Failure:** If `getImageGallery` rejects, the error boundary replaces the page ("⚠️ Failed to render Image Gallery" + message + reload hint). Individual `getSessionImages` failures are caught per moment, logged to console, cached as empty, and hide that card; other cards still render. `discoverImagesUntil` stops if `isDiscoveringImages` already true (concurrent call guard) and always clears the flag in `finally`.

### Change time range
- **Trigger:** Click a range button.
- **Behavior:** If same range, no-op. Else sets `activeRangeDays`, resets `visibleCount = 30`, calls `loadMoreAndRender(true)`: renders loading screen with progress 0/total (base = time+workspace filtered moments), discovers images until 30 confirmed in the new base, re-renders.
- **Success:** Grid/reels/ws pills/count reflect new range; cached images reused without refetching; stories filtered by confirmed images + range.
- **Failure:** Image fetch errors cached as empty and hidden; RPC caught in `loadImages`.

### Change workspace filter
- **Trigger:** Click a workspace pill or `All`.
- **Behavior:** Updates `galleryFilter`, resets `visibleCount = 30`, shows loading screen, discovers images until 30 confirmed in filtered base, re-renders.
- **Success:** Grid/pills show only chosen workspace's confirmed moments; story reels filter confirmed moments; time range unchanged.
- **Failure:** Same as above.

### Scroll to load more
- **Trigger:** `#img-sentinel` enters viewport within 300 px margin.
- **Behavior:** If `canLoadMore()` (confirmed count in base > visibleCount OR base has undiscovered moments), increments `visibleCount += 30` and calls `loadMoreAndRender()` (no loading screen; discovers until visibleCount then re-renders).
- **Success:** Next 30 ranked moments appear; spinner stays while more undiscovered/existing remain.
- **Failure:** Discovery stops when batch has no new candidates; `canLoadMore` becomes false and sentinel disappears.

### Hover/scroll card image lazy load
- **Trigger:** `.img-lazy` element (card or story frame) enters viewport within 400 px.
- **Behavior:** Unobserve; fetch images via `getSessionImages` (cached); if images exist render first as `<img>`; if none hide card (or leave story placeholder if empty).
- **Success:** Screenshot appears with `alt="Screenshot"`; `workspacesWithImages` updated for card's workspace (used to narrow ws pills).
- **Failure:** Cleared/hidden card; error logged in console; no user-visible error.

### Open Story Player (from reel or card)
- **Trigger:** Click a reel circle, or click / press Enter on a gallery card whose session has a story with ≥2 confirmed image moments.
- **Behavior:** Sets `storyPlayerStory`, frame 0; `rerenderPage()` renders overlay and eagerly loads frame 0's image; starts 5s auto-advance timer. From a card, story moments are pre-filtered to confirmed image moments (`confirmedImageSet`), and player opens only if ≥2 remain.
- **Success:** Overlay shows progress bars, workspace name, date, caption, image; auto-advances through frames and closes after last frame; clicking right/left navigates; close × or backdrop click closes and clears timer.
- **Failure:** Missing image leaves gradient placeholder/spinner; no error UI. Timer continues regardless.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getImageGallery` → `ImageAnalyzer.getImageGallery` | Page load, workspace/harness filter change | Flat `DateFilter` (`workspaceId`, `harness`, plus optional date keys; page passes `currentFilter` with no dates) | `ImageGalleryData` (`moments`, `stories`, `journeys`, `qualityFlags`, `summary`) | Page uses `moments` and `stories` only. Requests without `variableKinds.image > 0` excluded. `moments` sorted newest first. |
| `getSessionImages` → `panel-rpc` handler → `loadSessionImages` (`SessionImageLoader.load`) → parse worker `extractSourceImages` / `loadImageReferences` | Lazy card intersect, story frame display, progress discovery batches | `{ sessionId: string, requestId: string }` | `{ images: string[] }` (data URIs, max 4, in reference order) | Handler validates both params are strings; looks up `sessionSourceIndex[sessionId]`, finds session and request index; returns `{ images: [] }` if any missing. Passes `{ userEventId, requestIndex }` match hints for harnesses that need turn identity. Worker runs serially, timeout 120 s, idle worker terminated after 10 s, worker heap limit 1024 MB. |

Feature flags: none. All RPCs enabled in both hosts.

## Data Extraction, Safety, and Privacy (product-level behavior)
- **What is counted:** Image attachments on requests — `variableKinds['image']` from each harness parser: VS Code/Insiders chat image variables in JSON or JSONL (including attachment patches); GitHub Copilot CLI/App user-event attachments and image variables matched by user-event identity (`userEventId`) or turn position; Claude inline image content including image-only turns and merged subagent transcripts; Codex user image content and local image attachments (mirrored records deduped); OpenCode image file parts in legacy JSON storage or SQLite; Xcode stored image references. (Docs: `docs/content/getting-started/supported-tools.md`.)
- **Hard limits (`src/core/image-data.ts`):**
  - `MAX_IMAGES_PER_REQUEST = 4` — extraction stops after 4 successfully loaded images per turn.
  - `MAX_IMAGE_BYTES = 10 * 1024 * 1024` (10 MB) per image; oversized base64/data/byte arrays or files throw `Image exceeds the 10 MB limit`; file stat size > 10 MB rejected.
  - Supported formats by magic bytes: PNG, JPEG, GIF, WebP, BMP, AVIF. Unsupported data rejected; output is a `data:<mime>;base64,...` URI.
  - Base64 must match strict charset/length; byte arrays must be integers 0–255.
  - Local file only: remote URLs/UNC paths/network shares rejected (`Remote image files are not supported`, `Remote image URLs are not supported`); `file:` URLs with non-local host rejected; paths with `..` segments rejected (`Image path traversal detected`); symlinks resolved with `realpathSync` and re-checked against trusted roots; must be a regular file (non-file/FIFO rejected via `fstatSync`; opened `O_NONBLOCK` on non-Windows); file size cap enforced; short read → `Image changed while reading`.
  - `assertTrustedPath` restricts reads to trusted roots/workspace root directories; `loadImageReference` tries each candidate/alternative reference in order (data preferred over path) and logs a warning on failures, returning null for that image.
  - SVG content is never rendered; remote images never fetched; session logs and attachment files never modified.
- **VS Code raw reconstruction limit:** reconstructing raw VS Code JSON/JSONL state for images is bounded: JSONL files over `MAX_FILE_SIZE = 50 MB` return `[]` with warning "VS Code session exceeds the 50 MB raw-image reconstruction limit"; non-JSONL files read via safe reader with same cap; the specific request is located by `requestId` and images are loaded from `request.variableData.variables`.
- **Worker isolation/performance (`session-image-loader.ts`):** All image extraction and session detail reloads run in a parse worker (not extension-host thread); worker `resourceLimits.maxOldGenerationSizeMb = 1024`; each request times out after 120,000 ms (`Image extraction timed out`) and failure disposes the worker; idle worker disposed after 10 s; requests serialized through a queue; worker unref'd so it doesn't keep process alive. No raw image payloads stored in analytics cache.
- **Unavailable attachments:** An attachment can still be counted as a moment (`variableKinds.image`) when its original file was deleted, its payload was not retained, or it exceeds limits; such moments simply have no loadable image and are hidden from the grid (and can trigger the "No Loadable Images Found" state if none load).
- **CSP:** Host webview CSP allows images from `${webview.cspSource}`, `data:`, `https://github.com`, and `https://avatars.githubusercontent.com` (`panel-html.ts`), sufficient for data-URI screenshots; Trusted Types enforced for script.
- **Matching robustness:** `getSessionImages` passes both `userEventId` and `requestIndex`; CLI/Claude/Codex use targeted image reads rather than rebuilding full session requests (docs). Image cache keys are `[sessionId, requestId]` so identical requestIds across harnesses/sessions do not collide; a missing image in one session does not hide another session's card with the same request ID (e2e).

## Page Relationships
- **From:** Sidebar "Coding Moments" link under Observe (between Timeline and Measure group). No dashboard link points here.
- **To:** No outbound page links; interactions stay on page (story player overlay).
- **Data coupling:** Uses global `currentFilter` (workspaceId/harness) for `getImageGallery`; shares the "current workspace" and "harness" context with all other pages. Shares image bytes extraction service (`SessionImageLoader`) with Timeline session details / timeline text (same worker class). Has its own local time range and workspace pill filter, independent of global sidebar workspace filter (both apply: global filter narrows data first, then in-page pills narrow further among workspaces present in the result).
- **Module-level state:** `activeRangeDays` (default 0) persists for the webview lifetime; `galleryFilter`, `visibleCount`, `storyPlayerStory`, caches are recreated on each `renderImageGallery` call (i.e., lost when navigating away and back or when global filter changes).

## Business Rules and Edge Cases
- **Request identity collisions:** Request IDs can repeat across harnesses/sessions; every client-side cache/set key is `JSON.stringify([sessionId, requestId])` and `getSessionImages` requires both `sessionId` and `requestId`.
- **Confirmed vs referenced images:** Moment count in the range bar counts referenced moments (base length), not loadable ones. The grid only includes confirmed moments; "Load More" uses confirmed count vs `visibleCount` plus undiscovered check. If all images fail to load, grid is empty and "No Loadable Images Found" shows while count still shows total referenced moments.
- **Progressive loading:** Page size 30 confirmed moments; prefetch batch 8; initial/range-change/workspace-change discovery shows progress screen until 30 confirmed or base exhausted; infinite scroll loads next 30 without full-page loading screen. Concurrent discovery guarded by `isDiscoveringImages` (second call returns immediately; note it returns before discovery completes, so rapid triggers rely on the first run).
- **Story scoring/order:** Stories only exist for sessions with ≥2 image moments; reels rank top 8 by interestingness then show up to 5 that still have ≥2 confirmed images in range; scoring uses `Date.now()` at page render.
- **Story Player behavior:** Auto-advances every 5 s; tapping right past last frame or left before first closes; clicking backdrop closes; no explicit pause-on-hold, no keyboard controls, no Escape handler observed; progress bars are visual only (not individually clickable).
- **Workspace naming:** Workspaces are displayed by their last path segment (`shortWorkspace`, normalizes `\` to `/`; "Unknown" if empty); full workspace string is used for filtering and hue hashing. Workspace pill list hides when only one workspace is shown.
- **Empty range message vs no-moments message:** "No Coding Moments Yet" comes from empty `getImageGallery` moments (no sheet controls at all); "No Coding Moments In This Range" appears inside the full page when a non-empty dataset has zero moments in the chosen range (note: detection is `inRange.length === 0`, where `inRange` includes all ranked moments before workspace filter and before image confirmation, but after time range; if a workspace filter yields zero but inRange is non-empty, the grid is simply empty without a dedicated empty message unless `!canLoadMore()` then "No Loadable Images Found" would show — an edge case where a workspace with unloaded images can show "No Loadable Images Found").
- **Network/privacy:** No network requests are made for images; only local session logs and local attachment files are read; remote URLs/SVG never rendered; raw image data is not cached in analytics; the only console error text is `'Could not load Coding Moments images'`.
- **Docs vs code:** `docs/content/getting-started/supported-tools.md` matches extraction limits (4 per turn, 10 MB, formats, 50 MB VS Code reconstruction, worker isolation, unavailable attachments counted, remote/SVG rejected, no modification). Docs say "Coding Moments counts image attachments on user turns"; code counts any request with `variableKinds['image'] > 0` (no explicit human-turn filter in `analyzer-images.ts`). Analyzer also computes journeys, quality flags and summary stats that the page does not render.

## Recreation Checklist
- [ ] Route key `image-gallery`, sidebar label "Coding Moments" under Observe, page header "💗 Coding Moments" + slogan.
- [ ] Load `getImageGallery(currentFilter)`; initial loading screen "Finding coding moments..." then "Loading screenshots..." with `{checked} / {total} checked` progress bar.
- [ ] Empty states: "No Coding Moments Yet", "No Coding Moments In This Range", "No Loadable Images Found" with exact copy and icons.
- [ ] Time range bar with five options, module-level persisted default All time, count text singular/plural, client-side timestamp filtering; clicking resets page size and re-discovers.
- [ ] Story reels: scoring formula, top 8 → confirmed/range filtered ≥2 moments → top 5, reel circle with hashed hue, count, tooltip, label; opens Story Player.
- [ ] Workspace filter pills: hidden ≤1 shown workspace, confirmed-workspace narrowing, All + per-workspace counts, hashed dot color, exact-match filtering, reload on change.
- [ ] Moment ranking formula, PAGE_SIZE 30, prefetch batch 8, infinite scroll rootMargin 300px, lazy card observer rootMargin 400px, image keyed by `[sessionId, requestId]`, first image only, `<img alt="Screenshot" loading="lazy">`, hide cards with no loadable image, error caching as empty without retry.
- [ ] Card keyboard: `tabindex="0"`, Enter opens session story (only if ≥2 confirmed moments); click behavior.
- [ ] Story Player overlay: progress bars, hashed avatar/background, short workspace name, date format "Mon D, h:mm AM/PM", close ×, backdrop click close, tap prev/next regions, auto-advance 5 s, caption prompt excerpt, lazy/eager current frame loading.
- [ ] Host RPCs `getImageGallery` and `getSessionImages({sessionId, requestId})` with validation, match hints (`userEventId`, `requestIndex`), worker isolation (1024 MB limit, 120 s timeout, 10 s idle dispose, serial queue).
- [ ] Extraction limits and safety: max 4 images/request, 10 MB/image, PNG/JPEG/GIF/WebP/BMP/AVIF magic-byte check, data URIs, local regular files only, no remote/network/UNC/SVG, path traversal + realpath + trusted-root checks, non-blocking open for FIFO rejection, 50 MB VS Code JSONL reconstruction cap, raw payloads excluded from analytics cache.
- [ ] Error boundary fallback for `getImageGallery` rejection; console error on per-image RPC failure.
