import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { AntiPattern, AntiPatternData, GroupScore, RuleFailure } from "./data-types";
import {
  asFiniteNumber,
  formatNum,
  practiceGroupLabel,
  scoreLabel,
  scoreTone,
  trendLabel,
} from "./format";
import { asArray, asData } from "./page-utils";
import { emptyState, notice, pageHeader, section, statCard } from "./components";

function groupCard(group: GroupScore): UiNode {
  const failed = group.failedRules ?? [];
  const improvements = group.improvements ?? [];
  return ui.frame(
    {
      key: `ap-score-${group.group}`,
      direction: "col",
      gap: 4,
      pad: 12,
      minW: 180,
      grow: 1,
      fill: "surface-1",
      border: "border-weak",
      radius: 8,
    },
    [
      ui.row({ gap: 8, align: "center", wrap: true }, [
        ui.text(String(Math.round(asFiniteNumber(group.score))), {
          size: 22,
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
        ui.badge({ text: `${group.patternCount ?? 0} finding(s)`, variant: "neutral" }),
      ]),
      failed.length > 0
        ? ui.text(`Incomplete: ${failed.map((f) => f.ruleName ?? f.ruleId ?? "rule").join(", ")} not evaluated`, {
            size: 11,
            color: "status-warning",
            wrap: true,
          })
        : null,
      improvements.length > 0
        ? ui.text(improvements.slice(0, 2).join(" "), { size: 11, color: "text-weak", wrap: true, maxLines: 3 })
        : group.topIssue
          ? ui.text(group.topIssue, { size: 11, color: "text-weak", wrap: true, maxLines: 3 })
          : null,
    ],
  );
}

export function renderAntiPatternsPage(ctx: PageContext): UiNode {
  const d = asData<AntiPatternData>(ctx.data);
  const patterns = asArray<AntiPattern>(d.patterns).filter((p) => p && typeof p === "object");
  const groupScores = asArray<GroupScore>(d.groupScores);
  const failedRules = asArray<RuleFailure>(d.failedRules).filter((f) => f && typeof f === "object");

  if (patterns.length === 0 && groupScores.length === 0 && failedRules.length === 0) {
    return ui.col({ gap: 16, grow: 1 }, [
      pageHeader("Anti-Patterns", "Practice scores and findings for the current filter"),
      emptyState("No anti-pattern findings for this filter — nice work, or widen the range."),
    ]);
  }

  const sorted = [...patterns].sort((a, b) => asFiniteNumber(b.occurrences) - asFiniteNumber(a.occurrences));
  const groupOrder = new Map(groupScores.map((g, i) => [g.group, i]));

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader(
      "Anti-Patterns",
      `${formatNum(d.totalOccurrences ?? patterns.reduce((acc, p) => acc + asFiniteNumber(p.occurrences), 0))} occurrence(s) across ${patterns.length} finding(s)`,
      [
        ui.button({
          text: "Open Rules",
          size: "small",
          variant: "outline",
          onPress: () => ctx.actions.navigate("rules"),
        }),
      ],
    ),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Findings", formatNum(patterns.length)),
      statCard("Total occurrences", formatNum(d.totalOccurrences)),
      statCard("Practice groups", formatNum(groupScores.length)),
      statCard("Failed rules", formatNum(failedRules.length), {
        tone: failedRules.length > 0 ? "status-warning" : undefined,
      }),
    ]),
    failedRules.length > 0
      ? notice(
          `${failedRules.length} rule(s) could not be evaluated — group scores and findings below are incomplete.`,
          "warning",
        )
      : null,
    failedRules.length > 0
      ? section("Rules Not Evaluated", [
          ui.col({ gap: 4 }, failedRules.map((f, i) =>
            ui.text(`• ${f.ruleName ?? f.ruleId ?? "Rule"} (${practiceGroupLabel(f.group)}): ${f.error ?? "evaluation failed"}`, {
              key: `failed-${f.ruleId ?? i}`,
              size: 12,
              color: "text-base",
              wrap: true,
            }),
          )),
        ])
      : null,
    section("Practice Group Scores", [
      ui.row({ gap: 12, wrap: true, align: "stretch" }, groupScores.map(groupCard)),
      d.curiosityTier ? ui.text(`Curiosity tier: ${d.curiosityTier}`, { size: 11, color: "text-weak" }) : null,
    ]),
    section("Findings", [
      sorted.length === 0
        ? emptyState("No findings for this filter.")
        : ui.col(
            { gap: 8 },
            sorted.map((pattern, index) => {
              const id = pattern.id ?? `${pattern.name ?? "finding"}-${index}`;
              const open = ctx.ui.openPatterns[id] === true;
              return ui.collapsible(
                {
                  key: `finding-${id}`,
                  title: `${pattern.name || "Finding"} · ${pattern.severity || "low"} · ${pattern.occurrences ?? 0} occurrence(s)`,
                  open,
                  badge: practiceGroupLabel(pattern.group),
                  arrow: "end",
                  onToggle: (event) => ctx.actions.togglePattern(id, event.open ?? !open),
                },
                renderFindingBody(pattern),
              );
            }),
          ),
    ]),
  ]);
}

function renderFindingBody(pattern: AntiPattern): (UiNode | null)[] {
  const examples = pattern.examples ?? [];
  return [
    ui.row({ gap: 8, wrap: true, align: "center" }, [
      ui.badge({ text: pattern.severity || "low", variant: pattern.severity === "high" ? "danger" : pattern.severity === "medium" ? "warning" : "subtle" }),
      ui.text(`${pattern.occurrences ?? 0} occurrence(s)`, { size: 11, color: "text-weak" }),
      pattern.group ? ui.text(practiceGroupLabel(pattern.group), { size: 11, color: "text-weak" }) : null,
    ]),
    pattern.description ? ui.text(pattern.description, { size: 12, color: "text-base", wrap: true }) : null,
    pattern.suggestion
      ? ui.frame({ direction: "col", gap: 2, pad: 8, fill: "status-info-bg", radius: 6 }, [
          ui.text("How to improve", { size: 11, weight: "semibold", color: "status-info" }),
          ui.text(pattern.suggestion, { size: 12, color: "text-base", wrap: true }),
        ])
      : null,
    examples.length > 0
      ? ui.col({ gap: 2 }, [
          ui.text(`Examples (${examples.length})`, { size: 11, weight: "semibold", color: "text-weak" }),
          ...examples.slice(0, 8).map((example, i) =>
            ui.text(`• ${example}`, { key: `ex-${i}`, size: 11, color: "text-weaker", wrap: true }),
          ),
        ])
      : null,
  ];
}
