import { describe, expect, it } from "vitest";
import {
  dashboardBusy,
  dashboardReducer,
  defaultOpenTarget,
  initialDashboardState,
  workspaceRows,
  type DashboardState,
} from "../gui/view-model";

const stats = { totalSessions: 2, totalWorkspaces: 1, totalRequests: 5 };
const workspaces = [{ id: "opencode-1", name: "repo", harnesses: ["OpenCode"] }];
const harnesses = ["OpenCode"];

describe("initialDashboardState", () => {
  it("starts idle on a local server", () => {
    expect(initialDashboardState(true)).toEqual({ status: "idle" });
  });

  it("is remote-unsupported on a remote server", () => {
    expect(initialDashboardState(false)).toEqual({ status: "remote-unsupported" });
  });
});

describe("dashboardReducer", () => {
  it("moves from idle through loading to ready", () => {
    const loading = dashboardReducer(initialDashboardState(true), { type: "load" });
    expect(loading.status).toBe("loading");

    const ready = dashboardReducer(loading, { type: "loaded", stats, workspaces, harnesses });
    expect(ready).toEqual({ status: "ready", stats, workspaces, harnesses });
  });

  it("ignores load while loading and while ready", () => {
    const loading: DashboardState = { status: "loading" };
    expect(dashboardReducer(loading, { type: "load" })).toBe(loading);

    const ready: DashboardState = { status: "ready", stats, workspaces, harnesses };
    expect(dashboardReducer(ready, { type: "load" })).toBe(ready);
  });

  it("retries from error to loading and clears the error", () => {
    const error: DashboardState = { status: "error", error: "boom" };

    const retrying = dashboardReducer(error, { type: "retry" });
    expect(retrying.status).toBe("loading");
    expect(retrying.error).toBeUndefined();
  });

  it("loads from error to loading and clears the error", () => {
    const error: DashboardState = { status: "error", error: "boom" };

    const loading = dashboardReducer(error, { type: "load" });
    expect(loading.status).toBe("loading");
    expect(loading.error).toBeUndefined();
  });

  it("ignores retry unless errored", () => {
    const idle: DashboardState = { status: "idle" };
    expect(dashboardReducer(idle, { type: "retry" })).toBe(idle);

    const loading: DashboardState = { status: "loading" };
    expect(dashboardReducer(loading, { type: "retry" })).toBe(loading);

    const ready: DashboardState = { status: "ready" };
    expect(dashboardReducer(ready, { type: "retry" })).toBe(ready);
  });

  it("records failures and clears the error when a later load succeeds", () => {
    const failed = dashboardReducer({ status: "loading" }, { type: "failed", error: "boom" });
    expect(failed).toEqual({ status: "error", error: "boom" });

    const loaded = dashboardReducer(failed, { type: "loaded", stats, workspaces, harnesses });
    expect(loaded).toEqual({ status: "ready", stats, workspaces, harnesses });
    expect(loaded.error).toBeUndefined();
  });

  it("handles an empty ready dashboard", () => {
    const loaded = dashboardReducer(
      { status: "loading" },
      {
        type: "loaded",
        stats: { totalSessions: 0, totalWorkspaces: 0, totalRequests: 0 },
        workspaces: [],
        harnesses: [],
      },
    );

    expect(loaded).toEqual({
      status: "ready",
      stats: { totalSessions: 0, totalWorkspaces: 0, totalRequests: 0 },
      workspaces: [],
      harnesses: [],
    });
  });

  it("ignores all events on a remote server", () => {
    const remote = initialDashboardState(false);

    expect(dashboardReducer(remote, { type: "load" })).toBe(remote);
    expect(dashboardReducer(remote, { type: "retry" })).toBe(remote);
    expect(dashboardReducer(remote, { type: "loaded", stats, workspaces, harnesses })).toBe(remote);
    expect(dashboardReducer(remote, { type: "failed", error: "boom" })).toBe(remote);
    expect(dashboardReducer(remote, { type: "refresh" })).toBe(remote);
  });

  it("marks a ready dashboard refreshing on refresh and clears it on load", () => {
    const ready: DashboardState = { status: "ready", stats, workspaces, harnesses };

    const refreshing = dashboardReducer(ready, { type: "refresh" });
    expect(refreshing).toEqual({ status: "ready", stats, workspaces, harnesses, refreshing: true });

    const refreshed = dashboardReducer(refreshing, { type: "loaded", stats, workspaces, harnesses });
    expect(refreshed).toEqual({ status: "ready", stats, workspaces, harnesses });
    expect(refreshed.refreshing).toBeUndefined();
  });

  it("clears refreshing when a forced refresh fails", () => {
    const refreshing: DashboardState = { status: "ready", stats, workspaces, harnesses, refreshing: true };

    const failed = dashboardReducer(refreshing, { type: "failed", error: "boom" });
    expect(failed).toEqual({ status: "error", stats, workspaces, harnesses, error: "boom" });
    expect(failed.refreshing).toBeUndefined();
  });

  it("ignores refresh unless ready", () => {
    const idle: DashboardState = { status: "idle" };
    expect(dashboardReducer(idle, { type: "refresh" })).toBe(idle);

    const loading: DashboardState = { status: "loading" };
    expect(dashboardReducer(loading, { type: "refresh" })).toBe(loading);

    const error: DashboardState = { status: "error", error: "boom" };
    expect(dashboardReducer(error, { type: "refresh" })).toBe(error);
  });
});

describe("dashboardBusy", () => {
  it("is true while loading or refreshing and false otherwise", () => {
    expect(dashboardBusy({ status: "idle" })).toBe(false);
    expect(dashboardBusy({ status: "loading" })).toBe(true);
    expect(dashboardBusy({ status: "ready" })).toBe(false);
    expect(dashboardBusy({ status: "ready", refreshing: true })).toBe(true);
    expect(dashboardBusy({ status: "error", error: "boom" })).toBe(false);
    expect(dashboardBusy({ status: "remote-unsupported" })).toBe(false);
  });
});

describe("defaultOpenTarget", () => {
  it("uses the side panel when a session is routed and the window otherwise", () => {
    expect(defaultOpenTarget(true)).toBe("panel");
    expect(defaultOpenTarget(false)).toBe("window");
  });
});

describe("workspaceRows", () => {
  it("formats harness lists for table rows", () => {
    expect(
      workspaceRows([
        { id: "opencode-1", name: "repo", harnesses: ["OpenCode", "Other"] },
        { id: "opencode-2", name: "empty" },
      ]),
    ).toEqual([
      { id: "opencode-1", name: "repo", harnessCount: 2, harnesses: "OpenCode, Other" },
      { id: "opencode-2", name: "empty", harnessCount: 0, harnesses: "" },
    ]);
  });
});
