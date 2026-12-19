import { Rpc } from "@opencode/plugin/rpc";

const emptyInput = {
  type: "object",
  properties: {},
  additionalProperties: false,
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
      input: emptyInput,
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
      input: emptyInput,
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
      input: emptyInput,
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
      input: emptyInput,
      output: {
        type: "array",
        items: { type: "string" },
      },
    },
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
