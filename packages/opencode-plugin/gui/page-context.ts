import ui from "@opencode/ui";
import type { ContextTab, PageContext } from "./app";
import type {
  AntiPattern,
  ConfigHealthData,
  ContextHealthData,
  ContextManagementData,
  ContextProvisionScore,
  HarnessPromptCache,
  PromptCacheData,
  TokenTypesData,
  TokenTypesSource,
  WorkspaceConfigHealth,
  WorkspaceContextScore,
} from "./data-types";
import { asFiniteNumber, formatNum, pctText, practiceGroupLabel } from "./format";
import { asArray, asData } from "./page-utils";
import { bulletList, dataTable, emptyState, notice, pageHeader, section, statCard } from "./components";

const TAB_IDS: ContextTab[] = ["quality", "management", "cache", "token-types"];

function antiPatternRows(patterns: AntiPattern[] | undefined): Record<string, any>[] {
  return asArray<AntiPattern>(patterns)
    .filter((p) => p && typeof p === "object")
    .map((p, i) => ({
      id: `${p.id ?? "pattern"}-${i}`,
      name: p.name || p.id || "Finding",
      group: practiceGroupLabel(p.group),
      severity: p.severity || "—",
      occurrences: asFiniteNumber(p.occurrences),
      suggestion: p.suggestion || "",
    }));
}

type CompositionEntry = {
  breakdown?: {
    slices?: { category?: string; pct?: number; tokens?: number | null }[];
    weighting?: string;
    avgPromptTokens?: number | null;
  } | null;
};

function compositionSummary(entry: CompositionEntry | undefined): string {
  const slices = entry?.breakdown?.slices ?? [];
  if (slices.length === 0) return "No composition recorded";
  return slices
    .filter((slice) => asFiniteNumber(slice.pct) > 0)
    .map((slice) => `${slice.category ?? "other"} ${pctText(slice.pct)}`)
    .join(" · ");
}

function qualityTab(ctx: PageContext, d: Partial<ContextHealthData>): (UiNode | null)[] {
  const config: ConfigHealthData = d.configHealth ?? {};
  const workspaces = asArray<WorkspaceConfigHealth>(config.workspaces).filter((w) => w && typeof w === "object");
  const provisionEntries = Object.entries(config.contextProvisionByHarness ?? {}) as [string, ContextProvisionScore][];
  const signals = asArray<{ id?: string; label?: string; present?: boolean; weight?: number; detail?: string }>(
    config.agenticReadiness?.signals,
  );
  const withInstructions = workspaces.filter((w) => w.hasInstructions === true).length;

  if (!d.configHealth || (workspaces.length === 0 && provisionEntries.length === 0 && signals.length === 0)) {
    return [emptyState("Context quality data is not reported for this filter.")];
  }

  const workspaceRows = workspaces.map((w, i) => {
    const badges = [
      w.hasInstructions ? "Instructions" : null,
      w.hasPrompts ? "Prompts" : null,
      w.hasAgents ? "Agents" : null,
      w.hasSkills ? "Skills" : null,
      w.hasHooks ? "Hooks" : null,
    ].filter(Boolean);
    return {
      id: `${w.workspaceId ?? w.workspaceName ?? "ws"}-${i}`,
      name: w.workspaceName || w.workspaceId || "—",
      harness: w.harness || "—",
      activity: `${asFiniteNumber(w.requestCount)} req / ${asFiniteNumber(w.sessionCount)} sess`,
      disclosure: `${Math.round(asFiniteNumber(w.progressiveDisclosureScore))}/100`,
      quality: `${Math.round(asFiniteNumber(w.instructionQualityScore))}/100`,
      files: (w.configFiles ?? []).length,
      configFiles: (w.configFiles ?? []).map((f) => f.relativePath).filter(Boolean).join(", ") || "—",
      badges: badges.join(", ") || "No context files",
      stale: w.staleContext ? `Stale${w.staleDays != null ? ` (${w.staleDays}d)` : ""}` : "Fresh",
      suggestions: (w.suggestions ?? []).slice(0, 3).join("; ") || "—",
    };
  });

  const provisionRows = provisionEntries.map(([harness, p]) => {
    const req = asFiniteNumber(p.totalRequests);
    const pctOf = (n: number | undefined) => (req > 0 ? `${asFiniteNumber(n)} (${Math.round((asFiniteNumber(n) / req) * 100)}%)` : "0");
    return {
      id: harness,
      harness: p.harness || harness,
      requests: formatNum(req),
      fileRefs: pctOf(p.withFileRefs),
      instructions: pctOf(p.withCustomInstructions),
      skills: pctOf(p.withSkills),
      tools: pctOf(p.withTools),
      avgContext: asFiniteNumber(p.avgContextItems).toFixed(1),
      score: `${Math.round(asFiniteNumber(p.score))}/100`,
      detail: `${asFiniteNumber(p.totalSessions)} sessions · avg prompt ${asFiniteNumber(p.avgPromptLength)} chars · cancel ${asFiniteNumber(p.cancelRate)}%`,
    };
  });

  const antiPatterns = antiPatternRows(config.contextAntiPatterns);
  return [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Overall Score", `${Math.round(asFiniteNumber(config.overallScore))}/100`, {
        tone: asFiniteNumber(config.overallScore) >= 45 ? "status-success" : asFiniteNumber(config.overallScore) >= 25 ? "status-warning" : "status-danger",
      }),
      statCard("Agentic Readiness", `${Math.round(asFiniteNumber(config.agenticReadiness?.score))}/100`),
      statCard("Active Workspaces", formatNum(workspaces.length)),
      statCard("With Context Files", `${withInstructions}/${workspaces.length}`),
    ]),
    section("Agentic Readiness", [
      signals.length === 0
        ? ui.text("No agentic readiness signals reported.", { size: 12, color: "text-weak" })
        : ui.col({ gap: 4 }, signals.map((signal, i) =>
            ui.text(
              `• ${signal.present ? "✓" : "✗"} ${signal.label || signal.id || "Signal"} (${signal.weight ?? 0}pt) — ${signal.detail || "—"}`,
              {
                key: `signal-${signal.id ?? i}`,
                size: 12,
                color: signal.present ? "text-base" : "text-weak",
                wrap: true,
              },
            ),
          )),
    ]),
    section("Context Provision by Harness", [
      dataTable(
        [
          { key: "harness", title: "Harness", width: 150 },
          { key: "requests", title: "Requests", width: 80, align: "end" },
          { key: "fileRefs", title: "File refs", width: 95 },
          { key: "instructions", title: "Instructions", width: 100 },
          { key: "skills", title: "Skills", width: 85 },
          { key: "tools", title: "Tools", width: 85 },
          { key: "avgContext", title: "Avg ctx", width: 70, align: "end" },
          { key: "score", title: "Score", width: 80, align: "end" },
          { key: "detail", title: "Details", width: "full" },
        ],
        provisionRows,
        "No harness provision data in this range.",
      ),
    ]),
    section("Workspace Context Map", [
      dataTable(
        [
          { key: "name", title: "Workspace", width: 180 },
          { key: "harness", title: "Harness", width: 120 },
          { key: "activity", title: "Activity", width: 110 },
          { key: "disclosure", title: "Disclosure", width: 85, align: "end" },
          { key: "quality", title: "Quality", width: 80, align: "end" },
          { key: "files", title: "Files", width: 55, align: "end" },
          { key: "configFiles", title: "Config files", width: 180 },
          { key: "badges", title: "Context", width: 170 },
          { key: "stale", title: "Freshness", width: 90 },
          { key: "suggestions", title: "Suggestions", width: "full" },
        ],
        workspaceRows,
        "No active workspaces found for this filter.",
      ),
    ]),
    config.suggestions && config.suggestions.length > 0
      ? section("Suggestions", [bulletList(config.suggestions)])
      : null,
    antiPatterns.length > 0
      ? section("Context Findings", [
          dataTable(
            [
              { key: "name", title: "Finding", width: "full" },
              { key: "group", title: "Group", width: 130 },
              { key: "severity", title: "Severity", width: 80 },
              { key: "occurrences", title: "Occurrences", width: 90, align: "end" },
              { key: "suggestion", title: "Suggestion", width: 220 },
            ],
            antiPatterns,
            "No context findings.",
          ),
        ])
      : null,
  ];
}

function managementTab(d: Partial<ContextHealthData>): (UiNode | null)[] {
  const cm: ContextManagementData = d.contextManagement ?? {};
  const workspaces = asArray<WorkspaceContextScore>(cm.workspaces).filter((w) => w && typeof w === "object");
  const trend = asArray<{ label?: string; avgUtilization?: number; compactions?: number }>(cm.trend);
  const composition = cm.composition;
  const compSources = asArray<{
    source?: string;
    label?: string;
    harnesses?: string[];
    breakdown?: { slices?: { category?: string; pct?: number; tokens?: number | null }[]; weighting?: string; avgPromptTokens?: number | null };
    toolHeavyPct?: number | null;
    avgToolDefinitionTokens?: number | null;
  }>(composition?.sources);
  const compHarnesses = asArray<{
    harness?: string;
    source?: string | null;
    breakdown?: { slices?: { category?: string; pct?: number; tokens?: number | null }[] } | null;
    totalRequests?: number;
    requestsWithData?: number;
    toolHeavyPct?: number | null;
  }>(composition?.harnesses);
  const antiPatterns = antiPatternRows(cm.antiPatterns);
  const hasCm =
    cm.overallScore != null ||
    workspaces.length > 0 ||
    trend.length > 0 ||
    (cm.sessionsWithTokenData ?? 0) > 0 ||
    compSources.length > 0;

  if (!d.contextManagement || !hasCm) {
    return [emptyState("Context management data is not reported for this filter.")];
  }

  const workspaceRows = workspaces.map((w, i) => ({
    id: `${w.workspaceId ?? w.workspaceName ?? "ws"}-${i}`,
    workspace: w.workspaceName || w.workspaceId || "—",
    harness: w.harness || "—",
    sessions: asFiniteNumber(w.sessionCount),
    tokensReq: asFiniteNumber(w.requestsWithTokens),
    avgTokens: formatNum(w.avgPromptTokens),
    avgUtil: pctText(w.avgUtilization),
    peakUtil: pctText(w.peakUtilization),
    compactions: asFiniteNumber(w.compactionCount),
    score: `${Math.round(asFiniteNumber(w.score))}/100`,
    verdict: w.verdict || "—",
    window: w.windowSource || "—",
  }));

  const sourceRows = compSources.map((src, i) => ({
    id: `comp-${src.source ?? i}`,
    label: src.label || src.source || "Source",
    harnesses: (src.harnesses ?? []).join(", ") || "—",
    weighting: src.breakdown?.weighting || "—",
    avgPrompt: src.breakdown?.avgPromptTokens != null ? formatNum(src.breakdown.avgPromptTokens) : "—",
    toolHeavy: src.toolHeavyPct != null ? pctText(src.toolHeavyPct) : "Not reported",
    composition: compositionSummary(src),
  }));

  const harnessCompRows = compHarnesses.map((h, i) => ({
    id: `comp-h-${h.harness ?? i}-${i}`,
    harness: h.harness || "—",
    source: h.source || "Not reported",
    requests: `${asFiniteNumber(h.requestsWithData)} / ${asFiniteNumber(h.totalRequests)}`,
    toolHeavy: h.toolHeavyPct != null ? pctText(h.toolHeavyPct) : "Not reported",
    composition: h.breakdown ? compositionSummary({ breakdown: h.breakdown }) : "No composition recorded in this range",
  }));

  const trendRows = trend.map((t, i) => ({
    id: `${t.label ?? i}`,
    label: t.label || "—",
    avgUtil: pctText(t.avgUtilization),
    compactions: asFiniteNumber(t.compactions),
  }));

  return [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Context Score", `${Math.round(asFiniteNumber(cm.overallScore))}/100`),
      statCard("Compactions", formatNum(cm.totalCompactions)),
      statCard("Sessions with token data", `${formatNum(cm.sessionsWithTokenData)} / ${formatNum(cm.totalSessions)}`),
      statCard("Estimated context window", formatNum(cm.estimatedContextWindow)),
    ]),
    cm.thresholds
      ? ui.text(
          `Verdict thresholds: optimal below ${cm.thresholds.optimalUtilization ?? "—"}% utilization, limited at ${cm.thresholds.limitedUtilization ?? "—"}%+.`,
          { size: 11, color: "text-weak" },
        )
      : null,
    cm.tips && cm.tips.length > 0 ? section("Insights", [bulletList(cm.tips)]) : null,
    section("Context Composition", [
      compSources.length === 0 && compHarnesses.length === 0
        ? ui.text("Context composition is not reported for this filter.", { size: 12, color: "text-weak" })
        : ui.col({ gap: 8 }, [
            ui.text(
              `Coverage: ${formatNum(composition?.coverage?.requestsWithData)} of ${formatNum(composition?.coverage?.totalRequests)} requests · ${formatNum(composition?.coverage?.sessionsWithData)} of ${formatNum(composition?.coverage?.totalSessions)} sessions`,
              { size: 11, color: "text-weak" },
            ),
            dataTable(
              [
                { key: "label", title: "Source", width: 150 },
                { key: "harnesses", title: "Harnesses", width: 160 },
                { key: "weighting", title: "Weighting", width: 90 },
                { key: "avgPrompt", title: "Avg prompt tokens", width: 120, align: "end" },
                { key: "toolHeavy", title: "Tool-heavy", width: 100 },
                { key: "composition", title: "Composition", width: "full" },
              ],
              sourceRows,
              "No composition source data.",
            ),
            dataTable(
              [
                { key: "harness", title: "Harness", width: 150 },
                { key: "source", title: "Source", width: 110 },
                { key: "requests", title: "With data / requests", width: 130, align: "end" },
                { key: "toolHeavy", title: "Tool-heavy", width: 100 },
                { key: "composition", title: "Composition", width: "full" },
              ],
              harnessCompRows,
              "No per-harness composition rows.",
            ),
          ]),
    ]),
    section("Per-Workspace Context Health", [
      dataTable(
        [
          { key: "workspace", title: "Workspace", width: 170 },
          { key: "harness", title: "Harness", width: 110 },
          { key: "sessions", title: "Sessions", width: 75, align: "end" },
          { key: "tokensReq", title: "Token reqs", width: 85, align: "end" },
          { key: "avgTokens", title: "Avg tokens", width: 90, align: "end" },
          { key: "avgUtil", title: "Avg util", width: 80, align: "end" },
          { key: "peakUtil", title: "Peak util", width: 85, align: "end" },
          { key: "compactions", title: "Compactions", width: 95, align: "end" },
          { key: "score", title: "Score", width: 75, align: "end" },
          { key: "verdict", title: "Verdict", width: 80 },
          { key: "window", title: "Window", width: 90 },
        ],
        workspaceRows,
        "No workspaces with token data found.",
      ),
    ]),
    trend.length > 0
      ? section("Context Utilization Trend", [
          dataTable(
            [
              { key: "label", title: "Week", width: "full" },
              { key: "avgUtil", title: "Avg utilization", width: 130, align: "end" },
              { key: "compactions", title: "Compactions", width: 110, align: "end" },
            ],
            trendRows,
            "Not enough weekly data for a trend.",
          ),
        ])
      : null,
    antiPatterns.length > 0
      ? section("Context Management Findings", [
          dataTable(
            [
              { key: "name", title: "Finding", width: "full" },
              { key: "severity", title: "Severity", width: 80 },
              { key: "occurrences", title: "Occurrences", width: 90, align: "end" },
              { key: "suggestion", title: "Suggestion", width: 220 },
            ],
            antiPatterns,
            "No context management findings.",
          ),
        ])
      : null,
  ];
}

function cacheTab(d: Partial<ContextHealthData>): (UiNode | null)[] {
  const pc: PromptCacheData = d.promptCache ?? {};
  const harnesses = asArray<HarnessPromptCache>(pc.harnesses).filter((h) => h && typeof h === "object");
  const models = asArray<NonNullable<PromptCacheData["models"]>[number]>(pc.models);
  const workspaces = asArray<NonNullable<PromptCacheData["workspaces"]>[number]>(pc.workspaces);
  const sessions = asArray<NonNullable<PromptCacheData["topSessions"]>[number]>(pc.topSessions);
  const attribution = pc.attribution;
  const causes = asArray<NonNullable<NonNullable<PromptCacheData["attribution"]>["causes"]>[number]>(attribution?.causes);
  const origins = asArray<NonNullable<NonNullable<PromptCacheData["attribution"]>["origins"]>[number]>(attribution?.origins);

  if (!d.promptCache || (harnesses.length === 0 && models.length === 0 && !attribution)) {
    return [emptyState("Prompt cache data is not reported for this filter.")];
  }

  const harnessRows = harnesses.map((h, i) => {
    const all = h.all;
    return {
      id: `pc-h-${h.harness ?? i}-${i}`,
      harness: h.harness || "—",
      reporting: h.reporting || "—",
      hit: pctText(all?.hitPct),
      write: pctText(all?.writePct),
      calls: all?.calls != null ? formatNum(all.calls) : "—",
      breaks: h.breaks != null ? formatNum(h.breaks) : "—",
      breaksPer100: h.breaksPer100 != null ? String(h.breaksPer100) : "—",
      coverage: `${formatNum(h.requestsWithData)} / ${formatNum(h.totalRequests)}`,
      sessions: `${formatNum(h.sessionsWithData)} / ${formatNum(h.sessions)}`,
      saved: h.cost?.savedPct != null ? pctText(h.cost.savedPct) : "—",
      missCost: h.cost?.missCostPct != null ? pctText(h.cost.missCostPct) : "—",
      tokens: all ? `in ${formatNum(all.input)} · read ${formatNum(all.cacheRead)} · write ${formatNum(all.cacheWrite)}` : "Not reported",
    };
  });

  const causeRows = causes.map((c, i) => ({
    id: `cause-${c.key ?? i}-${i}`,
    cause: c.key || "unattributed",
    control: c.control || "unknown",
    breaks: asFiniteNumber(c.breaks),
    rebuilt: formatNum(c.rebuiltTokens),
    pctRebuilt: pctText(c.pctOfRebuilt),
    costPct: c.costPct != null ? pctText(c.costPct) : "—",
  }));
  const originRows = origins.map((o, i) => ({
    id: `origin-${o.origin ?? i}-${i}`,
    origin: o.origin || "other",
    tokens: formatNum(o.tokens),
    pct: pctText(o.pct),
  }));
  const modelRows = models.map((m, i) => ({
    id: `pc-model-${m.model ?? i}-${i}`,
    model: m.model || "—",
    harness: m.harness || "—",
    calls: formatNum(m.calls),
    hit: pctText(m.hitPct),
    write: pctText(m.writePct),
    breaksPer100: m.breaksPer100 != null ? String(m.breaksPer100) : "—",
    ttl: m.ttlSeconds != null ? `${m.ttlSeconds}s` : "—",
  }));
  const workspaceRows = workspaces.map((w, i) => ({
    id: `pc-ws-${w.workspaceName ?? i}-${i}`,
    workspace: w.workspaceName || "—",
    harness: w.harness || "—",
    sessions: asFiniteNumber(w.sessions),
    calls: formatNum(w.calls),
    hit: pctText(w.hitPct),
    breaks: w.breaks != null ? formatNum(w.breaks) : "—",
    rebuilt: w.rebuiltTokens != null ? formatNum(w.rebuiltTokens) : "—",
    misses: formatNum(w.misses),
    cause: w.topCause || "—",
  }));
  const sessionRows = sessions.map((s, i) => ({
    id: `pc-session-${s.sessionId ?? i}-${i}`,
    date: s.date || "—",
    workspace: s.workspaceName || "—",
    harness: s.harness || "—",
    calls: s.calls != null && s.calls > 0 ? formatNum(s.calls) : "session totals",
    hit: pctText(s.hitPct),
    breaks: s.breaks != null ? formatNum(s.breaks) : "—",
    rebuilt: s.rebuiltTokens != null ? formatNum(s.rebuiltTokens) : "—",
    misses: formatNum(s.misses),
    cause: s.topCause || "—",
  }));

  return [
    section("Cache Hit Ratios by Harness", [
      dataTable(
        [
          { key: "harness", title: "Harness", width: 140 },
          { key: "reporting", title: "Reporting", width: 90 },
          { key: "hit", title: "Hit ratio", width: 80, align: "end" },
          { key: "write", title: "Written", width: 80, align: "end" },
          { key: "calls", title: "Calls", width: 70, align: "end" },
          { key: "breaks", title: "Breaks", width: 70, align: "end" },
          { key: "breaksPer100", title: "Breaks/100", width: 80, align: "end" },
          { key: "coverage", title: "With data / requests", width: 130, align: "end" },
          { key: "sessions", title: "Sessions", width: 90, align: "end" },
          { key: "saved", title: "Cost saved", width: 85, align: "end" },
          { key: "missCost", title: "Miss cost", width: 85, align: "end" },
          { key: "tokens", title: "Tokens", width: "full" },
        ],
        harnessRows,
        "No harness cache rows.",
      ),
    ]),
    section("Why the Cache Broke", [
      attribution
        ? ui.col({ gap: 8 }, [
            ui.text(
              `${attribution.label || "Attribution"} · ${formatNum(attribution.mainCalls)} main calls · ${formatNum(attribution.breaks)} break(s) · ${attribution.breaksPer100 ?? 0} per 100 calls · ${formatNum(attribution.rebuiltTokens)} rebuilt tokens`,
              { size: 12, color: "text-weak" },
            ),
            dataTable(
              [
                { key: "cause", title: "Cause", width: "full" },
                { key: "control", title: "Control", width: 90 },
                { key: "breaks", title: "Breaks", width: 75, align: "end" },
                { key: "rebuilt", title: "Rebuilt tokens", width: 110, align: "end" },
                { key: "pctRebuilt", title: "% of rebuilt", width: 100, align: "end" },
                { key: "costPct", title: "Cost %", width: 80, align: "end" },
              ],
              causeRows,
              "No attributed cache breaks.",
            ),
            ui.text(
              `Cache misses: ${formatNum(attribution.misses)} token(s) not read from cache.`,
              { size: 11, color: "text-weak" },
            ),
            dataTable(
              [
                { key: "origin", title: "Miss origin", width: "full" },
                { key: "tokens", title: "Tokens", width: 110, align: "end" },
                { key: "pct", title: "Share", width: 80, align: "end" },
              ],
              originRows,
              "No cache miss origin breakdown.",
            ),
          ])
        : ui.text("Cache break attribution is not reported for this filter.", { size: 12, color: "text-weak" }),
      pc.returnsWithoutCacheData
        ? notice(
            `${pc.returnsWithoutCacheData.label || "Harness"}: ${formatNum(pc.returnsWithoutCacheData.returns)} return(s), ${formatNum(pc.returnsWithoutCacheData.expiredReturns)} after expiry — no cache tokens logged in range, so only returns are shown.`,
            "info",
          )
        : null,
    ]),
    section("By Model", [
      dataTable(
        [
          { key: "model", title: "Model", width: 180, mono: true },
          { key: "harness", title: "Harness", width: 130 },
          { key: "calls", title: "Calls", width: 80, align: "end" },
          { key: "hit", title: "Hit ratio", width: 85, align: "end" },
          { key: "write", title: "Written", width: 85, align: "end" },
          { key: "breaksPer100", title: "Breaks/100", width: 85, align: "end" },
          { key: "ttl", title: "Cache lifetime", width: 100, align: "end" },
        ],
        modelRows,
        "No model cache data in this range.",
      ),
    ]),
    section("By Workspace", [
      dataTable(
        [
          { key: "workspace", title: "Workspace", width: 170 },
          { key: "harness", title: "Harness", width: 120 },
          { key: "sessions", title: "Sessions", width: 75, align: "end" },
          { key: "calls", title: "Calls", width: 75, align: "end" },
          { key: "hit", title: "Hit ratio", width: 80, align: "end" },
          { key: "breaks", title: "Breaks", width: 70, align: "end" },
          { key: "rebuilt", title: "Rebuilt", width: 85, align: "end" },
          { key: "misses", title: "Misses", width: 85, align: "end" },
          { key: "cause", title: "Top cause", width: 130 },
        ],
        workspaceRows,
        "No workspace cache data in this range.",
      ),
    ]),
    section("Top Sessions", [
      dataTable(
        [
          { key: "date", title: "Date", width: 100 },
          { key: "workspace", title: "Workspace", width: 170 },
          { key: "harness", title: "Harness", width: 110 },
          { key: "calls", title: "Calls", width: 100, align: "end" },
          { key: "hit", title: "Hit ratio", width: 80, align: "end" },
          { key: "breaks", title: "Breaks", width: 70, align: "end" },
          { key: "rebuilt", title: "Rebuilt", width: 85, align: "end" },
          { key: "misses", title: "Misses", width: 85, align: "end" },
          { key: "cause", title: "Top cause", width: "full" },
        ],
        sessionRows,
        "No session cache data to show.",
      ),
    ]),
    pc.tips && pc.tips.length > 0 ? section("Prompt Cache Tips", [bulletList(pc.tips)]) : null,
  ];
}

function tokenTypesTab(d: Partial<ContextHealthData>): (UiNode | null)[] {
  const tt: TokenTypesData = d.tokenTypes ?? {};
  const sources = asArray<TokenTypesSource>(tt.sources).filter((s) => s && typeof s === "object");
  const harnesses = asArray<{ harness?: string; source?: string | null; requests?: number; reports?: Record<string, string> }>(
    tt.harnesses,
  );

  if (!d.tokenTypes || (sources.length === 0 && harnesses.length === 0)) {
    return [emptyState("Token types are not reported for this filter.")];
  }

  const sourceSections = sources.map((src, index) => {
    const label = src.label || src.source || `Source ${index + 1}`;
    const reasoning = src.reasoning;
    const compaction = src.compaction;
    const subagents = src.subagents;
    const truncation = src.truncation;
    const latency = asArray<NonNullable<TokenTypesSource["latency"]>[number]>(src.latency);
    const byEffort = asArray<NonNullable<NonNullable<TokenTypesSource["reasoning"]>["byEffort"]>[number]>(reasoning?.byEffort);
    const byType = asArray<NonNullable<NonNullable<TokenTypesSource["subagents"]>["byType"]>[number]>(subagents?.byType);

    const effortRows = byEffort.map((row, i) => ({
      id: `effort-${row.effort ?? i}-${i}`,
      effort: row.effort || "unknown",
      stream: row.stream || "main",
      calls: formatNum(row.calls),
      share: row.sharePct != null ? pctText(row.sharePct) : "Not reported",
    }));
    const subagentRows = byType.map((row, i) => ({
      id: `sub-${row.agentType ?? i}-${i}`,
      agentType: row.agentType || "unknown",
      runs: formatNum(row.runs),
      tokens: formatNum(row.totalTokens),
      toolCalls: formatNum(row.toolCalls),
      cancelled: formatNum(row.cancelled),
    }));
    const latencyRows = latency.map((row, i) => ({
      id: `lat-${row.model ?? i}-${i}`,
      model: row.model || "—",
      calls: formatNum(row.calls),
      ttft: row.ttftP50Ms != null ? `${formatNum(row.ttftP50Ms)} / ${formatNum(row.ttftP90Ms)} ms` : "—",
      duration: row.durationP50Ms != null ? `${formatNum(row.durationP50Ms)} / ${formatNum(row.durationP90Ms)} ms` : "—",
    }));

    return section(`${label} (${formatNum(src.requests)} requests)`, [
      ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("Reasoning share", reasoning?.main?.sharePct != null ? pctText(reasoning.main.sharePct) : "Not reported", {
          sub: reasoning?.main ? `${formatNum(reasoning.main.reasoningTokens)} of ${formatNum(reasoning.main.outputTokens)} output tokens` : undefined,
        }),
        statCard("Compaction overhead", compaction ? `${formatNum(compaction.count)} compaction(s)` : "Not reported", {
          sub: compaction
            ? `${formatNum(compaction.automatic)} auto · ${formatNum(compaction.manual)} manual · ${formatNum(compaction.failed)} failed`
            : undefined,
        }),
        statCard("Sub-agents", subagents ? `${formatNum(subagents.runs)} run(s)` : "Not reported", {
          sub: subagents
            ? `${formatNum(subagents.totalTokens)} tokens${subagents.shareOfAllTokensPct != null ? ` · ${pctText(subagents.shareOfAllTokensPct)} of all tokens` : ""}`
            : undefined,
        }),
        statCard("Truncated calls", truncation?.truncatedCalls != null ? formatNum(truncation.truncatedCalls) : "Not reported", {
          sub: truncation?.calls != null ? `of ${formatNum(truncation.calls)} calls` : undefined,
        }),
      ]),
      reasoning && reasoning.main
        ? ui.text(
            `Reasoning share of output: ${reasoning.main.sharePct != null ? pctText(reasoning.main.sharePct) : "Not reported"}${reasoning.basis ? ` · basis: ${reasoning.basis}` : ""}`,
            { size: 12, color: "text-weak" },
          )
        : ui.text("Reasoning share: Not reported.", { size: 12, color: "text-weak" }),
      effortRows.length > 0
        ? dataTable(
            [
              { key: "effort", title: "Effort", width: 100 },
              { key: "stream", title: "Stream", width: 90 },
              { key: "calls", title: "Calls", width: 80, align: "end" },
              { key: "share", title: "Reasoning share", width: 120, align: "end" },
            ],
            effortRows,
            "No reasoning effort breakdown.",
          )
        : null,
      compaction
        ? ui.text(
            compaction.count
              ? `Compactions: ${formatNum(compaction.count)} total; average context ${compaction.avgTokensBefore != null ? formatNum(compaction.avgTokensBefore) : "—"} → ${compaction.avgTokensAfter != null ? formatNum(compaction.avgTokensAfter) : "—"} tokens${compaction.yieldPct != null ? ` (${pctText(compaction.yieldPct)} removed)` : ""}${compaction.shareOfMainInputPct != null ? `; compaction calls used ${pctText(compaction.shareOfMainInputPct)} of main-agent input` : ""}.`
              : "Compaction overhead: Not reported.",
            { size: 12, color: "text-weak", wrap: true },
          )
        : null,
      subagentRows.length > 0
        ? dataTable(
            [
              { key: "agentType", title: "Agent type", width: "full" },
              { key: "runs", title: "Runs", width: 70, align: "end" },
              { key: "tokens", title: "Tokens", width: 100, align: "end" },
              { key: "toolCalls", title: "Tool calls", width: 85, align: "end" },
              { key: "cancelled", title: "Cancelled", width: 85, align: "end" },
            ],
            subagentRows,
            "No sub-agent runs.",
          )
        : null,
      truncation
        ? ui.text(
            truncation.calls != null && truncation.truncatedCalls != null
              ? `${formatNum(truncation.truncatedCalls)} of ${formatNum(truncation.calls)} calls stopped at the output-token limit${truncation.filteredCalls ? `; ${formatNum(truncation.filteredCalls)} filtered` : ""}.`
              : `Truncated calls: Not reported${truncation.filteredCalls ? ` (${formatNum(truncation.filteredCalls)} content-filtered call(s))` : ""}.`,
            { size: 12, color: "text-weak", wrap: true },
          )
        : null,
      latency.length > 0
        ? dataTable(
            [
              { key: "model", title: "Model", width: "full" },
              { key: "calls", title: "Calls", width: 80, align: "end" },
              { key: "ttft", title: "First token p50 / p90", width: 180, align: "end" },
              { key: "duration", title: "Call p50 / p90", width: 180, align: "end" },
            ],
            latencyRows,
            "No latency data.",
          )
        : ui.text("Latency by model: Not reported.", { size: 12, color: "text-weak" }),
    ]);
  });

  const availabilityRows = harnesses.map((h, i) => {
    const cell = (key: string) => {
      const value = h.reports?.[key];
      if (value === "reported") return "✓ Reported";
      if (value === "not-comparable") return "≈ Not comparable";
      return "— Not reported";
    };
    return {
      id: `tt-h-${h.harness ?? i}-${i}`,
      harness: `${h.harness || "—"} (${formatNum(h.requests)} req)`,
      reasoning: cell("reasoning"),
      compaction: cell("compaction"),
      subagents: cell("subagents"),
      truncation: cell("truncation"),
      latency: cell("latency"),
    };
  });

  return [
    tt.tips && tt.tips.length > 0 ? section("Token Types Tips", [bulletList(tt.tips)]) : null,
    ...(sourceSections.length > 0
      ? sourceSections
      : [ui.text("No source token-type breakdown reported.", { size: 12, color: "text-weak" })]),
    section("What Each Harness Reports", [
      dataTable(
        [
          { key: "harness", title: "Harness", width: "full" },
          { key: "reasoning", title: "Reasoning", width: 120 },
          { key: "compaction", title: "Compaction", width: 120 },
          { key: "subagents", title: "Sub-agents", width: 120 },
          { key: "truncation", title: "Truncated calls", width: 130 },
          { key: "latency", title: "Latency", width: 120 },
        ],
        availabilityRows,
        "No harness availability data.",
      ),
    ]),
  ];
}

export function renderContextPage(ctx: PageContext): UiNode {
  const d = asData<ContextHealthData>(ctx.data);
  const tab = ctx.ui.contextTab;
  const body =
    tab === "management"
      ? managementTab(d)
      : tab === "cache"
        ? cacheTab(d)
        : tab === "token-types"
          ? tokenTypesTab(d)
          : qualityTab(ctx, d);
  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Context Health", "Context quality, context management, prompt cache and token types"),
    ui.tabs({
      key: "context-tabs",
      items: [
        { id: "quality", label: "Context Quality" },
        { id: "management", label: "Context Management" },
        { id: "cache", label: "Prompt Cache" },
        { id: "token-types", label: "Token Types" },
      ],
      value: tab,
      variant: "pill",
      onChange: (event) => {
        if (TAB_IDS.includes(event.value as ContextTab)) ctx.actions.setContextTab(event.value as ContextTab);
      },
    }),
    ...body,
  ]);
}
