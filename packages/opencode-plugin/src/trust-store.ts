import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { TrustMemento } from "./core/rule-trust";

export function getRuleTrustPath(): string {
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
  return path.join(home, ".ai-engineer-coach", "rule-trust.json");
}

/** File-backed Memento for personal/project rule trust approvals. */
export function createFileTrustStore(filePath = getRuleTrustPath()): TrustMemento {
  const read = (): Record<string, unknown> => {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as unknown;
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  };
  return {
    get<T>(key: string, defaultValue: T): T {
      const data = read();
      return key in data ? (data[key] as T) : defaultValue;
    },
    update(key: string, value: unknown): Promise<void> {
      const data = read();
      data[key] = value;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf-8");
      return Promise.resolve();
    },
  };
}
