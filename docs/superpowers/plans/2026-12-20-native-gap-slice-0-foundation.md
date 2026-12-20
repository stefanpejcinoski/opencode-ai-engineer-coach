# Native Gap Implementation — Slice 0 (Foundation & Trust/Privacy) Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Ship the reusable native foundation and trust/privacy hardening for the PRD parity initiative without adding Copilot wording.

**Architecture:** Add testable native visual geometry helpers, a host-services adapter (`Store`/`Dialog`/`Toast`/external links), provider-text neutralization, and durable rule trust (rejections/metric layers/revocation). Existing pages continue to work while adopting the new helpers.

**Tech Stack:** TypeScript OpenCode plugin (server + GUI), `ui.*`/`ui.canvas` types, Vitest, Python Rune Desktop QA.

**Spec:** `docs/superpowers/specs/2026-12-20-native-gap-implementation-design.md`  
**Gap spec:** `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md`  
**Execution:** Native execution in this session (`superpowers:executing-plans`).

## Global Constraints

- Native OpenCode UI only; no embedded webview.
- No user-visible "Copilot" / provider-branded wording; OpenCode vocabulary only.
- All network/LLM actions explicit; local-first/read-only session data.
- Keep tests/typecheck/Desktop QA green after each task.
- No new dependencies.

## Review Focus

- Catalog items whose titles/descriptions/paths mention Copilot must render with zero provider wording (or be omitted if unfixable).
- Rejected rule files must stay out of pending after `sync()`; editing the file (new hash) re-enters pending.
- Revoking an approved rule removes it from loads and returns it to pending.
- Personal/project `.metric.md` files go through the same trust gate as rules.
- Host services absent in tests/mocks must degrade safely (no throw when `Store`/`Dialog`/`Toast` unavailable).

---

### Task 1: Native visual geometry helpers

**Files:**
- Create: `packages/opencode-plugin/gui/native-visuals.ts`
- Modify: `packages/opencode-plugin/gui/page-output.ts`
- Test: `packages/opencode-plugin/tests/gui-native-visuals.test.ts`

**Interfaces:**
- Produces:
  - `chartScale(values: number[]): { divisor: number; suffix: "K" | "M" | "B" | "" }`
  - `scaleChartValue(value: number, divisor: number): number`
  - `NativeShape` structural canvas shape interface
  - `ringShapes(percent: number, opts?: { size?: number; stroke?: number; color?: string; track?: string }): NativeShape[]`
  - `sparklineShapes(values: number[], opts?: { width?: number; height?: number; color?: string; stroke?: number }): NativeShape[]`

- [x] **Step 1: Write failing tests** covering K/M/B scaling, ring clamped 0–100 arc shape, sparkline empty/single/multi point bounds.
- [x] **Step 2: Run `npm test -- --run tests/gui-native-visuals.test.ts`; expect missing module failure.**
- [x] **Step 3: Implement `gui/native-visuals.ts`; refactor `page-output.ts` to import `chartScale`/`scaleChartValue` (remove local copies).**
- [x] **Step 4: Run test + typecheck; expect PASS.**
- [x] **Step 5: Commit.**

### Task 2: Neutral provider wording + catalog sanitization

**Files:**
- Modify: `packages/opencode-plugin/src/extensions.ts`
- Modify: `packages/opencode-plugin/gui/format.ts`
- Modify: `packages/opencode-plugin/gui/page-skills.ts`
- Modify: `packages/opencode-plugin/tests/extensions.test.ts`
- Modify: `packages/opencode-plugin/tests/gui-format.test.ts`
- Modify: `scripts/qa/coach_clickthrough.py`

**Interfaces:**
- Produces:
  - server + GUI `neutralizeProviderText(text: string): string`
  - catalog feed fields (title/description/category/matchReasons) neutralized before returning/rendering.

- [x] **Step 1: Write failing tests** asserting `"GitHub Copilot"`/`"Copilot"`/`"copilot-instructions"` become neutral text and catalog items contain no `/copilot/i`.
- [x] **Step 2: Run tests; expect failure.**
- [x] **Step 3: Implement neutralizer in both sides, apply to catalog mapping + page rendering; re-enable QA `check_copilot` on Skill Finder (remove skip).**
- [x] **Step 4: Run tests/typecheck; expect PASS.**
- [x] **Step 5: Commit.**

### Task 3: Host services adapter + preference persistence

**Files:**
- Create: `packages/opencode-plugin/gui/host.ts`
- Modify: `packages/opencode-plugin/gui/init.ts`
- Modify: `packages/opencode-plugin/gui/app.ts`
- Modify: `packages/opencode-plugin/tests/gui-pages.test.mjs`
- Modify: `packages/opencode-plugin/tests/gui-init.test.mjs`
- Test: `packages/opencode-plugin/tests/gui-host.test.ts`

**Interfaces:**
- Produces:
  - `AppPreferences { get<T>(name, fallback): T; set<T>(name, value): void }`
  - optional `AppSystem.Confirm/Prompt/Toast/Preferences`
  - `createHostSystem({ system?, dialog?, toast?, store? }): AppSystem | undefined`
- Consumes: host `System`, `Dialog`, `Toast`, `Store` services with safe absence fallback.

- [x] **Step 1: Write tests** for preference round-trip, dialog/toast adapter mapping, missing services, and app tab persistence/toast/confirm-action behavior.
- [x] **Step 2: Implement adapter + init wiring**; persist page/context/level/output tab selection; use Toast for save/approve/export feedback and Confirm for rule rejection when available.
- [x] **Step 3: Run tests/typecheck; expect PASS.**
- [x] **Step 4: Commit.**

### Task 4: Trust durability, revocation, and metric layers

**Files:**
- Modify: `packages/opencode-plugin/src/core/metric-engine.ts` (`clearLayerMetrics(layer)`)
- Modify: `packages/opencode-plugin/src/coach-service.ts`
- Modify: `packages/opencode-plugin/src/rpc.ts`, `src/index.ts`
- Modify: `packages/opencode-plugin/gui/app.ts`, `gui/page-rules.ts`
- Modify: `packages/opencode-plugin/tests/extensions.test.ts`, `tests/index.test.ts`, `tests/gui-pages.test.mjs`

**Interfaces:**
- Produces:
  - `CoachService.rejectRuleFile(filePath): Promise<{ok,error?}>` persists rejection by canonical path+hash.
  - `CoachService.getRuleTrust()` includes `approved: Array<{filePath,approvedAt}>`.
  - `CoachService.revokeRuleFile(filePath): Promise<{ok,error?}>`; RPC `revokeRuleFile`.
  - `reloadLocalRules` hides rejected hash-matched pending entries and loads personal/project metrics through the gate.

- [x] **Step 1: Write failing tests**: rejected file stays hidden after another sync; edited file re-enters pending; revoke returns rule to pending; metric file appears pending and loads after approve.
- [x] **Step 2: Implement trust/service/RPC/UI changes; add mock `revokeRuleFile` response and Rules trust panel Revoke button.**
- [x] **Step 3: Run tests/typecheck; expect PASS.**
- [x] **Step 4: Commit.**

### Task 5: Slice 0 verification and docs

**Files:**
- Modify: `README.md`, `packages/opencode-plugin/README.md`, `docs/qa/interactive-click-through.md`, `docs/superpowers/specs/2026-12-20-prd-parity-gap-spec.md` (status notes if needed)

- [x] **Step 1: Run `npm run typecheck`, `npm test`, and `python3 scripts/qa/coach_clickthrough.py` (expect all pass; update counts).**
- [x] **Step 2: Update docs/test counts and Slice 0 completion note.**
- [x] **Step 3: Commit + push (`main`).**
