import type { SidecarClient } from "./sidecar-client";

export const SYNC_TIMEOUT_MS = 300_000;

export type ProgressParams = {
  phase: number;
  pct: number;
  detail: string;
};

export interface InitializeResult {
  protocolVersion: number;
  sidecarVersion: string;
}

export interface SyncResult {
  sessions: number;
}

export interface StatsResult {
  totalSessions: number;
  totalWorkspaces: number;
  totalRequests: number;
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  recent?: boolean;
  harnesses?: string[];
}

function isProgress(value: unknown): value is ProgressParams {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.phase === "number" &&
    typeof v.pct === "number" &&
    typeof v.detail === "string"
  );
}

export function createHandlers(
  client: SidecarClient,
  emitProgress?: (p: ProgressParams) => void,
) {
  client.onNotification((method, params) => {
    if (method === "progress" && emitProgress && isProgress(params)) {
      emitProgress(params);
    }
  });

  return {
    initialize: () => client.request<InitializeResult>("initialize", {}),
    sync: () => client.request<SyncResult>("sync", {}, SYNC_TIMEOUT_MS),
    getStats: () => client.request<StatsResult>("getStats", {}),
    getWorkspaces: () => client.request<WorkspaceInfo[]>("getWorkspaces", {}),
    getHarnesses: () => client.request<string[]>("getHarnesses", {}),
  };
}
