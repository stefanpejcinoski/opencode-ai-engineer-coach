import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { WorkflowCluster, WorkflowOptimizationData } from "./data-types";
import { asFiniteNumber, formatNum } from "./format";
import { asArray, asData } from "./page-utils";
import { bulletList, dataTable, emptyState, notice, pageHeader, section, statCard } from "./components";

export function renderSkillsPage(ctx: PageContext): UiNode {
  const d = asData<WorkflowOptimizationData>(ctx.data);
  const clusters = asArray<WorkflowCluster>(d.clusters).filter((c) => c && typeof c === "object");
  const topWorkspaces = asArray<{ name?: string; clusters?: number }>(d.topWorkspaces);
  const visible = clusters.slice(0, 50);

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader(
      "Skill Finder",
      "Discover repeated, workflow-like prompts that could become reusable skills",
    ),
    !ctx.llm
      ? notice(
          "Community skills catalog requires LLM features, which are off on this server. Analysis below runs locally on your filtered prompts; no network calls are made from this GUI.",
          "warning",
        )
      : notice(
          "Community catalog matching (awesome-copilot) is not available in the desktop GUI — analysis runs locally and no network calls are made from this view.",
          "info",
        ),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Workflow clusters", formatNum(clusters.length)),
      statCard("Total repetitions", formatNum(d.totalRepetitions)),
      statCard("Estimated time saved", `${Math.round(asFiniteNumber(d.estimatedTimeSavedMins))} min`),
      statCard("Model-assisted catalog", ctx.llm ? "Available in VS Code host" : "Unavailable", {
        minW: 180,
      }),
    ]),
    topWorkspaces.length > 0
      ? section("Top Workspaces", [
          dataTable(
            [
              { key: "name", title: "Workspace", width: "full" },
              { key: "clusters", title: "Clusters", width: 90, align: "end" },
            ],
            topWorkspaces.map((w, i) => ({ id: `ws-${i}`, name: w.name || "—", clusters: asFiniteNumber(w.clusters) })),
            "No workspace summary.",
          ),
        ])
      : null,
    section(
      "Custom Skill Opportunities",
      clusters.length === 0
        ? [
            emptyState(
              "No repeated patterns found. Try extending the look-back range or selecting a different workspace.",
            ),
          ]
        : [
            ui.text(
              `Showing ${visible.length} of ${clusters.length} cluster(s) — expand a card to inspect examples and the skill draft.`,
              { size: 11, color: "text-weak" },
            ),
            ui.col(
              { gap: 8 },
              visible.map((cluster, index) => {
                const id = String(cluster.id ?? cluster.label ?? `cluster-${index}`);
                const open = ctx.ui.openSkills[id] === true;
                const draft = cluster.skillDraft ?? "";
                const copiedKey = `draft-${id}`;
                return ui.collapsible(
                  {
                    key: `skill-${id}`,
                    title: `${cluster.label || cluster.canonicalPrompt || `Workflow ${index + 1}`}`,
                    open,
                    badge: `${asFiniteNumber(cluster.occurrences)}×`,
                    arrow: "end",
                    onToggle: (event) => ctx.actions.toggleSkill(id, event.open ?? !open),
                  },
                  [
                    ui.row({ gap: 8, wrap: true, align: "center" }, [
                      ui.badge({ text: `${asFiniteNumber(cluster.occurrences)} repetitions`, variant: "accent" }),
                      ui.badge({ text: `${asFiniteNumber(cluster.sessions)} sessions`, variant: "subtle" }),
                      asFiniteNumber(cluster.cancelRate) > 0
                        ? ui.badge({ text: `${Math.round(asFiniteNumber(cluster.cancelRate))}% cancelled`, variant: "warning" })
                        : null,
                      asFiniteNumber(cluster.avgCorrectionTurns) > 0
                        ? ui.text(`avg correction turns ${cluster.avgCorrectionTurns}`, { size: 11, color: "text-weak" })
                        : null,
                    ]),
                    cluster.workspaces && cluster.workspaces.length > 0
                      ? ui.text(`Workspaces: ${cluster.workspaces.join(", ")}`, { size: 11, color: "text-weak", wrap: true })
                      : null,
                    cluster.harnesses && cluster.harnesses.length > 0
                      ? ui.text(`Harnesses: ${cluster.harnesses.join(", ")}`, { size: 11, color: "text-weak", wrap: true })
                      : null,
                    cluster.canonicalPrompt
                      ? ui.text(`Canonical prompt: ${cluster.canonicalPrompt}`, { size: 12, color: "text-base", wrap: true })
                      : null,
                    cluster.examples && cluster.examples.length > 0
                      ? ui.col({ gap: 2 }, [
                          ui.text(`Examples (${cluster.examples.length})`, { size: 11, weight: "semibold", color: "text-weak" }),
                          bulletList(cluster.examples.slice(0, 5).map((ex) => ex)),
                        ])
                      : null,
                    draft
                      ? ui.col({ gap: 6 }, [
                          ui.row({ gap: 8, wrap: true, align: "center" }, [
                            ui.text("Skill draft", { size: 12, weight: "semibold", color: "text-strong" }),
                            ui.button({
                              key: `copy-draft-${id}`,
                              text: ctx.ui.copied[copiedKey] ? "Copied" : "Copy skill draft",
                              size: "small",
                              variant: "outline",
                              icon: "copy",
                              onPress: () => ctx.actions.copyText(copiedKey, draft),
                            }),
                          ]),
                          ui.code({ content: draft, language: "markdown", wrap: true, maxLines: 24 }),
                        ])
                      : ui.text("No skill draft was generated for this cluster.", { size: 11, color: "text-weaker" }),
                    cluster.firstSeen || cluster.lastSeen
                      ? ui.text(
                          `Seen ${cluster.firstSeen ?? "?"} → ${cluster.lastSeen ?? "?"}`,
                          { size: 11, color: "text-weaker" },
                        )
                      : null,
                  ],
                );
              }),
            ),
            clusters.length > visible.length
              ? ui.text(`+${clusters.length - visible.length} more cluster(s) hidden from this view.`, {
                  size: 11,
                  color: "text-weaker",
                })
              : null,
          ],
    ),
  ]);
}
