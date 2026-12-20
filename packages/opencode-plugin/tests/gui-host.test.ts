import { describe, expect, it, vi } from "vitest";
import { createHostSystem, createPreferences } from "../gui/host";

function fakeStore(initial: Record<string, unknown> = {}) {
  const data = { ...initial };
  return {
    data,
    Value<T>(name: string, defaultValue: T) {
      if (!(name in data)) data[name] = defaultValue;
      return {
        Get: () => data[name] as T,
        Set: (value: T) => {
          data[name] = value;
        },
      };
    },
  };
}

describe("GUI host services adapter", () => {
  it("persists preferences through the host Store without clobbering other keys", () => {
    const store = fakeStore();
    const prefs = createPreferences(store);
    expect(prefs).toBeDefined();
    expect(prefs!.get("page", "dashboard")).toBe("dashboard");
    prefs!.set("page", "rules");
    prefs!.set("contextTab", "management");
    expect(prefs!.get("page", "dashboard")).toBe("rules");
    expect(prefs!.get<string>("contextTab", "quality")).toBe("management");
    expect(store.data["ai-engineer-coach.preferences.v1"]).toEqual({
      page: "rules",
      contextTab: "management",
    });
  });

  it("maps copy/open/dialog/toast host services and degrades when optional services are absent", async () => {
    const copy = vi.fn();
    const open = vi.fn();
    const confirm = vi.fn(async (_spec: unknown) => false);
    const prompt = vi.fn(async (_spec: unknown) => null);
    const info = vi.fn();
    const success = vi.fn();
    const error = vi.fn();
    const system = createHostSystem({
      system: { CopyText: copy, OpenExternal: open },
      store: fakeStore(),
      dialog: {
        ConfirmAsync: async (spec) => {
          confirm(spec);
          return true;
        },
        PromptAsync: async (spec) => {
          prompt(spec);
          return "value";
        },
      },
      toast: { Info: info, Success: success, Error: error },
    });
    system.CopyText("hello");
    system.OpenExternal("https://example.com");
    await expect(system.Confirm!({ title: "Proceed?", message: "Body", confirmLabel: "Yes" })).resolves.toBe(true);
    expect(confirm).toHaveBeenCalledWith({ title: "Proceed?", body: "Body", confirmLabel: "Yes" });
    await expect(system.Prompt!({ title: "Name?", placeholder: "type" })).resolves.toBe("value");
    expect(prompt).toHaveBeenCalledWith({ title: "Name?", placeholder: "type" });
    system.Toast!("Saved", "path", "success");
    system.Toast!("Failed", "reason", "error");
    system.Toast!("Info", "detail");
    expect(success).toHaveBeenCalledWith("Saved", "path");
    expect(error).toHaveBeenCalledWith("Failed", "reason");
    expect(info).toHaveBeenCalledWith("Info", "detail");

    const minimal = createHostSystem({ system: { CopyText: vi.fn(), OpenExternal: vi.fn() } });
    expect(minimal.Preferences).toBeUndefined();
    expect(minimal.Confirm).toBeUndefined();
    expect(minimal.Prompt).toBeUndefined();
    expect(minimal.Toast).toBeUndefined();
  });
});
