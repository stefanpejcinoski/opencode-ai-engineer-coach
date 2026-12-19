import { describe, expect, it, vi } from "vitest";
import { CoachRpc } from "../src/rpc";

const mocks = vi.hoisted(() => {
  const request = vi.fn(async () => ({}));
  const dispose = vi.fn();
  let notify: ((method: string, params: unknown) => void) | undefined;
  const onNotification = vi.fn((handler: (method: string, params: unknown) => void) => {
    notify = handler;
  });
  return {
    request,
    dispose,
    onNotification,
    notify: (method: string, params: unknown) => notify?.(method, params),
  };
});

vi.mock("../src/sidecar-client", () => ({
  resolveSidecarPath: vi.fn(() => "/fake/coach-sidecar"),
  SidecarClient: class {
    request = mocks.request;
    onNotification = mocks.onNotification;
    dispose = mocks.dispose;
  },
}));

import plugin from "../src/index";

describe("server plugin", () => {
  it("registers CoachRpc handlers once, forwards progress, and disposes on cleanup", async () => {
    const emit = vi.fn(async () => {});
    const register = vi.fn(async (_definition: unknown, _handlers: unknown) => ({
      events: { emit },
    }));
    const ctx = { rpc: { register } } as unknown as Parameters<typeof plugin.setup>[0];

    const cleanup = await plugin.setup(ctx);

    expect(plugin.id).toBe("ai-engineer-coach");
    expect(register).toHaveBeenCalledTimes(1);
    const [definition, handlers] = register.mock.calls[0];
    expect(definition).toBe(CoachRpc);
    expect(mocks.onNotification).toHaveBeenCalledTimes(1);

    await (handlers as { sync: () => Promise<unknown> }).sync();
    expect(mocks.request).toHaveBeenCalledWith("sync", {}, 300_000);

    mocks.notify("progress", { phase: 1, pct: 50, detail: "Halfway" });
    expect(emit).toHaveBeenCalledWith("progress", { phase: 1, pct: 50, detail: "Halfway" });

    if (typeof cleanup === "function") cleanup();
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
  });

  it("logs progress emit failures instead of leaving an unhandled rejection", async () => {
    const error = new Error("emit failed");
    const emit = vi.fn(async () => {
      throw error;
    });
    const register = vi.fn(async () => ({ events: { emit } }));
    const ctx = { rpc: { register } } as unknown as Parameters<typeof plugin.setup>[0];
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const cleanup = await plugin.setup(ctx);
      mocks.notify("progress", { phase: 1, pct: 10, detail: "Starting" });
      await vi.waitFor(() => {
        expect(errorSpy).toHaveBeenCalledWith("coach progress emit failed:", error);
      });
      if (typeof cleanup === "function") cleanup();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
