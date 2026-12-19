// Minimal GUI contract declarations used by gui/init.ts and gui/dashboard-view.ts.
// The full contract lives in @opencode/plugin/gui-experimental/opencode.d.ts.

type SemanticToken = "surface-1" | "border-weak" | "text-weak" | "status-danger";
type Color = SemanticToken | `#${string}`;
type FontWeight = "regular" | "medium" | "semibold" | "bold" | number;
type UiSize = number | "full" | `${number}%`;
type UiAlign = "start" | "center" | "end" | "stretch";
type MemoVersion = string | number | boolean | null | undefined;

interface UiNode {
  readonly __opencodeBrand: "UiNode";
}

type UiChild = UiNode | string | number | null | undefined | false;

interface UiLayoutProps {
  key?: string;
  w?: UiSize;
  h?: UiSize;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  grow?: number;
  shrink?: boolean;
  pad?: number;
  px?: number;
  py?: number;
  m?: number;
  mx?: number;
  my?: number;
  mt?: number;
  mr?: number;
  mb?: number;
  ml?: number;
  center?: boolean;
  gap?: number;
  align?: UiAlign;
  justify?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  fill?: Color;
  border?: Color;
  borderWidth?: number;
  radius?: number;
}

interface UiBoxProps extends UiLayoutProps {}

interface UiFrameProps extends UiLayoutProps {
  direction?: "col" | "row" | "box";
}

interface UiSpacerProps {
  grow?: number;
}

interface UiTextProps extends UiLayoutProps {
  size?: number;
  weight?: FontWeight;
  color?: Color;
  textAlign?: "start" | "center" | "end";
}

interface UiButtonProps extends UiLayoutProps {
  text?: string;
  variant?: "neutral" | "contrast" | "primary" | "ghost" | "ghost-muted" | "outline" | "danger" | "submit";
  disabled?: boolean;
  loading?: boolean;
  onPress?: () => void;
}

interface UiProgressBarProps {
  indeterminate?: boolean;
  label?: string;
  value?: number;
  max?: number;
  tone?: "accent" | "success" | "warning" | "danger" | "neutral";
  height?: number;
}

interface UiTableColumn {
  key: string;
  title: string;
  width?: UiSize;
  minW?: number;
  align?: "start" | "center" | "end";
  mono?: boolean;
  sortable?: boolean;
}

interface UiTableProps {
  grow?: number;
  columns: UiTableColumn[];
  rows: readonly Record<string, string | number | boolean | null | undefined>[];
  rowKey?: string;
  stickyHeader?: boolean;
  striped?: boolean;
  compact?: boolean;
}

interface View {
  readonly dark: boolean;
  readonly reducedMotion: boolean;
  Memo(key: string, version: MemoVersion, build: () => UiNode | null | undefined): UiNode | null;
}

interface ScriptSignal<T extends unknown[] = []> {
  Fire(...args: T): void;
  Version(): number;
}

interface TaskHandle {
  cancel(): void;
}

interface TaskLibrary {
  spawn<A extends unknown[], R = unknown>(callback: (...args: A) => R, ...args: A): TaskHandle;
}

declare const task: TaskLibrary;

interface Contribution {
  Withdraw(): void;
  Refresh(): void;
}

interface PanelProps {
  sessionId: string;
  directory: string;
  active: boolean;
  placement: "side" | "mobile";
  width: number;
  height: number;
}

interface PanelSpec {
  id: string;
  title: string;
  render: (view: View, props: PanelProps) => UiNode | null | undefined;
}

interface WindowSpec {
  id: string;
  title: string;
  width: number;
  height: number;
  minWidth?: number;
  minHeight?: number;
  render: (view: View) => UiNode | null | undefined;
}

interface TitlebarItemView {
  label: string;
  title?: string;
  busy?: boolean;
}

interface TitlebarItemSpec {
  id: string;
  alwaysInTitlebar?: boolean;
  show: () => TitlebarItemView | null | undefined;
  run?: () => void;
}

interface CommandSpec {
  id: string;
  title: string;
  slash?: { name: string };
  run: (input?: string) => unknown;
}

interface ServerRpcResponse {
  ok: boolean;
  json?: unknown;
  error?: string;
}

interface ServerService {
  IsLocal(): boolean;
  RpcAsync: (
    rpcId: string,
    method: string,
    input?: Record<string, unknown>,
  ) => Promise<ServerRpcResponse>;
}

interface LayoutService {
  TogglePanel(panelId: string): void;
}

interface WindowsService {
  Open(id: string): void;
}

interface SessionsService {
  Routed(): object | null;
}

interface WindowContext {
  CreateSignal<T extends unknown[] = []>(): ScriptSignal<T>;
  GetService(name: "Server"): ServerService;
  GetService(name: "Layout"): LayoutService;
  GetService(name: "Windows"): WindowsService;
  GetService(name: "Sessions"): SessionsService;
  AddPanel(spec: PanelSpec): Contribution;
  AddWindow(spec: WindowSpec): Contribution;
  AddTitlebarItem(spec: TitlebarItemSpec): Contribution;
  AddCommand(spec: CommandSpec): Contribution;
}

interface PluginHalf {
  readonly __opencodeBrand: "PluginHalf";
}

declare module "@opencode/ui" {
  const ui: {
    frame(props: UiFrameProps, children?: UiChild[]): UiNode;
    col(props: UiBoxProps, children?: UiChild[]): UiNode;
    row(props: UiBoxProps, children?: UiChild[]): UiNode;
    text(content: string | number, props?: UiTextProps): UiNode;
    button(props: UiButtonProps): UiNode;
    table(props: UiTableProps): UiNode;
    progressBar(props: UiProgressBarProps): UiNode;
    spacer(props?: UiSpacerProps): UiNode;
  };
  export default ui;
}
