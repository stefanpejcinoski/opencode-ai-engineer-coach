import ui from "@opencode/ui";
import { dashboardBusy, workspaceRows, type DashboardState } from "./view-model";

function statCard(label: string, value: number): UiNode {
  return ui.frame(
    {
      direction: "col",
      gap: 2,
      pad: 12,
      minW: 110,
      fill: "surface-1",
      border: "border-weak",
      radius: 8,
    },
    [
      ui.text(String(value), { size: 20, weight: "semibold" }),
      ui.text(label, { size: 11, color: "text-weak" }),
    ],
  );
}

function loadingView(): UiNode {
  return ui.col({ gap: 8 }, [
    ui.progressBar({ indeterminate: true, label: "Loading dashboard" }),
    ui.text("Loading…", { color: "text-weak" }),
  ]);
}

function remoteNotice(): UiNode {
  return ui.col({ grow: 1, center: true, pad: 24 }, [
    ui.text("AI Engineer Coach analyzes local OpenCode data only.", {
      color: "text-weak",
      textAlign: "center",
    }),
  ]);
}

function errorView(error: string | undefined, onSync: () => void): UiNode {
  return ui.col({ gap: 8 }, [
    ui.text(error ?? "Request failed", { color: "status-danger" }),
    ui.button({ text: "Retry", variant: "primary", onPress: () => onSync() }),
  ]);
}

function readyView(state: DashboardState, onSync: () => void): UiNode {
  const stats = state.stats ?? { totalSessions: 0, totalWorkspaces: 0, totalRequests: 0 };
  const rows = workspaceRows(state.workspaces ?? []);
  const busy = dashboardBusy(state);

  return ui.col({ gap: 12, grow: 1 }, [
    ui.row({ gap: 12, align: "center", wrap: true }, [
      statCard("Sessions", stats.totalSessions),
      statCard("Requests", stats.totalRequests),
      statCard("Workspaces", stats.totalWorkspaces),
      ui.spacer({ grow: 1 }),
      ui.button({
        text: "Sync",
        variant: "primary",
        disabled: busy,
        loading: busy,
        onPress: () => onSync(),
      }),
    ]),
    ui.table({
      columns: [
        { key: "name", title: "Workspace", width: "full" },
        { key: "harnesses", title: "Harnesses" },
      ],
      rows,
      rowKey: "id",
      grow: 1,
    }),
  ]);
}

function renderBody(state: DashboardState, onSync: () => void): UiNode {
  switch (state.status) {
    case "idle":
    case "loading":
      return loadingView();
    case "remote-unsupported":
      return remoteNotice();
    case "error":
      return errorView(state.error, onSync);
    case "ready":
      return readyView(state, onSync);
  }
}

export function renderDashboard(view: View, state: DashboardState, onSync: () => void): UiNode {
  const version = JSON.stringify([
    state.status,
    state.refreshing ?? false,
    state.error ?? null,
    state.stats ?? null,
    state.workspaces ?? null,
    state.harnesses ?? null,
  ]);

  const dashboard =
    view.Memo("coach-dashboard", version, () =>
      ui.frame({ direction: "col", grow: 1, pad: 16, gap: 12 }, [
        ui.text("AI Engineer Coach", { size: 18, weight: "semibold" }),
        renderBody(state, onSync),
      ]),
    ) ?? ui.text("AI Engineer Coach");

  return dashboard;
}
