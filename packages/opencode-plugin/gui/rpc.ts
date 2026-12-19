const RPC_ID = "ai-engineer-coach";

export type ServerLike = {
  RpcAsync: (
    rpcId: string,
    method: string,
    input?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; json?: unknown; error?: string }>;
};

export function rpcClient(server: ServerLike): <T>(method: string, input?: Record<string, unknown>) => Promise<T> {
  return async <T>(method: string, input?: Record<string, unknown>): Promise<T> => {
    const res = await server.RpcAsync(RPC_ID, method, input);
    if (!res.ok) throw new Error(res.error ?? "Request failed");
    return res.json as T;
  };
}
