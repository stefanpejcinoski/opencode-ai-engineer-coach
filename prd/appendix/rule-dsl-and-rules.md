# Appendix — Rule DSL and Rules (OpenCode Plugin)

> Reference specification for the **current** OpenCode Desktop plugin rule system: rule/metric markdown format, layers and trust, DSL grammar and semantics, field/function catalogs, pipeline evaluation, scoring, built-in rules and metrics, and plugin RPC behavior.
>
> **Primary source files:** `packages/opencode-plugin/src/core/dsl/{types,lexer,parser,interpreter,safe-regex,schema,index}.ts`; `src/core/rule-{parser,engine,engine-facade,pipeline,rows,thresholds,summary,compiler,inline-tests}.ts`; `src/core/rule-loader.ts`; `src/core/rule-trust.ts`; `src/core/metric-engine.ts`; `src/core/rule-compiler.ts`; `src/core/detector-registry.ts`; `src/core/detectors/scoring.ts`; `src/core/analyzer-patterns.ts`; `src/core/analyzer-dashboard.ts`; `src/core/analyzer-base.ts`; `src/core/human-turns.ts`; `src/core/parser-opencode.ts`; `src/coach-service.ts`; `src/trust-store.ts`; `src/extensions.ts`; `src/rpc.ts`; `src/index.ts`; `src/core/rules/*.md` (45); `src/core/metrics/*.metric.md` (10).
>
> The vendored core is shared with upstream tooling; this appendix describes behavior reachable through the OpenCode plugin. Deferred upstream-only RPCs/features are marked explicitly.

---

## 1. Rule System Overview, Layering, Directories, Trust Model, File Formats

### 1.1 Purpose and Layering

Every detection rule and metric is a self-contained markdown file with YAML-like frontmatter plus a markdown body containing a detection DSL block (rules) or `# Filter` / `# Metric` / `# Examples` sections (metrics). No code changes are required to add one.

Rules and metrics load from three layers, lowest to highest precedence (`src/core/rule-loader.ts`, `src/core/rule-engine.ts`, `src/coach-service.ts`):

| Layer | Rules directory | Metrics directory | Trust | Precedence |
|---|---|---|---|---|
| Built-in | `src/core/rules/*.md` (resolved relative to `core` module dir; `dist/rules/` fallback convention) | `src/core/metrics/*.metric.md` | Implicitly trusted | Lowest |
| Personal | `~/.ai-engineer-coach/rules/*.md` | `~/.ai-engineer-coach/metrics/*.metric.md` | Trust-gated | Middle |
| Project | `<workspaceRoot>/.ai-engineer-coach/rules/*.md` | `<workspaceRoot>/.ai-engineer-coach/metrics/*.metric.md` | Trust-gated | Highest |

- `RULES_DIR_NAME = '.ai-engineer-coach/rules'`; helpers `getPersonalRulesDir()`, `getProjectRulesDir(workspaceRoot)`.
- Merging: rule map by `id`; built-in < personal < project < in-memory overrides (`setUserRule`, used for saved/edited/threshold-patched rules). `removeUserRule(id)` removes only in-memory override.
- `createRuleFromMarkdown(markdown)` parses, sets `source='personal'`, empty `sourceFilePath`, and adds an in-memory override.
- `clearLayerRules('personal'|'project')` clears that layer's source map and invalidates parse cache; `loadPersonalRules`/`loadProjectRules` clear then register. `MAX_FILES_PER_DIR = 200` per directory (after extension filter; first 200 in readdir order, warning logged); missing directory returns 0; unreadable file warned/skipped.
- Built-in registration is one-shot (`builtinRegistered` / `builtinMetricsRegistered`); `registerAllBuiltinRules()`/`registerAllBuiltinMetrics()` are safe repeatedly. Async variants (`loadAllRuleLayersAsync`, `loadAllMetricLayersAsync`) exist in core.
- `loadAllMetricLayers` clears metrics then registers built-in, personal, project; `clearLayerMetrics(layer)` removes only definitions whose `source === layer`.
- **Current plugin activation/loading** (`CoachService`):
  - Constructor calls `ensureBuiltinLayersLoaded()` (`registerAllBuiltinRules()` + `registerAllBuiltinMetrics()`), creates file trust store at `~/.ai-engineer-coach/rule-trust.json` (or configured trustFile), and empty analyzer.
  - `sync()` parses OpenCode sessions, builds analyzer, sets `synced=true`, then calls `reloadLocalRules()`.
  - `reloadLocalRules()`: `clearPending()`, creates trust gate from file store, `loadPersonalRules(gate)`, `clearLayerRules('project')`, scans project rule directories for all resolvable workspace roots (from session `workspaceRootPath` plus configured roots) with the same gate, then `clearLayerMetrics('personal'); loadPersonalMetrics(gate); clearLayerMetrics('project'); for each root loadProjectMetrics(root, gate)`; finally `hideRejectedPending()` to remove pending entries whose path+hash were rejected.
  - `getRuleTrust()` returns `{pending, approved, layers}`; `pending` entries include `filePath, layer, kind, hash, preview` (first 400 chars); `approved` lists stored approvals `{filePath, approvedAt}`; `layers` from `getRuleLayerInfo(first workspaceRoot)`.
  - No separate workspace-trust toggle or per-workspace opt-in is implemented in the plugin (project rules still require per-file content approval through the trust gate); per-workspace opt-in is **Deferred / upstream-only** (gap S2).

### 1.2 Trust Model (Personal and Project Rule and Metric Files)

Implemented in `src/core/rule-trust.ts` (pure, Memento-compatible) and wired in `src/coach-service.ts` with `src/trust-store.ts`.

- **Threat model:** a repository could drop `.ai-engineer-coach/rules/` or `metrics/` whose DSL runs when the dashboard opens; local personal/project markdown is not trusted by default.
- **Trust on first use (TOFU):**
  1. Loader consults a `TrustGate` for every personal/project rule **and metric** file: `gate.isAllowed(filePath, content)`.
  2. Approval map is stored in `~/.ai-engineer-coach/rule-trust.json` under key `aiEngineerCoach.ruleTrust.v1` as `Record<canonicalPath, {hash, approvedAt}>` (the store is a minimal `TrustMemento` `{get,update}` writing pretty JSON; other keys coexist in the same file).
  3. `hashContent(content)` = SHA-256 hex of UTF-8 content.
  4. `canonicalApprovalKey(filePath)` = `path.resolve(filePath)`, lowercased on `win32`; lookup falls back to raw `filePath` for legacy keys.
  5. `isApproved(store, filePath, content)` true only when an entry exists and `entry.hash === hashContent(content)`. **Any edit changes the hash and invalidates approval** (file becomes pending again).
  6. Blocked files are skipped by the loader and reported via `gate.onBlocked(PendingEntry)` into in-memory `pendingByPath` keyed by absolute path. `PendingEntry = {filePath, layer:'personal'|'project', kind:'rule'|'metric', hash, content}`.
  7. `createTrustGate(store)` returns `{isAllowed: isApproved, onBlocked: addPending}`. No gate supplied (tests/scripts) allows everything. `setDefaultTrustGate`/`setDefaultTrustStore`/`setWorkspaceTrustProvider` exist in core; plugin uses explicit gate.
- **Durable rejection (current plugin):**
  - `rejectRuleFile(filePath)` finds the pending entry (error `"No pending rule file with that path"` if absent), stores `rejected[canonicalApprovalKey(filePath)] = entry.hash` under key `aiEngineerCoach.ruleTrust.rejected.v1` in the same `rule-trust.json`, removes pending in memory, returns `{ok:true}`. Rejected files remain hidden across future `sync()` calls while the hash matches; editing the file changes its hash and it re-enters pending on next reload.
  - `approveRuleFile(filePath)` records `approve(store, path, content)`, removes any matching rejection entry, removes pending, calls `reloadLocalRules()`, returns `{ok:true}`. Approval and rejection both require the file path to be currently pending.
- **Revocation (current plugin):**
  - `revokeRuleFile(filePath)` validates a non-empty string path, calls `revoke(store, filePath)` (deletes canonical + raw keys if present), calls `reloadLocalRules()` (revoked unapproved file becomes pending again), returns `{ok:true}`.
- **Threshold save auto-approval (current plugin):** `updateRuleThreshold(ruleId, key, value)` patches thresholds, writes the target file, calls `approve(store, target, patch.source)`, calls `reloadLocalRules()`, updates memory, returns `{ok, thresholds, source}`. Thus slider changes persist and auto-approve. Separate preview-only threshold overrides are **Deferred / upstream-only** (gap S3).
- **Rule save is not auto-approved for future loads:** `saveRule(markdown, ruleId?)` validates markdown with `parseRule`, resolves target (existing personal/project source path for that id, else `~/.ai-engineer-coach/rules/<safeId>.md`), refuses writes outside those rule dirs (`"Refusing to write outside rules directories"`), writes file, adds a pending entry (`addPending`), registers rule in memory for the current process (`createRuleFromMarkdown`, sets `sourceFilePath`), and returns `{ok, filePath}`. It deliberately does not call `approve`; in-memory overrides are not cleared by `clearLayerRules`, so the rule remains active during the current process, while `sync()`/reloads queue the file as pending for future loads/restarts until approved. Invalid markdown returns `"Failed to parse rule. Check frontmatter and detection logic."` without writing.
- **Workspace trust:** core loader has `workspaceTrustProvider` defaulting to true (project metrics/rules skipped when false). The plugin does not set it; project-layer files are gated by the trust approval map in the same way as personal files.
- **Trust RPCs** (registered in `src/index.ts`): `getRuleTrust`, `approveRuleFile({filePath})`, `rejectRuleFile({filePath})`, `revokeRuleFile({filePath})`. Upstream editor review modal/QuickPick/add commands are **Deferred / upstream-only**; current GUI Rules page renders pending/approved cards with Approve/Reject/Revoke buttons.

### 1.3 File Formats

- **Rule file:** `<id>.md`; frontmatter delimited by `---` lines; body sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` (with ```` ```detect ```` fenced block), optional `# Tests` (with ```` ```test ```` block). Loader id is filename without `.md`; parser id is frontmatter `id` (not enforced to match filename).
- **Metric file:** `<id>.metric.md`; frontmatter; body sections `# Filter`, `# Metric`, `# Examples`.
- **Counts:** 45 built-in rule files and 10 built-in metric files ship in `src/core/rules/` and `src/core/metrics/` (verified by directory listing and tests).

---

## 2. Rule File Anatomy

*(Core parser behavior; unchanged from vendored source, OpenCode-agnostic.)*

### 2.1 Frontmatter Grammar (`src/core/rule-parser.ts`)

Frontmatter must match `^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$`; otherwise `parseRule` returns `null`. CRLF is handled via trimmed values.

`readFrontmatter(markdown)` returns `{fields, body}` with offsets:
- skips blank lines and whole-line `#` comments (a `#` after a value is part of the value);
- top-level key line matches `^(\w[\w-]*):\s*(.*)$` on trimmed line; non-matching lines skipped;
- a key with value `''` or `'|'` opens a block; following lines indented ≥2 whitespace and containing `:` belong to the block (key/value split at first colon); other lines end block; repeated keys/blocks: last wins;
- values: inline list `[a,b]` (split on commas outside quotes), `true`/`false` booleans, number only when `String(parseFloat(v)) === v` (so `0.40` becomes string and is dropped from number thresholds), otherwise scalar (quoted or outer quotes stripped);
- quoted rules (`frontmatter-values.ts`): inline list splits on commas outside quoted items; item starting with quote runs to closing quote; unclosed quote falls back to comma split. Double quotes unescape `\\`→`\` and `\"`→`"`; other backslashes literal (`\n`/`\t` not unescaped). Single quotes `''`→`'`, backslash literal. Unclosed/trailing quote values fall back to legacy outer-quote strip.
- `parseRule` does not expose `metric`/`requires`; `parseRuleExtensions` (metric-engine) parses them: `metric` string, `requires` string list.

### 2.2 Frontmatter Keys, Types, Defaults

| Key | Type / values | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | Yes | — | Truthy; merge key. |
| `name` | string | Yes | — | Human-readable name. |
| `group` | `prompt-quality` \| `session-hygiene` \| `code-review` \| `tool-mastery` \| `context-management` | Yes | — | Must be in `PRACTICE_GROUPS`; else parse fails. |
| `severity` | `high` \| `medium` \| `low` | Yes | — | Else parse fails; drives score penalty. |
| `scope` | `requests` \| `sessions` \| `both` | No | `requests` | Invalid → parse fails; `both` accepted (pipeline scan defaults requests). |
| `requiresIdeContext` | boolean | No | `false` | If true, skipped when `skipIdeDetectors` true (harness filter selected and not a legacy IDE harness). OpenCode GUI sends no harness filter, so not skipped. |
| `version` | number | No | `1` | `fm.version \|\| 1`; loaded only. |
| `tags` | inline list strings | No | `[]` | |
| `thresholds` | block `key: number` | No | `{}` | Only numeric entries kept; referenced as `thresholds.<key>` (textual replacement in pipeline match/check) and in templates. |
| `patterns` | block `key: string \| string[]` | No | `{}` | Strings normalized to arrays; referenced as `patterns.<key>`. |
| `fileTypes` | block `key: string \| string[]` | No | `{}` | Same normalization; referenced as `fileTypes.<key>`. |
| `extends` | string rule id | No | — | Stored `extendsRule`; resolved by `resolveInheritance`. |
| `metric` | string metric id | No | — | Only `parseRuleExtensions().metricRef`; not used by pipeline/registry. |
| `requires` | string list | No | — | Only `parseRuleExtensions().requires`; `resolveDependencies` exists in metric-engine but is not wired into detector pipeline. |

Validation: frontmatter present; `id,name,group,severity` truthy; group in valid set; severity in valid set; scope valid. Unknown keys ignored.

### 2.3 Body Sections

`parseSection(body, heading)` finds line matching `^#+\s+<heading>\s*$` (case-insensitive, 1+ `#`), ignoring fenced code blocks (`markdown-fences.ts`: backtick/tilde fences, ≤3-space indent, closing fence ≥ length, CRLF handled); section ends at next non-fenced heading `^#+(\s|$)` or EOF.

| Heading | Maps to | Default when missing/empty | Used for |
|---|---|---|---|
| `# Description` | `description` | `Detects ${name.toLowerCase()} patterns.` | Rule list summary/detail; `ruleSummary()` falls back to default when empty or containing `{{...}}`. |
| `# When Triggered` | `descriptionTemplate` | `'{{count}} occurrences detected.'` | Finding description template. |
| `# How to Improve` | `suggestionTemplate` | `'Review your practices.'` | Finding recommendation template. |
| `# Examples` | `exampleTemplate` | `''` | Metadata; `executePipeline` uses detect block `examples:` line only. |
| `# Detection Logic` | also legacy `conditions` via `parseDetectionLogic` | `[]` | Runtime parses raw ```` ```detect ```` block (§3.4); legacy conditions are not executed by pipeline. |
| `# Tests` | `tests` via `parseTestFixtures` | `[]` | Inline fixtures `-> triggered|clean` (§7). |
| `# Filter`, `# Trigger`, `# Test Cases` | `RuleExtensions` via `parseRuleExtensions` | `''`, `''`, `[]` | Metric/legacy/NL-generated formats; not used by normal rule execution or `testRule`. |

`parseRule` sets `maxExamples: 3`, `rawSource: markdown`, `source:'built-in'` initially (loaders override), `sourceFilePath:''`.

Legacy `parseDetectionLogic` parses lines in first `detect` block beginning `filter:`, `check:`, `aggregate:`, `group-by:`, `match:`, `custom:` into `RuleCondition` objects; runtime uses pipeline parser (`match` is full DSL, not regex).

### 2.4 Template Variables and Formatting

1. **`fillTemplate(template, vars)`** (`rule-parser.ts`) — used for `When Triggered`/`How to Improve` in `evaluateRule` and `emissionToAntiPattern`. Supports `{{var}}`, `{{extra.key}}`, `{{thresholds.key}}`, nested dot paths. Number: integer → String; non-integer → `toFixed(1)`; null/undefined→`''`; string→itself; boolean→String; array→`join(', ')`; object→JSON; unknown path→`''`. Vars: `count`, `total`, `ratio` (0–1), `pct` (`toFixed(0)+'%'` when triggered), `extra = {...rule.thresholds, ...emission.extra}`, `thresholds`.
2. **`evaluateTemplate(template, row)`** (`dsl/index.ts`) — metric `# Examples` and detect `examples:` lines. Replaces `{{expr}}` (non-greedy `.+?`) with optional pipe `| filter[:arg]`; parses/evals expr against row; null/undefined→`''`; template filters `truncate` (appends `...` only if longer than N; default 80) and `clip` (always appends `...` after substring N; default 80); other filters ignored; non-string truncate/clip ignored; parse/eval exception leaves `{{rawExpr}}` untouched. Example: `{{flatSumField(requests, "aiCode", "loc")}}`.
   - In pipeline `examples:` templates context is `{...row, ...ruleCtx, count,total,ratio, ...extra}` (reduce values flattened top-level, no `extra` wrapper); `{{message}}` is not a schema/row field.

### 2.5 Serialization and Line Endings

`serializeRule(rule)` produces LF markdown with fixed key order (`id,name,group,severity,scope,requiresIdeContext(true only),version,tags(if nonempty),extends,thresholds,patterns,fileTypes`) then body sections; does not serialize `# Tests`, `metric`, or `requires`. `getRuleSource` returns raw source when available. CRLF parsing is equivalent to LF; `patchThresholds` preserves CRLF/indentation/comments and edits only numeric slices; threshold validation regex `/^[-+]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|Infinity)$/`; finite checked; failures `no-thresholds`, `unknown-key`, `not-a-number`, `invalid-value`; unchanged values left as written; `updateRuleThresholds` verifies read-back equal else returns `null` leaving rule unchanged.

---

## 3. Detection DSL Grammar and Semantics

### 3.1 Lexer (`src/core/dsl/lexer.ts`)

- Whitespace (space/tab/CR/LF) skipped.
- Keywords case variants: `AND/and`, `OR/or`, `NOT/not`, `TRUE/true`, `FALSE/false`.
- Two-char ops `<=`, `>=`, `==`, `!=`; single-char `< > ( ) [ ] . , | : + * / -`.
- `/` is division if previous token is NUMBER, IDENTIFIER, `)`, or `]`; else starts regex literal `/pattern/flags` flags `[gimsuy]*`, emitted as STRING token value `"/pattern/flags"` (unclosed runs to EOF; `\` escapes next char, kept).
- `-` is part of negative NUMBER when previous token absent or one of `( ,` comparison/logical/arithmetic ops and next char digit; else MINUS.
- Numbers start digit (or unary `-`), continue digits/`.` (multiple dots accepted; parseFloat prefix).
- Strings `"..."`/`'...'`; backslash skips next char and appends it (`\"`→`"`, `\\`→`\`, `\n`→`n`); unclosed runs EOF.
- Identifiers `[A-Za-z_][A-Za-z0-9_]*`. Unexpected char throws `LexerError`. EOF token appended.

### 3.2 Parser (`src/core/dsl/parser.ts`)

Recursive descent:
```
expr        := or_expr
or_expr     := and_expr ('OR' and_expr)*
and_expr    := not_expr ('AND' not_expr)*
not_expr    := 'NOT' not_expr | comparison
comparison  := addition (('<'|'>'|'<='|'>='|'=='|'!=') addition)?
addition    := multiplication (('+'|'-') multiplication)*
multiplication := pipe (('*'|'/') pipe)*
pipe        := primary ('|' IDENT (':' primary)?)*
primary     := NUMBER | STRING | BOOLEAN | array | '(' expr ')' | call_or_field
array       := '[' (expr (',' expr)*)? ']'
call_or_field := IDENT ( '(' (expr (',' expr)*)? ')' ('.' IDENT)* | ('.' IDENT)* )
```
- `MAX_PARSE_DEPTH = 64`; comparison non-associative; trailing tokens/expect errors have messages; pipe arg parsed with `parsePrimary` (so `| truncate:80` or `thresholds.n` work, arbitrary expression requires parens); function calls can be followed by `.field`; boolean literal lowercased `'true'`.

### 3.3 Evaluation and Type Coercion (`src/core/dsl/interpreter.ts`)

- Limits: `MAX_EVAL_STEPS = 5_000_000` AST evals per top-level `evaluate()` (counter resets at top; includes pipe iterations); `MAX_EVAL_DEPTH = 500`; errors `"DSL runtime error: evaluation budget exceeded (5000000 steps)"` / `"expression nesting too deep"`.
- Identifier resolution only own properties (`Object.hasOwn`), else `undefined`.
- Field access `a.b`: nullish→undefined; object/array reads own field only (`__proto__`, `constructor`, `prototype` return undefined); string/array `.length` supported; otherwise undefined.
- Logical AND/OR short-circuit boolean via `toBool`; NOT `!toBool`.
- Comparisons `< > <= >=` coerce via `toNum`; `==`/`!=` via `looseEquals`: strict equality; both nullish equal; number/string numeric compare using `parseFloat` (NaN false); boolean/number 1/0; arrays/objects reference only; else false.
- Arithmetic `+ - * /` via `toNum`; division by zero returns 0.
- `toNum`: number as-is; boolean 1/0; string `parseFloat` NaN→0; null/undefined/object/array→0. `toBool`: boolean as-is; number ≠0; string length>0; nullish false; array length>0; other objects true.
- Arrays evaluate elements to JS array. Unknown function throws `Unknown function: <name>`; unknown pipe filter `Unknown pipe filter: <name>`.
- Pipe filters: `truncate` (default 80; longer → `substring(0,n)+'...'`; coerced via `asStr`), `lower`, `upper`, `trim`, `round`, `floor`, `ceil`, `abs`, `pct` (`(num*100).toFixed(arg ?? 0)+'%'`), `fixed` (`toFixed(arg ?? 2)`), `locale` (`toLocaleString`).
- Public wrappers (`dsl/index.ts`): `evaluateExpression(expr, ctx)` trims; empty→null; catches all errors → null; `compileFilter(expr)` empty→always true, lex/parse throws at compile, per-row eval errors→false; `compileTrigger(expr)` empty→false, context `{count,total,ratio,...extra,extra}`, per-call eval errors→false; `validateExpression(expr)` returns null or error string; `parseAggregation`, `computeAggregation`, `evaluateTemplate` (§6).

### 3.4 Detection Logic Block Grammar (`src/core/rule-pipeline.ts`)

`parsePipeline(rule)` finds first `/```detect\s*\n([\s\S]*?)```/` in `rawSource` (lowercase detect, triple backticks only). Lines trimmed, blank dropped. Line continuation: trailing `\` removed, `trimEnd()`, append single space + next raw line (repeat). Each logical line split at first `:`; key trimmed/lowercased, value trimmed.

| Key (case-insensitive) | Value | Meaning |
|---|---|---|
| `scan` | `sessions` exact else `requests` | Rows iterated: `ctx.sessions` or `ctx.reqs`. Default `rule.scope==='sessions'?'sessions':'requests'` (`both`→requests). |
| `match` | DSL boolean expr per row | Row predicate; absent → all rows match. |
| `aggregate` | `ratio` exact else `count` | Stored; informational only — execution always starts with count/total/ratio from matched rows. |
| `check` | DSL trigger expr | Evaluated against `{count,total,ratio,...extra,extra}` after reduce lines; absent → trigger `count > 0`. |
| `examples` | Template string | Per-matched-row example template first 3 matched rows via `evaluateTemplate` merged context. |
| `severity` | DSL boolean expr | True sets `dynamicSeverity='high'` (upgrade only); errors ignored. |
| Any other key with non-empty value and key !== `reduce` | DSL expression | Stored in `pipeline.reduceExprs` preserving key case; evaluated after matching to `extra.<key>`. Literal `reduce` ignored. |

- No comments in detect block (`#` is not special). No detect block → default pipeline never triggers. Detect block without `match:` nor `check:` → `EMPTY_EMISSION` never triggers even if scan/aggregate present.

### 3.5 Pipeline Execution (`executePipeline`, `checkPipelineTrigger`)

1. Choose rows: sessions if `pipeline.scan === 'sessions'`, else `ctx.reqs` already enriched by detector registry via `toRuleRequestRows` (adds session `harness` and `humanTurn`).
2. If rows empty or no match/check expr → `EMPTY_EMISSION {count:0,total:0,ratio:0,examples:[],extra:{}}`.
3. Rule context `{thresholds}` if thresholds; `{patterns}` if non-empty; `{fileTypes}` if non-empty.
4. Compile match (`compileFilterWithContext`): textual replace every `thresholds.<key>` with `String(value)`, then `compileFilter`; per row context `{...row, ...ruleCtx}`. Parse errors throw out of pipeline → caught as `RuleFailure`. No match expr → predicate true all rows.
5. `matched = rows.filter`; `count = matched.length`, `total = rows.length`, `ratio = total > 0 ? count/total : 0`.
6. Reduce expressions in insertion order with `reduceCtx = {...ruleCtx, matched, all: rows, allReqs: ctx.reqs, allSessions: ctx.sessions, count,total,ratio, extra}`; `evaluateExpression` returns null on error (never throws); `extra[key]=val`; `reduceCtx[key]=val`; `reduceCtx.extra={...extra}` after each key. Later expressions can use earlier keys.
7. Emit overrides: numeric `extra.emitCount` overrides count; numeric `extra.emitTotal` overrides total; if either defined (regardless of type) recompute ratio; numeric `extra.emitRatio` overrides ratio; keys remain in extra.
8. Examples: first 3 matched rows; template context `{...row, ...ruleCtx, count,total,ratio, ...extra}`; else first non-empty `messageText` then `workspaceName`, truncated 80; skip if neither.
9. Dynamic severity: compile `severity` directive as trigger on `{count,total,ratio,extra}`; true → high; errors ignored.
10. Return `{count,total,ratio,examples,extra,dynamicSeverity?,matchedRows}`.

`checkPipelineTrigger`: no check → `emission.count > 0`; else replace `thresholds.<key>` strings, compile trigger, evaluate `{count,total,ratio,extra}`; compile/eval throw falls back to `emission.count > 0`.

### 3.6 `extra.*`, `emit*`, Scoping

- Non-reserved lines become extra keys readable in later reduce lines (top-level and `extra.<key>`), `check`, `severity`, and finding templates (`extra = {...thresholds, ...emission.extra}`, emission wins).
- `emitCount`/`emitTotal`/`emitRatio` override displayed count/total/ratio/template values; `emitTotal` narrows denominator without changing matched rows.
- `scan: requests` iterates request rows (`harness`, `humanTurn`); `scan: sessions` iterates session rows. `scope: both` conventionally uses `scan: requests` with `allSessions`/`allReqs`; `scope` affects preview total fallback, detail row kind (session if scope sessions else request), and calibrate row picking (legacy).
- Failure isolation: only exceptions thrown from `executePipeline` become `RuleFailure` (primarily parse errors compiling match; per-row eval errors false; reduce/check/severity errors swallowed). Failure error string stored; logged once per rule+message; previews show `Not evaluated: <error>`; Rule Editor/UI shows error, group "Incomplete". Current plugin RPC `getAntiPatterns` returns `failedRules`; Rules page displays rule evaluationError/threshold metadata; no live preview stats RPC (Deferred).

### 3.7 Type Coercion Summary

| Context | `toNum` | `toBool` |
|---|---|---|
| boolean | true→1,false→0 | as-is |
| number | as-is | `v !== 0` |
| string | `parseFloat` or 0 | `length > 0` |
| null/undefined | 0 | false |
| array | 0 | `length > 0` |
| object | 0 | true |

`looseEquals` as §3.3.

---

## 4. Field Schema and OpenCode Parser Coverage

### 4.1 Complete `FIELD_SCHEMA` (40 Fields; 39 Visible)

Source: `src/core/dsl/schema.ts`. `FieldInfo.type`: `'number' | 'string' | 'boolean' | 'string[]' | 'object' | 'object[]' | 'number | null'`; scopes `'request' | 'session' | 'both'`. Request rows used by rules/Playground/Explorer are `toRuleRequestRows(reqs, sessionMap)`: shallow copy of `SessionRequest` adding `harness` and derived `humanTurn`. Session scope uses raw `Session`. **`CoachService.getFieldSchema()` returns `VISIBLE_FIELD_SCHEMA = FIELD_SCHEMA.filter(f => f.name !== 'harness')` (39 fields)**, and Data Explorer uses that visible schema; `harness` remains present on DSL rows for rules.

| # | Name | Type | Scope | Description / OpenCode behavior |
|---|---|---|---|---|
| 1 | `requestId` | string | request | Message/user request ID (`msg.id` in OpenCode). |
| 2 | `timestamp` | number \| null | request | User message timestamp epoch ms. |
| 3 | `messageText` | string | request | Joined text parts or summary title; stored compacted/truncated in memory. |
| 4 | `responseText` | string | request | Assistant text parts (+ generated write code fenced blocks); cleared in memory after parse, re-read on detail. |
| 5 | `isCanceled` | boolean | request | Whether request canceled (OpenCode parser default false unless event indicates). |
| 6 | `agentName` | string | request | `msg.agent || 'OpenCode'`. |
| 7 | `agentMode` | string | request | `msg.agent || 'build'`. |
| 8 | `modelId` | string | request | First assistant message `modelID`. |
| 9 | `toolsUsed` | string[] | request | Tool part names; MCP tools prefixed `mcp_`. |
| 10 | `editedFiles` | string[] | request | Summary diff keys or tool edit paths + edit loc keys. |
| 11 | `referencedFiles` | string[] | request | Read-tool path args. |
| 12 | `slashCommand` | string | request | Slash command used (empty if none). |
| 13 | `variableKinds` | object | request | Currently `{image: N}` when image parts exist; otherwise `{}` (no `file` variable population from OpenCode parser). |
| 14 | `customInstructions` | string[] | request | Not populated by OpenCode parser. |
| 15 | `skillsUsed` | string[] | request | Not populated by OpenCode parser. |
| 16 | `firstProgress` | number \| null | request | Not populated by OpenCode parser (null). |
| 17 | `totalElapsed` | number \| null | request | Last assistant completion/created timestamp minus user timestamp. |
| 18 | `messageLength` | number | request | Raw user message length before truncation. |
| 19 | `responseLength` | number | request | Raw response length. |
| 20 | `userCode` | object[] | request | Code blocks `[{language,loc}]` extracted from raw message. |
| 21 | `aiCode` | object[] | request | Code blocks extracted from response text (+ generated write content fences). |
| 22 | `toolConfirmations` | object[] | request | Not populated by OpenCode parser (empty). |
| 23 | `promptTokens` | number \| null | request | Sum over assistant model calls of uncached input + cache read + cache write. |
| 24 | `completionTokens` | number \| null | request | Sum of assistant output tokens. |
| 25 | `cacheReadTokens` | number \| null | request | Sum cache read when `tokens.cache` reported; null when not reported, 0 when none. |
| 26 | `cacheWriteTokens` | number \| null | request | Sum cache write when reported; null/0 semantics same. |
| 27 | `reasoningEffort` | string | request | From `msg.variant` canonicalized, else model-id suffix; null/absent when unknown. |
| 28 | `workType` | string | request | `classifyWorkType` at request creation. |
| 29 | `humanTurn` | boolean | request | Derived: false if `nonHumanKind` present or carried false, else true. Read-only in row. |
| 30 | `sessionId` | string | session | OpenCode raw session ID. |
| 31 | `workspaceId` | string | session | `opencode-<rawSessionId>` from parser (Coach workspace map uses `opencode-<root>` for config health). |
| 32 | `workspaceName` | string | session | Basename of `directory` (`projectNameFromDir`) else `title || slug || 'unknown'`. |
| 33 | `location` | string | session | `'terminal'` for OpenCode parser. |
| 34 | `harness` | string | both | `'OpenCode'` on sessions and request rows; hidden from visible field schema. |
| 35 | `creationDate` | number \| null | session | First user timestamp or raw session time created. |
| 36 | `lastMessageDate` | number \| null | session | Last assistant/user timestamp or updated time. |
| 37 | `requestCount` | number | session | Number of user requests. |
| 38 | `requests` | object[] | session | SessionRequest array. |
| 39 | `hasDevcontainer` | boolean | session | Detected from `/workspaces/` paths via `detectDevcontainerFromRequests` (OpenCode directory). |
| 40 | `customInstructionsBytes` | number | session | Not populated by OpenCode parser (absent/undefined). |

Derived/extra request fields available in DSL (not listed in schema): every `SessionRequest` property (`nonHumanKind`, `compaction`, `todoSnapshot`, `promptCache`, `callRowsWithoutCacheData`, `contextUsage`, `subagentRuns`, `aiCredits`, `loggedTokens`, `endState`, `investigationDelegations`, `webDomains`, `userEventId`, `answerEvidence`, `curiosity`), plus `harness`, `humanTurn`. Session rows expose every `Session` property (`displayName`, `branch`, `repository`, `forkCount`, `forkedFromId`, `endReason`, `modelUsage`, `parentSessionId`, `workspaceRootPath`, `source`, etc.). Playground/Data Explorer reference lists only the 39 visible schema fields.

`humanTurn` helper (`human-turns.ts`): `isHumanTurn(req) = req.nonHumanKind == null`; `markNonHuman` sets curiosity excluded. `humanFollowUpGaps` computes gaps from end of assistant work (including automated turns extending work) to typed turns; overlapping typed work gets gap 0 if `workEnd !== typedEnd`.

### 4.2 Parser Coverage (`getParserCoverage`, `getParserPreview` — core only)

Source: `analyzer-dashboard.ts` (`PARSER_FIELDS` 28 = 4 core + 19 enrichment + 5 auto-computed, `isFieldPopulated`, `stringifyFieldValue`); methods exist on analyzer. **No RPC (rpc.ts) or GUI page exposes parser coverage/preview in current plugin** (Deferred / upstream-only). Core behavior: coverage groups all sessions unfiltered by workspace/harness; matrix `{populated,total}` per field/harness; preview chooses best request per harness score = populated fields (+100 focus field) + `timestamp/1e12`; fields `harness, sessionId, workspaceName, requestIndex, fields{value,populated}, populatedCount, totalFields`.

### 4.3 What OpenCode Populates

The plugin parses only OpenCode (SQLite V2/legacy or legacy JSON); every session has `harness:'OpenCode'`. There is no per-harness matrix in the UI. Known OpenCode parser population:
- Always/usually: `requestId`, `timestamp`, `messageText` (parts or title), `responseText`, `agentName` (default `OpenCode`), `agentMode` (default `build`), `modelId` (first assistant modelID), `toolsUsed`, `editedFiles`, `referencedFiles` (read tools), `variableKinds.image` when image parts, `totalElapsed` when timestamps exist, token fields when `tokens` present (cache fields null if no `tokens.cache` object, else sums), `reasoningEffort` from variant/model suffix, `workType`, `humanTurn`, `curiosity` (parsed in worker/host), `answerEvidence`.
- Often empty for OpenCode: `slashCommand`, `customInstructions`, `skillsUsed`, `firstProgress`, `toolConfirmations`, `customInstructionsBytes`; `promptComposition` absent.
- `nonHumanKind`: `compaction` (auto compaction part), `system` (all parts synthetic except user shell), or `subagent` (child session `parentID` fallback).
- `dict/format` rule examples that reference `harness` values/local IDE fields should be read as legacy compatibility; current UI vocabulary is OpenCode-only.

---

## 5. Complete Function Catalog, Metric Primitives, Regex Handling

### 5.1 Function Catalog (`FUNCTION_CATALOG`, 39 entries exposed in UI)

Source: `src/core/dsl/schema.ts`; categories `string`, `math`, `date`, `array`, `object`, `utility`. Exposed via `getFunctionCatalog` and Playground Reference. Semantics (interpreter dispatch) summarized with edge cases:

| Signature | Category | Description / semantics |
|---|---|---|
| `length(x)` | string | Array/string length; else 0. |
| `contains(s, sub)` | string | Both strings else false. |
| `startsWith(s, sub)` / `endsWith(s, sub)` | string | Both strings else false. |
| `matches(s, pattern)` | string | `pattern` string, regex literal `/re/flags`, inline `(?flags)`, or array (any match); non-string s false; safe compile; empty skipped. |
| `matchesAny(s, patterns)` | string | Any pattern in array (accepts single string); empty/blank matches nothing. |
| `lower/upper/trim(s)` | string | Non-string → `''`. |
| `truncate(s, n)` | string | If length > n adds `'...'`; non-string `''`. |
| `split(s, sep)` | string | Non-string `[]`; missing sep `''`. |
| `join(arr, sep)` | string | Non-array `''`; default sep `','`. |
| `abs/floor/ceil/round(n)` | math | `toNum`. |
| `min/max(a,b)` | math | Variadic in dispatch (`Math.min/max(...toNum)`); no args → ±Infinity. |
| `hour/dayOfWeek/month/year(ts)` | date | Local time; `ts<=0` → `-1`; day 0=Sun, month 0=Jan. |
| `includes(arr,val)` | array | Strict `Array.includes`; non-array false. |
| `some(arr,field)` | array | Any object element truthy field; field identifier or eval string. |
| `count(arr)` / `sum(arr,field)` / `avg(arr,field)` / `unique(arr,field)` / `flatUnique(arr,field)` | array | Non-array → 0; no field sums/averages/uses elements directly; flatUnique flattens sub-arrays into Set of strings. |
| `anyMatch(arr,pattern)` | array | 1 if any string matches pattern/array; non-array 0. |
| `reasoningEffortStats(reqs[,level])` | array | Returns `{premiumCount,totalKnown,total,ratio,topTier}`; default level high counts high+max, max only max; known values max/high/medium/low. |
| `instructionBloatStats(sessions[,maxBytes])` | array | Default maxBytes 4000; groups by workspace max finite numeric `customInstructionsBytes`; `{bloatedSessions,withInstructionsCount,totalSessions,maxBytes,p95Bytes}`; bloated if bytes > maxBytes; p95 index `min(n-1,floor(n*0.95))`. |
| `excessFileContextStats(reqs[,minFiles])` | array | Default 30; outlier length≥minFiles; `{outlierCount,totalReqs,ratio,p95Files,maxFiles}`. |
| `hasSkillByPattern(reqs,pattern)` | array | 1 if any skillsUsed matches pattern(s); empty patterns 0. |
| `keys/values(obj)` | object | Non-object/array → `[]`. |
| `has(obj,key)` | object | `asStr(key) in obj`; non-object false. |
| `coalesce(a,b,...)` | utility | First `v != null`; else null. |
| `iif(cond,t,f)` | utility | Lazy branches; missing false → null. |

### 5.2 Additional Interpreter Functions (`CALL_DISPATCH` beyond catalog)

`substr`, `substring`, `dayOfMonth`, `every`, `str`, `num`, `capsLetterRatio`, `capsWordRatio`, `sumLoc`, `sumLocFor`, `modelTier`, `classifyWork`, `first`, `at`, `lineCount`, `isStructured`, `hasProfanity`, `normalizeModel`, `flatSumField`, `slice`, `anyWhere`, `sumAiLoc`, `workTypeCount`, `hasReviewFollowup`, `groupTopKey`, `groupTopCount`, `groupTopShare`, `countWhere`, `sumField`, `avgField`, `flatCount`, `flatSomeWhere`, `adjacentPairCount`, `flowScoreStats`, `langExplorationWeeks`, `mdRatioByWorkspace`, `devcontainerStats`, `contextGapCount`, `yoloStats`, `duplicateGroups`, `profanityMatches`, `hasConstraint`, `someWhere`, `isSpecDriven`, `hasPlanUsage`, `autoApproveStats`, `groupTopBySum`, `uniqueCount`, `modelStats`, `hasPlanning`.

Key semantics:
- `modelTier(modelId)`: strips provider-style prefix and date suffix, lowercases, substring-matches a cost table in interpreter (differs from `constants.ts` `MODEL_MULTIPLIERS`; unknown → 0). Rules use `modelTier(modelId) >= 1` as "premium". Exact table in `interpreter.ts`.
- `classifyWork(text)`: first 300 chars against bug fix, refactor, test, documentation, devops, styling, configuration, performance, security, migration; default feature.
- `lineCount`, `isStructured`, `hasProfanity` (shared `containsProfanity`), `normalizeModel` (strips prefixes/date suffix, lowercases, empty→`untracked`).
- `countWhere(arr,field,op,value)`: ops `> >= < <=` numeric, `==/!=` loose, `matches` pattern, default truthiness; dotted paths/`.length`; non-array 0. `sumField`/`avgField` via `resolveField`; `flatCount` sums sub-array lengths; `flatSomeWhere` ops `== != startsWith contains matches`.
- `adjacentPairCount(sessions,minLoc,maxGapMs)`: adjacent request pairs where next is human, previous summed `aiCode.loc >= minLoc`, timestamps/elapsed valid, `0 <= gap <= maxGapMs` with `gap = next.timestamp - (prev.timestamp + prev.totalElapsed)`; returns `{count,avgLoc,avgGap}`.
- `flowScoreStats(sessions,minTimedReqs=3,rapidMs=30000)`: per session with ≥minTimedReqs timed human turns, sorted gaps via `humanFollowUpGaps` from assistant work end to human turns clamped ≥0; median gap; rapidRate = share gaps ≤ rapidMs; `score = round(rapidRate*60 + min(max(0,100 - median/1000),40))`; group by UTC date string of first human turn, avg/day; fragmented if avg<50; returns `{fragmentedDays,totalDays,avgScore,lowScoreRate}`.
- `langExplorationWeeks(reqs)`, `mdRatioByWorkspace(sessions,minLoc=100,docLangs=['markdown','md'])` (5% hardcoded), `devcontainerStats(sessions,reqs)` (legacy IDE harness set/`hasDevcontainer`; inert/zero for OpenCode rows), `contextGapCount(reqs)` (5 gap signals: no sub-agent via legacy agentName/agentMode check, no skills, no MCP tools, low file refs <0.1, low custom instructions <0.05 over legacy harness requests—inert for OpenCode), `yoloStats(reqs)` (autoApproveScope session/always), `duplicateGroups(reqs,minKeyLen=10,minCount=3)` (first 100 chars lowercased), `profanityMatches`, `hasConstraint` (first 500 chars), `someWhere`/`anyWhere` ops incl matches, `isSpecDriven`, `hasPlanUsage`, `autoApproveStats` (request counts), `groupTopBySum` (count = number of groups), `uniqueCount`, `modelStats` (`normalizeModelId`, topModel/topCount/topShare/modelCount/total), `hasPlanning`.

### 5.3 Metric Primitives (`METRIC_PRIMITIVES`, 10 entries)

Exposed by `getMetricPrimitives` and used for documentation/autocomplete/NL prompt; **not** the same list as loaded `.metric.md` definitions (§10). Fields `{id,name,description,scope,filter,aggregation,exampleTemplate?}`:

| ID | Name | Scope | Filter | Aggregation |
|---|---|---|---|---|
| `cancel_rate` | Cancellation Rate | requests | `isCanceled == true` | `ratio` |
| `avg_message_length` | Average Message Length | requests | `messageLength > 0` | `avg(messageLength)` |
| `avg_response_time` | Average Response Time | requests | `totalElapsed > 0` | `avg(totalElapsed)` |
| `unique_models` | Unique Models Used | requests | `modelId != ""` | `unique(modelId)` |
| `files_per_request` | File References per Request | requests | `messageLength > 0` | `avg(referencedFiles.length)` |
| `session_length` | Session Length | sessions | `requestCount > 0` | `avg(requestCount)` |
| `tool_usage_rate` | Tool Usage Rate | requests | `toolsUsed.length > 0` | `ratio` |
| `agent_mode_rate` | Agent Mode Usage | requests | `agentMode != "" && agentMode != "chat" && agentMode != "ask"` | `ratio` |
| `code_output_rate` | Code Output Rate | requests | `aiCode.length > 0` | `ratio` |
| `custom_instructions_rate` | Custom Instructions Rate | requests | `customInstructions.length > 0` | `ratio` |

### 5.4 Pattern and Regex Handling (`safe-regex.ts` + interpreter)

- Pattern forms: string, regex literal (recognized inside `matches` via `/^\/(.+)\/([gimsuy]*)$/`), array of strings (e.g. `patterns.<name>`). `patternStrings`: array filtered non-empty strings; non-empty string→`[string]`; otherwise `[]`. Empty/blank/non-string matches nothing.
- Inline flags: leading `(?gimsuy...)` split into flags/body; allowed `g i m s u y`.
- Safe compilation: `MAX_PATTERN_LEN=1000`; `isLikelySafe` rejects nested unbounded quantifiers, overlapping alternation under unbounded quantifier, nullable repeated bodies (lookaround nullable), max star height >2; invalid regex/flags rejected; cache keyed `pattern::flags` FIFO 256; rejected set avoids repeat warnings; rejection warns via `warnCore('SafeRegex',...)`.
- `testSafe(re, input)` null→false, input truncated `MAX_TEST_INPUT_LEN=100_000`, resets `lastIndex=0`, exceptions false.
- `matches` string pattern uses `compilePattern`; regex literal uses `compileSafe`; array any-match. `matchesAny`/`anyMatch`/`hasSkillByPattern` compile each; ops `matches` use `matchesPattern` (array or string).
- Frontmatter inline patterns with commas must be quoted (`"!{3,}"`) due comma-based list split.

---

## 6. Metric Files Anatomy and Metric Engine (`src/core/metric-engine.ts`)

### 6.1 File Anatomy

```
---
id: weekend-requests
name: Weekend Requests
scope: requests          # sessions selects sessions; anything else requests
version: 1
tags: [wellbeing, time]
---

# Filter
dayOfWeek(timestamp) == 0 OR dayOfWeek(timestamp) == 6

# Metric
ratio                    # count | ratio | sum(field) | avg(field) | min(field) | max(field) | unique(field) | percentile(field, N)

# Examples
{{messageText | truncate:60}} ({{dayOfWeek(timestamp)}})
```

- Frontmatter parser `parseYamlLike`: flat map; skips blanks and whole-line `#`; supports `- item` lists under indented key; colon split at first `:`; empty value means sub-object/list follows; inline list via shared `splitInlineList` and `yamlLikeValue` (quoted scalar via `readQuotedScalar`, else number if `/^[\d.-]+$/`, else text); `true`/`false`; no nested maps/anchors/multiline.
- Required `id` and `name` non-empty; else `null`. `scope`: exact `'sessions'` else `'requests'`. `version` `numericValue || 1`; `tags` via `stringListValue`.
- Sections via `extractSection(body, heading)`: regex `^#\s+<heading>\s*$` case-insensitive single `#`; ends at next `\n#` column-0 heading (even in fences); trimmed/empty→null: `# Filter` → filterExpr default `''`; `# Metric` → aggregationExpr default `'ratio'`; `# Examples` → exampleTemplate default `''`.
- `source` default `'built-in'`; loader sets layer + `sourceFilePath`.

### 6.2 Aggregation Types and Formulas

`parseAggregation(expr)` (case-insensitive): `'ratio'`→ratio; `'count'`→count; regex `^(sum|avg|min|max|unique|percentile)\((\w[\w.]*)\s*(?:,\s*(\d+))?\)$`→`{type,field,percentile?}`; anything else defaults count.

`computeAggregation(agg, matchedRows, totalRows)`:
- count = matched length; ratio = `total > 0 ? matched.length/total : 0`; sum = Σ `toNum(resolveField(row,field))`; avg = 0 if empty else sum/matched.length; min = `reduce(Math.min, Infinity)`; max = `reduce(Math.max, -Infinity)`; unique = Set size of resolved field values (objects by reference); percentile: numeric sorted ascending, empty→0, `p = (percentile ?? 50)/100`, `idx = floor(p*(n-1))`, value at idx. `resolveField` handles dotted paths and array/string `.length`; `toNum` string parseFloat NaN→0.

`evaluateMetric(filterExpr, aggregationExpr, exampleTemplate, rows, thresholds?)`:
- resolves threshold **template** placeholders in filter via `fillTemplate(filterExpr,{thresholds})` (only `{{thresholds.x}}`; direct `thresholds.x` not substituted unlike pipeline);
- compiles filter (`compileFilter`; parse errors throw; per-row errors false); matched;
- `value = computeAggregation`; `count = (agg.type==='count'||'ratio') ? matched.length : value`; `total = rows.length`; `ratio = total>0 ? matched.length/total : 0`;
- examples first 3 matched rows: template via `evaluateTemplate(template,row)` or first non-empty `messageText`/`workspaceName`/`sessionId` truncated 80;
- returns `DetectorEmission` with extra `{matchedCount, aggregationType, aggregationField?, aggregationValue?}`.
- `evaluateTrigger(triggerExpr, emission, thresholds?)`: empty trigger → count>0; else template thresholds, compile trigger, evaluate `{count,total,ratio,extra}`.

### 6.3 Templating / Variable Substitution

- Metric `# Examples` uses `evaluateTemplate(template,row)`: `{{expr | filter:arg}}`; missing→`''`; eval error leaves literal; `truncate` appends `...` only if longer N (default 80); `clip` always appends `...`; other filter names ignored; pipe arg `parseInt || 80`.
- Rule text templates use `fillTemplate` (`{{path}}` only, numbers integer/1 decimal).
- DSL pipe in match/check/reduce uses `evaluatePipe` filters (`truncate, lower, upper, trim, round, floor, ceil, abs, pct, fixed, locale`); `clip` only in `evaluateTemplate`.

### 6.4 Calibration, Test Cases, Rule Extensions (core; RPCs not exposed)

- `calibrate(filterExpr, aggregationExpr, triggerExpr, rows, thresholds?)`: evaluates metric/trigger; extracts first numeric field from filter regex `^(\w[\w.]*)\s*[<>=!]`; distribution `min,max,p25=floor(n*.25),p50=floor(n*.5),p75=floor(n*.75)`; returns `{datasetSize, scope, flaggedCount, flaggedPct (1dp), distribution|null, triggered, lastRun YYYY-MM-DD}`.
- `serializeCalibration` HTML comment block; `stripCalibration` removes trailing block.
- `runTestCases(filterExpr, aggregationExpr, triggerExpr, testCases, thresholds?)`: each case one row `{...defaultRow(), ...input}` (defaultRow has request/session zero/empty fields, timestamp now, message lengths 0, humanTurn true, session ids test, harness field value in source, creationDate/lastMessageDate now, requestCount 1, requests []); evaluates metric+trigger; actual `flagged`/`clean`; result `{index,expected,actual,passed,emission}`.
- `parseRuleExtensions(markdown)`: frontmatter via `parseYamlLike`; `# Filter`→filterExpr, `# Trigger`→triggerExpr, `metric`→metricRef, `requires`→requires[], `# Test Cases` parsed from blocks split on `\n\s*-\s+input:`; each block needs strict JSON `{...}` input and `expect: flagged|clean`; unparseable skipped.
- `resolveDependencies(ruleRequires)`: topological sort, cycle skip, missing errors; pure helper not wired runtime.
- **Current plugin RPCs:** metric primitives/list via `getMetricPrimitives`, `getMetricList`; `getMetricList` returns `{id,name,scope,tags,filterExpr,aggregationExpr,source}` for built-in + approved personal/project metrics. `calibrateRule`/`runRuleTests` RPCs and Rule Editor inline-test buttons are **Deferred / upstream-only**; core functions/tests remain.
- **Metrics in rules not wired:** `parseRuleExtensions` reads `metric`/`requires`, but `parsePipeline`/`executePipeline` never consult metrics; no `metrics.*` namespace. Built-in metric definitions are browsable/insertable as filter expressions in Playground; loading/trusting personal/project metrics is implemented for the metric list and coverage gates.

---

## 7. Inline `# Tests` Semantics and Defaults

Source: `src/core/rule-parser.ts` (`parseTestFixtures`), `src/core/rule-inline-tests.ts`, tests.

```markdown
# Tests
```test
{messageText: "fix bug", messageLength: 7} -> triggered
{messageText: "Refactor the authentication middleware to use JWT tokens", messageLength: 60} -> clean
```
```

- Only first ```` ```test ```` block (`/```test\s*\n([\s\S]*?)```/`) read; non-blank lines only.
- Each line split at **last** `->`; right trimmed/lowercased must be exactly `triggered` or `clean`; else skipped. Left converted from relaxed JSON (double-quoted preserved; single-quoted converted; bare keys `key:`→`"key":`; escapes preserved) then `JSON.parse`; unparseable skipped. `DetectionRule.tests = Array<{input, expect}>`.
- `runInlineTests(rule)`:
  1. `resolved = resolveInheritance(rule)`.
  2. Each test creates `RULE_TEST_ROWS = 100` copies, each its own session (`testSession(input, copy)`).
  3. `testSession`: splits input into session fields (`FIELD_SCHEMA` scope !== 'request': sessionId, workspaceId, workspaceName, location, harness, creationDate, lastMessageDate, requestCount, requests, hasDevcontainer, customInstructionsBytes) vs request fields; timestamp string → `new Date(value).getTime()` local; request `createRequest({timestamp:DEFAULT_TIMESTAMP, ...fields, messageText: fields.messageText ?? '', responseText: fields.responseText ?? ''})`, then requestId `'test-'+copy`, then `...fields` override; session `{sessionId:'test-'+copy, workspaceId:'test', workspaceName:'test', harness:DEFAULT_HARNESS, ...sessionFields, requests:[request]}` via createSession.
  4. Defaults: `DEFAULT_HARNESS` is a legacy core constant; `DEFAULT_TIMESTAMP = new Date(2026,0,14,12)` local noon Wed; text defaults ''; request defaults from createRequest; `humanTurn` false when `nonHumanKind` set (even if line sets true) or line sets false, else line boolean or true.
  5. `actual = runDetector(resolved, reqs, sessions) ? 'triggered' : 'clean'`; runDetector builds detector with skipIdeDetectors false, uses toRuleRequestRows, throws on evaluation error.
  6. Result `{line(1-based), input, expected, actual, passed}`.
  7. Because each line is repeated 100× in separate sessions, any single line clears typical sample-size thresholds; lines cannot encode multi-row/under-threshold cases (use unit tests).
- Built-in rules with `# Tests` blocks (11): `agent-mode-for-asks`, `cache-hit-starvation`, `context-engineering-gaps`, `frustration-signals`, `late-night-coding`, `lazy-prompting`, `no-custom-instructions`, `no-plan-mode`, `no-spec-driven-development`, `verbose-output`, `weekend-overwork`. `rule-inline-tests.test.ts` runs all blocks and asserts guards; remaining 34 have no inline tests. `runRuleTests` RPC not exposed in plugin (Deferred); `testRule` RPC tests markdown via detect block only.

---

## 8. Rule Evaluation Pipeline, Engine, Scoring, NL Compilation (Current Plugin)

### 8.1 Rule Selection and Detector Inputs

- `detectAntiPatterns(reqs, sessions, skipIdeDetectors, sessionOf?)`: builds context `{reqs: toRuleRequestRows(...), sessions, skipIdeDetectors}`; active detectors from `getAllRules()` (layers + overrides), excluding `requiresIdeContext` when skipIde true; each detector resolves inheritance, parses pipeline, runs pipeline, catches failure into `RuleFailure`, checks trigger, maps to AntiPattern; returns `{patterns, failures}`. `runDetectors` returns patterns; `runEmitters` executes pipelines without trigger check; `runDetector(rule,...)` runs one with skipIde false and throws on failure.
- `toRuleRequestRows(reqs, sessionsOrMap)` resolves session by identity; copies request with `harness` from session/carried and derived `humanTurn`.
- `emissionToAntiPattern(emission, rule)`: pct `(count/total*100).toFixed(0)+'%'`; vars; severity dynamic ?? rule severity; description/suggestion templates or defaults; details capped `MAX_DETAILS=200` sorted timestamp desc; workspace-kind details if `extra.workspaces` array; session/request row detail timestamp/message(120)/model/workspace; weeklyHist continuous last 12 ISO weeks.
- `evaluateRule(rule, emission|null)`: null/0 → not triggered; else fills templates/severity/examples.
- Engine facade `RuleEngine`: `init`, `loadProject`, `getRules`, `getRule`, `runAll`, `runEmittersOnly`, `testMarkdown(markdown, reqs, sessions)` (creates in-memory rule side effect), `previewRule`, `updateThresholds`, `getLayerInfo`, paths.
- `getRulePreviewStats` computes per active rule `{ruleId, ruleName, triggered, occurrences, total, pct(1dp), severity, group, previewDescription, previewExamples, evaluationError?}` in core; plugin RPC `getRuleSource`/`testRule`/`getRules`/`getRuleCoverage` provide subset; live preview stats/histograms RPC is **Deferred**.

### 8.2 Inheritance (`resolveInheritance`)

`extends: parent-id`; parent looked up in `getAllRules()`; chains recursively resolved; cycles detected via visited set (warn, unresolved child); missing parent warns and returns rule. Child overrides truthy `id,name,severity,group,scope,description,descriptionTemplate,suggestionTemplate,exampleTemplate`; shallow-merges thresholds/patterns/fileTypes (child wins per key); keeps child rawSource, conditions fallback parent, tags fallback parent, version child||parent, tests child if non-empty else parent, source/sourceFilePath child. Because parsed defaults are truthy, omitted child fields may override parent (e.g., scope defaults requests); documented core nuance.

### 8.3 Severity Weights, Group Scores and Sample Size

`detectors/scoring.ts`, `analyzer-patterns.ts`:
- `SEVERITY_PENALTIES = {high:12, medium:7, low:3}`.
- Scored groups: `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`; `context-management` not scored in group cards/weekly.
- `groupDetectorCount = getDetectorGroupCounts(skipIde)[group] - failedRulesInGroup`; `maxDetectors = count || 8`; `penalty = Σ severity penalties` (dynamic severity); `maxPenalty = maxDetectors*12`; `score = max(0, round(100*(1 - penalty/maxPenalty)))`; `scoreToStatus` ≥70 good, ≥40 needs-improvement, else critical. No score-level sample factor; each rule enforces thresholds; empty week = 100.
- Wins/losses trend as §1.2; weekly scores base per-request penalties (prompt-quality short/no-context; code-review fast accept; tool-mastery no tools/slash; session-hygiene cancellation all + hours human only) minus observed severity penalties / budget. `computeWeeklyTrend` counts cancellations/short/no-context + human late-night/weekend + observations.
- `getAntiPatterns` merges detector patterns + native curiosity patterns (and config/context apps in `Analyzer.getAntiPatterns`); failures from detectors; group incomplete state exposed via `failedRules`; `getDetectorGroupCounts` includes context-management:0.

### 8.4 Current Plugin Rule RPCs and Registry

Current `rpc.ts` rule/playground methods:
- `getRules()` (metadata list), `getRuleSource({ruleId})` → `{source}`, `saveRule({markdown, ruleId?})`, `testRule({markdown, filter?})` (detect block; source personal; skipIde false; returns `{ok,triggered,occurrences,total,pct,severity,description,suggestion,examples(first 5),error?}`), `updateRuleThreshold({ruleId,key,value})`, `getRuleCoverage({filter?})`, `getRuleTrust()`, `approveRuleFile({filePath})`, `rejectRuleFile({filePath})`, `revokeRuleFile({filePath})`; `evaluateExpression({expr,scope,filter})`, `getFieldSchema()`, `getFunctionCatalog()`, `getMetricPrimitives()`, `getMetricList()`, `getDataExplorerFields`, `getDataExplorer({field,filter})`, `compileNlRule({prompt,group?,severity?,scope?})`, `explainRule({ruleId,filter?})`.
- Upstream Rule Editor RPCs (`getRuleEditor`, `getRulePreview`, `getRulePreviewStats`, `getRulePreview` history, `generateRule` editor path, `testRuleLive`, `explainOccurrence`, `getRegistryCatalog`, `importRegistryRules`, `reviewLocalRules`, `calibrateRule`, `runRuleTests`, `testRuleCases`) are **not registered in this plugin** (Deferred / upstream-only). Current Rules page uses getRuleSource/testRule/saveRule/explainRule/threshold/trust RPCs; Playground uses evaluateExpression/compileNlRule/saveRule/reference RPCs.

### 8.5 Natural-Language Rule Compilation Behavior

**A. `compileNlRule` (current plugin: `CoachService.compileNlRule`, RPC + Rules/Playground generate)**

- If `llmGenerator` exists: call `buildRuleCompilePrompt(prompt, options)` (embeds FIELD_SCHEMA + FUNCTION_CATALOG, required frontmatter and sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` with `detect` block, groups/severity/scope, thresholds guidance, untrusted guard). Strip markdown fence if present, else raw; validate via `parseRule` (requires frontmatter `---`, id/name/group/severity/scope valid; `parseRule` accepts any valid frontmatter regardless of sections). On success return `{markdown, valid:true, usedLlm:true, notes:["Generated by configured OpenCode model."]}`. On error/invalid fall through.
- Fallback `compileNaturalLanguageRule(prompt, options)` (`src/core/rule-compiler.ts`): its own `compileLlm` requires a host model API not present in OpenCode Desktop (returns null), so heuristic runs and returns `{markdown, usedLlm:false, notes}`. Heuristic output: id slug 40 chars, name prompt trunc 60, guessed group/scope, thresholds; `# Filter`/`# Trigger`/`# When Triggered`/`# How to Improve`/`# Examples`/`# Test Cases` with two fixed cases unrelated to filter; **no `# Detection Logic`/detect block**, so rules must be edited to add a detect block before pipeline triggers. `compileNlRule` returns `{markdown, valid: !!rule, usedLlm, notes}`; empty prompt → `{markdown:"", valid:false, usedLlm:false, notes:[], error:"Empty prompt"}`.
- Heuristic keyword mappings: short/lazy/brief/terse → messageLength < maxLength(30) etc.; cancel → isCanceled; night/late → hour window 22–6; weekend; no file/context/reference; long/mega sessions; tool/agent; generic.

**B. `explainRule` (current plugin)**

- `{ruleId, filter?}`; lookup rule (`"Rule not found"` error otherwise); source = `getRuleSourceEngine(rule.id) ?? ""`; if source, testRule(source, filter) to get description/suggestion/examples; if llmGenerator: `generateCoachText` with `buildRuleExplainPrompt({ruleId,name,description,suggestion,examples})` → trimmed explanation `{ok:true, explanation, usedLlm:true}`; on failure/absent fallback `localRuleExplanation(input)` or `Rule: <name>`, `{ok:true, explanation, usedLlm:false}`. Current GUI Rules detail shows Explanation card/error; no Explain Occurrence RPC (Deferred).

**C. Upstream editor generateRule / dsl-cheatsheet / explainOccurrence** are **Deferred / upstream-only**.

---

## 9. Built-In Rules Catalog (45 Rules)

All built-in rules live in `src/core/rules/`; parsed frontmatter summary below. `requiresIdeContext: true` appears on 10 rules: `agentic-no-tools`, `agent-mode-for-asks`, `auto-approve-terminal`, `instruction-bloat`, `no-custom-instructions`, `no-devcontainer`, `no-file-context`, `no-skills`, `no-slash-commands`, `yolo-mode` (not skipped in plugin due no harness filter; legacy IDE-scoped rules usually no-op on OpenCode rows). OpenCode is the only session harness; rules that filter for legacy harness names have no matches unless noted.

| ID | Name | Group | Sev | Scope | IDE-only | Thresholds / Patterns | Detects / Triggers (summary) |
|---|---|---|---|---|---|---|---|
| `abandon-sessions` | Abandoned Sessions | session-hygiene | low | sessions | no | `maxAbandonRate: 0.4`, `minSample: 10` | sessions with 1 request; ratio >0.4 and count >10 |
| `agent-mode-for-asks` | Agent Mode for Simple Questions | prompt-quality | medium | requests | yes | `maxMessageLength: 80`, `minSample: 10`, `maxRatio: 0.15` | agent-mode requests <80 chars with no tools/aiCode/refs/edits not canceled; ratio >0.15, count >10 |
| `agentic-no-tools` | Agentic Without Tools | tool-mastery | low | requests | yes | `minSample: 10` | agentic request (`agentMode=="agent"` or agentName nonempty) with empty toolsUsed; count >10 |
| `auto-approve-terminal` | Auto-Approved Terminal Commands | code-review | medium | requests | yes | `minAutoApprove: 20`, `minTerminalAutoApprove: 10` | confirmations terminal auto-approved >10 and total >20 |
| `auto-avoidance` | Auto Model Avoidance | tool-mastery | medium | requests | no | `minTopShare: 0.6`, `minSample: 30` | top premium model (`modelTier>=1`) share >0.6, no auto model, total >30 |
| `broken-flow-state` | Broken Flow State | session-hygiene | medium | sessions | no | `rapidFollowupSec: 30`, `sessionMinReqs: 3`, `shallowScore: 25`, `lowScoreRate: 0.6`, `minDays: 5` | low-score day rate >0.6 and totalDays ≥5; severity high if rate >0.8 |
| `cache-hit-starvation` | Prompt Cache Starvation | tool-mastery | medium | requests | no | `minPromptTokens: 5000`, `minSample: 20`, `minCacheRate: 0.1` | requests promptTokens >5000 with cache fields reported; count >20 and ΣcacheRead/ΣpromptTokens <0.1 |
| `caps-lock` | Caps Lock Rage | prompt-quality | medium | requests | no | `minLength: 10`, `capsRate: 0.9`, `minReqs: 1` | messageLength ≥10 and capsLetterRatio ≥0.9; count ≥1 |
| `context-engineering-gaps` | Context Engineering Gaps | prompt-quality | medium | both | no | `minReqs: 30`, `fileRefMinRate: 0.1`, `instructionMinRate: 0.05` | 5 gap signals (subagents, skills, MCP, file refs, legacy instruction rate only if reported); emitCount = gapCount, emitTotal = 4+(instr reported >0); gapCount>0 && reqs≥30; severity high if gaps ≥4 (instr signal inert for OpenCode) |
| `copy-paste-blindness` | Copy-Paste Blindness | code-review | high | sessions | no | `minAiLoc: 50`, `minSessions: 3` | sessions ≥2 reqs, AI LoC ≥50, no refinement keywords/edits after first; count ≥3 |
| `excessive-file-context` | Excessive File Context | prompt-quality | medium | requests | no | `minFiles: 30`, `minOutliers: 10`, `maxRatio: 0.005` | outlierCount ≥10 and ratio ≥0.005 |
| `frustration-signals` | Frustration Signals | prompt-quality | medium | requests | no | `capsRate: 0.4`, `minWords: 3`, `minReqs: 2`; `frustration` patterns | messageLength ≥10 and (frustration pattern match or capsWordRatio ≥0.4); count ≥2 |
| `high-cancellation` | Excessive Cancellations | session-hygiene | medium | requests | no | `maxCancelRate: 0.15`, `highSeverityRate: 0.3` | canceled ratio >0.15 (no min sample; highSeverityRate unused) |
| `instruction-bloat` | Instruction Bloat | prompt-quality | medium | sessions | yes | `maxBytes: 4000`, `minBloated: 1` | workspace max customInstructionsBytes >4000 (OpenCode parser does not populate, so no matches) |
| `late-night-coding` | Late-Night Coding | session-hygiene | low | requests | no | `lateNightHour: 5`, `minSample: 10` | human turn, local hour [0,5); count >10 |
| `lazy-prompting` | Lazy Prompting | prompt-quality | medium | requests | no | `minChars: 30`, `maxRatio: 0.3`, `minSample: 10` | `0 < messageLength < 30`; ratio >0.3 and count >10 |
| `low-constraint-usage` | Low Constraint Usage | prompt-quality | medium | requests | no | `minReqs: 30`, `minMessageLength: 40`, `constraintRate: 0.08`; `constraintKeywords` declared | substantial prompts ≥40 lacking constraint regex; substantialTotal ≥30 and count/substantialTotal >0.92 |
| `low-markdown-ratio` | Low Markdown Output Ratio | prompt-quality | medium | sessions | no | `markdownRatio: 0.05`, `minTotalLoc: 100`, `minWorkspaces: 1`; fileTypes/patterns declared | workspaces with <5% markdown LoC among code/doc langs; lowCount ≥1; severity high if overall <0.02 |
| `mcp-tool-bloat` | Tool / MCP Bloat | tool-mastery | medium | sessions | no | `maxToolsPerSession: 40`, `minSessions: 3` | distinct tools/session >40; count ≥3 |
| `mega-sessions` | Mega Sessions | session-hygiene | high | sessions | no | `maxMessages: 50` | sessions requestCount ≥50; count >0 |
| `model-overreliance` | Model Overreliance | tool-mastery | medium | requests | no | `maxTopModelRate: 0.8`, `minSample: 10`, `minModels: 3` | top model share >0.8, modelCount <3, total >10 |
| `no-custom-instructions` | No Custom Instructions | tool-mastery | medium | requests | yes | `minRate: 0.05`, `minReqs: 20` | legacy IDE harness requests with empty customInstructions; usage <0.05 and reported >20 (no OpenCode matches) |
| `no-devcontainer` | Unsandboxed Terminal Execution | code-review | medium | both | yes | `minTerminalReqs: 20`, `terminalRate: 0.2` | legacy IDE hosted terminal requests ≥20 and rate ≥0.2 (no OpenCode matches) |
| `no-file-context` | Missing File Context | prompt-quality | medium | requests | yes | `maxNoContextRate: 0.7`, `minSample: 10` | no referenced/edited files; ratio >0.7 and count >10 |
| `no-language-exploration` | No Language Exploration | code-review | low | requests | no | `minSample: 10`, `minWeeks: 4`, `recentWeeks: 8` | recentNew ==0 and totalWeeks ≥4; emitCount weeksSinceNew; severity high if >12 |
| `no-plan-mode` | Never Uses Plan Mode | tool-mastery | medium | requests | no | `minReqs: 30`, `agentRate: 0.3` | broad plan-capable harness regex includes OpenCode; agentic requests; no plan usage; planLoggedReqs ≥30 and agentRatio ≥0.3 |
| `no-skills` | No Skills Usage | tool-mastery | low | requests | yes | `minReqs: 50` | all requests skillsUsed empty and total >50 |
| `no-slash-commands` | No Slash Commands | tool-mastery | low | requests | yes | `minRate: 0.02`, `minReqs: 20` | empty slashCommand; usage rate <0.02 and total >20 |
| `no-spec-driven-development` | No Spec-Driven Development | prompt-quality | medium | sessions | no | `minAgentSessions: 5`, `specRate: 0.2`, `planRate: 0.15`; spec patterns | sessions ≥3 reqs not spec-driven (extension/keywords/lists/heading/plan); specSessionTotal ≥5 and specRate <0.2 (planRate unused) |
| `no-spec-structure` | Unstructured Task Starts | prompt-quality | medium | sessions | no | `minAgentSessions: 5`, `structuredRate: 0.15` | sessions ≥3 reqs with agent-mode request and unstructured first prompt; agentSessionTotal ≥5 and count/agentSessionTotal >0.85 |
| `premium-for-lookup-questions` | Premium Model for Lookup Questions | tool-mastery | medium | requests | no | `minSample: 10`, `maxRatio: 0.1`, `maxMessageLength: 120` | premium model, 0<len<120, no aiCode/tools, lookup question regex; ratio >0.1 and count >10 |
| `premium-waste` | Premium Model Waste | tool-mastery | medium | requests | no | `minSample: 10`, `maxMessageLength: 50` | premium model, 0<len<50, no aiCode; count >10 |
| `profanity` | Hostile Language | prompt-quality | medium | requests | no | `minReqs: 1` | messageLength >0 and hasProfanity; count ≥1 |
| `reasoning-effort-overuse` | Reasoning Effort Overuse | tool-mastery | medium | requests | no | `minSample: 20`, `maxRatio: 0.5` | high/max effort; totalKnown >20 and ratio >0.5 |
| `repeated-prompts` | Repeated Prompts | prompt-quality | medium | requests | no | `minDuplicates: 3`, `highThreshold: 20` | duplicateGroups(matched,10,minDuplicates); totalDupes ≥3; severity high if >20 |
| `runaway-agent-loops` | Runaway Agent Loops | session-hygiene | high | requests | no | `minToolsPerReq: 15`, `minReqs: 3` | requests toolsUsed ≥15 and agentic; count ≥3 |
| `session-drift` | Session Drift | session-hygiene | medium | sessions | no | `maxWorkTypes: 4`, `minReqsPerSession: 5`, `minSessions: 3` | sessions requestCount ≥5 and workTypeCount ≥4; count >3 |
| `slow-responses` | Slow Responses | session-hygiene | low | requests | no | `slowMs: 30000`, `minCount: 5` | totalElapsed >30000 and >0; count >5 |
| `speed-accept` | Speed Accept (No Review) | code-review | high | sessions | no | `minAiLoc: 20`, `maxGapMs: 15000`, `minOccurrences: 5` | adjacent pairs prev AI LoC ≥20 and next human prompt ≤15s; pairs ≥5 |
| `tunnel-vision` | Single-Workspace Tunnel Vision | code-review | low | sessions | no | `maxTopRate: 0.95`, `minReqs: 50`, `minWorkspaces: 3` | top workspace share >0.95, sum ≥50, workspaces ≥3 |
| `verbose-output` | Verbose Model Output | prompt-quality | medium | requests | no | `minCompletionTokens: 5000`, `maxMessageLength: 200`, `minSample: 10`, `maxRatio: 0.1` | completionTokens >5000 and 0<length<200; ratio >0.1 and count >10 |
| `verbose-prompt-no-compression` | Verbose Prompts Without Compression | prompt-quality | low | requests | no | `minMessageLength: 800`, `minSample: 15`, `maxRatio: 0.2` | length ≥800 with ≥2 filler words and no compression skill; ratio >0.2 and count >15 |
| `vibe-coding` | Vibe Coding | code-review | high | sessions | no | `minAiLoc: 100`, `maxUserPrompts: 5`, `minSessions: 3` | sessions AI LoC ≥100, requests ≤5, unstructured first prompt; count ≥3 |
| `weekend-overwork` | Weekend Overwork | session-hygiene | low | requests | no | `maxWeekendRate: 0.25`, `minWeekendReqs: 20` | human turns Sat/Sun; ratio >0.25 over typedReqs and count >20 |
| `yolo-mode` | YOLO Mode | code-review | high | requests | yes | `autoApproveRate: 0.9`, `minConfirmations: 15` | auto-approved share >0.9 and confirmations ≥15 |

Rules are editable via `getRuleSource`/`saveRule`; threshold sliders call `updateRuleThreshold` (writes + auto-approves). Broken rules surface `evaluationError` in `getRuleCoverage`? (coverage catches per-workspace errors as 0); `getAntiPatterns.failedRules` has failure details. `getRuleCoverage` returns occurrences per rule × workspace name (triggered emission count else 0), computed by running each rule on requests/sessions filtered per workspace; Rules page renders top 15 rules with cells colored 0 / <5 / <20 / ≥20.

---

## 10. Built-In Metrics Catalog (10 `.metric.md` Files)

Source: `src/core/metrics/*.metric.md`; loaded by `loadMetricsFromDir` at builtin registration and reloaded for personal/project via trust gate. Exposed by `getMetricList` (with `source`) and Playground Reference `Metrics (N)`.

| ID | Name | Scope | Tags | # Filter | # Metric | # Examples |
|---|---|---|---|---|---|---|
| `agentic-no-tools` | Agentic Without Tools | requests | tool, agent | `agentMode == "agent" AND toolsUsed.length == 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{agentMode}}, {{modelId}})` |
| `canceled-requests` | Canceled Requests | requests | session, cancel | `isCanceled == true` | `ratio` | `"{{messageText \| truncate:80}}" ({{modelId}})` |
| `capslock-messages` | All-Caps Messages | requests | prompt, frustration | `matches(messageText, "/^[A-Z\\s!?.,]{20,}/")` | `count` | `"{{messageText \| truncate:80}}"` |
| `late-night-requests` | Late Night Requests | requests | wellbeing, time | `hour(timestamp) >= 22 OR hour(timestamp) < 6` | `ratio` | `{{messageText \| truncate:60}} at {{hour(timestamp)}}:00` |
| `mega-sessions` | Mega Sessions | sessions | session, size | `requestCount > 40` | `count` | `{{workspaceName}} ({{requestCount}} requests)` |
| `no-custom-instructions` | No Custom Instructions | requests | tool, instructions | `customInstructions.length == 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{agentMode}})` |
| `no-file-refs` | No File References | requests | context, files | `referencedFiles.length == 0 AND editedFiles.length == 0` | `ratio` | `"{{messageText \| truncate:80}}"` |
| `short-messages` | Short Messages | requests | prompt, quality, length | `messageLength < 30 AND messageLength > 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{messageLength}} chars)` |
| `slow-responses` | Slow Responses | requests | performance, latency | `totalElapsed > 30000` | `count` | `"{{messageText \| truncate:60}}" took {{totalElapsed}}ms ({{modelId}})` |
| `weekend-requests` | Weekend Requests | requests | wellbeing, time | `dayOfWeek(timestamp) == 0 OR dayOfWeek(timestamp) == 6` | `ratio` | `{{messageText \| truncate:60}} ({{dayOfWeek(timestamp)}})` |

Notes:
- Distinct from `METRIC_PRIMITIVES` (also 10 entries, different ids/semantics; §5.3).
- Metrics are not referenced from the rule pipeline: `parseRuleExtensions` parses `metric` frontmatter only as metadata; no `metrics.*` namespace; `metric:` is absent from built-in rules. Metrics can be evaluated via metric-engine functions/tests and browsed in Playground by inserting their filter expression; `getMetricList` powers Playground Reference. Deferred: full metric evaluation in rule DSL/Playground metric selection.
- Personal/project metric files are trust-gated and loaded in `sync`, with rejections/approvals shared via `getRuleTrust` (`kind:'metric'`).

---

## 11. Versioning, Compatibility Notes, and Constants

### 11.1 Versions and Compatibility

- Rule `version` defaults 1; metric `version` defaults 1 (`numericValue || 1`); loaded not enforced; built-ins use version 1/2; no migration.
- Rule id is frontmatter `id`; loader registers by filename; filename/id equality not enforced. Duplicate ids within layer: later registration (readdir order) overwrites; across layers higher wins.
- Frontmatter is YAML subset (no anchors/aliases/multiline scalar literal blocks; whole-line comments; `0.40` becomes string dropped from thresholds; limited escapes; inline lists split outside quotes; single quote `''`; backslash escapes only `\`/`"` in double quotes).
- Regex guard: >1000 chars, nested quantifiers, nullable repeated bodies, overlapping alternation, invalid regex/flags rejected (false, warning logged); input truncated 100k; `.length` unaffected.
- DSL errors: match parse errors → `RuleFailure`/not evaluated; reduce parse errors return null silently; check parse errors fall back to count>0; per-row filter eval errors false; unknown function throws InterpreterError (caught by wrappers; unknown in unreached branch may not throw).
- CRLF: parser equivalence; `patchThresholds` preserves CRLF; `serializeRule` emits LF; `cleanRuleMarkdown` normalizes CRLF→LF; inline tests convert string timestamps locally.
- Load caps: `MAX_FILES_PER_DIR=200`; rejected/pending files not parsed. Trust storage file `~/.ai-engineer-coach/rule-trust.json`; approval key version v1; rejection key v1; legacy raw-path approval keys read; Windows canonical keys lowercase; hash match invalidates on any edit; rejecting persists until hash changes; revoke removes approval and reloads.
- Current tests cover parser roundtrip all 45 built-ins, 11 inline test blocks, threshold patch preservation, rule isolation, trust durability/revocation/metric layer behavior, cache-hit-starvation null/zero semantics, coverage/Test Rule RPCs, Data Explorer/Playground visible schema (harness hidden), OpenCode parser fixtures, plugin GUI e2e mock.

### 11.2 Constants and Limits

| Constant | Value | Where / meaning |
|---|---|---|
| Rule count | 45 built-in rule files | `src/core/rules/` (16 prompt-quality, 9 session-hygiene, 8 code-review, 12 tool-mastery, 0 context-management) |
| Metric count | 10 built-in `.metric.md` files | `src/core/metrics/` |
| IDE-context rules | 10 (`requiresIdeContext: true`) | listed §9; not skipped in plugin (no harness filter) |
| `MAX_FILES_PER_DIR` | 200 | loader cap per layer directory (rules/metrics) |
| `RULES_DIR_NAME` | `.ai-engineer-coach/rules` | personal/project |
| Metrics dirs | `~/.ai-engineer-coach/metrics`, `<workspaceRoot>/.ai-engineer-coach/metrics`, builtin `src/core/metrics` | loader; same trust gate |
| Trust file / keys | `~/.ai-engineer-coach/rule-trust.json`; approval `aiEngineerCoach.ruleTrust.v1`; rejection `aiEngineerCoach.ruleTrust.rejected.v1` | `src/trust-store.ts` + `rule-trust.ts` + `coach-service.ts` |
| `SEVERITY_PENALTIES` | high 12, medium 7, low 3 | scoring |
| Group score status | ≥70 good, ≥40 needs-improvement, else critical | `scoreToStatus`; GUI labels ≥80/60/40 |
| Fallback detector count | 8 when group count 0 | `maxDetectors = count \|\| 8`, `maxPenalty = maxDetectors*12` |
| `MAX_PARSE_DEPTH` | 64 | DSL parser |
| `MAX_EVAL_STEPS` / `MAX_EVAL_DEPTH` | 5,000,000 / 500 | interpreter |
| `MAX_PATTERN_LEN` / `MAX_TEST_INPUT_LEN` | 1000 / 100,000 | safe regex |
| Regex cache | 256 FIFO | safe regex |
| `RULE_TEST_ROWS` | 100 | inline test repetitions |
| Inline test defaults | timestamp local noon Wed 2026-01-14; workspaceId/Name `test`; sessionId/requestId `test-<copy>`; legacy harness constant | `rule-inline-tests.ts` |
| `MAX_DETAILS` / weekly hist | 200 / 12 weeks | anti-pattern output |
| `FF_TOKEN_REPORTING_ENABLED` | `true` | token usage/burndown/credits enabled |
| `FIELD_SCHEMA` count | 40 total; 39 visible in RPC/Data Explorer/Playground (`harness` filtered) | `schema.ts`, `coach-service.ts` |
| `FUNCTION_CATALOG` count | 39 | schema; `CALL_DISPATCH` has 89 handlers |
| `METRIC_PRIMITIVES` count | 10 | schema |
| `PARSER_FIELDS` count | 28 (4 core, 19 enrichment, 5 auto-computed) | core coverage only (no RPC) |
| `MODEL_MULTIPLIERS` vs interpreter `modelTier` table | differ intentionally (vendored duplication); `modelTier` used by rules | `constants.ts` vs `interpreter.ts` |
| Plugin contract / config | contract `1.22`; RPC id `ai-engineer-coach`; preferences key `ai-engineer-coach.preferences.v1` | `gui/plugin.toml`, `gui/host.ts`, `src/rpc.ts` |
| LLM helper budget | no retry/timeout wrapper in `src/llm.ts`; model calls via host `experimental.generate.text` after `redactSecrets` | Deferred upstream timeout/budget constants are not active |
| Settings/trust data | `~/.ai-engineer-coach/settings.json` (`monthlyTokenBudget`), `rule-trust.json` | local files |

### 11.3 Current OpenCode Behavior Notes / Deferred Discrepancies

1. **Five vs four scored groups:** core scores four groups; `context-management` has native findings only and no built-in rules/score card. Current plugin preserves this; docs claiming five scored categories are upstream-only.
2. **Metrics not wired into rules:** no `metrics.*` namespace; metric frontmatter only parsed metadata; metrics browsable/tested in metric-engine; rule pipeline does not evaluate metrics (Deferred).
3. **Playground NL output lacks detect block:** heuristic `compileNlRule` emits `# Filter`/`# Trigger` format; `testRule`/pipeline only execute `# Detection Logic` detect block; user must edit generated rule; LLM path validates parseRule only (not sections) and may omit detect block unless prompt followed. `testRule` uses detect block only.
4. **Playground/Data Explorer UI:** Playground uses Run (not Evaluate) single response; Data Explorer Open in Playground does not pass field/expression; Data Explorer filter heuristics minimal fill-rate text; both are linked in sidebar (unlike upstream).
5. **match/aggregate/reduce:** legacy parser match regex vs pipeline DSL runtime uses DSL; `aggregate:` informational; `reduce:` ignored, arbitrary non-reserved keys reduce.
6. **Unused rule fields:** `highSeverityRate`, `planRate`, `patterns.constraintKeywords`, `fileTypes.documentation`, `docFileExtensions` declared but unused/duplicated inline in detect expressions.
7. **Inline humanTurn precedence:** a line setting `nonHumanKind` makes `humanTurn` false even if line sets `humanTurn:true`.
8. **`context-engineering-gaps` group/inert signals:** all built-ins use prompt-quality/session-hygiene/code-review/tool-mastery; custom-instructions signal only for legacy harness rows (inert for OpenCode).
9. **Legacy IDE rules:** several rules remain built-in but cannot match OpenCode-populated fields; their presence keeps 45 total rule count and parser roundtrip/tests. No separate workspace opt-in; project rules/metrics are trust-gated per file; rejected state durable until content changes; revoke reloads.
10. **Rule trust RPCs/UI current:** Rules page has Approve/Reject/Revoke cards and layer counts; no review modal/QuickPick commands; no `reviewLocalRules` command; no `generateRule` editor path; no live preview histograms; no `calibrateRule`/`runRuleTests` RPC. Threshold slider writes+auto-approves; save queues pending and registers in memory; preview-only slider override is Deferred.
11. **`cache-hit-starvation`** example line in frontmatter is unused (detect block supplies examples); not functional issue.
12. **OpenCode-only vocabulary:** current plugin records sessions with harness `OpenCode`; field `harness` exists internally but hidden from visible schema; no multi-harness docs/UI/breakdown/rules require legacy harness names. Legacy harness constants/comments in vendored core are retained only for upstream compatibility and test fixtures.
