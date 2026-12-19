import ui from "@opencode/ui";
import type { ToneToken } from "./format";

export type TableRow = Record<string, any>;

export function statCard(
  label: string,
  value: string | number,
  opts?: { tone?: ToneToken; sub?: string; minW?: number },
): UiNode {
  return ui.frame(
    {
      direction: "col",
      gap: 2,
      pad: 12,
      minW: opts?.minW ?? 120,
      fill: "surface-1",
      border: "border-weak",
      radius: 8,
    },
    [
      ui.text(String(value), { size: 20, weight: "semibold", color: opts?.tone ?? "text-strong" }),
      ui.text(label, { size: 11, color: "text-weak" }),
      opts?.sub ? ui.text(opts.sub, { size: 11, color: "text-weaker" }) : null,
    ],
  );
}

export function pageHeader(title: string, subtitle?: string, actions?: UiNode[]): UiNode {
  return ui.row({ gap: 12, align: "center", wrap: true, grow: 1 }, [
    ui.col({ gap: 2, grow: 1, shrink: true }, [
      ui.text(title, { size: 20, weight: "semibold", color: "text-strong" }),
      subtitle ? ui.text(subtitle, { size: 12, color: "text-weak" }) : null,
    ]),
    ...(actions ?? []),
  ]);
}

export function section(
  title: string,
  children: (UiNode | string | number | null | undefined | false)[],
  opts?: { actions?: UiNode[]; help?: string },
): UiNode {
  return ui.col({ gap: 8, grow: 1 }, [
    ui.row({ gap: 8, align: "center", wrap: true }, [
      ui.text(title, { size: 14, weight: "semibold", color: "text-strong", help: opts?.help }),
      ui.spacer({ grow: 1 }),
      ...(opts?.actions ?? []),
    ]),
    ...children,
  ]);
}

export function emptyState(message: string): UiNode {
  return ui.frame(
    { direction: "col", pad: 16, fill: "surface-1", border: "border-weak", radius: 8 },
    [ui.text(message, { color: "text-weak" })],
  );
}

export function notice(text: string, tone: "info" | "warning" | "danger" | "success" = "info"): UiNode {
  const fill =
    tone === "warning"
      ? "status-warning-bg"
      : tone === "danger"
        ? "status-danger-bg"
        : tone === "success"
          ? "status-success-bg"
          : "status-info-bg";
  const color =
    tone === "warning"
      ? "status-warning"
      : tone === "danger"
        ? "status-danger"
        : tone === "success"
          ? "status-success"
          : "status-info";
  return ui.frame({ direction: "col", pad: 10, fill, border: "border-weak", radius: 8 }, [
    ui.text(text, { size: 12, color }),
  ]);
}

export function loadingView(label: string): UiNode {
  return ui.col({ gap: 8 }, [
    ui.progressBar({ indeterminate: true, label }),
    ui.text("Loading…", { color: "text-weak" }),
  ]);
}

export function errorView(error: string | undefined, onRetry: () => void): UiNode {
  return ui.col({ gap: 8 }, [
    ui.text(error ?? "Request failed", { color: "status-danger" }),
    ui.button({ text: "Retry", variant: "primary", onPress: () => onRetry() }),
  ]);
}

export function dataTable(
  columns: UiTableColumn[],
  rows: TableRow[],
  emptyMessage: string,
  opts?: {
    rowKey?: string;
    onRowPress?: (row: TableRow, index: number) => void;
    selectedKey?: string;
    maxHeight?: number;
    compact?: boolean;
  },
): UiNode {
  if (rows.length === 0) return emptyState(emptyMessage);
  const rowKey = opts?.rowKey ?? "id";
  const props: UiTableProps = {
    columns,
    rows,
    rowKey,
    stickyHeader: true,
    compact: opts?.compact ?? true,
  };
  if (opts?.onRowPress) {
    const handler = opts.onRowPress;
    props.onRowPress = (event) => {
      if (event.row) {
        handler(event.row, event.index ?? 0);
      } else if (typeof event.key === "string") {
        const row = rows.find((r) => String(r[rowKey]) === event.key);
        if (row) handler(row, rows.indexOf(row));
      }
    };
  }
  if (opts?.selectedKey) props.selectedKey = opts.selectedKey;
  const table = ui.table(props);
  if (opts?.maxHeight) {
    // ui.table rows overflow a maxH box instead of clipping; use a fixed-height scroll viewport.
    const rowHeight = props.compact === false ? 32 : 26;
    const height = Math.min(opts.maxHeight, rowHeight * (rows.length + 1));
    return ui.col({ h: height, scrollY: true, minH: 0 }, [table]);
  }
  return table;
}

export function bulletList(items: string[] | undefined, emptyMessage?: string): UiNode {
  const list = (items ?? []).filter((item) => typeof item === "string" && item.trim().length > 0);
  if (list.length === 0) {
    return ui.text(emptyMessage ?? "No items.", { color: "text-weak", size: 12 });
  }
  return ui.col(
    { gap: 4 },
    list.map((item) => ui.text(`• ${item}`, { size: 12, color: "text-base", wrap: true })),
  );
}

export function keyValue(label: string, value: string | number): UiNode {
  return ui.row({ gap: 8, align: "center", justify: "between" }, [
    ui.text(label, { size: 12, color: "text-weak" }),
    ui.text(String(value), { size: 12, color: "text-strong" }),
  ]);
}

export function divider(): UiNode {
  return ui.divider({});
}
