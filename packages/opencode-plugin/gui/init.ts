import plugin from "@opencode/plugin";
import { createDashboardController } from "./controller";
import { renderDashboard } from "./dashboard-view";
import {
  dashboardBusy,
  defaultOpenTarget,
  initialDashboardState,
} from "./view-model";

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Layout = ctx.GetService("Layout");
  const Windows = ctx.GetService("Windows");
  const Sessions = ctx.GetService("Sessions");

  const signal = ctx.CreateSignal();
  const controller = createDashboardController({
    server: Server,
    isLocal: () => Server.IsLocal(),
    spawn: (run) => {
      task.spawn(run);
    },
    onChange: () => signal.Fire(),
  });

  function renderSurface(view: View): UiNode {
    if (!Server.IsLocal()) {
      return renderDashboard(view, initialDashboardState(false), () => {});
    }
    controller.ensureLoaded();
    return renderDashboard(view, controller.state(), () => controller.ensureLoaded(true));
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
    render: (view, _props) => renderSurface(view),
  });

  ctx.AddWindow({
    id: "dashboard-window",
    title: "AI Engineer Coach",
    width: 960,
    height: 700,
    minWidth: 420,
    minHeight: 360,
    render: (view) => renderSurface(view),
  });

  ctx.AddTitlebarItem({
    id: "coach",
    alwaysInTitlebar: true,
    show: () => ({
      label: "Coach",
      title: "AI Engineer Coach",
      busy: Server.IsLocal() && dashboardBusy(controller.state()),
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
