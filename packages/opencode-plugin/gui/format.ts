import type { FilterState, RangeKey, WireFilter } from "./app-model";

export type ToneToken = "status-success" | "status-warning" | "status-danger" | "status-info";

export const RANGE_DAYS: Record<RangeKey, number> = { "7d": 7, "30d": 30, "90d": 90, all: 0 };

export const RANGE_LABELS: Record<RangeKey, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export const PRACTICE_GROUP_LABELS: Record<string, string> = {
  "prompt-quality": "Prompt Quality",
  "session-hygiene": "Session Hygiene",
  "code-review": "Code Review",
  "tool-mastery": "Tool Mastery",
  "context-management": "Context Management",
};

export function neutralizeProviderText(text: string): string {
  return text.replace(/github\s+copilot/gi, "AI assistant").replace(/copilot/gi, "AI assistant");
}

export function practiceGroupLabel(group: string | undefined): string {
  if (!group) return "Other";
  return PRACTICE_GROUP_LABELS[group] ?? group;
}

export function asFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function formatNum(value: number | null | undefined): string {
  const n = asFiniteNumber(value, 0);
  if (n < 0) return String(Math.round(n));
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const fixed = abs >= 100 || digits === 0 ? Math.round(value) : Number(value.toFixed(digits));
  return `${fixed}%`;
}

/** Compact percent text used for ratios: whole numbers at >=10% or 0, one decimal below 10%. */
export function pctText(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs === 0 || abs >= 10) return `${Math.round(value)}%`;
  return `${Number(value.toFixed(1))}%`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1_000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`;
  if (ms < 3_600_000) return `${(ms / 60_000).toFixed(1)} min`;
  return `${(ms / 3_600_000).toFixed(1)} h`;
}

export function formatHours(hours: number | null | undefined): string {
  const n = asFiniteNumber(hours, 0);
  return `${n.toFixed(1)}h`;
}

export function truncate(text: string | undefined, max: number): string {
  const value = text ?? "";
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function localDateString(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatDate(ms: number | null | undefined): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "—";
  return localDateString(ms);
}

export function rangeFromDate(range: RangeKey, nowMs: number): string | undefined {
  const days = RANGE_DAYS[range];
  if (!days) return undefined;
  return localDateString(nowMs - (days - 1) * 86_400_000);
}

/** Wire filter for methods that take a flat `filter` object (testRule, evaluateExpression, getDataExplorer). */
export function buildWireFilter(filter: FilterState, nowMs: number): WireFilter {
  const out: WireFilter = {};
  const fromDate = rangeFromDate(filter.range, nowMs);
  if (fromDate) out.fromDate = fromDate;
  const workspaceId = filter.workspaceId?.trim();
  if (workspaceId) out.workspaceId = workspaceId;
  return out;
}

/** Input envelope for methods that take `{ filter }`. */
export function filteredInput(filter: FilterState, nowMs: number): { filter: WireFilter } {
  return { filter: buildWireFilter(filter, nowMs) };
}

export function workspaceLabel(workspaces: { id: string; name: string }[], workspaceId: string | undefined): string {
  if (!workspaceId) return "All workspaces";
  return workspaces.find((w) => w.id === workspaceId)?.name ?? workspaceId;
}

export function filterSummary(
  filter: FilterState,
  workspaces: { id: string; name: string }[],
  nowMs: number,
): string {
  const parts = [RANGE_LABELS[filter.range], workspaceLabel(workspaces, filter.workspaceId)];
  const wire = buildWireFilter(filter, nowMs);
  if (wire.fromDate) parts.push(`from ${wire.fromDate}`);
  return parts.join(" · ");
}

export function scoreLabel(score: number | undefined): string {
  const s = asFiniteNumber(score, 0);
  if (s >= 80) return "Excellent";
  if (s >= 60) return "Good";
  if (s >= 40) return "Needs Work";
  return "Critical";
}

export function scoreTone(score: number | undefined): ToneToken {
  const s = asFiniteNumber(score, 0);
  if (s >= 80) return "status-success";
  if (s >= 60) return "status-warning";
  if (s >= 40) return "status-warning";
  return "status-danger";
}

export function trendLabel(pct: number | undefined, name: string): string {
  const n = asFiniteNumber(pct, 0);
  const rounded = Math.round(n);
  if (rounded === 0) return `${name} 0%`;
  if (rounded > 0) return `+${rounded}% ${name}`;
  return `${rounded}% ${name}`;
}

const LANGUAGE_ALIASES: Record<string, string> = {
  py: "python",
  python3: "python",
  pyw: "python",
  pyi: "python",
  pyx: "python",
  ts: "typescript",
  tsx: "typescript",
  js: "javascript",
  jsx: "javascript",
  rb: "ruby",
  rs: "rust",
  cs: "csharp",
  cpp: "cpp",
  cxx: "cpp",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  yml: "yaml",
  golang: "go",
  kt: "kotlin",
};

/** Deduplicate language aliases keeping the first-seen label casing, limited to `max`. */
export function dedupeLanguages(labels: string[] | undefined, max = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of labels ?? []) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower === "unknown" || lower === "text" || lower === "plaintext" || lower === "other") continue;
    const canonical = LANGUAGE_ALIASES[lower] ?? lower;
    if (seen.has(canonical)) continue;
    seen.add(canonical);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

export const LINUX_KERNEL_LOC = 27_800_000;

export function linuxKernels(aiLoc: number | undefined): string {
  const kernels = asFiniteNumber(aiLoc, 0) / LINUX_KERNEL_LOC;
  return `${kernels.toFixed(2)}x`;
}

export function buildShareSummary(input: {
  aiLoc?: number;
  sessions?: number;
  requests?: number;
  maxStreak?: number;
  flowScore?: number;
  topLanguages?: string[];
}): string {
  const lines = [
    "AI Engineer Coach — Agentic Engineering Stats",
    `AI Lines of Code: ${formatNum(input.aiLoc)}`,
    `Sessions: ${formatNum(input.sessions)}`,
    `Requests: ${formatNum(input.requests)}`,
    `Longest streak: ${asFiniteNumber(input.maxStreak, 0)}d`,
    `Flow score: ${Math.round(asFiniteNumber(input.flowScore, 0))}`,
    `Top languages: ${(input.topLanguages ?? []).join(", ") || "—"}`,
  ];
  return lines.join("\n");
}

export function sum(values: number[] | undefined): number {
  return (values ?? []).reduce((acc, v) => acc + (typeof v === "number" && Number.isFinite(v) ? v : 0), 0);
}

export function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}
