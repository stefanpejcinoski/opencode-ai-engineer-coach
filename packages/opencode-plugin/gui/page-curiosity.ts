import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { CuriosityData } from "./data-types";
import { asFiniteNumber, formatDuration, formatNum, pctText, sum } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, emptyState, notice, pageHeader, section, statCard } from "./components";

const TIER_LABELS: Record<string, string> = {
  balanced: "Balanced",
  "needs-review": "Needs review",
  "strongly-skewed": "Strongly skewed",
  insufficient: "More evidence needed",
};

function inquiryTurns(counts: CuriosityData["counts"]): number {
  return asFiniteNumber(counts?.direct) + asFiniteNumber(counts?.web) + asFiniteNumber(counts?.repository);
}

export function renderCuriosityPage(ctx: PageContext): UiNode {
  const d = asData<CuriosityData>(ctx.data);
  const counts = d.counts ?? {};
  const inquiry = inquiryTurns(counts);
  const action = asFiniteNumber(counts.action);
  const classified = inquiry + action;
  const exploreShare = classified > 0 ? (inquiry / classified) * 100 : 0;
  const balance = d.balance ?? {};
  const tier = balance.tier ?? "insufficient";
  const tierLabel = TIER_LABELS[tier] ?? tier;

  if (d.sessions == null && classified === 0 && (d.languages?.length ?? 0) === 0) {
    return ui.col({ gap: 16, grow: 1 }, [
      pageHeader("Curiosity", "How often you ask questions before acting"),
      emptyState("No curiosity data available for this filter."),
    ]);
  }

  const sources = d.research ?? {};
  const sourceRows = (["web", "repository", "delegated"] as const).map((key) => {
    const entry = sources[key];
    return {
      id: key,
      source: key === "web" ? "Web search" : key === "repository" ? "Repository exploration" : "Delegated research",
      turns: asFiniteNumber(entry?.turns),
      sessions: asFiniteNumber(entry?.sessions),
      withinAction: asFiniteNumber(entry?.withinAction),
    };
  });

  const languageRows = asArray<NonNullable<CuriosityData["languages"]>[number]>(d.languages)
    .filter((l) => l && typeof l === "object")
    .map((l, i) => ({
      id: `lang-${l.language ?? i}-${i}`,
      language: l.language || "—",
      sessions: asFiniteNumber(l.sessions),
      inquirySessions: asFiniteNumber(l.inquirySessions),
      inquiryTurns: inquiryTurns(l.counts),
      files: asFiniteNumber(l.files),
    }));

  const chains = d.chains ?? {};
  const chainExamples = asArray<{
    exchanges?: number;
    elapsedMs?: number;
    session?: { workspace?: string; name?: string; promptPreview?: string };
  }>(chains.examples);
  const repeated = asArray<{
    text?: string;
    count?: number;
    sessions?: number;
    example?: { workspace?: string };
  }>(d.repeated)
    .filter((r) => r && typeof r === "object")
    .map((r, i) => ({
      id: `repeat-${i}`,
      text: r.text || "—",
      count: asFiniteNumber(r.count),
      sessions: asFiniteNumber(r.sessions),
      workspace: r.example?.workspace || "—",
    }));

  const warnings = asArray<{ id?: string; title?: string; recommendation?: string }>(balance.warnings);

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader(
      "Curiosity",
      `${formatNum(d.sessions)} session(s) · balance: ${tierLabel}${balance.activeDays != null ? ` · ${balance.activeDays} active day(s)` : ""}`,
    ),
    tier === "insufficient"
      ? notice("More evidence needed: there are not enough classified turns in this range to assess balance confidently.", "warning")
      : null,
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Sessions with inquiry", formatNum(d.sessionCounts?.inquiry)),
      statCard("Inquiry turns", formatNum(inquiry)),
      statCard("Explore share", pctText(exploreShare), {
        sub: `${formatNum(inquiry)} inquiry vs ${formatNum(action)} action`,
      }),
      statCard("Balance", tierLabel, {
        tone: tier === "balanced" ? "status-success" : tier === "insufficient" ? "status-warning" : "status-danger",
      }),
      statCard("Action turns", formatNum(action)),
      statCard("Question-led actions", formatNum(d.questionLedActions)),
    ]),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Direct inquiry", formatNum(counts.direct)),
      statCard("Web", formatNum(counts.web)),
      statCard("Repository", formatNum(counts.repository)),
      statCard("Action", formatNum(counts.action)),
    ]),
    warnings.length > 0
      ? section("Balance Warnings", [
          ui.col({ gap: 4 }, warnings.map((w, i) =>
            ui.text(`• ${w.title || w.id || "Warning"}${w.recommendation ? ` — ${w.recommendation}` : ""}`, {
              key: `warn-${i}`,
              size: 12,
              color: "text-base",
              wrap: true,
            }),
          )),
        ])
      : null,
    section("Investigation Sources", [
      dataTable(
        [
          { key: "source", title: "Source", width: "full" },
          { key: "turns", title: "Turns", width: 90, align: "end" },
          { key: "sessions", title: "Sessions", width: 90, align: "end" },
          { key: "withinAction", title: "Within action", width: 110, align: "end" },
        ],
        sourceRows,
        "No investigation source breakdown.",
      ),
    ]),
    section("Languages", [
      dataTable(
        [
          { key: "language", title: "Language", width: "full" },
          { key: "sessions", title: "Sessions", width: 90, align: "end" },
          { key: "inquirySessions", title: "Inquiry sessions", width: 120, align: "end" },
          { key: "inquiryTurns", title: "Inquiry turns", width: 110, align: "end" },
          { key: "files", title: "Files", width: 80, align: "end" },
        ],
        languageRows,
        "No language context for this filter.",
      ),
    ]),
    section("Follow-up Sequences", [
      ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("Sequences", formatNum(chains.total)),
        statCard("Sustained", formatNum(chains.sustained)),
        statCard("Exchanges", formatNum(chains.exchanges)),
      ]),
      chainExamples.length === 0
        ? ui.text("No follow-up sequence examples.", { size: 12, color: "text-weak" })
        : ui.col({ gap: 4 }, chainExamples.slice(0, 8).map((ex, i) =>
            ui.text(
              `• ${ex.session?.workspace || ex.session?.name || "Session"} — ${ex.exchanges ?? 0} exchanges${ex.elapsedMs != null ? ` over ${formatDuration(ex.elapsedMs)}` : ""}${ex.session?.promptPreview ? ` · ${ex.session.promptPreview}` : ""}`,
              { key: `chain-${i}`, size: 12, color: "text-base", wrap: true },
            ),
          )),
    ]),
    section("Repeated Wording", [
      dataTable(
        [
          { key: "text", title: "Wording", width: "full" },
          { key: "count", title: "Count", width: 70, align: "end" },
          { key: "sessions", title: "Sessions", width: 80, align: "end" },
          { key: "workspace", title: "Example workspace", width: 140 },
        ],
        repeated,
        "No repeated wording detected in this range.",
      ),
    ]),
    section("Coverage", [
      ui.text(
        `Classified ${formatNum(d.coverage?.classified)} of ${formatNum(d.coverage?.human)} typed turns · excluded ${formatNum(d.coverage?.excluded)} · unclassified ${formatNum(d.coverage?.unclassified)} · unscanned ${formatNum(d.coverage?.unscanned)}`,
        { size: 11, color: "text-weak" },
      ),
    ]),
  ]);
}
