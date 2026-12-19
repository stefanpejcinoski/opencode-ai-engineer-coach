import * as fs from "node:fs";
import * as path from "node:path";
import { Analyzer } from "./core/analyzer";
import type { DateFilter, Session } from "./core/types";
import type { CuriosityFilter } from "./core/types/curiosity-types";
import { findOpenCodeDirs, parseOpenCodeSessions } from "./core/parser-opencode";
import { getPersonalRulesDir, loadAllMetricLayers, loadAllRuleLayers } from "./core/rule-loader";
import {
  createRuleFromMarkdown,
  evaluateRule,
  getAllRules,
  getRule,
  getRuleSource as getRuleSourceEngine,
} from "./core/rule-engine";
import { parseRule } from "./core/rule-parser";
import { ruleSummary } from "./core/rule-summary";
import {
  checkPipelineTrigger,
  executePipeline,
  parsePipeline,
  resolveInheritance,
} from "./core/rule-pipeline";
import { toRuleRequestRows } from "./core/rule-rows";
import {
  FIELD_SCHEMA,
  FUNCTION_CATALOG,
  METRIC_PRIMITIVES,
  compileFilter,
  validateExpression,
  type FieldInfo,
} from "./core/dsl/index";
import { getAllMetrics } from "./core/metric-engine";
import { compileNaturalLanguageRule } from "./core/rule-compiler";
import {
  buildSummaryExportFromAnalyzer,
  getSummaryExportFilenames,
  renderSummaryJson,
  renderSummaryMarkdown,
} from "./core/summary-export";

let layersLoaded = false;

function ensureLayersLoaded(): void {
  if (layersLoaded) return;
  layersLoaded = true;
  loadAllRuleLayers();
  loadAllMetricLayers();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

const VISIBLE_FIELD_SCHEMA = FIELD_SCHEMA.filter((field) => field.name !== "harness");

function withoutDailyHarness<T extends { byHarness?: unknown }>(daily: T): Omit<T, "byHarness"> {
  const { byHarness: _byHarness, ...rest } = daily;
  return rest;
}

function withoutProductionHarness<
  T extends { dailyByHarness?: unknown; dailyRemovedByHarness?: unknown },
>(production: T): Omit<T, "dailyByHarness" | "dailyRemovedByHarness"> {
  const { dailyByHarness: _byHarness, dailyRemovedByHarness: _removedByHarness, ...rest } = production;
  return rest;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function unwrapFilterRecord(input: unknown): Record<string, unknown> {
  if (input === undefined) return {};
  if (!isRecord(input)) throw new Error("Invalid filter: expected an object");
  if (input.filter !== undefined) {
    if (!isRecord(input.filter)) throw new Error("Invalid filter: filter must be an object");
    return input.filter;
  }
  return input;
}

/** Validate a DateFilter given either `{ filter: {...} }` or flat params. */
export function validateDateFilter(input: unknown): DateFilter | undefined {
  const raw = unwrapFilterRecord(input);
  const filter: DateFilter = {};
  for (const key of ["fromDate", "toDate"] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (!isString(value)) throw new Error(`Invalid ${key}: expected a YYYY-MM-DD date string`);
    if (!isValidCalendarDate(value)) {
      throw new Error(`Invalid ${key}: "${value}" is not a real YYYY-MM-DD calendar date`);
    }
    filter[key] = value;
  }
  const workspace = raw.workspaceId !== undefined ? raw.workspaceId : raw.workspace;
  if (workspace !== undefined) {
    if (!isString(workspace)) throw new Error("Invalid workspaceId: expected a string");
    if (workspace.length > 0) filter.workspaceId = workspace;
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
}

export function validateCuriosityFilter(input: unknown): CuriosityFilter | undefined {
  const raw = unwrapFilterRecord(input);
  const base = validateDateFilter(raw);
  let language: string | undefined;
  if (raw.language !== undefined) {
    if (!isString(raw.language)) throw new Error("Invalid language: expected a string");
    if (raw.language.length > 0) language = raw.language;
  }
  if (!base && language === undefined) return undefined;
  return {
    ...(base ?? {}),
    ...(language !== undefined ? { language } : {}),
  };
}

export function validateSessionsParams(input: unknown): {
  page: number;
  pageSize: number;
  filter?: DateFilter;
  search?: string;
} {
  if (input !== undefined && !isRecord(input)) {
    throw new Error("Invalid parameters: expected an object");
  }
  const raw = (input ?? {}) as Record<string, unknown>;
  const page = raw.page === undefined ? 1 : raw.page;
  if (!isNumber(page) || !Number.isInteger(page) || page < 1) {
    throw new Error("Invalid page: expected an integer >= 1");
  }
  const pageSize = raw.pageSize === undefined ? 20 : raw.pageSize;
  if (!isNumber(pageSize) || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("Invalid pageSize: expected an integer between 1 and 100");
  }
  let search: string | undefined;
  if (raw.search !== undefined) {
    if (!isString(raw.search)) throw new Error("Invalid search: expected a string");
    search = raw.search;
  }
  return { page, pageSize, filter: validateDateFilter(input), search };
}

type DslRow = Record<string, unknown>;

function pickRows(
  scope: string,
  reqs: ReturnType<Analyzer["filterRequests"]>,
  sessions: Session[],
  sessionOf: ReadonlyMap<ReturnType<Analyzer["filterRequests"]>[number], Session>,
): DslRow[] {
  const isSessionScope = scope === "sessions" || scope === "session";
  return (isSessionScope ? sessions : toRuleRequestRows(reqs, sessionOf)) as unknown as DslRow[];
}

function explorerRows(field: FieldInfo, requestRows: () => DslRow[], sessions: Session[]): DslRow[] {
  return field.scope === "request" ? requestRows() : (sessions as unknown as DslRow[]);
}

function toDisplayText(value: unknown): string {
  if (isString(value)) return value;
  if (isNumber(value) || typeof value === "boolean") return String(value);
  return "";
}

function firstNonEmptyText(...values: unknown[]): string {
  for (const value of values) {
    const text = toDisplayText(value);
    if (text) return text;
  }
  return "";
}

function buildNumericHistogram(sorted: number[], buckets: number): { label: string; count: number }[] {
  if (sorted.length === 0) return [];
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  if (min === max) return [{ label: String(min), count: sorted.length }];

  const step = (max - min) / buckets;
  const bins: { label: string; count: number }[] = [];
  for (let i = 0; i < buckets; i++) {
    const lo = min + i * step;
    const hi = i === buckets - 1 ? max + 1 : min + (i + 1) * step;
    const count = sorted.filter((v) => v >= lo && v < hi).length;
    bins.push({ label: `${Math.round(lo)}-${Math.round(hi)}`, count });
  }
  return bins;
}

function isPathUnder(resolved: string, dir: string): boolean {
  const base = path.resolve(dir);
  return resolved === base || resolved.startsWith(base + path.sep);
}

function isProjectRulePath(resolved: string): boolean {
  if (path.extname(resolved).toLowerCase() !== ".md") return false;
  const parts = resolved.split(path.sep);
  return parts.length >= 3 && parts[parts.length - 2] === "rules" && parts[parts.length - 3] === ".ai-engineer-coach";
}

export class CoachService {
  private readonly configuredSources?: string[];
  private analyzer: Analyzer;
  private synced = false;
  private llmAvailable = false;

  constructor(options: { sources?: string[] } = {}) {
    ensureLayersLoaded();
    this.configuredSources = options.sources;
    this.analyzer = new Analyzer([]);
  }

  getAnalyzer(): Analyzer | null {
    return this.synced ? this.analyzer : null;
  }

  setLlmAvailable(available: boolean): void {
    this.llmAvailable = available;
  }

  sync(): { sessions: number } {
    const sources = this.configuredSources ?? findOpenCodeDirs();
    const sessions: Session[] = [];
    for (const source of sources) {
      try {
        sessions.push(...parseOpenCodeSessions(source));
      } catch (error) {
        console.error(`Coach failed to parse OpenCode source ${source}:`, error);
      }
    }
    this.analyzer = new Analyzer(sessions);
    this.synced = true;
    return { sessions: sessions.length };
  }

  initialize(): { protocolVersion: number; engineVersion: string } {
    return { protocolVersion: 1, engineVersion: "in-process" };
  }

  getCapabilities(): { host: "opencode"; llm: boolean } {
    return { host: "opencode", llm: this.llmAvailable };
  }

  getStats(filter?: DateFilter) {
    return this.analyzer.getStats(validateDateFilter(filter));
  }

  getDailyActivity(filter?: DateFilter) {
    return withoutDailyHarness(this.analyzer.getDailyActivity(validateDateFilter(filter)));
  }

  getWorkspaceBreakdown(filter?: DateFilter) {
    return this.analyzer.getWorkspaceBreakdown(validateDateFilter(filter));
  }

  getCodeProduction(filter?: DateFilter) {
    return withoutProductionHarness(this.analyzer.getCodeProduction(validateDateFilter(filter)));
  }

  getConsumption(filter?: DateFilter) {
    return this.analyzer.getConsumption(validateDateFilter(filter));
  }

  getHourlyDistribution(filter?: DateFilter) {
    return this.analyzer.getHourlyDistribution(validateDateFilter(filter));
  }

  getHeatmap(filter?: DateFilter) {
    return this.analyzer.getHeatmap(validateDateFilter(filter));
  }

  getCalendarActivity(filter?: DateFilter) {
    return this.analyzer.getCalendarActivity(validateDateFilter(filter));
  }

  getProjectOverview(filter?: DateFilter) {
    return this.analyzer.getProjectOverview(validateDateFilter(filter));
  }

  getWorkLifeBalance(filter?: DateFilter) {
    return this.analyzer.getWorkLifeBalance(validateDateFilter(filter));
  }

  getConfigHealth(filter?: DateFilter) {
    return this.analyzer.getConfigHealth(validateDateFilter(filter));
  }

  getContextManagement(filter?: DateFilter) {
    return this.analyzer.getContextManagement(validateDateFilter(filter));
  }

  getPromptCache(filter?: DateFilter) {
    return this.analyzer.getPromptCache(validateDateFilter(filter));
  }

  getTokenTypes(filter?: DateFilter) {
    return this.analyzer.getTokenTypes(validateDateFilter(filter));
  }

  getContextRangeAvailability(filter?: DateFilter) {
    return this.analyzer.getContextRangeAvailability(validateDateFilter(filter));
  }

  getWorkspaces() {
    return this.analyzer.getWorkspaces().map(({ id, name, recent }) => ({
      id,
      name,
      ...(recent === undefined ? {} : { recent }),
    }));
  }

  getDashboardData(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const a = this.analyzer;
    return {
      stats: a.getStats(f),
      antiPatterns: a.getAntiPatterns(f),
      recommendations: a.getRecommendations(f),
      dailyActivity: withoutDailyHarness(a.getDailyActivity(f)),
      workspaceBreakdown: a.getWorkspaceBreakdown(f),
      workLifeBalance: a.getWorkLifeBalance(f),
      workflows: a.getWorkflowOptimization(f),
    };
  }

  getOutputData(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    return {
      codeProduction: withoutProductionHarness(this.analyzer.getCodeProduction(f)),
      consumption: this.analyzer.getConsumption(f),
    };
  }

  getPatternsData(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const a = this.analyzer;
    return {
      hourlyDistribution: a.getHourlyDistribution(f),
      heatmap: a.getHeatmap(f),
      calendarActivity: a.getCalendarActivity(f),
      projectOverview: a.getProjectOverview(f),
      workLifeBalance: a.getWorkLifeBalance(f),
    };
  }

  getAntiPatterns(filter?: DateFilter) {
    return this.analyzer.getAntiPatterns(validateDateFilter(filter));
  }

  getRecommendations(filter?: DateFilter) {
    return this.analyzer.getRecommendations(validateDateFilter(filter));
  }

  getTimelineData(filter?: DateFilter) {
    return this.analyzer.getTimelineData(validateDateFilter(filter));
  }

  getCuriosity(filter?: CuriosityFilter) {
    return this.analyzer.getCuriosity(validateCuriosityFilter(filter));
  }

  getContextHealth(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const a = this.analyzer;
    return {
      configHealth: a.getConfigHealth(f),
      contextManagement: a.getContextManagement(f),
      promptCache: a.getPromptCache(f),
      tokenTypes: a.getTokenTypes(f),
      rangeAvailability: a.getContextRangeAvailability(f),
    };
  }

  getImageGallery(filter?: DateFilter) {
    return this.analyzer.getImageGallery(validateDateFilter(filter));
  }

  getInsights(filter?: DateFilter) {
    return this.analyzer.getInsights(validateDateFilter(filter));
  }

  getFlowState(filter?: DateFilter) {
    return this.analyzer.getFlowState(validateDateFilter(filter));
  }

  getWorkflowOptimization(filter?: DateFilter) {
    return this.analyzer.getWorkflowOptimization(validateDateFilter(filter));
  }

  getSessions(page: number, pageSize: number, filter?: DateFilter, search?: string) {
    return this.analyzer.getSessions(page, pageSize, validateDateFilter(filter), search);
  }

  getSessionDetail(sessionId: string) {
    return this.analyzer.getSessionDetail(sessionId);
  }

  getRules() {
    return getAllRules().map((rule) => ({
      id: rule.id,
      name: rule.name,
      group: rule.group,
      severity: rule.severity,
      scope: rule.scope,
      description: ruleSummary(rule),
      source: rule.source,
      tags: rule.tags,
      thresholds: rule.thresholds,
      version: rule.version,
      sourceFilePath: rule.sourceFilePath,
    }));
  }

  getRuleSource(ruleId: string): { source: string } {
    const source = isString(ruleId) ? getRuleSourceEngine(ruleId) : null;
    return { source: source ?? "" };
  }

  saveRule(
    markdown: string,
    ruleId?: string,
  ): { ok: boolean; filePath?: string; error?: string } {
    if (!isString(markdown) || !markdown.trim()) {
      return { ok: false, error: "Rule markdown is required" };
    }
    const parsed = parseRule(markdown);
    if (!parsed) {
      return { ok: false, error: "Failed to parse rule. Check frontmatter and detection logic." };
    }

    const personalDir = path.resolve(getPersonalRulesDir());
    const existingId = isString(ruleId) ? ruleId : "";
    const existing = existingId ? getRule(existingId) : undefined;
    let resolved: string;

    if (existing?.sourceFilePath && (existing.source === "personal" || existing.source === "project")) {
      resolved = path.resolve(existing.sourceFilePath);
    } else {
      const safeId = parsed.id.replaceAll(/[^a-zA-Z0-9_-]+/g, "-").replaceAll(/^-|-$/g, "") || "custom-rule";
      resolved = path.resolve(personalDir, `${safeId}.md`);
    }

    if (!isPathUnder(resolved, personalDir) && !isProjectRulePath(resolved)) {
      return { ok: false, error: "Refusing to write outside rules directories" };
    }

    try {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, markdown, "utf-8");
    } catch (err) {
      return { ok: false, error: `Failed to write ${resolved}: ${String(err)}` };
    }

    // Deliberately not auto-approved for future loads; trust stays an explicit review.
    const rule = createRuleFromMarkdown(markdown);
    if (rule) rule.sourceFilePath = resolved;
    return rule
      ? { ok: true, filePath: resolved }
      : { ok: false, filePath: resolved, error: "Failed to register rule" };
  }

  testRule(markdown: string, filter?: DateFilter): {
    ok: boolean;
    triggered: boolean;
    occurrences: number;
    total: number;
    pct: string;
    severity: string;
    description: string;
    suggestion: string;
    examples: string[];
    error?: string;
  } {
    const empty = {
      ok: false,
      triggered: false,
      occurrences: 0,
      total: 0,
      pct: "0%",
      severity: "low",
      description: "",
      suggestion: "",
      examples: [] as string[],
    };
    if (!isString(markdown) || !markdown.trim()) {
      return { ...empty, error: "No rule markdown provided" };
    }
    try {
      const rule = parseRule(markdown);
      if (!rule) {
        return { ...empty, error: "Failed to parse rule. Check frontmatter and detection logic." };
      }
      rule.source = "personal";
      const f = validateDateFilter(filter);
      const reqs = this.analyzer.filterRequests(f);
      const sessions = this.analyzer.filterSessions(f);
      const resolved = resolveInheritance(rule);
      const pipeline = parsePipeline(resolved);
      const emission = executePipeline(pipeline, resolved, {
        reqs: toRuleRequestRows(reqs, this.analyzer.getRequestSessionMap()),
        sessions,
        skipIdeDetectors: false,
      });
      const triggered = checkPipelineTrigger(pipeline, emission, resolved);
      const evalResult = evaluateRule(resolved, triggered ? emission : null);
      const pct = emission.total > 0 ? `${((emission.count / emission.total) * 100).toFixed(0)}%` : "0%";
      return {
        ok: true,
        triggered,
        occurrences: emission.count,
        total: emission.total,
        pct,
        severity: evalResult.severity,
        description: evalResult.description,
        suggestion: evalResult.suggestion,
        examples: emission.examples.slice(0, 5),
      };
    } catch (err: unknown) {
      return { ...empty, error: err instanceof Error ? err.message : String(err) };
    }
  }

  evaluateExpression(
    expr: string,
    scope = "requests",
    filter?: DateFilter,
  ): {
    ok: boolean;
    value: number | null;
    matched: number;
    total: number;
    ratio?: number;
    examples?: string[];
    error?: string;
  } {
    if (!isString(expr) || !expr.trim()) {
      return { ok: false, value: null, matched: 0, total: 0, error: "Empty expression" };
    }
    const validErr = validateExpression(expr);
    if (validErr) {
      return { ok: false, value: null, matched: 0, total: 0, error: validErr };
    }
    const f = validateDateFilter(filter);
    const reqs = this.analyzer.filterRequests(f);
    const sessions = this.analyzer.filterSessions(f);
    const rows = pickRows(scope, reqs, sessions, this.analyzer.getRequestSessionMap());
    try {
      const filterFn = compileFilter(expr);
      const matched = rows.filter(filterFn);
      const ratio = rows.length > 0 ? matched.length / rows.length : 0;
      const pct = Math.round(ratio * 1000) / 10;
      const examples = matched
        .slice(0, 5)
        .map((row) =>
          firstNonEmptyText(row.messageText, row.workspaceName, row.sessionId).substring(0, 100),
        );
      return {
        ok: true,
        value: pct,
        matched: matched.length,
        total: rows.length,
        ratio: pct,
        examples,
      };
    } catch (e) {
      return {
        ok: false,
        value: null,
        matched: 0,
        total: 0,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }

  getFieldSchema() {
    return VISIBLE_FIELD_SCHEMA;
  }

  getFunctionCatalog() {
    return FUNCTION_CATALOG;
  }

  getMetricPrimitives() {
    return METRIC_PRIMITIVES;
  }

  getMetricList() {
    return getAllMetrics().map((m) => ({
      id: m.id,
      name: m.name,
      scope: m.scope,
      tags: m.tags,
      filterExpr: m.filterExpr,
      aggregationExpr: m.aggregationExpr,
      source: m.source,
    }));
  }

  getDataExplorerFields(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const reqs = this.analyzer.filterRequests(f);
    const sessions = this.analyzer.filterSessions(f);
    const requestRows = pickRows("requests", reqs, sessions, this.analyzer.getRequestSessionMap());

    const fields = VISIBLE_FIELD_SCHEMA.map((field) => {
      const rows = explorerRows(field, () => requestRows, sessions);
      const values = rows.map((r) => r[field.name]).filter((v) => v != null && v !== "" && v !== 0);
      const nonEmpty = values.length;
      const total = rows.length;
      const fillRate = total > 0 ? Math.round((nonEmpty / total) * 100) : 0;
      return { ...field, nonEmpty, total, fillRate };
    });

    return { fields, requestCount: reqs.length, sessionCount: sessions.length };
  }

  getDataExplorer(fieldName: string, filter?: DateFilter) {
    if (!isString(fieldName) || !fieldName) return { error: "No field specified" };
    const fieldInfo = VISIBLE_FIELD_SCHEMA.find((f) => f.name === fieldName);
    if (!fieldInfo) return { error: `Unknown field: ${fieldName}` };

    const f = validateDateFilter(filter);
    const reqs = this.analyzer.filterRequests(f);
    const sessions = this.analyzer.filterSessions(f);
    const rows = explorerRows(
      fieldInfo,
      () => pickRows("requests", reqs, sessions, this.analyzer.getRequestSessionMap()),
      sessions,
    );
    const values = rows.map((r) => r[fieldName]).filter((v) => v != null);

    if (fieldInfo.type === "number" || fieldInfo.type === "number | null") {
      const nums = values
        .map((v) => (typeof v === "number" ? v : 0))
        .filter((n) => !Number.isNaN(n))
        .sort((a, b) => a - b);
      return {
        field: fieldInfo,
        count: nums.length,
        stats:
          nums.length > 0
            ? {
                min: nums[0],
                max: nums[nums.length - 1],
                avg: Math.round((nums.reduce((s, n) => s + n, 0) / nums.length) * 10) / 10,
                p25: nums[Math.floor(nums.length * 0.25)],
                p50: nums[Math.floor(nums.length * 0.5)],
                p75: nums[Math.floor(nums.length * 0.75)],
              }
            : null,
        histogram: buildNumericHistogram(nums, 10),
      };
    }

    if (fieldInfo.type === "boolean") {
      const trueCount = values.filter((v) => v === true).length;
      return {
        field: fieldInfo,
        count: values.length,
        trueCount,
        falseCount: values.length - trueCount,
        trueRate: values.length > 0 ? Math.round((trueCount / values.length) * 1000) / 10 : 0,
      };
    }

    if (fieldInfo.type === "string") {
      const freqMap = new Map<string, number>();
      for (const v of values) {
        const s = toDisplayText(v);
        if (!s) continue;
        freqMap.set(s, (freqMap.get(s) || 0) + 1);
      }
      const topValues = [...freqMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([value, count]) => ({
          value,
          count,
          pct: Math.round((count / values.length) * 1000) / 10,
        }));
      return { field: fieldInfo, count: values.length, uniqueCount: freqMap.size, topValues };
    }

    if (fieldInfo.type === "string[]" || fieldInfo.type === "object[]") {
      const lengths = values.map((v) => (Array.isArray(v) ? v.length : 0));
      const avgLen =
        lengths.length > 0
          ? Math.round((lengths.reduce((s, n) => s + n, 0) / lengths.length) * 10) / 10
          : 0;
      const emptyCount = lengths.filter((l) => l === 0).length;
      return {
        field: fieldInfo,
        count: values.length,
        avgLength: avgLen,
        emptyCount,
        emptyRate:
          values.length > 0 ? Math.round((emptyCount / values.length) * 1000) / 10 : 0,
      };
    }

    return { field: fieldInfo, count: values.length };
  }

  getSummaryExport(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const generatedAt = new Date();
    const report = buildSummaryExportFromAnalyzer(this.analyzer, f, generatedAt);
    return {
      markdown: renderSummaryMarkdown(report),
      json: renderSummaryJson(report),
      filenames: getSummaryExportFilenames(generatedAt),
    };
  }

  getLevelUpData(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const a = this.analyzer;
    const workTypes: Record<string, number> = {};
    for (const request of a.filterRequests(f)) {
      workTypes[request.workType] = (workTypes[request.workType] || 0) + 1;
    }
    return {
      stats: a.getStats(f),
      flowState: a.getFlowState(f),
      insights: a.getInsights(f),
      codeProduction: withoutProductionHarness(a.getCodeProduction(f)),
      workLifeBalance: a.getWorkLifeBalance(f),
      dailyActivity: withoutDailyHarness(a.getDailyActivity(f)),
      workflowOptimization: a.getWorkflowOptimization(f),
      antiPatterns: a.getAntiPatterns(f),
      workTypes,
    };
  }

  async compileNlRule(
    prompt: string,
    options?: { group?: string; severity?: string; scope?: string },
  ): Promise<{
    markdown: string;
    valid: boolean;
    usedLlm: boolean;
    notes: string[];
    error?: string;
  }> {
    if (!isString(prompt) || !prompt.trim()) {
      return { markdown: "", valid: false, usedLlm: false, notes: [], error: "Empty prompt" };
    }
    const result = await compileNaturalLanguageRule(prompt, options);
    return {
      markdown: result.markdown,
      valid: !!result.rule,
      usedLlm: result.usedLlm,
      notes: result.notes,
    };
  }
}
