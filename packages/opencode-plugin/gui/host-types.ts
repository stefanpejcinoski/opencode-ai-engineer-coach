export interface AppPreferences {
  get<T>(name: string, fallback: T): T;
  set<T>(name: string, value: T): void;
}

export interface AppSystem {
  CopyText(text: string): void;
  OpenExternal(url: string): void;
  Confirm?: (options: { title: string; message?: string; confirmLabel?: string }) => Promise<boolean>;
  Prompt?: (options: { title: string; message?: string; placeholder?: string }) => Promise<string | null>;
  Toast?: (title: string, description?: string, tone?: "info" | "success" | "error") => void;
  Preferences?: AppPreferences;
}
