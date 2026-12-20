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

const now = 1766145600000;

function richResponses() {
  const emptyGrid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const heat = emptyGrid.map((row) => row.slice());
  heat[1][10] = 4;
  const focus = emptyGrid.map((row) => row.slice());
  focus[1][10] = 60;
  return {
    sync: { ok: true, json: { output: { sessions: 3 } } },
    getWorkspaces: {
      ok: true,
      json: { output: [{ id: "repo", name: "repo" }] },
    },
    getCapabilities: { ok: true, json: { output: { host: "desktop", llm: false } } },
    compileNlRule: {
      ok: true,
      json: {
        output: {
          markdown: "# My Rule\n\n# Filter\nmessageLength > 5\n\n# Trigger\nTriggered.",
          usedLlm: false,
          notes: ["Heuristic template used."],
        },
      },
    },
    saveRule: { ok: true, json: { output: { ok: true, filePath: "/tmp/rule.md" } } },
    setTokenBudget: {
      ok: true,
      json: { output: { ok: true, budget: 500000000 } },
    },
    testRule: {
      ok: true,
      json: {
        output: {
          ok: true,
          triggered: true,
          occurrences: 2,
          total: 5,
          pct: "40%",
          severity: "medium",
          description: "2 of 5 flagged",
          suggestion: "Improve prompts",
          examples: ["fix"],
        },
      },
    },
    getRuleSource: { ok: true, json: { output: { source: "# Lazy Prompting\n" } } },
    getDashboardData: {
      ok: true,
      json: {
        output: {
          stats: { totalSessions: 3, totalWorkspaces: 1, totalRequests: 7 },
          antiPatterns: {
            patterns: [
              {
                id: "lazy",
                name: "Lazy Prompting",
                severity: "medium",
                group: "prompt-quality",
                occurrences: 4,
                description: "Short prompts",
                suggestion: "Add constraints",
                examples: ["fix it"],
              },
            ],
            totalOccurrences: 4,
            groupScores: [
              {
                group: "prompt-quality",
                score: 86,
                wowPct: 4,
                momPct: -2,
                topIssue: "Add more context",
                improvements: [],
                patternCount: 1,
                failedRules: [],
              },
              {
                group: "session-hygiene",
                score: 74,
                wowPct: -3,
                momPct: 1,
                topIssue: "Too many late-night prompts",
                improvements: [],
                patternCount: 2,
                failedRules: [],
              },
              {
                group: "code-review",
                score: 92,
                wowPct: 0,
                momPct: 0,
                improvements: ["All checks passing -- no anti-patterns detected."],
                patternCount: 0,
                failedRules: [],
              },
              {
                group: "tool-mastery",
                score: 68,
                wowPct: 6,
                momPct: -4,
                topIssue: "Use tools more",
                improvements: [],
                patternCount: 1,
                failedRules: [{ ruleId: "broken", ruleName: "Broken Rule", group: "tool-mastery", error: "parse error" }],
              },
            ],
          },
          recommendations: [
            { checkId: "c1", name: "Add constraints", status: "needs-improvement", score: 55, finding: "Prompts are short", recommendation: "Describe success criteria" },
          ],
          dailyActivity: { labels: ["2026-12-17", "2026-12-18"], values: [3, 4], loc: [20, 30], sessions: [1, 2] },
          workspaceBreakdown: { labels: ["repo"], values: [7] },
          workLifeBalance: { score: 80, maxStreak: 3, weekendRatio: 0.1 },
          workflows: {
            clusters: [{ id: "wf-1", label: "run tests for changed files", occurrences: 3, sessions: 2, examples: ["run tests"], skillDraft: "# Run tests" }],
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
              model: "gpt-5",
              parent: -1,
              turns: [
                { t: 1797465600000, d: 60000, k: "you", tok: 120 },
                { t: 1797465660000, d: 90000, k: "agent", sub: 1, comp: true, tok: 80, w: [{ s: 1797465660000, e: 1797465670000, k: "permission", a: true }] },
              ],
            },
            {
              id: "s2",
              name: "Child session",
              repo: "repo",
              model: "gpt-5",
              parent: 0,
              turns: [{ t: 1797465700000, d: 30000, k: "you" }],
            },
          ],
          forkedSessions: 1,
          from: 1797400000000,
          to: 1797600000000,
        },
      },
    },
    getImageGallery: {
      ok: true,
      json: {
        output: {
          moments: [
            {
              id: "m1",
              date: "2026-12-18",
              workspace: "repo",
              model: "gpt-5",
              imageCount: 2,
              promptExcerpt: "Look at this screenshot",
              aiLoc: 12,
              editedFiles: ["src/a.ts"],
              src: "file:///tmp/moment.png",
            },
          ],
          stories: [{ sessionId: "s1", workspace: "repo", date: "2026-12-18", model: "gpt-5", totalImages: 2, totalAiLoc: 12 }],
          journeys: [],
          qualityFlags: [{ kind: "image-without-context", label: "Image without context", description: "Add context", severity: "info" }],
          summary: {
            totalImages: 2,
            totalMoments: 1,
            totalSessions: 1,
            avgImagesPerMoment: 2,
            topWorkspace: "repo",
            topModel: "gpt-5",
            dateRange: "2026-12-18",
          },
        },
      },
    },
    getOutputData: {
      ok: true,
      json: {
        output: {
          codeProduction: {
            summary: { totalAiLoc: 120, totalNetAiLoc: 110, totalUserLoc: 0, totalRemovedAiLoc: 10, aiBlocks: 4 },
            byLanguage: { labels: ["TypeScript"], aiLoc: [120], userLoc: [0] },
            byWorkspace: { labels: ["repo"], aiLoc: [120], userLoc: [0] },
            dailyTimeline: { labels: ["2026-12-17", "2026-12-18"], aiLoc: [50, 70], removedLoc: [5, 5], userLoc: [0, 0] },
            dailyByModel: { "gpt-5": [50, 70] },
            dailyRemovedByModel: { "gpt-5": [5, 5] },
          },
          consumption: {},
          tokenUsage: {
            totalInputTokens: 445646303,
            totalOutputTokens: 1302873,
            totalCacheReadTokens: 425260424,
            totalRequests: 7,
            countedRequests: 7,
            partialRequests: 0,
            pendingRequests: 0,
            noDataRequests: 0,
            finalizableRequests: 7,
            missingPct: 0,
            costByModel: {
              "gpt-5": {
                requests: 2,
                countedRequests: 2,
                inputTokens: 1000000,
                outputTokens: 200000,
                cacheReadTokens: 900000,
                finalizableRequests: 2,
                missingPct: 0,
              },
              deepseek: {
                requests: 5,
                countedRequests: 5,
                inputTokens: 400000000,
                outputTokens: 1000000,
                cacheReadTokens: 380000000,
                finalizableRequests: 5,
                missingPct: 0,
              },
            },
            dailyTokensByWorkspace: {
              labels: ["2026-12-17", "2026-12-18"],
              byWorkspace: { repo: [1000000, 2000000] },
            },
            topRequests: [
              {
                timestamp: 1766000000000,
                model: "gpt-5",
                inputTokens: 1000,
                outputTokens: 200,
                credits: 1,
                status: "complete",
                preview: "fix the tests",
                workspace: "repo",
              },
            ],
          },
          burndown: {
            currentMonth: "2026-12",
            daysInMonth: 31,
            dayOfMonth: 18,
            budget: 1000000000,
            consumed: 446949176,
            projected: 692771223,
            dailyConsumption: {
              labels: ["1", "2", "3"],
              values: [0, 200000000, 246949176],
              cumulative: [0, 200000000, 446949176],
            },
            projectedLine: [0, 300000000, 692771223],
            budgetLine: [1000000000, 1000000000, 1000000000],
            status: "on-track",
            recommendation: "Healthy usage.",
            safeDailyBudget: 40000000,
            missingPct: 0,
            totalRequests: 7,
            countedRequests: 7,
            finalizableRequests: 7,
          },
        },
      },
    },
    getPatternsData: {
      ok: true,
      json: {
        output: {
          hourlyDistribution: { hours: Array.from({ length: 24 }, (_, i) => (i === 10 ? 4 : 0)) },
          heatmap: { heatmap: heat, focusHeatmap: focus },
          calendarActivity: {
            days: [
              { date: "2026-12-17", requests: 3, focusScore: 50 },
              { date: "2026-12-18", requests: 4, focusScore: 70 },
            ],
            maxRequests: 4,
          },
          projectOverview: {
            projects: [
              {
                workspaceName: "Project A",
                workspaceId: "ws-a",
                totalRequests: 12,
                estimatedHours: 2.5,
                languages: ["TypeScript", "Rust"],
                timePattern: "mostly weekdays, mornings",
                topFiles: ["src/index.ts"],
                estimatedLoc: 500,
                gitPath: "/tmp/ProjectA",
              },
            ],
          },
          workLifeBalance: {
            score: 80,
            maxStreak: 3,
            maxBreak: 1,
            weekendRatio: 0.1,
            weekdayReqs: 6,
            weekendReqs: 1,
            hours: Array.from({ length: 24 }, (_, i) => (i === 10 ? 4 : 0)),
            weekdayHours: Array.from({ length: 24 }, (_, i) => (i === 10 ? 3 : i === 11 ? 1 : 0)),
            weekendHours: Array.from({ length: 24 }, (_, i) => (i === 10 ? 1 : 0)),
            avgStartHour: 9,
            avgEndHour: 17,
            avgSpanHours: 8,
          },
        },
      },
    },
    getCuriosity: {
      ok: true,
      json: {
        output: {
          counts: { direct: 2, web: 1, repository: 2, action: 5 },
          coverage: { human: 10, classified: 8, excluded: 1, unclassified: 2, unscanned: 0 },
          sessions: 4,
          sessionCounts: { human: 10, inquiry: 3, action: 5, mixed: 1 },
          research: {
            web: { turns: 1, sessions: 1, withinAction: 0 },
            repository: { turns: 2, sessions: 2, withinAction: 1 },
            delegated: { turns: 0, sessions: 0, withinAction: 0 },
          },
          questionLedActions: 1,
          languages: [{ language: "TypeScript", sessions: 2, inquirySessions: 1, files: 3, counts: { direct: 1 } }],
          balance: {
            status: "insufficient",
            tier: "insufficient",
            activeDays: 2,
            warnings: [{ id: "little-inquiry", title: "Little inquiry", recommendation: "Ask more questions first" }],
          },
          chains: {
            total: 2,
            sustained: 1,
            exchanges: 4,
            examples: [{ exchanges: 3, elapsedMs: 5000, session: { workspace: "repo", promptPreview: "why?" } }],
          },
          repeated: [{ text: "fix tests", count: 3, sessions: 2, example: { workspace: "repo" } }],
        },
      },
    },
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
              occurrences: 4,
              description: "Short prompts",
              suggestion: "Add constraints",
              examples: ["fix it"],
            },
          ],
          totalOccurrences: 4,
          groupScores: [
            { group: "prompt-quality", score: 86, wowPct: 4, momPct: -2, patternCount: 1, failedRules: [] },
            { group: "session-hygiene", score: 74, wowPct: -3, momPct: 1, patternCount: 2, failedRules: [] },
            { group: "code-review", score: 92, wowPct: 0, momPct: 0, patternCount: 0, failedRules: [] },
            { group: "tool-mastery", score: 68, wowPct: 6, momPct: -4, patternCount: 1, failedRules: [] },
          ],
          failedRules: [{ ruleId: "broken", ruleName: "Broken Rule", group: "tool-mastery", error: "parse error" }],
          curiosityTier: "insufficient",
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
            thresholds: { minChars: 30, maxChars: 80 },
          },
          {
            id: "yolo-mode",
            name: "YOLO Mode",
            group: "tool-mastery",
            severity: "high",
            scope: "sessions",
            source: "personal",
            description: "Auto-approves commands",
          },
        ],
      },
    },
    getRuleTrust: {
      ok: true,
      json: {
        output: {
          pending: [
            { layer: "personal", filePath: "/tmp/home/.ai-engineer-coach/rules/local-rule.md", preview: "---\nid: local-rule\n---" },
            { layer: "project", filePath: "/tmp/repo/.ai-engineer-coach/rules/project-rule.md", preview: "---\nid: project-rule\n---" },
          ],
          approved: [
            { filePath: "/tmp/home/.ai-engineer-coach/rules/approved-rule.md", approvedAt: 1797700000000 },
          ],
          layers: [
            { layer: "built-in", ruleCount: 45, directory: "bundled" },
            { layer: "personal", ruleCount: 1, directory: "/tmp/home/.ai-engineer-coach/rules" },
            { layer: "project", ruleCount: 1, directory: "/tmp/repo/.ai-engineer-coach/rules" },
          ],
        },
      },
    },
    getRuleCoverage: {
      ok: true,
      json: {
        output: {
          rules: [
            { id: "lazy-prompting", name: "Lazy Prompting", group: "prompt-quality" },
            { id: "yolo-mode", name: "YOLO Mode", group: "tool-mastery" },
          ],
          workspaces: ["repo", "other"],
          matrix: {
            "lazy-prompting": { repo: 4, other: 0 },
            "yolo-mode": { repo: 1, other: 2 },
          },
        },
      },
    },
    getFieldSchema: { ok: true, json: { output: { fields: [{ name: "messageLength", type: "number", scope: "request", description: "Message length" }] } } },
    getFunctionCatalog: { ok: true, json: { output: { functions: [{ name: "len", signature: "len(x)", category: "utility", description: "Length" }] } } },
    getMetricList: { ok: true, json: { output: { metrics: [{ id: "cancel_rate", name: "Cancellation Rate", scope: "requests", filterExpr: "isCanceled == true" }] } } },
    evaluateExpression: {
      ok: true,
      json: { output: { ok: true, value: 50, matched: 1, total: 2, ratio: 50, examples: ["fix it"] } },
    },
    getDataExplorerFields: {
      ok: true,
      json: {
        output: {
          fields: [
            { name: "messageLength", type: "number", scope: "request", description: "User message length", fillRate: 100 },
          ],
          requestCount: 7,
          sessionCount: 3,
        },
      },
    },
    getDataExplorer: {
      ok: true,
      json: {
        output: {
          field: { name: "messageLength", type: "number", scope: "request", description: "User message length" },
          count: 7,
          stats: { min: 5, max: 100, avg: 42.5, p25: 10, p50: 30, p75: 60 },
          histogram: [{ label: "5-15", count: 2 }, { label: "15-100", count: 5 }],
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
              sessions: 2,
              cancelRate: 10,
              workspaces: ["repo"],
              examples: ["run tests"],
              skillDraft: "# Run tests\n",
            },
          ],
          totalRepetitions: 3,
          estimatedTimeSavedMins: 6,
          topWorkspaces: [{ name: "repo", clusters: 1 }],
        },
      },
    },
    discoverCatalog: {
      ok: true,
      json: {
        output: {
          totalScanned: 1,
          items: [
            {
              id: "instruction:instructions/context7.instructions.md",
              kind: "instruction",
              title: "Context7",
              description: "Use Context7 docs in prompts",
              category: "documentation",
              path: "instructions/context7.instructions.md",
              matchReasons: ["Matches: context7"],
            },
          ],
        },
      },
    },
    installCatalogItem: {
      ok: true,
      json: {
        output: {
          ok: true,
          path: "/tmp/home/.config/opencode/AGENTS.md",
          message: "Installed instruction context7 into ~/.config/opencode/AGENTS.md",
        },
      },
    },
    explainRule: {
      ok: true,
      json: { output: { ok: true, explanation: "Short prompts reduce task context.", usedLlm: false } },
    },
    updateRuleThreshold: {
      ok: true,
      json: { output: { ok: true, source: "# Lazy Prompting updated\n" } },
    },
    approveRuleFile: { ok: true, json: { output: { ok: true } } },
    rejectRuleFile: { ok: true, json: { output: { ok: true } } },
    revokeRuleFile: { ok: true, json: { output: { ok: true } } },
    reviewContextFiles: {
      ok: true,
      json: {
        output: {
          reviews: [
            {
              workspaceId: "repo",
              workspaceName: "repo",
              overallGrade: "B",
              overallScore: 82,
              summary: "Clear instructions with room for examples.",
              findings: [
                { category: "clarity", severity: "good", file: "AGENTS.md", finding: "Clear purpose", suggestion: "Keep it concise" },
              ],
            },
          ],
        },
      },
    },
    exportShareCard: {
      ok: true,
      json: { output: { ok: true, path: "/tmp/ai-engineer-coach-share-2026-12-20.png" } },
    },
    getWorkspaceContextSessions: {
      ok: true,
      json: {
        output: {
          workspaceName: "repo",
          sessions: [
            {
              sessionId: "ses-1",
              date: "2026-12-18",
              requestCount: 4,
              requestsWithTokens: 3,
              avgUtilization: 30,
              peakUtilization: 50,
              compactionCount: 1,
              score: 76,
              verdict: "optimal",
            },
          ],
        },
      },
    },
    getContextHealth: {
      ok: true,
      json: {
        output: {
          configHealth: {
            overallScore: 72,
            workspaces: [
              {
                workspaceId: "repo",
                workspaceName: "repo",
                harness: "OpenCode",
                requestCount: 10,
                sessionCount: 2,
                progressiveDisclosureScore: 70,
                instructionQualityScore: 80,
                hasInstructions: true,
                hasPrompts: true,
                staleContext: false,
                suggestions: ["Add prompts"],
                configFiles: [{ relativePath: "AGENTS.md" }],
              },
            ],
            agenticReadiness: {
              score: 60,
              signals: [{ id: "context-files", label: "Context Files", present: true, weight: 20, detail: "1/1 workspaces" }],
            },
            contextProvisionByHarness: {
              OpenCode: {
                harness: "OpenCode",
                totalRequests: 10,
                withFileRefs: 5,
                withCustomInstructions: 2,
                withSkills: 1,
                withTools: 8,
                avgContextItems: 1.5,
                score: 55,
                totalSessions: 2,
                avgPromptLength: 120,
                cancelRate: 5,
              },
            },
            suggestions: ["Add tests"],
            contextAntiPatterns: [],
          },
          contextManagement: {
            overallScore: 68,
            totalCompactions: 2,
            sessionsWithTokenData: 2,
            totalSessions: 3,
            estimatedContextWindow: 128000,
            thresholds: { optimalUtilization: 50, limitedUtilization: 80 },
            workspaces: [
              {
                workspaceId: "ws-1",
                workspaceName: "repo",
                harness: "OpenCode",
                sessionCount: 2,
                requestsWithTokens: 9,
                avgPromptTokens: 12000,
                avgUtilization: 30.5,
                peakUtilization: 60,
                compactionCount: 2,
                score: 75,
                verdict: "optimal",
                windowSource: "reported",
              },
            ],
            tips: ["Compact less"],
            composition: {
              sources: [
                {
                  source: "opencode",
                  label: "OpenCode",
                  harnesses: ["OpenCode"],
                  breakdown: {
                    slices: [
                      { category: "toolDefinitions", pct: 40, tokens: 1000 },
                      { category: "conversation", pct: 60, tokens: 1500 },
                    ],
                    weighting: "tokens",
                    avgPromptTokens: 2500,
                  },
                  toolHeavyPct: 10,
                },
              ],
              harnesses: [
                {
                  harness: "OpenCode",
                  source: "opencode",
                  breakdown: { slices: [{ category: "conversation", pct: 100 }] },
                  totalRequests: 10,
                  requestsWithData: 8,
                  toolHeavyPct: 5,
                },
              ],
              coverage: { requestsWithData: 8, totalRequests: 10, sessionsWithData: 2, totalSessions: 3 },
            },
          },
          promptCache: {
            harnesses: [
              {
                harness: "OpenCode",
                reporting: "per-call",
                all: { calls: 10, input: 1000, cacheRead: 600, cacheWrite: 100, hitPct: 60, writePct: 10 },
                breaks: 2,
                breaksPer100: 20,
                totalRequests: 10,
                requestsWithData: 8,
                sessions: 2,
                sessionsWithData: 2,
                cost: { savedPct: 40, missCostPct: 10 },
              },
            ],
            attribution: {
              label: "OpenCode",
              harnesses: ["OpenCode"],
              mainCalls: 10,
              breaks: 2,
              breaksPer100: 20,
              rebuiltTokens: 500,
              misses: 300,
              causes: [{ key: "ttl-user", control: "you", breaks: 2, rebuiltTokens: 400, pctOfRebuilt: 80, costPct: 20 }],
              origins: [{ origin: "growth", tokens: 300, pct: 100 }],
            },
            models: [{ harness: "OpenCode", model: "gpt-5", calls: 10, hitPct: 60, writePct: 10, breaksPer100: 20, ttlSeconds: 300 }],
            workspaces: [
              { workspaceName: "repo", harness: "OpenCode", sessions: 2, calls: 10, hitPct: 60, breaks: 2, rebuiltTokens: 400, misses: 100, topCause: "ttl-user" },
            ],
            topSessions: [
              { sessionId: "s1", date: "2026-12-18", workspaceName: "repo", harness: "OpenCode", calls: 5, hitPct: 60, breaks: 1, rebuiltTokens: 200, misses: 50, topCause: "ttl-user" },
            ],
            tips: ["Keep sessions warm"],
          },
          tokenTypes: {
            sources: [
              {
                source: "opencode",
                label: "OpenCode",
                harnesses: ["OpenCode"],
                requests: 10,
                reasoning: {
                  basis: "calls",
                  main: { outputTokens: 1000, reasoningTokens: 300, sharePct: 30 },
                  byEffort: [{ effort: "high", stream: "main", calls: 5, sharePct: 30 }],
                },
                compaction: { count: 1, automatic: 1, manual: 0, failed: 0, avgTokensBefore: 1000, avgTokensAfter: 500, yieldPct: 50, shareOfMainInputPct: 10 },
                subagents: { runs: 2, totalTokens: 400, shareOfAllTokensPct: 10, byType: [{ agentType: "explore", runs: 2, totalTokens: 400, toolCalls: 5, cancelled: 0 }] },
                truncation: { calls: 10, truncatedCalls: 1, filteredCalls: 0 },
                latency: [{ model: "gpt-5", calls: 10, ttftP50Ms: 500, ttftP90Ms: 900, durationP50Ms: 1500, durationP90Ms: 2500 }],
              },
            ],
            harnesses: [
              { harness: "OpenCode", requests: 10, reports: { reasoning: "reported", compaction: "reported", subagents: "reported", truncation: "reported", latency: "reported" } },
            ],
            tips: ["Lower effort for routine edits"],
          },
        },
      },
    },
    generateLearningQuiz: {
      ok: true,
      json: {
        output: {
          usedLlm: false,
          questions: [
            {
              question: "Which file stores project conventions?",
              choices: ["AGENTS.md", "README.bin", "cache.db", "lock.json"],
              correctIndex: 0,
              explanation: "AGENTS.md is read by OpenCode.",
              difficulty: "easy",
              topic: "context",
            },
          ],
        },
      },
    },
    getSdlcToolAnalysis: {
      ok: true,
      json: {
        output: {
          mcpServers: [
            { id: "github", label: "GitHub", category: "Source Control", toolCalls: 7, isSdlcRelevant: true },
            { id: "playwright", label: "Playwright", category: "Testing", toolCalls: 3, isSdlcRelevant: true },
          ],
        },
      },
    },
    getSdlcRepoScan: {
      ok: true,
      json: {
        output: {
          repos: [
            {
              workspaceId: "ws-1",
              workspaceName: "repo",
              rootPath: "/tmp/repo",
              isGitRepo: true,
              branch: "main",
              hasAgentsMd: true,
              hasPackageJson: true,
              languages: ["TypeScript", "Rust"],
            },
          ],
        },
      },
    },
    generateLearningResources: {
      ok: true,
      json: {
        output: {
          usedLlm: false,
          resources: [
            {
              title: "OpenAI Prompt Engineering Guide",
              url: "https://platform.openai.com/docs/guides/prompt-engineering",
              type: "Concept",
              reason: "Directly addresses repeated prompts.",
            },
            {
              title: "Unsafe Resource",
              url: "javascript:alert(1)",
              type: "Concept",
              reason: "Should not open.",
            },
          ],
        },
      },
    },
    getLevelUpData: {
      ok: true,
      json: {
        output: {
          stats: { totalSessions: 1200, totalWorkspaces: 2, totalRequests: 12000 },
          flowState: { overallFlowScore: 72, avgFollowUpSec: 40, avgBlockMin: 55, deepFlowDays: 4, totalDays: 10, suggestions: ["Block mornings"] },
          insights: {
            specDriven: { specDrivenRate: 42, specDrivenCount: 3, totalSessions: 10 },
            productionReview: { reviewRatio: 55 },
            promptMaturity: { overallGrade: "B", score: 78 },
            migrationReadiness: { primaryHarness: "OpenCode", readinessScore: 66 },
            sustainablePace: { burnoutRisk: "low", alerts: ["Take breaks"] },
            intentClassification: { distribution: { Implementation: 5, Debugging: 2 } },
          },
          codeProduction: { summary: { totalAiLoc: 30000000 }, byLanguage: { labels: ["ts", "TypeScript", "py"] } },
          workLifeBalance: { maxStreak: 12, maxBreak: 2, timeDistribution: { lateNight: 5 }, weekendReqs: 10 },
          dailyActivity: { labels: ["2026-12-01", "2026-12-18"], values: [1, 5] },
          workflowOptimization: {
            clusters: [{ id: "wf", label: "run tests", occurrences: 4, sessions: 2 }],
            totalRepetitions: 4,
            estimatedTimeSavedMins: 8,
          },
          antiPatterns: { patterns: [] },
          workTypes: { feature: 5, "code review": 2, test: 3, docs: 1, refactor: 2 },
          mcpServers: [
            { id: "github", label: "GitHub", category: "Source Control", toolCalls: 7, isSdlcRelevant: true },
          ],
          repos: [
            {
              workspaceId: "ws-1",
              workspaceName: "repo",
              rootPath: "/tmp/repo",
              isGitRepo: true,
              branch: "main",
              hasAgentsMd: true,
              hasPackageJson: true,
              languages: ["TypeScript", "Rust"],
            },
          ],
        },
      },
    },
  };
}

function makeHarness(options = {}) {
  const registrations = { panels: [], windows: [], titlebarItems: [], commands: [] };
  const rpcLog = [];
  const spawned = [];
  const editors = [];
  const copyText = vi.fn();
  const openExternal = vi.fn();
  const responses = options.responses ?? richResponses();
  let local = true;
  const ctx = {
    GetService(name) {
      switch (name) {
        case "Server":
          return {
            IsLocal: () => local,
            RpcAsync: vi.fn(async (_rpcId, method, input) => {
              rpcLog.push({ method, input });
              const response = responses[method];
              return typeof response === "function"
                ? response(input)
                : response ?? { ok: false, error: `unexpected ${method}` };
            }),
          };
        case "Layout":
          return { TogglePanel: vi.fn() };
        case "Windows":
          return { Open: vi.fn() };
        case "Sessions":
          return { Routed: () => null };
        case "System":
          return { CopyText: copyText, OpenExternal: openExternal, ...(options.system ?? {}) };
        default:
          throw new Error(`unknown service ${name}`);
      }
    },
    CreateSignal: () => ({ Fire: vi.fn() }),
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
  return { registrations, rpcLog, spawned, editors, copyText, openExternal, responses };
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

function findAll(node, predicate, out = []) {
  if (node === null || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) findAll(item, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.args) findAll(node.args, predicate, out);
  return out;
}

function findButton(tree, text) {
  return findNode(tree, (node) => node.type === "button" && node.args?.[0]?.text === text);
}

function findByKey(tree, key) {
  return findNode(tree, (node) => node.args?.[0]?.key === key);
}

function chartsOf(tree) {
  return findAll(tree, (node) => node.type === "chart").map((node) => node.args?.[0]);
}

function changeTab(panel, view, key, value) {
  const tabs = findNode(panel.render(view, {}), (node) => node.type === "tabs" && node.args?.[0]?.key === key);
  expect(tabs, `tabs ${key}`).not.toBeNull();
  tabs.args[0].onChange({ value });
}

function json(tree) {
  return JSON.stringify(tree);
}

async function drain(h) {
  while (h.spawned.length > 0) {
    const run = h.spawned.shift();
    await run();
  }
}

describe("GUI pages with sparse payloads", () => {
  it("renders every page without throwing on empty data", async () => {
    const sparse = {};
    const methods = [
      "sync",
      "getWorkspaces",
      "getCapabilities",
      "getDashboardData",
      "getTimelineData",
      "getImageGallery",
      "getOutputData",
      "getPatternsData",
      "getCuriosity",
      "getAntiPatterns",
      "getRules",
      "getFieldSchema",
      "getFunctionCatalog",
      "getMetricList",
      "getDataExplorerFields",
      "getWorkflowOptimization",
      "getContextHealth",
      "getLevelUpData",
    ];
    for (const method of methods) sparse[method] = { ok: true, json: { output: {} } };
    sparse.getWorkspaces = { ok: true, json: { output: [] } };
    sparse.getCapabilities = { ok: true, json: { output: { host: "desktop", llm: false } } };
    sparse.getRules = { ok: true, json: { output: [] } };
    sparse.getDataExplorerFields = { ok: true, json: { output: { fields: [], requestCount: 0, sessionCount: 0 } } };

    const h = makeHarness({ responses: sparse });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    const navLabels = [
      ["Dashboard", "Practice Scores"],
      ["Timeline", "No timeline sessions in this range"],
      ["Coding Moments", "No coding moments with images in this range"],
      ["Output", "Code Output"],
      ["Patterns", "Projects"],
      ["Curiosity", "No curiosity data available"],
      ["Anti-Patterns", "No anti-pattern findings"],
      ["Rules", "Available Rules"],
      ["Rule Playground", "Reference"],
      ["Data Explorer", "Request Fields"],
      ["Skill Finder", "No repeated patterns found"],
      ["Context Health", "Context Quality"],
      ["Level Up", "No Level Up data available"],
    ];
    for (const [navLabel, expected] of navLabels) {
      const tree = panel.render(view, {});
      const button = findButton(tree, navLabel);
      expect(button, `nav button ${navLabel}`).not.toBeNull();
      button.args[0].onPress();
      await drain(h);
      const pageTree = panel.render(view, {});
      expect(json(pageTree), `page ${navLabel}`).toContain(expected);
    }
  });

  it("shows page errors and recovers when Retry is pressed explicitly", async () => {
    const responses = richResponses();
    let fail = true;
    responses.getDashboardData = () =>
      fail ? { ok: false, error: "report failed" } : { ok: true, json: { output: { stats: { totalSessions: 9, totalWorkspaces: 1, totalRequests: 20 } } } };
    const h = makeHarness({ responses });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);
    let tree = panel.render(view, {});
    expect(json(tree)).toContain("report failed");
    const retry = findButton(tree, "Retry");
    expect(retry).not.toBeNull();
    // Redraws do not auto-retry.
    panel.render(view, {});
    expect(h.spawned).toHaveLength(0);
    fail = false;
    retry.args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Practice Scores");
    expect(json(tree)).toContain("9");
  });
});

describe("GUI populated pages", () => {
  it("renders dashboard, timeline, moments, output and patterns content", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    expect(json(tree)).toContain("Practice Scores");
    expect(json(tree)).toContain("+4% WoW");
    expect(json(tree)).toContain("run tests for changed files");
    expect(json(tree)).toContain("Add constraints");

    findButton(tree, "Timeline").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Families");
    expect(json(tree)).toContain("Session one");
    expect(json(tree)).toContain("By Week");
    expect(json(tree)).toContain("Child session");

    findButton(tree, "Coding Moments").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Look at this screenshot");
    expect(json(tree)).toContain("Image without context");

    findButton(tree, "Output").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Code Output");
    expect(json(tree)).toContain("AI-Generated LoC");
    expect(json(tree)).toContain("TypeScript");
    expect(json(tree)).toContain("By Model");
    expect(json(tree)).toContain("gpt-5");

    const outputTabs = () =>
      findNode(panel.render(view, {}), (node) => node.type === "tabs" && node.args?.[0]?.key === "output-tabs");
    outputTabs().args[0].onChange({ value: "tokens" });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Approximation only");
    expect(json(tree)).toContain("Total Tokens");
    expect(json(tree)).toContain("Requests Counted");
    expect(json(tree)).toContain("Daily Token Usage");
    expect(json(tree)).toContain("deepseek");
    expect(json(tree)).toContain("Top Requests by Token Usage");

    outputTabs().args[0].onChange({ value: "burndown" });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Monthly Budget");
    expect(json(tree)).toContain("Monthly Token Burndown");
    expect(json(tree)).toContain("Healthy usage.");
    expect(json(tree)).toContain("Safe Daily");
    h.editors[6].SetText("500000000");
    findButton(panel.render(view, {}), "Save budget").args[0].onPress();
    await drain(h);
    const budgetCall = h.rpcLog.find((call) => call.method === "setTokenBudget");
    expect(budgetCall.input).toEqual({ budget: 500000000 });
    expect(json(panel.render(view, {}))).toContain("Monthly token budget set to");

    findButton(tree, "Patterns").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Work Hours");
    expect(json(tree)).toContain("Calendar & Streaks");
    expect(json(tree)).toContain("Project A");
    expect(json(tree)).toContain("mostly weekdays");
    expect(json(tree)).toContain("TypeScript, Rust");
  });

  it("opens Skill Finder with catalog matches from a dashboard workflow suggestion", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    const suggestion = findNode(
      tree,
      (node) => node.type === "frame" && node.args?.[0]?.key === "wf-wf-1",
    );
    expect(suggestion).not.toBeNull();
    expect(json(suggestion)).toContain("Find & install in Skill Finder");
    suggestion.args[0].onPress();
    await drain(h);

    const catalogCall = h.rpcLog.find((call) => call.method === "discoverCatalog");
    expect(catalogCall.input.query).toContain("run tests for changed files");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Skill Finder");
    expect(json(tree)).toContain("Showing catalog matches for");
    expect(json(tree)).toContain("Context7");
    expect(json(tree)).toContain("Install");
    const skillCard = findNode(
      tree,
      (node) => node.type === "collapsible" && node.args?.[0]?.key === "skill-wf-1",
    );
    expect(skillCard.args[0].open).toBe(true);
  });

  it("renders curiosity, anti-patterns and collapses findings", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    findButton(tree, "Curiosity").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("More evidence needed");
    expect(json(tree)).toContain("Investigation Sources");
    expect(json(tree)).toContain("TypeScript");
    expect(json(tree)).toContain("fix tests");
    expect(json(tree)).toContain("Ask more questions first");

    findButton(tree, "Anti-Patterns").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Practice Group Scores");
    expect(json(tree)).toContain("Broken Rule");
    expect(json(tree)).toContain("could not be evaluated");
    expect(json(tree)).toContain("Lazy Prompting");
    const collapsible = findNode(tree, (node) => node.type === "collapsible" && String(node.args?.[0]?.key).startsWith("finding-"));
    expect(collapsible).not.toBeNull();
    expect(collapsible.args[0].open).toBe(false);
    collapsible.args[0].onToggle({ open: true });
    const openedTree = panel.render(view, {});
    const opened = findNode(openedTree, (node) => node.type === "collapsible" && String(node.args?.[0]?.key).startsWith("finding-"));
    expect(opened.args[0].open).toBe(true);
    expect(json(openedTree)).toContain("Add constraints");
    expect(json(openedTree)).toContain("fix it");

    findButton(openedTree, "Open Rules").args[0].onPress();
    await drain(h);
    const rulesTree = panel.render(view, {});
    expect(json(rulesTree)).toContain("YOLO Mode");
  });

  it("filters rules, generates a rule draft, and tests the playground reference panels", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);
    let tree = panel.render(view, {});
    findButton(tree, "Rules").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Lazy Prompting");
    expect(json(tree)).toContain("YOLO Mode");

    // Rule search editor is the first editor created by init.
    h.editors[0].SetText("yolo");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("YOLO Mode");
    const filteredRulesTable = findNode(
      tree,
      (node) => node.type === "table" && node.args?.[0]?.rows?.some((r) => r.id === "yolo-mode"),
    );
    expect(filteredRulesTable.args[0].rows.map((r) => r.id)).toEqual(["yolo-mode"]);
    h.editors[0].SetText("");

    // Generate from description uses the third editor (ruleNl) and fills the source editor (second).
    h.editors[2].SetText("detect vague prompts");
    tree = panel.render(view, {});
    findButton(tree, "Generate from description").args[0].onPress();
    await drain(h);
    const compileCall = h.rpcLog.find((call) => call.method === "compileNlRule");
    expect(compileCall.input).toEqual({ prompt: "detect vague prompts" });
    expect(h.editors[1].Text()).toContain("# My Rule");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("New rule draft");
    expect(json(tree)).toContain("Heuristic template used.");

    // Playground: compile via fourth/fifth editors, extract filter into expression, and save.
    findButton(tree, "Rule Playground").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    h.editors[4].SetText("rule for long prompts");
    findButton(tree, "Generate rule").args[0].onPress();
    await drain(h);
    expect(h.editors[3].Text()).toBe("messageLength > 5");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Heuristic Template");
    findButton(tree, "Use This Rule").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.some((call) => call.method === "saveRule")).toBe(true);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Rule saved");

    // Reference panels expand through onToggle.
    const fieldsPanel = findNode(tree, (node) => node.type === "collapsible" && node.args?.[0]?.key === "ref-fields");
    expect(fieldsPanel.args[0].open).toBe(false);
    fieldsPanel.args[0].onToggle({ open: true });
    tree = panel.render(view, {});
    const openedFields = findNode(tree, (node) => node.type === "collapsible" && node.args?.[0]?.key === "ref-fields");
    expect(openedFields.args[0].open).toBe(true);
    expect(json(tree)).toContain("messageLength");
  });

  it("opens learning resource URLs when their cards are clicked", async () => {
    const responses = richResponses();
    responses.getCapabilities = { ok: true, json: { output: { host: "desktop", llm: true } } };
    const h = makeHarness({ responses });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    findButton(tree, "Level Up").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    findButton(tree, "Find learning resources").args[0].onPress();
    await drain(h);

    tree = panel.render(view, {});
    const first = findNode(tree, (node) => node.type === "frame" && node.args?.[0]?.key === "resource-0");
    expect(first).not.toBeNull();
    expect(first.args[0].cursor).toBe("pointer");
    expect(first.args[0].role).toBe("link");
    expect(json(first)).toContain("OpenAI Prompt Engineering Guide");
    first.args[0].onPress();
    expect(h.openExternal).toHaveBeenCalledWith("https://platform.openai.com/docs/guides/prompt-engineering");

    const second = findNode(panel.render(view, {}), (node) => node.type === "frame" && node.args?.[0]?.key === "resource-1");
    second.args[0].onPress();
    expect(h.openExternal).toHaveBeenCalledTimes(1);
  });

  it("explores data fields and copies skill drafts", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    findButton(tree, "Data Explorer").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("7 requests · 3 sessions");
    const table = findNode(tree, (node) => node.type === "table");
    expect(table).not.toBeNull();
    const props = table.args[0];
    props.onRowPress({ row: props.rows[0], index: 0 });
    await drain(h);
    const detailCall = h.rpcLog.find((call) => call.method === "getDataExplorer");
    expect(detailCall.input).toMatchObject({ field: "messageLength" });
    expect(detailCall.input.filter).toHaveProperty("fromDate");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("P50");
    expect(json(tree)).toContain("42.5");
    expect(json(tree)).toContain("Open in Playground");
    findButton(tree, "Open in Playground").args[0].onPress();
    await drain(h);

    tree = panel.render(view, {});
    findButton(tree, "Skill Finder").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Community catalog matching is available on demand");
    const skillCard = findNode(tree, (node) => node.type === "collapsible" && String(node.args?.[0]?.key).startsWith("skill-"));
    expect(skillCard).not.toBeNull();
    skillCard.args[0].onToggle({ open: true });
    tree = panel.render(view, {});
    findButton(tree, "Copy skill draft").args[0].onPress();
    expect(h.copyText).toHaveBeenCalledWith("# Run tests\n");
    expect(json(panel.render(view, {}))).toContain("Copied");
  });

  it("switches context health and level up sub-tabs", async () => {
    const h = makeHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);

    let tree = panel.render(view, {});
    findButton(tree, "Context Health").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Overall Score");
    expect(json(tree)).toContain("Agentic Readiness");
    expect(json(tree)).not.toContain("Harness");
    expect(json(tree)).toContain("AGENTS.md");

    const setContextTab = (value) => {
      const tabs = findNode(panel.render(view, {}), (node) => node.type === "tabs");
      tabs.args[0].onChange({ value });
    };
    setContextTab("management");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Context Composition");
    expect(json(tree)).toContain("Context Score");
    expect(json(tree)).toContain("toolDefinitions");
    expect(json(tree)).toContain("Compact less");

    setContextTab("cache");
    tree = panel.render(view, {});
    expect(json(tree)).not.toContain("Harness");
    expect(json(tree)).toContain("Why the Cache Broke");
    expect(json(tree)).toContain("ttl-user");
    expect(json(tree)).toContain("Keep sessions warm");

    setContextTab("token-types");
    tree = panel.render(view, {});
    expect(json(tree)).not.toContain("Harness");
    expect(json(tree)).toContain("OpenCode");
    expect(json(tree)).toContain("Lower effort for routine edits");
    expect(json(tree)).not.toContain("✓ Reported");

    findButton(tree, "Level Up").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Learning Center AI quizzes");
    expect(json(tree)).toContain("Block mornings");

    const setLevelTab = (value) => {
      const tabs = findNode(panel.render(view, {}), (node) => node.type === "tabs");
      tabs.args[0].onChange({ value });
    };
    setLevelTab("achievements");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Kernel Hacker");
    expect(json(tree)).toContain("Unlocked");
    expect(json(tree)).toContain("1.08x");

    setLevelTab("sdlc");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Work Type Distribution");
    expect(json(tree)).toContain("Agentic SDLC Score");
    expect(json(tree)).toContain("feature");
    expect(json(tree)).toContain("Prompt maturity");

    setLevelTab("share");
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Agentic Engineering Stats");
    expect(json(tree)).toContain("Copy summary");
    expect(json(tree)).toContain("Download PNG card");
  });
});

describe("GUI mock-data end-to-end", () => {
  function richHarness() {
    const responses = richResponses();
    responses.getCapabilities = { ok: true, json: { output: { host: "desktop", llm: true } } };
    return makeHarness({ responses });
  }

  it("renders every populated graph and tab with values matching the mock payload", async () => {
    const h = richHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);
    let tree = panel.render(view, {});

    // Dashboard: 4 practice cards, daily bar chart, workflow suggestion and work-life summary.
    for (const group of ["prompt-quality", "session-hygiene", "code-review", "tool-mastery"]) {
      expect(findByKey(tree, `score-${group}`)).not.toBeNull();
    }
    let charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].labels).toEqual(["2026-12-17", "2026-12-18"]);
    expect(charts[0].series[0].values).toEqual([3, 4]);
    expect(json(tree)).toContain("Score 80 · longest streak 3d");
    expect(json(tree)).toContain("run tests for changed files");

    // Timeline: sessions/families/days/weeks tables from mock data.
    findButton(tree, "Timeline").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Session one");
    expect(json(tree)).toContain("Child session");
    expect(json(tree)).toContain("2026-12-17");
    expect(json(tree)).toContain("2026-W51");

    // Coding Moments: image preview node + stories/moments/quality flags.
    findButton(tree, "Coding Moments").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findNode(tree, (node) => node.type === "image")).not.toBeNull();
    expect(json(tree)).toContain("Look at this screenshot");
    expect(json(tree)).toContain("Image without context");
    expect(json(tree)).toContain("src/a.ts");

    // Output: Code Output chart values.
    findButton(tree, "Output").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].series.map((s) => [s.name, s.values])).toEqual([
      ["AI LoC", [50, 70]],
      ["Removed", [5, 5]],
      ["User LoC", [0, 0]],
    ]);

    // Token Usage: scaled M-token chart, model and top-request tables.
    changeTab(panel, view, "output-tabs", "tokens");
    tree = panel.render(view, {});
    charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].series[0].name).toBe("Tokens (M)");
    expect(charts[0].series[0].values).toEqual([1, 2]);
    expect(json(tree)).toContain("Daily Token Usage (M tokens)");
    expect(json(tree)).toContain("deepseek");
    expect(json(tree)).toContain("fix the tests");

    // Burndown: scaled B-token chart and budget/projection cards.
    changeTab(panel, view, "output-tabs", "burndown");
    tree = panel.render(view, {});
    charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].series.map((s) => [s.name, s.values])).toEqual([
      ["Cumulative (B)", [0, 0.2, 0.45]],
      ["Projected (B)", [0, 0.3, 0.69]],
      ["Budget (B)", [1, 1, 1]],
    ]);
    expect(json(tree)).toContain("Monthly Token Burndown (B tokens)");
    expect(json(tree)).toContain("Healthy usage.");

    // Patterns: heatmap cell plus both hourly charts (weekday/weekend values survive).
    findButton(tree, "Patterns").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "cell-1-10")).not.toBeNull();
    expect(json(findByKey(tree, "cell-1-10"))).toContain("4");
    charts = chartsOf(tree);
    expect(charts).toHaveLength(2);
    expect(charts[0].series[0].values[3]).toBe(4);
    expect(charts[1].series.map((s) => [s.name, s.values[3]])).toEqual([
      ["Weekday", 3],
      ["Weekend", 1],
    ]);
    expect(charts[1].series[0].values[4]).toBe(1);

    // Curiosity tables and balance summary.
    findButton(tree, "Curiosity").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Investigation Sources");
    expect(json(tree)).toContain("Repository exploration");
    expect(json(tree)).toContain("TypeScript");
    expect(json(tree)).toContain("fix tests");
    expect(json(tree)).toContain("More evidence needed");

    // Anti-patterns: 4 group cards, failed-rule warning and expandable finding.
    findButton(tree, "Anti-Patterns").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    for (const group of ["prompt-quality", "session-hygiene", "code-review", "tool-mastery"]) {
      expect(findByKey(tree, `ap-score-${group}`)).not.toBeNull();
    }
    expect(json(tree)).toContain("Broken Rule");
    expect(json(tree)).toContain("Lazy Prompting");

    // Data Explorer: select field and verify histogram graph values.
    findButton(tree, "Data Explorer").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    const fieldTable = findNode(
      tree,
      (node) => node.type === "table" && node.args?.[0]?.rows?.some((r) => r.id === "messageLength-0"),
    );
    expect(fieldTable).not.toBeNull();
    fieldTable.args[0].onRowPress({ row: fieldTable.args[0].rows[0], index: 0 });
    await drain(h);
    tree = panel.render(view, {});
    charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].labels).toEqual(["5-15", "15-100"]);
    expect(charts[0].series[0].values).toEqual([2, 5]);
    expect(json(tree)).toContain("42.5");

    // Level Up → SDLC work-type chart + MCP/repo tables + insight cards.
    findButton(tree, "Level Up").args[0].onPress();
    await drain(h);
    changeTab(panel, view, "levelup-tabs", "sdlc");
    tree = panel.render(view, {});
    charts = chartsOf(tree);
    expect(charts).toHaveLength(1);
    expect(charts[0].labels).toEqual(["feature", "test", "code review", "refactor", "docs"]);
    expect(charts[0].series[0].values).toEqual([5, 3, 2, 2, 1]);
    expect(json(tree)).toContain("GitHub");
    expect(json(tree)).toContain("Playwright");
    expect(json(tree)).toContain("TypeScript, Rust");
    expect(json(tree)).toContain("Prompt maturity");
  });

  it("restores and persists view preferences through the host adapter", async () => {
    const saved = { contextTab: "management", levelTab: "share", outputTab: "tokens" };
    const preferences = {
      get: (name, fallback) => (name in saved ? saved[name] : fallback),
      set: (name, value) => {
        saved[name] = value;
      },
    };
    const h = makeHarness({ system: { Preferences: preferences } });
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);
    let tree = panel.render(view, {});

    findButton(tree, "Output").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "output-tabs").args[0].value).toBe("tokens");
    expect(saved.page).toBe("output");
    changeTab(panel, view, "output-tabs", "burndown");
    expect(saved.outputTab).toBe("burndown");

    findButton(tree, "Context Health").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "context-tabs").args[0].value).toBe("management");

    findButton(tree, "Level Up").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "levelup-tabs").args[0].value).toBe("share");
  });

  it("exercises rule trust/threshold/explain, catalog install, context review/drilldown, and learning/share actions", async () => {
    const h = richHarness();
    const panel = h.registrations.panels[0];
    panel.render(view, {});
    await drain(h);
    let tree = panel.render(view, {});

    // Rules: trust approvals/rejections, coverage matrix, threshold update, explain.
    findButton(tree, "Rules").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Local Rules & Trust");
    expect(json(tree)).toContain("45 rule(s)");
    expect(json(tree)).toContain("Rule Coverage Heatmap");
    findByKey(tree, "rule-approve-0").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "approveRuleFile")?.input).toEqual({
      filePath: "/tmp/home/.ai-engineer-coach/rules/local-rule.md",
    });
    tree = panel.render(view, {});
    findByKey(tree, "rule-reject-1").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "rejectRuleFile")?.input).toEqual({
      filePath: "/tmp/repo/.ai-engineer-coach/rules/project-rule.md",
    });
    tree = panel.render(view, {});
    findByKey(tree, "rule-revoke-0").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "revokeRuleFile")?.input).toEqual({
      filePath: "/tmp/home/.ai-engineer-coach/rules/approved-rule.md",
    });
    tree = panel.render(view, {});
    const rulesTable = findNode(
      tree,
      (node) => node.type === "table" && node.args?.[0]?.rows?.some((r) => r.id === "lazy-prompting"),
    );
    rulesTable.args[0].onRowPress({ row: rulesTable.args[0].rows.find((r) => r.id === "lazy-prompting"), index: 0 });
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "threshold-minChars")).not.toBeNull();
    findByKey(tree, "threshold-minChars").args[0].onChange({ numberValue: 45 });
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "updateRuleThreshold")?.input).toEqual({
      ruleId: "lazy-prompting",
      key: "minChars",
      value: 45,
    });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Threshold minChars updated.");
    findByKey(tree, "rule-explain-button").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "explainRule")?.input).toMatchObject({
      ruleId: "lazy-prompting",
    });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Short prompts reduce task context.");

    // Skill Finder: discover catalog matches and install the first item.
    findButton(tree, "Skill Finder").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    findByKey(tree, "skills-discover-button").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Context7");
    findByKey(tree, "catalog-install-0").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "installCatalogItem")?.input).toMatchObject({
      path: "instructions/context7.instructions.md",
      kind: "instruction",
      title: "Context7",
    });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Installed instruction context7 into ~/.config/opencode/AGENTS.md");

    // Context Health: instruction review result and working session drilldown RPC.
    findButton(tree, "Context Health").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    findByKey(tree, "context-review-button").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(json(tree)).toContain("AI Context Review");
    expect(json(tree)).toContain("Clear instructions with room for examples.");
    expect(json(tree)).toContain("Clear purpose");
    changeTab(panel, view, "context-tabs", "management");
    tree = panel.render(view, {});
    const workspaceTable = findNode(
      tree,
      (node) => node.type === "table" && node.args?.[0]?.rows?.some((r) => r.workspaceId === "ws-1"),
    );
    workspaceTable.args[0].onRowPress({ row: workspaceTable.args[0].rows[0], index: 0 });
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "getWorkspaceContextSessions")?.input).toMatchObject({
      workspaceId: "ws-1",
    });
    tree = panel.render(view, {});
    expect(json(tree)).toContain("Session Drilldown · repo");
    expect(json(tree)).toContain("ses-1");
    expect(json(tree)).toContain("76/100");
    expect(json(tree)).toContain("optimal");

    // Level Up: quiz, clickable resources, and PNG share export.
    findButton(tree, "Level Up").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    findByKey(tree, "levelup-quiz-button").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    expect(findByKey(tree, "quiz-0")).not.toBeNull();
    expect(json(tree)).toContain("Which file stores project conventions?");
    findByKey(tree, "levelup-resources-button").args[0].onPress();
    await drain(h);
    tree = panel.render(view, {});
    const resource = findByKey(tree, "resource-0");
    expect(resource.args[0].role).toBe("link");
    resource.args[0].onPress();
    expect(h.openExternal).toHaveBeenCalledWith("https://platform.openai.com/docs/guides/prompt-engineering");
    changeTab(panel, view, "levelup-tabs", "share");
    tree = panel.render(view, {});
    findByKey(tree, "share-copy-button").args[0].onPress();
    expect(h.copyText).toHaveBeenCalledWith(expect.stringContaining("AI Lines of Code"));
    findByKey(tree, "share-download-button").args[0].onPress();
    await drain(h);
    expect(h.rpcLog.find((call) => call.method === "exportShareCard")).toBeTruthy();
    tree = panel.render(view, {});
    expect(json(tree)).toContain("PNG card saved to /tmp/ai-engineer-coach-share-2026-12-20.png");
  });
});
