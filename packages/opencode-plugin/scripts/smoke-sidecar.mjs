#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(pluginRoot, "../..");
const fixtures = path.join(repoRoot, "fixtures");
const binary = path.join(
  pluginRoot,
  "bin",
  process.platform === "win32" ? "coach-sidecar.exe" : "coach-sidecar",
);

if (!fs.existsSync(binary)) {
  console.error(`missing sidecar binary: ${binary}\nrun "npm run build:sidecar" first`);
  process.exit(1);
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

const home = fs.mkdtempSync(path.join(os.tmpdir(), "coach-smoke-"));
try {
  // Fixtures put opencode.db and legacy storage/ in one base where DB wins; seed HOME
  // with the legacy tree so discovery finds both sources and produces the 2-session golden.
  copyDir(
    path.join(fixtures, "opencode", "storage"),
    path.join(home, ".local", "share", "opencode", "storage"),
  );

  const env = { ...process.env, XDG_DATA_HOME: fixtures, HOME: home };
  delete env.LOCALAPPDATA;
  delete env.USERPROFILE;

  const requests = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
    { jsonrpc: "2.0", id: 2, method: "sync", params: {} },
    { jsonrpc: "2.0", id: 3, method: "getStats", params: {} },
    { jsonrpc: "2.0", id: 4, method: "getWorkspaces", params: {} },
    { jsonrpc: "2.0", id: 5, method: "getHarnesses", params: {} },
  ];

  const child = spawn(binary, [], { env, stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));

  const timeout = setTimeout(() => {
    child.kill();
    console.error("smoke timed out waiting for sidecar");
    process.exit(1);
  }, 15_000);

  const exited = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code, signal) => resolve({ code, signal }));
  });
  for (const request of requests) child.stdin.write(JSON.stringify(request) + "\n");
  child.stdin.end();

  const { code, signal } = await exited;
  clearTimeout(timeout);
  if (code !== 0) {
    console.error(`sidecar exited with code ${code}, signal ${signal}\n${stderr}`);
    process.exit(1);
  }

  const messages = stdout
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  for (const message of messages) assert.equal(message.jsonrpc, "2.0");

  const response = (id) => {
    const match = messages.find((m) => m.id === id && !m.method);
    assert.ok(match, `missing response for id ${id}: ${stdout}`);
    assert.equal(match.error, undefined, `error for id ${id}: ${JSON.stringify(match.error)}`);
    return match.result;
  };

  const golden = JSON.parse(fs.readFileSync(path.join(fixtures, "golden", "thin-slice.json"), "utf8"));
  assert.equal(response(1).protocolVersion, 1);
  assert.equal(response(2).sessions, golden.stats.totalSessions);
  assert.deepEqual(response(3), golden.stats);
  assert.deepEqual(response(4), golden.workspaces);
  assert.deepEqual(response(5), golden.harnesses);
  console.log("smoke ok: sidecar responses match fixtures/golden/thin-slice.json");
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}
