export interface DashboardStats {
  totalSessions: number;
  totalWorkspaces: number;
  totalRequests: number;
}

export interface DashboardWorkspace {
  id: string;
  name: string;
  recent?: boolean;
}

export type DashboardStatus = "idle" | "loading" | "ready" | "error" | "remote-unsupported";

export interface DashboardState {
  status: DashboardStatus;
  stats?: DashboardStats;
  workspaces?: DashboardWorkspace[];
  error?: string;
  refreshing?: boolean;
}

export type DashboardEvent =
  | { type: "load" }
  | { type: "loaded"; stats: DashboardStats; workspaces: DashboardWorkspace[] }
  | { type: "failed"; error: string }
  | { type: "retry" }
  | { type: "refresh" };

export function initialDashboardState(isLocal: boolean): DashboardState {
  return { status: isLocal ? "idle" : "remote-unsupported" };
}

export function dashboardReducer(state: DashboardState, event: DashboardEvent): DashboardState {
  if (state.status === "remote-unsupported") return state;

  switch (event.type) {
    case "load":
      if (state.status !== "idle" && state.status !== "error") return state;
      return { ...state, status: "loading", error: undefined };
    case "retry":
      if (state.status !== "error") return state;
      return { ...state, status: "loading", error: undefined };
    case "refresh":
      if (state.status !== "ready") return state;
      return { ...state, refreshing: true };
    case "loaded":
      return { status: "ready", stats: event.stats, workspaces: event.workspaces };
    case "failed": {
      const next: DashboardState = { ...state, status: "error", error: event.error };
      delete next.refreshing;
      return next;
    }
  }
}

export function dashboardBusy(state: DashboardState): boolean {
  return state.status === "loading" || state.refreshing === true;
}

export function defaultOpenTarget(hasRoutedSession: boolean): "panel" | "window" {
  return hasRoutedSession ? "panel" : "window";
}

export type WorkspaceRow = {
  id: string;
  name: string;
};

export function workspaceRows(workspaces: DashboardWorkspace[]): WorkspaceRow[] {
  return workspaces.map((workspace) => ({ id: workspace.id, name: workspace.name }));
}
