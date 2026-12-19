import plugin from "@opencode/plugin";
import { renderDashboard } from "./dashboard-view";
import { rpcClient } from "./rpc";
import {
  dashboardBusy,
  dashboardReducer,
  defaultOpenTarget,
  initialDashboardState,
  type DashboardState,
  type DashboardStats,
  type DashboardWorkspace,
} from "./view-model";

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Layout = ctx.GetService("Layout");
  const Windows = ctx.GetService("Windows");
  const Sessions = ctx.GetService("Sessions");

  const signal = ctx.CreateSignal();
  const rpc = rpcClient(Server);
  let state: DashboardState = initialDashboardState(Server.IsLocal());
  let inFlight = false;

  function ensureLoaded(force = false): void {
    if (inFlight || state.status === "remote-unsupported") return;
    if (state.status === "loading" || (state.status === "ready" && !force)) return;

    state = dashboardReducer(
      state,
      state.status === "error" ? { type: "retry" } : state.status === "ready" ? { type: "refresh" } : { type: "load" },
    );
    signal.Fire();

    inFlight = true;
    task.spawn(async () => {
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
        signal.Fire();
      }
    });
  }

  function openDefault(): void {
    if (defaultOpenTarget(Boolean(Sessions.Routed())) === "panel") {
      Layout.TogglePanel("dashboard");
    } else {
      Windows.Open("dashboard-window");
    }
  }

  ctx.AddPanel({
    id: "dashboard",
    title: "Coach",
    render: (view, _props) => {
      ensureLoaded();
      return renderDashboard(view, state, () => ensureLoaded(true));
    },
  });

  ctx.AddWindow({
    id: "dashboard-window",
    title: "AI Engineer Coach",
    width: 960,
    height: 700,
    minWidth: 420,
    minHeight: 360,
    render: (view) => {
      ensureLoaded();
      return renderDashboard(view, state, () => ensureLoaded(true));
    },
  });

  ctx.AddTitlebarItem({
    id: "coach",
    alwaysInTitlebar: true,
    show: () => ({
      label: "Coach",
      title: "AI Engineer Coach",
      busy: dashboardBusy(state),
    }),
    run: () => openDefault(),
  });

  ctx.AddCommand({
    id: "open",
    title: "AI Engineer Coach: Open dashboard",
    slash: { name: "coach" },
    run: () => openDefault(),
  });

  ctx.AddCommand({
    id: "open-window",
    title: "AI Engineer Coach: Open dashboard window",
    run: () => Windows.Open("dashboard-window"),
  });
});
