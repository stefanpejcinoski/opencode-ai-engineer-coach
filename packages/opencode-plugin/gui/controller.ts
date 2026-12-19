import { rpcClient, type ServerLike } from "./rpc";
import {
  dashboardReducer,
  initialDashboardState,
  type DashboardState,
  type DashboardStats,
  type DashboardWorkspace,
} from "./view-model";

export interface DashboardControllerOptions {
  server: ServerLike;
  isLocal: () => boolean;
  spawn: (run: () => Promise<void>) => void;
  onChange: () => void;
}

export interface DashboardController {
  state(): DashboardState;
  ensureLoaded(force?: boolean): void;
}

export function createDashboardController(options: DashboardControllerOptions): DashboardController {
  const rpc = rpcClient(options.server);
  let state: DashboardState = initialDashboardState(true);
  let inFlight = false;

  function ensureLoaded(force = false): void {
    if (!options.isLocal()) return;
    if (inFlight || state.status === "loading" || state.status === "remote-unsupported") return;
    if ((state.status === "ready" || state.status === "error") && !force) return;

    state = dashboardReducer(
      state,
      state.status === "error" ? { type: "retry" } : state.status === "ready" ? { type: "refresh" } : { type: "load" },
    );
    inFlight = true;
    if (force) options.onChange();

    options.spawn(async () => {
      try {
        await rpc<{ sessions: number }>("sync", {});
        const [stats, workspaces, harnesses] = await Promise.all([
          rpc<DashboardStats>("getStats", {}),
          rpc<DashboardWorkspace[]>("getWorkspaces", {}),
          rpc<string[]>("getHarnesses", {}),
        ]);
        state = dashboardReducer(state, { type: "loaded", stats, workspaces, harnesses });
      } catch (error) {
        state = dashboardReducer(state, {
          type: "failed",
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        inFlight = false;
        options.onChange();
      }
    });
  }

  return { state: () => state, ensureLoaded };
}
