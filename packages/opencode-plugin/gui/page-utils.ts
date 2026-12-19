import type { ToneToken } from "./format";

export function asData<T>(value: unknown): Partial<T> {
  return (typeof value === "object" && value !== null ? value : {}) as Partial<T>;
}

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function toneForSeverity(severity: string | undefined): ToneToken {
  if (severity === "high" || severity === "critical") return "status-danger";
  if (severity === "medium" || severity === "warning") return "status-warning";
  if (severity === "low" || severity === "good" || severity === "success") return "status-success";
  return "status-info";
}
