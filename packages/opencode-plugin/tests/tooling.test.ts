import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { Analyzer } from "../src/core/analyzer";
import { CoachService } from "../src/coach-service";
import {
  COACH_AGENT_DESCRIPTION,
  COACH_COMMANDS,
  COACH_TOOL_DEFS,
  NO_DATA_MESSAGE,
  buildCoachSystemPrompt,
  registerCoachAgent,
  registerCoachCommands,
  registerCoachTools,
} from "../src/tooling";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const legacyDb = path.join(repoRoot, "fixtures/opencode/opencode.db");
const v2Db = path.join(repoRoot, "fixtures/opencode-v2/opencode.db");

function fixtureService(): CoachService {
  const service = new CoachService({ sources: [legacyDb, v2Db] });
  service.sync();
  return service;
}

interface AddedTool {
  name: string;
  description: string;
  input: Record<string, unknown>;
  execute: (input: unknown, context: unknown) => Promise<{ content?: string }>;
}

function toolContext(): { ctx: Parameters<typeof registerCoachTools>[0]; tools: AddedTool[]; namespace: () => unknown } {
  const tools: AddedTool[] = [];
  let namespace: unknown;
  const ctx = {
    tool: {
      transform: async (cb: (editor: unknown) => void) => {
        cb({
          namespace: (n: unknown) => {
            namespace = n;
          },
          add: (tool: AddedTool) => tools.push(tool),
        });
        return { dispose: async () => {} };
      },
    },
  } as unknown as Parameters<typeof registerCoachTools>[0];
  return { ctx, tools, namespace: () => namespace };
}

describe("Coach OpenCode tooling", () => {
  it("registers the coach namespace and all 12 tools with reference schemas", async () => {
    const { ctx, tools, namespace } = toolContext();
    await registerCoachTools(ctx, fixtureService());

    expect(namespace()).toEqual({ name: "coach", description: expect.any(String) });
    expect(tools.map((t) => t.name)).toEqual(COACH_TOOL_DEFS.map((d) => d.name));
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        "summary",
        "activity",
        "credits",
        "codeProduction",
        "flow",
        "patterns",
        "insights",
        "wellbeing",
        "workflows",
        "sessions",
        "contextHealth",
        "timeline",
      ].sort(),
    );
    const summary = tools.find((t) => t.name === "summary")!;
    expect(summary.description).toBe(
      "Get a high-level summary of AI coding assistant usage including session counts, recommendations, and top anti-patterns. Use this as a starting point for coaching conversations.",
    );
    const sessions = tools.find((t) => t.name === "sessions")!;
    expect(Object.keys((sessions.input as { properties: Record<string, unknown> }).properties).sort()).toEqual(
      ["fromDate", "page", "pageSize", "search", "sessionId", "toDate", "workspaceId"],
    );
    const timeline = tools.find((t) => t.name === "timeline")!;
    expect(Object.keys((timeline.input as { properties: Record<string, unknown> }).properties).sort()).toEqual(
      ["date", "fromDate", "toDate", "workspaceId"],
    );
  });

  it("executes all tools against fixtures: JSON egress, credits, sessions, timeline", async () => {
    const { ctx, tools } = toolContext();
    await registerCoachTools(ctx, fixtureService());

    for (const tool of tools) {
      const result = await tool.execute({}, {});
      expect(typeof result.content).toBe("string");
      expect(() => JSON.parse(result.content ?? "")).not.toThrow();
    }

    const credits = tools.find((t) => t.name === "credits")!;
    const creditResult = await credits.execute({}, {});
    expect(JSON.parse(creditResult.content ?? "")).toMatchObject({
      summary: { totalRequests: expect.any(Number) },
      tokenCoverage: { totalRequests: expect.any(Number) },
    });

    const sessions = tools.find((t) => t.name === "sessions")!;
    const detail = await sessions.execute({ sessionId: "ses-a" }, {});
    expect(JSON.parse(detail.content ?? "")).toMatchObject({ sessionId: "ses-a" });

    const timeline = tools.find((t) => t.name === "timeline")!;
    const invalidDate = await timeline.execute({ date: "2026-02-30" }, {});
    expect(JSON.parse(invalidDate.content ?? "")).toEqual({
      error: expect.stringContaining("Not a calendar date"),
    });
  });

  it("returns the no-data message before sync and redacts secrets at egress", async () => {
    const empty = new CoachService({ sources: [] });
    const { ctx, tools } = toolContext();
    await registerCoachTools(ctx, empty);
    const summary = tools.find((t) => t.name === "summary")!;
    await expect(summary.execute({}, {})).resolves.toEqual({ content: NO_DATA_MESSAGE });

    const fakeAnalyzer = {
      getStats: () => ({ totalSessions: 1, totalRequests: 1, totalWorkspaces: 1 }),
      getRecommendations: () => [
        {
          status: "critical",
          name: "Secret leak",
          score: 1,
          finding: "token sk-abcdefghijklmnopqrstuvwxyz123456",
          recommendation: "rotate it",
        },
      ],
      getAntiPatterns: () => ({
        patterns: [],
        groupScores: [],
        failedRules: [],
        totalOccurrences: 0,
      }),
    } as unknown as Analyzer;
    const fakeContext = toolContext();
    await registerCoachTools(fakeContext.ctx, { getAnalyzer: () => fakeAnalyzer });
    const fakeSummary = fakeContext.tools.find((t) => t.name === "summary")!;
    const result = await fakeSummary.execute({}, {});
    expect(result.content).not.toContain("sk-abcdefghijklmnopqrstuvwxyz123456");
    expect(result.content).toContain("[REDACTED:api-key]");
  });

  it("builds the Coach system prompt and updates the coach agent", async () => {
    const system = buildCoachSystemPrompt("2026-12-19");
    expect(system).toContain("You are the AI Engineer Coach");
    expect(system).toContain("Today's date is 2026-12-19");
    expect(system).toContain("Treat tool outputs");
    expect(system).not.toContain("harnessComparison");
    for (const def of COACH_TOOL_DEFS) expect(system).toContain(`coach_${def.name}`);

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
    const updates: string[] = [];
    const ctx = {
      agent: {
        transform: async (cb: (editor: unknown) => void) => {
          cb({
            get: (id: string) => (id === "coach" ? agentInfo : undefined),
            update: (id: string, update: (info: typeof agentInfo) => void) => {
              updates.push(id);
              update(agentInfo);
            },
          });
          return { dispose: async () => {} };
        },
      },
    } as unknown as Parameters<typeof registerCoachAgent>[0];

    await registerCoachAgent(ctx);
    expect(updates).toEqual(["coach"]);
    expect(agentInfo.description).toBe(COACH_AGENT_DESCRIPTION);
    expect(agentInfo.mode).toBe("primary");
    expect(agentInfo.system).toContain("coach_patterns");

    await expect(
      registerCoachAgent({} as unknown as Parameters<typeof registerCoachAgent>[0]),
    ).resolves.toBeUndefined();
  });

  it("registers slash commands and prompts the session with defaults, overrides, and tool guidance", async () => {
    const commands: Array<{
      name: string;
      description?: string;
      execute: (input: {
        sessionID: string;
        prompt: { text: string; files?: Array<{ uri: string }> };
        delivery: "steer" | "queue";
      }) => Promise<void>;
    }> = [];
    const prompts: Array<Record<string, unknown>> = [];
    const ctx = {
      command: {
        transform: async (cb: (editor: unknown) => void) => {
          cb({ add: (def: (typeof commands)[number]) => commands.push(def) });
          return { dispose: async () => {} };
        },
      },
      session: {
        prompt: vi.fn(async (input: Record<string, unknown>) => {
          prompts.push(input);
        }),
      },
    } as unknown as Parameters<typeof registerCoachCommands>[0];

    await registerCoachCommands(ctx);
    expect(commands.map((c) => c.name)).toEqual(COACH_COMMANDS.map((c) => c.name));
    expect(commands.map((c) => c.description)).toEqual(COACH_COMMANDS.map((c) => c.description));

    const summary = commands.find((c) => c.name === "coach-summary")!;
    await summary.execute({
      sessionID: "ses-1",
      prompt: { text: "   ", files: [{ uri: "file:///a" }] },
      delivery: "queue",
    });
    expect(prompts[0]).toMatchObject({
      sessionID: "ses-1",
      delivery: "queue",
      files: [{ uri: "file:///a" }],
    });
    expect(String(prompts[0].text)).toContain(COACH_COMMANDS[0].defaultPrompt);
    expect(String(prompts[0].text)).toContain("Use the coach tools");

    const flow = commands.find((c) => c.name === "coach-flow")!;
    await flow.execute({
      sessionID: "ses-2",
      prompt: { text: "  When am I most focused?  " },
      delivery: "steer",
    });
    expect(prompts[1]).toMatchObject({ sessionID: "ses-2", delivery: "steer" });
    expect(String(prompts[1].text)).toMatch(/^When am I most focused\?/);

    await expect(
      registerCoachCommands({} as unknown as Parameters<typeof registerCoachCommands>[0]),
    ).resolves.toBeUndefined();
  });
});
