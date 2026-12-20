import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoachService } from "../src/coach-service";
import {
  clearCatalogCache,
  discoverCatalog,
  installCatalogItem,
} from "../src/extensions";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const legacyDb = path.join(repoRoot, "fixtures/opencode/opencode.db");

function ruleMarkdown(id: string): string {
  return `---
id: ${id}
name: Extension Test Rule
group: prompt-quality
severity: medium
scope: requests
version: 1
thresholds:
  minReqs: 1
---

# Description
Test rule.

# When Triggered
{{count}} matched.

# How to Improve
Keep prompts focused.

# Examples
"{{message}}"

# Detection Logic
\`\`\`detect
scan: requests
match: messageLength > 0
aggregate: count
check: count >= thresholds.minReqs
\`\`\`
`;
}

function copyFixtureDb(home: string): string {
  const dir = path.join(home, ".local", "share", "opencode");
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, "opencode.db");
  fs.copyFileSync(legacyDb, target);
  return target;
}

function fixtureService(extra: { sources?: string[]; workspaceRoots?: string[]; downloadDir?: string; trustFile?: string } = {}) {
  const service = new CoachService({
    sources: extra.sources ?? [legacyDb],
    workspaceRoots: extra.workspaceRoots ?? [],
    downloadDir: extra.downloadDir,
    trustFile: extra.trustFile,
  });
  service.sync();
  return service;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearCatalogCache();
});

describe("LLM generation flows", () => {
  it("generates quizzes, resources, rule drafts, explanations, and context reviews with the configured model", async () => {
    const service = fixtureService();
    service.setLlmAvailable(true);
    service.setLlmGenerator(async (prompt) => {
      if (prompt.includes("multiple-choice quiz")) {
        return JSON.stringify({
          items: [
            {
              question: "Which file stores project conventions?",
              choices: ["AGENTS.md", "README.bin", "cache.db", "lock.json"],
              correctIndex: 0,
              explanation: "AGENTS.md is read by OpenCode.",
              difficulty: "easy",
              topic: "context",
            },
          ],
        });
      }
      if (prompt.includes("learning resources")) {
        return JSON.stringify({
          items: [
            {
              title: "OpenCode Docs",
              url: "https://opencode.ai/docs/",
              type: "Concept",
              reason: "Covers OpenCode configuration.",
            },
          ],
        });
      }
      if (prompt.includes("Explain in 2-3 concise sentences")) {
        return "Short prompts lack context, so describe intent and constraints.";
      }
      if (prompt.includes("rule markdown file")) {
        return `\`\`\`markdown\n${ruleMarkdown("llm-rule")}\n\`\`\``;
      }
      if (prompt.includes("Review OpenCode context/instruction files") || prompt.includes("context/instruction files")) {
        return JSON.stringify({
          items: [
            {
              workspaceId: "alpha",
              overallGrade: "B",
              overallScore: 78,
              categoryScores: { clarity: 80, specificity: 75, structure: 80, completeness: 70, staleness: 80, redundancy: 80, actionability: 80 },
              findings: [{ category: "clarity", severity: "good", file: "AGENTS.md", finding: "Clear purpose", suggestion: "Keep it concise" }],
              summary: "Solid context files.",
            },
          ],
        });
      }
      return "{}";
    });

    const quiz = await service.generateLearningQuiz({ difficulty: "easy" });
    expect(quiz.usedLlm).toBe(true);
    expect(quiz.questions[0]).toMatchObject({ correctIndex: 0, topic: "context" });

    const resources = await service.generateLearningResources({});
    expect(resources.usedLlm).toBe(true);
    expect(resources.resources[0].url).toBe("https://opencode.ai/docs/");

    const compiled = await service.compileNlRule("detect short prompts", { scope: "requests" });
    expect(compiled.usedLlm).toBe(true);
    expect(compiled.valid).toBe(true);
    expect(compiled.markdown).toContain("id: llm-rule");

    const explained = await service.explainRule("lazy-prompting");
    expect(explained.ok).toBe(true);
    expect(explained.usedLlm).toBe(true);
    expect(explained.explanation).toContain("Short prompts");

    (service.getAnalyzer() as unknown as { getContextReviewPayload: () => unknown[] }).getContextReviewPayload = () => [
      {
        workspaceId: "alpha",
        workspaceName: "alpha",
        harness: "OpenCode",
        fileTree: "AGENTS.md",
        readmeSnippet: "# Alpha",
        packageSnippet: "",
        contextFiles: [{ path: "AGENTS.md", content: "# Alpha", lines: 2 }],
      },
    ];
    const reviewed = await service.reviewContextFiles({ workspaceIds: ["alpha"] });
    expect(reviewed.reviews?.[0]).toMatchObject({
      workspaceId: "alpha",
      workspaceName: "alpha",
      overallGrade: "B",
      overallScore: 78,
    });
    expect(reviewed.reviews?.[0].findings?.length).toBe(1);
  });

  it("uses local heuristics when no model is available", async () => {
    const service = fixtureService();
    const quiz = await service.generateLearningQuiz({});
    expect(quiz.usedLlm).toBe(false);
    expect(quiz.questions.length).toBeGreaterThan(0);
    const resources = await service.generateLearningResources({});
    expect(resources.usedLlm).toBe(false);
    expect(resources.resources.length).toBeGreaterThan(0);
    const explained = await service.explainRule("lazy-prompting");
    expect(explained.ok).toBe(true);
    expect(explained.usedLlm).toBe(false);
    const reviewed = await service.reviewContextFiles({ workspaceIds: ["missing"] });
    expect(reviewed.error).toBeTruthy();
  });
});

describe("Community catalog", () => {
  it("fetches, matches, and installs catalog skills, agents, and instructions in OpenCode formats", async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const text = String(url);
      if (text.endsWith("/data/skills.json")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                title: "GitHub Copilot Test Runner Skill",
                description: "Run tests for changed files, like GitHub Copilot suggests",
                category: "Copilot testing",
                skillFile: "skills/test-runner/SKILL.md",
                files: [
                  { path: "skills/test-runner/SKILL.md", size: 42 },
                  { path: "skills/test-runner/references/guide.md", size: 20 },
                  { path: "skills/test-runner/scripts/run.py", size: 15 },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (text.endsWith("/data/agents.json")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                title: "Code Reviewer",
                description: "Reviews changes for bugs",
                path: "agents/code-reviewer.agent.md",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (text.endsWith("/data/instructions.json")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                title: "Context7",
                description: "Use up-to-date docs",
                path: "instructions/context7.instructions.md",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (text.includes("raw.githubusercontent.com/github/awesome-copilot/main/skills/test-runner/SKILL.md")) {
        return new Response("# Test Runner\nRun tests.", { status: 200 });
      }
      if (text.includes("raw.githubusercontent.com/github/awesome-copilot/main/skills/test-runner/references/guide.md")) {
        return new Response("# Guide\nUse fixtures.", { status: 200 });
      }
      if (text.includes("raw.githubusercontent.com/github/awesome-copilot/main/skills/test-runner/scripts/run.py")) {
        return new Response("print('run tests')\n", { status: 200 });
      }
      if (text.includes("raw.githubusercontent.com/github/awesome-copilot/main/agents/code-reviewer.agent.md")) {
        return new Response(
          "---\nname: Code Reviewer\ndescription: Reviews changes for bugs\nmodel: [\"GPT-5\"]\ntools: [vscode/runCommand]\n---\n\nReview changes carefully.\n",
          { status: 200 },
        );
      }
      if (text.includes("raw.githubusercontent.com/github/awesome-copilot/main/instructions/context7.instructions.md")) {
        return new Response(
          "---\ndescription: Use up-to-date docs\napplyTo: '**'\n---\n\nUse Context7 for library docs.\n",
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const discovered = await discoverCatalog({
      clusters: [{ label: "run tests for changed files" }],
    });
    expect(discovered.totalScanned).toBe(3);
    expect(discovered.items.find((item) => item.kind === "skill")).toMatchObject({
      title: "AI assistant Test Runner Skill",
      path: "skills/test-runner/SKILL.md",
      files: expect.arrayContaining([expect.objectContaining({ path: "skills/test-runner/scripts/run.py" })]),
    });
    expect(JSON.stringify(discovered.items)).not.toMatch(/copilot/i);

    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "coach-catalog-"));
    try {
      const installed = await installCatalogItem({
        path: "skills/test-runner/SKILL.md",
        kind: "skill",
        title: "Test Runner Skill",
        homeDir: tmpHome,
      });
      expect(installed.ok).toBe(true);
      expect(installed.files).toBe(3);
      expect(installed.path).toBe(
        path.join(tmpHome, ".config", "opencode", "skills", "test-runner", "SKILL.md"),
      );
      const skillMd = fs.readFileSync(installed.path!, "utf-8");
      expect(skillMd).toContain("# Test Runner");
      expect(skillMd).toContain("description:");
      expect(fs.readFileSync(path.join(tmpHome, ".config/opencode/skills/test-runner/references/guide.md"), "utf-8")).toContain("Use fixtures");
      expect(fs.readFileSync(path.join(tmpHome, ".config/opencode/skills/test-runner/scripts/run.py"), "utf-8")).toContain("run tests");

      const agent = await installCatalogItem({
        path: "agents/code-reviewer.agent.md",
        kind: "agent",
        title: "Code Reviewer",
        homeDir: tmpHome,
      });
      expect(agent.ok).toBe(true);
      const agentPath = path.join(tmpHome, ".config/opencode/agents/code-reviewer.md");
      expect(agent.path).toBe(agentPath);
      const agentMd = fs.readFileSync(agentPath, "utf-8");
      expect(agentMd).toContain("description: \"Reviews changes for bugs\"");
      expect(agentMd).toContain("mode: subagent");
      expect(agentMd).toContain("Review changes carefully.");
      expect(agentMd).not.toContain("vscode/runCommand");

      const agentsPath = path.join(tmpHome, ".config/opencode/AGENTS.md");
      fs.writeFileSync(agentsPath, "# Existing guidance\n", "utf-8");
      const instruction = await installCatalogItem({
        path: "instructions/context7.instructions.md",
        kind: "instruction",
        title: "Context7",
        homeDir: tmpHome,
      });
      expect(instruction.ok).toBe(true);
      expect(instruction.path).toBe(agentsPath);
      let agentsMd = fs.readFileSync(agentsPath, "utf-8");
      expect(agentsMd).toContain("# Existing guidance");
      expect(agentsMd).toContain("## Installed instruction: Context7");
      expect(agentsMd).toContain("Use Context7 for library docs.");
      expect(agentsMd).not.toContain("applyTo");
      await installCatalogItem({
        path: "instructions/context7.instructions.md",
        kind: "instruction",
        title: "Context7",
        homeDir: tmpHome,
      });
      agentsMd = fs.readFileSync(agentsPath, "utf-8");
      expect(agentsMd.split("## Installed instruction: Context7")).toHaveLength(2);

      const invalid = await installCatalogItem({ path: "../escape.md", kind: "skill", homeDir: tmpHome });
      expect(invalid.ok).toBe(false);
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

describe("Rule trust, thresholds, coverage, SDLC and share export", () => {
  it("queues personal/project rules for explicit approval and loads only approved rules", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "coach-trust-"));
    const previousHome = process.env.HOME;
    process.env.HOME = tmp;
    const workspace = path.join(tmp, "repo");
    fs.mkdirSync(path.join(tmp, ".ai-engineer-coach", "rules"), { recursive: true });
    fs.mkdirSync(path.join(tmp, ".ai-engineer-coach", "metrics"), { recursive: true });
    fs.mkdirSync(path.join(workspace, ".ai-engineer-coach", "rules"), { recursive: true });
    const personalPath = path.join(tmp, ".ai-engineer-coach", "rules", "personal-rule.md");
    const projectPath = path.join(workspace, ".ai-engineer-coach", "rules", "project-rule.md");
    const metricPath = path.join(tmp, ".ai-engineer-coach", "metrics", "personal-metric.metric.md");
    fs.writeFileSync(personalPath, ruleMarkdown("personal-rule"), "utf-8");
    fs.writeFileSync(projectPath, ruleMarkdown("project-rule"), "utf-8");
    fs.writeFileSync(
      metricPath,
      "---\nid: personal-metric\nname: Personal Metric\nscope: requests\nversion: 1\n---\n\n# Filter\nmessageLength > 0\n\n# Metric\nratio\n",
      "utf-8",
    );
    try {
      const service = fixtureService({
        sources: [copyFixtureDb(tmp)],
        workspaceRoots: [workspace],
        trustFile: path.join(tmp, "trust.json"),
      });
      const trust = service.getRuleTrust();
      const pendingPaths = trust.pending.map((entry) => entry.filePath);
      expect(pendingPaths).toContain(personalPath);
      expect(pendingPaths).toContain(projectPath);
      expect(pendingPaths).toContain(metricPath);
      expect(trust.pending.find((entry) => entry.filePath === metricPath)?.kind).toBe("metric");
      expect(service.getRules().some((rule) => rule.id === "personal-rule")).toBe(false);
      expect(service.getRules().some((rule) => rule.id === "project-rule")).toBe(false);

      await expect(service.approveRuleFile(personalPath)).resolves.toEqual({ ok: true });
      expect(service.getRules().some((rule) => rule.id === "personal-rule")).toBe(true);
      expect(service.getRules().some((rule) => rule.id === "project-rule")).toBe(false);
      expect(service.getRuleTrust().approved.map((entry) => entry.filePath)).toContain(personalPath);

      await expect(service.rejectRuleFile(projectPath)).resolves.toEqual({ ok: true });
      expect(service.getRuleTrust().pending.some((entry) => entry.filePath === projectPath)).toBe(false);
      expect(service.getRules().some((rule) => rule.id === "project-rule")).toBe(false);
      service.sync();
      expect(service.getRuleTrust().pending.some((entry) => entry.filePath === projectPath)).toBe(false);

      fs.writeFileSync(projectPath, ruleMarkdown("project-rule-changed"), "utf-8");
      service.sync();
      expect(service.getRuleTrust().pending.some((entry) => entry.filePath === projectPath)).toBe(true);

      await expect(service.approveRuleFile(metricPath)).resolves.toEqual({ ok: true });
      expect(service.getMetricList().some((metric) => metric.id === "personal-metric")).toBe(true);
      await expect(service.revokeRuleFile(metricPath)).resolves.toEqual({ ok: true });
      expect(service.getMetricList().some((metric) => metric.id === "personal-metric")).toBe(false);
      expect(service.getRuleTrust().pending.some((entry) => entry.filePath === metricPath)).toBe(true);

      await expect(service.revokeRuleFile(personalPath)).resolves.toEqual({ ok: true });
      expect(service.getRules().some((rule) => rule.id === "personal-rule")).toBe(false);
      expect(service.getRuleTrust().pending.some((entry) => entry.filePath === personalPath)).toBe(true);
    } finally {
      process.env.HOME = previousHome;
      fixtureService({ sources: [] });
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("updates thresholds, computes rule coverage, scans SDLC repos, and exports a PNG share card", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "coach-ext-"));
    const previousHome = process.env.HOME;
    process.env.HOME = tmp;
    const workspace = path.join(tmp, "repo");
    fs.mkdirSync(path.join(workspace, ".git"), { recursive: true });
    fs.writeFileSync(path.join(workspace, ".git", "HEAD"), "ref: refs/heads/main\n", "utf-8");
    fs.writeFileSync(path.join(workspace, "package.json"), '{"name":"repo"}', "utf-8");
    fs.writeFileSync(path.join(workspace, "AGENTS.md"), "# AGENTS\n", "utf-8");
    const downloadDir = path.join(tmp, "downloads");
    try {
      const service = fixtureService({
        sources: [copyFixtureDb(tmp)],
        workspaceRoots: [workspace],
        downloadDir,
        trustFile: path.join(tmp, "trust.json"),
      });
      const coverage = service.getRuleCoverage();
      expect(coverage.rules.length).toBeGreaterThanOrEqual(45);
      expect(coverage.workspaces).toContain("alpha");
      expect(coverage.matrix["lazy-prompting"]).toBeDefined();

      const updated = await service.updateRuleThreshold("lazy-prompting", "minChars", 25);
      expect(updated.ok).toBe(true);
      expect(service.getRules().find((rule) => rule.id === "lazy-prompting")?.thresholds.minChars).toBe(25);

      const repos = service.getSdlcRepoScan().repos;
      expect(repos).toContainEqual(
        expect.objectContaining({
          workspaceName: "repo",
          isGitRepo: true,
          branch: "main",
          hasAgentsMd: true,
          hasPackageJson: true,
        }),
      );
      expect(Array.isArray(service.getSdlcToolAnalysis().mcpServers)).toBe(true);

      const exported = service.exportShareCard();
      expect(exported.ok).toBe(true);
      expect(exported.path).toBeTruthy();
      const png = fs.readFileSync(exported.path!);
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(png.length).toBeGreaterThan(1000);
    } finally {
      process.env.HOME = previousHome;
      fixtureService({ sources: [] });
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
