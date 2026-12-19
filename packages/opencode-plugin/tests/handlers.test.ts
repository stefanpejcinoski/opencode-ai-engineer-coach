import { describe, expect, it, vi } from "vitest";
import { createHandlers } from "../src/handlers";
import type { SidecarClient } from "../src/sidecar-client";

function makeFakeClient() {
  let notify: ((method: string, params: unknown) => void) | undefined;
  const request = vi.fn(async (method: string, params?: unknown) => ({ method, params }));
  const onNotification = vi.fn((handler: (method: string, params: unknown) => void) => {
    notify = handler;
  });
  return {
    request,
    onNotification,
    notify: (method: string, params: unknown) => notify?.(method, params),
    client: { request, onNotification } as unknown as SidecarClient,
  };
}

describe("createHandlers", () => {
  it("calls each sidecar method with empty params", async () => {
    const fake = makeFakeClient();
    const handlers = createHandlers(fake.client);

    expect(Object.keys(handlers).sort()).toEqual([
      "getHarnesses",
      "getStats",
      "getWorkspaces",
      "initialize",
      "sync",
    ]);

    await handlers.initialize();
    await handlers.sync();
    await handlers.getStats();
    await handlers.getWorkspaces();
    await handlers.getHarnesses();

    expect(fake.request.mock.calls).toEqual([
      ["initialize", {}],
      ["sync", {}, 300_000],
      ["getStats", {}],
      ["getWorkspaces", {}],
      ["getHarnesses", {}],
    ]);
  });

  it("forwards valid progress notifications emitted while sync is pending", async () => {
    const fake = makeFakeClient();
    const emit = vi.fn();
    const handlers = createHandlers(fake.client, emit);
    expect(fake.onNotification).toHaveBeenCalledTimes(1);

    const pending = handlers.sync();
    fake.notify("progress", { phase: 0, pct: 0, detail: "Discovering OpenCode data" });
    await pending;

    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith({ phase: 0, pct: 0, detail: "Discovering OpenCode data" });
  });

  it("ignores notifications with the wrong method or invalid progress shape", () => {
    const fake = makeFakeClient();
    const emit = vi.fn();
    createHandlers(fake.client, emit);

    fake.notify("progress", null);
    fake.notify("progress", "nope");
    fake.notify("progress", { phase: "1", pct: 50, detail: "x" });
    fake.notify("progress", { phase: 1, pct: 50 });
    fake.notify("log", { phase: 1, pct: 50, detail: "x" });

    expect(emit).not.toHaveBeenCalled();
  });

  it("tolerates progress notifications without an emitter", () => {
    const fake = makeFakeClient();
    createHandlers(fake.client);
    expect(() => fake.notify("progress", { phase: 5, pct: 100, detail: "Ready" })).not.toThrow();
  });
});
