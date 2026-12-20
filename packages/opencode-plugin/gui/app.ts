import ui from "@opencode/ui";
import {
  PAGE_DESCRIPTORS,
  coachBusy,
  currentPageState,
  llmAvailable,
  normalizeRange,
  type CoachState,
  type FilterState,
  type PageId,
  type RangeKey,
} from "./app-model";
import type { CoachController } from "./shell-controller";
import { buildWireFilter, filterSummary } from "./format";
import type {
  CatalogItem,
  CompiledRule,
  ContextReviewResult,
  EvaluateResult,
  ExplorerDetail,
  HostCapabilities,
  LearningResource,
  QuizQuestion,
  RuleTestResult,
  WorkspaceContextSessions,
} from "./data-types";
import { errorView, loadingView } from "./components";
import type { AppPreferences, AppSystem } from "./host-types";
import { renderDashboardPage } from "./page-dashboard";
import { renderTimelinePage } from "./page-timeline";
import { renderMomentsPage } from "./page-moments";
import { renderOutputPage } from "./page-output";
import { renderPatternsPage } from "./page-patterns";
import { renderCuriosityPage } from "./page-curiosity";
import { renderAntiPatternsPage } from "./page-antipatterns";
import { renderRulesPage } from "./page-rules";
import { renderPlaygroundPage } from "./page-playground";
import { renderExplorerPage } from "./page-explorer";
import { renderSkillsPage } from "./page-skills";
import { renderContextPage } from "./page-context";
import { renderLevelUpPage } from "./page-levelup";

export type ContextTab = "quality" | "management" | "cache" | "token-types";
export type LevelTab = "learning" | "achievements" | "sdlc" | "share";
export type OutputTab = "code" | "tokens" | "burndown";
export type PlaygroundScope = "requests" | "sessions";

const CONTEXT_TABS: ContextTab[] = ["quality", "management", "cache", "token-types"];
const LEVEL_TABS: LevelTab[] = ["learning", "achievements", "sdlc", "share"];
const OUTPUT_TABS: OutputTab[] = ["code", "tokens", "burndown"];

export interface AppEditors {
  ruleSearch: Editor;
  ruleSource: Editor;
  ruleNl: Editor;
  playgroundExpr: Editor;
  playgroundNl: Editor;
  explorerSearch: Editor;
  tokenBudget: Editor;
}

export interface AppOptions {
  controller: CoachController;
  editors: AppEditors;
  spawn: (run: () => Promise<void>) => void;
  rpc: <T>(method: string, input?: Record<string, unknown>) => Promise<T>;
  onChange: () => void;
  system?: AppSystem;
  now?: () => number;
}

export interface AppActions {
  navigate(page: PageId, group?: string): void;
  setRange(range: RangeKey): void;
  setWorkspace(workspaceId: string | undefined): void;
  retry(): void;
  sync(): void;
  togglePattern(id: string, open: boolean): void;
  toggleSkill(id: string, open: boolean): void;
  setContextTab(tab: ContextTab): void;
  setLevelTab(tab: LevelTab): void;
  setOutputTab(tab: OutputTab): void;
  saveTokenBudget(raw: string): void;
  selectRule(id: string): void;
  newRule(): void;
  clearRuleSelection(): void;
  testRule(): void;
  saveRule(): void;
  generateRule(): void;
  setPlaygroundScope(scope: PlaygroundScope): void;
  runExpression(): void;
  compilePlaygroundRule(): void;
  useCompiledRule(): void;
  toggleRefPanel(panel: "fields" | "functions" | "metrics", open: boolean): void;
  selectExplorerField(name: string): void;
  copyText(id: string, text: string): void;
  openExternal(url: string): void;
  generateQuiz(): void;
  generateResources(): void;
  explainRule(): void;
  updateRuleThreshold(key: string, value: number): void;
  reviewContextFiles(): void;
  discoverCatalog(query?: string): void;
  openSkillSuggestion(clusterId: string, query: string): void;
  installCatalogItem(path: string, kind: string | undefined, title: string | undefined): void;
  approveRuleFile(filePath: string): void;
  rejectRuleFile(filePath: string): void;
  revokeRuleFile(filePath: string): void;
  exportShareCard(): void;
  selectContextWorkspace(workspaceId: string): void;
}

export interface RulesUiState {
  selectedId?: string;
  drafting: boolean;
  sourceStatus: "idle" | "loading" | "ready" | "error";
  sourceError?: string;
  testStatus: "idle" | "loading" | "done" | "error";
  testResult?: RuleTestResult;
  testError?: string;
  saveStatus: "idle" | "loading" | "done";
  saveMessage?: string;
  saveError?: string;
  generateStatus: "idle" | "loading" | "done" | "error";
  generateMessage?: string;
  explainStatus?: "idle" | "loading" | "done" | "error";
  explanation?: string;
  explainError?: string;
  thresholdMessage?: string;
  trustMessage?: string;
  trustError?: string;
}

export interface SkillsUiState {
  catalogStatus: "idle" | "loading" | "done" | "error";
  catalogItems: CatalogItem[];
  catalogError?: string;
  catalogMessage?: string;
  catalogQuery?: string;
  catalogInstallingPath?: string;
}

export interface ContextUiState {
  reviewStatus: "idle" | "loading" | "done" | "error";
  reviews: ContextReviewResult[];
  reviewError?: string;
  selectedWorkspace?: string;
  sessionsStatus: "idle" | "loading" | "done" | "error";
  sessions?: WorkspaceContextSessions;
  sessionsError?: string;
}

export interface LevelUiState {
  quizStatus: "idle" | "loading" | "done" | "error";
  quizQuestions: QuizQuestion[];
  quizError?: string;
  resourcesStatus: "idle" | "loading" | "done" | "error";
  resources: LearningResource[];
  resourcesError?: string;
  shareStatus: "idle" | "loading" | "done" | "error";
  shareMessage?: string;
  shareError?: string;
}

export interface PlaygroundUiState {
  scope: PlaygroundScope;
  runStatus: "idle" | "loading" | "done" | "error";
  result?: EvaluateResult;
  runError?: string;
  compileStatus: "idle" | "loading" | "done" | "error";
  compiled?: CompiledRule;
  compileError?: string;
  savedMessage?: string;
  refs: { fields: boolean; functions: boolean; metrics: boolean };
}

export interface ExplorerUiState {
  selectedField?: string;
  status: "idle" | "loading" | "done" | "error";
  detail?: ExplorerDetail;
  error?: string;
}

export interface CoachUiState {
  revision: number;
  activeGroup?: string;
  openPatterns: Record<string, boolean>;
  openSkills: Record<string, boolean>;
  contextTab: ContextTab;
  levelTab: LevelTab;
  outputTab: OutputTab;
  tokenBudgetMessage?: string;
  tokenBudgetError?: string;
  rules: RulesUiState;
  playground: PlaygroundUiState;
  explorer: ExplorerUiState;
  copied: Record<string, boolean>;
  skills: SkillsUiState;
  context: ContextUiState;
  level: LevelUiState;
}

export interface PageContext {
  state: CoachState;
  data: unknown;
  filter: FilterState;
  capabilities: HostCapabilities;
  llm: boolean;
  actions: AppActions;
  editors: AppEditors;
  system?: AppSystem;
  ui: CoachUiState;
  nowMs: number;
}

export interface CoachApp {
  render(view: View, remote?: boolean): UiNode;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function initialUiState(): CoachUiState {
  return {
    revision: 0,
    openPatterns: {},
    openSkills: {},
    contextTab: "quality",
    levelTab: "learning",
    outputTab: "code",
    rules: {
      drafting: false,
      sourceStatus: "idle",
      testStatus: "idle",
      saveStatus: "idle",
      generateStatus: "idle",
    },
    playground: {
      scope: "requests",
      runStatus: "idle",
      compileStatus: "idle",
      refs: { fields: false, functions: false, metrics: false },
    },
    explorer: { status: "idle" },
    copied: {},
    skills: { catalogStatus: "idle", catalogItems: [] },
    context: { reviewStatus: "idle", reviews: [], sessionsStatus: "idle" },
    level: { quizStatus: "idle", quizQuestions: [], resourcesStatus: "idle", resources: [], shareStatus: "idle" },
  };
}

export function createCoachApp(options: AppOptions): CoachApp {
  const now = options.now ?? (() => Date.now());
  const uiState = initialUiState();
  const preferences = options.system?.Preferences;
  const savedContextTab = preferences?.get<string>("contextTab", uiState.contextTab);
  if (savedContextTab && CONTEXT_TABS.includes(savedContextTab as ContextTab)) {
    uiState.contextTab = savedContextTab as ContextTab;
  }
  const savedLevelTab = preferences?.get<string>("levelTab", uiState.levelTab);
  if (savedLevelTab && LEVEL_TABS.includes(savedLevelTab as LevelTab)) {
    uiState.levelTab = savedLevelTab as LevelTab;
  }
  const savedOutputTab = preferences?.get<string>("outputTab", uiState.outputTab);
  if (savedOutputTab && OUTPUT_TABS.includes(savedOutputTab as OutputTab)) {
    uiState.outputTab = savedOutputTab as OutputTab;
  }
  let ruleActionSeq = 0;
  let exprSeq = 0;
  let explorerSeq = 0;

  function bump(): void {
    uiState.revision += 1;
    options.onChange();
  }

  function wire() {
    return buildWireFilter(options.controller.state().filter, now());
  }

  function resetExplorer(): void {
    explorerSeq += 1;
    uiState.explorer = { status: "idle" };
  }

  function resetPlaygroundResult(): void {
    exprSeq += 1;
    uiState.playground.result = undefined;
    uiState.playground.runError = undefined;
    uiState.playground.runStatus = "idle";
    uiState.playground.compiled = undefined;
    uiState.playground.compileError = undefined;
    uiState.playground.compileStatus = "idle";
    uiState.playground.savedMessage = undefined;
  }

  function applyFilter(action: () => void): void {
    resetExplorer();
    resetPlaygroundResult();
    uiState.revision += 1;
    action();
    options.onChange();
  }

  const actions: AppActions = {
    navigate(page, group) {
      if (group !== undefined) uiState.activeGroup = group;
      preferences?.set("page", page);
      uiState.revision += 1;
      if (options.controller.state().page === page) {
        options.onChange();
      } else {
        options.controller.setPage(page);
      }
    },
    setRange(range) {
      applyFilter(() => options.controller.setRange(normalizeRange(range)));
    },
    setWorkspace(workspaceId) {
      applyFilter(() => options.controller.setWorkspace(workspaceId || undefined));
    },
    retry() {
      options.controller.ensureLoaded(true);
    },
    sync() {
      options.controller.ensureLoaded(true);
    },
    togglePattern(id, open) {
      uiState.openPatterns[id] = open;
      bump();
    },
    toggleSkill(id, open) {
      uiState.openSkills[id] = open;
      bump();
    },
    setContextTab(tab) {
      uiState.contextTab = tab;
      preferences?.set("contextTab", tab);
      bump();
    },
    setLevelTab(tab) {
      uiState.levelTab = tab;
      preferences?.set("levelTab", tab);
      bump();
    },
    setOutputTab(tab) {
      uiState.outputTab = tab;
      preferences?.set("outputTab", tab);
      bump();
    },
    saveTokenBudget(raw) {
      const budget = Number(raw.replace(/[,_\s]/g, ""));
      if (!Number.isFinite(budget) || budget < 0) {
        uiState.tokenBudgetMessage = undefined;
        uiState.tokenBudgetError = "Enter a non-negative monthly token budget.";
        bump();
        return;
      }
      uiState.tokenBudgetMessage = "Saving token budget…";
      uiState.tokenBudgetError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; budget?: number; error?: string }>("setTokenBudget", { budget });
          if (result.ok) {
            uiState.tokenBudgetMessage = `Monthly token budget set to ${(result.budget ?? budget).toLocaleString()}.`;
            uiState.tokenBudgetError = undefined;
            options.editors.tokenBudget.SetText("");
            options.controller.invalidatePage("output");
          } else {
            uiState.tokenBudgetMessage = undefined;
            uiState.tokenBudgetError = result.error ?? "Could not save token budget.";
          }
        } catch (error) {
          uiState.tokenBudgetMessage = undefined;
          uiState.tokenBudgetError = messageOf(error);
        }
        bump();
      });
    },
    selectRule(id) {
      ruleActionSeq += 1;
      const seq = ruleActionSeq;
      uiState.rules = {
        selectedId: id,
        drafting: false,
        sourceStatus: "loading",
        testStatus: "idle",
        saveStatus: "idle",
        generateStatus: "idle",
      };
      options.editors.ruleSource.SetText("");
      bump();
      options.spawn(async () => {
        try {
          const res = await options.rpc<unknown>("getRuleSource", { ruleId: id });
          if (seq !== ruleActionSeq) return;
          const source =
            typeof res === "string"
              ? res
              : isRecord(res) && typeof res.source === "string"
                ? res.source
                : "";
          options.editors.ruleSource.SetText(source);
          uiState.rules.sourceStatus = "ready";
          bump();
        } catch (error) {
          if (seq !== ruleActionSeq) return;
          uiState.rules.sourceStatus = "error";
          uiState.rules.sourceError = messageOf(error);
          bump();
        }
      });
    },
    newRule() {
      ruleActionSeq += 1;
      uiState.rules = {
        drafting: true,
        sourceStatus: "ready",
        testStatus: "idle",
        saveStatus: "idle",
        generateStatus: "idle",
      };
      options.editors.ruleSource.SetText("");
      bump();
    },
    clearRuleSelection() {
      ruleActionSeq += 1;
      uiState.rules = {
        drafting: false,
        sourceStatus: "idle",
        testStatus: "idle",
        saveStatus: "idle",
        generateStatus: "idle",
      };
      options.editors.ruleSource.SetText("");
      bump();
    },
    testRule() {
      ruleActionSeq += 1;
      const seq = ruleActionSeq;
      const markdown = options.editors.ruleSource.Text();
      if (!markdown.trim()) {
        uiState.rules.testStatus = "error";
        uiState.rules.testError = "No rule source to test.";
        uiState.rules.testResult = undefined;
        bump();
        return;
      }
      uiState.rules.testStatus = "loading";
      uiState.rules.testError = undefined;
      uiState.rules.testResult = undefined;
      bump();
      const filter = wire();
      options.spawn(async () => {
        try {
          const result = await options.rpc<RuleTestResult>("testRule", { markdown, filter });
          if (seq !== ruleActionSeq) return;
          if (result.error) {
            uiState.rules.testStatus = "error";
            uiState.rules.testError = result.error;
            uiState.rules.testResult = undefined;
          } else {
            uiState.rules.testStatus = "done";
            uiState.rules.testResult = result;
          }
          bump();
        } catch (error) {
          if (seq !== ruleActionSeq) return;
          uiState.rules.testStatus = "error";
          uiState.rules.testError = messageOf(error);
          bump();
        }
      });
    },
    saveRule() {
      ruleActionSeq += 1;
      const seq = ruleActionSeq;
      const markdown = options.editors.ruleSource.Text();
      if (!markdown.trim()) {
        uiState.rules.saveStatus = "idle";
        uiState.rules.saveError = "No rule source to save.";
        uiState.rules.saveMessage = undefined;
        bump();
        return;
      }
      const ruleId = uiState.rules.selectedId;
      uiState.rules.saveStatus = "loading";
      uiState.rules.saveMessage = undefined;
      uiState.rules.saveError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const input: Record<string, unknown> = { markdown };
          if (ruleId) input.ruleId = ruleId;
          const result = await options.rpc<{ ok?: boolean; filePath?: string; error?: string }>("saveRule", input);
          if (seq !== ruleActionSeq) return;
          if (result.ok) {
            uiState.rules.saveStatus = "done";
            uiState.rules.saveMessage = result.filePath ? `Saved to ${result.filePath}` : "Rule saved.";
            options.controller.invalidatePage("rules");
          } else {
            uiState.rules.saveStatus = "idle";
            uiState.rules.saveError = result.error ?? "Save failed.";
          }
          bump();
        } catch (error) {
          if (seq !== ruleActionSeq) return;
          uiState.rules.saveStatus = "idle";
          uiState.rules.saveError = messageOf(error);
          bump();
        }
      });
    },
    generateRule() {
      ruleActionSeq += 1;
      const seq = ruleActionSeq;
      const prompt = options.editors.ruleNl.Text().trim();
      if (!prompt) {
        uiState.rules.generateStatus = "error";
        uiState.rules.generateMessage = "Describe the anti-pattern first.";
        bump();
        return;
      }
      uiState.rules.generateStatus = "loading";
      uiState.rules.generateMessage = "Generating rule…";
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<CompiledRule>("compileNlRule", { prompt });
          if (seq !== ruleActionSeq) return;
          if (result.error) {
            uiState.rules.generateStatus = "error";
            uiState.rules.generateMessage = result.error;
          } else if (typeof result.markdown === "string" && result.markdown.trim()) {
            options.editors.ruleSource.SetText(result.markdown);
            uiState.rules.selectedId = undefined;
            uiState.rules.drafting = true;
            uiState.rules.sourceStatus = "ready";
            uiState.rules.testStatus = "idle";
            uiState.rules.saveStatus = "idle";
            uiState.rules.generateStatus = "done";
            const notes = Array.isArray(result.notes) ? result.notes.join(" ") : result.notes;
            uiState.rules.generateMessage = result.usedLlm
              ? "Rule generated with the LLM. Edit and test before saving."
              : notes || "Generated a heuristic rule template. Edit and test before saving.";
          } else {
            uiState.rules.generateStatus = "error";
            uiState.rules.generateMessage = "No rule markdown was returned.";
          }
          bump();
        } catch (error) {
          if (seq !== ruleActionSeq) return;
          uiState.rules.generateStatus = "error";
          uiState.rules.generateMessage = messageOf(error);
          bump();
        }
      });
    },
    setPlaygroundScope(scope) {
      uiState.playground.scope = scope === "sessions" ? "sessions" : "requests";
      bump();
    },
    runExpression() {
      exprSeq += 1;
      const seq = exprSeq;
      const expr = options.editors.playgroundExpr.Text().trim();
      if (!expr) {
        uiState.playground.runStatus = "error";
        uiState.playground.runError = "Write an expression to run.";
        uiState.playground.result = undefined;
        bump();
        return;
      }
      const scope = uiState.playground.scope;
      uiState.playground.runStatus = "loading";
      uiState.playground.runError = undefined;
      uiState.playground.result = undefined;
      bump();
      const filter = wire();
      options.spawn(async () => {
        try {
          const result = await options.rpc<EvaluateResult>("evaluateExpression", { expr, scope, filter });
          if (seq !== exprSeq) return;
          if (result.error) {
            uiState.playground.runStatus = "error";
            uiState.playground.runError = result.error;
            uiState.playground.result = undefined;
          } else {
            uiState.playground.runStatus = "done";
            uiState.playground.result = result;
          }
          bump();
        } catch (error) {
          if (seq !== exprSeq) return;
          uiState.playground.runStatus = "error";
          uiState.playground.runError = messageOf(error);
          bump();
        }
      });
    },
    compilePlaygroundRule() {
      exprSeq += 1;
      const seq = exprSeq;
      const prompt = options.editors.playgroundNl.Text().trim();
      if (!prompt) {
        uiState.playground.compileStatus = "error";
        uiState.playground.compileError = "Describe the pattern first.";
        bump();
        return;
      }
      const scope = uiState.playground.scope;
      uiState.playground.compileStatus = "loading";
      uiState.playground.compileError = undefined;
      uiState.playground.compiled = undefined;
      uiState.playground.savedMessage = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<CompiledRule>("compileNlRule", { prompt, scope });
          if (seq !== exprSeq) return;
          if (result.error) {
            uiState.playground.compileStatus = "error";
            uiState.playground.compileError = result.error;
          } else {
            uiState.playground.compileStatus = "done";
            uiState.playground.compiled = result;
            const markdown = typeof result.markdown === "string" ? result.markdown : "";
            const match = /# Filter\s*\n([\s\S]*?)(?=\n#|$)/.exec(markdown);
            const body = match?.[1]?.trim();
            if (body) options.editors.playgroundExpr.SetText(body);
          }
          bump();
        } catch (error) {
          if (seq !== exprSeq) return;
          uiState.playground.compileStatus = "error";
          uiState.playground.compileError = messageOf(error);
          bump();
        }
      });
    },
    useCompiledRule() {
      const markdown = uiState.playground.compiled?.markdown;
      if (!markdown) return;
      exprSeq += 1;
      const seq = exprSeq;
      uiState.playground.savedMessage = "Saving rule…";
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; filePath?: string; error?: string }>("saveRule", { markdown });
          if (seq !== exprSeq) return;
          uiState.playground.savedMessage = result.ok
            ? `Rule saved${result.filePath ? ` to ${result.filePath}` : "."}`
            : result.error ?? "Save failed.";
          if (result.ok) options.controller.invalidatePage("rules");
          bump();
        } catch (error) {
          if (seq !== exprSeq) return;
          uiState.playground.savedMessage = messageOf(error);
          bump();
        }
      });
    },
    toggleRefPanel(panel, open) {
      uiState.playground.refs[panel] = open;
      bump();
    },
    selectExplorerField(name) {
      explorerSeq += 1;
      const seq = explorerSeq;
      uiState.explorer = { selectedField: name, status: "loading" };
      bump();
      const filter = wire();
      options.spawn(async () => {
        try {
          const result = await options.rpc<ExplorerDetail>("getDataExplorer", { field: name, filter });
          if (seq !== explorerSeq) return;
          if (result.error) {
            uiState.explorer = { selectedField: name, status: "error", error: result.error };
          } else {
            uiState.explorer = { selectedField: name, status: "done", detail: result };
          }
          bump();
        } catch (error) {
          if (seq !== explorerSeq) return;
          uiState.explorer = { selectedField: name, status: "error", error: messageOf(error) };
          bump();
        }
      });
    },
    copyText(id, text) {
      if (!text) return;
      options.system?.CopyText(text);
      uiState.copied[id] = true;
      bump();
    },
    openExternal(url) {
      const target = url.trim();
      if (!/^https:\/\/[^\s/?#]+(?:[/?#]|$)/i.test(target) || /[\u0000-\u001f]/.test(target)) return;
      const authority = target.slice("https://".length).split(/[/?#]/, 1)[0];
      if (!authority || authority.includes("@")) return;
      options.system?.OpenExternal(target);
    },
    generateQuiz() {
      uiState.level.quizStatus = "loading";
      uiState.level.quizError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ questions?: QuizQuestion[] }>("generateLearningQuiz", { filter: wire() });
          uiState.level.quizQuestions = Array.isArray(result.questions) ? result.questions : [];
          uiState.level.quizStatus = "done";
        } catch (error) {
          uiState.level.quizError = messageOf(error);
          uiState.level.quizStatus = "error";
        }
        bump();
      });
    },
    generateResources() {
      uiState.level.resourcesStatus = "loading";
      uiState.level.resourcesError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ resources?: LearningResource[] }>("generateLearningResources", { filter: wire() });
          uiState.level.resources = Array.isArray(result.resources) ? result.resources : [];
          uiState.level.resourcesStatus = "done";
        } catch (error) {
          uiState.level.resourcesError = messageOf(error);
          uiState.level.resourcesStatus = "error";
        }
        bump();
      });
    },
    explainRule() {
      const ruleId = uiState.rules.selectedId;
      if (!ruleId) return;
      uiState.rules.explainStatus = "loading";
      uiState.rules.explainError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; explanation?: string; error?: string }>("explainRule", {
            ruleId,
            filter: wire(),
          });
          if (result.ok) {
            uiState.rules.explainStatus = "done";
            uiState.rules.explanation = result.explanation ?? "";
          } else {
            uiState.rules.explainStatus = "error";
            uiState.rules.explainError = result.error ?? "Explanation failed.";
          }
        } catch (error) {
          uiState.rules.explainStatus = "error";
          uiState.rules.explainError = messageOf(error);
        }
        bump();
      });
    },
    updateRuleThreshold(key, value) {
      const ruleId = uiState.rules.selectedId;
      if (!ruleId) return;
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; source?: string; error?: string }>("updateRuleThreshold", {
            ruleId,
            key,
            value,
          });
          if (result.ok) {
            uiState.rules.thresholdMessage = `Threshold ${key} updated.`;
            if (result.source) options.editors.ruleSource.SetText(result.source);
            options.system?.Toast?.("Threshold updated", `${key} = ${value}`, "success");
            options.controller.invalidatePage("rules");
          } else {
            uiState.rules.thresholdMessage = result.error ?? "Threshold update failed.";
          }
        } catch (error) {
          uiState.rules.thresholdMessage = messageOf(error);
        }
        bump();
      });
    },
    reviewContextFiles() {
      uiState.context.reviewStatus = "loading";
      uiState.context.reviewError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ reviews?: ContextReviewResult[]; error?: string }>("reviewContextFiles", {
            filter: wire(),
          });
          if (result.error) {
            uiState.context.reviewStatus = "error";
            uiState.context.reviewError = result.error;
          } else {
            uiState.context.reviews = Array.isArray(result.reviews) ? result.reviews : [];
            uiState.context.reviewStatus = "done";
          }
        } catch (error) {
          uiState.context.reviewStatus = "error";
          uiState.context.reviewError = messageOf(error);
        }
        bump();
      });
    },
    discoverCatalog(query) {
      uiState.skills.catalogStatus = "loading";
      uiState.skills.catalogError = undefined;
      uiState.skills.catalogQuery = query?.trim() || undefined;
      bump();
      options.spawn(async () => {
        try {
          const input: Record<string, unknown> = { filter: wire() };
          if (uiState.skills.catalogQuery) input.query = uiState.skills.catalogQuery;
          const result = await options.rpc<{ items?: CatalogItem[] }>("discoverCatalog", input);
          uiState.skills.catalogItems = Array.isArray(result.items) ? result.items : [];
          uiState.skills.catalogStatus = "done";
        } catch (error) {
          uiState.skills.catalogError = messageOf(error);
          uiState.skills.catalogStatus = "error";
        }
        bump();
      });
    },
    openSkillSuggestion(clusterId, query) {
      uiState.openSkills[clusterId] = true;
      actions.navigate("skills");
      actions.discoverCatalog(query);
    },
    installCatalogItem(path, kind, title) {
      uiState.skills.catalogInstallingPath = path;
      uiState.skills.catalogMessage = "Installing catalog item…";
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; path?: string; message?: string; error?: string }>("installCatalogItem", {
            path,
            kind,
            title,
          });
          uiState.skills.catalogMessage = result.ok
            ? (result.message ?? `Installed to ${result.path ?? "OpenCode skills"}`)
            : result.error ?? "Install failed.";
          if (result.ok) {
            options.system?.Toast?.("Catalog item installed", result.path ?? result.message ?? "OpenCode skills", "success");
          }
        } catch (error) {
          uiState.skills.catalogMessage = messageOf(error);
        }
        uiState.skills.catalogInstallingPath = undefined;
        bump();
      });
    },
    approveRuleFile(filePath) {
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; error?: string }>("approveRuleFile", { filePath });
          uiState.rules.trustMessage = result.ok ? "Rule approved." : result.error ?? "Approval failed.";
          if (result.ok) {
            options.system?.Toast?.("Rule approved", filePath, "success");
            options.controller.invalidatePage("rules");
          }
        } catch (error) {
          uiState.rules.trustError = messageOf(error);
        }
        bump();
      });
    },
    rejectRuleFile(filePath) {
      options.spawn(async () => {
        const confirm = options.system?.Confirm;
        if (confirm) {
          let ok = false;
          try {
            ok = await confirm({
              title: "Reject rule file?",
              message: `Keep ${filePath} blocked until its contents change.`,
              confirmLabel: "Reject",
            });
          } catch {
            ok = false;
          }
          if (!ok) return;
        }
        try {
          const result = await options.rpc<{ ok?: boolean; error?: string }>("rejectRuleFile", { filePath });
          uiState.rules.trustMessage = result.ok ? "Rule rejected." : result.error ?? "Rejection failed.";
          if (result.ok) {
            options.system?.Toast?.("Rule rejected", filePath, "success");
            options.controller.invalidatePage("rules");
          }
        } catch (error) {
          uiState.rules.trustError = messageOf(error);
        }
        bump();
      });
    },
    revokeRuleFile(filePath) {
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; error?: string }>("revokeRuleFile", { filePath });
          uiState.rules.trustMessage = result.ok ? "Rule approval revoked." : result.error ?? "Revoke failed.";
          if (result.ok) {
            options.system?.Toast?.("Rule approval revoked", filePath, "success");
            options.controller.invalidatePage("rules");
          }
        } catch (error) {
          uiState.rules.trustError = messageOf(error);
        }
        bump();
      });
    },
    exportShareCard() {
      uiState.level.shareStatus = "loading";
      uiState.level.shareError = undefined;
      uiState.level.shareMessage = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<{ ok?: boolean; path?: string; error?: string }>("exportShareCard", { filter: wire() });
          if (result.ok) {
            uiState.level.shareStatus = "done";
            uiState.level.shareMessage = result.path ? `PNG card saved to ${result.path}` : "PNG card exported.";
            options.system?.Toast?.("PNG card saved", result.path ?? "Share card exported", "success");
          } else {
            uiState.level.shareStatus = "error";
            uiState.level.shareError = result.error ?? "Export failed.";
          }
        } catch (error) {
          uiState.level.shareStatus = "error";
          uiState.level.shareError = messageOf(error);
        }
        bump();
      });
    },
    selectContextWorkspace(workspaceId) {
      uiState.context.selectedWorkspace = workspaceId;
      uiState.context.sessionsStatus = "loading";
      uiState.context.sessions = undefined;
      uiState.context.sessionsError = undefined;
      bump();
      options.spawn(async () => {
        try {
          const result = await options.rpc<WorkspaceContextSessions>("getWorkspaceContextSessions", {
            workspaceId,
            filter: wire(),
          });
          uiState.context.sessions = result;
          uiState.context.sessionsStatus = "done";
        } catch (error) {
          uiState.context.sessionsError = messageOf(error);
          uiState.context.sessionsStatus = "error";
        }
        bump();
      });
    },
  };

  function renderRemote(): UiNode {
    return ui.frame({ direction: "col", grow: 1, pad: 16, gap: 12 }, [
      ui.text("AI Engineer Coach", { size: 18, weight: "semibold", color: "text-strong" }),
      ui.col({ grow: 1, center: true, pad: 24 }, [
        ui.text("AI Engineer Coach analyzes local OpenCode data only.", {
          color: "text-weak",
          textAlign: "center",
        }),
      ]),
    ]);
  }

  function renderHeader(state: CoachState, busy: boolean): UiNode {
    const shellReady = state.shell.status === "ready";
    const filterText = filterSummary(state.filter, state.shell.workspaces, now());
    const workspaceOptions = [
      { value: "", label: "All workspaces" },
      ...state.shell.workspaces.map((w) => ({ value: w.id, label: w.name })),
    ];
    return ui.frame(
      {
        direction: "row",
        gap: 10,
        align: "center",
        wrap: true,
        pad: 12,
        fill: "surface-1",
        border: "border-weak",
      },
      [
        ui.text("AI Engineer Coach", { size: 18, weight: "semibold", color: "text-strong" }),
        ui.text(filterText, { size: 12, color: "text-weak", grow: 1, truncate: true }),
        shellReady
          ? ui.row({ gap: 6, align: "center" }, [
              ui.text("Workspace", { size: 11, color: "text-weak" }),
              ui.select({
                key: "filter-workspace",
                label: "Workspace",
                value: state.filter.workspaceId ?? "",
                options: workspaceOptions,
                minW: 150,
                onChange: (event) => actions.setWorkspace(event.value || undefined),
              }),
              ui.segmented({
                key: "filter-range",
                label: "Date range",
                items: [
                  { id: "7d", label: "7d" },
                  { id: "30d", label: "30d" },
                  { id: "90d", label: "90d" },
                  { id: "all", label: "All" },
                ],
                value: state.filter.range,
                showLabels: true,
                onChange: (event) => actions.setRange(normalizeRange(event.value)),
              }),
            ])
          : null,
        ui.button({
          key: "sync-button",
          text: "Sync",
          icon: "refresh",
          variant: "primary",
          disabled: busy,
          loading: busy,
          onPress: () => actions.sync(),
        }),
      ],
    );
  }

  function renderSidebar(state: CoachState): UiNode {
    const children: (UiNode | null)[] = [];
    let lastGroup = "";
    for (const page of PAGE_DESCRIPTORS) {
      if (page.group !== lastGroup) {
        lastGroup = page.group;
        children.push(
          ui.text(page.group, { size: 10, weight: "semibold", color: "text-weaker", pt: 6, pb: 2 }),
        );
      }
      const active = state.page === page.id;
      children.push(
        ui.button({
          key: `nav-${page.id}`,
          text: page.label,
          icon: page.icon,
          variant: active ? "primary" : "ghost",
          pressed: active,
          size: "small",
          w: "full",
          onPress: () => actions.navigate(page.id),
        }),
      );
    }
    return ui.frame(
      {
        direction: "col",
        w: 188,
        minW: 160,
        gap: 2,
        pad: 8,
        fill: "bg-weak",
        border: "border-weak",
        scrollY: true,
      },
      children,
    );
  }

  function renderPageBody(state: CoachState, pageState: ReturnType<typeof currentPageState>): UiNode {
    const descriptor = PAGE_DESCRIPTORS.find((p) => p.id === state.page);
    const label = descriptor?.label ?? state.page;
    if (pageState.status === "loading") return loadingView(`Loading ${label}`);
    if (pageState.status === "idle") return loadingView(label);
    if (pageState.status === "error") return errorView(pageState.error, () => actions.retry());
    const ctx: PageContext = {
      state,
      data: pageState.data,
      filter: state.filter,
      capabilities: state.shell.capabilities ?? { host: "unknown", llm: true },
      llm: llmAvailable(state),
      actions,
      editors: options.editors,
      system: options.system,
      ui: uiState,
      nowMs: now(),
    };
    let content: UiNode;
    switch (state.page) {
      case "dashboard":
        content = renderDashboardPage(ctx);
        break;
      case "timeline":
        content = renderTimelinePage(ctx);
        break;
      case "moments":
        content = renderMomentsPage(ctx);
        break;
      case "output":
        content = renderOutputPage(ctx);
        break;
      case "patterns":
        content = renderPatternsPage(ctx);
        break;
      case "curiosity":
        content = renderCuriosityPage(ctx);
        break;
      case "anti-patterns":
        content = renderAntiPatternsPage(ctx);
        break;
      case "rules":
        content = renderRulesPage(ctx);
        break;
      case "playground":
        content = renderPlaygroundPage(ctx);
        break;
      case "explorer":
        content = renderExplorerPage(ctx);
        break;
      case "skills":
        content = renderSkillsPage(ctx);
        break;
      case "context-health":
        content = renderContextPage(ctx);
        break;
      case "level-up":
        content = renderLevelUpPage(ctx);
        break;
    }
    return pageState.refreshing
      ? ui.col({ gap: 12, grow: 1 }, [
          ui.progressBar({ indeterminate: true, label: `Refreshing ${label}` }),
          content,
        ])
      : content;
  }

  function renderShell(state: CoachState): UiNode {
    const busy = coachBusy(state);
    const body: UiNode[] = [renderHeader(state, busy)];
    if (state.shell.status === "idle" || state.shell.status === "loading") {
      body.push(ui.col({ grow: 1, pad: 16, gap: 8 }, [loadingView("Loading dashboard")]));
    } else if (state.shell.status === "error") {
      body.push(ui.col({ grow: 1, pad: 16, gap: 8 }, [errorView(state.shell.error, () => actions.retry())]));
    } else {
      const pageState = currentPageState(state);
      body.push(
        ui.row({ grow: 1, gap: 0, align: "stretch", minH: 0 }, [
          renderSidebar(state),
          ui.col({ grow: 1, pad: 16, gap: 12, scrollY: true, minW: 0 }, [
            renderPageBody(state, pageState),
            ui.text(
              `Local analytics only · data stays on this machine · LLM features ${llmAvailable(state) ? "available" : "off"} · ${state.shell.workspaces.length} workspaces`,
              { size: 11, color: "text-weaker", pt: 8 },
            ),
          ]),
        ]),
      );
    }
    return ui.frame(
      { direction: "col", grow: 1, gap: 0, fill: "bg-base", minH: 0 },
      body,
    );
  }

  function render(view: View, remote = false): UiNode {
    if (remote) {
      return view.Memo("coach-app", "remote", () => renderRemote()) ?? ui.text("AI Engineer Coach");
    }
    const state = options.controller.state();
    const editorVersion = [
      options.editors.ruleSearch.Version(),
      options.editors.ruleSource.Version(),
      options.editors.ruleNl.Version(),
      options.editors.playgroundExpr.Version(),
      options.editors.playgroundNl.Version(),
      options.editors.explorerSearch.Version(),
    ].join(",");
    const version = `${options.controller.revision()}:${uiState.revision}:${editorVersion}`;
    return view.Memo("coach-app", version, () => renderShell(state)) ?? ui.text("AI Engineer Coach");
  }

  return { render };
}
