import { Plugin } from "@opencode/plugin";
export type ProgressParams = {
  phase: number;
  pct: number;
  detail: string;
};
import {
  CoachService,
  validateCuriosityFilter,
  validateDateFilter,
  validateSessionsParams,
} from "./coach-service";
import { CoachRpc } from "./rpc";
import { detectLlmAvailability } from "./llm";
import { registerCoachAgent, registerCoachCommands, registerCoachTools } from "./tooling";

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

function optionalStringField(rec: Record<string, unknown>, key: string): string | undefined {
  const value = rec[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error(`Invalid ${key}: expected a string`);
  return value;
}

export default Plugin.define({
  id: "ai-engineer-coach",
  async setup(ctx) {
    const service = new CoachService();
    service.setLlmAvailable(await detectLlmAvailability(ctx));

    for (const register of [
      () => registerCoachTools(ctx, service),
      () => registerCoachAgent(ctx),
      () => registerCoachCommands(ctx),
    ]) {
      try {
        await register();
      } catch (error) {
        console.error("coach surface registration failed:", error);
      }
    }

    const handlers = {
      initialize: async () => service.initialize(),
      sync: async () => service.sync(),
      getStats: async (input: unknown) => service.getStats(validateDateFilter(input)),
      getWorkspaces: async () => service.getWorkspaces(),
      getHarnesses: async () => service.getHarnesses(),
      getDashboardData: async (input: unknown) =>
        service.getDashboardData(validateDateFilter(input)),
      getOutputData: async (input: unknown) => service.getOutputData(validateDateFilter(input)),
      getPatternsData: async (input: unknown) =>
        service.getPatternsData(validateDateFilter(input)),
      getAntiPatterns: async (input: unknown) =>
        service.getAntiPatterns(validateDateFilter(input)),
      getRecommendations: async (input: unknown) =>
        service.getRecommendations(validateDateFilter(input)),
      getTimelineData: async (input: unknown) =>
        service.getTimelineData(validateDateFilter(input)),
      getCuriosity: async (input: unknown) =>
        service.getCuriosity(validateCuriosityFilter(input)),
      getContextHealth: async (input: unknown) =>
        service.getContextHealth(validateDateFilter(input)),
      getImageGallery: async (input: unknown) =>
        service.getImageGallery(validateDateFilter(input)),
      getInsights: async (input: unknown) => service.getInsights(validateDateFilter(input)),
      getFlowState: async (input: unknown) => service.getFlowState(validateDateFilter(input)),
      getWorkflowOptimization: async (input: unknown) =>
        service.getWorkflowOptimization(validateDateFilter(input)),
      getHarnessComparison: async (input: unknown) =>
        service.getHarnessComparison(validateDateFilter(input)),
      getSessions: async (input: unknown) => {
        const { page, pageSize, filter, search } = validateSessionsParams(input);
        return service.getSessions(page, pageSize, filter, search);
      },
      getSessionDetail: async (input: unknown) => {
        const sessionId = asRecord(input).sessionId;
        return typeof sessionId === "string" ? service.getSessionDetail(sessionId) : null;
      },
      getRules: async () => service.getRules(),
      getRuleSource: async (input: unknown) => {
        const ruleId = asRecord(input).ruleId;
        return service.getRuleSource(typeof ruleId === "string" ? ruleId : "");
      },
      saveRule: async (input: unknown) => {
        const rec = asRecord(input);
        const markdown = typeof rec.markdown === "string" ? rec.markdown : "";
        const ruleId = optionalStringField(rec, "ruleId");
        return service.saveRule(markdown, ruleId);
      },
      testRule: async (input: unknown) => {
        const rec = asRecord(input);
        const markdown = typeof rec.markdown === "string" ? rec.markdown : "";
        return service.testRule(markdown, validateDateFilter(input));
      },
      evaluateExpression: async (input: unknown) => {
        const rec = asRecord(input);
        const expr = typeof rec.expr === "string" ? rec.expr : "";
        const scope = typeof rec.scope === "string" ? rec.scope : "requests";
        return service.evaluateExpression(expr, scope, validateDateFilter(input));
      },
      getFieldSchema: async () => service.getFieldSchema(),
      getFunctionCatalog: async () => service.getFunctionCatalog(),
      getMetricPrimitives: async () => service.getMetricPrimitives(),
      getMetricList: async () => service.getMetricList(),
      getDataExplorerFields: async (input: unknown) =>
        service.getDataExplorerFields(validateDateFilter(input)),
      getDataExplorer: async (input: unknown) => {
        const rec = asRecord(input);
        const fieldName = typeof rec.field === "string" ? rec.field : "";
        return service.getDataExplorer(fieldName, validateDateFilter(input));
      },
      getLevelUpData: async (input: unknown) =>
        service.getLevelUpData(validateDateFilter(input)),
      getSummaryExport: async (input: unknown) =>
        service.getSummaryExport(validateDateFilter(input)),
      compileNlRule: async (input: unknown) => {
        const rec = asRecord(input);
        const prompt = typeof rec.prompt === "string" ? rec.prompt : "";
        return service.compileNlRule(prompt, {
          group: optionalStringField(rec, "group"),
          severity: optionalStringField(rec, "severity"),
          scope: optionalStringField(rec, "scope"),
        });
      },
      getCapabilities: async () => service.getCapabilities(),
    };

    const registration = await ctx.rpc.register(CoachRpc, handlers);
    const emitProgress = (payload: ProgressParams) => {
      registration.events.emit("progress", payload).catch((error) => {
        console.error("coach progress emit failed:", error);
      });
    };
    emitProgress({ phase: 5, pct: 100, detail: "Coach ready" });
  },
});
