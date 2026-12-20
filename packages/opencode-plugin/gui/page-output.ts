import ui from "@opencode/ui";
import type { OutputTab, PageContext } from "./app";
import type {
  CodeProductionData,
  OutputData,
  TokenBurndownData,
  TokenUsageData,
} from "./data-types";
import { asFiniteNumber, formatDate, formatNum, pctText, sum, truncate } from "./format";
import { asData } from "./page-utils";
import { dataTable, emptyState, notice, pageHeader, section, statCard } from "./components";

const OUTPUT_TABS: OutputTab[] = ["code", "tokens", "burndown"];

/** ui.chart has no axis formatter, so scale token series and name the unit in the title/legend. */
function chartScale(values: number[]): { divisor: number; suffix: string } {
  const max = Math.max(0, ...values.map((value) => Math.abs(asFiniteNumber(value))));
  if (max >= 1_000_000_000) return { divisor: 1_000_000_000, suffix: "B" };
  if (max >= 1_000_000) return { divisor: 1_000_000, suffix: "M" };
  if (max >= 1_000) return { divisor: 1_000, suffix: "K" };
  return { divisor: 1, suffix: "" };
}

function scaleChartValue(value: number, divisor: number): number {
  return Math.round((asFiniteNumber(value) / divisor) * 100) / 100;
}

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

function codeOutputTab(cp: CodeProductionData): UiNode[] {
  const summary = cp.summary ?? {};
  const byLang = cp.byLanguage ?? {};
  const byWorkspace = cp.byWorkspace ?? {};
  const timeline = cp.dailyTimeline ?? {};
  const langRows = seriesRows(byLang.labels, byLang.aiLoc, byLang.userLoc, "lang");
  const workspaceRows = seriesRows(byWorkspace.labels, byWorkspace.aiLoc, byWorkspace.userLoc, "ws");
  const modelRows = recordRows(cp.dailyByModel, cp.dailyRemovedByModel, "model");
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

  return [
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
  ];
}

function dailyTokenSeries(tokens: TokenUsageData): { labels: string[]; values: number[] } {
  const byWorkspace = tokens.dailyTokensByWorkspace?.byWorkspace ?? {};
  const labels = tokens.dailyTokensByWorkspace?.labels ?? tokens.daily?.labels ?? [];
  const series = Object.values(byWorkspace);
  return {
    labels,
    values: labels.map((_, i) => sum(series.map((values) => asFiniteNumber(values?.[i])))),
  };
}

function tokenUsageTab(tokens: TokenUsageData | undefined): UiNode[] {
  const t = tokens ?? {};
  const totalRequests = asFiniteNumber(t.totalRequests);
  const counted = asFiniteNumber(t.countedRequests);
  const partial = asFiniteNumber(t.partialRequests);
  const pending = asFiniteNumber(t.pendingRequests);
  const noData = asFiniteNumber(t.noDataRequests);
  const finalizable = asFiniteNumber(t.finalizableRequests, totalRequests - pending - noData);
  const missingPct = asFiniteNumber(t.missingPct);
  const input = asFiniteNumber(t.totalInputTokens);
  const output = asFiniteNumber(t.totalOutputTokens);
  const cacheRead = asFiniteNumber(t.totalCacheReadTokens);
  const totalTokens = input + output;

  const approximation = notice(
    "Approximation only. Token usage is estimated from the local OpenCode session data on this machine. It may not be fully accurate — it cannot reflect activity on other devices, cloud-hosted agents, or sources not ingested here. Use it as a workflow optimization signal, not a billing reference.",
    "info",
  );

  if (totalRequests === 0 && counted === 0) {
    return [approximation, emptyState("No token-bearing requests in this period.")];
  }

  const modelEntries = Object.entries(t.costByModel ?? {})
    .map(([model, m]) => ({
      model,
      requests: asFiniteNumber(m.requests),
      input: asFiniteNumber(m.inputTokens),
      output: asFiniteNumber(m.outputTokens),
      total: asFiniteNumber(m.inputTokens) + asFiniteNumber(m.outputTokens),
      cacheRead: asFiniteNumber(m.cacheReadTokens),
      missing: asFiniteNumber(m.finalizableRequests) === 0 ? "N/A" : pctText(m.missingPct),
    }))
    .sort((a, b) => b.total - a.total)
    .map((entry, i) => ({
      id: `token-model-${i}`,
      model: entry.model,
      requests: formatNum(entry.requests),
      input: formatNum(entry.input),
      output: formatNum(entry.output),
      cacheRead: formatNum(entry.cacheRead),
      missing: entry.missing,
    }));

  const topRequests = (t.topRequests ?? []).slice(0, 10).map((r, i) => ({
    id: `token-req-${i}`,
    date: formatDate(r.timestamp),
    model: r.model || "unknown",
    workspace: r.workspace || "—",
    input: formatNum(r.inputTokens),
    output: formatNum(r.outputTokens),
    total: formatNum(asFiniteNumber(r.inputTokens) + asFiniteNumber(r.outputTokens)),
    status: r.status || "—",
    preview: truncate(r.preview, 80) || "—",
  }));

  const daily = dailyTokenSeries(t);
  const dailyScale = chartScale(daily.values);
  const dailyUnit = dailyScale.suffix ? ` (${dailyScale.suffix} tokens)` : "";

  return [
    approximation,
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Total Tokens", formatNum(totalTokens), { tone: "status-info" }),
      statCard("Input Tokens", formatNum(input)),
      statCard("Output Tokens", formatNum(output), { tone: "status-success" }),
      statCard("Cache Read", formatNum(cacheRead)),
      statCard("Requests Counted", `${formatNum(counted)} / ${formatNum(totalRequests)}`),
      statCard("Missing Data", finalizable > 0 ? pctText(missingPct) : "N/A", {
        tone: finalizable > 0 && missingPct > 0 ? "status-warning" : undefined,
      }),
    ]),
    ui.text(
      `Coverage: ${formatNum(counted)} counted · ${formatNum(partial)} partial · ${formatNum(pending)} pending · ${formatNum(noData)} no-data · ${formatNum(finalizable)} finalizable requests`,
      { size: 11, color: "text-weak", wrap: true },
    ),
    section(`Daily Token Usage${dailyUnit}`, [
      daily.labels.length > 0
        ? ui.chart({
            kind: "line",
            labels: daily.labels,
            series: [
              {
                name: `Tokens${dailyScale.suffix ? ` (${dailyScale.suffix})` : ""}`,
                values: daily.values.map((value) => scaleChartValue(value, dailyScale.divisor)),
                color: "accent",
              },
            ],
            height: 170,
          })
        : ui.text("No daily token series in this range.", { size: 12, color: "text-weak" }),
    ]),
    section("By Model", [
      dataTable(
        [
          { key: "model", title: "Model", width: "full" },
          { key: "requests", title: "Requests", width: 80, align: "end" },
          { key: "input", title: "Input Tokens", width: 110, align: "end" },
          { key: "output", title: "Output Tokens", width: 110, align: "end" },
          { key: "cacheRead", title: "Cache Read", width: 110, align: "end" },
          { key: "missing", title: "Missing", width: 80, align: "end" },
        ],
        modelEntries,
        "No per-model token data in this range.",
      ),
    ]),
    section("Top Requests by Token Usage", [
      dataTable(
        [
          { key: "date", title: "Date", width: 90 },
          { key: "model", title: "Model", width: 160 },
          { key: "workspace", title: "Workspace", width: 150 },
          { key: "input", title: "Input", width: 90, align: "end" },
          { key: "output", title: "Output", width: 90, align: "end" },
          { key: "total", title: "Total", width: 90, align: "end" },
          { key: "status", title: "Status", width: 80 },
          { key: "preview", title: "Prompt", width: "full" },
        ],
        topRequests,
        "No top request data in this range.",
      ),
    ]),
  ];
}

function burndownStatusLabel(status: string | undefined, budget: number): string {
  if (budget <= 0) return "No budget set";
  if (status === "on-track") return "On track";
  if (status === "warning") return "Warning";
  if (status === "will-exceed") return "Will exceed budget";
  if (status === "pending-only") return "Pending only";
  if (status === "no-data") return "No data";
  return status || "—";
}

function burndownNoticeTone(status: string | undefined, budget: number): "info" | "warning" | "danger" | "success" {
  if (budget <= 0) return "info";
  if (status === "on-track") return "success";
  if (status === "warning") return "warning";
  if (status === "will-exceed") return "danger";
  return "info";
}

function burndownStatTone(status: string | undefined, budget: number): "status-success" | "status-warning" | "status-danger" | undefined {
  if (budget <= 0) return undefined;
  if (status === "on-track") return "status-success";
  if (status === "warning") return "status-warning";
  if (status === "will-exceed") return "status-danger";
  return undefined;
}

function burndownTab(ctx: PageContext, bd: TokenBurndownData | undefined): UiNode[] {
  const b = bd ?? {};
  const budget = asFiniteNumber(b.budget);
  const consumed = asFiniteNumber(b.consumed);
  const projected = asFiniteNumber(b.projected);
  const labels = b.dailyConsumption?.labels ?? [];
  const cumulative = (b.dailyConsumption?.cumulative ?? []).map((v) => asFiniteNumber(v));
  const projectedLine = (b.projectedLine ?? []).map((v) => asFiniteNumber(v));
  const budgetLine = (b.budgetLine ?? []).map((v) => asFiniteNumber(v));
  const hasChart = labels.length > 0 && (cumulative.length > 0 || projectedLine.length > 0);
  const chartScaler = chartScale([...cumulative, ...projectedLine, ...(budget > 0 ? budgetLine : [])]);
  const unitSuffix = chartScaler.suffix ? ` (${chartScaler.suffix})` : "";
  const series: UiChartSeries[] = [
    { name: `Cumulative${unitSuffix}`, values: cumulative.map((v) => scaleChartValue(v, chartScaler.divisor)), color: "accent" },
    { name: `Projected${unitSuffix}`, values: projectedLine.map((v) => scaleChartValue(v, chartScaler.divisor)), color: "status-warning" },
  ];
  if (budget > 0) {
    series.push({
      name: `Budget${unitSuffix}`,
      values: budgetLine.map((v) => scaleChartValue(v, chartScaler.divisor)),
      color: "status-danger",
    });
  }

  const recommendation =
    budget > 0
      ? b.recommendation || "Track monthly token consumption against your local budget."
      : "Enter a monthly token budget to track overage and safe daily pace. Consumption and projection are shown without a budget.";
  const counted = asFiniteNumber(b.countedRequests);
  const totalRequests = asFiniteNumber(b.totalRequests);
  const missingPct = asFiniteNumber(b.missingPct);

  return [
    notice(
      "Burndown tracks estimated token consumption in the current calendar month against a local monthly token budget. Approximate only — not a billing reference.",
      "info",
    ),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Month", b.currentMonth || "—"),
      statCard("Monthly Budget", budget > 0 ? formatNum(budget) : "Not set"),
      statCard("Consumed", formatNum(consumed), { tone: "status-info" }),
      statCard("Projected", formatNum(projected), { tone: burndownStatTone(b.status, budget) }),
      statCard("Remaining", budget > 0 ? formatNum(Math.max(0, budget - consumed)) : "—"),
      statCard("Safe Daily", budget > 0 && b.safeDailyBudget != null ? formatNum(b.safeDailyBudget) : "—"),
    ]),
    notice(
      `${burndownStatusLabel(b.status, budget)}: ${recommendation}`,
      burndownNoticeTone(b.status, budget),
    ),
    section("Monthly Budget", [
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.col({ gap: 2, grow: 1, minW: 260 }, [
          ui.text("Monthly token budget", { size: 11, color: "text-weak" }),
          ui.field({
            key: "burndown-budget-field",
            editor: ctx.editors.tokenBudget,
            placeholder: budget > 0 ? String(budget) : "e.g. 500000000",
            w: "full",
            onSubmit: () => ctx.actions.saveTokenBudget(ctx.editors.tokenBudget.Text()),
          }),
        ]),
        ui.button({
          key: "burndown-save-button",
          text: "Save budget",
          variant: "primary",
          onPress: () => ctx.actions.saveTokenBudget(ctx.editors.tokenBudget.Text()),
        }),
      ]),
      ctx.ui.tokenBudgetMessage
        ? ui.text(ctx.ui.tokenBudgetMessage, { size: 11, color: "status-success", wrap: true })
        : null,
      ctx.ui.tokenBudgetError
        ? ui.text(ctx.ui.tokenBudgetError, { size: 11, color: "status-danger", wrap: true })
        : null,
      ui.text("Stored locally in ~/.ai-engineer-coach/settings.json.", { size: 11, color: "text-weaker", wrap: true }),
    ]),
    section(`Monthly Token Burndown${chartScaler.suffix ? ` (${chartScaler.suffix} tokens)` : ""}`, [
      hasChart
        ? ui.chart({
            kind: "line",
            labels,
            series,
            height: 220,
          })
        : ui.text("No token consumption for this month.", { size: 12, color: "text-weak" }),
    ]),
    ui.text(
      `Token data: ${formatNum(counted)} of ${formatNum(totalRequests)} request(s) counted${asFiniteNumber(b.finalizableRequests) > 0 ? ` · ${pctText(missingPct)} missing` : ""}.`,
      { size: 11, color: "text-weak", wrap: true },
    ),
  ];
}

export function renderOutputPage(ctx: PageContext): UiNode {
  const d = asData<OutputData>(ctx.data);
  const tab = OUTPUT_TABS.includes(ctx.ui.outputTab) ? ctx.ui.outputTab : "code";
  const body =
    tab === "tokens"
      ? tokenUsageTab(d.tokenUsage)
      : tab === "burndown"
        ? burndownTab(ctx, d.burndown)
        : codeOutputTab(d.codeProduction ?? {});

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Output", "AI code output and token usage over the current filter"),
    ui.tabs({
      key: "output-tabs",
      items: [
        { id: "code", label: "Code Output" },
        { id: "tokens", label: "Token Usage" },
        { id: "burndown", label: "Burndown" },
      ],
      value: tab,
      variant: "pill",
      onChange: (event) => {
        if (OUTPUT_TABS.includes(event.value as OutputTab)) ctx.actions.setOutputTab(event.value as OutputTab);
      },
    }),
    ...body,
  ]);
}
