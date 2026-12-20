import { asFiniteNumber } from "./format";

export type NativeColor =
  | "accent"
  | "status-success"
  | "status-warning"
  | "status-danger"
  | "status-info"
  | "border-weak"
  | "surface-1"
  | "surface-2"
  | "text-strong"
  | "text-weak"
  | "text-weaker"
  | "bg-base"
  | `#${string}`;

export interface NativeShape {
  kind: "line" | "polyline" | "polygon" | "rect" | "circle" | "arc" | "path";
  from?: number[];
  to?: number[];
  points?: number[][];
  closed?: boolean;
  rect?: number[];
  radius?: number | number[];
  center?: number[];
  startAngle?: number;
  endAngle?: number;
  d?: string;
  fill?: NativeColor;
  color?: NativeColor;
  width?: number;
  stroke?: NativeColor;
  strokeWidth?: number;
  cap?: "butt" | "round" | "square";
  join?: "miter" | "round" | "bevel";
}

/** ui.chart has no axis formatter, so scale token/LoC series and name the unit in the title/legend. */
export function chartScale(values: number[]): { divisor: number; suffix: "K" | "M" | "B" | "" } {
  const max = Math.max(0, ...values.map((value) => Math.abs(asFiniteNumber(value))));
  if (max >= 1_000_000_000) return { divisor: 1_000_000_000, suffix: "B" };
  if (max >= 1_000_000) return { divisor: 1_000_000, suffix: "M" };
  if (max >= 1_000) return { divisor: 1_000, suffix: "K" };
  return { divisor: 1, suffix: "" };
}

export function scaleChartValue(value: number, divisor: number): number {
  if (!Number.isFinite(divisor) || divisor <= 0) return asFiniteNumber(value);
  return Math.round((asFiniteNumber(value) / divisor) * 100) / 100;
}

export function ringShapes(
  percent: number,
  opts: { size?: number; stroke?: number; color?: NativeColor; track?: NativeColor } = {},
): NativeShape[] {
  const size = opts.size ?? 100;
  const stroke = Math.max(1, opts.stroke ?? 8);
  const radius = Math.max(0, (size - stroke) / 2);
  const center = [size / 2, size / 2];
  const clamped = Math.max(0, Math.min(100, asFiniteNumber(percent)));
  const shapes: NativeShape[] = [
    { kind: "circle", center, radius, stroke: opts.track ?? "border-weak", strokeWidth: stroke },
  ];
  if (clamped > 0) {
    shapes.push({
      kind: "arc",
      center,
      radius,
      startAngle: -Math.PI / 2,
      endAngle: -Math.PI / 2 + (clamped / 100) * Math.PI * 2,
      stroke: opts.color ?? "accent",
      strokeWidth: stroke,
      cap: "round",
    });
  }
  return shapes;
}

export function sparklineShapes(
  values: number[],
  opts: { width?: number; height?: number; color?: NativeColor; stroke?: number } = {},
): NativeShape[] {
  const finite = values.map((value) => asFiniteNumber(value));
  if (finite.length === 0) return [];
  const width = opts.width ?? 120;
  const height = opts.height ?? 28;
  const pad = 2;
  const min = Math.min(...finite);
  const max = Math.max(...finite);
  const span = max - min || 1;
  const points = finite.map((value, index) => {
    if (finite.length === 1) return [width / 2, height / 2];
    const x = pad + (index / (finite.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return [x, y];
  });
  return [
    {
      kind: "polyline",
      points,
      closed: false,
      color: opts.color ?? "accent",
      width: opts.stroke ?? 1.5,
    },
  ];
}
