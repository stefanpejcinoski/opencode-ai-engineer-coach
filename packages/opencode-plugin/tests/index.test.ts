import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CoachRpc } from "../src/rpc";

import plugin from "../src/index";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const originalEnv = {
  HOME: process.env.HOME,
  XDG_DATA_HOME: process.env.XDG_DATA_HOME,
  LOCALAPPDATA: process.env.LOCALAPPDATA,
};

beforeEach(() => {
  process.env.HOME = path.join(repoRoot, "fixtures");
  process.env.XDG_DATA_HOME = path.join(repoRoot, "fixtures");
  delete process.env.LOCALAPPDATA;
});

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.restoreAllMocks();
});

async function setupPlugin(emit = vi.fn(async () => {})) {
  const register = vi.fn(async (_definition: unknown, _handlers: unknown) => ({
    events: { emit },
  }));
  const ctx = { rpc: { register } } as unknown as Parameters<typeof plugin.setup>[0];
  await plugin.setup(ctx);
  expect(register).toHaveBeenCalledTimes(1);
  const [definition, handlers] = register.mock.calls[0];
  return {
    emit,
    register,
    definition,
    handlers: handlers as Record<string, (input?: unknown) => Promise<unknown>>,
  };
}

describe("server plugin", () => {
  it("registers the in-process CoachRpc handlers and answers RPC calls from fixtures", async () => {
    const { definition, handlers, emit } = await setupPlugin();

    expect(plugin.id).toBe("ai-engineer-coach");
    expect(definition).toBe(CoachRpc);
    expect(Object.keys(handlers).sort()).toEqual(
      [
        "initialize",
        "sync",
        "getStats",
        "getWorkspaces",
        "getDashboardData",
        "getOutputData",
        "setTokenBudget",
        "getPatternsData",
        "getAntiPatterns",
        "getRecommendations",
        "getTimelineData",
        "getCuriosity",
        "getContextHealth",
        "getWorkspaceContextSessions",
        "getImageGallery",
        "getInsights",
        "getFlowState",
        "getWorkflowOptimization",
        "getSessions",
        "getSessionDetail",
        "getRules",
        "getRuleSource",
        "saveRule",
        "testRule",
        "evaluateExpression",
        "getFieldSchema",
        "getFunctionCatalog",
        "getMetricPrimitives",
        "getMetricList",
        "getDataExplorerFields",
        "getDataExplorer",
        "getLevelUpData",
        "getSummaryExport",
        "exportShareCard",
        "compileNlRule",
        "generateLearningQuiz",
        "generateLearningResources",
        "explainRule",
        "reviewContextFiles",
        "discoverCatalog",
        "installCatalogItem",
        "getRuleTrust",
        "approveRuleFile",
        "rejectRuleFile",
        "revokeRuleFile",
        "updateRuleThreshold",
        "getRuleCoverage",
        "getSdlcToolAnalysis",
        "getSdlcRepoScan",
        "getCapabilities",
      ].sort(),
    );
    expect(emit).toHaveBeenCalledWith("progress", {
      phase: 5,
      pct: 100,
      detail: "Coach ready",
    });

    await expect(handlers.initialize()).resolves.toMatchObject({
      protocolVersion: expect.any(Number),
      engineVersion: expect.any(String),
    });
    await expect(handlers.sync()).resolves.toEqual({ sessions: 1 });
    await expect(handlers.getStats({})).resolves.toEqual({
      totalSessions: 1,
      totalWorkspaces: 1,
      totalRequests: 1,
    });
    await expect(handlers.getWorkspaces({})).resolves.toEqual([
      { id: "alpha", name: "alpha", recent: true },
    ]);
    await expect(handlers.getCapabilities({})).resolves.toEqual({
      host: "opencode",
      llm: false,
    });
    await expect(handlers.getRules()).resolves.toHaveProperty("length");
    await expect(handlers.getSessions({ page: 1, pageSize: 10 })).resolves.toMatchObject({
      total: 1,
    });
    await expect(handlers.getDataExplorerFields({})).resolves.toMatchObject({
      requestCount: 1,
      sessionCount: 1,
    });
    await expect(handlers.getSummaryExport({ workspaceId: "alpha" })).resolves.toMatchObject({
      markdown: expect.stringContaining("# AI Engineer Coach Summary"),
      json: expect.stringContaining('"schemaVersion": 1'),
      filenames: {
        markdown: expect.stringMatching(/^ai-engineer-coach-summary-\d{4}-\d{2}-\d{2}\.md$/),
        json: expect.stringMatching(/^ai-engineer-coach-summary-\d{4}-\d{2}-\d{2}\.json$/),
      },
    });

    await expect(
      handlers.getStats({ filter: { fromDate: "2026-02-30" } }),
    ).rejects.toThrow(/fromDate/);
    await expect(handlers.getStats({ toDate: "2024-02-30" })).rejects.toThrow(/toDate/);
    await expect(handlers.getSessions({ page: 0 })).rejects.toThrow(/page/);
    await expect(handlers.getSessions({ pageSize: 500 })).rejects.toThrow(/pageSize/);
  });

  it("wires tools, agent, commands, and detects LLM availability", async () => {
    const register = vi.fn(async (_definition: unknown, _handlers: unknown) => ({
      events: { emit: vi.fn(async () => {}) },
    }));
    const tools: Array<{ name: string; execute: (input: unknown, context: unknown) => Promise<{ content?: string }> }> = [];
    let namespace: unknown;
    const agentUpdates: string[] = [];
    const agentInfo = {
      id: "coach",
      name: "coach",
      description: "",
      mode: "subagent",
      system: "",
      hidden: false,
      request: { settings: {}, headers: {}, body: {} },
      permissions: [],
    };
    const commands: Array<{
      name: string;
      execute: (input: { sessionID: string; prompt: { text: string }; delivery: string }) => Promise<void>;
    }> = [];
    const prompts: Array<Record<string, unknown>> = [];
    const ctx = {
      rpc: { register },
      tool: {
        transform: async (cb: (editor: unknown) => void) => {
          cb({
            namespace: (n: unknown) => {
              namespace = n;
            },
            add: (tool: (typeof tools)[number]) => tools.push(tool),
          });
          return { dispose: async () => {} };
        },
      },
      agent: {
        transform: async (cb: (editor: unknown) => void) => {
          cb({
            get: (id: string) => (id === "coach" ? agentInfo : undefined),
            update: (id: string, update: (info: typeof agentInfo) => void) => {
              agentUpdates.push(id);
              update(agentInfo);
            },
          });
          return { dispose: async () => {} };
        },
      },
      command: {
        transform: async (cb: (editor: unknown) => void) => {
          cb({ add: (command: (typeof commands)[number]) => commands.push(command) });
          return { dispose: async () => {} };
        },
      },
      session: {
        prompt: async (input: Record<string, unknown>) => {
          prompts.push(input);
        },
      },
      experimental: { generate: { text: async () => ({ text: "ok" }) } },
      model: { default: async () => ({ data: { providerID: "test", modelID: "model" } }) },
      options: {},
    } as unknown as Parameters<typeof plugin.setup>[0];

    await plugin.setup(ctx);
    const handlers = register.mock.calls[0][1] as Record<string, (input?: unknown) => Promise<unknown>>;

    expect(namespace).toEqual({ name: "coach", description: expect.any(String) });
    expect(tools.map((t) => t.name)).toContain("summary");
    expect(tools).toHaveLength(12);
    expect(agentUpdates).toEqual(["coach"]);
    expect(agentInfo.mode).toBe("primary");
    expect(agentInfo.system).toContain("coach_summary");
    expect(commands.map((c) => c.name)).toEqual([
      "coach-summary",
      "coach-improve",
      "coach-flow",
    ]);
    await expect(handlers.getCapabilities()).resolves.toEqual({ host: "opencode", llm: true });

    await handlers.sync();
    const summary = tools.find((t) => t.name === "summary")!;
    await expect(summary.execute({}, {})).resolves.toMatchObject({
      content: expect.stringContaining('"overview"'),
    });
    const flowCommand = commands.find((c) => c.name === "coach-flow")!;
    await flowCommand.execute({ sessionID: "ses-1", prompt: { text: "" }, delivery: "steer" });
    expect(prompts[0]).toMatchObject({ sessionID: "ses-1", delivery: "steer" });
    expect(String(prompts[0].text)).toContain("Analyze my flow state and deep work patterns.");
  });

  it("logs progress emit failures instead of leaving an unhandled rejection", async () => {
    const error = new Error("emit failed");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const emit = vi.fn(async () => {
      throw error;
    });

    await setupPlugin(emit);
    await vi.waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("coach progress emit failed:", error);
    });
  });
});
