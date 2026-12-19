import { describe, expect, it, vi } from "vitest";
import { createDashboardController, type DashboardControllerOptions } from "../gui/controller";

const stats = { totalSessions: 2, totalWorkspaces: 1, totalRequests: 5 };
const workspaces = [{ id: "opencode-1", name: "repo", harnesses: ["OpenCode"] }];
const harnesses = ["OpenCode"];

type FakeResponse = { ok: boolean; json?: unknown; error?: string };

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
      return { ok: true, json: { sessions: 1 } };
    case "getStats":
      return { ok: true, json: stats };
    case "getWorkspaces":
      return { ok: true, json: workspaces };
    case "getHarnesses":
      return { ok: true, json: harnesses };
    default:
      return { ok: false, error: `unexpected ${method}` };
  }
}

function setup(options: {
  handler: (method: string, input?: Record<string, unknown>) => FakeResponse;
  isLocal?: () => boolean;
}) {
  const { RpcAsync, calls } = fakeServer(options.handler);
  const tasks: Array<() => Promise<void>> = [];
  let changes = 0;
  const controller = createDashboardController({
    server: { RpcAsync },
    isLocal: options.isLocal ?? (() => true),
    spawn: (run) => {
      tasks.push(run);
    },
    onChange: () => {
      changes += 1;
    },
  } satisfies DashboardControllerOptions);
  return { controller, calls, tasks, changes: () => changes, RpcAsync };
}

describe("dashboard controller lifecycle", () => {
  it("shows error after a failed auto-load, does not auto-retry, and recovers on forced retry", async () => {
    let fail = true;
    const { controller, calls, tasks, changes } = setup({
      handler: (method) => {
        if (method === "sync" && fail) return { ok: false, error: "boom" };
        return successHandler(method);
      },
    });

    // Initial render auto-load: state is loading immediately, no synchronous signal fire.
    controller.ensureLoaded();
    expect(controller.state()).toEqual({ status: "loading" });
    expect(tasks).toHaveLength(1);
    expect(changes()).toBe(0);

    await tasks.shift()!();
    expect(controller.state()).toEqual({ status: "error", error: "boom" });
    expect(calls.map((c) => c.method)).toEqual(["sync"]);
    expect(changes()).toBe(1);

    // Redraws while errored must render the error state and must not spawn another RPC.
    controller.ensureLoaded();
    controller.ensureLoaded();
    expect(controller.state()).toEqual({ status: "error", error: "boom" });
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(1);
    expect(changes()).toBe(1);

    // Retry button/onSync: forced retry fires the signal and spawns a second attempt.
    fail = false;
    controller.ensureLoaded(true);
    expect(controller.state()).toEqual({ status: "loading" });
    expect(changes()).toBe(2);
    expect(tasks).toHaveLength(1);

    await tasks.shift()!();
    expect(controller.state()).toEqual({ status: "ready", stats, workspaces, harnesses });
    expect(changes()).toBe(3);
    expect(calls.map((c) => c.method)).toEqual([
      "sync",
      "sync",
      "getStats",
      "getWorkspaces",
      "getHarnesses",
    ]);

    // Redraws while ready do not refresh; Sync button forces a refresh.
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(changes()).toBe(3);

    controller.ensureLoaded(true);
    expect(controller.state()).toEqual({ status: "ready", stats, workspaces, harnesses, refreshing: true });
    expect(changes()).toBe(4);
    expect(tasks).toHaveLength(1);

    await tasks.shift()!();
    expect(controller.state()).toEqual({ status: "ready", stats, workspaces, harnesses });
    expect(changes()).toBe(5);
    expect(calls).toHaveLength(9);
  });

  it("keeps a failed forced refresh in error until the user retries", async () => {
    let fail = false;
    const { controller, calls, tasks } = setup({
      handler: (method) => {
        if (method === "sync" && fail) return { ok: false, error: "offline" };
        return successHandler(method);
      },
    });

    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().status).toBe("ready");

    fail = true;
    controller.ensureLoaded(true);
    expect(controller.state().refreshing).toBe(true);
    await tasks.shift()!();
    expect(controller.state().status).toBe("error");
    expect(controller.state().error).toBe("offline");
    const callsAfterFailure = calls.length;

    controller.ensureLoaded();
    controller.ensureLoaded();
    expect(controller.state().status).toBe("error");
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(callsAfterFailure);

    fail = false;
    controller.ensureLoaded(true);
    await tasks.shift()!();
    expect(controller.state().status).toBe("ready");
  });
});

describe("dashboard controller local/remote gating", () => {
  it("never calls RPC while remote and reloads normally after switching back to local", async () => {
    let local = false;
    const { controller, calls, tasks, changes } = setup({
      handler: successHandler,
      isLocal: () => local,
    });

    controller.ensureLoaded();
    controller.ensureLoaded(true);
    expect(controller.state()).toEqual({ status: "idle" });
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(0);
    expect(changes()).toBe(0);

    local = true;
    controller.ensureLoaded();
    await tasks.shift()!();
    expect(controller.state().status).toBe("ready");
    expect(calls).toHaveLength(4);

    local = false;
    controller.ensureLoaded();
    controller.ensureLoaded(true);
    expect(controller.state().status).toBe("ready");
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(4);

    local = true;
    controller.ensureLoaded();
    expect(tasks).toHaveLength(0);
    expect(calls).toHaveLength(4);
  });
});
