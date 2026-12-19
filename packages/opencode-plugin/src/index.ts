import { Plugin } from "@opencode/plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHandlers, type ProgressParams } from "./handlers";
import { CoachRpc } from "./rpc";
import { resolveSidecarPath, SidecarClient } from "./sidecar-client";

const pluginRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export default Plugin.define({
  id: "ai-engineer-coach",
  async setup(ctx) {
    const client = new SidecarClient({ binPath: resolveSidecarPath(pluginRoot, process.env) });
    let emitProgress: (p: ProgressParams) => void = () => {};
    const handlers = createHandlers(client, (p) => emitProgress(p));
    const registration = await ctx.rpc.register(CoachRpc, handlers);
    emitProgress = (p) => {
      registration.events.emit("progress", p).catch((error) => {
        console.error("coach progress emit failed:", error);
      });
    };
    return () => client.dispose();
  },
});
