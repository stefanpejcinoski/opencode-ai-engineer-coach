import { describe, expect, it, vi } from "vitest";
import { detectLlmAvailability, generateCoachText } from "../src/llm";

type LlmCtx = Parameters<typeof detectLlmAvailability>[0];

function makeCtx(overrides: Record<string, unknown> = {}): LlmCtx {
  return {
    experimental: { generate: { text: vi.fn(async () => ({ text: "generated" })) } },
    model: {
      default: vi.fn(async () => ({
        data: { id: "model-id", modelID: "model-id", providerID: "provider" },
      })),
    },
    options: {},
    ...overrides,
  } as unknown as LlmCtx;
}

describe("LLM helper", () => {
  it("detects availability only when generate.text and a default model exist", async () => {
    await expect(detectLlmAvailability(makeCtx())).resolves.toBe(true);
    await expect(detectLlmAvailability(makeCtx({ experimental: {} }))).resolves.toBe(false);
    await expect(
      detectLlmAvailability(makeCtx({ model: { default: async () => ({ data: null }) } })),
    ).resolves.toBe(false);
    await expect(
      detectLlmAvailability(
        makeCtx({
          model: {
            default: async () => {
              throw new Error("no model");
            },
          },
        }),
      ),
    ).resolves.toBe(false);
  });

  it("generates explicit text with the default or configured model", async () => {
    const text = vi.fn(async () => ({ text: "hello" }));
    const ctx = makeCtx({ experimental: { generate: { text } } });
    await expect(generateCoachText(ctx, "prompt")).resolves.toBe("hello");
    expect(text).toHaveBeenCalledWith({
      prompt: "prompt",
      model: { providerID: "provider", id: "model-id" },
    });

    const configured = makeCtx({
      experimental: { generate: { text } },
      options: { model: "other/model-x" },
    });
    await generateCoachText(configured, "second");
    expect(text).toHaveBeenLastCalledWith({
      prompt: "second",
      model: { providerID: "other", id: "model-x" },
    });

    await generateCoachText(configured, "use key sk-123456789012345678901234567890");
    expect(text).toHaveBeenLastCalledWith({
      prompt: "use key [REDACTED:api-key]",
      model: { providerID: "other", id: "model-x" },
    });

    await expect(generateCoachText(makeCtx({ experimental: {} }), "x")).rejects.toThrow(/unavailable/);
  });
});
