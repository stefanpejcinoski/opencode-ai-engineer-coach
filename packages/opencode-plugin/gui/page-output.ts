import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { CodeProductionData, OutputData } from "./data-types";
import { asFiniteNumber, formatNum, sum } from "./format";
import { asData } from "./page-utils";
import { dataTable, pageHeader, section, statCard, notice } from "./components";

function seriesRows(
  labels: string[] | undefined,
  aiLoc: number[] | undefined,
  userLoc: number[] | undefined,
  prefix: string,
): Record<string, any>[] {
  const list = labels ?? [];
  return list.map((label, i) => ({
    id: `${prefix}-${i}`,
    name: label || "—",
    aiLoc: formatNum(asFiniteNumber(aiLoc?.[i])),
    userLoc: formatNum(asFiniteNumber(userLoc?.[i])),
    aiLocRaw: asFiniteNumber(aiLoc?.[i]),
  }));
}

function recordTotals(record: Record<string, number[]> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!record) return out;
  for (const [key, values] of Object.entries(record)) {
    out[key] = sum(Array.isArray(values) ? values : []);
  }
  return out;
}

function recordRows(
  gross: Record<string, number[]> | undefined,
  removed: Record<string, number[]> | undefined,
  prefix: string,
): Record<string, any>[] {
  const grossTotals = recordTotals(gross);
  const removedTotals = recordTotals(removed);
  const keys = [...new Set([...Object.keys(grossTotals), ...Object.keys(removedTotals)])];
  return keys
    .map((key) => ({ key, gross: grossTotals[key] ?? 0, removed: removedTotals[key] ?? 0 }))
    .sort((a, b) => b.gross - a.gross)
    .map((entry, i) => ({
      id: `${prefix}-${i}`,
      name: entry.key || "unknown",
      gross: formatNum(entry.gross),
      removed: formatNum(entry.removed),
      net: formatNum(entry.gross - entry.removed),
    }));
}

export function renderOutputPage(ctx: PageContext): UiNode {
  const d = asData<OutputData>(ctx.data);
  const cp: CodeProductionData = d.codeProduction ?? {};
  const summary = cp.summary ?? {};
  const byLang = cp.byLanguage ?? {};
  const byWorkspace = cp.byWorkspace ?? {};
  const timeline = cp.dailyTimeline ?? {};
  const langRows = seriesRows(byLang.labels, byLang.aiLoc, byLang.userLoc, "lang");
  const workspaceRows = seriesRows(byWorkspace.labels, byWorkspace.aiLoc, byWorkspace.userLoc, "ws");
  const modelRows = recordRows(cp.dailyByModel, cp.dailyRemovedByModel, "model");
  const harnessRows = recordRows(cp.dailyByHarness, cp.dailyRemovedByHarness, "harness");
  const timelineLabels = timeline.labels ?? [];
  const dailyRows = timelineLabels
    .map((label, i) => ({ label, i }))
    .slice(-31)
    .reverse()
    .map(({ label, i }) => {
      const ai = asFiniteNumber(timeline.aiLoc?.[i]);
      const removed = asFiniteNumber(timeline.removedLoc?.[i]);
      return {
        id: `day-${i}`,
        date: label,
        aiLoc: formatNum(ai),
        removed: formatNum(removed),
        userLoc: formatNum(asFiniteNumber(timeline.userLoc?.[i])),
        net: formatNum(ai - removed),
      };
    });
  const hasTimeline =
    timelineLabels.length > 0 && ((timeline.aiLoc?.length ?? 0) > 0 || (timeline.removedLoc?.length ?? 0) > 0);

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Output", "AI code output over the current filter"),
    notice(
      "Token Usage & Burndown are hidden in this build — these features are disabled until reported numbers can be validated against billing data.",
      "info",
    ),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("AI-Generated LoC", formatNum(summary.totalAiLoc), { tone: "status-info" }),
      statCard("Net AI LoC", formatNum(summary.totalNetAiLoc), { tone: "status-success" }),
      statCard("User LoC", formatNum(summary.totalUserLoc)),
      statCard("Removed AI LoC", formatNum(summary.totalRemovedAiLoc), { tone: "status-danger" }),
      statCard("AI blocks", formatNum(summary.aiBlocks)),
    ]),
    section("Daily Output", [
      hasTimeline
        ? ui.chart({
            kind: "line",
            labels: timelineLabels,
            series: [
              { name: "AI LoC", values: (timeline.aiLoc ?? []).map((v) => asFiniteNumber(v)), color: "accent" },
              { name: "Removed", values: (timeline.removedLoc ?? []).map((v) => asFiniteNumber(v)), color: "status-danger" },
              { name: "User LoC", values: (timeline.userLoc ?? []).map((v) => asFiniteNumber(v)), color: "status-success" },
            ],
            height: 170,
          })
        : ui.text("No daily output timeline in this range.", { size: 12, color: "text-weak" }),
      dataTable(
        [
          { key: "date", title: "Day", width: "full" },
          { key: "aiLoc", title: "AI LoC", width: 90, align: "end" },
          { key: "removed", title: "Removed", width: 90, align: "end" },
          { key: "net", title: "Net AI LoC", width: 100, align: "end" },
          { key: "userLoc", title: "User LoC", width: 90, align: "end" },
        ],
        dailyRows,
        "No daily output rows in this range.",
      ),
    ]),
    section("By Language", [
      dataTable(
        [
          { key: "name", title: "Language", width: "full" },
          { key: "aiLoc", title: "AI LoC", width: 100, align: "end" },
          { key: "userLoc", title: "User LoC", width: 100, align: "end" },
        ],
        langRows,
        "No language breakdown in this range.",
      ),
    ]),
    section("By Workspace", [
      dataTable(
        [
          { key: "name", title: "Workspace", width: "full" },
          { key: "aiLoc", title: "AI LoC", width: 100, align: "end" },
          { key: "userLoc", title: "User LoC", width: 100, align: "end" },
        ],
        workspaceRows,
        "No workspace breakdown in this range.",
      ),
    ]),
    section("By Model", [
      dataTable(
        [
          { key: "name", title: "Model", width: "full" },
          { key: "gross", title: "AI LoC", width: 100, align: "end" },
          { key: "removed", title: "Removed", width: 100, align: "end" },
          { key: "net", title: "Net", width: 100, align: "end" },
        ],
        modelRows,
        "No per-model output data in this range.",
      ),
    ]),
    section("By Harness", [
      dataTable(
        [
          { key: "name", title: "Harness", width: "full" },
          { key: "gross", title: "AI LoC", width: 100, align: "end" },
          { key: "removed", title: "Removed", width: 100, align: "end" },
          { key: "net", title: "Net", width: 100, align: "end" },
        ],
        harnessRows,
        "No per-harness output data in this range.",
      ),
    ]),
  ]);
}
