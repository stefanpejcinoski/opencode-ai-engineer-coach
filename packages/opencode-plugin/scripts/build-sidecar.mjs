#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(pluginRoot, "../..");

const result = spawnSync("cargo", ["build", "--release", "-p", "coach-sidecar"], {
  cwd: repoRoot,
  stdio: "inherit",
});
if (result.error) {
  console.error(`failed to run cargo: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`cargo build failed with status ${result.status}`);
  process.exit(result.status ?? 1);
}

const binary = process.platform === "win32" ? "coach-sidecar.exe" : "coach-sidecar";
const built = path.join(repoRoot, "target", "release", binary);
if (!fs.existsSync(built)) {
  console.error(`built sidecar binary missing: ${built}`);
  process.exit(1);
}

const destDir = path.join(pluginRoot, "bin");
const dest = path.join(destDir, binary);
fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(built, dest);
if (process.platform !== "win32") fs.chmodSync(dest, 0o755);
console.log(`installed ${dest}`);
