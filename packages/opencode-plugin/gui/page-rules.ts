import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { RuleSummary, RuleTestResult } from "./data-types";
import { asFiniteNumber, formatNum, practiceGroupLabel } from "./format";
import { asArray, asData } from "./page-utils";
import { bulletList, dataTable, emptyState, errorView, loadingView, pageHeader, section } from "./components";

function normalizeRules(data: unknown): RuleSummary[] {
  const raw = Array.isArray(data) ? data : asData<{ rules?: unknown }>(data).rules;
  return asArray<RuleSummary>(raw).filter((r) => r && typeof r === "object");
}

function ruleId(rule: RuleSummary, index: number): string {
  return String(rule.id ?? rule.ruleId ?? rule.name ?? `rule-${index}`);
}

function testResultView(result: RuleTestResult): UiNode {
  const examples = result.examples ?? [];
  return ui.frame(
    { direction: "col", gap: 6, pad: 10, fill: "surface-1", border: "border-weak", radius: 8 },
    [
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.badge({
          text: result.triggered ? "TRIGGERED" : "CLEAN",
          variant: result.triggered ? "warning" : "success",
        }),
        ui.badge({
          text: result.severity || "low",
          variant: result.severity === "high" ? "danger" : result.severity === "medium" ? "warning" : "subtle",
        }),
        ui.text(`Flagged ${formatNum(result.occurrences)} / ${formatNum(result.total)} · ${result.pct ?? "0%"}`, {
          size: 12,
          color: "text-strong",
        }),
      ]),
      result.description ? ui.text(result.description, { size: 12, color: "text-base", wrap: true }) : null,
      result.suggestion ? ui.text(result.suggestion, { size: 12, color: "text-weak", wrap: true }) : null,
      examples.length > 0
        ? ui.col({ gap: 2 }, [
            ui.text(`Examples (${examples.length})`, { size: 11, weight: "semibold", color: "text-weak" }),
            ...examples.slice(0, 6).map((ex, i) =>
              ui.text(`• ${ex}`, { key: `test-ex-${i}`, size: 11, color: "text-weaker", wrap: true }),
            ),
          ])
        : null,
    ],
  );
}

export function renderRulesPage(ctx: PageContext): UiNode {
  const rules = normalizeRules(ctx.data);
  const query = ctx.editors.ruleSearch.Text().trim().toLowerCase();
  const filtered = rules.filter((rule, index) => {
    if (!query) return true;
    const haystack = [
      ruleId(rule, index),
      rule.name,
      rule.group,
      rule.severity,
      rule.scope,
      rule.source,
      rule.description,
      ...(rule.tags ?? []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
  const rows = filtered.map((rule, index) => {
    const id = ruleId(rule, index);
    return {
      id,
      name: rule.name || id,
      group: practiceGroupLabel(rule.group),
      severity: rule.severity || "—",
      scope: rule.scope || "—",
      source: rule.source || "—",
      description: rule.description || "",
    };
  });
  const selectedId = ctx.ui.rules.selectedId;
  const selectedRule = selectedId
    ? rules.find((rule, index) => ruleId(rule, index) === selectedId)
    : undefined;
  const showDetail = Boolean(selectedId || ctx.ui.rules.drafting);
  const rulesUi = ctx.ui.rules;

  const detail = showDetail
    ? section(
        selectedRule?.name || (rulesUi.drafting && !selectedId ? "New rule draft" : selectedId || "Rule detail"),
        [
          selectedRule?.description
            ? ui.text(selectedRule.description, { size: 12, color: "text-weak", wrap: true })
            : null,
          ui.row({ gap: 6, wrap: true, align: "center" }, [
            selectedId ? ui.text(`ID: ${selectedId}`, { size: 11, color: "text-weaker", mono: true }) : null,
            selectedRule?.group ? ui.badge({ text: practiceGroupLabel(selectedRule.group), variant: "subtle" }) : null,
            selectedRule?.severity ? ui.badge({ text: selectedRule.severity, variant: "neutral" }) : null,
            selectedRule?.scope ? ui.badge({ text: selectedRule.scope, variant: "neutral" }) : null,
            selectedRule?.source ? ui.badge({ text: selectedRule.source, variant: "accent" }) : null,
            selectedRule?.sourceFilePath
              ? ui.text(selectedRule.sourceFilePath, { size: 10, color: "text-weaker", mono: true, truncate: true })
              : null,
          ]),
          rulesUi.sourceStatus === "loading"
            ? loadingView("Loading rule source")
            : rulesUi.sourceStatus === "error"
              ? errorView(rulesUi.sourceError ?? "Could not load rule source", () => {
                  if (selectedId) ctx.actions.selectRule(selectedId);
                })
              : ui.field({
                  key: "rule-source-editor",
                  editor: ctx.editors.ruleSource,
                  placeholder: "Rule markdown (frontmatter + Detection Logic)…",
                  multiline: true,
                  mono: true,
                  lineNumbers: true,
                  h: 300,
                  w: "full",
                }),
          ui.row({ gap: 8, wrap: true, align: "center" }, [
            ui.button({
              key: "rule-test-button",
              text: "Test Rule",
              variant: "outline",
              disabled: rulesUi.sourceStatus !== "ready" || rulesUi.testStatus === "loading",
              loading: rulesUi.testStatus === "loading",
              onPress: () => ctx.actions.testRule(),
            }),
            ui.button({
              key: "rule-save-button",
              text: "Save Rule",
              variant: "primary",
              disabled: rulesUi.sourceStatus !== "ready" || rulesUi.saveStatus === "loading",
              loading: rulesUi.saveStatus === "loading",
              onPress: () => ctx.actions.saveRule(),
            }),
            ui.button({
              key: "rule-back-button",
              text: "Back to list",
              variant: "ghost",
              onPress: () => ctx.actions.clearRuleSelection(),
            }),
          ]),
          rulesUi.saveMessage ? ui.text(rulesUi.saveMessage, { size: 12, color: "status-success", wrap: true }) : null,
          rulesUi.saveError ? ui.text(rulesUi.saveError, { size: 12, color: "status-danger", wrap: true }) : null,
          rulesUi.testStatus === "loading" ? loadingView("Testing rule") : null,
          rulesUi.testError ? ui.text(rulesUi.testError, { size: 12, color: "status-danger", wrap: true }) : null,
          rulesUi.testResult ? testResultView(rulesUi.testResult) : null,
        ],
        {
          actions: [
            ui.button({
              text: "Close",
              size: "small",
              variant: "ghost",
              onPress: () => ctx.actions.clearRuleSelection(),
            }),
          ],
        },
      )
    : null;

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Rules", `${formatNum(rules.length)} rule(s) loaded · ${formatNum(filtered.length)} shown`, [
      ui.button({
        key: "rule-new-button",
        text: "New Rule",
        size: "small",
        variant: "primary",
        onPress: () => ctx.actions.newRule(),
      }),
    ]),
    section("Find a Rule", [
      ui.field({
        key: "rule-search-field",
        editor: ctx.editors.ruleSearch,
        placeholder: "Search rules by name, group, severity, source or tag…",
        icon: "magnifying-glass",
        clearable: true,
        w: "full",
      }),
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.col({ gap: 2, grow: 1, minW: 220 }, [
          ui.field({
            key: "rule-nl-field",
            editor: ctx.editors.ruleNl,
            placeholder: "Describe an anti-pattern to generate a rule draft…",
            w: "full",
            onSubmit: () => ctx.actions.generateRule(),
          }),
        ]),
        ui.button({
          key: "rule-generate-button",
          text: "Generate from description",
          variant: "outline",
          disabled: rulesUi.generateStatus === "loading",
          loading: rulesUi.generateStatus === "loading",
          onPress: () => ctx.actions.generateRule(),
        }),
      ]),
      rulesUi.generateStatus !== "idle" && rulesUi.generateMessage
        ? ui.text(rulesUi.generateMessage, {
            size: 11,
            color: rulesUi.generateStatus === "error" ? "status-danger" : rulesUi.generateStatus === "done" ? "status-success" : "text-weak",
            wrap: true,
          })
        : null,
    ]),
    detail,
    section("Available Rules", [
      rows.length === 0
        ? emptyState(query ? `No rules match “${query}”.` : "No rules available.")
        : dataTable(
            [
              { key: "name", title: "Rule", width: "full" },
              { key: "group", title: "Group", width: 140 },
              { key: "severity", title: "Severity", width: 80 },
              { key: "scope", title: "Scope", width: 80 },
              { key: "source", title: "Source", width: 90 },
            ],
            rows,
            "No rules available.",
            {
              selectedKey: selectedId,
              onRowPress: (row) => ctx.actions.selectRule(String(row.id)),
            },
          ),
    ]),
    rules.length === 0 ? bulletList(["Run Sync to reload rules from disk."]) : null,
  ]);
}
