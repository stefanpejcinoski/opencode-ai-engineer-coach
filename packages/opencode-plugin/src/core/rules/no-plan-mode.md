---
id: no-plan-mode
name: Never Uses Plan Mode
group: tool-mastery
severity: medium
scope: requests
version: 2
tags: [tools, planning, agent]
thresholds:
  minReqs: 30
  agentRate: 0.3
---

# Description
Detects heavy agentic usage with no use of plan mode, which helps the agent understand scope before implementation. Only OpenCode requests that log an agent mode are evaluated. Agentic requests are those in build mode or with a custom agent; plan mode and /plan count as planning.

# When Triggered
{{extra.agenticReqs}} agentic requests but no use of plan mode. Jumping straight to implementation often leads to wrong approaches.

# How to Improve
Use plan mode (or /plan) before complex tasks. Planning helps the agent understand scope, break down work, and avoid wasted iterations.

# Examples
Switch to Plan mode in the mode picker before starting large features
Use /plan to outline an approach before coding
Plan first, then switch to Agent mode to execute

# Detection Logic
```detect
scan: requests
match: matches(harness, "^OpenCode$") AND NOT matches(agentMode, "(?i)^(ask|edit|chat|plan)?$")
aggregate: count
planLoggedReqs: countWhere(all, "harness", "matches", "^OpenCode$")
agentRatio: count / planLoggedReqs
planUsage: someWhere(all, "slashCommand", "plan") OR someWhere(all, "agentMode", "matches", "(?i)^plan$")
agenticReqs: count
emitTotal: planLoggedReqs
check: planUsage == 0 AND planLoggedReqs >= thresholds.minReqs AND agentRatio >= thresholds.agentRate
```

# Tests
```test
{harness: "OpenCode", agentName: "build", agentMode: "build"} -> triggered
{harness: "OpenCode", agentName: "OpenCode", agentMode: ""} -> clean
{harness: "OpenCode", agentName: "OpenCode", agentMode: "plan"} -> clean
{harness: "OpenCode", agentName: "OpenCode", agentMode: "build", slashCommand: "plan"} -> clean
```
