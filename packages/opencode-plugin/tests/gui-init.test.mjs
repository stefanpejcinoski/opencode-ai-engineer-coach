import { describe, expect, it, vi } from "vitest";

vi.mock("@opencode/plugin", () => ({
  default: { defineWindow: (setup) => setup },
}));

vi.mock("@opencode/ui", () => {
  const ui = new Proxy(
    {},
    { get: (_target, key) => (...args) => ({ type: String(key), args }) },
  );
  return { default: ui };
});

const { default: setupWindow } = await import("../gui/init.ts");

function makeHarness() {
  const registrations = { panels: [], windows: [], titlebarItems: [], commands: [] };
  const rpcCalls = [];
  const panelToggle = vi.fn();
  const windowOpen = vi.fn();
  const signalFire = vi.fn();
  const spawned = [];
  let local = true;
  let routed = null;
  const responses = {
    sync: { ok: true, json: { output: { sessions: 1 } } },
    getStats: {
      ok: true,
      json: { output: { totalSessions: 1, totalWorkspaces: 1, totalRequests: 2 } },
    },
    getWorkspaces: {
      ok: true,
      json: { output: [{ id: "repo", name: "repo", recent: true, harnesses: ["OpenCode"] }] },
    },
    getHarnesses: { ok: true, json: { output: ["OpenCode"] } },
  };
  const ctx = {
    GetService(name) {
      switch (name) {
        case "Server":
          return {
            IsLocal: () => local,
            RpcAsync: vi.fn(async (_rpcId, method) => {
              rpcCalls.push(method);
              return responses[method] ?? { ok: false, error: `unexpected ${method}` };
            }),
          };
        case "Layout":
          return { TogglePanel: panelToggle };
        case "Windows":
          return { Open: windowOpen };
        case "Sessions":
          return { Routed: () => routed };
        default:
          throw new Error(`unknown service ${name}`);
      }
    },
    CreateSignal: () => ({ Fire: signalFire }),
    AddPanel: (spec) => registrations.panels.push(spec),
    AddWindow: (spec) => registrations.windows.push(spec),
    AddTitlebarItem: (spec) => registrations.titlebarItems.push(spec),
    AddCommand: (spec) => registrations.commands.push(spec),
  };
  globalThis.task = {
    spawn: (run) => {
      spawned.push(run);
    },
  };
  setupWindow(ctx);
  return {
    registrations,
    rpcCalls,
    panelToggle,
    windowOpen,
    signalFire,
    spawned,
    setLocal: (value) => {
      local = value;
    },
    setRouted: (value) => {
      routed = value;
    },
  };
}

const view = { Memo: (_key, _version, build) => build() };

function findNode(node, predicate) {
  if (node === null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNode(item, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  if (node.args) return findNode(node.args, predicate);
  return null;
}

describe("GUI plugin wiring", () => {
  it("registers the panel, window, titlebar item, and commands with expected ids", () => {
    const h = makeHarness();
    expect(h.registrations.panels.map((p) => p.id)).toEqual(["dashboard"]);
    expect(h.registrations.windows.map((w) => w.id)).toEqual(["dashboard-window"]);
    expect(h.registrations.commands.map((c) => c.id).sort()).toEqual(["open", "open-window"]);
    const open = h.registrations.commands.find((c) => c.id === "open");
    expect(open.slash).toEqual({ name: "coach" });
    expect(open.title).toBe("AI Engineer Coach: Open dashboard");

    const titlebar = h.registrations.titlebarItems[0];
    expect(titlebar.alwaysInTitlebar).toBe(true);
    expect(titlebar.show()).toMatchObject({ label: "Coach", busy: false });

    h.setRouted(null);
    titlebar.run();
    expect(h.windowOpen).toHaveBeenCalledWith("dashboard-window");

    h.setRouted({ id: "session-1" });
    open.run();
    expect(h.panelToggle).toHaveBeenCalledWith("dashboard");

    h.registrations.commands.find((c) => c.id === "open-window").run();
    expect(h.windowOpen).toHaveBeenCalledTimes(2);
  });

  it("renders the remote notice with no RPC calls or spawned work", () => {
    const h = makeHarness();
    h.setLocal(false);
    const tree = h.registrations.panels[0].render(view, {});
    expect(h.rpcCalls).toEqual([]);
    expect(h.spawned).toEqual([]);
    expect(JSON.stringify(tree)).toContain("AI Engineer Coach analyzes local OpenCode data only.");
    expect(h.registrations.titlebarItems[0].show().busy).toBe(false);
  });

  it("loads local data once on render and refreshes on forced sync", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    expect(h.spawned).toHaveLength(1);
    await h.spawned[0]();
    expect(h.rpcCalls).toEqual(["sync", "getStats", "getWorkspaces", "getHarnesses"]);
    expect(h.signalFire).toHaveBeenCalled();

    const readyTree = panel.render(view, {});
    expect(h.spawned).toHaveLength(1);
    expect(JSON.stringify(readyTree)).toContain("AI Engineer Coach");

    const syncButton = findNode(
      readyTree,
      (node) => node.type === "button" && node.args?.[0]?.text === "Sync",
    );
    expect(syncButton).not.toBeNull();
    syncButton.args[0].onPress();
    expect(h.spawned).toHaveLength(2);

    const busyTree = panel.render(view, {});
    const busySyncButton = findNode(
      busyTree,
      (node) => node.type === "button" && node.args?.[0]?.text === "Sync",
    );
    expect(busySyncButton.args[0]).toMatchObject({ disabled: true, loading: true });

    await h.spawned[1]();
    expect(h.rpcCalls).toHaveLength(8);
  });
});
