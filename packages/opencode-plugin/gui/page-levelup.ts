import ui from "@opencode/ui";
import type { LevelTab, PageContext } from "./app";
import type {
  FlowStateData,
  LevelUpData,
  WorkflowOptimizationData,
  WorkflowCluster,
  WorkLifeBalanceResult,
  WorkTypeEntry,
} from "./data-types";
import {
  LINUX_KERNEL_LOC,
  asFiniteNumber,
  buildShareSummary,
  dedupeLanguages,
  formatDuration,
  formatNum,
  formatPct,
  linuxKernels,
  sum,
} from "./format";
import { asArray, asData } from "./page-utils";
import { bulletList, dataTable, emptyState, loadingView, notice, pageHeader, section, statCard } from "./components";

const LEVEL_TABS: LevelTab[] = ["learning", "achievements", "sdlc", "share"];

function workTypeEntries(workTypes: LevelUpData["workTypes"]): { type: string; count: number }[] {
  if (Array.isArray(workTypes)) {
    return asArray<WorkTypeEntry>(workTypes)
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => ({
        type: entry.type ?? entry.workType ?? "other",
        count: asFiniteNumber(entry.count ?? entry.occurrences),
      }))
      .filter((entry) => entry.count > 0);
  }
  if (workTypes && typeof workTypes === "object") {
    return Object.entries(workTypes)
      .map(([type, count]) => ({ type, count: asFiniteNumber(count) }))
      .filter((entry) => entry.count > 0);
  }
  return [];
}

function flowCard(flow: FlowStateData | undefined): UiNode[] {
  return [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Flow score", Math.round(asFiniteNumber(flow?.overallFlowScore))),
      statCard("Avg follow-up", `${asFiniteNumber(flow?.avgFollowUpSec).toFixed(0)}s`),
      statCard("Avg block", formatDuration(asFiniteNumber(flow?.avgBlockMin) * 60_000)),
      statCard("Deep-flow days", `${formatNum(flow?.deepFlowDays)} / ${formatNum(flow?.totalDays)}`),
    ]),
    section("Focus Tips", [
      flow?.suggestions && flow.suggestions.length > 0
        ? bulletList(flow.suggestions.slice(0, 4))
        : ui.text("No focus tips available for this filter.", { size: 12, color: "text-weak" }),
    ]),
  ];
}

function learningTab(ctx: PageContext, d: Partial<LevelUpData>): (UiNode | null)[] {
  const langLabels = d.codeProduction?.byLanguage?.labels ?? [];
  const levelUi = ctx.ui.level;
  const questions = levelUi.quizQuestions;
  const resources = levelUi.resources;
  return [
    !ctx.llm
      ? notice(
          "Learning Center AI quizzes and resources require LLM features, which are off on this server. Local focus tips are shown below.",
          "warning",
        )
      : notice(
          "Generate a short quiz or learning resources from your local OpenCode data with your configured model. Nothing is sent until you press a button.",
          "info",
        ),
    ui.row({ gap: 8, wrap: true, align: "center" }, [
      ui.button({
        key: "levelup-quiz-button",
        text: "Generate quiz",
        variant: "primary",
        disabled: !ctx.llm || levelUi.quizStatus === "loading",
        loading: levelUi.quizStatus === "loading",
        onPress: () => ctx.actions.generateQuiz(),
      }),
      ui.button({
        key: "levelup-resources-button",
        text: "Find learning resources",
        variant: "outline",
        disabled: !ctx.llm || levelUi.resourcesStatus === "loading",
        loading: levelUi.resourcesStatus === "loading",
        onPress: () => ctx.actions.generateResources(),
      }),
    ]),
    levelUi.quizError ? ui.text(levelUi.quizError, { size: 12, color: "status-danger", wrap: true }) : null,
    questions.length > 0
      ? section("Practice Quiz", [
          ui.col({ gap: 8 }, questions.map((q, i) =>
            ui.frame({ key: `quiz-${i}`, direction: "col", gap: 4, pad: 10, fill: "surface-1", border: "border-weak", radius: 8 }, [
              ui.text(`${i + 1}. ${q.question ?? "Question"}`, { size: 12, weight: "semibold", color: "text-strong", wrap: true }),
              ui.text((q.choices ?? []).map((choice, ci) => `${String.fromCharCode(65 + ci)}. ${choice}`).join("   "), { size: 11, color: "text-base", wrap: true }),
              q.explanation ? ui.text(`Answer: ${String.fromCharCode(65 + (q.correctIndex ?? 0))} — ${q.explanation}`, { size: 11, color: "text-weak", wrap: true }) : null,
            ]),
          )),
        ])
      : levelUi.quizStatus === "loading"
        ? loadingView("Generating quiz")
        : null,
    levelUi.resourcesError ? ui.text(levelUi.resourcesError, { size: 12, color: "status-danger", wrap: true }) : null,
    resources.length > 0
      ? section("Learning Resources", [
          ui.col({ gap: 6 }, resources.map((resource, i) =>
            ui.frame(
              {
                key: `resource-${i}`,
                direction: "col",
                gap: 2,
                pad: 10,
                fill: "surface-1",
                border: "border-weak",
                radius: 8,
                cursor: resource.url ? "pointer" : undefined,
                role: resource.url ? "link" : undefined,
                help: resource.url ? "Open in browser" : undefined,
                onPress: resource.url ? () => ctx.actions.openExternal(resource.url ?? "") : undefined,
              },
              [
                ui.row({ gap: 6, wrap: true, align: "center" }, [
                  ui.text(resource.title ?? "Resource", { size: 12, weight: "semibold", color: "text-strong", wrap: true }),
                  resource.type ? ui.badge({ text: resource.type, variant: "subtle" }) : null,
                ]),
                resource.url ? ui.text(`${resource.url} ↗`, { size: 11, color: "status-info", wrap: true }) : null,
                resource.reason ? ui.text(resource.reason, { size: 11, color: "text-weak", wrap: true }) : null,
              ],
            ),
          )),
        ])
      : levelUi.resourcesStatus === "loading"
        ? loadingView("Finding resources")
        : null,
    ...flowCard(d.flowState),
    section("Languages You Code With", [
      langLabels.length === 0
        ? ui.text("No language output in this range.", { size: 12, color: "text-weak" })
        : ui.row({ gap: 6, wrap: true }, dedupeLanguages(langLabels, 12).map((lang, i) =>
            ui.badge({ key: `learn-lang-${i}`, text: lang, variant: "subtle" }),
          )),
    ]),
  ];
}

interface AchievementRow {
  id: string;
  title: string;
  tier: string;
  xp: number;
  description: string;
  unlocked: boolean;
  progress: number;
  progressLabel: string;
}

function threshold(id: string, title: string, tier: string, xp: number, description: string, value: number, target: number, label: (v: number, t: number) => string): AchievementRow {
  const progress = Math.min(100, target > 0 ? (value / target) * 100 : 0);
  return { id, title, tier, xp, description, unlocked: progress >= 100, progress, progressLabel: label(value, target) };
}

function buildAchievements(d: Partial<LevelUpData>): AchievementRow[] {
  const stats = d.stats;
  const cp = d.codeProduction;
  const wlb = d.workLifeBalance ?? undefined;
  const flow = d.flowState;
  const totalAiLoc = asFiniteNumber(cp?.summary?.totalAiLoc);
  const totalSessions = asFiniteNumber(stats?.totalSessions);
  const totalRequests = asFiniteNumber(stats?.totalRequests);
  const maxStreak = asFiniteNumber(wlb?.maxStreak);
  const languages = (cp?.byLanguage?.labels ?? []).length;
  const avgReqs = totalSessions > 0 ? totalRequests / totalSessions : 0;
  const clusters = asArray<WorkflowCluster>(d.workflowOptimization?.clusters).length;
  const flowScore = asFiniteNumber(flow?.overallFlowScore);

  return [
    threshold("linux-1x", "Kernel Hacker", "Gold", 50, "Generated one Linux kernel worth of AI code (27.8M LoC)", totalAiLoc, LINUX_KERNEL_LOC, (v) => `${formatNum(v)} / 27.8M LoC`),
    threshold("linux-5x", "Linus v2", "Diamond", 100, "Generated 5x Linux kernels worth of AI code", totalAiLoc, LINUX_KERNEL_LOC * 5, (v) => linuxKernels(v)),
    threshold("sessions-1k", "Session Marathoner", "Silver", 25, "Started 1,000 coding agent sessions", totalSessions, 1000, (v) => `${formatNum(v)} / 1,000`),
    threshold("requests-10k", "10K Club", "Bronze", 15, "Sent 10,000 requests to AI agents", totalRequests, 10000, (v) => `${formatNum(v)} / 10K`),
    threshold("requests-100k", "The Machine", "Gold", 50, "Sent 100,000 requests to AI agents", totalRequests, 100000, (v) => `${formatNum(v)} / 100K`),
    threshold("streak-7", "Week Warrior", "Bronze", 10, "7-day coding streak with AI", maxStreak, 7, (v) => `${v} / 7 days`),
    threshold("streak-30", "Monthly Machine", "Silver", 30, "30-day coding streak with AI", maxStreak, 30, (v) => `${v} / 30 days`),
    threshold("streak-100", "Centurion", "Diamond", 75, "100-day coding streak with AI", maxStreak, 100, (v) => `${v} / 100 days`),
    threshold("polyglot", "Polyglot", "Silver", 25, "Used AI with 10+ programming languages", languages, 10, (v) => `${v} / 10 languages`),
    threshold("toolsmith", "Toolsmith", "Gold", 40, "Repeated workflows worth turning into skills", clusters, 20, (v) => `${v} / 20 workflows`),
    threshold("pair", "True Pair Programmer", "Silver", 25, "Average 20+ requests per session", avgReqs, 20, (v) => `${v.toFixed(1)} avg reqs/session`),
    threshold("flow-70", "In the Zone", "Gold", 40, "Reached a flow score of 70+", flowScore, 70, (v) => `${Math.round(v)} / 70 flow score`),
    threshold("night-owl", "Night Owl", "Bronze", 15, "500+ prompts you typed between midnight and 5am", asFiniteNumber(wlb?.timeDistribution?.lateNight), 500, (v) => `${formatNum(v)} / 500`),
    threshold("weekend", "Weekend Warrior", "Bronze", 15, "1,000+ prompts you typed on weekends", asFiniteNumber(wlb?.weekendReqs), 1000, (v) => `${formatNum(v)} / 1,000`),
  ];
}

function tierVariant(tier: string): "warning" | "accent" | "neutral" | "subtle" {
  if (tier === "Gold") return "warning";
  if (tier === "Silver") return "accent";
  if (tier === "Diamond") return "accent";
  return "subtle";
}

function achievementsTab(d: Partial<LevelUpData>): (UiNode | null)[] {
  const rows = buildAchievements(d);
  const unlocked = rows.filter((r) => r.unlocked);
  const totalXp = sum(rows.map((r) => r.xp));
  const unlockedXp = sum(unlocked.map((r) => r.xp));
  const cp = d.codeProduction;
  const totalAiLoc = asFiniteNumber(cp?.summary?.totalAiLoc);
  const wlb: WorkLifeBalanceResult | undefined = d.workLifeBalance ?? undefined;
  const stats = d.stats;

  return [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("XP", `${unlockedXp} / ${totalXp}`, { sub: `${unlocked.length} of ${rows.length} unlocked` }),
      statCard("AI Lines of Code", formatNum(totalAiLoc)),
      statCard("Linux Kernels", linuxKernels(totalAiLoc), { sub: "27.8M LoC each" }),
      statCard("Longest Streak", `${wlb?.maxStreak ?? 0}d`, { tone: "status-warning" }),
      statCard("Flow Score", Math.round(asFiniteNumber(d.flowState?.overallFlowScore)), { tone: "status-info" }),
      statCard("Sessions", formatNum(stats?.totalSessions)),
      statCard("Requests", formatNum(stats?.totalRequests)),
    ]),
    section("Achievements", [
      ui.col({ gap: 8 }, rows.map((row) =>
        ui.frame(
          {
            key: `ach-${row.id}`,
            direction: "col",
            gap: 4,
            pad: 10,
            fill: "surface-1",
            border: "border-weak",
            radius: 8,
          },
          [
            ui.row({ gap: 8, wrap: true, align: "center" }, [
              ui.badge({ text: row.unlocked ? "Unlocked" : "Locked", variant: row.unlocked ? "success" : "subtle" }),
              ui.text(row.title, { size: 13, weight: "semibold", color: row.unlocked ? "text-strong" : "text-weak" }),
              ui.badge({ text: row.tier, variant: tierVariant(row.tier) }),
              ui.text(`${row.xp} XP`, { size: 11, color: "text-weak" }),
              ui.spacer({ grow: 1 }),
              ui.text(row.progressLabel, { size: 11, color: "text-weak" }),
            ]),
            ui.text(row.description, { size: 11, color: "text-weaker", wrap: true }),
            ui.progressBar({
              value: row.progress,
              max: 100,
              height: 4,
              tone: row.unlocked ? "success" : "accent",
              label: `${row.title} progress`,
            }),
          ],
        ),
      )),
    ]),
  ];
}

function sdlcTab(ctx: PageContext, d: Partial<LevelUpData>): (UiNode | null)[] {
  const entries = workTypeEntries(d.workTypes);
  const totalTurns = sum(entries.map((e) => e.count));
  const byType = new Map(entries.map((e) => [e.type.toLowerCase(), e.count]));
  const workflows: WorkflowOptimizationData = d.workflowOptimization ?? {};
  const clusters = asArray<WorkflowCluster>(workflows.clusters);
  const usedTypes = entries.length;
  let score = 0;
  if ((byType.get("code review") ?? 0) > 0) score += 15;
  if ((byType.get("test") ?? 0) > 0) score += 15;
  if ((byType.get("docs") ?? 0) > 0) score += 10;
  if ((byType.get("config") ?? 0) > 0) score += 10;
  if (usedTypes >= 5) score += 10;
  else if (usedTypes >= 3) score += 5;
  if (clusters.length > 0) score += 10;
  const scoreLabelText = score >= 70 ? "Excellent" : score >= 40 ? "Good" : "Needs Improvement";
  const insights = d.insights;

  const typeRows = entries
    .slice()
    .sort((a, b) => b.count - a.count)
    .map((entry, i) => ({
      id: `wt-${entry.type}-${i}`,
      type: entry.type,
      count: entry.count,
      share: totalTurns > 0 ? formatPct((entry.count / totalTurns) * 100) : "0%",
    }));

  const workflowRows = clusters.slice(0, 10).map((cluster, i) => ({
    id: `sdlc-wf-${cluster.id ?? i}-${i}`,
    label: cluster.label || cluster.id || `Workflow ${i + 1}`,
    occurrences: asFiniteNumber(cluster.occurrences),
    sessions: asFiniteNumber(cluster.sessions),
  }));

  const intentEntries = Object.entries(insights?.intentClassification?.distribution ?? {});
  const intentRows = intentEntries.map(([intent, count], i) => ({
    id: `intent-${i}`,
    intent,
    count: asFiniteNumber(count),
  }));

  return [
    entryNotice(entries.length === 0),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Agentic SDLC Score", `${score}`, { sub: scoreLabelText, tone: score >= 70 ? "status-success" : score >= 40 ? "status-warning" : "status-danger" }),
      statCard("Total Sessions", formatNum(d.stats?.totalSessions)),
      statCard("Work Types Used", `${usedTypes}`, { sub: `${formatNum(totalTurns)} classified turns` }),
      statCard("Workflow Clusters", formatNum(clusters.length)),
      statCard("Estimated Time Saved", `${Math.round(asFiniteNumber(workflows.estimatedTimeSavedMins))} min`),
    ]),
    section("Work Type Distribution", [
      totalTurns > 0
        ? ui.chart({
            kind: "bar",
            labels: typeRows.map((row) => row.type),
            series: [{ name: "Turns", values: typeRows.map((row) => asFiniteNumber(row.count)), color: "accent" }],
            height: 160,
          })
        : null,
      dataTable(
        [
          { key: "type", title: "Work type", width: "full" },
          { key: "count", title: "Turns", width: 90, align: "end" },
          { key: "share", title: "Share", width: 80, align: "end" },
        ],
        typeRows,
        "No work type distribution in this payload.",
      ),
    ]),
    section("Workflows & MCP", [
      ui.text(
        `${formatNum(workflows.totalRepetitions)} repeated prompt(s) across ${clusters.length} cluster(s) · est. ${Math.round(asFiniteNumber(workflows.estimatedTimeSavedMins))} min saved.`,
        { size: 12, color: "text-weak" },
      ),
      dataTable(
        [
          { key: "label", title: "Workflow cluster", width: "full" },
          { key: "occurrences", title: "Occurrences", width: 100, align: "end" },
          { key: "sessions", title: "Sessions", width: 90, align: "end" },
        ],
        workflowRows,
        "No workflow clusters in this range.",
      ),
      dataTable(
        [
          { key: "label", title: "MCP server", width: "full" },
          { key: "category", title: "Category", width: 150 },
          { key: "toolCalls", title: "Tool calls", width: 90, align: "end" },
        ],
        (d.mcpServers ?? []).map((server, i) => ({
          id: `mcp-${server.id ?? i}-${i}`,
          label: server.label || server.id || "MCP server",
          category: server.category || "Other",
          toolCalls: asFiniteNumber(server.toolCalls),
        })),
        "No MCP server tool calls in this range.",
      ),
    ]),
    section("Repository Scan", [
      dataTable(
        [
          { key: "workspace", title: "Workspace", width: "full" },
          { key: "branch", title: "Branch", width: 120 },
          { key: "git", title: "Git", width: 70 },
          { key: "agents", title: "AGENTS.md", width: 90 },
          { key: "languages", title: "Detected stack", width: 180 },
        ],
        (d.repos ?? []).map((repo, i) => ({
          id: `repo-${repo.workspaceId ?? i}-${i}`,
          workspace: repo.workspaceName || repo.rootPath || "—",
          branch: repo.branch || "—",
          git: repo.isGitRepo ? "yes" : "no",
          agents: repo.hasAgentsMd ? "yes" : "no",
          languages: (repo.languages ?? []).join(", ") || "—",
        })),
        "No repository scan data available.",
      ),
    ]),
    insights
      ? section("SDLC Insights", [
          ui.row({ gap: 12, wrap: true, align: "stretch" }, [
            statCard("Spec-driven rate", insights.specDriven?.specDrivenRate != null ? formatPct(insights.specDriven.specDrivenRate) : "Not reported"),
            statCard("Review ratio", insights.productionReview?.reviewRatio != null ? formatPct(insights.productionReview.reviewRatio) : "Not reported"),
            statCard("Prompt maturity", insights.promptMaturity?.overallGrade || "Not reported", {
              sub: insights.promptMaturity?.score != null ? `Score ${Math.round(insights.promptMaturity.score)}` : undefined,
            }),
            statCard("Migration readiness", insights.migrationReadiness?.readinessScore != null ? `${Math.round(insights.migrationReadiness.readinessScore)}/100` : "Not reported"),
            statCard("Burnout risk", insights.sustainablePace?.burnoutRisk || "Not reported"),
          ]),
          intentRows.length > 0
            ? dataTable(
                [
                  { key: "intent", title: "Session intent", width: "full" },
                  { key: "count", title: "Sessions", width: 90, align: "end" },
                ],
                intentRows,
                "No intent classification data.",
              )
            : null,
          insights.sustainablePace?.alerts && insights.sustainablePace.alerts.length > 0
            ? bulletList(insights.sustainablePace.alerts)
            : null,
        ])
      : null,
  ];
}

function entryNotice(empty: boolean): UiNode | null {
  if (!empty) return null;
  return notice("Work type classification was not included in the Level Up payload for this filter.", "info");
}

function shareTab(ctx: PageContext, d: Partial<LevelUpData>): (UiNode | null)[] {
  const cp = d.codeProduction;
  const summary = cp?.summary ?? {};
  const totalAiLoc = asFiniteNumber(summary.totalAiLoc);
  const maxStreak = asFiniteNumber(d.workLifeBalance?.maxStreak);
  const flowScore = Math.round(asFiniteNumber(d.flowState?.overallFlowScore));
  const sessions = asFiniteNumber(d.stats?.totalSessions);
  const requests = asFiniteNumber(d.stats?.totalRequests);
  const dailyLabels = d.dailyActivity?.labels ?? [];
  const dailyValues = d.dailyActivity?.values ?? [];
  const activeDays = dailyValues.filter((v) => asFiniteNumber(v) > 0).length;
  const firstDay = dailyLabels[0] ?? "Unknown";
  const topLanguages = dedupeLanguages(cp?.byLanguage?.labels, 5);
  const summaryText = buildShareSummary({ aiLoc: totalAiLoc, sessions, requests, maxStreak, flowScore, topLanguages });
  const copiedKey = "share-summary";

  return [
    ui.frame(
      { direction: "col", gap: 10, pad: 16, fill: "surface-1", border: "border-weak", radius: 10, minW: 320 },
      [
        ui.row({ gap: 8, wrap: true, align: "center" }, [
          ui.text("Agentic Engineering Stats", { size: 18, weight: "semibold", color: "text-strong" }),
          maxStreak >= 7 ? ui.badge({ text: `${maxStreak}d streak`, variant: "warning" }) : null,
        ]),
        ui.text(`Since ${firstDay} · ${activeDays} active day(s)`, { size: 12, color: "text-weak" }),
        ui.row({ gap: 12, wrap: true, align: "stretch" }, [
          statCard("AI Lines of Code", formatNum(totalAiLoc), { tone: "status-success" }),
          statCard("Sessions", formatNum(sessions)),
          statCard("Flow Score", String(flowScore), { tone: "status-info" }),
          statCard("Requests", formatNum(requests), { tone: "status-info" }),
          statCard("Best Streak", `${maxStreak}d`, { tone: "status-warning" }),
          statCard("Active Days", String(activeDays)),
        ]),
        ui.row({ gap: 6, wrap: true, align: "center" }, [
          ui.text("Top Languages", { size: 11, color: "text-weak" }),
          topLanguages.length > 0
            ? ui.row({ gap: 6, wrap: true }, topLanguages.map((lang, i) =>
                ui.badge({ key: `share-lang-${i}`, text: lang, variant: "accent" }),
              ))
            : ui.text("—", { size: 11, color: "text-weaker" }),
        ]),
      ],
    ),
    ui.row({ gap: 8, wrap: true, align: "center" }, [
      ui.button({
        key: "share-copy-button",
        text: ctx.ui.copied[copiedKey] ? "Copied summary" : "Copy summary",
        icon: "copy",
        variant: "primary",
        onPress: () => ctx.actions.copyText(copiedKey, summaryText),
      }),
      ui.button({
        key: "share-download-button",
        text: "Download PNG card",
        icon: "download",
        variant: "outline",
        disabled: ctx.ui.level.shareStatus === "loading",
        loading: ctx.ui.level.shareStatus === "loading",
        onPress: () => ctx.actions.exportShareCard(),
      }),
    ]),
    ctx.ui.level.shareMessage ? ui.text(ctx.ui.level.shareMessage, { size: 11, color: "status-success", wrap: true }) : null,
    ctx.ui.level.shareError ? ui.text(ctx.ui.level.shareError, { size: 11, color: "status-danger", wrap: true }) : null,
    section("Summary Text", [
      ui.code({ content: summaryText, language: "markdown", wrap: true, maxLines: 12 }),
    ]),
  ];
}

export function renderLevelUpPage(ctx: PageContext): UiNode {
  const d = asData<LevelUpData>(ctx.data);
  const tab = ctx.ui.levelTab;
  const body =
    tab === "achievements"
      ? achievementsTab(d)
      : tab === "sdlc"
        ? sdlcTab(ctx, d)
        : tab === "share"
          ? shareTab(ctx, d)
          : learningTab(ctx, d);

  const hasData = Object.entries(d).some(
    ([key, value]) => key !== "mcpServers" && key !== "repos" && value != null,
  );
  if (!hasData) {
    return ui.col({ gap: 16, grow: 1 }, [
      pageHeader("Level Up", "Learning, achievements, agentic SDLC and sharing"),
      emptyState("No Level Up data available for this filter."),
    ]);
  }

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Level Up", "Grow your agentic engineering practice"),
    ui.tabs({
      key: "levelup-tabs",
      items: [
        { id: "learning", label: "Learning" },
        { id: "achievements", label: "Achievements" },
        { id: "sdlc", label: "Agentic SDLC" },
        { id: "share", label: "Share" },
      ],
      value: tab,
      variant: "pill",
      onChange: (event) => {
        if (LEVEL_TABS.includes(event.value as LevelTab)) ctx.actions.setLevelTab(event.value as LevelTab);
      },
    }),
    ...body,
  ]);
}
