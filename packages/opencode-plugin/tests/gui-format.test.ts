import { describe, expect, it } from "vitest";
import {
  LINUX_KERNEL_LOC,
  buildShareSummary,
  buildWireFilter,
  dedupeLanguages,
  filterSummary,
  filteredInput,
  formatDuration,
  formatNum,
  formatPct,
  linuxKernels,
  localDateString,
  neutralizeProviderText,
  pctText,
  practiceGroupLabel,
  rangeFromDate,
  scoreLabel,
  scoreTone,
  trendLabel,
  truncate,
  workspaceLabel,
} from "../gui/format";
import { currentPageState, pageCacheKey, coachBusy, initialCoachState } from "../gui/app-model";

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0); // 2026-12-19

describe("formatNum", () => {
  it("abbreviates thousands and millions and rounds small numbers", () => {
    expect(formatNum(0)).toBe("0");
    expect(formatNum(999)).toBe("999");
    expect(formatNum(1000)).toBe("1.0K");
    expect(formatNum(12500)).toBe("12.5K");
    expect(formatNum(27_800_000)).toBe("27.8M");
    expect(formatNum(-1500)).toBe("-1500");
    expect(formatNum(undefined)).toBe("0");
  });
});

describe("percent and trend formatting", () => {
  it("formats percentages and compact percent text", () => {
    expect(formatPct(50)).toBe("50%");
    expect(formatPct(33.333)).toBe("33.3%");
    expect(formatPct(null)).toBe("—");
    expect(pctText(0)).toBe("0%");
    expect(pctText(45.6)).toBe("46%");
    expect(pctText(4.56)).toBe("4.6%");
    expect(pctText(undefined)).toBe("—");
  });

  it("labels trends with sign", () => {
    expect(trendLabel(0, "WoW")).toBe("WoW 0%");
    expect(trendLabel(4.2, "WoW")).toBe("+4% WoW");
    expect(trendLabel(-2.8, "MoM")).toBe("-3% MoM");
  });

  it("maps scores to labels and tones", () => {
    expect(scoreLabel(85)).toBe("Excellent");
    expect(scoreLabel(65)).toBe("Good");
    expect(scoreLabel(45)).toBe("Needs Work");
    expect(scoreLabel(10)).toBe("Critical");
    expect(scoreTone(85)).toBe("status-success");
    expect(scoreTone(66)).toBe("status-warning");
    expect(scoreTone(20)).toBe("status-danger");
    expect(practiceGroupLabel("prompt-quality")).toBe("Prompt Quality");
    expect(practiceGroupLabel("custom")).toBe("custom");
  });

  it("neutralizes provider-branded wording in displayed text", () => {
    expect(neutralizeProviderText("Use GitHub Copilot or Copilot Studio")).toBe(
      "Use AI assistant or AI assistant Studio",
    );
    expect(neutralizeProviderText("Edit .github/copilot-instructions.md")).not.toMatch(/copilot/i);
  });
});

describe("duration and language helpers", () => {
  it("formats durations across units", () => {
    expect(formatDuration(500)).toBe("500 ms");
    expect(formatDuration(1500)).toBe("1.5 s");
    expect(formatDuration(90_000)).toBe("1.5 min");
    expect(formatDuration(3_600_000)).toBe("1.0 h");
    expect(formatDuration(-1)).toBe("—");
  });

  it("dedupes language aliases, drops noise, and limits results", () => {
    expect(dedupeLanguages(["ts", "TypeScript", "unknown", "py", "python", "js", "rs"], 4)).toEqual([
      "ts",
      "py",
      "js",
      "rs",
    ]);
    expect(dedupeLanguages(undefined)).toEqual([]);
  });

  it("truncates long text", () => {
    expect(truncate("hello world", 8)).toBe("hello w…");
    expect(truncate("short", 10)).toBe("short");
  });

  it("computes Linux kernel multiples and share text", () => {
    expect(linuxKernels(LINUX_KERNEL_LOC)).toBe("1.00x");
    expect(linuxKernels(13_900_000)).toBe("0.50x");
    const text = buildShareSummary({
      aiLoc: 27_800_000,
      sessions: 1000,
      requests: 10_000,
      maxStreak: 12,
      flowScore: 61.4,
      topLanguages: ["TypeScript", "Python"],
    });
    expect(text).toContain("AI Lines of Code: 27.8M");
    expect(text).toContain("Longest streak: 12d");
    expect(text).toContain("Flow score: 61");
    expect(text).toContain("Top languages: TypeScript, Python");
  });
});

describe("filter helpers", () => {
  it("omits empty values and computes fromDate for ranges", () => {
    expect(buildWireFilter({ range: "all" }, NOW)).toEqual({});
    const filter = buildWireFilter({ range: "7d", workspaceId: "" }, NOW);
    expect(filter).toEqual({ fromDate: rangeFromDate("7d", NOW) });
    expect(rangeFromDate("7d", NOW)).toBe(localDateString(NOW - 6 * 86_400_000));
    expect(filteredInput({ range: "30d", workspaceId: "ws-1" }, NOW)).toEqual({
      filter: { fromDate: rangeFromDate("30d", NOW), workspaceId: "ws-1" },
    });
  });

  it("summarizes the active filter with workspace names", () => {
    const workspaces = [{ id: "ws-1", name: "Coach" }];
    expect(workspaceLabel(workspaces, undefined)).toBe("All workspaces");
    expect(workspaceLabel(workspaces, "ws-1")).toBe("Coach");
    expect(workspaceLabel(workspaces, "missing")).toBe("missing");
    const summary = filterSummary({ range: "30d", workspaceId: "ws-1" }, workspaces, NOW);
    expect(summary).toContain("Last 30 days · Coach");
    expect(summary).not.toContain("Harness");
    expect(summary).toContain("from ");
  });
});

describe("app-model state helpers", () => {
  it("keys page cache by page+filter and reports busy/current states", () => {
    const state = initialCoachState();
    expect(pageCacheKey("dashboard", { range: "30d" })).toBe("dashboard|30d|");
    expect(currentPageState(state)).toEqual({ status: "idle" });
    expect(coachBusy(state)).toBe(false);

    const loading = {
      ...state,
      shell: { ...state.shell, status: "ready" as const, refreshing: true },
    };
    expect(coachBusy(loading)).toBe(true);
    const key = pageCacheKey("dashboard", { range: "30d" });
    const pageLoading = {
      ...state,
      shell: { ...state.shell, status: "ready" as const },
      pages: { [key]: { status: "loading" as const } },
    };
    expect(currentPageState(pageLoading).status).toBe("loading");
    expect(coachBusy(pageLoading)).toBe(true);
    const pageReady = {
      ...pageLoading,
      pages: { [key]: { status: "ready" as const, data: { ok: true } } },
    };
    expect(currentPageState(pageReady)).toEqual({ status: "ready", data: { ok: true } });
    expect(coachBusy(pageReady)).toBe(false);
  });
});
