import { Rpc } from "@opencode/plugin/rpc";

const emptyInput = {
  type: "object",
  properties: {},
  additionalProperties: false,
} as const;

const anyInput = {
  type: "object",
  additionalProperties: true,
} as const;

const anyObject = {
  type: "object",
} as const;

const anyArray = {
  type: "array",
} as const;

const filterMethod = {
  input: anyInput,
  output: anyObject,
} as const;

export const CoachRpc = Rpc.define({
  id: "ai-engineer-coach",
  methods: {
    initialize: {
      input: emptyInput,
      output: {
        type: "object",
        properties: {
          protocolVersion: { type: "number" },
          sidecarVersion: { type: "string" },
        },
        required: ["protocolVersion", "sidecarVersion"],
        additionalProperties: false,
      },
    },
    sync: {
      input: anyInput,
      output: {
        type: "object",
        properties: {
          sessions: { type: "number" },
        },
        required: ["sessions"],
        additionalProperties: false,
      },
    },
    getStats: {
      input: anyInput,
      output: {
        type: "object",
        properties: {
          totalSessions: { type: "number" },
          totalWorkspaces: { type: "number" },
          totalRequests: { type: "number" },
        },
        required: ["totalSessions", "totalWorkspaces", "totalRequests"],
        additionalProperties: false,
      },
    },
    getWorkspaces: {
      input: anyInput,
      output: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            recent: { type: "boolean" },
            harnesses: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["id", "name"],
          additionalProperties: false,
        },
      },
    },
    getHarnesses: {
      input: anyInput,
      output: {
        type: "array",
        items: { type: "string" },
      },
    },
    getDashboardData: filterMethod,
    getOutputData: filterMethod,
    getPatternsData: filterMethod,
    getAntiPatterns: filterMethod,
    getRecommendations: { input: anyInput, output: anyArray },
    getTimelineData: filterMethod,
    getCuriosity: filterMethod,
    getContextHealth: filterMethod,
    getImageGallery: filterMethod,
    getInsights: filterMethod,
    getFlowState: filterMethod,
    getWorkflowOptimization: filterMethod,
    getHarnessComparison: filterMethod,
    getSessions: { input: anyInput, output: anyObject },
    getSessionDetail: { input: anyInput, output: anyObject },
    getRules: { input: anyInput, output: anyArray },
    getRuleSource: { input: anyInput, output: anyObject },
    saveRule: { input: anyInput, output: anyObject },
    testRule: { input: anyInput, output: anyObject },
    evaluateExpression: { input: anyInput, output: anyObject },
    getFieldSchema: { input: anyInput, output: anyArray },
    getFunctionCatalog: { input: anyInput, output: anyArray },
    getMetricPrimitives: { input: anyInput, output: anyArray },
    getMetricList: { input: anyInput, output: anyArray },
    getDataExplorerFields: { input: anyInput, output: anyObject },
    getDataExplorer: { input: anyInput, output: anyObject },
    getLevelUpData: filterMethod,
    getSummaryExport: { input: anyInput, output: anyObject },
    compileNlRule: { input: anyInput, output: anyObject },
    getCapabilities: { input: anyInput, output: anyObject },
  },
  events: {
    progress: {
      schema: {
        type: "object",
        properties: {
          phase: { type: "number" },
          pct: { type: "number" },
          detail: { type: "string" },
        },
        required: ["phase", "pct", "detail"],
        additionalProperties: false,
      },
    },
  },
});
