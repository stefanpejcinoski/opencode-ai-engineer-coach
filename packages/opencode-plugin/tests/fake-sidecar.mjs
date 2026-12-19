#!/usr/bin/env node
import readline from "node:readline";

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function respond(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = req;
  switch (method) {
    case "slow":
      setTimeout(() => respond(id, { method, params }), 80);
      break;
    case "fast":
      setTimeout(() => respond(id, { method, params }), 5);
      break;
    case "sync":
      send({
        jsonrpc: "2.0",
        method: "progress",
        params: { phase: 2, pct: 50, detail: "Halfway" },
      });
      respond(id, { sessions: 3 });
      break;
    case "chunked": {
      const line = JSON.stringify({ jsonrpc: "2.0", id, result: { chunked: true } });
      process.stdout.write(line.slice(0, 10));
      setTimeout(() => process.stdout.write(line.slice(10) + "\n"), 5);
      break;
    }
    case "fail":
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: fail" } });
      break;
    case "hang":
      break;
    case "exit":
      process.exit(0);
      break;
    case "log":
      process.stderr.write("sidecar log line\n");
      respond(id, { ok: true });
      break;
    default:
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
});
