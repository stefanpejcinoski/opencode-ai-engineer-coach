import type { AppPreferences, AppSystem } from "./host-types";

export interface HostStoreValue<T> {
  Get(): T;
  Set(value: T): void;
}

export interface HostStore {
  Value<T>(name: string, defaultValue: T): HostStoreValue<T>;
}

export interface HostDialog {
  ConfirmAsync(opts: {
    title: string;
    body?: string;
    confirmLabel?: string;
    destructive?: boolean;
  }): Promise<boolean>;
  PromptAsync(opts: {
    title: string;
    body?: string;
    initial?: string;
    placeholder?: string;
  }): Promise<string | null | undefined>;
}

export interface HostToast {
  Info(title: string, description?: string): unknown;
  Success(title: string, description?: string): unknown;
  Error(title: string, description?: string): unknown;
}

export interface HostSystemService {
  CopyText(text: string): void;
  OpenExternal(url: string): void;
}

const PREFERENCES_KEY = "ai-engineer-coach.preferences.v1";

export function createPreferences(store?: HostStore): AppPreferences | undefined {
  if (!store) return undefined;
  const value = store.Value<Record<string, unknown>>(PREFERENCES_KEY, {});
  return {
    get<T>(name: string, fallback: T): T {
      const data = value.Get();
      return data && typeof data === "object" && name in data ? (data[name] as T) : fallback;
    },
    set<T>(name: string, next: T): void {
      const data = value.Get();
      const base = data && typeof data === "object" && !Array.isArray(data) ? data : {};
      value.Set({ ...base, [name]: next });
    },
  };
}

export function createHostSystem(sources: {
  system: HostSystemService & Partial<AppSystem>;
  store?: HostStore;
  dialog?: HostDialog;
  toast?: HostToast;
}): AppSystem {
  const preferences = createPreferences(sources.store) ?? sources.system.Preferences;
  const dialog = sources.dialog;
  const toast = sources.toast;
  return {
    CopyText: (text) => sources.system.CopyText(text),
    OpenExternal: (url) => sources.system.OpenExternal(url),
    ...(preferences ? { Preferences: preferences } : {}),
    ...(dialog
      ? {
          Confirm: (opts: { title: string; message?: string; confirmLabel?: string }) =>
            dialog.ConfirmAsync({
              title: opts.title,
              ...(opts.message ? { body: opts.message } : {}),
              ...(opts.confirmLabel ? { confirmLabel: opts.confirmLabel } : {}),
            }),
          Prompt: async (opts: { title: string; message?: string; placeholder?: string }) => {
            const result = await dialog.PromptAsync({
              title: opts.title,
              ...(opts.message ? { body: opts.message } : {}),
              ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
            });
            return result ?? null;
          },
        }
      : sources.system.Confirm
        ? { Confirm: sources.system.Confirm, Prompt: sources.system.Prompt }
        : {}),
    ...(toast
      ? {
          Toast: (title: string, description?: string, tone?: "info" | "success" | "error") => {
            if (tone === "success") toast.Success(title, description);
            else if (tone === "error") toast.Error(title, description);
            else toast.Info(title, description);
          },
        }
      : sources.system.Toast
        ? { Toast: sources.system.Toast }
        : {}),
  };
}
