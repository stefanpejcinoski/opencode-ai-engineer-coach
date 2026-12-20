---
id: no-skills
name: No Skills Usage
group: tool-mastery
severity: low
scope: requests
requiresIdeContext: true
version: 1
tags: [tools, skills, domain]
thresholds:
  minReqs: 50
---

# Description
Detects when no requests use OpenCode skills, missing out on specialized domain knowledge.

# When Triggered
No requests use OpenCode skills. Skills provide specialized domain knowledge beyond general coding.

# How to Improve
Explore available skills in OpenCode. Skills can help with specific frameworks, cloud providers, and development workflows.

# Examples
Skills extend OpenCode with domain expertise
Add skills to your OpenCode configuration for reusable domain knowledge

# Detection Logic
```detect
scan: requests
match: skillsUsed.length == 0
aggregate: count
check: count == total AND total > thresholds.minReqs
```
