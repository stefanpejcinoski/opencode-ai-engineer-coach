import { describe, expect, it, vi } from "vitest";
import { createCoachController, type CoachControllerOptions } from "../gui/shell-controller";

type FakeResponse = { ok: boolean; json?: unknown; error?: string };

const workspaces = [
  { id: "ws-1", name: "repo", harnesses: ["OpenCode"] },
  { id: "ws-2", name: "other", harnesses: ["OpenCode"] },
];
const harnesses = ["OpenCode", "Claude Code"];
const dashboard = {
  stats: { totalSessions: 2, totalWorkspaces: 1, totalRequests: 5 },
  antiPatterns: { patterns: [], groupScores: [] },
};
const timeline = { sessions: [{ id: "s1", name: "One", turns: [] }] };
const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);

function fakeServer(handler: (method: string, input?: Record<string, unknown>) => FakeResponse) {
  const calls: Array<{ method: string; input?: Record<string, unknown> }> = [];
  const RpcAsync = vi.fn(async (_rpcId: string, method: string, input?: Record<string, unknown>) => {
    calls.push({ method, input });
    return handler(method, input);
  });
  return { RpcAsync, calls };
}

function successHandler(method: string): FakeResponse {
  switch (method) {
    case "sync":
      return { ok: true, json: { output: { sessions: 2 } } };
    case "getWorkspaces":
      return { ok: true, json: { output: workspaces } };
    case "getHarnesses":
      return { ok: true, json: { output: harnesses } };
    case "getCapabilities":
      return { ok: true, json: { output: { host: "desktop", llm: true } } };
    case "getDashboardData":
      return { ok: true, json: { output: dashboard } };
    case "getTimelineData":
      return { ok: true, json: { output: timeline } };
    case "getPatternsData":
      return { ok: true, json: { output: { heatmap: { heatmap: [] } } } };
    case "getRules":
      return { ok: true, json: { output: { rules: [{ id: "r1", name: "Rule 1" }] } } };
    case "getFieldSchema":
      return { ok: true, json: { output: { fields: [{ name: "messageLength", type: "number" }] } } };
    case "getFunctionCatalog":
      return { ok: true, json: { output: { functions: [{ name: "len" }] } } };
    case "getMetricList":
      return { ok: true, json: { output: { metrics: [{ id: "cancel_rate" }] } } };
    case "getDataExplorerFields":
      return {
        ok: true,
        json: { output: { fields: [{ name: "messageLength", scope: "request" }], requestCount: 5, sessionCount: 2 } },
      };
    default:
      return { ok: false, error: `unexpected ${method}` };
  }
}

function setup(options: {
  handler?: (method: string, input?: Record<string, unknown>) => FakeResponse;
  isLocal?: () => boolean;
}) {
  const handler = options.handler ?? successHandler;
  const { RpcAsync, calls } = fakeServer(handler);
  const tasks: Array<() => Promise<void>> = [];
  let changes = 0;
  const controller = createCoachController({
    server: { RpcAsync },
    isLocal: options.isLocal ?? (() => true),
    spawn: (run) => {
      tasks.push(run);
    },
    onChange: () => {
      changes += 1;
    },
    now: () => NOW,
  } satisfies CoachControllerOptions);
  return { controller, calls, tasks, changes: () => changes };
}

describe("coach shell controller loading", () => {
  it("syncs first, then loads shell metadata and the current page report", async () => {
    const { controller, calls, tasks, changes } = setup({});
    controller.ensureLoaded();
    expect(controller.state().shell.status).toBe("loading");
    expect(controller.state().page).toBe("dashboard");
    expect(tasks).toHaveLength(1);
    expect(changes()).toBe(0);

    await tasks.shift()!();
    const state = controller.state();
    expect(state.shell.status).toBe("ready");
    expect(state.shell.workspaces).toEqual(workspaces);
    expect(state.shell.harnesses).toEqual(harnesses);
    expect(state.shell.capabilities).toEqual({ host: "desktop", llm: true });
    expect(state.pages["dashboard|30d||"]).toEqual({ status: "ready", data: dashboard });
    expect(calls[0].method).toBe("sync");
    expect(calls.map((c) => c.method).sort()).toEqual([
      "getCapabilities",
      "getDashboardData",
      "getHarnesses",
      "getWorkspaces",
      "sync",
    ]);
    const dashboardCall = calls.find((c) => c.method === "getDashboardData")!;
    expect(dashboardCall.input?.filter).toMatchObject({});
    expect(typeof (dashboardCall.input?.filter as Record<string, unknown>).fromDate).toBe("string");
    expect(changes()).toBe(1);

    // Redraws never refetch while ready.
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(changes()).toBe(1);
  });

  it("loads a page on switch, caches per page+filter, and does not resync", async () => {
    const { controller, calls, tasks } = setup({});
    controller.ensureLoaded();
    await tasks.shift()!();
    const callsAfterInitial = calls.length;

    controller.setPage("timeline");
    expect(tasks).toHaveLength(1);
    expect(controller.state().page).toBe("timeline");
    expect(controller.state().pages["timeline|30d||"]).toEqual({ status: "loading" });
    await tasks.shift()!();
    expect(controller.state().pages["timeline|30d||"]).toEqual({ status: "ready", data: timeline });
    expect(calls.length).toBe(callsAfterInitial + 1);
    expect(calls[calls.length - 1].method).toBe("getTimelineData");

    // Switching back to dashboard uses its cached report, no new RPC.
    controller.setPage("dashboard");
    expect(tasks).toHaveLength(0);
    expect(controller.state().pages["dashboard|30d||"]).toEqual({ status: "ready", data: dashboard });
    expect(calls.length).toBe(callsAfterInitial + 1);
  });

  it("clears the cache on filter changes and reloads the current page with the new filter", async () => {
    const { controller, calls, tasks } = setup({});
    controller.ensureLoaded();
    await tasks.shift()!();
    controller.setPage("timeline");
    await tasks.shift()!();
    const callsBeforeFilter = calls.length;

    controller.setRange("7d");
    expect(controller.state().filter).toEqual({ range: "7d" });
    expect(Object.keys(controller.state().pages)).toEqual(["timeline|7d||"]);
    expect(tasks).toHaveLength(1);
    await tasks.shift()!();
    expect(controller.state().pages["timeline|7d||"].status).toBe("ready");
    expect(calls.length).toBe(callsBeforeFilter + 1);
    expect(calls[calls.length - 1].method).toBe("getTimelineData");
    expect(calls[calls.length - 1].input?.filter).toMatchObject({});
    expect(typeof (calls[calls.length - 1].input?.filter as Record<string, unknown>).fromDate).toBe("string");

    controller.setWorkspace("ws-1");
    await tasks.shift()!();
    expect(controller.state().filter).toEqual({ range: "7d", workspaceId: "ws-1" });
    expect(calls[calls.length - 1].input?.filter).toMatchObject({ workspaceId: "ws-1" });
    // no empty/undefined keys in the wire filter
    expect(calls[calls.length - 1].input?.filter).not.toHaveProperty("harness");
    expect(calls[calls.length - 1].input?.filter).not.toHaveProperty("toDate");

    controller.setHarness("OpenCode");
    await tasks.shift()!();
    expect(calls[calls.length - 1].input?.filter).toMatchObject({ workspaceId: "ws-1", harness: "OpenCode" });

    // A previous page's cache was discarded by filter changes.
    controller.setPage("dashboard");
    expect(tasks).toHaveLength(1);
    await tasks.shift()!();
    expect(calls[calls.length - 1].method).toBe("getDashboardData");
    expect(calls.filter((c) => c.method === "sync")).toHaveLength(1);
  });

  it("keeps a shell error without auto-retry and recovers on forced retry", async () => {
    let fail = true;
    const { controller, calls, tasks, changes } = setup({
      handler: (method) => {
        if (method === "sync" && fail) return { ok: false, error: "boom" };
        return successHandler(method);
      },
    });
    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().shell.status).toBe("error");
    expect(controller.state().shell.error).toBe("boom");
    expect(calls.map((c) => c.method)).toEqual(["sync"]);
    const changesAfterError = changes();

    controller.ensureLoaded();
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(1);
    expect(changes()).toBe(changesAfterError);

    fail = false;
    controller.ensureLoaded(true);
    expect(controller.state().shell.status).toBe("loading");
    expect(controller.state().shell.error).toBeUndefined();
    expect(changes()).toBe(changesAfterError + 1);
    expect(tasks).toHaveLength(1);
    await tasks.shift()!();
    expect(controller.state().shell.status).toBe("ready");
    expect(controller.state().pages["dashboard|30d||"]).toEqual({ status: "ready", data: dashboard });
  });

  it("records page report failures, keeps no auto-retry, and refreshes on force", async () => {
    let failPage = false;
    const { controller, calls, tasks } = setup({
      handler: (method) => {
        if (method === "getDashboardData" && failPage) return { ok: false, error: "report failed" };
        return successHandler(method);
      },
    });
    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().pages["dashboard|30d||"].status).toBe("ready");

    failPage = true;
    controller.ensureLoaded(true);
    expect(controller.state().shell.refreshing).toBe(true);
    expect(controller.state().pages["dashboard|30d||"]).toEqual({
      status: "ready",
      data: dashboard,
      refreshing: true,
    });
    await tasks.shift()!();
    expect(controller.state().shell.status).toBe("ready");
    expect(controller.state().pages["dashboard|30d||"]).toEqual({ status: "error", error: "report failed" });
    const callsAfterFailure = calls.length;

    controller.ensureLoaded();
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(callsAfterFailure);

    failPage = false;
    controller.ensureLoaded(true);
    await tasks.shift()!();
    expect(controller.state().pages["dashboard|30d||"]).toEqual({ status: "ready", data: dashboard });
  });

  it("normalizes playground, explorer and rules payloads", async () => {
    const { controller, tasks } = setup({});
    controller.ensureLoaded();
    await tasks.shift()!();

    controller.setPage("playground");
    await tasks.shift()!();
    expect(controller.state().pages["playground|30d||"]).toEqual({
      status: "ready",
      data: {
        fields: [{ name: "messageLength", type: "number" }],
        functions: [{ name: "len" }],
        metrics: [{ id: "cancel_rate" }],
      },
    });

    controller.setPage("explorer");
    await tasks.shift()!();
    expect(controller.state().pages["explorer|30d||"]).toEqual({
      status: "ready",
      data: { fields: [{ name: "messageLength", scope: "request" }], requestCount: 5, sessionCount: 2 },
    });

    controller.setPage("rules");
    await tasks.shift()!();
    expect(controller.state().pages["rules|30d||"]).toEqual({
      status: "ready",
      data: [{ id: "r1", name: "Rule 1" }],
    });
  });

  it("invalidatePage drops cached reports for that page and reloads the current one", async () => {
    const { controller, calls, tasks } = setup({});
    controller.ensureLoaded();
    await tasks.shift()!();
    controller.setPage("rules");
    await tasks.shift()!();
    controller.setPage("timeline");
    await tasks.shift()!();
    const callsBefore = calls.length;

    controller.invalidatePage("rules");
    expect(controller.state().pages["rules|30d||"]).toBeUndefined();
    expect(controller.state().pages["timeline|30d||"].status).toBe("ready");
    expect(tasks).toHaveLength(0);

    controller.setPage("rules");
    expect(tasks).toHaveLength(1);
    await tasks.shift()!();
    expect(calls.length).toBe(callsBefore + 1);
    expect(calls[calls.length - 1].method).toBe("getRules");
  });

  it("falls back when getHarnesses or getCapabilities fail but sync and workspaces succeed", async () => {
    const { controller, tasks } = setup({
      handler: (method) => {
        if (method === "getHarnesses") return { ok: false, error: "no harnesses" };
        if (method === "getCapabilities") return { ok: false, error: "no caps" };
        return successHandler(method);
      },
    });
    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().shell.status).toBe("ready");
    expect(controller.state().shell.harnesses).toEqual([]);
    expect(controller.state().shell.capabilities).toBeUndefined();
    expect(controller.state().pages["dashboard|30d||"].status).toBe("ready");
  });
});

describe("coach shell controller remote gating", () => {
  it("never calls RPC while remote and loads normally after switching back to local", async () => {
    let local = false;
    const { controller, calls, tasks, changes } = setup({ isLocal: () => local });
    controller.ensureLoaded();
    controller.ensureLoaded(true);
    expect(controller.state().shell.status).toBe("idle");
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(0);
    expect(changes()).toBe(0);

    local = true;
    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().shell.status).toBe("ready");
    expect(calls).toHaveLength(5);

    local = false;
    controller.ensureLoaded();
    controller.ensureLoaded(true);
    expect(controller.state().shell.status).toBe("ready");
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(5);

    local = true;
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(5);
  });
});
