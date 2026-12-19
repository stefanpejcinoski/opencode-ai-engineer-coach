import ui from "@opencode/ui";
import type { PageContext } from "./app";
import type { TimelineDataset, TimelineSessionRecord, TimelineTurn, TimelineTurnWait } from "./data-types";
import { asFiniteNumber, formatDuration, formatNum, localDateString, sum } from "./format";
import { asArray, asData } from "./page-utils";
import { dataTable, emptyState, pageHeader, section, statCard } from "./components";

function isoWeek(ms: number): string {
  const date = new Date(ms);
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

interface SessionSummary {
  index: number;
  record: TimelineSessionRecord;
  root: number;
  turns: TimelineTurn[];
  turnCount: number;
  typedCount: number;
  agentMs: number;
  waitMs: number;
  waitCount: number;
  subagents: number;
  compactions: number;
  tokens: number;
  credits: number;
  first?: number;
  last?: number;
  ctx: boolean;
}

function waitList(turn: TimelineTurn): TimelineTurnWait[] {
  return asArray<TimelineTurnWait>(turn.w);
}

function rootOf(sessions: TimelineSessionRecord[], start: number): number {
  let current = start;
  const seen = new Set<number>([current]);
  for (let steps = 0; steps < 64; steps++) {
    const parent = sessions[current]?.parent ?? -1;
    if (parent < 0 || parent >= sessions.length || seen.has(parent)) break;
    seen.add(parent);
    current = parent;
  }
  return current;
}

function summarizeSessions(d: Partial<TimelineDataset>): SessionSummary[] {
  const sessions = asArray<TimelineSessionRecord>(d.sessions);
  return sessions.map((record, index) => {
    if (!record || typeof record !== "object") {
      return {
        index,
        record: { id: `session-${index}` },
        root: index,
        turns: [],
        turnCount: 0,
        typedCount: 0,
        agentMs: 0,
        waitMs: 0,
        waitCount: 0,
        subagents: 0,
        compactions: 0,
        tokens: 0,
        credits: 0,
        ctx: true,
      };
    }
    const turns = asArray<TimelineTurn>(record.turns).filter((t) => t && typeof t === "object");
    let waitMs = 0;
    let waitCount = 0;
    for (const turn of turns) {
      for (const wait of waitList(turn)) {
        waitCount += 1;
        const span = asFiniteNumber(wait.e) - asFiniteNumber(wait.s);
        if (span > 0) waitMs += span;
      }
    }
    const starts = turns.map((t) => asFiniteNumber(t.t)).filter((t) => t > 0);
    const ends = turns
      .map((t) => asFiniteNumber(t.t) + asFiniteNumber(t.d))
      .filter((t) => t > 0);
    return {
      index,
      record,
      root: rootOf(sessions as TimelineSessionRecord[], index),
      turns,
      turnCount: turns.length,
      typedCount: turns.filter((t) => t.k === "you").length,
      agentMs: sum(turns.map((t) => Math.max(0, asFiniteNumber(t.d)))),
      waitMs,
      waitCount,
      subagents: sum(turns.map((t) => Math.max(0, asFiniteNumber(t.sub)))),
      compactions: turns.filter((t) => t.comp === true).length,
      tokens: sum(turns.map((t) => Math.max(0, asFiniteNumber(t.tok)))),
      credits: sum(turns.map((t) => Math.max(0, asFiniteNumber(t.cr)))),
      first: starts.length ? Math.min(...starts) : undefined,
      last: ends.length ? Math.max(...ends) : undefined,
      ctx: record.ctx === true,
    };
  });
}

export function renderTimelinePage(ctx: PageContext): UiNode {
  const d = asData<TimelineDataset>(ctx.data);
  const summaries = summarizeSessions(d);
  const active = summaries.filter((s) => !s.ctx);
  if (active.length === 0) {
    return ui.col({ gap: 16, grow: 1 }, [
      pageHeader("Timeline", "Sessions, families, turns and agent time for the current filter"),
      emptyState("No timeline sessions in this range. Try widening the date range or relaxing filters."),
    ]);
  }

  const familyMap = new Map<number, SessionSummary[]>();
  for (const summary of summaries) {
    const list = familyMap.get(summary.root) ?? [];
    list.push(summary);
    familyMap.set(summary.root, list);
  }
  const families = [...familyMap.entries()].map(([root, members]) => {
    const rootSession = summaries[root];
    const activeMembers = members.filter((m) => !m.ctx);
    const firsts = members.map((m) => m.first).filter((v): v is number => typeof v === "number");
    const lasts = members.map((m) => m.last).filter((v): v is number => typeof v === "number");
    return {
      id: `family-${root}`,
      root,
      name: rootSession?.record.name || rootSession?.record.repo || rootSession?.record.id || `Session ${root + 1}`,
      members: members.length,
      activeMembers: activeMembers.length,
      turns: sum(members.map((m) => m.turnCount)),
      typed: sum(members.map((m) => m.typedCount)),
      agentMs: sum(members.map((m) => m.agentMs)),
      waitMs: sum(members.map((m) => m.waitMs)),
      tokens: sum(members.map((m) => m.tokens)),
      first: firsts.length ? Math.min(...firsts) : undefined,
      last: lasts.length ? Math.max(...lasts) : undefined,
    };
  });

  const dayMap = new Map<string, { date: string; turns: number; typed: number; sessions: Set<number>; agentMs: number; tokens: number }>();
  const weekMap = new Map<string, { week: string; turns: number; typed: number; sessions: Set<number>; agentMs: number; tokens: number }>();
  for (const summary of summaries) {
    for (const turn of summary.turns) {
      const t = asFiniteNumber(turn.t);
      if (t <= 0) continue;
      const date = localDateString(t);
      const week = isoWeek(t);
      const day = dayMap.get(date) ?? { date, turns: 0, typed: 0, sessions: new Set<number>(), agentMs: 0, tokens: 0 };
      day.turns += 1;
      if (turn.k === "you") day.typed += 1;
      day.sessions.add(summary.index);
      day.agentMs += Math.max(0, asFiniteNumber(turn.d));
      day.tokens += Math.max(0, asFiniteNumber(turn.tok));
      dayMap.set(date, day);

      const weekEntry = weekMap.get(week) ?? { week, turns: 0, typed: 0, sessions: new Set<number>(), agentMs: 0, tokens: 0 };
      weekEntry.turns += 1;
      if (turn.k === "you") weekEntry.typed += 1;
      weekEntry.sessions.add(summary.index);
      weekEntry.agentMs += Math.max(0, asFiniteNumber(turn.d));
      weekEntry.tokens += Math.max(0, asFiniteNumber(turn.tok));
      weekMap.set(week, weekEntry);
    }
  }
  const dayRows = [...dayMap.values()]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 31)
    .map((day) => ({
      id: day.date,
      date: day.date,
      sessions: day.sessions.size,
      turns: day.turns,
      typed: day.typed,
      agent: formatDuration(day.agentMs),
      tokens: formatNum(day.tokens),
    }));
  const weekRows = [...weekMap.values()]
    .sort((a, b) => (a.week < b.week ? 1 : -1))
    .map((week) => ({
      id: week.week,
      week: week.week,
      sessions: week.sessions.size,
      turns: week.turns,
      typed: week.typed,
      agent: formatDuration(week.agentMs),
      tokens: formatNum(week.tokens),
    }));

  const totalTurns = sum(summaries.map((s) => s.turnCount));
  const totalTyped = sum(summaries.map((s) => s.typedCount));
  const totalAgent = sum(summaries.map((s) => s.agentMs));
  const totalWait = sum(summaries.map((s) => s.waitMs));
  const totalSub = sum(summaries.map((s) => s.subagents));
  const totalComp = sum(summaries.map((s) => s.compactions));
  const totalTokens = sum(summaries.map((s) => s.tokens));

  const callouts: string[] = [];
  const wide = families.filter((f) => f.members >= 8);
  if (wide.length > 0) callouts.push(`${wide.length} wide session famil${wide.length === 1 ? "y" : "ies"} (8+ family members).`);
  const multi = families.filter((f) => f.members > 1);
  if (multi.length > 0) callouts.push(`${multi.length} famil${multi.length === 1 ? "y links" : "ies link"} several sessions.`);
  const busiest = [...summaries].sort((a, b) => b.turnCount - a.turnCount)[0];
  if (busiest && busiest.turnCount > 0) {
    callouts.push(`Busiest session: ${busiest.record.name || busiest.record.repo || busiest.record.id} (${busiest.turnCount} turns).`);
  }
  if (totalWait > 0) callouts.push(`${formatDuration(totalWait)} spent waiting on your answers across ${sum(summaries.map((s) => s.waitCount))} wait(s).`);
  if (d.forkedSessions) callouts.push(`${d.forkedSessions} forked session(s) counted without a logged source.`);
  if (callouts.length === 0) callouts.push("No special callouts for this range.");

  const rangeText =
    d.from != null || d.to != null
      ? `Range: ${d.from != null ? localDateString(d.from) : "open"} → ${d.to != null ? localDateString(d.to) : "open"}`
      : "Range: current filter";

  const familyRows = families.map((f) => ({
    id: f.id,
    family: f.name,
    sessions: `${f.activeMembers}${f.members !== f.activeMembers ? ` / ${f.members}` : ""}`,
    turns: f.turns,
    typed: f.typed,
    agent: formatDuration(f.agentMs),
    waiting: formatDuration(f.waitMs),
    tokens: formatNum(f.tokens),
    span: `${f.first != null ? localDateString(f.first) : "—"} → ${f.last != null ? localDateString(f.last) : "—"}`,
  }));

  const sessionRows = summaries.map((s) => ({
    id: `session-${s.index}-${s.record.id}`,
    session: `${s.record.name || "(unnamed)"}${s.ctx ? " (context)" : s.record.parent != null && s.record.parent >= 0 ? " ↳ child" : ""}`,
    repo: s.record.repo || "—",
    harness: s.record.harness || "—",
    model: s.record.model || "—",
    turns: s.turnCount,
    typed: s.typedCount,
    agent: formatDuration(s.agentMs),
    waits: s.waitCount,
    tokens: formatNum(s.tokens),
  }));

  return ui.col({ gap: 16, grow: 1 }, [
    pageHeader("Timeline", `Sessions, families, turns and agent time · ${rangeText}`),
    ui.row({ gap: 12, wrap: true, align: "stretch" }, [
      statCard("Sessions", formatNum(active.length)),
      statCard("Families", formatNum(families.length)),
      statCard("Turns", formatNum(totalTurns)),
      statCard("Prompts you typed", formatNum(totalTyped)),
      statCard("Agent time", formatDuration(totalAgent)),
      statCard("Waiting on you", formatDuration(totalWait)),
      statCard("Sub-agents", formatNum(totalSub)),
      statCard("Compactions", formatNum(totalComp)),
      statCard("Tokens", formatNum(totalTokens)),
    ]),
    section("Callouts", [
      ui.col({ gap: 4 }, callouts.map((text, i) => ui.text(`• ${text}`, { key: `callout-${i}`, size: 12, color: "text-base", wrap: true }))),
    ]),
    section("Families", [
      dataTable(
        [
          { key: "family", title: "Family", width: "full" },
          { key: "sessions", title: "Sessions", width: 80, align: "end" },
          { key: "turns", title: "Turns", width: 70, align: "end" },
          { key: "typed", title: "Typed", width: 70, align: "end" },
          { key: "agent", title: "Agent", width: 90, align: "end" },
          { key: "waiting", title: "Waiting", width: 90, align: "end" },
          { key: "tokens", title: "Tokens", width: 80, align: "end" },
          { key: "span", title: "Span", width: 190 },
        ],
        familyRows,
        "No session families in this range.",
      ),
    ]),
    section("Sessions", [
      dataTable(
        [
          { key: "session", title: "Session", width: "full" },
          { key: "repo", title: "Repo", width: 120 },
          { key: "harness", title: "Harness", width: 110 },
          { key: "model", title: "Model", width: 120 },
          { key: "turns", title: "Turns", width: 60, align: "end" },
          { key: "typed", title: "Typed", width: 60, align: "end" },
          { key: "agent", title: "Agent", width: 90, align: "end" },
          { key: "waits", title: "Waits", width: 60, align: "end" },
          { key: "tokens", title: "Tokens", width: 80, align: "end" },
        ],
        sessionRows,
        "No sessions in this range.",
      ),
    ]),
    section("By Day", [
      dataTable(
        [
          { key: "date", title: "Day", width: "full" },
          { key: "sessions", title: "Sessions", width: 80, align: "end" },
          { key: "turns", title: "Turns", width: 70, align: "end" },
          { key: "typed", title: "Typed", width: 70, align: "end" },
          { key: "agent", title: "Agent", width: 90, align: "end" },
          { key: "tokens", title: "Tokens", width: 80, align: "end" },
        ],
        dayRows,
        "No dated turns in this range.",
      ),
    ]),
    section("By Week", [
      dataTable(
        [
          { key: "week", title: "Week", width: "full" },
          { key: "sessions", title: "Sessions", width: 80, align: "end" },
          { key: "turns", title: "Turns", width: 70, align: "end" },
          { key: "typed", title: "Typed", width: 70, align: "end" },
          { key: "agent", title: "Agent", width: 90, align: "end" },
          { key: "tokens", title: "Tokens", width: 80, align: "end" },
        ],
        weekRows,
        "No weekly turns in this range.",
      ),
    ]),
  ]);
}
