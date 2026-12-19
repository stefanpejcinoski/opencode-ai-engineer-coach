import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type {
  AntiPattern,
  DashboardData,
  DailyActivity,
  RecommendationResult,
  WorkflowCluster,
  WorkLifeBalanceResult,
} from "./data-types";
import {
  asFiniteNumber,
  formatNum,
  practiceGroupLabel,
  scoreLabel,
  scoreTone,
  sum,
  trendLabel,
} from "./format";
import { asArray, asData, toneForSeverity } from "./page-utils";
import { bulletList, dataTable, emptyState, pageHeader, section, statCard } from "./components";

function practiceCards(groupScores: NonNullable<DashboardData["antiPatterns"]>["groupScores"], navigate: PageContext["actions"]["navigate"]): UiNode[] {
  const scores = groupScores ?? [];
  if (scores.length === 0) return [emptyState("No practice scores yet for this filter.")];
  return scores.map((group) => {
    const failed = group.failedRules ?? [];
    const improvements = group.improvements ?? [];
    const insight =
      improvements.length > 0
        ? improvements.slice(0, 2).join(" ")
        : group.topIssue
          ? group.topIssue
          : (group.patternCount ?? 0) > 0
            ? `${group.patternCount} finding(s)`
            : failed.length > 0
              ? ""
              : "No issues detected";
    return ui.frame(
      {
        key: `score-${group.group}`,
        direction: "col",
        gap: 4,
        pad: 12,
        minW: 170,
        grow: 1,
        fill: "surface-1",
        border: "border-weak",
        radius: 8,
        cursor: "pointer",
        onPress: () => navigate("anti-patterns", group.group),
      },
      [
        ui.row({ gap: 8, align: "center", wrap: true }, [
          ui.text(String(Math.round(asFiniteNumber(group.score))), {
            size: 20,
            weight: "semibold",
            color: scoreTone(group.score),
          }),
          ui.text("/100", { size: 11, color: "text-weak" }),
          ui.text(practiceGroupLabel(group.group), { size: 13, weight: "semibold", color: "text-strong" }),
        ]),
        ui.text(scoreLabel(group.score), { size: 11, color: scoreTone(group.score) }),
        ui.row({ gap: 6, wrap: true }, [
          ui.badge({ text: trendLabel(group.wowPct, "WoW"), variant: "subtle" }),
          ui.badge({ text: trendLabel(group.momPct, "MoM"), variant: "subtle" }),
        ]),
        failed.length > 0
          ? ui.text(
              `Incomplete: ${failed.length} rule${failed.length === 1 ? "" : "s"} not evaluated (${failed.map((f) => f.ruleName ?? f.ruleId ?? "rule").join(", ")})`,
              { size: 11, color: "status-warning", wrap: true },
            )
          : null,
        insight ? ui.text(insight, { size: 11, color: "text-weak", wrap: true, maxLines: 3 }) : null,
      ],
    );
  });
}

function dailyActivityView(daily: DailyActivity | undefined): UiNode {
  const labels = daily?.labels ?? [];
  const values = daily?.values ?? [];
  if (labels.length === 0 || values.length === 0) {
    return emptyState("No daily activity in this range.");
  }
  return ui.col({ gap: 8 }, [
    ui.chart({
      kind: "bar",
      labels,
      series: [{ name: "Requests", values, color: "accent" }],
      height: 170,
    }),
    ui.text(
      `Total requests: ${formatNum(sum(values))} · AI LoC: ${formatNum(sum(daily?.loc))} · Active days: ${labels.length}`,
      { size: 11, color: "text-weak" },
    ),
  ]);
}

function weakest(workLifeBalance: WorkLifeBalanceResult | null | undefined): string {
  if (!workLifeBalance) return "No work-life balance data.";
  return `Score ${Math.round(asFiniteNumber(workLifeBalance.score))} · longest streak ${workLifeBalance.maxStreak ?? 0}d · weekend share ${
    workLifeBalance.weekendRatio != null ? `${Math.round(workLifeBalance.weekendRatio * 100)}%` : "—"
  }`;
}

function findingsTable(patterns: AntiPattern[]): UiNode {
  const sorted = [...patterns].sort((a, b) => asFiniteNumber(b.occurrences) - asFiniteNumber(a.occurrences)).slice(0, 6);
  const rows = sorted.map((p, i) => ({
    id: `${p.id ?? "pattern"}-${i}`,
    name: p.name ?? p.id ?? "Finding",
    group: practiceGroupLabel(p.group),
    severity: p.severity ?? "low",
    occurrences: asFiniteNumber(p.occurrences),
  }));
  return dataTable(
    [
      { key: "name", title: "Finding", width: "full" },
      { key: "group", title: "Practice", width: 140 },
      { key: "severity", title: "Severity", width: 80 },
      { key: "occurrences", title: "Occurrences", width: 90, align: "end" },
    ],
    rows,
    "No anti-pattern findings for this filter.",
  );
}

function recommendationsView(recommendations: RecommendationResult[]): UiNode {
  if (recommendations.length === 0) return emptyState("No recommendations for this filter.");
  return ui.col(
    { gap: 6 },
    recommendations.slice(0, 4).map((rec, index) =>
      ui.frame(
        { key: `rec-${rec.checkId ?? index}`, direction: "col", gap: 2, pad: 10, fill: "surface-1", border: "border-weak", radius: 8 },
        [
          ui.row({ gap: 6, align: "center", wrap: true }, [
            ui.text(rec.name ?? rec.checkId ?? "Recommendation", { size: 12, weight: "semibold", color: "text-strong" }),
            ui.badge({ text: rec.status ?? "info", variant: rec.status === "critical" ? "danger" : rec.status === "good" ? "success" : "warning" }),
            rec.score != null ? ui.text(`${Math.round(rec.score)}/100`, { size: 11, color: "text-weak" }) : null,
          ]),
          rec.finding ? ui.text(rec.finding, { size: 12, color: "text-base", wrap: true }) : null,
          rec.recommendation ? ui.text(rec.recommendation, { size: 11, color: "text-weak", wrap: true }) : null,
        ],
      ),
    ),
  );
}

function workflowPreview(workflows: DashboardData["workflows"]): { clusters: WorkflowCluster[]; totalRepetitions?: number; savedMins?: number } {
  if (Array.isArray(workflows)) return { clusters: workflows };
  if (!workflows || typeof workflows !== "object") return { clusters: [] };
  return {
    clusters: asArray<WorkflowCluster>(workflows.clusters),
    totalRepetitions: workflows.totalRepetitions,
    savedMins: workflows.estimatedTimeSavedMins,
  };
}

export function renderDashboardPage(ctx: PageContext): UiNode {
  const d = asData<DashboardData>(ctx.data);
  const stats = d.stats ?? { totalSessions: 0, totalWorkspaces: 0, totalRequests: 0 };
  const patterns = asArray<AntiPattern>(d.antiPatterns?.patterns);
  const groupScores = d.antiPatterns?.groupScores ?? [];
  const scoreAvg = groupScores.length
    ? Math.round(sum(groupScores.map((g) => asFiniteNumber(g.score))) / groupScores.length)
    : 0;
  const daily = d.dailyActivity;
  const harness = d.harnessBreakdown;
  const workspaces = d.workspaceBreakdown;
  const workflows = workflowPreview(d.workflows);
  const recs = asArray<RecommendationResult>(d.recommendations);

  const harnessRows = (harness?.labels ?? []).map((label, i) => ({
    id: `harness-${i}`,
    harness: label,
    sessions: asFiniteNumber(harness?.sessions?.[i]),
    requests: asFiniteNumber(harness?.requests?.[i]),
  }));
  const workspaceRowsData = (workspaces?.labels ?? []).map((label, i) => ({
    id: `workspace-${i}`,
    workspace: label,
    requests: asFiniteNumber(workspaces?.values?.[i]),
  }));

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Dashboard", `Overview for the current filter${groupScores.length ? ` · average practice score ${scoreAvg}/100` : ""}`),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Sessions", formatNum(stats.totalSessions)),
      statCard("Requests", formatNum(stats.totalRequests)),
      statCard("Workspaces", formatNum(stats.totalWorkspaces)),
      statCard("AI LoC", formatNum(sum(daily?.loc))),
    ]),
    section("Practice Scores", [
      ui.row({ gap: 12, wrap: true, align: "stretch" }, practiceCards(groupScores, ctx.actions.navigate)),
      ui.row({ gap: 8, align: "center", wrap: true }, [
        ui.button({
          text: "View all anti-patterns",
          size: "small",
          variant: "ghost",
          onPress: () => ctx.actions.navigate("anti-patterns"),
        }),
        ui.button({
          text: "Open Rules",
          size: "small",
          variant: "ghost",
          onPress: () => ctx.actions.navigate("rules"),
        }),
      ]),
    ]),
    section("Top Anti-Pattern Findings", [
      findingsTable(patterns),
      ui.text(`Total occurrences: ${formatNum(d.antiPatterns?.totalOccurrences)}`, { size: 11, color: "text-weak" }),
    ]),
    section("Recommendations", [recommendationsView(recs)]),
    section("Daily Activity", [dailyActivityView(daily)]),
    section("Breakdowns", [
      ui.row({ gap: 12, wrap: true, align: "start" }, [
        ui.col({ gap: 6, grow: 1, minW: 240 }, [
          ui.text("Requests by Harness", { size: 12, weight: "semibold", color: "text-strong" }),
          dataTable(
            [
              { key: "harness", title: "Harness", width: "full" },
              { key: "sessions", title: "Sessions", width: 80, align: "end" },
              { key: "requests", title: "Requests", width: 80, align: "end" },
            ],
            harnessRows,
            "No harness breakdown available.",
          ),
        ]),
        ui.col({ gap: 6, grow: 1, minW: 240 }, [
          ui.text("Top Workspaces by Requests", { size: 12, weight: "semibold", color: "text-strong" }),
          dataTable(
            [
              { key: "workspace", title: "Workspace", width: "full" },
              { key: "requests", title: "Requests", width: 90, align: "end" },
            ],
            workspaceRowsData,
            "No workspace breakdown available.",
          ),
        ]),
      ]),
    ]),
    section(
      "Workflow & Skill Suggestions",
      [
        workflowPreviewSection(workflows, ctx),
      ],
      {
        actions: [
          ui.button({
            text: "Open Skill Finder",
            size: "small",
            variant: "ghost",
            onPress: () => ctx.actions.navigate("skills"),
          }),
        ],
      },
    ),
    section("Work-Life Balance", [ui.text(weakest(d.workLifeBalance), { size: 12, color: "text-weak" })]),
  ]);
}

function workflowPreviewSection(
  workflows: { clusters: WorkflowCluster[]; totalRepetitions?: number; savedMins?: number },
  ctx: PageContext,
): UiNode {
  if (workflows.clusters.length === 0) return emptyState("No repeated workflow suggestions yet.");
  return ui.col({ gap: 6 }, [
    ui.text(
      `${workflows.clusters.length} cluster(s) · ${formatNum(workflows.totalRepetitions)} repetitions${workflows.savedMins != null ? ` · est. ${Math.round(workflows.savedMins)} min saved` : ""}`,
      { size: 11, color: "text-weak" },
    ),
    ...workflows.clusters.slice(0, 3).map((cluster, index) =>
      ui.frame(
        { key: `wf-${cluster.id ?? index}`, direction: "col", gap: 2, pad: 10, fill: "surface-1", border: "border-weak", radius: 8 },
        [
          ui.text(cluster.label ?? cluster.id ?? "Workflow cluster", { size: 12, weight: "semibold", color: "text-strong", wrap: true }),
          ui.text(
            `${cluster.occurrences ?? 0} repetitions · ${cluster.sessions ?? 0} sessions${cluster.cancelRate ? ` · ${cluster.cancelRate}% cancelled` : ""}`,
            { size: 11, color: "text-weak" },
          ),
          cluster.examples && cluster.examples.length > 0
            ? ui.text(`e.g. ${cluster.examples[0]}`, { size: 11, color: "text-weaker", truncate: true })
            : null,
        ],
      ),
    ),
    workflows.clusters.length > 3
      ? ui.text(`+${workflows.clusters.length - 3} more in Skill Finder`, { size: 11, color: "text-weaker" })
      : null,
  ]);
}
