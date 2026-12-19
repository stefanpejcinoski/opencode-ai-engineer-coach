export interface DashboardStats {
  totalSessions: number;
  totalWorkspaces: number;
  totalRequests: number;
}

export interface DashboardWorkspace {
  id: string;
  name: string;
  recent?: boolean;
  harnesses?: string[];
}

export type DashboardStatus = "idle" | "loading" | "ready" | "error" | "remote-unsupported";

export interface DashboardState {
  status: DashboardStatus;
  stats?: DashboardStats;
  workspaces?: DashboardWorkspace[];
  harnesses?: string[];
  error?: string;
}

export type DashboardEvent =
  | { type: "load" }
  | { type: "loaded"; stats: DashboardStats; workspaces: DashboardWorkspace[]; harnesses: string[] }
  | { type: "failed"; error: string }
  | { type: "retry" };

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
    case "loaded":
      return { status: "ready", stats: event.stats, workspaces: event.workspaces, harnesses: event.harnesses };
    case "failed":
      return { ...state, status: "error", error: event.error };
  }
}

export function defaultOpenTarget(hasRoutedSession: boolean): "panel" | "window" {
  return hasRoutedSession ? "panel" : "window";
}

export type WorkspaceRow = {
  id: string;
  name: string;
  harnessCount: number;
  harnesses: string;
};

export function workspaceRows(workspaces: DashboardWorkspace[]): WorkspaceRow[] {
  return workspaces.map((workspace) => {
    const harnesses = workspace.harnesses ?? [];
    return {
      id: workspace.id,
      name: workspace.name,
      harnessCount: harnesses.length,
      harnesses: harnesses.join(", "),
    };
  });
}
