import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { Analyzer } from "./core/analyzer";
import type { DateFilter, Session, Workspace } from "./core/types";
import type { CuriosityFilter } from "./core/types/curiosity-types";
import { findOpenCodeDirs, parseOpenCodeSessions } from "./core/parser-opencode";
import {
  getPersonalRulesDir,
  getRuleLayerInfo,
  loadPersonalMetrics,
  loadPersonalRules,
  loadProjectMetrics,
  registerAllBuiltinMetrics,
  registerAllBuiltinRules,
} from "./core/rule-loader";
import {
  clearLayerRules,
  createRuleFromMarkdown,
  evaluateRule,
  getAllRules,
  getRule,
  getRuleSource as getRuleSourceEngine,
  registerProjectRuleSource,
  updateRuleThresholds,
} from "./core/rule-engine";
import {
  addPending,
  approve,
  canonicalApprovalKey,
  clearPending,
  createTrustGate,
  getPending,
  hashContent,
  listApproved,
  removePending,
  revoke,
  type TrustMemento,
} from "./core/rule-trust";
import { patchThresholds } from "./core/rule-thresholds";
import { createFileTrustStore } from "./trust-store";
import { buildShareCardPng } from "./share-card";
import {
  buildContextReviewPrompt,
  buildRuleCompilePrompt,
  buildRuleExplainPrompt,
  discoverCatalog as discoverCatalogItems,
  generateQuiz,
  generateResources,
  installCatalogItem as installCatalogItemFile,
  localRuleExplanation,
  normalizeContextReviews,
  parseJsonLoose,
  scanWorkspaceRepo,
  summarizeMcpServers,
  type LearningContext,
  type LlmGenerator,
} from "./extensions";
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
import { clearLayerMetrics, getAllMetrics } from "./core/metric-engine";
import { compileNaturalLanguageRule } from "./core/rule-compiler";
import {
  buildSummaryExportFromAnalyzer,
  getSummaryExportFilenames,
  renderSummaryJson,
  renderSummaryMarkdown,
} from "./core/summary-export";

const REJECTED_RULES_KEY = "aiEngineerCoach.ruleTrust.rejected.v1";

function ensureBuiltinLayersLoaded(): void {
  registerAllBuiltinRules();
  registerAllBuiltinMetrics();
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
  private readonly configuredWorkspaceRoots: string[];
  private readonly downloadDir?: string;
  private readonly trustStore: TrustMemento;
  private readonly settingsFile: string;
  private analyzer: Analyzer;
  private sessions: Session[] = [];
  private synced = false;
  private llmAvailable = false;
  private llmGenerator?: LlmGenerator;

  constructor(
    options: {
      sources?: string[];
      workspaceRoots?: string[];
      downloadDir?: string;
      trustFile?: string;
      settingsFile?: string;
    } = {},
  ) {
    ensureBuiltinLayersLoaded();
    this.configuredSources = options.sources;
    this.configuredWorkspaceRoots = options.workspaceRoots ?? [];
    this.downloadDir = options.downloadDir;
    this.trustStore = createFileTrustStore(options.trustFile);
    const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
    this.settingsFile = options.settingsFile ?? path.join(home, ".ai-engineer-coach", "settings.json");
    this.analyzer = new Analyzer([]);
  }

  private readSettings(): Record<string, unknown> {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.settingsFile, "utf-8")) as unknown;
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  getTokenBudget(): number {
    const value = this.readSettings().monthlyTokenBudget;
    return isNumber(value) && value >= 0 ? value : 0;
  }

  setTokenBudget(input: unknown): { ok: boolean; budget?: number; error?: string } {
    const rec = isRecord(input) ? input : {};
    const raw = rec.budget;
    const budget = typeof raw === "string" && raw.trim() ? Number(raw.replace(/[,_\s]/g, "")) : raw;
    if (!isNumber(budget) || budget < 0) {
      return { ok: false, error: "Invalid token budget: expected a non-negative number" };
    }
    try {
      const settings = this.readSettings();
      settings.monthlyTokenBudget = budget;
      fs.mkdirSync(path.dirname(this.settingsFile), { recursive: true });
      fs.writeFileSync(this.settingsFile, `${JSON.stringify(settings, null, 2)}\n`, "utf-8");
      return { ok: true, budget };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  private workspaceRoots(): string[] {
    const roots = new Set(this.configuredWorkspaceRoots.map((root) => path.resolve(root)));
    for (const session of this.sessions) {
      if (session.workspaceRootPath) roots.add(path.resolve(session.workspaceRootPath));
    }
    return [...roots].filter((root) => {
      try {
        return fs.existsSync(root) && fs.statSync(root).isDirectory();
      } catch {
        return false;
      }
    });
  }

  private rejectedRuleMap(): Record<string, string> {
    const raw = this.trustStore.get<Record<string, string>>(REJECTED_RULES_KEY, {});
    return isRecord(raw) ? (raw as Record<string, string>) : {};
  }

  private hideRejectedPending(): void {
    const rejected = this.rejectedRuleMap();
    for (const entry of getPending()) {
      if (rejected[canonicalApprovalKey(entry.filePath)] === entry.hash) {
        removePending(entry.filePath);
      }
    }
  }

  private reloadLocalRules(): void {
    clearPending();
    const gate = createTrustGate(this.trustStore);
    loadPersonalRules(gate);
    clearLayerRules("project");
    const roots = this.workspaceRoots();
    for (const root of roots) {
      const dir = path.join(root, ".ai-engineer-coach", "rules");
      let files: string[];
      try {
        files = fs.readdirSync(dir).filter((file) => file.endsWith(".md"));
      } catch {
        continue;
      }
      for (const file of files) {
        const filePath = path.join(dir, file);
        try {
          const source = fs.readFileSync(filePath, "utf-8");
          if (!gate.isAllowed(filePath, source)) {
            gate.onBlocked({
              filePath,
              layer: "project",
              kind: "rule",
              hash: hashContent(source),
              content: source,
            });
            continue;
          }
          registerProjectRuleSource(file.replace(/\.md$/, ""), source, filePath);
        } catch {
          // skip unreadable rule files
        }
      }
    }
    clearLayerMetrics("personal");
    loadPersonalMetrics(gate);
    clearLayerMetrics("project");
    for (const root of roots) loadProjectMetrics(root, gate);
    this.hideRejectedPending();
  }

  getAnalyzer(): Analyzer | null {
    return this.synced ? this.analyzer : null;
  }

  setLlmAvailable(available: boolean): void {
    this.llmAvailable = available;
  }

  setLlmGenerator(generator: LlmGenerator | undefined): void {
    this.llmGenerator = generator;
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
    this.sessions = sessions;
    const workspaces = new Map<string, Workspace>();
    for (const session of sessions) {
      const key = session.workspaceRootPath
        ? path.resolve(session.workspaceRootPath)
        : session.workspaceName || session.workspaceId;
      const prefix = session.workspaceId.startsWith("claude-")
        ? "claude"
        : session.workspaceId.startsWith("codex-")
          ? "codex"
          : "opencode";
      const id = `${prefix}-${key}`;
      if (workspaces.has(id)) continue;
      workspaces.set(id, {
        id,
        name: session.workspaceName,
        path: session.workspaceRootPath ?? "",
      });
    }
    this.analyzer = new Analyzer(sessions, undefined, workspaces);
    this.synced = true;
    this.reloadLocalRules();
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

  getWorkspaceContextSessions(input: unknown) {
    const rec = isRecord(input) ? input : {};
    const workspaceId = isString(rec.workspaceId) ? rec.workspaceId.trim() : "";
    if (!workspaceId) throw new Error("Invalid workspaceId: expected a non-empty string");
    const filter = validateDateFilter(isRecord(rec.filter) ? rec.filter : input);
    return this.analyzer.getWorkspaceContextSessions(workspaceId, filter, "lastActivity");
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
    const burndownFilter = f ? { ...f, workspaceId: undefined } : undefined;
    return {
      codeProduction: withoutProductionHarness(this.analyzer.getCodeProduction(f)),
      consumption: this.analyzer.getConsumption(f),
      tokenUsage: this.analyzer.getAiCredits(f),
      burndown: this.analyzer.getAiCreditBurndown(
        { sku: "pro", customBudget: this.getTokenBudget() },
        burndownFilter,
      ),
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
    addPending({
      filePath: resolved,
      layer: isPathUnder(resolved, personalDir) ? "personal" : "project",
      kind: "rule",
      hash: hashContent(markdown),
      content: markdown,
    });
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

  getRuleTrust() {
    return {
      pending: getPending().map((entry) => ({
        filePath: entry.filePath,
        layer: entry.layer,
        kind: entry.kind,
        hash: entry.hash,
        preview: entry.content.slice(0, 400),
      })),
      approved: Object.entries(listApproved(this.trustStore)).map(([filePath, entry]) => ({
        filePath,
        approvedAt: entry.approvedAt,
      })),
      layers: getRuleLayerInfo(this.workspaceRoots()[0]),
    };
  }

  async approveRuleFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
    const entry = getPending().find((item) => item.filePath === filePath);
    if (!entry) return { ok: false, error: "No pending rule file with that path" };
    await approve(this.trustStore, entry.filePath, entry.content);
    const rejected = this.rejectedRuleMap();
    if (canonicalApprovalKey(entry.filePath) in rejected) {
      delete rejected[canonicalApprovalKey(entry.filePath)];
      await this.trustStore.update(REJECTED_RULES_KEY, rejected);
    }
    removePending(entry.filePath);
    this.reloadLocalRules();
    return { ok: true };
  }

  async rejectRuleFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
    const entry = getPending().find((item) => item.filePath === filePath);
    if (!entry) return { ok: false, error: "No pending rule file with that path" };
    const rejected = this.rejectedRuleMap();
    rejected[canonicalApprovalKey(entry.filePath)] = entry.hash;
    await this.trustStore.update(REJECTED_RULES_KEY, rejected);
    removePending(entry.filePath);
    return { ok: true };
  }

  async revokeRuleFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
    if (!isString(filePath) || !filePath.trim()) {
      return { ok: false, error: "Invalid rule file path" };
    }
    await revoke(this.trustStore, filePath);
    this.reloadLocalRules();
    return { ok: true };
  }

  async updateRuleThreshold(
    ruleId: string,
    key: string,
    value: number,
  ): Promise<{ ok: boolean; thresholds?: Record<string, number>; source?: string; error?: string }> {
    if (!isString(ruleId) || !ruleId || !isString(key) || !key || !isNumber(value)) {
      return { ok: false, error: "Invalid threshold update" };
    }
    const existing = getRule(ruleId);
    if (!existing) return { ok: false, error: `Unknown rule: ${ruleId}` };
    const source = getRuleSourceEngine(ruleId) ?? existing.rawSource ?? "";
    if (!source) return { ok: false, error: "No rule source available" };
    const patch = patchThresholds(source, { [key]: value });
    if (!patch.ok) return { ok: false, error: `${patch.key}: ${patch.reason}` };
    const parsed = parseRule(patch.source);
    if (!parsed) return { ok: false, error: "Patched rule did not parse" };
    const personalDir = path.resolve(getPersonalRulesDir());
    const existingPath = existing.sourceFilePath;
    const target =
      existingPath && (existing.source === "personal" || existing.source === "project")
        ? path.resolve(existingPath)
        : path.resolve(personalDir, `${parsed.id}.md`);
    if (!isPathUnder(target, personalDir) && !isProjectRulePath(target)) {
      return { ok: false, error: "Refusing to write outside rules directories" };
    }
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, patch.source, "utf-8");
    } catch (error) {
      return { ok: false, error: `Failed to write ${target}: ${String(error)}` };
    }
    await approve(this.trustStore, target, patch.source);
    this.reloadLocalRules();
    updateRuleThresholds(ruleId, { [key]: value });
    return { ok: true, thresholds: getRule(ruleId)?.thresholds ?? parsed.thresholds, source: patch.source };
  }

  getRuleCoverage(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const analyzer = this.analyzer;
    const workspaces = analyzer.getWorkspaces().map((workspace) => ({ id: workspace.id, name: workspace.name }));
    const rules = getAllRules();
    const matrix: Record<string, Record<string, number>> = {};
    for (const rule of rules) {
      const row: Record<string, number> = {};
      const source = getRuleSourceEngine(rule.id);
      const parsed = source ? parseRule(source) : rule;
      if (!parsed) {
        matrix[rule.id] = row;
        continue;
      }
      for (const workspace of workspaces) {
        const wf: DateFilter = { ...(f ?? {}), workspaceId: workspace.id };
        try {
          const reqs = analyzer.filterRequests(wf);
          const sessions = analyzer.filterSessions(wf);
          const resolved = resolveInheritance(parsed);
          const pipeline = parsePipeline(resolved);
          const emission = executePipeline(pipeline, resolved, {
            reqs: toRuleRequestRows(reqs, analyzer.getRequestSessionMap()),
            sessions,
            skipIdeDetectors: false,
          });
          const triggered = checkPipelineTrigger(pipeline, emission, resolved);
          row[workspace.name] = triggered ? emission.count : 0;
        } catch {
          row[workspace.name] = 0;
        }
      }
      matrix[rule.id] = row;
    }
    return {
      rules: rules.map((rule) => ({ id: rule.id, name: rule.name, group: rule.group })),
      workspaces: workspaces.map((workspace) => workspace.name),
      matrix,
    };
  }

  private learningContext(filter?: DateFilter): LearningContext {
    const f = validateDateFilter(filter);
    const stats = this.analyzer.getStats(f);
    const cp = this.analyzer.getCodeProduction(f);
    const ap = this.analyzer.getAntiPatterns(f);
    const languageEntries = cp.byLanguage.labels.map((label, index) => ({
      label,
      total: (cp.byLanguage.aiLoc[index] ?? 0) + (cp.byLanguage.userLoc[index] ?? 0),
    }));
    const languages = languageEntries
      .filter((entry) => entry.label && entry.label !== "unknown" && entry.label !== "text")
      .sort((a, b) => b.total - a.total)
      .slice(0, 8)
      .map((entry) => entry.label);
    const workspaces = [...new Set(this.sessions.map((session) => session.workspaceName).filter(Boolean))].slice(0, 8);
    return {
      languages,
      workspaces,
      stats: {
        sessions: stats.totalSessions,
        requests: stats.totalRequests,
        aiLoc: cp.summary.totalAiLoc,
      },
      topFindings: ap.patterns.slice(0, 6).map((pattern) => `${pattern.name}: ${pattern.suggestion}`),
    };
  }

  async generateLearningQuiz(params?: unknown) {
    const rec = isRecord(params) ? params : {};
    const filterSource = isRecord(rec.filter) ? rec.filter : rec;
    const filter = validateDateFilter(filterSource);
    const topics = Array.isArray(rec.topics) ? rec.topics.filter(isString) : [];
    return generateQuiz(this.llmGenerator, this.learningContext(filter), {
      difficulty: isString(rec.difficulty) ? rec.difficulty : undefined,
      topics,
    });
  }

  async generateLearningResources(params?: unknown) {
    const rec = isRecord(params) ? params : {};
    const filterSource = isRecord(rec.filter) ? rec.filter : rec;
    return generateResources(this.llmGenerator, this.learningContext(validateDateFilter(filterSource)));
  }

  async explainRule(ruleId: string, filter?: DateFilter) {
    const rule = isString(ruleId) && ruleId ? getRule(ruleId) : undefined;
    if (!rule) return { ok: false, explanation: "", usedLlm: false, error: "Rule not found" };
    const source = getRuleSourceEngine(rule.id) ?? "";
    const tested = source ? this.testRule(source, filter) : undefined;
    const description = tested?.description || ruleSummary(rule);
    const suggestion = tested?.suggestion || "";
    const examples = tested?.examples ?? [];
    const input = { ruleId: rule.id, name: rule.name, description, suggestion, examples };
    if (this.llmGenerator) {
      try {
        const explanation = (await this.llmGenerator(buildRuleExplainPrompt(input))).trim();
        if (explanation) return { ok: true, explanation, usedLlm: true };
      } catch {
        // fall back to local explanation
      }
    }
    return {
      ok: true,
      explanation: localRuleExplanation(input) || `Rule: ${rule.name}`,
      usedLlm: false,
    };
  }

  async reviewContextFiles(params?: unknown) {
    const rec = isRecord(params) ? params : {};
    const count = isNumber(rec.count) ? Math.min(Math.max(1, Math.floor(rec.count)), 20) : 5;
    const filterSource = isRecord(rec.filter) ? rec.filter : rec;
    const filter = validateDateFilter(filterSource);
    let workspaceIds = Array.isArray(rec.workspaceIds) ? rec.workspaceIds.filter(isString).slice(0, count) : [];
    if (workspaceIds.length === 0) {
      workspaceIds = this.analyzer
        .getConfigHealth(filter)
        .workspaces.map((workspace) => workspace.workspaceId)
        .filter(Boolean)
        .slice(0, count);
    }
    if (workspaceIds.length === 0) {
      workspaceIds = this.analyzer.getReviewableWorkspaceIds().slice(0, count);
    }
    if (workspaceIds.length === 0) return { error: "No workspaces available for review" };
    const payloads = this.analyzer.getContextReviewPayload(workspaceIds);
    if (payloads.length === 0) return { error: "Could not resolve workspace roots" };
    if (!this.llmGenerator) return { error: "LLM generation is unavailable" };
    try {
      const raw = await this.llmGenerator(buildContextReviewPrompt(payloads));
      const reviews = normalizeContextReviews(parseJsonLoose(raw), payloads);
      if (reviews.length === 0) return { error: "Model returned no valid context reviews", reviews: [] };
      return { reviews };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error), reviews: [] };
    }
  }

  async discoverCatalog(params?: unknown) {
    const rec = isRecord(params) ? params : {};
    const filterSource = isRecord(rec.filter) ? rec.filter : rec;
    const filter = validateDateFilter(filterSource);
    const hasQuery = isString(rec.query) && rec.query.trim().length > 0;
    const clusters = Array.isArray(rec.clusters)
      ? rec.clusters.filter(isRecord).map((cluster) => ({
          label: isString(cluster.label) ? cluster.label : undefined,
          canonicalPrompt: isString(cluster.canonicalPrompt) ? cluster.canonicalPrompt : undefined,
          examples: Array.isArray(cluster.examples) ? cluster.examples.filter(isString) : undefined,
        }))
      : hasQuery
        ? []
        : this.analyzer.getWorkflowOptimization(filter).clusters.slice(0, 30).map((cluster) => ({
            label: cluster.label,
            canonicalPrompt: cluster.canonicalPrompt,
            examples: cluster.examples,
          }));
    return discoverCatalogItems({
      query: isString(rec.query) ? rec.query : undefined,
      clusters,
      limit: isNumber(rec.limit) ? rec.limit : 20,
    });
  }

  async installCatalogItem(params?: unknown) {
    const rec = isRecord(params) ? params : {};
    return installCatalogItemFile({
      path: isString(rec.path) ? rec.path : undefined,
      kind: isString(rec.kind) ? rec.kind : undefined,
      title: isString(rec.title) ? rec.title : undefined,
    });
  }

  getSdlcToolAnalysis(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const counts = new Map<string, number>();
    for (const request of this.analyzer.filterRequests(f)) {
      for (const tool of request.toolsUsed) {
        if (!tool.startsWith("mcp_")) continue;
        const rest = tool.slice(4);
        const idx = rest.indexOf("_");
        const serverId = idx > 0 ? rest.slice(0, idx) : rest;
        counts.set(serverId, (counts.get(serverId) ?? 0) + 1);
      }
    }
    return { mcpServers: summarizeMcpServers(counts) };
  }

  getSdlcRepoScan() {
    const byRoot = new Map<string, { workspaceId: string; workspaceName: string; rootPath: string }>();
    for (const session of this.sessions) {
      const root = session.workspaceRootPath;
      if (!root || byRoot.has(root)) continue;
      try {
        if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
      } catch {
        continue;
      }
      byRoot.set(root, {
        workspaceId: session.workspaceId,
        workspaceName: session.workspaceName,
        rootPath: root,
      });
    }
    for (const root of this.configuredWorkspaceRoots) {
      const resolved = path.resolve(root);
      if (byRoot.has(resolved)) continue;
      try {
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) continue;
      } catch {
        continue;
      }
      byRoot.set(resolved, {
        workspaceId: resolved,
        workspaceName: path.basename(resolved),
        rootPath: resolved,
      });
    }
    return { repos: [...byRoot.values()].map(scanWorkspaceRepo) };
  }

  exportShareCard(filter?: DateFilter) {
    const f = validateDateFilter(filter);
    const stats = this.analyzer.getStats(f);
    const cp = this.analyzer.getCodeProduction(f);
    const wlb = this.analyzer.getWorkLifeBalance(f);
    const flow = this.analyzer.getFlowState(f);
    const daily = this.analyzer.getDailyActivity(f);
    const languageEntries = cp.byLanguage.labels.map((label, index) => ({
      label,
      total: (cp.byLanguage.aiLoc[index] ?? 0) + (cp.byLanguage.userLoc[index] ?? 0),
    }));
    const topLanguages = languageEntries
      .filter((entry) => entry.label && entry.label !== "unknown" && entry.label !== "text")
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
      .map((entry) => entry.label);
    const png = buildShareCardPng({
      aiLoc: cp.summary.totalAiLoc,
      sessions: stats.totalSessions,
      requests: stats.totalRequests,
      maxStreak: wlb?.maxStreak ?? 0,
      flowScore: flow.overallFlowScore ?? 0,
      activeDays: daily.values.filter((value) => value > 0).length,
      topLanguages,
    });
    const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
    const dir = this.downloadDir ?? path.join(home, "Downloads");
    const filename = `ai-engineer-coach-share-${new Date().toISOString().slice(0, 10)}.png`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      const target = path.join(dir, filename);
      fs.writeFileSync(target, png);
      return { ok: true, path: target, filename, bytes: png.length };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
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
    if (this.llmGenerator) {
      try {
        const raw = await this.llmGenerator(buildRuleCompilePrompt(prompt, options));
        const fenced = raw.match(/```(?:markdown)?\s*\n([\s\S]*?)```/i);
        const markdown = (fenced?.[1] ?? raw).trim();
        const rule = markdown.includes("---") ? parseRule(markdown) : null;
        if (rule) {
          return { markdown, valid: true, usedLlm: true, notes: ["Generated by configured OpenCode model."] };
        }
      } catch {
        // fall through to the heuristic compiler
      }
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
