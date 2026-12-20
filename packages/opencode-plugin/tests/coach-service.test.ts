import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CoachService,
  validateCuriosityFilter,
  validateDateFilter,
  validateSessionsParams,
} from "../src/coach-service";
import { FIELD_SCHEMA, FUNCTION_CATALOG, METRIC_PRIMITIVES } from "../src/core/dsl/index";
import { removeUserRule } from "../src/core/rule-engine";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const legacyDb = path.join(repoRoot, "fixtures/opencode/opencode.db");
const v2Db = path.join(repoRoot, "fixtures/opencode-v2/opencode.db");

const inlineRule = `---
id: test-rule
name: Test Rule
group: prompt-quality
severity: medium
scope: requests
version: 1
tags: [test]
thresholds:
  minReqs: 1
---

# Description
Flags any request with a message.

# When Triggered
{{count}} of {{total}} requests matched.

# How to Improve
Keep messages focused.

# Examples
"{{message}}"

# Detection Logic
\`\`\`detect
scan: requests
match: messageLength > 0
aggregate: count
check: count >= thresholds.minReqs
examples: "{{messageText | truncate:40}}"
\`\`\`
`;

function fixtureService(sources = [legacyDb, v2Db]): CoachService {
  const service = new CoachService({ sources });
  service.sync();
  return service;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CoachService", () => {
  it("handles no sources and per-source parse errors gracefully", () => {
    const empty = new CoachService({ sources: [] });
    expect(empty.sync()).toEqual({ sessions: 0 });
    expect(empty.getStats()).toEqual({
      totalSessions: 0,
      totalWorkspaces: 0,
      totalRequests: 0,
    });
    expect(empty.getWorkspaces()).toEqual([]);
    expect(empty.getAntiPatterns().patterns).toEqual([]);

    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const badSource = `${repoRoot}/fixtures/opencode/../opencode/opencode.db`;
    const mixed = new CoachService({ sources: [badSource, legacyDb] });
    expect(mixed.sync()).toEqual({ sessions: 1 });
    expect(errorSpy).toHaveBeenCalled();
    expect(mixed.getStats().totalSessions).toBe(1);
  });

  it("syncs both fixture databases and exposes stats/workspaces", () => {
    const service = new CoachService({ sources: [legacyDb, v2Db] });
    expect(service.getStats()).toEqual({
      totalSessions: 0,
      totalWorkspaces: 0,
      totalRequests: 0,
    });
    expect(service.sync()).toEqual({ sessions: 2 });
    expect(service.getStats()).toEqual({
      totalSessions: 2,
      totalWorkspaces: 2,
      totalRequests: 2,
    });
    expect(service.getWorkspaces().map((w) => w.name).sort()).toEqual(["alpha", "gamma"]);
    expect(service.initialize().protocolVersion).toBeGreaterThan(0);
    expect(service.getCapabilities()).toEqual({ host: "opencode", llm: false });
  });

  it("returns anti-patterns, production, and dashboard bundles", () => {
    const service = fixtureService();
    const antiPatterns = service.getAntiPatterns();
    expect(Array.isArray(antiPatterns.patterns)).toBe(true);
    expect(antiPatterns.groupScores.length).toBeGreaterThan(0);
    expect(Array.isArray(antiPatterns.failedRules)).toBe(true);

    const production = service.getCodeProduction();
    expect(production.summary.totalAiLoc).toBe(0);
    expect(production.summary.totalLoc).toBe(0);
    expect(Array.isArray(production.byLanguage.labels)).toBe(true);

    const dashboard = service.getDashboardData();
    expect(Object.keys(dashboard).sort()).toEqual([
      "antiPatterns",
      "dailyActivity",
      "recommendations",
      "stats",
      "workLifeBalance",
      "workflows",
      "workspaceBreakdown",
    ]);
    expect(dashboard.stats).toEqual(service.getStats());
    expect(dashboard.dailyActivity.values.reduce((a, b) => a + b, 0)).toBe(2);
    expect(dashboard.recommendations.length).toBeGreaterThan(0);

    const output = service.getOutputData();
    expect(Object.keys(output).sort()).toEqual(["burndown", "codeProduction", "consumption", "tokenUsage"]);
    expect(output.consumption.totalRequests).toBe(2);
    expect(output.tokenUsage.totalRequests).toBe(2);
    expect(output.burndown.currentMonth).toMatch(/^\d{4}-\d{2}$/);

    const patterns = service.getPatternsData();
    expect(Object.keys(patterns).sort()).toEqual([
      "calendarActivity",
      "heatmap",
      "hourlyDistribution",
      "projectOverview",
      "workLifeBalance",
    ]);

    const health = service.getContextHealth();
    expect(Object.keys(health).sort()).toEqual([
      "configHealth",
      "contextManagement",
      "promptCache",
      "rangeAvailability",
      "tokenTypes",
    ]);

    const levelUp = service.getLevelUpData();
    expect(Object.keys(levelUp).sort()).toEqual([
      "antiPatterns",
      "codeProduction",
      "dailyActivity",
      "flowState",
      "insights",
      "stats",
      "workLifeBalance",
      "workTypes",
      "workflowOptimization",
    ]);
    expect(levelUp.workTypes).toEqual({ docs: 1, other: 1 });

    const other = [
      service.getTimelineData(),
      service.getCuriosity(),
      service.getImageGallery(),
      service.getInsights(),
      service.getFlowState(),
      service.getWorkflowOptimization(),
      service.getRecommendations(),
      { ...health, ...patterns, ...output, ...dashboard, ...levelUp },
    ];
    expect(() => JSON.stringify(other)).not.toThrow();
  });

  it("validates and applies date/workspace filters and ignores harness", () => {
    const service = fixtureService();
    expect(service.getStats({ workspaceId: "alpha" })).toMatchObject({ totalSessions: 1 });
    expect(service.getStats({ harness: "Missing" }).totalSessions).toBe(2);
    expect(service.getStats({ fromDate: "2026-01-01", toDate: "2026-01-01" }).totalSessions).toBe(2);
    expect(
      service.getStats({ filter: { workspaceId: "gamma" } } as unknown as Parameters<
        CoachService["getStats"]
      >[0]),
    ).toMatchObject({ totalSessions: 1 });

    expect(validateDateFilter(undefined)).toBeUndefined();
    expect(validateDateFilter({ filter: { fromDate: "2024-02-29" } })).toEqual({
      fromDate: "2024-02-29",
    });
    expect(validateDateFilter({ fromDate: undefined, toDate: "2026-01-01", harness: "OpenCode" })).toEqual({
      toDate: "2026-01-01",
    });
    expect(validateDateFilter({ fromDate: "2026-01-01", workspace: "alpha" })).toEqual({
      fromDate: "2026-01-01",
      workspaceId: "alpha",
    });
    expect(() => validateDateFilter({ filter: { fromDate: "2026-02-30" } })).toThrow(/fromDate/);
    expect(() => validateDateFilter({ toDate: "2025-02-29" })).toThrow(/toDate/);
    expect(() => validateDateFilter({ fromDate: "2026-1-1" })).toThrow(/fromDate/);
    expect(validateDateFilter({ harness: 42 })).toBeUndefined();
    expect(() => validateDateFilter({ filter: "nope" })).toThrow(/filter/);

    expect(validateCuriosityFilter({ filter: { harness: "OpenCode", language: "ts" } })).toEqual({
      language: "ts",
    });
    expect(() => validateCuriosityFilter({ language: 1 })).toThrow(/language/);
  });

  it("validates sessions pagination and searches details", () => {
    const service = fixtureService();
    expect(validateSessionsParams(undefined)).toEqual({
      page: 1,
      pageSize: 20,
      filter: undefined,
      search: undefined,
    });
    expect(() => validateSessionsParams({ page: 0 })).toThrow(/page/);
    expect(() => validateSessionsParams({ page: 1.5 })).toThrow(/page/);
    expect(() => validateSessionsParams({ pageSize: 0 })).toThrow(/pageSize/);
    expect(() => validateSessionsParams({ pageSize: 101 })).toThrow(/pageSize/);
    expect(() => validateSessionsParams({ search: 1 })).toThrow(/search/);

    const list = service.getSessions(1, 10);
    expect(list.total).toBe(2);
    expect(list.sessions.map((s) => s.sessionId).sort()).toEqual(["ses-a", "ses-v2"]);
    const filtered = service.getSessions(1, 10, { workspaceId: "alpha" });
    expect(filtered.sessions.map((s) => s.sessionId)).toEqual(["ses-a"]);
    const searched = service.getSessions(1, 10, undefined, "V2");
    expect(searched.sessions.map((s) => s.sessionId)).toEqual(["ses-v2"]);

    expect(service.getSessionDetail("ses-a")?.sessionId).toBe("ses-a");
    expect(service.getSessionDetail("does-not-exist")).toBeNull();
  });

  it("lists built-in rules and rule sources", () => {
    const service = fixtureService();
    const rules = service.getRules();
    expect(rules.length).toBeGreaterThanOrEqual(45);
    const lazy = rules.find((r) => r.id === "lazy-prompting");
    expect(lazy).toMatchObject({
      id: "lazy-prompting",
      name: "Lazy Prompting",
      group: "prompt-quality",
      severity: "medium",
      scope: "requests",
      source: "built-in",
      version: 1,
    });
    expect(lazy?.description.length).toBeGreaterThan(0);
    expect(lazy?.thresholds.minChars).toBe(30);
    expect(lazy?.tags).toContain("prompt");
    expect(typeof lazy?.sourceFilePath).toBe("string");
    expect(rules.every((r) => typeof r.sourceFilePath === "string")).toBe(true);

    expect(service.getRuleSource("lazy-prompting").source).toContain("id: lazy-prompting");
    expect(service.getRuleSource("missing-rule")).toEqual({ source: "" });
  });

  it("tests rule markdown live against fixture data", () => {
    const service = fixtureService();
    const result = service.testRule(inlineRule);
    expect(result.ok).toBe(true);
    expect(result.triggered).toBe(true);
    expect(result.occurrences).toBe(2);
    expect(result.total).toBe(2);
    expect(result.pct).toBe("100%");
    expect(result.severity).toBe("medium");
    expect(result.description).toContain("2");
    expect(result.examples.length).toBeGreaterThan(0);

    const filtered = service.testRule(inlineRule, { workspaceId: "alpha" });
    expect(filtered.triggered).toBe(true);

    const bad = service.testRule("not a rule");
    expect(bad.ok).toBe(false);
    expect(bad.error).toBeTruthy();
    const empty = service.testRule("   ");
    expect(empty.ok).toBe(false);
    expect(empty.error).toBeTruthy();
  });

  it("saves rules to the personal rules directory and registers them in memory", () => {
    const service = fixtureService();
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "coach-home-"));
    const previousHome = process.env.HOME;
    process.env.HOME = tmpHome;
    const ruleId = "saved-rule-test";
    const markdown = inlineRule.replace("id: test-rule", `id: ${ruleId}`);
    try {
      const saved = service.saveRule(markdown);
      expect(saved.ok).toBe(true);
      expect(saved.filePath).toBe(
        path.join(tmpHome, ".ai-engineer-coach", "rules", `${ruleId}.md`),
      );
      expect(fs.readFileSync(saved.filePath!, "utf-8")).toBe(markdown);
      const listed = service.getRules().find((r) => r.id === ruleId);
      expect(listed).toMatchObject({ id: ruleId, source: "personal", sourceFilePath: saved.filePath });
      expect(service.saveRule("not a rule").ok).toBe(false);
    } finally {
      removeUserRule(ruleId);
      process.env.HOME = previousHome;
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });

  it("exposes DSL catalogs, metrics, and evaluates expressions", () => {
    const service = fixtureService();
    expect(service.getFieldSchema()).toEqual(FIELD_SCHEMA.filter((f) => f.name !== "harness"));
    expect(service.getFunctionCatalog()).toEqual(FUNCTION_CATALOG);
    expect(service.getMetricPrimitives()).toEqual(METRIC_PRIMITIVES);
    const metrics = service.getMetricList();
    expect(metrics.length).toBeGreaterThan(0);
    expect(metrics.some((m) => m.id === "canceled-requests")).toBe(true);
    expect(metrics.every((m) => typeof m.filterExpr === "string")).toBe(true);

    const requests = service.evaluateExpression("messageLength > 0", "requests");
    expect(requests).toMatchObject({ ok: true, matched: 2, total: 2, value: 100, ratio: 100 });
    expect(requests.examples?.length).toBe(2);
    const sessions = service.evaluateExpression("requestCount >= 1", "sessions");
    expect(sessions).toMatchObject({ ok: true, matched: 2, total: 2 });
    const harness = service.evaluateExpression('harness == "OpenCode"', "requests");
    expect(harness.matched).toBe(2);
    const filtered = service.evaluateExpression("harness == 'OpenCode'", "requests", {
      workspaceId: "alpha",
    });
    expect(filtered).toMatchObject({ ok: true, matched: 1, total: 1 });

    expect(service.evaluateExpression("", "requests")).toMatchObject({
      ok: false,
      matched: 0,
      total: 0,
    });
    expect(service.evaluateExpression("messageLength >", "requests").ok).toBe(false);
  });

  it("explores fields and computes distributions", () => {
    const service = fixtureService();
    const fields = service.getDataExplorerFields();
    expect(fields.requestCount).toBe(2);
    expect(fields.sessionCount).toBe(2);
    expect(fields.fields.length).toBe(FIELD_SCHEMA.length - 1);
    expect(fields.fields.find((f) => f.name === "harness")).toBeUndefined();

    const numeric = service.getDataExplorer("messageLength");
    expect(numeric).toHaveProperty("field");
    expect(numeric).toHaveProperty("count");
    expect(numeric).toHaveProperty("histogram");
    const workTypes = service.getDataExplorer("workType");
    expect(workTypes).toHaveProperty("uniqueCount");
    expect(workTypes).toHaveProperty("topValues");
    const arrays = service.getDataExplorer("toolsUsed");
    expect(arrays).toHaveProperty("avgLength");
    expect(arrays).toHaveProperty("emptyCount");

    expect(service.getDataExplorer("")).toEqual({ error: "No field specified" });
    expect(service.getDataExplorer("notAField")).toEqual({ error: "Unknown field: notAField" });
    expect(service.getDataExplorer("harness")).toEqual({ error: "Unknown field: harness" });
  });

  it("exposes the analyzer only after sync and builds summary export payloads", () => {
    const service = new CoachService({ sources: [legacyDb, v2Db] });
    expect(service.getAnalyzer()).toBeNull();
    service.sync();
    expect(service.getAnalyzer()).not.toBeNull();

    const exported = service.getSummaryExport({ workspaceId: "alpha" });
    expect(exported.markdown).toContain("# AI Engineer Coach Summary");
    expect(exported.markdown).toContain("Filter: workspace=alpha");
    const parsed = JSON.parse(exported.json) as {
      schemaVersion: number;
      generatedAt: string;
      filter: Record<string, unknown>;
      totals: { sessions: number };
      autonomy: unknown;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.filter).toEqual({ workspaceId: "alpha" });
    expect(parsed.totals.sessions).toBe(1);
    expect(parsed.autonomy).not.toBeUndefined();
    expect(exported.filenames).toEqual({
      markdown: `ai-engineer-coach-summary-${parsed.generatedAt.slice(0, 10)}.md`,
      json: `ai-engineer-coach-summary-${parsed.generatedAt.slice(0, 10)}.json`,
    });
    expect(() => service.getSummaryExport({ fromDate: "2026-02-30" })).toThrow(/fromDate/);
  });

  it("loads workspace context session drilldowns and validates workspaceId", () => {
    const service = fixtureService([legacyDb]);
    const drilldown = service.getWorkspaceContextSessions({ workspaceId: "alpha" });
    expect(drilldown.workspaceName).toBe("alpha");
    expect(drilldown.sessions[0]).toMatchObject({ sessionId: "ses-a", harness: "OpenCode" });
    expect(() => service.getWorkspaceContextSessions({})).toThrow(/workspaceId/);
  });

  it("persists a monthly token budget and applies it to burndown", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "coach-token-budget-"));
    try {
      const service = new CoachService({
        sources: [legacyDb, v2Db],
        settingsFile: path.join(tmp, "settings.json"),
      });
      service.sync();
      expect(service.getTokenBudget()).toBe(0);
      expect(service.setTokenBudget({ budget: -1 }).ok).toBe(false);
      expect(service.setTokenBudget({ budget: "not-a-number" }).ok).toBe(false);
      expect(service.setTokenBudget({ budget: 500000000 })).toEqual({ ok: true, budget: 500000000 });
      expect(service.getTokenBudget()).toBe(500000000);
      const output = service.getOutputData();
      expect(output.burndown.budget).toBe(500000000);
      expect(output.tokenUsage.totalRequests).toBe(2);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("compiles natural-language rules with the heuristic fallback", async () => {
    const service = fixtureService();
    const compiled = await service.compileNlRule("detect short lazy prompts", { scope: "requests" });
    expect(typeof compiled.markdown).toBe("string");
    expect(compiled.markdown).toContain("---");
    expect(compiled.markdown).toContain("id:");
    expect(compiled.usedLlm).toBe(false);
    expect(Array.isArray(compiled.notes)).toBe(true);

    const empty = await service.compileNlRule("   ");
    expect(empty.markdown).toBe("");
    expect(empty.error).toBe("Empty prompt");
  });
});
