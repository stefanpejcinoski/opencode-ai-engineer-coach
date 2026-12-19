import type { HostCapabilities, WorkspaceInfo } from "./data-types";

export type RangeKey = "7d" | "30d" | "90d" | "all";

export type PageId =
  | "dashboard"
  | "timeline"
  | "moments"
  | "output"
  | "patterns"
  | "curiosity"
  | "anti-patterns"
  | "rules"
  | "playground"
  | "explorer"
  | "skills"
  | "context-health"
  | "level-up";

export interface FilterState {
  range: RangeKey;
  workspaceId?: string;
  harness?: string;
}

/** Flat wire filter: undefined/empty values are never sent. */
export interface WireFilter {
  fromDate?: string;
  toDate?: string;
  workspaceId?: string;
  harness?: string;
}

export interface ShellState {
  status: "idle" | "loading" | "ready" | "error";
  workspaces: WorkspaceInfo[];
  harnesses: string[];
  capabilities?: HostCapabilities;
  error?: string;
  refreshing?: boolean;
}

export type PageStatus = "idle" | "loading" | "ready" | "error";

export interface PageState {
  status: PageStatus;
  data?: unknown;
  error?: string;
  refreshing?: boolean;
}

export interface CoachState {
  shell: ShellState;
  page: PageId;
  filter: FilterState;
  /** Page reports cached by `page|range|workspace|harness`. */
  pages: Record<string, PageState>;
}

export interface PageDescriptor {
  id: PageId;
  label: string;
  group: "Observe" | "Measure" | "Improve" | "Lab";
  icon: string;
}

export const PAGE_DESCRIPTORS: PageDescriptor[] = [
  { id: "dashboard", label: "Dashboard", group: "Observe", icon: "window-analytics" },
  { id: "timeline", label: "Timeline", group: "Observe", icon: "clock" },
  { id: "moments", label: "Coding Moments", group: "Observe", icon: "photo" },
  { id: "output", label: "Output", group: "Measure", icon: "code" },
  { id: "patterns", label: "Patterns", group: "Measure", icon: "grid-plus" },
  { id: "curiosity", label: "Curiosity", group: "Measure", icon: "help" },
  { id: "anti-patterns", label: "Anti-Patterns", group: "Improve", icon: "warning" },
  { id: "rules", label: "Rules", group: "Improve", icon: "review" },
  { id: "playground", label: "Rule Playground", group: "Improve", icon: "flask" },
  { id: "explorer", label: "Data Explorer", group: "Improve", icon: "selector" },
  { id: "skills", label: "Skill Finder", group: "Improve", icon: "post-skill" },
  { id: "context-health", label: "Context Health", group: "Improve", icon: "shield" },
  { id: "level-up", label: "Level Up", group: "Lab", icon: "graduation-cap" },
];

const PAGE_IDS = new Set<string>(PAGE_DESCRIPTORS.map((p) => p.id));

export function isCoachPage(value: string | null | undefined): value is PageId {
  return typeof value === "string" && PAGE_IDS.has(value);
}

export function normalizeRange(value: unknown): RangeKey {
  return value === "7d" || value === "30d" || value === "90d" || value === "all" ? value : "30d";
}

export function initialCoachState(): CoachState {
  return {
    shell: { status: "idle", workspaces: [], harnesses: [] },
    page: "dashboard",
    filter: { range: "30d" },
    pages: {},
  };
}

export function filterKey(filter: FilterState): string {
  return `${filter.range}|${filter.workspaceId ?? ""}|${filter.harness ?? ""}`;
}

export function pageCacheKey(page: PageId, filter: FilterState): string {
  return `${page}|${filterKey(filter)}`;
}

export function currentPageState(state: CoachState): PageState {
  return state.pages[pageCacheKey(state.page, state.filter)] ?? { status: "idle" };
}

export function currentPageData<T>(state: CoachState): T | undefined {
  const page = currentPageState(state);
  return page.status === "ready" ? (page.data as T) : undefined;
}

export function coachBusy(state: CoachState): boolean {
  const page = currentPageState(state);
  return (
    state.shell.status === "loading" ||
    state.shell.refreshing === true ||
    page.status === "loading" ||
    page.refreshing === true
  );
}

export function llmAvailable(state: CoachState): boolean {
  // Match the host fallback: a failed capability probe keeps LLM features available.
  return state.shell.capabilities?.llm !== false;
}

export function filteredWorkspaces(workspaces: WorkspaceInfo[], harness: string | undefined): WorkspaceInfo[] {
  if (!harness) return workspaces;
  return workspaces.filter((w) => !w.harnesses || w.harnesses.length === 0 || w.harnesses.includes(harness));
}
