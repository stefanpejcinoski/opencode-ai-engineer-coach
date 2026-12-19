import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveSidecarPath, SidecarClient } from "../src/sidecar-client";

const fakeSidecar = fileURLToPath(new URL("./fake-sidecar.mjs", import.meta.url));

const spawnNode = ((binPath: string, args?: readonly string[], options?: unknown) =>
  spawn(process.execPath, [binPath, ...(args ?? [])], options as never)) as unknown as typeof spawn;

const clients: SidecarClient[] = [];

function startClient(requestTimeoutMs = 1000): SidecarClient {
  const client = new SidecarClient({ binPath: fakeSidecar, requestTimeoutMs }, spawnNode);
  clients.push(client);
  client.start();
  return client;
}

afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  vi.restoreAllMocks();
});

describe("SidecarClient", () => {
  it("resolves correlated responses including out-of-order replies", async () => {
    type Echo = { method: string; params: { n: number } };
    const client = startClient();
    const order: string[] = [];
    const slow = client.request<Echo>("slow", { n: 1 }).then((r) => {
      order.push("slow");
      return r;
    });
    const fast = client.request<Echo>("fast", { n: 2 }).then((r) => {
      order.push("fast");
      return r;
    });

    const [slowRes, fastRes] = await Promise.all([slow, fast]);
    expect(slowRes).toEqual({ method: "slow", params: { n: 1 } });
    expect(fastRes).toEqual({ method: "fast", params: { n: 2 } });
    expect(order).toEqual(["fast", "slow"]);
  });

  it("forwards progress notifications", async () => {
    const client = startClient();
    const received: Array<{ method: string; params: unknown }> = [];
    client.onNotification((method, params) => received.push({ method, params }));

    await expect(client.request("sync")).resolves.toEqual({ sessions: 3 });
    expect(received).toEqual([
      { method: "progress", params: { phase: 2, pct: 50, detail: "Halfway" } },
    ]);
  });

  it("rejects with the JSON-RPC error", async () => {
    const client = startClient();
    const err = await client.request("fail").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("Method not found: fail");
    expect((err as Error & { code?: number }).code).toBe(-32601);
  });

  it("rejects after timeout", async () => {
    const client = startClient(200);
    await expect(client.request("hang")).rejects.toThrow(/timeout/i);
  });

  it("rejects pending requests when the child exits", async () => {
    const client = startClient();
    await expect(client.request("exit")).rejects.toThrow(/exited/i);
  });

  it("rejects pending requests on dispose and dispose is idempotent", async () => {
    const client = startClient();
    const pending = client.request("hang");
    client.dispose();
    await expect(pending).rejects.toThrow(/disposed/i);
    expect(() => client.dispose()).not.toThrow();
  });

  it("buffers partial stdout lines until complete", async () => {
    const client = startClient();
    await expect(client.request("chunked")).resolves.toEqual({ chunked: true });
  });

  it("logs stderr through console.error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = startClient();
    await expect(client.request("log")).resolves.toEqual({ ok: true });
    await vi.waitFor(() =>
      expect(spy).toHaveBeenCalledWith(expect.stringContaining("sidecar log line")),
    );
  });
});

describe("resolveSidecarPath", () => {
  it("prefers AICOACH_SIDECAR_BIN when set", () => {
    expect(
      resolveSidecarPath("/plugin", { AICOACH_SIDECAR_BIN: "/custom/sidecar" }, "linux"),
    ).toBe("/custom/sidecar");
  });

  it("resolves the bundled binary path for the platform", () => {
    expect(resolveSidecarPath("/plugin", {}, "linux")).toBe(
      path.join("/plugin", "bin", "coach-sidecar"),
    );
    expect(resolveSidecarPath("/plugin", {}, "win32")).toBe(
      path.join("/plugin", "bin", "coach-sidecar.exe"),
    );
  });
});
