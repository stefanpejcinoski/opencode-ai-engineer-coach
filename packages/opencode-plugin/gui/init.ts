import plugin from "@opencode/plugin";
import { createCoachApp, type AppEditors } from "./app";
import { coachBusy, isCoachPage } from "./app-model";
import { createHostSystem } from "./host";
import { rpcClient } from "./rpc";
import { createCoachController } from "./shell-controller";
import { defaultOpenTarget } from "./view-model";

function optionalService<T>(get: () => T): T | undefined {
  try {
    return get();
  } catch {
    return undefined;
  }
}

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Layout = ctx.GetService("Layout");
  const Windows = ctx.GetService("Windows");
  const Sessions = ctx.GetService("Sessions");
  const System = ctx.GetService("System");
  const hostSystem = createHostSystem({
    system: System,
    store: optionalService(() => ctx.GetService("Store")),
    dialog: optionalService(() => ctx.GetService("Dialog")),
    toast: optionalService(() => ctx.GetService("Toast")),
  });

  const signal = ctx.CreateSignal();
  const bump = () => {
    signal.Fire();
  };
  const spawn = (run: () => Promise<void>) => {
    task.spawn(run);
  };

  const controller = createCoachController({
    server: Server,
    isLocal: () => Server.IsLocal(),
    spawn,
    onChange: bump,
  });

  const editors: AppEditors = {
    ruleSearch: ctx.CreateEditor(""),
    ruleSource: ctx.CreateEditor(""),
    ruleNl: ctx.CreateEditor(""),
    playgroundExpr: ctx.CreateEditor(""),
    playgroundNl: ctx.CreateEditor(""),
    explorerSearch: ctx.CreateEditor(""),
    tokenBudget: ctx.CreateEditor(""),
  };
  for (const editor of Object.values(editors)) {
    editor.Changed.Connect(() => bump());
  }

  const app = createCoachApp({
    controller,
    editors,
    spawn,
    rpc: rpcClient(Server),
    onChange: bump,
    system: hostSystem,
  });

  const savedPage = hostSystem.Preferences?.get<string>("page", "dashboard");
  if (savedPage && isCoachPage(savedPage) && savedPage !== "dashboard") {
    controller.setPage(savedPage);
  }

  function renderSurface(view: View): UiNode {
    if (!Server.IsLocal()) {
      return app.render(view, true);
    }
    controller.ensureLoaded();
    return app.render(view);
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
    width: 1200,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    render: (view) => renderSurface(view),
  });

  ctx.AddTitlebarItem({
    id: "coach",
    alwaysInTitlebar: true,
    show: () => ({
      label: "Coach",
      title: "AI Engineer Coach",
      icon: "graduation-cap",
      busy: Server.IsLocal() && coachBusy(controller.state()),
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
