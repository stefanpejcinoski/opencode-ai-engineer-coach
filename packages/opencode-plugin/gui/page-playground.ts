import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { EvaluateResult, FieldInfo, FunctionInfo, MetricDefinition, PlaygroundReference } from "./data-types";
import { formatNum, formatPct } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, loadingView, pageHeader, section, statCard } from "./components";

function resultRate(result: EvaluateResult): string {
  const total = result.total ?? 0;
  const matched = result.matched ?? 0;
  if (typeof result.pct === "string" && result.pct.trim()) return result.pct;
  // The server reports value/ratio as a percentage already (e.g. 33.3 for 33.3%).
  if (typeof result.value === "number" && Number.isFinite(result.value)) return formatPct(result.value);
  if (typeof result.ratio === "number" && Number.isFinite(result.ratio)) return formatPct(result.ratio);
  return total > 0 ? formatPct((matched / total) * 100) : "0%";
}

function resultView(result: EvaluateResult): UiNode {
  const matched = result.matched ?? 0;
  const total = result.total ?? 0;
  const rate = resultRate(result);
  const rateValue = parseFloat(rate);
  const examples = result.examples ?? [];
  return ui.col({ gap: 8 }, [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Matched", formatNum(matched)),
      statCard("Total", formatNum(total)),
      statCard("Rate", rate, {
        tone: Number.isFinite(rateValue) && rateValue > 30 ? "status-danger" : "status-success",
      }),
    ]),
    result.value !== undefined && result.value !== null
      ? ui.text(`Value: ${typeof result.value === "object" ? JSON.stringify(result.value) : String(result.value)}`, {
          size: 12,
          color: "text-weak",
          mono: true,
          wrap: true,
        })
      : null,
    examples.length > 0
      ? ui.col({ gap: 2 }, [
          ui.text("Sample Matches", { size: 12, weight: "semibold", color: "text-strong" }),
          ...examples.slice(0, 8).map((ex, i) =>
            ui.text(`• ${ex}`, { key: `match-${i}`, size: 11, color: "text-weaker", wrap: true }),
          ),
        ])
      : ui.text("No sample matches returned.", { size: 11, color: "text-weaker" }),
  ]);
}

export function renderPlaygroundPage(ctx: PageContext): UiNode {
  const ref = asData<PlaygroundReference>(ctx.data);
  const fields = asArray<FieldInfo>(ref.fields).filter((f) => f && typeof f === "object");
  const functions = asArray<FunctionInfo>(ref.functions).filter((f) => f && typeof f === "object");
  const metrics = asArray<MetricDefinition>(ref.metrics).filter((m) => m && typeof m === "object");
  const pg = ctx.ui.playground;

  const fieldRows = fields.map((f, i) => ({
    id: `field-${f.name ?? i}`,
    name: f.name || "—",
    type: f.type || "—",
    scope: f.scope || "—",
    description: f.description || "",
  }));
  const functionRows = functions.map((f, i) => ({
    id: `fn-${f.name ?? i}-${i}`,
    name: f.name || "—",
    signature: f.signature || f.name || "",
    category: f.category || "utility",
    description: f.description || "",
  }));
  const metricRows = metrics.map((m, i) => ({
    id: `metric-${m.id ?? i}-${i}`,
    name: m.name || m.id || "—",
    scope: m.scope || "—",
    filterExpr: m.filterExpr || "—",
    aggregation: m.aggregationExpr || "—",
    source: m.source || "—",
  }));

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Rule Playground", "Prototype detection expressions against your filtered local data"),
    section("Expression", [
      ui.field({
        key: "playground-expr-field",
        editor: ctx.editors.playgroundExpr,
        placeholder: "messageLength < 30 AND messageLength > 0",
        multiline: true,
        mono: true,
        lineNumbers: true,
        h: 110,
        w: "full",
      }),
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.text("Scope", { size: 11, color: "text-weak" }),
        ui.segmented({
          key: "playground-scope",
          items: [
            { id: "requests", label: "Requests" },
            { id: "sessions", label: "Sessions" },
          ],
          value: pg.scope,
          showLabels: true,
          onChange: (event) =>
            ctx.actions.setPlaygroundScope(event.value === "sessions" ? "sessions" : "requests"),
        }),
        ui.button({
          key: "playground-run-button",
          text: "Run",
          icon: "flask",
          variant: "primary",
          disabled: pg.runStatus === "loading",
          loading: pg.runStatus === "loading",
          onPress: () => ctx.actions.runExpression(),
        }),
      ]),
      pg.runStatus === "loading"
        ? loadingView("Evaluating expression")
        : pg.runStatus === "error"
          ? ui.text(pg.runError ?? "Evaluation failed.", { size: 12, color: "status-danger", wrap: true })
          : pg.result
            ? resultView(pg.result)
            : ui.text("Write an expression and click Run to see results.", { size: 12, color: "text-weak" }),
    ]),
    section("From Description", [
      ui.row({ gap: 8, wrap: true, align: "center" }, [
        ui.col({ gap: 2, grow: 1, minW: 220 }, [
          ui.field({
            key: "playground-nl-field",
            editor: ctx.editors.playgroundNl,
            placeholder: "Describe the pattern to detect…",
            w: "full",
            onSubmit: () => ctx.actions.compilePlaygroundRule(),
          }),
        ]),
        ui.button({
          key: "playground-compile-button",
          text: "Generate rule",
          variant: "outline",
          disabled: pg.compileStatus === "loading",
          loading: pg.compileStatus === "loading",
          onPress: () => ctx.actions.compilePlaygroundRule(),
        }),
      ]),
      pg.compileStatus === "loading" ? loadingView("Compiling rule") : null,
      pg.compileError ? ui.text(pg.compileError, { size: 12, color: "status-danger", wrap: true }) : null,
      pg.compiled
        ? ui.col({ gap: 6 }, [
            ui.row({ gap: 8, wrap: true, align: "center" }, [
              ui.badge({
                text: pg.compiled.usedLlm ? "LLM Generated" : "Heuristic Template",
                variant: pg.compiled.usedLlm ? "accent" : "subtle",
              }),
              ui.button({
                key: "playground-use-rule-button",
                text: "Use This Rule",
                size: "small",
                variant: "primary",
                onPress: () => ctx.actions.useCompiledRule(),
              }),
            ]),
            Array.isArray(pg.compiled.notes) && pg.compiled.notes.length > 0
              ? ui.text(pg.compiled.notes.join(" "), { size: 11, color: "text-weak", wrap: true })
              : typeof pg.compiled.notes === "string" && pg.compiled.notes
                ? ui.text(pg.compiled.notes, { size: 11, color: "text-weak", wrap: true })
                : null,
            ui.code({ content: pg.compiled.markdown || "", language: "markdown", wrap: true, maxLines: 20 }),
            pg.savedMessage ? ui.text(pg.savedMessage, { size: 12, color: "status-success", wrap: true }) : null,
          ])
        : null,
    ]),
    section("Reference", [
      ui.collapsible(
        {
          key: "ref-fields",
          title: `Fields (${fields.length})`,
          open: pg.refs.fields,
          badge: String(fields.length),
          onToggle: (event) => ctx.actions.toggleRefPanel("fields", event.open ?? !pg.refs.fields),
        },
        [
          dataTable(
            [
              { key: "name", title: "Field", width: 160, mono: true },
              { key: "type", title: "Type", width: 110 },
              { key: "scope", title: "Scope", width: 80 },
              { key: "description", title: "Description", width: "full" },
            ],
            fieldRows,
            "No field schema loaded.",
          ),
        ],
      ),
      ui.collapsible(
        {
          key: "ref-functions",
          title: `Functions (${functions.length})`,
          open: pg.refs.functions,
          badge: String(functions.length),
          onToggle: (event) => ctx.actions.toggleRefPanel("functions", event.open ?? !pg.refs.functions),
        },
        [
          dataTable(
            [
              { key: "name", title: "Function", width: 150, mono: true },
              { key: "signature", title: "Signature", width: 220, mono: true },
              { key: "category", title: "Category", width: 90 },
              { key: "description", title: "Description", width: "full" },
            ],
            functionRows,
            "No function catalog loaded.",
          ),
        ],
      ),
      ui.collapsible(
        {
          key: "ref-metrics",
          title: `Metrics (${metrics.length})`,
          open: pg.refs.metrics,
          badge: String(metrics.length),
          onToggle: (event) => ctx.actions.toggleRefPanel("metrics", event.open ?? !pg.refs.metrics),
        },
        [
          dataTable(
            [
              { key: "name", title: "Metric", width: 160 },
              { key: "scope", title: "Scope", width: 80 },
              { key: "filterExpr", title: "Filter", width: "full", mono: true },
              { key: "aggregation", title: "Aggregation", width: 130, mono: true },
              { key: "source", title: "Source", width: 80 },
            ],
            metricRows,
            "No metric definitions loaded.",
          ),
        ],
      ),
    ]),
  ]);
}
