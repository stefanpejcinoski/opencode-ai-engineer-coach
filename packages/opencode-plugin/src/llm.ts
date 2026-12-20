import { Plugin } from "@opencode/plugin";
import { redactSecrets } from "./core/redact-secrets";

type CoachPluginContext = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0];

export interface CoachModelRef {
  providerID: string;
  id: string;
  variant?: string;
}

function generateText(
  ctx: CoachPluginContext,
): ((input: { prompt: string; model?: CoachModelRef }) => Promise<{ text: string }>) | undefined {
  const generate = (ctx as Partial<CoachPluginContext>).experimental?.generate;
  const text = generate?.text;
  if (!generate || typeof text !== "function") return undefined;
  return (input) => text.call(generate, input);
}

export async function detectLlmAvailability(ctx: CoachPluginContext): Promise<boolean> {
  if (!generateText(ctx)) return false;
  const model = (ctx as Partial<CoachPluginContext>).model;
  if (!model || typeof model.default !== "function") return false;
  try {
    const resolved = await model.default();
    return Boolean(resolved && resolved.data);
  } catch {
    return false;
  }
}

function modelFromOptions(options: unknown): CoachModelRef | undefined {
  if (typeof options !== "object" || options === null) return undefined;
  const raw = (options as Record<string, unknown>).model;
  if (typeof raw === "string") {
    const [providerID, ...rest] = raw.split("/");
    const id = rest.join("/");
    return providerID && id ? { providerID, id } : undefined;
  }
  if (typeof raw === "object" && raw !== null) {
    const rec = raw as Record<string, unknown>;
    const providerID = typeof rec.providerID === "string" ? rec.providerID : undefined;
    const id = typeof rec.id === "string" ? rec.id : typeof rec.modelID === "string" ? rec.modelID : undefined;
    if (providerID && id) {
      return { providerID, id, ...(typeof rec.variant === "string" ? { variant: rec.variant } : {}) };
    }
  }
  return undefined;
}

async function resolveDefaultModel(ctx: CoachPluginContext): Promise<CoachModelRef | undefined> {
  const model = (ctx as Partial<CoachPluginContext>).model;
  if (!model || typeof model.default !== "function") return undefined;
  const resolved = await model.default();
  const info = resolved?.data as { id?: string; modelID?: string; providerID?: string } | null | undefined;
  if (!info || !info.providerID) return undefined;
  const id = info.modelID ?? info.id;
  return id ? { providerID: info.providerID, id } : undefined;
}

/** Explicit stateless model call used by server-side LLM helpers. */
export async function generateCoachText(
  ctx: CoachPluginContext,
  prompt: string,
  model?: CoachModelRef,
): Promise<string> {
  const generate = generateText(ctx);
  if (!generate) throw new Error("LLM generation is unavailable in this OpenCode host");
  const resolved = model ?? modelFromOptions(ctx.options) ?? (await resolveDefaultModel(ctx));
  if (!resolved) throw new Error("No default model is available");
  const result = await generate({ prompt: redactSecrets(prompt), model: resolved });
  return result.text;
}
