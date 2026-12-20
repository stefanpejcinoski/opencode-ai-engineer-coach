import { rpcClient, type ServerLike } from "./rpc";
import {
  initialCoachState,
  pageCacheKey,
  type CoachState,
  type FilterState,
  type PageId,
  type PageState,
  type RangeKey,
  type ShellState,
} from "./app-model";
import { buildWireFilter } from "./format";
import type {
  AntiPatternData,
  ContextHealthData,
  CuriosityData,
  DashboardData,
  ExplorerFieldsData,
  FieldInfo,
  FunctionInfo,
  HostCapabilities,
  ImageGalleryData,
  LevelUpData,
  MetricDefinition,
  OutputData,
  PatternsData,
  PlaygroundReference,
  TimelineDataset,
  WorkflowOptimizationData,
  WorkspaceInfo,
} from "./data-types";

export interface CoachControllerOptions {
  server: ServerLike;
  isLocal: () => boolean;
  spawn: (run: () => Promise<void>) => void;
  onChange: () => void;
  now?: () => number;
}

export interface CoachController {
  state(): CoachState;
  revision(): number;
  ensureLoaded(force?: boolean): void;
  setPage(page: PageId): void;
  setRange(range: RangeKey): void;
  setWorkspace(workspaceId: string | undefined): void;
  invalidatePage(page: PageId): void;
  refresh(): void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickArray(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray(value[key])) return value[key] as unknown[];
  return [];
}

function withoutRefreshing(shell: ShellState): ShellState {
  const next = { ...shell };
  delete next.refreshing;
  return next;
}

function normalizeCapabilities(value: unknown): HostCapabilities | undefined {
  if (!isRecord(value)) return undefined;
  return {
    host: typeof value.host === "string" ? value.host : "unknown",
    llm: value.llm !== false,
  };
}

export function createCoachController(options: CoachControllerOptions): CoachController {
  const rpc = rpcClient(options.server);
  const now = options.now ?? (() => Date.now());
  let state: CoachState = initialCoachState();
  let revision = 0;
  let generation = 0;
  let shellInFlight = false;
  const pageInFlight = new Set<string>();

  function commit(next: CoachState): void {
    state = next;
    revision += 1;
  }

  function updatePage(key: string, value: PageState): void {
    commit({ ...state, pages: { ...state.pages, [key]: value } });
  }

  async function fetchPage(page: PageId, filter: FilterState, nowMs: number): Promise<unknown> {
    const filtered = { filter: buildWireFilter(filter, nowMs) };
    switch (page) {
      case "dashboard":
        return rpc<DashboardData>("getDashboardData", filtered);
      case "timeline":
        return rpc<TimelineDataset>("getTimelineData", filtered);
      case "moments":
        return rpc<ImageGalleryData>("getImageGallery", filtered);
      case "output":
        return rpc<OutputData>("getOutputData", filtered);
      case "patterns":
        return rpc<PatternsData>("getPatternsData", filtered);
      case "curiosity":
        return rpc<CuriosityData>("getCuriosity", filtered);
      case "anti-patterns":
        return rpc<AntiPatternData>("getAntiPatterns", filtered);
      case "rules": {
        const [raw, coverage, trust] = await Promise.all([
          rpc<unknown>("getRules", {}),
          rpc<unknown>("getRuleCoverage", filtered).catch(() => ({
            rules: [],
            workspaces: [],
            matrix: {},
          })),
          rpc<unknown>("getRuleTrust", {}).catch(() => ({ pending: [], layers: [] })),
        ]);
        return { rules: pickArray(raw, "rules"), coverage, trust };
      }
      case "playground": {
        const [fieldsRaw, functionsRaw, metricsRaw] = await Promise.all([
          rpc<unknown>("getFieldSchema", {}),
          rpc<unknown>("getFunctionCatalog", {}),
          rpc<unknown>("getMetricList", {}),
        ]);
        const ref: PlaygroundReference = {
          fields: pickArray(fieldsRaw, "fields") as FieldInfo[],
          functions: pickArray(functionsRaw, "functions") as FunctionInfo[],
          metrics: pickArray(metricsRaw, "metrics") as MetricDefinition[],
        };
        return ref;
      }
      case "explorer": {
        const raw = await rpc<unknown>("getDataExplorerFields", filtered);
        if (Array.isArray(raw)) return { fields: raw } satisfies ExplorerFieldsData;
        const rec = isRecord(raw) ? raw : {};
        const out: ExplorerFieldsData = {
          fields: Array.isArray(rec.fields) ? (rec.fields as ExplorerFieldsData["fields"]) : [],
        };
        if (typeof rec.requestCount === "number") out.requestCount = rec.requestCount;
        if (typeof rec.sessionCount === "number") out.sessionCount = rec.sessionCount;
        return out;
      }
      case "skills":
        return rpc<WorkflowOptimizationData>("getWorkflowOptimization", filtered);
      case "context-health":
        return rpc<ContextHealthData>("getContextHealth", filtered);
      case "level-up": {
        const [level, tools, scan] = await Promise.all([
          rpc<LevelUpData>("getLevelUpData", filtered),
          rpc<unknown>("getSdlcToolAnalysis", filtered).catch(() => ({ mcpServers: [] })),
          rpc<unknown>("getSdlcRepoScan", {}).catch(() => ({ repos: [] })),
        ]);
        const toolsRec = isRecord(tools) ? tools : {};
        const scanRec = isRecord(scan) ? scan : {};
        return {
          ...(level as LevelUpData),
          ...(Array.isArray(toolsRec.mcpServers) ? { mcpServers: toolsRec.mcpServers } : {}),
          ...(Array.isArray(scanRec.repos) ? { repos: scanRec.repos } : {}),
        };
      }
    }
  }

  function startPage(page: PageId, filter: FilterState): void {
    if (!options.isLocal()) return;
    const key = pageCacheKey(page, filter);
    if (pageInFlight.has(key)) return;
    pageInFlight.add(key);
    updatePage(key, { status: "loading" });
    const token = generation;
    options.spawn(async () => {
      try {
        const data = await fetchPage(page, filter, now());
        if (token === generation) updatePage(key, { status: "ready", data });
      } catch (error) {
        if (token === generation) updatePage(key, { status: "error", error: errorMessage(error) });
      } finally {
        pageInFlight.delete(key);
        if (token === generation) options.onChange();
      }
    });
  }

  function startShell(mode: "initial" | "retry" | "refresh"): void {
    if (shellInFlight) return;
    shellInFlight = true;
    if (mode === "refresh") generation += 1;
    const token = generation;

    if (mode === "initial") {
      commit({ ...state, shell: { ...state.shell, status: "loading", error: undefined } });
    } else if (mode === "retry") {
      commit({ ...state, shell: { ...withoutRefreshing(state.shell), status: "loading", error: undefined } });
      options.onChange();
    } else {
      const key = pageCacheKey(state.page, state.filter);
      const prev = state.pages[key];
      const current: PageState =
        prev && prev.status === "ready"
          ? { ...prev, refreshing: true }
          : { status: "loading", data: prev?.data };
      commit({
        ...state,
        shell: { ...state.shell, status: "ready", refreshing: true, error: undefined },
        pages: { [key]: current },
      });
      options.onChange();
    }

    options.spawn(async () => {
      let continueLoad = false;
      try {
        await rpc<{ sessions?: number }>("sync", {});
        const targetPage = state.page;
        const targetFilter = state.filter;
        const targetKey = pageCacheKey(targetPage, targetFilter);
        const pagePromise = fetchPage(targetPage, targetFilter, now())
          .then((data) => ({ ok: true as const, data }))
          .catch((error) => ({ ok: false as const, error: errorMessage(error) }));
        const [workspacesRaw, capabilitiesRaw] = await Promise.all([
          rpc<WorkspaceInfo[]>("getWorkspaces", {}),
          rpc<unknown>("getCapabilities", {}).catch(() => undefined),
          pagePromise,
        ]);
        const pageOutcome = await pagePromise;
        const workspaces = Array.isArray(workspacesRaw) ? workspacesRaw : [];
        const capabilities = normalizeCapabilities(capabilitiesRaw) ?? state.shell.capabilities;

        if (generation !== token) {
          // The filter or a refresh changed while loading; keep the fresh shell metadata and let
          // ensureLoaded fetch the report for the new key.
          commit({
            ...state,
            shell: { ...withoutRefreshing(state.shell), status: "ready", workspaces, capabilities, error: undefined },
          });
          continueLoad = true;
        } else {
          const nextPages: Record<string, PageState> = {
            ...state.pages,
            [targetKey]: pageOutcome.ok
              ? { status: "ready", data: pageOutcome.data }
              : { status: "error", error: pageOutcome.error },
          };
          commit({
            ...state,
            shell: { ...withoutRefreshing(state.shell), status: "ready", workspaces, capabilities, error: undefined },
            pages: nextPages,
          });
          const currentKey = pageCacheKey(state.page, state.filter);
          const current = nextPages[currentKey];
          if (!current || current.status === "idle") continueLoad = true;
        }
      } catch (error) {
        commit({
          ...state,
          shell: { ...withoutRefreshing(state.shell), status: "error", error: errorMessage(error) },
        });
      } finally {
        shellInFlight = false;
        options.onChange();
        if (continueLoad) ensureLoaded();
      }
    });
  }

  function ensureLoaded(force = false): void {
    if (!options.isLocal()) return;
    if (shellInFlight) return;
    const currentKey = pageCacheKey(state.page, state.filter);
    const pageStatus = state.pages[currentKey]?.status ?? "idle";

    if (force) {
      if (state.shell.status === "idle") {
        startShell("initial");
        return;
      }
      if (state.shell.status === "error") {
        startShell("retry");
        return;
      }
      if (state.shell.status === "ready") {
        if (pageStatus === "loading" || pageInFlight.has(currentKey)) return;
        startShell("refresh");
      }
      return;
    }

    if (state.shell.status === "idle") {
      startShell("initial");
      return;
    }
    if (state.shell.status === "ready" && pageStatus === "idle") {
      startPage(state.page, state.filter);
    }
  }

  function publishFilterChange(nextFilter: FilterState): void {
    if (
      nextFilter.range === state.filter.range &&
      (nextFilter.workspaceId ?? "") === (state.filter.workspaceId ?? "")
    ) {
      return;
    }
    const clean: FilterState = { range: nextFilter.range };
    if (nextFilter.workspaceId) clean.workspaceId = nextFilter.workspaceId;
    generation += 1;
    commit({ ...state, filter: clean, pages: {} });
    options.onChange();
    ensureLoaded();
  }

  function setPage(page: PageId): void {
    if (state.page === page) return;
    commit({ ...state, page });
    options.onChange();
    ensureLoaded();
  }

  function setRange(range: RangeKey): void {
    publishFilterChange({ ...state.filter, range });
  }

  function setWorkspace(workspaceId: string | undefined): void {
    publishFilterChange({ ...state.filter, workspaceId });
  }

  function invalidatePage(page: PageId): void {
    const prefix = `${page}|`;
    const nextPages: Record<string, PageState> = {};
    for (const [key, value] of Object.entries(state.pages)) {
      if (!key.startsWith(prefix)) nextPages[key] = value;
    }
    commit({ ...state, pages: nextPages });
    options.onChange();
    ensureLoaded();
  }

  function refresh(): void {
    ensureLoaded(true);
  }

  return {
    state: () => state,
    revision: () => revision,
    ensureLoaded,
    setPage,
    setRange,
    setWorkspace,
    invalidatePage,
    refresh,
  };
}
