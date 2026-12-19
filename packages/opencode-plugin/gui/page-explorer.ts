import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { ExplorerDetail, ExplorerField, ExplorerFieldsData } from "./data-types";
import { asFiniteNumber, formatNum, formatPct } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, emptyState, errorView, loadingView, pageHeader, section, statCard } from "./components";

function fillRate(field: ExplorerField): number {
  if (typeof field.fillRate === "number" && Number.isFinite(field.fillRate)) return field.fillRate;
  const total = asFiniteNumber(field.total);
  return total > 0 ? (asFiniteNumber(field.nonEmpty) / total) * 100 : 0;
}

function fieldRows(fields: ExplorerField[]): Record<string, any>[] {
  return fields.map((field, index) => ({
    id: `${field.name}-${index}`,
    name: field.name,
    type: field.type || "—",
    fill: `${Math.round(fillRate(field))}% filled`,
    description: field.description || "",
  }));
}

function detailView(ctx: PageContext, fields: ExplorerField[]): UiNode {
  const ex = ctx.ui.explorer;
  if (!ex.selectedField) return emptyState("Select a field to explore its distribution.");
  if (ex.status === "loading") return loadingView(`Loading ${ex.selectedField}`);
  if (ex.status === "error") {
    return errorView(ex.error ?? "Failed to load field distribution", () => {
      if (ex.selectedField) ctx.actions.selectExplorerField(ex.selectedField);
    });
  }
  const detail: ExplorerDetail = ex.detail ?? {};
  const field: ExplorerField | undefined =
    fields.find((f) => f.name === ex.selectedField) ?? (detail.field ? { ...detail.field, name: detail.field.name } : undefined);
  const fieldName = field?.name ?? ex.selectedField;
  const fieldType = field?.type ?? "";
  const stats = detail.stats;
  const histogram = asArray<{ label?: string; count?: number }>(detail.histogram);
  const topValues = asArray<{ value?: string; count?: number; pct?: number }>(detail.topValues);
  const sections: UiNode[] = [];
  const showsNumbers = stats !== null && stats !== undefined;
  const showsBoolean = detail.trueCount !== undefined || detail.falseCount !== undefined;
  const showsString = detail.topValues !== undefined || detail.uniqueCount !== undefined;
  const showsArray = detail.avgLength !== undefined || detail.emptyCount !== undefined;

  if (showsNumbers && stats) {
    sections.push(
      ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("Min", formatNum(stats.min)),
        statCard("P25", formatNum(stats.p25)),
        statCard("P50", formatNum(stats.p50)),
        statCard("Avg", stats.avg !== undefined ? String(stats.avg) : "—"),
        statCard("P75", formatNum(stats.p75)),
        statCard("Max", formatNum(stats.max)),
      ]),
      histogram.length > 0
        ? ui.chart({
            kind: "bar",
            labels: histogram.map((bin) => bin.label ?? ""),
            series: [{ name: "Count", values: histogram.map((bin) => asFiniteNumber(bin.count)), color: "accent" }],
            height: 150,
          })
        : ui.text("No histogram bins.", { size: 12, color: "text-weak" }),
      dataTable(
        [
          { key: "label", title: "Bin", width: "full" },
          { key: "count", title: "Count", width: 90, align: "end" },
        ],
        histogram.map((bin, i) => ({ id: `bin-${i}`, label: bin.label ?? "—", count: asFiniteNumber(bin.count) })),
        "No histogram data.",
      ),
    );
  } else if (showsBoolean) {
    sections.push(
      ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("True", formatNum(detail.trueCount)),
        statCard("False", formatNum(detail.falseCount)),
        statCard("True rate", formatPct(detail.trueRate)),
      ]),
    );
  } else if (showsString) {
    sections.push(
      ui.text(`${formatNum(detail.uniqueCount ?? topValues.length)} unique value(s) · ${formatNum(detail.count)} non-null`, {
        size: 12,
        color: "text-weak",
      }),
      dataTable(
        [
          { key: "value", title: "Value", width: "full" },
          { key: "count", title: "Count", width: 90, align: "end" },
          { key: "pct", title: "%", width: 80, align: "end" },
        ],
        topValues.map((entry, i) => ({
          id: `value-${i}`,
          value: entry.value ?? "—",
          count: asFiniteNumber(entry.count),
          pct: formatPct(entry.pct),
        })),
        "No values to show.",
      ),
    );
  } else if (showsArray) {
    sections.push(
      ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("Avg length", String(detail.avgLength ?? 0)),
        statCard("Empty count", formatNum(detail.emptyCount)),
        statCard("Empty rate", formatPct(detail.emptyRate)),
      ]),
    );
  } else {
    sections.push(
      ui.text(
        `Distribution summary is not available for this field type${fieldType ? ` (${fieldType})` : ""}. Non-null count: ${formatNum(detail.count)}.`,
        { size: 12, color: "text-weak" },
      ),
    );
  }

  return ui.col({ gap: 10 }, [
    ui.row({ gap: 8, wrap: true, align: "center" }, [
      ui.text(fieldName, { size: 15, weight: "semibold", color: "text-strong", mono: true }),
      fieldType ? ui.badge({ text: fieldType, variant: "subtle", mono: true }) : null,
      field?.scope ? ui.badge({ text: field.scope, variant: "neutral" }) : null,
      ui.spacer({ grow: 1 }),
      ui.button({
        key: "explorer-open-playground",
        text: "Open in Playground",
        size: "small",
        variant: "outline",
        onPress: () => ctx.actions.navigate("playground"),
      }),
    ]),
    field?.description ? ui.text(field.description, { size: 12, color: "text-weak", wrap: true }) : null,
    ...sections,
  ]);
}

export function renderExplorerPage(ctx: PageContext): UiNode {
  const d = asData<ExplorerFieldsData>(ctx.data);
  const fields = asArray<ExplorerField>(d.fields).filter((f) => f && typeof f === "object" && typeof f.name === "string");
  const query = ctx.editors.explorerSearch.Text().trim().toLowerCase();
  const filtered = fields.filter((field) => {
    if (!query) return true;
    return `${field.name} ${field.description ?? ""} ${field.type ?? ""}`.toLowerCase().includes(query);
  });
  const requestFields = filtered.filter((f) => f.scope === "request");
  const sessionFields = filtered.filter((f) => f.scope !== "request");
  const selected = ctx.ui.explorer.selectedField;

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader(
      "Data Explorer",
      `${formatNum(d.requestCount)} requests · ${formatNum(d.sessionCount)} sessions · ${fields.length} field(s)`,
    ),
    section("Fields", [
      ui.field({
        key: "explorer-search-field",
        editor: ctx.editors.explorerSearch,
        placeholder: "Filter fields…",
        icon: "magnifying-glass",
        clearable: true,
        w: "full",
      }),
      ui.col({ gap: 6 }, [
        ui.text(`Request Fields (${requestFields.length})`, { size: 12, weight: "semibold", color: "text-weak" }),
        dataTable(
          [
            { key: "name", title: "Field", width: 170, mono: true },
            { key: "type", title: "Type", width: 110 },
            { key: "fill", title: "Fill", width: 90 },
            { key: "description", title: "Description", width: "full" },
          ],
          fieldRows(requestFields),
          fields.length === 0 ? "No fields loaded for this filter." : "No request fields match the search.",
          {
            maxHeight: 320,
            selectedKey: selected ? `${selected}-0` : undefined,
            onRowPress: (row) => ctx.actions.selectExplorerField(String(row.name)),
          },
        ),
      ]),
      ui.col({ gap: 6 }, [
        ui.text(`Session Fields (${sessionFields.length})`, { size: 12, weight: "semibold", color: "text-weak" }),
        dataTable(
          [
            { key: "name", title: "Field", width: 170, mono: true },
            { key: "type", title: "Type", width: 110 },
            { key: "fill", title: "Fill", width: 90 },
            { key: "description", title: "Description", width: "full" },
          ],
          fieldRows(sessionFields),
          "No session fields match the search.",
          { maxHeight: 240, onRowPress: (row) => ctx.actions.selectExplorerField(String(row.name)) },
        ),
      ]),
    ]),
    section("Distribution", [detailView(ctx, fields)]),
  ]);
}
