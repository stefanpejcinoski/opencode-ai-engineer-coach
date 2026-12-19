import { describe, expect, it, vi } from "vitest";
import { rpcClient } from "../gui/rpc";

describe("rpcClient", () => {
  it("calls the coach RPC and returns json on success", async () => {
    const RpcAsync = vi.fn(async () => ({ ok: true, json: { totalSessions: 3 } }));
    const rpc = rpcClient({ RpcAsync });

    await expect(rpc("getStats", {})).resolves.toEqual({ totalSessions: 3 });
    expect(RpcAsync).toHaveBeenCalledWith("ai-engineer-coach", "getStats", {});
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
