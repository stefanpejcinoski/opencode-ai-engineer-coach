import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { ImageGalleryData, ImageMoment, ImageStory } from "./data-types";
import { formatNum } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, emptyState, pageHeader, section, statCard } from "./components";

function imageSource(moment: ImageMoment): string | undefined {
  const candidate = moment.src ?? moment.url ?? moment.imagePath;
  if (typeof candidate !== "string" || !candidate.trim()) return undefined;
  return candidate;
}

export function renderMomentsPage(ctx: PageContext): UiNode {
  const d = asData<ImageGalleryData>(ctx.data);
  const summary = d.summary ?? {};
  const moments = asArray<ImageMoment>(d.moments).filter((m) => m && typeof m === "object");
  const stories = asArray<ImageStory>(d.stories);
  const flags = asArray<{ kind?: string; label?: string; description?: string; severity?: string }>(d.qualityFlags);

  if (moments.length === 0 && (summary.totalImages ?? 0) === 0) {
    return ui.col({ gap: 16, grow: 1 }, [
      pageHeader("Coding Moments", "Image moments from your sessions"),
      emptyState("No coding moments with images in this range. Attach an image in a prompt to capture one."),
    ]);
  }

  const rows = moments.map((m, i) => ({
    id: `${m.id ?? "moment"}-${i}`,
    date: m.date || "—",
    workspace: m.workspace || "—",
    model: m.model || "—",
    images: m.imageCount ?? 0,
    aiLoc: formatNum(m.aiLoc),
    prompt: m.promptExcerpt || "—",
    files: (m.editedFiles ?? []).join(", ") || "—",
  }));

  const withImages = moments.filter((m) => imageSource(m) !== undefined);

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Coding Moments", `${formatNum(summary.totalImages)} image(s) across ${formatNum(summary.totalSessions)} session(s)${summary.dateRange ? ` · ${summary.dateRange}` : ""}`),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Images", formatNum(summary.totalImages)),
      statCard("Moments", formatNum(summary.totalMoments ?? moments.length)),
      statCard("Sessions", formatNum(summary.totalSessions)),
      statCard("Avg images / moment", (summary.avgImagesPerMoment ?? 0).toFixed(1)),
      statCard("Top workspace", summary.topWorkspace || "—"),
      statCard("Top model", summary.topModel || "—"),
    ]),
    withImages.length > 0
      ? section("Gallery", [
          ui.row({ gap: 10, wrap: true }, withImages.slice(0, 24).map((m, i) => {
            const src = imageSource(m)!;
            return ui.frame(
              { key: `moment-img-${m.id ?? i}`, direction: "col", gap: 4, pad: 8, fill: "surface-1", border: "border-weak", radius: 8, w: 150 },
              [
                ui.image({ src, w: 134, h: 86, fit: "cover", radius: 4, placeholder: "surface-2" }),
                ui.text(m.promptExcerpt || m.workspace || "Moment", { size: 11, color: "text-weak", maxLines: 2 }),
                ui.text(`${m.date || "—"} · ${m.imageCount ?? 0} image(s)`, { size: 10, color: "text-weaker" }),
              ],
            );
          })),
        ])
      : section("Gallery", [
          ui.text(
            `Image previews are not embedded in the desktop payload — showing ${moments.length} moment(s) as entries.`,
            { size: 12, color: "text-weak" },
          ),
        ]),
    section("Stories", [
      stories.length === 0
        ? ui.text("No stories in this range.", { size: 12, color: "text-weak" })
        : dataTable(
            [
              { key: "workspace", title: "Workspace", width: "full" },
              { key: "date", title: "Date", width: 110 },
              { key: "model", title: "Model", width: 150 },
              { key: "images", title: "Images", width: 80, align: "end" },
              { key: "loc", title: "AI LoC", width: 80, align: "end" },
            ],
            stories.map((s, i) => ({
              id: `story-${s.sessionId ?? i}-${i}`,
              workspace: s.workspace || "—",
              date: s.date || "—",
              model: s.model || "—",
              images: s.totalImages ?? 0,
              loc: formatNum(s.totalAiLoc),
            })),
            "No stories in this range.",
          ),
    ]),
    section("Moments", [
      dataTable(
        [
          { key: "date", title: "Date", width: 100 },
          { key: "workspace", title: "Workspace", width: 140 },
          { key: "model", title: "Model", width: 140 },
          { key: "images", title: "Images", width: 70, align: "end" },
          { key: "aiLoc", title: "AI LoC", width: 80, align: "end" },
          { key: "prompt", title: "Prompt", width: "full" },
          { key: "files", title: "Edited files", width: 160 },
        ],
        rows,
        "No moments in this range.",
      ),
    ]),
    flags.length > 0
      ? section("Quality Flags", [
          ui.col({ gap: 4 }, flags.map((flag, i) =>
            ui.text(
              `• ${flag.label || flag.kind || "Flag"}${flag.description ? ` — ${flag.description}` : ""}${flag.severity ? ` (${flag.severity})` : ""}`,
              { key: `flag-${i}`, size: 12, color: "text-base", wrap: true },
            ),
          )),
        ])
      : null,
  ]);
}
