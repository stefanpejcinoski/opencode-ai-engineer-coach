import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { PatternsData, ProjectOverviewItem } from "./data-types";
import { asFiniteNumber, formatDuration, formatNum, formatPct, sum } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, emptyState, pageHeader, section, statCard } from "./components";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HOUR_START = 7;
const FLAME_STOPS: [number, number, number][] = [
  [60, 20, 10],
  [140, 40, 10],
  [200, 80, 10],
  [240, 150, 20],
  [255, 210, 60],
  [255, 255, 160],
];

function hex2(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
}

function flameColor(t: number): `#${string}` {
  if (t <= 0) return "#1e1e1e";
  const clamped = Math.min(1, Math.max(0, t));
  const scaled = clamped * (FLAME_STOPS.length - 1);
  const idx = Math.min(FLAME_STOPS.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = FLAME_STOPS[idx];
  const b = FLAME_STOPS[idx + 1];
  const r = a[0] + (b[0] - a[0]) * frac;
  const g = a[1] + (b[1] - a[1]) * frac;
  const bl = a[2] + (b[2] - a[2]) * frac;
  return `#${hex2(r)}${hex2(g)}${hex2(bl)}`;
}

function maxOfGrid(grid: number[][] | undefined): number {
  let max = 0;
  for (const row of grid ?? []) {
    for (const value of row ?? []) max = Math.max(max, asFiniteNumber(value));
  }
  return max;
}

function heatmapView(ctx: PageContext): UiNode {
  const d = asData<PatternsData>(ctx.data);
  const heatmap = d.heatmap?.heatmap ?? [];
  const focus = d.heatmap?.focusHeatmap ?? [];
  const maxVal = Math.max(1, maxOfGrid(heatmap));
  const maxFocus = Math.max(1, maxOfGrid(focus));
  const wlb = d.workLifeBalance;
  const hours = d.hourlyDistribution?.hours ?? wlb?.hours ?? [];

  const hourHeader = ui.row({ gap: 2, align: "center" }, [
    ui.text("", { w: 34 }),
    ...Array.from({ length: 24 }, (_, i) => {
      const hour = (i + HOUR_START) % 24;
      return ui.text(String(hour), { key: `hour-${hour}`, w: 20, size: 9, color: "text-weaker", textAlign: "center" });
    }),
  ]);

  const rows = DAY_NAMES.map((dayName, dow) => {
    const row = heatmap[dow] ?? [];
    const focusRow = focus[dow] ?? [];
    return ui.row({ key: `dow-${dow}`, gap: 2, align: "center" }, [
      ui.text(dayName, { w: 34, size: 10, color: "text-weak" }),
      ...Array.from({ length: 24 }, (_, i) => {
        const hour = (i + HOUR_START) % 24;
        const v = asFiniteNumber(row[hour]);
        const f = asFiniteNumber(focusRow[hour]);
        const combined = (v / maxVal) * 0.5 + (f / maxFocus) * 0.5;
        return ui.box(
          {
            key: `cell-${dow}-${hour}`,
            w: 20,
            h: 18,
            center: true,
            radius: 2,
            fill: flameColor(combined),
            help: `${dayName} ${hour}:00 — ${v} prompt(s), ${Math.round(f)}% focus`,
          },
          [ui.text(v > 0 ? String(v) : "", { size: 9, color: "#ffffff" })],
        );
      }),
    ]);
  });

  const wlbCards = wlb
    ? ui.row({ gap: 12, wrap: true, align: "stretch" }, [
        statCard("Work-life score", Math.round(asFiniteNumber(wlb.score))),
        statCard("Longest streak", `${wlb.maxStreak ?? 0}d`),
        statCard("Longest break", `${wlb.maxBreak ?? 0}d`),
        statCard("Weekend share", formatPct((wlb.weekendRatio ?? 0) * 100)),
        statCard("Avg day span", `${(wlb.avgSpanHours ?? 0).toFixed(1)}h`, {
          sub: `${(wlb.avgStartHour ?? 0).toFixed(1)}h → ${(wlb.avgEndHour ?? 0).toFixed(1)}h`,
        }),
      ])
    : null;

  return ui.col({ gap: 12 }, [
    wlbCards,
    ui.text("Work Hours heatmap (prompts you typed; rows Sun–Sat, hours 7→6)", { size: 12, color: "text-weak" }),
    ui.frame({ direction: "col", gap: 2, scrollX: true }, [hourHeader, ...rows]),
    ui.text("Flame colour combines prompt volume and focus score.", { size: 11, color: "text-weaker" }),
    hours.length > 0
      ? ui.chart({
          kind: "bar",
          labels: Array.from({ length: 24 }, (_, i) => `${(i + HOUR_START) % 24}:00`),
          series: [
            {
              name: "Prompts by hour",
              values: Array.from({ length: 24 }, (_, i) => asFiniteNumber(hours[(i + HOUR_START) % 24])),
              color: "accent",
            },
          ],
          height: 150,
        })
      : null,
    wlb && (wlb.weekdayHours?.length || wlb.weekendHours?.length)
      ? ui.chart({
          kind: "bar",
          labels: Array.from({ length: 24 }, (_, i) => `${(i + HOUR_START) % 24}:00`),
          series: [
            {
              name: "Weekday",
              values: Array.from({ length: 24 }, (_, i) => asFiniteNumber(wlb.weekdayHours?.[(i + HOUR_START) % 24])),
              color: "accent",
            },
            {
              name: "Weekend",
              values: Array.from({ length: 24 }, (_, i) => asFiniteNumber(wlb.weekendHours?.[(i + HOUR_START) % 24])),
              color: "status-danger",
            },
          ],
          height: 150,
        })
      : null,
  ]);
}

function calendarView(ctx: PageContext): UiNode {
  const d = asData<PatternsData>(ctx.data);
  const cal = d.calendarActivity;
  const days = asArray<{ date: string; requests: number; focusScore: number }>(cal?.days).filter(
    (day) => day && typeof day === "object",
  );
  const wlb = d.workLifeBalance;
  const totalRequests = sum(days.map((day) => asFiniteNumber(day.requests)));
  const busiest = [...days].sort((a, b) => asFiniteNumber(b.requests) - asFiniteNumber(a.requests))[0];
  const avgFocus = days.length ? sum(days.map((day) => asFiniteNumber(day.focusScore))) / days.length : 0;
  const rows = days
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 21)
    .map((day) => ({
      id: day.date,
      date: day.date,
      requests: asFiniteNumber(day.requests),
      focus: `${Math.round(asFiniteNumber(day.focusScore))}%`,
    }));

  return ui.col({ gap: 12 }, [
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Active days", formatNum(days.length)),
      statCard("Prompts in calendar", formatNum(totalRequests)),
      statCard("Max prompts / day", formatNum(cal?.maxRequests)),
      statCard("Busiest day", busiest ? `${busiest.date} (${busiest.requests})` : "—", { minW: 170 }),
      statCard("Avg focus", `${Math.round(avgFocus)}%`),
      statCard("Longest streak", `${wlb?.maxStreak ?? 0}d`),
      statCard("Longest break", `${wlb?.maxBreak ?? 0}d`),
    ]),
    dataTable(
      [
        { key: "date", title: "Date", width: "full" },
        { key: "requests", title: "Prompts", width: 90, align: "end" },
        { key: "focus", title: "Focus score", width: 100, align: "end" },
      ],
      rows,
      "No calendar activity in this range.",
    ),
  ]);
}

function projectsView(ctx: PageContext): UiNode {
  const d = asData<PatternsData>(ctx.data);
  const projects = asArray<ProjectOverviewItem>(d.projectOverview?.projects).filter(
    (p) => p && typeof p === "object",
  );
  const rows = projects.map((p, i) => ({
    id: `${p.workspaceId ?? p.workspaceName ?? "project"}-${i}`,
    name: p.workspaceName || "—",
    hours: `${(asFiniteNumber(p.estimatedHours)).toFixed(1)}h`,
    prompts: formatNum(p.totalRequests),
    loc: formatNum(p.estimatedLoc),
    pattern: p.timePattern || "—",
    stack: (p.languages ?? []).join(", ") || "—",
    hotFiles: (p.topFiles ?? []).join(", ") || "—",
    path: p.gitPath || "",
  }));
  if (rows.length === 0) return emptyState("No project data available in this range.");
  return dataTable(
    [
      { key: "name", title: "Project", width: 180 },
      { key: "hours", title: "Hours", width: 70, align: "end" },
      { key: "prompts", title: "Prompts", width: 80, align: "end" },
      { key: "loc", title: "LoC", width: 80, align: "end" },
      { key: "pattern", title: "Work pattern", width: 150 },
      { key: "stack", title: "Tech stack", width: 160 },
      { key: "hotFiles", title: "Hot files", width: "full" },
    ],
    rows,
    "No project data available in this range.",
  );
}

export function renderPatternsPage(ctx: PageContext): UiNode {
  const d = asData<PatternsData>(ctx.data);
  const calDays = d.calendarActivity?.days?.length ?? 0;
  const projects = d.projectOverview?.projects?.length ?? 0;
  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader(
      "Patterns",
      `Work hours, calendar and projects · ${calDays} calendar day(s) · ${projects} project(s)`,
    ),
    section("Work Hours", [heatmapView(ctx)]),
    section("Calendar & Streaks", [calendarView(ctx)]),
    section("Projects", [projectsView(ctx)]),
    section("Activity Summary", [
      ui.text(
        `Work-life balance score ${Math.round(asFiniteNumber(d.workLifeBalance?.score))}/100 · weekend requests ${formatNum(d.workLifeBalance?.weekendReqs)} · weekday requests ${formatNum(d.workLifeBalance?.weekdayReqs)} · active span ${formatDuration(
          (d.workLifeBalance?.avgSpanHours ?? 0) * 3_600_000,
        )}`,
        { size: 12, color: "text-weak" },
      ),
      d.calendarActivity?.days?.[0]?.date
        ? ui.text(`Latest calendar day: ${d.calendarActivity.days[0].date}`, {
            size: 11,
            color: "text-weaker",
          })
        : null,
    ]),
  ]);
}
