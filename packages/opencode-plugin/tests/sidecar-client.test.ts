import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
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

  it("allows a per-request timeout override", async () => {
    const client = startClient(1000);
    await expect(client.request("hang", undefined, 50)).rejects.toThrow(/timeout after 50ms/);
  });

  it("ignores late events from an old child after a retry spawns a new one", async () => {
    const makeChild = () => {
      const child = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        stdin: PassThrough;
        kill: () => boolean;
      };
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.stdin = new PassThrough();
      child.kill = () => true;
      return child;
    };
    const first = makeChild();
    const second = makeChild();
    const children = [first, second];
    const spawnFn = (() => children.shift()!) as unknown as typeof spawn;
    const client = new SidecarClient({ binPath: "fake", requestTimeoutMs: 1000 }, spawnFn);
    clients.push(client);

    const one = client.request("one");
    const oneRejected = expect(one).rejects.toThrow("sidecar stdin error: boom");
    first.stdin.emit("error", new Error("boom"));
    await oneRejected;

    const two = client.request<{ ok: boolean }>("two");
    first.emit("exit", 1, null);
    first.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { ok: false } }) + "\n");
    second.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: 2, result: { ok: true } }) + "\n");
    await expect(two).resolves.toEqual({ ok: true });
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
