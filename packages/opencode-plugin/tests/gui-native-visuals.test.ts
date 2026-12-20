import { describe, expect, it } from "vitest";
import { chartScale, ringShapes, scaleChartValue, sparklineShapes } from "../gui/native-visuals";

describe("native visual helpers", () => {
  it("scales chart values into K/M/B units", () => {
    expect(chartScale([0, 999])).toEqual({ divisor: 1, suffix: "" });
    expect(chartScale([0, 1500])).toEqual({ divisor: 1_000, suffix: "K" });
    expect(chartScale([0, 2_500_000])).toEqual({ divisor: 1_000_000, suffix: "M" });
    expect(chartScale([0, 1_200_000_000])).toEqual({ divisor: 1_000_000_000, suffix: "B" });
    expect(scaleChartValue(1_500_000, 1_000_000)).toBe(1.5);
    expect(scaleChartValue(446_949_176, 1_000_000_000)).toBe(0.45);
    expect(scaleChartValue(7, 0)).toBe(7);
  });

  it("builds a clamped ring shape with a track and progress arc", () => {
    const half = ringShapes(50, { size: 100, stroke: 8 });
    expect(half).toHaveLength(2);
    expect(half[0]).toMatchObject({ kind: "circle", center: [50, 50], radius: 46, stroke: "border-weak" });
    expect(half[1]).toMatchObject({ kind: "arc", center: [50, 50], radius: 46, cap: "round" });
    expect((half[1].endAngle as number) - (half[1].startAngle as number)).toBeCloseTo(Math.PI, 5);

    expect(ringShapes(0)).toHaveLength(1);
    expect(ringShapes(-20)).toHaveLength(1);
    expect(ringShapes(200)).toHaveLength(2);
    expect((ringShapes(200)[1].endAngle as number) - (ringShapes(200)[1].startAngle as number)).toBeCloseTo(Math.PI * 2, 5);
  });

  it("builds bounded sparkline points for empty, single, and multi-point series", () => {
    expect(sparklineShapes([])).toEqual([]);
    const one = sparklineShapes([5], { width: 100, height: 20 });
    expect(one[0].points).toEqual([[50, 10]]);
    const many = sparklineShapes([0, 10, 5], { width: 100, height: 20 });
    expect(many[0].points).toHaveLength(3);
    for (const [x, y] of many[0].points ?? []) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(20);
    }
    expect(many[0].points?.[0][1]).toBeGreaterThan(many[0].points?.[1][1] as number);
  });
});
