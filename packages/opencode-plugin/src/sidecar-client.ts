import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";

export function resolveSidecarPath(
  pluginRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  if (env.AICOACH_SIDECAR_BIN) return env.AICOACH_SIDECAR_BIN;
  const binary = platform === "win32" ? "coach-sidecar.exe" : "coach-sidecar";
  return path.join(pluginRoot, "bin", binary);
}

export interface SidecarClientOptions {
  binPath: string;
  env?: NodeJS.ProcessEnv;
  requestTimeoutMs?: number;
}

type NotificationHandler = (method: string, params: unknown) => void;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

const DEFAULT_TIMEOUT_MS = 30_000;

export class SidecarClient {
  private readonly binPath: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly requestTimeoutMs: number;
  private child?: ChildProcessWithoutNullStreams;
  private nextId = 0;
  private buffer = "";
  private readonly pending = new Map<number, PendingRequest>();
  private readonly notificationHandlers: NotificationHandler[] = [];
  private disposed = false;

  constructor(
    opts: SidecarClientOptions,
    private readonly spawnFn: typeof spawn = spawn,
  ) {
    this.binPath = opts.binPath;
    this.env = opts.env ?? process.env;
    this.requestTimeoutMs = opts.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  start(): void {
    if (this.child || this.disposed) return;
    const child = this.spawnFn(this.binPath, [], {
      env: this.env,
      stdio: ["pipe", "pipe", "pipe"],
    }) as ChildProcessWithoutNullStreams;
    this.child = child;

    const failPending = (message: string) => {
      if (this.child !== child) return;
      this.child = undefined;
      this.buffer = "";
      for (const [id, pending] of this.pending) {
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(new Error(message));
      }
    };

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (this.child === child) this.onStdout(chunk);
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      if (this.child === child) console.error(chunk.replace(/\n$/, ""));
    });
    child.stdin.on("error", (error) => failPending(`sidecar stdin error: ${error.message}`));
    child.on("error", (error) => failPending(`sidecar error: ${error.message}`));
    child.on("exit", (code, signal) =>
      failPending(`sidecar exited (code ${code}, signal ${signal})`),
    );
  }

  request<T>(method: string, params?: unknown, timeoutMs = this.requestTimeoutMs): Promise<T> {
    if (this.disposed) return Promise.reject(new Error("sidecar client disposed"));
    this.start();
    const child = this.child;
    if (!child || !child.stdin.writable) {
      return Promise.reject(new Error("sidecar is not running"));
    }

    const id = ++this.nextId;
    const message =
      params === undefined ? { jsonrpc: "2.0", id, method } : { jsonrpc: "2.0", id, method, params };

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`sidecar request ${method} timeout after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      child.stdin.write(JSON.stringify(message) + "\n", (error) => {
        if (!error) return;
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(error);
      });
    });
  }

  onNotification(handler: NotificationHandler): void {
    this.notificationHandlers.push(handler);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
      pending.reject(new Error("sidecar client disposed"));
    }
    const child = this.child;
    this.child = undefined;
    this.buffer = "";
    if (child) {
      child.stdin.end();
      child.kill();
    }
  }

  private onStdout(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).replace(/\r$/, "");
      this.buffer = this.buffer.slice(newline + 1);
      if (line.trim()) this.handleLine(line);
      newline = this.buffer.indexOf("\n");
    }
  }

  private handleLine(line: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      console.error(`sidecar sent invalid JSON: ${line}`);
      return;
    }
    if (typeof parsed !== "object" || parsed === null) return;
    const message = parsed as {
      id?: unknown;
      result?: unknown;
      error?: { code?: number; message?: string };
      method?: unknown;
      params?: unknown;
    };

    if (typeof message.id === "number" && ("result" in message || "error" in message)) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.error) {
        const error = new Error(message.error.message ?? "sidecar RPC error") as Error & {
          code?: number;
        };
        error.code = message.error.code;
        pending.reject(error);
      } else {
        pending.resolve(message.result);
      }
      return;
    }

    if (typeof message.method === "string") {
      for (const handler of this.notificationHandlers) {
        handler(message.method, message.params);
      }
    }
  }
}
