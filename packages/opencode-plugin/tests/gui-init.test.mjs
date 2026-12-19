import { describe, expect, it, vi } from "vitest";

vi.mock("@opencode/plugin", () => ({
  default: { defineWindow: (setup) => setup },
}));

vi.mock("@opencode/ui", () => {
  const ui = new Proxy(
    {},
    { get: (_target, key) => (...args) => ({ type: String(key), args }) },
  );
  return { default: ui };
});

const { default: setupWindow } = await import("../gui/init.ts");

function makeEditor(initial = "") {
  let text = initial;
  let version = 0;
  const listeners = [];
  const editor = {
    Text: () => text,
    SetText: (value) => {
      text = value;
      version += 1;
      listeners.forEach((listener) => listener(value));
    },
    Version: () => version,
    Focus: () => {},
    Blur: () => {},
    SelectAll: () => {},
    Focused: () => false,
    Selection: () => ({ start: 0, stop: 0 }),
    SetSelection: () => {},
    SelectionUtf16: () => ({ start: 0, stop: 0 }),
    SetSelectionUtf16: () => true,
    Insert: (value) => editor.SetText(text + value),
    Undo: () => {},
    Redo: () => {},
    Changed: {
      Connect: (listener) => {
        listeners.push(listener);
        return { Connected: true, Disconnect() {} };
      },
      Once: () => ({ Connected: true, Disconnect() {} }),
      Wait: () => Promise.resolve(),
    },
    Submitted: {
      Connect: () => ({ Connected: true, Disconnect() {} }),
      Once: () => ({ Connected: true, Disconnect() {} }),
      Wait: () => Promise.resolve(),
    },
    FocusChanged: {
      Connect: () => ({ Connected: true, Disconnect() {} }),
      Once: () => ({ Connected: true, Disconnect() {} }),
      Wait: () => Promise.resolve(),
    },
    KeyPressed: {
      Connect: () => ({ Connected: true, Disconnect() {} }),
      Once: () => ({ Connected: true, Disconnect() {} }),
      Wait: () => Promise.resolve(),
    },
  };
  return editor;
}

const defaultResponses = {
  sync: { ok: true, json: { output: { sessions: 1 } } },
  getWorkspaces: {
    ok: true,
    json: {
      output: [
        { id: "repo", name: "repo", recent: true, harnesses: ["OpenCode"] },
        { id: "other", name: "Other Project", harnesses: ["OpenCode"] },
      ],
    },
  },
  getHarnesses: { ok: true, json: { output: ["OpenCode"] } },
  getCapabilities: { ok: true, json: { output: { host: "desktop", llm: false } } },
  getDashboardData: {
    ok: true,
    json: {
      output: {
        stats: { totalSessions: 1, totalWorkspaces: 1, totalRequests: 2 },
        antiPatterns: {
          patterns: [
            { id: "lazy", name: "Lazy Prompting", severity: "medium", group: "prompt-quality", occurrences: 2 },
          ],
          totalOccurrences: 2,
          groupScores: [
            { group: "prompt-quality", score: 86, wowPct: 4, momPct: -2, patternCount: 1, failedRules: [] },
          ],
        },
        dailyActivity: { labels: ["2026-12-18"], values: [2], loc: [40], sessions: [1] },
        harnessBreakdown: { labels: ["OpenCode"], sessions: [1], requests: [2] },
        workspaceBreakdown: { labels: ["repo"], values: [2] },
        workflows: {
          clusters: [{ id: "wf-1", label: "run tests for changed files", occurrences: 3, sessions: 1, examples: ["run tests"] }],
          totalRepetitions: 3,
          estimatedTimeSavedMins: 6,
        },
      },
    },
  },
  getTimelineData: {
    ok: true,
    json: {
      output: {
        sessions: [
          {
            id: "s1",
            name: "Session one",
            repo: "repo",
            harness: "OpenCode",
            model: "gpt-5",
            parent: -1,
            turns: [{ t: 1766000000000, d: 60000, k: "you", tok: 120 }],
          },
        ],
      },
    },
  },
  getImageGallery: {
    ok: true,
    json: {
      output: {
        moments: [],
        stories: [],
        journeys: [],
        qualityFlags: [],
        summary: { totalImages: 0, totalMoments: 0, totalSessions: 0 },
      },
    },
  },
  getOutputData: {
    ok: true,
    json: {
      output: {
        codeProduction: {
          summary: { totalAiLoc: 120, totalNetAiLoc: 110, totalUserLoc: 0, totalRemovedAiLoc: 10 },
          byLanguage: { labels: ["TypeScript"], aiLoc: [120], userLoc: [0] },
        },
        consumption: {},
      },
    },
  },
  getPatternsData: { ok: true, json: { output: {} } },
  getCuriosity: { ok: true, json: { output: {} } },
  getAntiPatterns: {
    ok: true,
    json: {
      output: {
        patterns: [
          {
            id: "lazy",
            name: "Lazy Prompting",
            severity: "medium",
            group: "prompt-quality",
            occurrences: 2,
            description: "Short prompts",
            suggestion: "Add constraints",
            examples: ["fix it"],
          },
        ],
        totalOccurrences: 2,
        groupScores: [{ group: "prompt-quality", score: 86, wowPct: 4, momPct: -2 }],
        failedRules: [],
      },
    },
  },
  getRules: {
    ok: true,
    json: {
      output: [
        {
          id: "lazy-prompting",
          name: "Lazy Prompting",
          group: "prompt-quality",
          severity: "medium",
          scope: "requests",
          source: "built-in",
          description: "Detects lazy prompts",
        },
      ],
    },
  },
  getFieldSchema: { ok: true, json: { output: { fields: [{ name: "messageLength", type: "number", scope: "request" }] } } },
  getFunctionCatalog: { ok: true, json: { output: { functions: [{ name: "len", signature: "len(x)", category: "utility" }] } } },
  getMetricList: { ok: true, json: { output: { metrics: [{ id: "cancel_rate", name: "Cancellation Rate", scope: "requests" }] } } },
  getDataExplorerFields: {
    ok: true,
    json: {
      output: {
        fields: [{ name: "messageLength", type: "number", scope: "request", description: "User message length", fillRate: 100 }],
        requestCount: 2,
        sessionCount: 1,
      },
    },
  },
  getWorkflowOptimization: {
    ok: true,
    json: {
      output: {
        clusters: [
          {
            id: "wf-1",
            label: "run tests for changed files",
            occurrences: 3,
            sessions: 1,
            examples: ["run tests"],
            skillDraft: "# Run tests\n",
          },
        ],
        totalRepetitions: 3,
        estimatedTimeSavedMins: 6,
      },
    },
  },
  getContextHealth: {
    ok: true,
    json: {
      output: {
        configHealth: { overallScore: 50, workspaces: [], agenticReadiness: { score: 50, signals: [] } },
        contextManagement: { overallScore: 60, workspaces: [] },
        promptCache: { harnesses: [] },
        tokenTypes: { sources: [], harnesses: [] },
      },
    },
  },
  getLevelUpData: {
    ok: true,
    json: {
      output: {
        stats: { totalSessions: 1, totalWorkspaces: 1, totalRequests: 2 },
        codeProduction: { summary: { totalAiLoc: 100 }, byLanguage: { labels: ["TypeScript"] } },
        workLifeBalance: { maxStreak: 3 },
        flowState: { overallFlowScore: 60, suggestions: ["Take breaks."] },
        dailyActivity: { labels: ["2026-12-18"], values: [2] },
        workflowOptimization: { clusters: [], totalRepetitions: 0 },
        antiPatterns: { patterns: [] },
        workTypes: { feature: 2, test: 1 },
      },
    },
  },
};

function makeHarness(options = {}) {
  const registrations = { panels: [], windows: [], titlebarItems: [], commands: [] };
  const rpcCalls = [];
  const rpcLog = [];
  const panelToggle = vi.fn();
  const windowOpen = vi.fn();
  const signalFire = vi.fn();
  const spawned = [];
  const editors = [];
  const copyText = vi.fn();
  let local = true;
  let routed = null;
  const responses = { ...defaultResponses, ...(options.responses ?? {}) };
  const editorOverrides = options.editorInitial ?? {};
  const ctx = {
    GetService(name) {
      switch (name) {
        case "Server":
          return {
            IsLocal: () => local,
            RpcAsync: vi.fn(async (_rpcId, method, input) => {
              rpcCalls.push(method);
              rpcLog.push({ method, input });
              return typeof responses[method] === "function"
                ? responses[method](input)
                : responses[method] ?? { ok: false, error: `unexpected ${method}` };
            }),
          };
        case "Layout":
          return { TogglePanel: panelToggle };
        case "Windows":
          return { Open: windowOpen };
        case "Sessions":
          return { Routed: () => routed };
        case "System":
          return { CopyText: copyText };
        default:
          throw new Error(`unknown service ${name}`);
      }
    },
    CreateSignal: () => ({ Fire: signalFire }),
    CreateEditor: (initial) => {
      const editor = makeEditor(initial);
      editors.push(editor);
      return editor;
    },
    AddPanel: (spec) => registrations.panels.push(spec),
    AddWindow: (spec) => registrations.windows.push(spec),
    AddTitlebarItem: (spec) => registrations.titlebarItems.push(spec),
    AddCommand: (spec) => registrations.commands.push(spec),
  };
  globalThis.task = {
    spawn: (run) => {
      spawned.push(run);
    },
  };
  setupWindow(ctx);
  return {
    registrations,
    rpcCalls,
    rpcLog,
    panelToggle,
    windowOpen,
    signalFire,
    spawned,
    editors,
    copyText,
    setLocal: (value) => {
      local = value;
    },
    setRouted: (value) => {
      routed = value;
    },
  };
}

const view = { Memo: (_key, _version, build) => build() };

function findNode(node, predicate) {
  if (node === null || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findNode(item, predicate);
      if (found) return found;
    }
    return null;
  }
  if (predicate(node)) return node;
  if (node.args) return findNode(node.args, predicate);
  return null;
}

function findButton(tree, text) {
  return findNode(tree, (node) => node.type === "button" && node.args?.[0]?.text === text);
}

function findSelect(tree, key) {
  return findNode(tree, (node) => node.type === "select" && node.args?.[0]?.key === key);
}

function json(tree) {
  return JSON.stringify(tree);
}

describe("GUI plugin wiring", () => {
  it("registers the panel, window, titlebar item, and commands with expected ids", () => {
    const h = makeHarness();
    expect(h.registrations.panels.map((p) => p.id)).toEqual(["dashboard"]);
    expect(h.registrations.windows.map((w) => w.id)).toEqual(["dashboard-window"]);
    expect(h.registrations.commands.map((c) => c.id).sort()).toEqual(["open", "open-window"]);
    const open = h.registrations.commands.find((c) => c.id === "open");
    expect(open.slash).toEqual({ name: "coach" });
    expect(open.title).toBe("AI Engineer Coach: Open dashboard");

    const titlebar = h.registrations.titlebarItems[0];
    expect(titlebar.alwaysInTitlebar).toBe(true);
    expect(titlebar.show()).toMatchObject({ label: "Coach", busy: false });

    h.setRouted(null);
    titlebar.run();
    expect(h.windowOpen).toHaveBeenCalledWith("dashboard-window");

    h.setRouted({ id: "session-1" });
    open.run();
    expect(h.panelToggle).toHaveBeenCalledWith("dashboard");

    h.registrations.commands.find((c) => c.id === "open-window").run();
    expect(h.windowOpen).toHaveBeenCalledTimes(2);
  });

  it("renders the remote notice with no RPC calls or spawned work", () => {
    const h = makeHarness();
    h.setLocal(false);
    const tree = h.registrations.panels[0].render(view, {});
    expect(h.rpcCalls).toEqual([]);
    expect(h.spawned).toEqual([]);
    expect(json(tree)).toContain("AI Engineer Coach analyzes local OpenCode data only.");
    expect(h.registrations.titlebarItems[0].show().busy).toBe(false);
  });

  it("loads local data once on render, refreshes on forced sync, and shows busy feedback", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    const loadingTree = panel.render(view, {});
    expect(h.spawned).toHaveLength(1);
    expect(json(loadingTree)).toContain("Loading dashboard");
    await h.spawned.shift()();
    expect(h.rpcCalls.slice().sort()).toEqual([
      "getCapabilities",
      "getDashboardData",
      "getHarnesses",
      "getWorkspaces",
      "sync",
    ]);
    expect(h.rpcLog[0].method).toBe("sync");
    expect(h.signalFire).toHaveBeenCalled();

    const readyTree = panel.render(view, {});
    expect(h.spawned).toHaveLength(0);
    expect(json(readyTree)).toContain("AI Engineer Coach");
    expect(json(readyTree)).toContain("Dashboard");
    expect(json(readyTree)).toContain("Lazy Prompting");
    // getCapabilities reported llm:false; LLM-dependent pages still render their local data.
    const syncButton = findButton(readyTree, "Sync");
    expect(syncButton).not.toBeNull();
    syncButton.args[0].onPress();
    expect(h.spawned).toHaveLength(1);
    expect(h.signalFire).toHaveBeenCalled();

    const busyTree = panel.render(view, {});
    const busySyncButton = findButton(busyTree, "Sync");
    expect(busySyncButton.args[0]).toMatchObject({ disabled: true, loading: true });
    expect(h.registrations.titlebarItems[0].show().busy).toBe(true);

    await h.spawned.shift()();
    expect(h.rpcCalls).toHaveLength(10);
    const afterTree = panel.render(view, {});
    expect(findButton(afterTree, "Sync").args[0]).toMatchObject({ disabled: false, loading: false });
  });

  it("navigates pages, caches per page, and reloads with the current filter", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await h.spawned.shift()();

    const dashboardTree = panel.render(view, {});
    const timelineButton = findButton(dashboardTree, "Timeline");
    expect(timelineButton).not.toBeNull();
    timelineButton.args[0].onPress();
    expect(h.spawned).toHaveLength(1);
    await h.spawned.shift()();
    expect(h.rpcCalls).toContain("getTimelineData");
    const timelineTree = panel.render(view, {});
    expect(json(timelineTree)).toContain("Sessions, families, turns and agent time");
    expect(json(timelineTree)).toContain("Session one");

    // Switching back uses the cached dashboard page.
    const back = findButton(timelineTree, "Dashboard");
    back.args[0].onPress();
    expect(h.spawned).toHaveLength(0);
    const backTree = panel.render(view, {});
    expect(json(backTree)).toContain("Practice Scores");

    // Changing the workspace filter clears cache and reloads the current page with the new filter.
    const workspaceSelect = findSelect(backTree, "filter-workspace");
    expect(workspaceSelect).not.toBeNull();
    workspaceSelect.args[0].onChange({ value: "repo" });
    expect(h.spawned).toHaveLength(1);
    await h.spawned.shift()();
    const dashboardCalls = h.rpcLog.filter((call) => call.method === "getDashboardData");
    expect(dashboardCalls).toHaveLength(2);
    expect(dashboardCalls[1].input.filter).toMatchObject({ workspaceId: "repo" });
    expect(typeof dashboardCalls[1].input.filter.fromDate).toBe("string");
    const filteredTree = panel.render(view, {});
    expect(json(filteredTree)).toContain("Last 30 days · repo");
    const filteredSelect = findSelect(filteredTree, "filter-workspace");
    expect(filteredSelect.args[0].value).toBe("repo");
  });

  it("loads rules, tests and saves through the rules page actions", async () => {
    const h = makeHarness({
      responses: {
        getRuleSource: { ok: true, json: { output: { source: "# Lazy Prompting\n" } } },
        testRule: {
          ok: true,
          json: {
            output: {
              ok: true,
              triggered: true,
              occurrences: 1,
              total: 2,
              pct: "50%",
              severity: "medium",
              description: "1 of 2 requests flagged",
              suggestion: "Be specific",
              examples: ["fix it"],
            },
          },
        },
        saveRule: { ok: true, json: { output: { ok: true, filePath: "/tmp/lazy.md" } } },
      },
    });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await h.spawned.shift()();

    // Navigate to Rules.
    const tree = panel.render(view, {});
    findButton(tree, "Rules").args[0].onPress();
    await h.spawned.shift()();
    const rulesTree = panel.render(view, {});
    expect(json(rulesTree)).toContain("Lazy Prompting");

    // Select the rule row.
    const table = findNode(rulesTree, (node) => node.type === "table");
    expect(table).not.toBeNull();
    const rulesTable = table.args[0];
    expect(rulesTable.rows).toHaveLength(1);
    rulesTable.onRowPress({ row: rulesTable.rows[0], index: 0 });
    expect(h.spawned).toHaveLength(1);
    await h.spawned.shift()();
    const detailTree = panel.render(view, {});
    expect(h.rpcLog.some((call) => call.method === "getRuleSource" && call.input.ruleId === "lazy-prompting")).toBe(true);
    expect(h.editors[1].Text()).toBe("# Lazy Prompting\n");

    findButton(detailTree, "Test Rule").args[0].onPress();
    await h.spawned.shift()();
    const testedTree = panel.render(view, {});
    const testCall = h.rpcLog.find((call) => call.method === "testRule");
    expect(testCall.input.markdown).toBe("# Lazy Prompting\n");
    expect(testCall.input.filter).toHaveProperty("fromDate");
    expect(json(testedTree)).toContain("TRIGGERED");
    expect(json(testedTree)).toContain("1 of 2 requests flagged");

    findButton(testedTree, "Save Rule").args[0].onPress();
    // Save triggers invalidatePage which loads the rules list again.
    await h.spawned.shift()();
    expect(h.spawned).toHaveLength(1);
    await h.spawned.shift()();
    const savedTree = panel.render(view, {});
    expect(h.rpcLog.some((call) => call.method === "saveRule" && call.input.ruleId === "lazy-prompting")).toBe(true);
    expect(json(savedTree)).toContain("Saved to /tmp/lazy.md");
  });

  it("evaluates expressions in the playground and copies share summaries", async () => {
    const h = makeHarness({
      responses: {
        evaluateExpression: {
          ok: true,
          json: {
            output: { ok: true, value: 50, matched: 1, total: 2, ratio: 50, examples: ["fix it"] },
          },
        },
      },
    });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await h.spawned.shift()();

    let tree = panel.render(view, {});
    findButton(tree, "Rule Playground").args[0].onPress();
    await h.spawned.shift()();
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Rule Playground");
    expect(json(tree)).toContain("messageLength");

    // Editors order in init: ruleSearch, ruleSource, ruleNl, playgroundExpr, playgroundNl, explorerSearch.
    h.editors[3].SetText("messageLength < 30");
    const runTree = panel.render(view, {});
    findButton(runTree, "Run").args[0].onPress();
    await h.spawned.shift()();
    const evalCall = h.rpcLog.find((call) => call.method === "evaluateExpression");
    expect(evalCall.input).toMatchObject({ expr: "messageLength < 30", scope: "requests" });
    expect(evalCall.input.filter).toHaveProperty("fromDate");
    const resultTree = panel.render(view, {});
    expect(json(resultTree)).toContain("50%");

    findButton(resultTree, "Level Up").args[0].onPress();
    await h.spawned.shift()();
    let levelTree = panel.render(view, {});
    const shareTab = findNode(levelTree, (node) => node.type === "tabs");
    shareTab.args[0].onChange({ value: "share" });
    levelTree = panel.render(view, {});
    findButton(levelTree, "Copy summary").args[0].onPress();
    expect(h.copyText).toHaveBeenCalledWith(expect.stringContaining("AI Lines of Code"));
    const copiedTree = panel.render(view, {});
    expect(json(copiedTree)).toContain("Copied summary");
  });
});
