import { describe, expect, it, vi } from "vitest";
import { rpcClient } from "../gui/rpc";

describe("rpcClient", () => {
  it("unwraps the RPC output envelope for object results", async () => {
    const RpcAsync = vi.fn(async () => ({ ok: true, json: { output: { totalSessions: 3 } } }));
    const rpc = rpcClient({ RpcAsync });

    await expect(rpc("getStats", {})).resolves.toEqual({ totalSessions: 3 });
    expect(RpcAsync).toHaveBeenCalledWith("ai-engineer-coach", "getStats", {});
  });

  it("unwraps the RPC output envelope for array results", async () => {
    const RpcAsync = vi.fn(async () => ({
      ok: true,
      json: { output: [{ id: "repo", name: "repo", harnesses: ["OpenCode"] }] },
    }));
    const rpc = rpcClient({ RpcAsync });

    await expect(rpc("getWorkspaces", {})).resolves.toEqual([
      { id: "repo", name: "repo", harnesses: ["OpenCode"] },
    ]);
  });

  it("rejects with the server error when ok is false", async () => {
    const rpc = rpcClient({ RpcAsync: async () => ({ ok: false, error: "boom" }) });

    await expect(rpc("sync")).rejects.toThrow("boom");
  });

  it("rejects with Request failed when the error is missing", async () => {
    const rpc = rpcClient({ RpcAsync: async () => ({ ok: false }) });

    await expect(rpc("sync")).rejects.toThrow("Request failed");
  });
});
