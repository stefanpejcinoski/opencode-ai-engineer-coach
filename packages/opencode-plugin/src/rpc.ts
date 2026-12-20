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
          engineVersion: { type: "string" },
        },
        required: ["protocolVersion", "engineVersion"],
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
          },
          required: ["id", "name"],
          additionalProperties: false,
        },
      },
    },
    getDashboardData: filterMethod,
    getOutputData: filterMethod,
    setTokenBudget: { input: anyInput, output: anyObject },
    getPatternsData: filterMethod,
    getAntiPatterns: filterMethod,
    getRecommendations: { input: anyInput, output: anyArray },
    getTimelineData: filterMethod,
    getCuriosity: filterMethod,
    getContextHealth: filterMethod,
    getWorkspaceContextSessions: { input: anyInput, output: anyObject },
    getImageGallery: filterMethod,
    getInsights: filterMethod,
    getFlowState: filterMethod,
    getWorkflowOptimization: filterMethod,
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
    exportShareCard: { input: anyInput, output: anyObject },
    compileNlRule: { input: anyInput, output: anyObject },
    generateLearningQuiz: { input: anyInput, output: anyObject },
    generateLearningResources: { input: anyInput, output: anyObject },
    explainRule: { input: anyInput, output: anyObject },
    reviewContextFiles: { input: anyInput, output: anyObject },
    discoverCatalog: { input: anyInput, output: anyObject },
    installCatalogItem: { input: anyInput, output: anyObject },
    getRuleTrust: { input: anyInput, output: anyObject },
    approveRuleFile: { input: anyInput, output: anyObject },
    rejectRuleFile: { input: anyInput, output: anyObject },
    revokeRuleFile: { input: anyInput, output: anyObject },
    updateRuleThreshold: { input: anyInput, output: anyObject },
    getRuleCoverage: { input: anyInput, output: anyObject },
    getSdlcToolAnalysis: { input: anyInput, output: anyObject },
    getSdlcRepoScan: { input: anyInput, output: anyObject },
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
