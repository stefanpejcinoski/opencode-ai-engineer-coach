# Appendix — Rule DSL and Rules

> Reference specification for recreating the AI Engineer Coach rule system: rule/metric file format, layers and trust, DSL grammar and semantics, field/function catalogs, pipeline evaluation, scoring, built-in rules and metrics, and constants.
>
> **Primary source files:** `src/core/dsl/{types,lexer,parser,interpreter,safe-regex,schema,index}.ts`; `src/core/rule-{parser,loader,trust,engine,engine-facade,pipeline,rows,thresholds,summary,compiler,inline-tests}.ts`; `src/core/metric-engine.ts`; `src/core/detector-registry.ts`; `src/core/detectors/scoring.ts`; `src/core/analyzer-patterns.ts`; `src/core/analyzer-dashboard.ts`; `src/core/analyzer.ts`; `src/core/analyzer-base.ts`; `src/core/frontmatter-values.ts`; `src/core/markdown-fences.ts`; `src/core/human-turns.ts`; `src/core/parser-shared.ts`; `src/core/types/{rule-types,session-types,analytics-types,rpc-types}.ts`; `src/core/rules/*.md` (45 files); `src/core/metrics/*.metric.md` (10 files); `src/extension.ts`; `src/webview/panel-rpc.ts`; `src/webview/dsl-cheatsheet.ts`; `src/webview/panel-llm.ts`; `docs/AUTHORING_RULES.md`; `AGENTS.md`; `README.md`; tests `src/core/dsl/*.test.ts`, `src/core/rule-*.test.ts`, `src/core/cache-hit-starvation-rule.test.ts`.
>
> **Code vs docs convention:** code is authoritative; discrepancies are called out explicitly.

---

## 1. Rule System Overview, Layering, Directories, Trust Model, File Formats

### 1.1 Purpose and Layering

Every detection rule and metric is a self-contained markdown file with YAML-like frontmatter plus a markdown body containing a detection DSL block (rules) or `# Filter` / `# Metric` sections (metrics). No code changes are required to add one.

Rules are loaded from three layers, lowest to highest precedence (`src/core/rule-loader.ts`, `src/core/rule-engine.ts`):

| Layer | Rules directory | Metrics directory | Trust | Precedence |
|---|---|---|---|---|
| Built-in | `dist/rules/` at runtime (falls back to `src/core/rules/` when `dist/rules/` is absent); source: `src/core/rules/*.md` | `dist/metrics/` or `src/core/metrics/`; source: `src/core/metrics/*.metric.md` | Implicitly trusted | Lowest |
| Personal | `~/.ai-engineer-coach/rules/*.md` (`path.join(os.homedir(), '.ai-engineer-coach/rules')`) | `~/.ai-engineer-coach/metrics/*.metric.md` | Trust-gated | Middle |
| Project | `<workspaceRoot>/.ai-engineer-coach/rules/*.md` | `<workspaceRoot>/.ai-engineer-coach/metrics/*.metric.md` | Trust-gated AND requires Workspace Trust | Highest |

- `RULES_DIR_NAME = '.ai-engineer-coach/rules'`; helpers `getPersonalRulesDir()`, `getProjectRulesDir(workspaceRoot)`.
- Merging on `getAllRules()`: map by rule `id`; built-in < personal < project < in-memory overrides (`inMemoryOverrides`, added by `setUserRule`; used for saved/edited/threshold-patched rules). In-memory overrides win over everything.
- `setUserRule` forces `source = 'personal'` if it was `'built-in'`. `removeUserRule(id)` only removes in-memory overrides.
- `createRuleFromMarkdown(markdown)` parses, sets `source='personal'`, empty `sourceFilePath`, adds in-memory override via `setUserRule`.
- `clearLayerRules('personal'|'project')` clears that layer's source map and invalidates its parse cache; `loadPersonalRules` / `loadProjectRules` clear then re-register. `loadProjectRules` returns `0` without reading files when Workspace Trust is false (logs "Workspace is not trusted; skipping project rules"). Same guard for project metrics.
- File scan: only `*.md` for rules, `*.metric.md` for metrics; hard cap `MAX_FILES_PER_DIR = 200` files per directory (after filtering; first 200 in `readdirSync` order; logs a warning; excess ignored). Missing directory returns 0 silently. Unreadable file is warned and skipped; other files continue.
- Built-in registration is one-shot (`builtinRegistered` / `builtinMetricsRegistered` flags). `registerAllBuiltinRules()`/`registerAllBuiltinMetrics()` are safe to call repeatedly. `loadAllRuleLayers(workspaceRoot?, trustGate?)` returns `{builtin, personal, project}` counts; builtin count from `loadBuiltinRules().length`. Async variants exist (`loadAllRuleLayersAsync`, `loadAllMetricLayersAsync`) used by extension activation.
- `loadAllMetricLayers` clears the metric store first; personal/project metric loads do not clear (they overwrite by id in `METRIC_STORE`).
- Initialization side effect: importing `detector-registry.ts` executes `registerAllBuiltinRules(); registerAllBuiltinMetrics(); loadPersonalRules();` at module load (lines 16–18). Extension activation separately sets the trust gate/workspace trust provider and calls `loadAllRuleLayersAsync` + `loadAllMetricLayersAsync`, then invalidates the detector registry.
- Extension activation (`src/extension.ts`): sets `vscode.workspace.isTrusted` provider, clears pending list, loads rules+metrics, logs counts (`rules-loaded`, `metrics-loaded`), and registers commands:
  - `aiEngineerCoach.open` / `.reload` / `.exportSummary`: await ready; if pending files exist, run approval review first; then open dashboard / reload / export summary.
  - `aiEngineerCoach.reviewLocalRules`: if pending exist, run approval review; else list approved entries for revocation; if none, show "No pending or approved local rule files."
  - `onDidGrantWorkspaceTrust`: reloads rule and metric layers, invalidates detector registry, reloads dashboard.

### 1.2 Trust Model (Personal and Project Files)

Implemented in `src/core/rule-trust.ts` (dependency-free; uses a `Memento`-compatible store) and wired in `src/extension.ts`.

- **Threat model:** a repository could drop `.ai-engineer-coach/rules/` whose DSL runs when the dashboard opens; local personal/project markdown is therefore not trusted by default.
- **Trust on first use (TOFU):**
  1. Loader consults a `TrustGate` for every personal/project rule and metric file: `gate.isAllowed(filePath, content)`.
  2. Approval map is stored in VS Code `globalState` under key `aiEngineerCoach.ruleTrust.v1` as `Record<canonicalPath, { hash, approvedAt }>`.
  3. `hashContent(content)` = SHA-256 hex of UTF-8 content.
  4. `canonicalApprovalKey(filePath)` = `path.resolve(filePath)`, lowercased on `win32`; lookup also falls back to raw `filePath` for legacy entries.
  5. `isApproved(store, filePath, content)` returns true only when an entry exists and `entry.hash === hashContent(content)`. **Any edit changes the content hash and invalidates prior approval** (the file becomes pending again).
  6. Blocked files are skipped by the loader and reported via `gate.onBlocked(PendingEntry)` into an in-memory `pendingByPath` map keyed by absolute path. `PendingEntry = { filePath, layer: 'personal'|'project', kind: 'rule'|'metric', hash, content }` (raw content retained for preview and re-registration).
  7. `createTrustGate(store)` returns `{ isAllowed: isApproved, onBlocked: addPending }`. If no gate is supplied (tests/scripts), loaders allow everything. `setDefaultTrustGate` / `setDefaultTrustStore` allow downstream helpers; extension sets both to the shared `globalState` gate/store.
- **Pending → review → approve → reload flow:**
  - On open/reload/exportSummary, if `getPending().length > 0`, `reviewPendingTrust` shows a modal warning: `"N local rule/metric file(s) was/were found on disk but have not been approved to run. These files execute custom DSL expressions and could be malicious. Review before loading?"` with detail listing `- [layer/kind] filePath`, buttons `Review & Approve` / `Skip`.
  - `Review & Approve` opens a multi-select QuickPick titled "Approve local rule/metric files"; each item shows basename, `${layer} ${kind} · ${modified since approval on <date> | never approved} · sha256 ${hash.slice(0,12)}`, detail = full path, initially unpicked. Placeholder: "Select files to approve. Unselected files will remain blocked."
  - For each picked item: `approve(store, filePath, content)` records `{hash, approvedAt: Date.now()}`; success info message "Approved N file(s). Reloading rules..."; `promptAndReload` clears pending, reloads all rule/metric layers with the gate, invalidates detector registry, calls `DashboardPanel.current?.reload(true)`.
  - `purge`/revocation: `revoke(store, path)` removes canonical + raw keys; `clearAllApprovals` empties map. `reviewLocalRules` with no pending shows approved entries in a multi-select QuickPick titled "Revoke approval for local rule/metric files" (description `approved <date> · sha256 <prefix>`), revokes selected, shows "Revoked N approval(s). Reload the dashboard to re-scan." `removePending`/`clearPending` manage in-memory pending.
- **Saving from the editor/playground does NOT auto-approve:** `saveRule` writes the file and registers it in memory for the current session via `createRuleFromMarkdown`, but deliberately does not record trust, so editor- or LLM-generated DSL is pending review after reload (explicit comment in `panel-rpc.ts`).
- **Workspace Trust:** separate from TOFU. Project-layer rules and metrics execute repository-sourced DSL and are skipped entirely when `vscode.workspace.isTrusted` is false (`setWorkspaceTrustProvider(() => vscode.workspace.isTrusted)`; tests default trusted).

### 1.3 File Formats

- **Rule file:** `<id>.md`; frontmatter delimited by `---` lines; body sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` (with ```` ```detect ```` fenced block), optional `# Tests` (with ```` ```test ```` block). Loader id is filename without `.md`; parser id is frontmatter `id` (code does not enforce equality, though docs say they must match).
- **Metric file:** `<id>.metric.md`; frontmatter; body sections `# Filter`, `# Metric`, `# Examples`.
- Docs refer to "45 built-in rules" and "10 built-in metrics"; the repository contains exactly 45 rule files and 10 metric files (verified by directory listing).

---

## 2. Rule File Anatomy

### 2.1 Frontmatter Grammar (`src/core/rule-parser.ts`)

Frontmatter must match `^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$`. If absent or malformed → `parseRule` returns `null`. Line endings CRLF are handled because lines are trimmed and values compare without `\r`.

`readFrontmatter(markdown)` is the shared grammar used by both parsing and in-place threshold editing (`readFrontmatter` returns `{ fields: FrontmatterField[]; body }` with source offsets):

- Whole-line `#` comments and blank lines are skipped. (A `#` after a value is part of the value; no inline comments.)
- A top-level key line matches `^(\w[\w-]*):\s*(.*)$` on the trimmed line. Lines that do not match are skipped.
- A key whose value is `''` or `'|'` opens a block (`field.block = []`). Following lines that are indented by two or more whitespace characters and contain `:` belong to that block (key = text before first colon trimmed; value = rest trimmed). Any other line ends the block. Block lines may use spaces or tabs (`\s{2,}`).
- Repeated keys/blocks: the last occurrence wins (also within a block).
- `valueStart` records where each value begins in the markdown; `lineAt` trims value text (removing `\r`) and adjusts offset.

Value parsing:
- Top-level value:
  - `[a, b, ...]` → inline list, items parsed with `splitInlineList` then `parseScalar`.
  - `true` / `false` → booleans.
  - Number if `Number.parseFloat(value)` is not NaN and `String(num) === value` (so `2` → 2, `-0.25` → -0.25, `0.40` → **string** `"0.40"` because `String(0.4) !== "0.40"`, `Infinity` → number Infinity).
  - Otherwise `parseScalar`: quoted scalar via `readQuotedScalar`, else strip one leading and one trailing quote character (`replaceAll(/^['"]|['"]$/g, '')`).
- Nested (block) value (`parseNestedValue`): same inline list, else number when `String(parseFloat(v)) === v`, else scalar. Note threshold values written as `0.40` therefore parse as a **string** and are dropped from `thresholds` (only numbers are kept by `extractRuleMaps`).
- Quoted values and inline lists (`src/core/frontmatter-values.ts`):
  - Inline list splits on commas outside quoted items. An item starting with a quote (after optional spaces) runs to its closing quote; a quote elsewhere is literal (`[don't, x]` = two items). If a quote never closes, fallback splits on every comma.
  - Double quotes: `\\` → `\`, `\"` → `"`; every other backslash is kept literally (so `"\d"` and `"\\d"` both mean `\d`); `\n`/`\t` are not unescaped. Single quotes: `''` → `'`; backslash always literal.
  - Values whose quote is unclosed or has trailing text fall back to legacy behavior (outer quote stripped).
- `parseRule` does **not** expose `metric`/`requires` on `DetectionRule`; those are parsed only by `parseRuleExtensions` (metric-engine): `metric` string via `stringValue`, `requires` string list via `stringListValue` (comma/whitespace split for string or quoted scalar).

### 2.2 Frontmatter Keys, Types, Defaults

| Key | Type / values | Required | Default | Notes |
|---|---|---|---|---|
| `id` | string | Yes | — | Must be truthy; used as rule key for merging. |
| `name` | string | Yes | — | Human-readable name. |
| `group` | `prompt-quality` \| `session-hygiene` \| `code-review` \| `tool-mastery` \| `context-management` | Yes | — | Must be one of the `PRACTICE_GROUPS` keys; else parse fails. |
| `severity` | `high` \| `medium` \| `low` | Yes | — | Else parse fails. Drives score penalty. |
| `scope` | `requests` \| `sessions` \| `both` | No | `requests` | Invalid value → parse fails. `both` is accepted; pipeline scan defaults to requests unless `scan: sessions`. |
| `requiresIdeContext` | boolean | No | `false` | `fm.requiresIdeContext ?? false`. If true, rule is skipped when `skipIdeDetectors` is true (harness filter selected and not `Local Agent*` and not `Xcode`). |
| `version` | number | No | `1` | `fm.version \|\| 1`. |
| `tags` | inline list of strings | No | `[]` | `fm.tags \|\| []`; non-arrays survive only if parsed value is array (top-level list). |
| `thresholds` | block of `key: number` | No | `{}` | Only entries whose parsed value is `typeof number` are kept; strings/lists dropped. Referenced as `thresholds.<key>` in match/check (textually replaced) and in templates. |
| `patterns` | block of `key: string \| string[]` | No | `{}` | String value is normalized to `[string]`; arrays kept. Referenced as `patterns.<key>`. |
| `fileTypes` | block of `key: string \| string[]` | No | `{}` | String normalized to `[string]`; arrays kept. Referenced as `fileTypes.<key>`. |
| `extends` | string rule id | No | `undefined` | Stored as `extendsRule`; resolved by `resolveInheritance`. |
| `metric` | string metric id | No | — | Only in `parseRuleExtensions().metricRef`; not used by pipeline/registry. |
| `requires` | string list | No | — | Only in `parseRuleExtensions().requires`; `resolveDependencies` exists in metric-engine (topological sort of rule dependency ids) but is not wired into the detector pipeline. |

Validation in `parseRule`: frontmatter present; `id`, `name`, `group`, `severity` truthy; group in valid set; severity in valid set; scope (default requests) valid. Otherwise returns `null`. Unknown frontmatter keys are ignored.

### 2.3 Body Sections

Section extraction (`parseSection(body, heading)`):
- Finds a line matching `^#+\s+<heading>\s*$` (case-insensitive; 1+ `#` allowed), ignoring lines inside fenced code blocks as determined by `fencedLines` (`src/core/markdown-fences.ts`: CommonMark-like backtick/tilde fences, up to 3-space indent, closing fence at least as long, stray unclosed markers skipped, one-line ```js``` not a marker, CRLF handled). Section ends at the next non-fenced heading matching `^#+(\s|$)` or EOF; trims result.

| Heading | Maps to | Default when missing/empty | Used for |
|---|---|---|---|
| `# Description` | `description` | `defaultRuleDescription(name)` = `Detects ${name.toLowerCase()} patterns.` | Rule list summary / detail. `ruleSummary()` returns Description unless empty or containing `{{...}}`, in which case default text is shown so placeholders never render in lists. |
| `# When Triggered` | `descriptionTemplate` | `'{{count}} occurrences detected.'` | Finding description; template filled when triggered. |
| `# How to Improve` | `suggestionTemplate` | `'Review your practices.'` | Finding recommendation; template filled when triggered. |
| `# Examples` | `exampleTemplate` | `''` | Notice: runtime `examples:` line in the detect block overrides example generation; `DetectionRule.exampleTemplate` is parsed/metadata but `executePipeline` uses `pipeline.examplesTemplate` only (falling back to messageText/workspaceName). |
| `# Detection Logic` | also legacy `conditions` via `parseDetectionLogic` | `[]` | Runtime pipeline parses the raw ```` ```detect ```` block itself (see §3.8). Legacy conditions are stored on the rule but not executed by the pipeline. |
| `# Tests` | `tests` via `parseTestFixtures` | `[]` | Inline test fixtures (`-> triggered` / `-> clean`); see §7. |
| `# Filter`, `# Trigger`, `# Test Cases` | `RuleExtensions` via `parseRuleExtensions` (metric-engine) | `''`, `''`, `[]` | Used by `calibrateRule`, `runRuleTests`, and legacy/NL-generated formats; **not** used by normal rule execution or Test Rule. |

`parseRule` sets `maxExamples: 3`, `rawSource: markdown`, `source: 'built-in'` initially (loaders override), `sourceFilePath: ''`.

Legacy `parseDetectionLogic` (stored as `conditions`, types in `types/rule-types.ts`) parses lines in the first ```` ```detect ```` block beginning with `filter:`, `check:`, `aggregate:`, `group-by:`, `match:`, `custom:` into `RuleCondition` objects (`filter-requests`, `ratio-check`, `count-check`, `aggregate`, `group-by`, `regex-match`, `custom`, `field-check`). Note the `match:` line is parsed by legacy parser as regex pattern with flags `'i'`, while the pipeline parser treats `match:` as a full DSL expression. Runtime behavior follows the pipeline parser, not `conditions`.

### 2.4 Template Variables and Formatting

Two template engines exist:

1. **`fillTemplate(template, vars)`** (`rule-parser.ts`) — used for `When Triggered` / `How to Improve` descriptions in `evaluateRule` and `emissionToAntiPattern`. Supports `{{var}}`, `{{extra.key}}`, `{{thresholds.key}}`, nested dot paths (`\w+(?:\.\w+)*`). Number: integer → `String(val)`; non-integer → `val.toFixed(1)` (so `0.005` prints `0.0`). `null`/`undefined` → `''`; string → itself; boolean → `String`; array → `join(', ')`; object → `JSON.stringify`. Unknown path → `''`.
   - Variables supplied: `count`, `total`, `ratio` (0–1), `pct` (e.g. `"30%"` — computed with `(count/total*100).toFixed(0)` when triggered), `extra` = `{ ...rule.thresholds, ...emission.extra }`, `thresholds` = rule thresholds.
2. **`evaluateTemplate(template, row)`** (`dsl/index.ts`) — used for metric `# Examples` and detect `examples:` lines. Replaces `{{expr}}` (non-greedy `.+?`): optional pipe `| filter[:arg]`; parses/evals `expr` with the DSL against the row; `null`/undefined → `''`; supports template filters `truncate` (only appends `...` if result longer than N; default N 80) and `clip` (always appends `...` after substring N; default 80); other filter names are ignored (value printed raw); non-string `truncate`/`clip` ignored; parse/eval exception returns the literal `{{rawExpr}}` untouched. Expressions can include function calls, e.g. `{{flatSumField(requests, "aiCode", "loc")}}`, `{{coalesce(cacheReadTokens, 0)}}`.
   - Note: `{{message}}` is **not** a schema/row field. In pipeline `examples:` templates the context is `{...row, ...ruleCtx, count,total,ratio, ...extra}` (reduce values flattened at top level, no `extra` wrapper object). `{{extra.x}}` therefore only resolves if the row itself has an `extra` object; built-in detect examples use direct fields or `{{thresholds.x}}` / reduce keys. Legacy comment examples using `{{message}}` are not populated by the pipeline unless the row has a `message` field.

### 2.5 Serialization and Line Endings

`serializeRule(rule)` (`rule-parser.ts`) produces LF markdown with frontmatter keys in fixed order: `id`, `name`, `group`, `severity`, `scope`, `requiresIdeContext: true` (only if true), `version`, `tags` (if non-empty, formatted with `formatInlineList` — quotes only items needing it: leading/trailing whitespace, contains comma, or starts/ends with quote), `extends` (if set), `thresholds` block, `patterns` block (every pattern value quoted via `quoteScalar`: `"` → `\"`, `\` → `\\`), `fileTypes` block; then body sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples` (if non-empty), `# Detection Logic` with serialized legacy conditions (if any, using `filter:`/`check:`/`aggregate:`/`match:`/`group-by:`/`custom:` lines). It does **not** serialize `# Tests`, `metric`, or `requires`; stripping `# Tests` on a full roundtrip would lose test fixtures for rules without rawSource (only used when `rawSource` empty; `getRuleSource` returns rawSource when present). Round-trip tests cover all built-in frontmatter fields/sections except tests.

CRLF handling:
- Parsing strips `\r` via trimming so CRLF and LF produce identical results (tested in `rule-parser.test.ts` for frontmatter, patterns, quoted values, sections).
- `patchThresholds` (`rule-thresholds.ts`) edits only the number slice on each changed threshold line, preserving indentation, spacing, CRLF `\r`, comments, and all other text; it reads frontmatter via `readFrontmatter`, uses only the last `thresholds:` block and last repeated key, accepts numbers matching `/^[-+]?(?:(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|Infinity)$/`, rejects non-finite new values (`invalid-value`), missing block (`no-thresholds`), unknown key (`unknown-key`), non-number written value (`not-a-number`); if every key can be set it applies edits from last to first so offsets stay valid; unchanged numeric-equal values are left as written (`0.40` for `0.4`); `updateRuleThresholds` verifies each requested key reads back equal, else returns `null` leaving rule unchanged. Setting thresholds to current values returns the existing rule unchanged (no override); otherwise creates an in-memory override keeping layer/sourceFilePath/maxExamples. For a rule without markdown (`rawSource === ''`), thresholds are merged and the whole rule is re-serialized.

---

## 3. Detection DSL Grammar and Semantics

### 3.1 Lexer (`src/core/dsl/lexer.ts`)

- Whitespace: space, tab, `\r`, `\n` skipped (newlines are whitespace; multi-line expressions allowed wherever whitespace is).
- Keywords (case variants): `AND`/`and`, `OR`/`or`, `NOT`/`not`, `TRUE`/`true`, `FALSE`/`false`.
- Two-char operators: `<=`, `>=`, `==`, `!=`; single-char: `<`, `>`, `(`, `)`, `[`, `]`, `.`, `,`, `|`, `:`, `+`, `*`, `/`, `-`.
- `/` is division (`SLASH`) if the previous token is `NUMBER`, `IDENTIFIER`, `)`, or `]`; otherwise it starts a regex literal `/pattern/flags` where flags are any run of `[gimsuy]`. Regex literal is emitted as a **STRING token** with value `"/pattern/flags"` (always quoted by the scanner; unclosed runs to EOF). Within pattern, `\` escapes the next char (backslash and char both kept).
- `-`: if the previous token is absent or one of `(`, `,`, comparison/logical/arithmetic operators, and the next char is a digit, it is lexed as part of a negative NUMBER token; otherwise MINUS.
- Numbers: start with digit (or leading `-` in unary context); continue over digits and `.` (multiple dots accepted by lexer; `parseFloat` reads the numeric prefix).
- Strings: `"..."` or `'...'`; backslash skips the next character and appends it (so `\"` → `"`, `\\` → `\`, `\n` → `n`); unclosed string runs to EOF (no error).
- Identifiers: `[A-Za-z_][A-Za-z0-9_]*`.
- Unexpected character throws `LexerError`: `Lexer error at position <pos>: Unexpected character '<c>'`.
- EOF token appended at input length.

### 3.2 Parser (`src/core/dsl/parser.ts`)

Recursive descent; grammar (highest to lowest precedence):

```
expr        := or_expr
or_expr     := and_expr ('OR' and_expr)*            // left-assoc
and_expr    := not_expr ('AND' not_expr)*           // left-assoc
not_expr    := 'NOT' not_expr | comparison
comparison  := addition (('<'|'>'|'<='|'>='|'=='|'!=') addition)?   // at most one
addition    := multiplication (('+'|'-') multiplication)*
multiplication := pipe (('*'|'/') pipe)*
pipe        := primary ('|' IDENT (':' primary)?)*
primary     := NUMBER | STRING | BOOLEAN | array | '(' expr ')' | call_or_field
array       := '[' (expr (',' expr)*)? ']'
call_or_field := IDENT ( '(' (expr (',' expr)*)? ')' ('.' IDENT)* | ('.' IDENT)* )
```

- `MAX_PARSE_DEPTH = 64`; exceeding throws `Parse error at position <pos>: Expression too deeply nested (max depth 64)`.
- Comparison is non-associative (one operator only); trailing tokens throw `Parse error at position <pos>: Unexpected trailing token '<v>'`; mismatched delimiters expect messages with token names.
- Pipe argument uses `parsePrimary` (so `| truncate:80`, `| truncate:thresholds.n` work, but not arbitrary expressions unless parenthesized).
- Function calls can be followed by `.field` (e.g. `first(requests).messageText`).
- Boolean literal parsed from value lowercased === 'true'.

### 3.3 Evaluation and Type Coercion (`src/core/dsl/interpreter.ts`)

- Limits: `MAX_EVAL_STEPS = 5_000_000` AST evaluations per top-level `evaluate()` call (counter resets when `evalDepth === 0`; includes pipe iterations); `MAX_EVAL_DEPTH = 500`; exceeding throws `InterpreterError("DSL runtime error: evaluation budget exceeded (5000000 steps)")` or `"expression nesting too deep"`.
- Identifier resolution: only own properties of context (`Object.hasOwn`), else `undefined`.
- Field access `a.b`: if object is nullish → `undefined`; if `typeof obj === 'object'` (includes arrays) reads own field only (returns `undefined` for `__proto__`, `constructor`, `prototype`, or missing property); if field is `'length'` and obj is string or array → `length` (note arrays hit the object branch first and own `length` exists); otherwise `undefined`. So `referencedFiles.length`, `variableKinds.file`, `patterns.frustration` work; missing nested fields yield `undefined`.
- Logical: `AND`/`OR` short-circuit and return boolean (coerced via `toBool`); `NOT` returns `!toBool(...)`.
- Comparisons `< > <= >=` coerce both sides with `toNum`; `==`/`!=` use `looseEquals`: strict `===` true; both nullish true; number vs string compares `a === parseFloat(b)` (NaN → false); string vs number symmetric; boolean vs number compares `1/0`; otherwise false (arrays/objects compare by reference only).
- Arithmetic `+ - * /` coerce with `toNum`; division by zero returns `0` (not Infinity/NaN).
- `toNum(v)`: number as-is; boolean → 1/0; string → `parseFloat`, NaN → 0; null/undefined/object/array → 0.
- `toBool(v)`: boolean as-is; number → `v !== 0`; string → length > 0; nullish → false; array → length > 0; other objects → true.
- Array literals evaluate elements to JS array.
- Unknown function throws `InterpreterError('Unknown function: <name>')`.
- Pipes: unknown filter throws `InterpreterError('Unknown pipe filter: <name>')`.
- Pipe filters (`value | filter:arg`): `truncate` (default arg 80; if string length > n returns `s.substring(0,n) + '...'` else unchanged; values coerced via `asStr`), `lower`, `upper`, `trim` (via `asStr`: non-string/number/boolean → `''`), `round`, `floor`, `ceil`, `abs` (numeric), `pct` (`(num*100).toFixed(arg ?? 0) + '%'`), `fixed` (`num.toFixed(arg ?? 2)`), `locale` (`num.toLocaleString()`). `truncate:0` yields `'...'` plus nothing; `pct` idempotent for percentages already multiplied.
- Public wrappers (`dsl/index.ts`):
  - `evaluateExpression(expr, ctx)`: trims; empty → `null`; **catches every error and returns `null`** (silent).
  - `compileFilter(expr)`: empty → `() => true`; lex/parse errors throw at compile time; returned row predicate catches evaluation errors and returns `false`.
  - `compileTrigger(expr)`: empty → `() => false`; lex/parse throw at compile time; evaluation context = `{ count, total, ratio, ...emission.extra, extra: emission.extra }`; per-call evaluation errors catch → `false`.
  - `validateExpression(expr)`: returns `null` if lex+parse succeed, else error message string.
  - `parseAggregation(expr)`, `computeAggregation(...)`, `evaluateTemplate(...)` (see §6).

### 3.4 Detection Logic Block Grammar (`src/core/rule-pipeline.ts`)

`parsePipeline(rule)` finds the **first** match of `` /```detect\s*\n([\s\S]*?)```/ `` in `rule.rawSource` (lowercase `detect`; only triple backticks). Lines are trimmed and blank lines dropped. **Line continuation:** while a line ends with `\` and a next line exists, remove the trailing `\`, `trimEnd()`, append a single space and the next raw line (repeats while result ends with `\`). Note: continuation strips the backslash and trims trailing whitespace before joining, but the next line's indentation is preserved (leading spaces inside a DSL expression are whitespace, harmless).

Each logical line is split at the first `:`; key is trimmed prefix, lowercased; value is trimmed suffix. Lines without `:` are ignored. Keys:

| Key (case-insensitive) | Value | Meaning |
|---|---|---|
| `scan` | `sessions` exact (else `requests`) | Rows iterated: `ctx.sessions` or `ctx.reqs`. Default: `rule.scope === 'sessions' ? 'sessions' : 'requests'` (`both` → `requests`). |
| `match` | DSL boolean expression evaluated per row | Row predicate; rows where truthy are `matched`. If absent, default predicate is `() => true` (all rows matched). |
| `aggregate` | `ratio` exact else `count` | Stored on pipeline; informational only — `executePipeline` always starts with `count = matched.length`, `total = rows.length`, `ratio = count/total`; `aggregate` does not alter evaluation. |
| `check` | DSL boolean trigger expression | Evaluated against `{count,total,ratio,...extra,extra}` after reduce expressions. If absent, trigger = `count > 0`. |
| `examples` | Template string | Per-matched-row example template (first 3 matched rows); evaluated by `evaluateTemplate` with merged row + ruleCtx + count/total/ratio + flattened extra keys. |
| `severity` | DSL boolean trigger expression | If evaluates true (context `{count,total,ratio,extra}` via `compileTrigger`) sets `dynamicSeverity = 'high'`; only upgrades to high; errors ignored (caught). |
| Any other key with non-empty value and key !== `reduce` | DSL expression | Stored in `pipeline.reduceExprs[rawKey]` preserving original key case; evaluated after matching to produce `extra.<rawKey>`. (The literal key `reduce` is ignored.) |

- No comments in the DSL block (documented: "The DSL has no comments"); a `#` starts no special handling and will be parsed as part of the expression/value.
- If there is no ```` ```detect ```` block: default pipeline `{scan: rule.scope==='sessions'?'sessions':'requests', aggregate:'count'}` with no match/check, which **never triggers**.
- If a detect block exists but has neither `match:` nor `check:`: `executePipeline` returns `EMPTY_EMISSION` (never triggers), even if `scan:`/`aggregate:` exist.

### 3.5 Pipeline Execution (`executePipeline`, `checkPipelineTrigger`)

1. Choose rows: sessions if `pipeline.scan === 'sessions'`, else requests (`ctx.reqs`, already enriched by detector registry via `toRuleRequestRows` with session `harness` and `humanTurn`).
2. If `rows.length === 0` or (`!matchExpr && !checkExpr`) → `EMPTY_EMISSION = {count:0,total:0,ratio:0,examples:[],extra:{}}`.
3. Build rule context: `{ thresholds }` if rule has thresholds; `{ patterns }` if non-empty; `{ fileTypes }` if non-empty.
4. Compile match (`compileFilterWithContext`): first **textually replace** every `thresholds.<key>` occurrence in the expression with `String(value)`; then `compileFilter`. Per row, evaluate against `{ ...row, ...ruleCtx }` (row fields win if same name as ruleCtx? Spread order row then ruleCtx means ruleCtx overrides same-named row fields, but `thresholds` etc. don't collide normally). If no matchExpr → predicate true for all rows.
   - Lex/parse error in match throws out of `executePipeline` → caught by detector registry `emitOrFail` as `RuleFailure`.
   - Evaluation error on a row returns `false` (no match) because compiled filter catches.
5. `matched = rows.filter(matchFn)`; `count = matched.length`, `total = rows.length`, `ratio = total > 0 ? count/total : 0`.
6. Reduce expressions: build `reduceCtx = { ...ruleCtx, matched, all: rows, allReqs: ctx.reqs, allSessions: ctx.sessions, count, total, ratio, extra }`; iterate `reduceExprs` in insertion order:
   - `val = evaluateExpression(expr, reduceCtx)` (returns `null` on parse/eval error, never throws).
   - `extra[key] = val`; `reduceCtx[key] = val` (later expressions can use earlier keys); `reduceCtx.extra = { ...extra }` (snapshot after each key).
   - Available fields: `matched` (matched rows of this scan), `all` (all scanned rows), `allReqs` (all requests in scope, enriched), `allSessions` (all filtered sessions), `count`, `total`, `ratio`, `thresholds`, `patterns`, `fileTypes`, `extra`, and previously computed keys. Functions such as `countWhere(allReqs, ...)`, `sumField(matched, ...)`, `flowScoreStats(allSessions, ...)` use these.
7. Emit overrides: if `extra.emitCount` is a number → `count = emitCount`; if `extra.emitTotal` is a number → `total = emitTotal`; if either `emitCount` or `emitTotal` is not `undefined` (regardless of type) → recompute `ratio = total > 0 ? count/total : 0`; if `extra.emitRatio` is a number → `ratio = emitRatio`. No coercion from strings. Keys `emitCount`, `emitTotal`, `emitRatio` remain in `extra`.
8. Examples: iterate first 3 matched rows; if `pipeline.examplesTemplate`, evaluate template with `{ ...row, ...ruleCtx, count, total, ratio, ...extra }`; else use first non-empty of `messageText` (string) then `workspaceName` (string), truncated to 80 chars; if neither, skip that row.
9. Dynamic severity: if `severity` directive present, compile as trigger on `{count,total,ratio,extra}`; true → `dynamicSeverity='high'`; errors ignored.
10. Return `{ count, total, ratio, examples, extra, dynamicSeverity?, matchedRows: matched }`.

Trigger check (`checkPipelineTrigger(pipeline, emission, rule)`):
- No `check` directive → `emission.count > 0`.
- Otherwise replace all `thresholds.<key>` strings literally with `String(value)`, `compileTrigger(resolved)`, evaluate on `{count,total,ratio,extra}`. If compile or evaluation throws → **falls back to `emission.count > 0`**.

### 3.6 `extra.*`, `emit*`, and Scoping Rules

- Every non-reserved line in the detect block becomes an `extra` key and is readable in: later reduce lines (as a top-level name and via `extra.<key>`), `check` (top-level flatten and `extra` object), `severity` (extra object), and finding templates (`{{extra.<key>}}`), where `extra` = `{...thresholds, ...emission.extra}` so threshold keys are also exposed as `extra.<key>`, with emission extra winning on collisions.
- `emitCount`/`emitTotal`/`emitRatio` override the displayed count/total/ratio and thus the `{{count}}`, `{{total}}`, `{{pct}}`, `{{ratio}}` template values. `emitTotal` is used to narrow a denominator (e.g. typed prompts only) without changing `matched` rows.
- Scoping: `scan: requests` iterates request rows (with derived `harness`, `humanTurn`); `scan: sessions` iterates session rows (`requests` array, `requestCount`, `workspaceName`, `harness`, etc.). A rule with `scope: both` conventionally uses `scan: requests` and `allSessions`/`allReqs` in reduce expressions (e.g. `no-devcontainer` scans sessions and uses `allReqs`). `scope` still affects preview total fallback (`rule.scope === 'sessions' ? sessions.length : reqs.length`) and matched-row detail kind (session if scope === 'sessions', otherwise request) and `calibrateRule` row picking (`pickRows(rule.scope, ...)`, where `'session'`/`'sessions'` → sessions, else requests — so `scope: both` calibrates over requests even if detect `scan: sessions`).
- Why a rule can't evaluate: only exceptions thrown from `executePipeline` become `RuleFailure` (primarily lex/parse errors compiling `match`, or exceptions thrown while compiling/evaluating? `compileFilterWithContext` runs `compileFilter` outside per-row catch so parse errors throw; `evaluateExpression` swallows eval errors; `buildExamples` `evaluateTemplate` catches per expression; severity catches). `check` parse errors are swallowed and fall back to `count > 0`. In the registry, a failure's `error` is the thrown message (e.g. `Parse error at position 0: ...`); logged once per `ruleId\nmessage` via `runtimeDebug('detectors','rule-skipped', ...)`; other rules continue. Rule previews show `previewDescription: "Not evaluated: <error>"` and `evaluationError`, `triggered: false`, never a top-level `error` property; Rule Editor card shows **Not evaluated**; group score card shows **Incomplete**.

### 3.7 Embedded String / Regex Types and Type Coercion Summary

- Numbers, booleans, strings (single/double quoted), regex literals (string), arrays, objects only as row fields (no object literals in DSL).
- Type coercion table:

| Context | `toNum` | `toBool` |
|---|---|---|
| boolean | true→1, false→0 | as-is |
| number | as-is | `v !== 0` |
| string | `parseFloat` or 0 if NaN | `length > 0` |
| null/undefined | 0 | false |
| array | 0 (not numeric) | `length > 0` |
| object | 0 | true |

`looseEquals`: numbers/strings compare numerically if either side numeric; booleans/numbers compare 1/0; null/undefined equal each other; arrays/objects only reference-equal; otherwise false.

---

## 4. Field Schema and Parser Coverage

### 4.1 Complete `FIELD_SCHEMA` (40 Fields)

Source: `src/core/dsl/schema.ts`. `FieldInfo` types: `'number' | 'string' | 'boolean' | 'string[]' | 'object' | 'object[]' | 'number | null'`; scopes: `'request' | 'session' | 'both'`. Rows used by rules/Playground are `toRuleRequestRows(reqs, sessionMap)` for request scope: a shallow copy of each `SessionRequest` adding `harness` (session's harness, or carried harness, else `''`) and `humanTurn` (see below). Session scope uses raw `Session` objects.

| # | Name | Type | Scope | Description | Example / Derivation |
|---|---|---|---|---|---|
| 1 | `requestId` | string | request | Unique request identifier | Parser-assigned. |
| 2 | `timestamp` | number \| null | request | Request timestamp (epoch ms) | Example `1713216000000`; null if absent/≤0. |
| 3 | `messageText` | string | request | User message text | Stored compacted/truncated in memory (`compactTextForStorage`, preview 500 chars after load); `messageLength` computed from raw before truncation. |
| 4 | `responseText` | string | request | AI response text | Cleared in memory after parse (`stripSingleSession`); detail re-reads from disk. |
| 5 | `isCanceled` | boolean | request | Whether the request was canceled | Note: DSL cheatsheet mentions `cancelled`; actual field is `isCanceled`. |
| 6 | `agentName` | string | request | Agent name (copilot, custom agent, etc.) | e.g. `GitHub Copilot`, `GitHub Copilot CLI`, `Claude`, `Codex`. |
| 7 | `agentMode` | string | request | Agent mode: agent, ask, edit, plan, or custom agent name | Example `"agent"`. |
| 8 | `modelId` | string | request | Model identifier (gpt-4.1, claude-sonnet, etc.) | Example `"gpt-4.1"`. |
| 9 | `toolsUsed` | string[] | request | List of tools used in this request | MCP tools prefixed `mcp_`. |
| 10 | `editedFiles` | string[] | request | Files edited during this request | From tool calls/edit tracking. |
| 11 | `referencedFiles` | string[] | request | Files referenced via #file or @workspace | Also attached/opened context. |
| 12 | `slashCommand` | string | request | Slash command used (empty if none) | e.g. `plan`, `explain`. |
| 13 | `variableKinds` | object | request | `Record<string,number>` of variable kinds used | Example `{ "file": 2 }`. |
| 14 | `customInstructions` | string[] | request | Custom instruction files active | Logged only by VS Code Local Agent harnesses. |
| 15 | `skillsUsed` | string[] | request | Skills invoked during this request | |
| 16 | `firstProgress` | number \| null | request | Time to first progress event (ms) | |
| 17 | `totalElapsed` | number \| null | request | Total response time (ms) | |
| 18 | `messageLength` | number | request | User message length in characters | Derived from raw user message length (not truncated copy). |
| 19 | `responseLength` | number | request | AI response length in characters | Derived from raw response length. |
| 20 | `userCode` | object[] | request | Code blocks in user message `[{language, loc}]` | Auto-extracted from raw message via `extractCodeBlocks(textForCodeScan(rawMsg))`. |
| 21 | `aiCode` | object[] | request | Code blocks in AI response `[{language, loc}]` | Auto-extracted from `responseText`. |
| 22 | `toolConfirmations` | object[] | request | Tool confirmation events | `ToolConfirmation {toolId, confirmationType, autoApproveScope?, isTerminal, commandLine?}`. |
| 23 | `promptTokens` | number \| null | request | Prompt token count (total input context size, includes cached portion) | |
| 24 | `completionTokens` | number \| null | request | Completion token count | |
| 25 | `cacheReadTokens` | number \| null | request | Cached tokens read (subset of promptTokens); null when harness doesn't report cache usage, 0 when it reported none | |
| 26 | `cacheWriteTokens` | number \| null | request | Cached tokens written / cache creation; null when not reported, 0 when none | |
| 27 | `reasoningEffort` | string | request | Reasoning effort level (max \| high \| medium \| low) when known | Example `"high"`; null/missing when unknown (type in interface is optional `'max'\|'high'\|'medium'\|'low'\|null`, schema table says string). |
| 28 | `workType` | string | request | Work type classification: feature, bugfix, refactor, etc. | Derived by `classifyWorkType` at request creation (e.g. `feature`, `bug fix`, `refactor`, `test`, `documentation`, `devops`, `styling`, `configuration`, `performance`, `security`, `migration`). |
| 29 | `humanTurn` | boolean | request | True when the user typed the turn; false when harness logged agent/autopilot/harness/parent agent sent it. Request rows only | Derived: `toRuleRequestRows` sets false if `nonHumanKind` present or carried `humanTurn === false`; otherwise carried boolean if present else true. Read-only derived field; also visible on request rows in Playground/Data Explorer. |
| 30 | `sessionId` | string | session | Unique session identifier | Also present on requests in practice for session-map enrichment; schema lists session. |
| 31 | `workspaceId` | string | session | Workspace identifier | |
| 32 | `workspaceName` | string | session | Workspace display name | |
| 33 | `location` | string | session | Workspace file path | Default `'panel'` in `createSession`. |
| 34 | `harness` | string | both | Harness that logged the session, e.g. Local Agent (VS Code), GitHub Copilot CLI, Claude, Codex, OpenCode. Request rows carry their session's harness | Example `"Local Agent"`. Derived on request rows by `toRuleRequestRows`. |
| 35 | `creationDate` | number \| null | session | Session creation timestamp (epoch ms) | Computed from min request timestamp by `createSession` unless overridden. |
| 36 | `lastMessageDate` | number \| null | session | Timestamp of last message (epoch ms) | Computed from max request timestamp. |
| 37 | `requestCount` | number | session | Number of requests in the session | Example `12`; `createSession` sets `requests.length` unless overridden. |
| 38 | `requests` | object[] | session | Array of SessionRequest objects | |
| 39 | `hasDevcontainer` | boolean | session | Session ran in a devcontainer (detected from runtime `/workspaces/` paths) | |
| 40 | `customInstructionsBytes` | number | session | Bytes in `.github/copilot-instructions.md` (0 if absent) | Example `4200`; undefined when workspace path unresolved. |

Derived/extra fields on request rows not listed in `FIELD_SCHEMA` but available in DSL: every `SessionRequest` property (e.g. `nonHumanKind`, `compaction`, `todoSnapshot`, `promptCache`, `subagentRuns`, `aiCredits`, `loggedTokens`, `endState`, `investigationDelegations`, `webDomains`, `userEventId`, `answerEvidence`, `curiosity`), plus `harness`, `humanTurn`. On session rows, every `Session` property (e.g. `displayName`, `branch`, `repository`, `forkCount`, `forkedFromId`, `endReason`, `modelUsage`). The Playground/Data Explorer reference only lists the 40 schema fields.

`humanTurn` helper (`src/core/human-turns.ts`): `isHumanTurn(request)` = `request.nonHumanKind == null`. `NonHumanKind` values: `agent`, `relayed`, `subagent`, `skill`, `system`, `autopilot`, `meta`, `compaction`, `output`. `humanFollowUpGaps` computes gaps before human turns from the end of the assistant's work (including automated turns that extend work); a typed turn overlapping running automated work gets gap 0 if `workEnd !== typedEnd`.

### 4.2 Parser Coverage (`getParserCoverage`, `getParserPreview`)

Source: `src/core/analyzer-dashboard.ts` (`PARSER_FIELDS`, `isFieldPopulated`, `stringifyFieldValue`), `src/webview/panel-rpc.ts`, `src/webview/page-dsl-reference.ts`.

`PARSER_FIELDS` (28 `FieldMeta {name,label,category}`) tracked per harness, grouped by `category` (`core`, `enrichment`, `auto-computed`):

| Category | Fields (label) |
|---|---|
| core (4) | `requestId` (Request ID), `timestamp` (Timestamp), `messageText` (Message Text), `responseText` (Response Text) |
| enrichment (19) | `isCanceled` (Canceled), `agentName` (Agent Name), `agentMode` (Agent Mode), `modelId` (Model ID), `toolsUsed` (Tools Used), `editedFiles` (Edited Files), `referencedFiles` (Referenced Files), `slashCommand` (Slash Command), `variableKinds` (Variable Kinds), `customInstructions` (Custom Instructions), `skillsUsed` (Skills Used), `firstProgress` (First Progress), `totalElapsed` (Total Elapsed), `toolConfirmations` (Tool Confirmations), `promptTokens` (Prompt Tokens), `completionTokens` (Completion Tokens), `reasoningEffort` (Reasoning Effort), `compaction` (Compaction), `todoSnapshot` (Todo Snapshot) |
| auto-computed (5) | `messageLength` (Message Length), `responseLength` (Response Length), `userCode` (User Code Blocks), `aiCode` (AI Code Blocks), `workType` (Work Type) |

Population predicate `isFieldPopulated(request, field)`: value non-null/undefined; string → length > 0; number → `Number.isFinite`; boolean → **always true** (even `false`); array → length > 0; object → at least one key; else false.

- **`getParserCoverage()`** — RPC params `undefined`; returns `ParserCoverageData { fields: FieldMeta[], harnesses: string[], matrix: Record<fieldName, Record<harness, { populated, total }>> }`.
  - Uses **all sessions unfiltered** (coverage not skewed by date filters). Groups requests by `session.harness`; harness names = sorted distinct `session.harness` values present in loaded sessions.
  - For each of 28 fields and each harness: `populated` = count of requests where `isFieldPopulated`, `total` = all requests for that harness.
- **`getParserPreview(focusField?)`** — RPC params `{ focusField?: string }` or `undefined`; returns `ParserPreviewData { samples: ParserPreviewSample[], fields: FieldMeta[] }`.
  - For each loaded harness, picks one "best" request: score = number of populated `PARSER_FIELDS`; if `focusField` is populated, score += 100; plus recency `timestamp / 1e12` (0 if no timestamp); highest total score wins (first on ties). Sorted by harness name.
  - Sample fields: `harness`, `sessionId`, `workspaceName`, `requestIndex`, `fields: Record<field,{value:string,populated:boolean}>`, `populatedCount`, `totalFields` (= 28).
  - `stringifyFieldValue`: null → `—`; string > 80 chars → first 77 + `…`; number/boolean → String; array → `[]` or first 4 items (strings raw, others JSON) + `, …+N` if more; object → `{}` or `{key1, key2, key3, …+N}`; functions/symbols stringified defensively.
  - DSL Reference UI (in Anti-Patterns modal): **Matrix** view renders field rows grouped by category and harness columns. Cell: no cell or total 0 → `—` ("No data"); populated 0 → `✗` Never; ratio < 0.5 → `◐` Low; ratio < 1 → `◐` Partial; ratio = 1 → `✓` Full; title `populated/total (pct%)`; auto-computed rows styled differently. **Preview** view loads `getParserPreview` lazily (no focus) and shows the best sample per harness, values truncated as above; clicking a field name calls `getParserPreview({ focusField: fieldName })` and highlights it.
  - Error/empty UI states: "Failed to load parser coverage data.", "No harness data found." (when `harnesses.length === 0`), "Failed to load preview data.", "No sample data available." (when `samples.length === 0`).

### 4.3 What Each Harness Populates (Dynamic Matrix + Known Facts)

The exact populated/total counts are computed at runtime from the user's logs; there is no static per-harness table in code. Harness names produced by parsers (`src/core/parser*.ts`) include:
- VS Code family (`harnessFromPath`): `Local Agent`, `Local Agent (Insiders)`, `Local Agent (Server)`, `Local Agent (Server Insiders)`.
- `GitHub Copilot CLI` and `GitHub Copilot App` (same event-log format; App when `session.start` has `remoteSteerable`/isApp state).
- `Claude`, `Codex`, `OpenCode` (external harness collectors; `EXTERNAL_HARNESS_NAMES` progress labels are `Claude Code`, `Codex CLI`, `OpenCode`, but session `harness` values are `Claude`, `Codex`, `OpenCode` — docs supported-tools likewise calls them Claude/Codex/OpenCode).
- `Xcode`.

Known field-population facts evidenced in code/tests/docs:
- **Custom instructions**: only VS Code (`Local Agent*`) logs active `customInstructions` (and `customInstructionsBytes` for `.github/copilot-instructions.md`). Rules `no-custom-instructions`, `instruction-bloat`, and the custom-instructions signal of `context-engineering-gaps` are gated to `Local Agent` harnesses; all require `requiresIdeContext: true` except `context-engineering-gaps` (which filters by `harness`).
- **Cache tokens**: VS Code leaves `cacheReadTokens`/`cacheWriteTokens` null (not reported). Claude and OpenCode report `0` when nothing cached (and counts as uncached); `cache-hit-starvation` counts only requests where either cache field is `>= 0`. Harnesses with per-call cache logs (Copilot CLI/App, Claude, OpenCode) may populate tokens differently per parser; coverage matrix shows actual fill.
- **Plan mode**: only `Local Agent*`, `GitHub Copilot CLI`, `GitHub Copilot App`, and `OpenCode` log plan mode (`agentMode`/`slashCommand: plan`). Claude, Codex, Xcode do not; `no-plan-mode` filters those harnesses.
- **Reasoning effort**: Copilot CLI sets from `session.start`/`session.model_change` `reasoningEffort` (carried forward); other harnesses infer from model-name suffixes (e.g. `claude-opus-4.7-xhigh` → max, `-high` → high) only when exposed; otherwise null/unknown (`reasoning-effort-overuse` counts only known values).
- **Non-human turns (`humanTurn`)**: VS Code marks `system` (system-initiated messages) and `relayed` (delegation); Claude marks `subagent` and other reasons; Codex, OpenCode, Copilot CLI/App mark their recorded non-human kinds (`agent`, `relayed`, `subagent`, `skill`, `system`, `autopilot`, `meta`, `compaction`, `output`); Xcode/facts [TBC] for every kind.
- **Devcontainer**: `hasDevcontainer` detects `/workspaces/...` paths in tool commands/edited/referenced files at parse time; VS Code-oriented; used by `no-devcontainer`.
- **Parser differences** are intentionally surfaced by the coverage matrix rather than hardcoded; e.g., VS Code chat logs may not populate all enrichment fields (`reasoningEffort`, cache tokens), while CLI/Claude/Codex populate token and cache fields. For the exact per-harness values, run `getParserCoverage` on a real dataset or consult `src/core/parser-*.ts` (no static matrix is shipped). Docs claim `Local Agent (Server)` etc. appear as harness names and that Xcode parses SQLite DBs.

---

## 5. Complete Function Catalog, Metric Primitives, Regex Handling

### 5.1 Function Catalog (`FUNCTION_CATALOG`, 39 entries exposed in UI)

Source: `src/core/dsl/schema.ts`; categories `string`, `math`, `date`, `array`, `object`, `utility`.

| Signature | Category | Description | Edge cases / actual semantics |
|---|---|---|---|
| `length(x)` | string | Array or string length | Non-string/non-array → 0. |
| `contains(s, sub)` | string | String contains substring | Both must be strings, else false. |
| `startsWith(s, sub)` | string | String starts with prefix | Both strings else false. |
| `endsWith(s, sub)` | string | String ends with suffix | Both strings else false. |
| `matches(s, pattern)` | string | Regex match. `pattern`: `"re"`, `"(?i)re"`, `/re/i`, or array of patterns (true if any matches) | Non-string s → false; regex literal recognized `/^\/(.+)\/([gimsuy]*)$/`; else inline flags `(?flags)` at start and safe compile; empty/non-string patterns skipped; arrays any-match. |
| `matchesAny(s, patterns)` | string | True if s matches any pattern in the array | `patternStrings` handles single string too; empty array/blank matches nothing. |
| `lower(s)` | string | To lower case | Non-string → `''`. |
| `upper(s)` | string | To upper case | Non-string → `''`. |
| `trim(s)` | string | Strip whitespace | Non-string → `''`. |
| `truncate(s, n)` | string | Truncate to n chars | If length > n adds `'...'`; non-string → `''`. |
| `split(s, sep)` | string | Split into array | Non-string → `[]`; separator `asStr` → missing sep becomes `''`. |
| `join(arr, sep)` | string | Join array to string | Non-array → `''`; default sep `','`. |
| `abs(n)`, `floor(n)`, `ceil(n)`, `round(n)` | math | Numeric rounding/abs | Coerce with `toNum`. |
| `min(a, b)`, `max(a, b)` | math | Min/max of two values | Actually variadic: `Math.min/max(...args.map(toNum))`; no args → Infinity/-Infinity. |
| `hour(ts)` | date | Extract hour (0–23) from ms | Local time (`new Date(ts).getHours()`); ts <= 0 → `-1`. |
| `dayOfWeek(ts)` | date | Day of week (0=Sun) | Local; ts <= 0 → `-1`. |
| `month(ts)` | date | Month (0=Jan) | Local; ts <= 0 → `-1`. |
| `year(ts)` | date | Full year | Local; ts <= 0 → `-1`. |
| `includes(arr, val)` | array | Array includes value | Uses `Array.prototype.includes` (strict equality); non-array false. |
| `some(arr, field)` | array | Any element has truthy field | Field arg: identifier name used directly or evaluated string; truthy property of non-null objects. |
| `count(arr)` | array | Array length | Non-array → 0. |
| `sum(arr, field)` | array | Sum numeric field across array | Without field sums elements via `toNum`; non-array → 0. |
| `avg(arr, field)` | array | Average numeric field | Empty/non-array → 0; without field averages elements. |
| `unique(arr, field)` | array | Count distinct values | Set size; missing field arg maps items themselves; non-array → 0. |
| `flatUnique(arr, field)` | array | Count distinct values across sub-arrays | Uses `resolveField`, stringifies non-null values (`asStr`) into Set; counts `''` for non-string values. |
| `anyMatch(arr, pattern)` | array | 1 if any string in arr matches the pattern, or any pattern of an array | Non-array → 0; patterns compiled safe; stringifies each item. |
| `reasoningEffortStats(reqs[, level])` | array | Premium reasoning-effort usage ratio (level: "high"\|"max") | Returns `{premiumCount,totalKnown,total,ratio,topTier}`; default level high → counts high+max; level max → only max; only known values in `[max,high,medium,low]` count in `totalKnown`; non-array returns zeros. |
| `instructionBloatStats(sessions[, maxBytes])` | array | Custom-instructions size analysis per workspace | Default maxBytes 4000; groups sessions by `workspaceName \|\| workspaceId`, takes max finite numeric `customInstructionsBytes` per workspace; returns `{bloatedSessions,withInstructionsCount,totalSessions,maxBytes,p95Bytes}`; bloated if `bytes > maxBytes` (strict), withInstructions if > 0; p95 index `min(n-1, floor(n*0.95))`. |
| `excessFileContextStats(reqs[, minFiles])` | array | Outlier requests with huge referencedFiles arrays | Default minFiles 30; outlier if `length >= minFiles`; returns `{outlierCount,totalReqs,ratio,p95Files,maxFiles}`; non-array count 0. |
| `hasSkillByPattern(reqs, pattern)` | array | 1 if any skillsUsed entry matches the pattern, or any pattern of an array | Non-array reqs or empty patterns → 0; safe regex. |
| `keys(obj)` | object | Object keys | Non-object/array → `[]`. |
| `values(obj)` | object | Object values | Same. |
| `has(obj, key)` | object | Object has key | `asStr(key) in obj` (includes prototype chain of plain object; non-object/array → false). |
| `coalesce(a, b, ...)` | utility | First non-null value | Checks `v != null`; all nullish → null. |
| `iif(cond, t, f)` | utility | Conditional expression | `toBool(cond)`; lazy branch evaluation; missing false branch → null. |

### 5.2 Additional Interpreter Functions Present in `CALL_DISPATCH` (not in `FUNCTION_CATALOG`)

`FUNCTION_CATALOG` is 39 entries; `CALL_DISPATCH` has 89 handlers. The remaining 50 (plus exact edge cases):

| Function | Semantics / edge cases |
|---|---|
| `substr(s, start, len?)` | String substring from start with optional length (end = start+len); non-string → `''`. |
| `substring(s, start, end?)` | String substring(start, end); non-string → `''`. |
| `dayOfMonth(ts)` | Local day of month; ts <= 0 → `-1`. |
| `every(arr, field)` | True if every object element has truthy field; non-array → false; empty array → true. |
| `str(v)` | `asStr` (strings as-is; number/boolean String; else `''`). |
| `num(v)` | `toNum`. |
| `capsLetterRatio(text)` | Uppercase letters / total ASCII letters over first 2000 chars; no letters → 0. |
| `capsWordRatio(text, minWordLen?)` | Ratio of ALL-CAPS words among words of length >= minWordLen (default 3), separators space/tab/CR/LF, scanned first 2000 chars; a word must contain a letter; no qualifying words → 0. |
| `sumLoc(blocks)` | Sum numeric `.loc` across array; non-array → 0. |
| `sumLocFor(blocks, langs)` | Sum `.loc` where `.language` lowercased in lowercased langs array; either non-array → 0. |
| `modelTier(modelId)` | Cost multiplier lookup (separate table in interpreter, mirrors helpers `MODEL_MULTIPLIERS` but differs): strips `openai/\|anthropic/\|google/` prefix and `-YYYY-MM-DD` suffix, lowercases, substring-matches table (first match). Table values include claude-opus-4.7 7.5, claude-opus-4.6 3, claude-opus-4.6-fast 30, claude-haiku-4.5 0.33, claude-opus-4.5 3, gpt-5.5 3, gpt-5.4 1, gpt-5.4-mini 0.33, gpt-5-mini 0.33, o3 3, o4-mini 2, o1 2, gpt-4.1 1, gpt-4.1-mini 0.5, gemini-2.0-flash 0.3, grok-code-fast-1 0.25; unknown → 0. Rules use `modelTier(modelId) >= 1` as "premium". Note constants.ts `MODEL_MULTIPLIERS` differs (e.g. gpt-4.1 = 0 there, `auto` = 1; o1 = 1 there). |
| `classifyWork(text)` | First 300 chars matched against ordered regex list: bug fix, refactor, test, documentation, devops, styling, configuration, performance, security, migration; default `feature`. |
| `first(arr)` | First element or `null` for non-array/empty. |
| `at(arr, idx)` | Element at numeric idx or `null`. |
| `lineCount(s)` | Count of non-empty trimmed lines (`split('\n')`). |
| `isStructured(str_or_reqObj)` | If object (non-array) uses `.messageText`; true if bullets `^[-*]\s` multiline OR numbered `^\d+[.)]\s` OR headings `^#+\s` OR keywords `requirements?\|spec\|acceptance criteria\|user stor(y\|ies)\|given\|when\|then\|should\|must` (i) OR >= 4 non-empty lines. |
| `hasProfanity(s)` | Uses shared `containsProfanity` (strips code blocks in `profanity.ts`; detects profane words). Coerces via `asStr`. |
| `normalizeModel(id)` | Strips provider prefix and date suffix, lowercases, trims; empty → `'untracked'`. |
| `flatSumField(arr, arrayField, sumField)` | Sum nested array field's numeric subfield across rows; field args identifiers or evaluated strings; non-array → 0. |
| `slice(arr, start, end?)` | `Array.prototype.slice`; non-array → `[]`. |
| `anyWhere(arr, field, op?, value?)` | 1 if any element matches. 3-arg form uses op `'=='` and value=arg2; field `'.'` targets item itself (non-objects wrapped `{'.': item}`); supported ops `==`, `!=`, `>`, `>=`, `<`, `<=`, `matches` (safe regex via pattern); unknown op behaves `==`; non-array → 0. |
| `sumAiLoc(reqs)` | Sum `.loc` across each request's `aiCode` blocks; non-array → 0. |
| `workTypeCount(reqs)` | Distinct count of request `workType` when non-empty string else `classifyWork(messageText)`; non-array → 0. |
| `hasReviewFollowup(reqs)` | Requires >= 2 requests; true if any request from index 1 onward has message matching `\b(change\|fix\|modify\|update\|refactor\|wrong\|instead\|actually\|revert\|redo\|try again)\b` (i) OR non-empty `editedFiles`; else false. |
| `groupTopKey(arr, field)` | Most frequent value (ties: first seen with strictly greater count), `''` if non-array/empty. |
| `groupTopCount(arr, field)` | Count of most frequent value, 0 if empty. |
| `groupTopShare(arr, field)` | topCount / arr.length, 0 if empty. |
| `countWhere(arr, field, op, value)` | Count rows where `resolveField(row, field)` satisfies op: `>`, `>=`, `<`, `<=` numeric; `==`/`!=` looseEquals; `matches` pattern (array allowed); default truthiness (`toBool(fv)`); non-array → 0. Field supports dotted paths and `.length` on arrays/strings; field arg is evaluated expression. |
| `sumField(arr, field)` | Sum numeric field across rows via `resolveField`; non-array → 0. |
| `avgField(arr, field)` | Average numeric field (missing counts as 0 via toNum); empty/non-array → 0. |
| `flatCount(arr, field)` | Sum lengths of sub-arrays at field; non-arrays contribute 0. |
| `flatSomeWhere(arr, field, subField, value, op?)` | 1 if any row's sub-array has element matching: default op `==`; ops `==`, `!=`, `startsWith`, `contains`, `matches` (safe regex target); `subField '.'` targets element itself; non-array → 0. |
| `adjacentPairCount(sessions, minLoc, maxGapMs)` | Counts adjacent request pairs within each session where the **next** request is human (`isHumanTurn(next)`), previous request's summed `aiCode.loc >= minLoc`, both timestamps/elapsed valid, and `0 <= gap <= maxGapMs` where `gap = next.timestamp - (prev.timestamp + prev.totalElapsed)`. Returns `{count, avgLoc (rounded), avgGap (rounded seconds = totalGap/count/1000)}`; non-array of sessions → zeros. |
| `flowScoreStats(sessions, minTimedReqs=3, rapidMs=30000)` | Per session with at least `minTimedReqs` timed human turns: sort timed requests by timestamp; gaps via `humanFollowUpGaps` from end of assistant work (`timestamp + totalElapsed`) to each human turn, clamped >=0; median gap; rapidRate = share gaps <= rapidMs; `score = round(rapidRate*60 + min(max(0,100 - median/1000), 40))`; group session scores by day (`toISOString().substring(0,10)` of first human turn) and average per day; fragmented day if avg < 50. Returns `{fragmentedDays,totalDays,avgScore,lowScoreRate}`; totalDays 0 → `{0,0,100,0}`. |
| `langExplorationWeeks(reqs)` | Groups code languages from `aiCode`/`userCode` per calendar-ish week label `YYYY-W<ceil((date+weekdayOfFirst)/7)>` (local date); ignores languages text/plaintext/unknown/json/yaml/toml/xml/csv/ini/env/markdown/md. Tracks first week each new language appears; `weeksSinceNew = weeks.length - 1 - lastNewWeek`; `recentNew = weeksSinceNew === 0 ? 1 : 0`. Returns `{weeksSinceNew,totalLangs,recentNew,totalWeeks}` (missing totalWeeks in non-array fallback). |
| `mdRatioByWorkspace(sessions, minLoc=100, docLangs=['markdown','md'])` | Sums `aiCode` loc per workspace by language; doc languages into md, others code. For each workspace ratio = md/(md+code); isLow if total >= minLoc AND ratio < 0.05 (hardcoded 5%). Sorted low-ratio first, then codeLoc desc. Returns `{lowCount,totalWorkspaces,overallRatio,totalCodeLoc,totalMdLoc,workspaces:[{name,codeLoc,mdLoc,ratio,isLow}]}`. |
| `devcontainerStats(sessions, reqs=arg1)` | VS Code harness set = `VS Code`, `VS Code Insiders`, `Local Agent`, `Local Agent (Insiders)`; maps those sessions' `hasDevcontainer === true`; considers requests whose `sessionId` belongs to a VS Code session and whose `toolConfirmations` include `isTerminal`; sandboxed if session contained, else hosted terminal. Returns `{terminalReqs (hosted), vscodeReqs, sandboxedTerminalReqs, totalTerminalReqs, terminalRate (hosted/vscodeReqs), vscodeSessionCount}`. Not-array fallback zeros. Note `no-devcontainer` scans sessions and passes `allReqs`; VS Code `Local Agent` sessions are included even without `hasDevcontainer` (treated hosted). |
| `contextGapCount(reqs)` | Evaluates 5 gap signals over all requests: no sub-agent (no request with non-empty `agentName != 'copilot'` and `agentMode === 'agent'`), no skills (`skillsUsed.length > 0` never), no MCP (no `toolsUsed` entry startsWith `mcp_`), low file refs (ratio of requests with `referencedFiles.length > 0` < 0.1 when total > 0), low custom instructions (over requests with `harness` startsWith `Local Agent`, if > 0 and ratio with `customInstructions.length > 0` < 0.05). Returns `{gapCount, gaps: string[], reqCount}` with exact gap messages. |
| `yoloStats(reqs)` | Over requests with non-empty `toolConfirmations`, counts confirmations where `autoApproveScope` is `session` or `always`. Returns `{autoApproved,totalConfirmations,ratio,withConfirmationsCount}`. |
| `duplicateGroups(reqs, minKeyLen=10, minCount=3)` | Key = first 100 chars of `messageText` lowercased+trimmed; only keys length >= minKeyLen; groups with count >= minCount; returns `{totalDupes (sum counts), distinctCount, topKey, topCount}`. |
| `profanityMatches(reqs)` | Counts requests with any profane word via `extractProfaneWords`, collects up to 10 requests' first 3 words into deduped `flaggedWords`; returns `{count,total,flaggedWords}`. |
| `hasConstraint(text)` | Checks first 500 chars against `/\b(do not\|don't\|dont\|must not\|mustn't\|never\|without\|avoid\|only\|strictly\|limit to\|at most\|at least\|no more than\|require\|restrict\|exclude\|ensure\|must\|shall\|should not\|shouldn't)\b/i`. |
| `someWhere(arr, field, opOrValue, value?)` | 1 if any object element matches; 3-arg form op `'=='`, value arg2; ops `==`,`!=`,`>`,`>=`,`<`,`<=`,`matches`; dotted field resolution; non-array or non-object elements → 0. (Catalog description says "value" but implementation supports op.) |
| `isSpecDriven(reqs)` | Non-empty array: 1 if first request's `referencedFiles` has extension `.md/.txt/.spec/.prd/.design/.plan/.rfc/.adoc`; or first message matches spec keywords; or bullet/numbered list with >= 3 non-empty lines; or heading; or `agentMode` includes `plan` or `slashCommand === 'plan'`; else 0. |
| `hasPlanUsage(reqs)` | 1 if any request has `agentMode` includes `plan`, `slashCommand === 'plan'`, or message lowercased startsWith `plan` and `messageLength > 15`. |
| `autoApproveStats(reqs)` | Per request with confirmations: tracks any auto-approved confirmation and any terminal auto-approved; returns `{terminalAutoApproved (requests), autoApprovedTotal (requests), withConfirmations}` (request counts, not confirmation counts). |
| `groupTopBySum(arr, groupField, sumField)` | Groups numeric sumField by groupField; returns `{key, sum, share, count}` where count = number of groups (not rows); ties first; empty → `{key:'',sum:0,share:0}` (count omitted!). |
| `uniqueCount(arr, field)` | Distinct count of `asStr(resolveField(item, field))` (non-object item → `''`); non-array 0. |
| `modelStats(reqs)` | Uses normalized model id (`normalizeModelId(asStr(modelId,'untracked'))`) frequency; returns `{topModel,topCount,topShare,modelCount,total}`; ties first. |
| `hasPlanning(reqs)` | 1 if any request has `agentMode` includes plan, `slashCommand === 'plan'`, or first 300 chars of message match `\b(plan\|architect\|design\|outline\|approach\|strategy\|scope\|breakdown\|roadmap\|RFC\|spec\|proposal)\b` (i). |

### 5.3 Metric Primitives (`METRIC_PRIMITIVES`, 10 entries)

Exposed by `getMetricPrimitives` and used for documentation/autocomplete/NL prompt; **not** the same list as loaded `.metric.md` definitions (see §10). Fields `{id,name,description,scope,filter,aggregation,exampleTemplate?}`.

| ID | Name | Scope | Filter (DSL) | Aggregation |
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

### 5.4 Pattern and Regex Handling (`src/core/dsl/safe-regex.ts` + interpreter)

- **Pattern argument forms:** string, regex literal (only recognized inside `matches()` via `/^\/(.+)\/([gimsuy]*)$/`), array of strings (e.g. `patterns.<name>` from frontmatter). `patternStrings(pattern)`: array → filtered to non-empty strings; string non-empty → `[string]`; otherwise `[]`. Empty array, empty string, blank entry, or non-string matches **nothing** (never treated as empty regex matching all). Note frontmatter `[]` or blank may parse as `['']` which still matches nothing.
- **Inline flags:** a pattern starting with `(?gimsuy...)` (regex `/^\(\?([gimsuy]+)\)/`) is split into flags and body; allowed flag chars `g i m s u y`; e.g. `(?i)`, `(?m)`, `(?im)`.
- **Safe compilation (`compileSafe(pattern, flags)`):**
  - Max pattern length `MAX_PATTERN_LEN = 1000`; longer rejected (warn, return `null`).
  - Rejects patterns "likely unsafe" via `isLikelySafe`: scans pattern tracking groups and unbounded quantifiers (`+`, `*`, `{n,}`); tracks star height (quantifier on a group body), max star height <= 2; rejects group with inner unbounded quantifier quantified unboundedly (nested quantifiers like `(a+)+`), overlapping alternation under unbounded quantifier (branches whose leading token overlaps, e.g. `(.|a)+`, literals prefix overlap, char class matches literal first char, indeterminate treated overlap? tokensOverlap returns false if null), and nullable group body under unbounded quantifier (`(a?b?)*`, `(a|)+`, lookaround groups treated nullable). Rejected if unsafe.
  - Invalid regex syntax or flags → rejected (`new RegExp` throws).
  - Cache: Map keyed `pattern::flags`, FIFO eviction at `CACHE_MAX = 256`; rejected patterns cached in a `rejectedPatterns` set to avoid re-warning; `clearRegexCache()` clears both.
  - Rejection logs warning via `warnCore('SafeRegex', ...)`.
- **Matching (`testSafe(re, input)`):** null regex → false; input truncated to `MAX_TEST_INPUT_LEN = 100_000` chars; resets `lastIndex = 0` (safe for `g` flag); exceptions → false.
- `matches(s, p)` with ordinary string pattern uses `compilePattern` (inline flags + safe compile); regex literal string uses `compileSafe` directly with extracted body/flags; array matches any.
- `matchesAny`/`anyMatch`/`hasSkillByPattern` compile each pattern string with `compilePattern`; `countWhere`/`someWhere`/`anyWhere`/`flatSomeWhere` with op `matches` call `matchesPattern(value, text)` where value is pattern argument (array or string).
- Split caveat: frontmatter inline patterns containing a comma must be quoted (`"!{3,}"`), because list splitting is comma-based outside quotes.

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

- Frontmatter parser `parseYamlLike` (`metric-engine.ts`): flat key→value map; skips blank and whole-line `#` comment lines; supports `- item` lists under an indented key (arrayBuffer flushed on next key/end); colon split at first `:`; empty value means "sub-object/list follows"; inline list `[...]` split with shared `splitInlineList` and values parsed by `yamlLikeValue` (quoted scalar via `readQuotedScalar`, else number if `/^[\d.-]+$/`, else text); `true`/`false` booleans; quoted scalars via shared rules. (Does not parse nested maps or YAML anchors/multiline.)
- Required: `id` and `name` non-empty (`stringValue` allows string/number/boolean/bigint); else `parseMetric` returns `null`.
- `scope`: `'sessions'` exact → sessions; else `'requests'`. `version`: `numericValue(fm.version) || 1` (parseInt on strings). `tags`: `stringListValue` — array → stringified truthy items; string → split on commas/whitespace; numbers/booleans stringified; empty removed.
- Sections extracted by `extractSection(body, heading)` with regex `^#\s+<heading>\s*$` (case-insensitive, single `#`, multiline); section ends at next occurrence of `\n#` (i.e. next column-0 `#` heading, even inside code fences; headers must start at line start). Trims; empty → `null`.
  - `# Filter` → `filterExpr` (default `''`).
  - `# Metric` → `aggregationExpr` (default `'ratio'`).
  - `# Examples` → `exampleTemplate` (default `''`).
- `source` defaults `'built-in'`; loader sets layer and `sourceFilePath`.

### 6.2 Aggregation Types and Formulas

`parseAggregation(expr)` (case-insensitive):
- trimmed lower `'ratio'` → `{type:'ratio'}`; `'count'` → `{type:'count'}`.
- Regex `^(sum|avg|min|max|unique|percentile)\((\w[\w.]*)\s*(?:,\s*(\d+))?\)$` (i) → `{type, field, percentile?}`; field allows dots; percentile N integer.
- Anything else defaults to `{type:'count'}`.

`computeAggregation(agg, matchedRows, totalRows)`:
- `count`: `matchedRows.length`.
- `ratio`: `total > 0 ? matched.length / total : 0` (0–1).
- `sum`: sum of `toNum(resolveField(row, field))` over matched.
- `avg`: 0 if matched empty, else sum / matched.length.
- `min`: `reduce(Math.min, Infinity)` → `Infinity` when matched empty (not 0).
- `max`: `reduce(Math.max, -Infinity)` → `-Infinity` when matched empty.
- `unique`: `Set` size of resolved field values over matched (objects by reference).
- `percentile`: numeric values sorted ascending; empty → 0; `p = (percentile ?? 50)/100`; `idx = floor(p * (n - 1))`; value at idx.
- Field resolution `resolveField` handles dotted paths, array/string `.length`; `toNum` string parseFloat NaN→0, other non-number→0.

`evaluateMetric(filterExpr, aggregationExpr, exampleTemplate, rows, thresholds?)`:
- Resolves threshold **template** placeholders in `filterExpr` via `fillTemplate(filterExpr, { thresholds })` (only `{{thresholds.x}}` form; direct `thresholds.x` is **not** substituted here, unlike pipeline match; a rule with `thresholds.x` in a metric filter would evaluate `thresholds` undefined → 0 comparisons).
- Compiles filter (`compileFilter`; parse errors throw; per-row eval errors false), matched rows.
- `value = computeAggregation(agg, matched, rows)`.
- `count = (agg.type === 'count' || agg.type === 'ratio') ? matched.length : value`; `total = rows.length`; `ratio = total > 0 ? matched.length/total : 0`.
- Examples: first 3 matched rows; if template non-empty `evaluateTemplate(template, row)` (row context only; no thresholds/extra); else first non-empty string among `messageText`, `workspaceName`, `sessionId` truncated 80.
- Returns `DetectorEmission` with `extra: { matchedCount: matched.length, aggregationType: agg.type, (aggregationField if field), (aggregationValue if type not count/ratio) }`.
- `evaluateTrigger(triggerExpr, emission, thresholds?)`: empty trigger → `emission.count > 0`; else fills `{{thresholds.x}}` via fillTemplate on trigger, compiles trigger, evaluates on `{count,total,ratio,extra}`.

### 6.3 Templating / Variable Substitution / Truncate Filter

- In metric `# Examples`, `evaluateTemplate(template, row)` resolves `{{expr | filter:arg}}` against the matched row. Fields use dotted paths/function calls/array `.length`; missing value → `''`; evaluation errors leave literal `{{...}}`; `truncate` appends `...` only when result longer than N (default 80); `clip` always appends `...` (even if shorter); other filter names ignored; pipe argument parsed as integer (`parseInt || 80`).
- In `fillTemplate` (rule text templates) variable syntax is `{{path}}` only (no expressions/pipes); numbers integer or 1 decimal.
- The DSL pipe operator in match/check/reduce uses `evaluatePipe` with a different filter set (see §3.3); in particular `truncate` works in both, `clip` only in `evaluateTemplate`, `pct/fixed/locale/lower/upper/trim/round/floor/ceil/abs` only in pipeline/DSL expressions; `evaluateTemplate` ignores those.

### 6.4 Calibration, Test Cases, Calibration Comment

- `calibrate(filterExpr, aggregationExpr, triggerExpr, rows, thresholds?)`: evaluates metric with empty example template, evaluates trigger, attempts distribution stats by extracting first field from filter with regex `^(\w[\w.]*)\s*[<>=!]` and collecting numeric values across rows (dotted path + `.length`; non-number skipped), sorts ascending, computes `min,max,p25=floor(n*.25),p50=floor(n*.5),p75=floor(n*.75)`; returns `CalibrationResult {datasetSize, scope: aggregationExpr.includes('session') ? 'sessions' : 'requests', flaggedCount, flaggedPct (1 decimal), distribution|null, triggered, lastRun: YYYY-MM-DD}`.
- `serializeCalibration(cal)` produces HTML comment block:
  `<!-- calibration:\n  dataset: <n> <scope>\n  flagged: <count> (<pct>%)\n  [p25: .., p50: .., p75: ..\n  min: .., max: ..]\n  triggered: <bool>\n  last_run: <date>\n-->` with `toLocaleString('en-US')` for counts.
- `stripCalibration(markdown)` removes trailing `<!-- calibration:...-->`.
- `runTestCases(filterExpr, aggregationExpr, triggerExpr, testCases, thresholds?)`: for each case builds one row = `{...defaultRow(), ...input}` where `defaultRow()` has: `requestId:'test-req'`, `timestamp: Date.now()`, empty message/response, `isCanceled:false`, `agentName:''`, `agentMode:'chat'`, `modelId:'gpt-4.1'`, empty arrays/strings, `variableKinds:{}`, `firstProgress:null`, `totalElapsed:null`, `messageLength:0`, `responseLength:0`, `userCode:[]`, `aiCode:[]`, `toolConfirmations:[]`, `promptTokens/completionTokens/cacheReadTokens/cacheWriteTokens:null`, `workType:''`, `humanTurn:true`, session fields `sessionId:'test-session'`, `workspaceId:'test-ws'`, `workspaceName:'Test Workspace'`, `location:'/tmp/test'`, `harness:'VS Code'`, `creationDate/lastMessageDate: Date.now()`, `requestCount:1`, `requests:[]`. Evaluates metric+trigger; `actual = triggered ? 'flagged' : 'clean'`; result `{index, expected, actual, passed, emission}`. Test case expectation vocabulary is `flagged`/`clean` (different from inline tests' `triggered`/`clean`).
- `parseRuleExtensions(markdown)`: frontmatter parsed by `parseYamlLike`; `# Filter` → `filterExpr`, `# Trigger` → `triggerExpr`, `metric` → `metricRef`, `requires` → `requires[]`, `# Test Cases` → testCases parsed from YAML-like blocks split on `\n\s*-\s+input:`; each block needs `{...}` JSON input (strict JSON) and `expect: flagged|clean`; unparseable skipped.
- `resolveDependencies(ruleRequires)` topological sort with cycle skip, errors for missing deps; pure helper (not wired into runtime).
- RPC `calibrateRule`: looks up rule; requires extension `filterExpr` or `metricRef` else error `'Rule has no DSL filter or metric reference'`; uses `ext.filterExpr || ''`, aggregation hardcoded `'ratio'`, trigger `ext.triggerExpr || ''`, rows = `pickRows(rule.scope, ...)`; returns `{ calibration, comment }`. `metricRef` is only checked for presence, not resolved.
- RPC `runRuleTests`: looks up rule; if `ext.testCases.length > 0` runs them; else runs `runInlineTests(rule)`; if no inline tests either → `{ error: 'No test cases found in rule' }`; returns `{ results, passed, total }`; rule not found → `{ error: 'Rule not found' }`.

---

## 7. Inline `# Tests` Semantics and Defaults

Source: `src/core/rule-parser.ts` (`parseTestFixtures`), `src/core/rule-inline-tests.ts`, `src/core/rule-inline-tests.test.ts`, `docs/AUTHORING_RULES.md`.

### 7.1 Format and Parsing

````markdown
# Tests
```test
{messageText: "fix bug", messageLength: 7} -> triggered
{messageText: "Refactor the authentication middleware to use JWT tokens", messageLength: 60} -> clean
{messageText: "", messageLength: 0} -> clean
```
````

- Only the first ```` ```test ```` block in the body is read (`/```test\s*\n([\s\S]*?)```/`). Non-blank lines only.
- Each line split at **last** occurrence of `->`; right side trimmed/lowercased must be exactly `triggered` or `clean`; otherwise line skipped. Left side converted from relaxed JSON: double-quoted strings preserved; single-quoted strings converted to double-quoted with escapes for `"`, `'`→`'` kept, and `\\` handling (test: single-quoted strings keep escaped double quotes/backslashes); bare keys `key:` → `"key":`; then `JSON.parse`. Unparseable lines silently skipped.
- `DetectionRule.tests = Array<{ input: Record<string, unknown>; expect: 'triggered'|'clean' }>`.

### 7.2 Test Runner (`runInlineTests(rule)`)

1. `resolved = resolveInheritance(rule)` (so inherited tests apply if child has none).
2. For each test (1-based `line` index): creates `RULE_TEST_ROWS = 100` copies. Each copy is its own session (`Array.from({length: 100}, (_, copy) => testSession(input, copy))`).
3. `testSession(input, copy)`:
   - Splits `input` entries using `SESSION_FIELDS = new Set(FIELD_SCHEMA.filter(f => f.scope !== 'request').map(f => f.name))` — i.e. all session-scope and both-scope fields (`harness`, `sessionId`, `workspaceId`, `workspaceName`, `location`, `creationDate`, `lastMessageDate`, `requestCount`, `requests`, `hasDevcontainer`, `customInstructionsBytes`) go onto the session object; everything else goes onto the request.
   - If `requestFields.timestamp` is a string → `new Date(value).getTime()` (local date-time interpretation, e.g. `"2026-01-17T02:00:00"` yields local hour 2 / Saturday in any TZ).
   - Request: `createRequest({ timestamp: DEFAULT_TIMESTAMP, ...fields, messageText: fields.messageText ?? '', responseText: fields.responseText ?? '' })`, then `requestId: 'test-' + copy`, then `...fields` again (so line values override `requestId`, `messageLength`, `responseLength`, `workType`, etc., which `createRequest` had derived; `createRequest` derives `messageLength`/`responseLength` from raw text length, `userCode`/`aiCode` via `extractCodeBlocks(textForCodeScan(...))`, `workType` via `classifyWorkType`, `curiosity`, `answerEvidence`).
   - Session: `{ sessionId: 'test-'+copy, workspaceId: 'test', workspaceName: 'test', harness: DEFAULT_HARNESS, ...sessionFields, requests: [request] }`, created via `createSession` (which computes creationDate/lastMessageDate from requests and requestCount = 1 if not overridden).
   - Defaults:
     - `DEFAULT_HARNESS = 'Local Agent'` (VS Code).
     - `DEFAULT_TIMESTAMP = Date(2026, 0, 14, 12).getTime()` — local noon on Wednesday 2026-01-14, so time-of-day/weekday rules stay quiet unless a line sets `timestamp`.
     - `messageText`, `responseText` default `''`; other request defaults from `createRequest` (e.g. `agentMode:''`, `modelId:''`, `isCanceled:false`, arrays `[]`, token fields null, `reasoningEffort:null`).
     - `harness` on request rows is attached by `toRuleRequestRows` from the session (`Local Agent` by default).
     - `humanTurn`: computed by `toRuleRequestRows`: false when `nonHumanKind` is set (even if line sets `humanTurn: true`) or line sets `humanTurn: false`; otherwise line's boolean or true. `nonHumanKind` values (e.g. `"autopilot"`, `"agent"`, `"subagent"`) make it false.
   - `createRequest` stores compacted `messageText`/`responseText`; `messageLength` from raw message.
4. `reqs = sessions.flatMap(s => s.requests)`; `actual = runDetector(resolved, reqs, sessions) ? 'triggered' : 'clean'`; `runDetector` builds the detector with `skipIdeDetectors = false`, uses `toRuleRequestRows(reqs, sessions)`, throws `new Error(error)` if the rule fails to evaluate.
5. Result `{ line (1-based), input, expected, actual, passed }`.
6. Because each line is repeated 100 times in separate sessions, any single line clears typical sample-size thresholds (e.g. minSample 10, minSessions 3, minReqs 30); a line cannot encode multiple rows or test under-threshold behavior — those require unit tests. Every line must parse (test asserts `rule.tests.length === authored non-blank lines`).

Built-in rules with `# Tests` blocks (11): `agent-mode-for-asks`, `cache-hit-starvation`, `context-engineering-gaps`, `frustration-signals`, `late-night-coding`, `lazy-prompting`, `no-custom-instructions`, `no-plan-mode`, `no-spec-driven-development`, `verbose-output`, `weekend-overwork`. `rule-inline-tests.test.ts` asserts `arrayContaining` the 9 (agent-mode-for-asks, context-engineering-gaps, frustration-signals, late-night-coding, lazy-prompting, no-custom-instructions, no-plan-mode, verbose-output, weekend-overwork) and dynamically `describe.each` runs all blocks; it also mutates `check:` to `true`/`false` to ensure each block distinguishes triggered vs clean. RPC tests check `no-plan-mode` (16/16), `late-night-coding` (7/7), `weekend-overwork` (5/5); `abandon-sessions` has no tests and returns `'No test cases found in rule'`. RPC `runRuleTests({ruleId})` first tries `# Test Cases` (legacy), then inline tests.

---

## 8. Rule Evaluation Pipeline, Engine, Scoring, Calibration, NL Compilation

### 8.1 Rule Selection and Detector Inputs

- `detectAntiPatterns(reqs, sessions, skipIdeDetectors, sessionOf?)`:
  - Builds context `{ reqs: toRuleRequestRows(reqs, sessionOf ?? sessions), sessions, skipIdeDetectors }` — request rows are copies with `harness`/`humanTurn`; original request objects are never mutated.
  - Active detectors = `getAllRules()` (merged layers + overrides) mapped through `buildDetector`, filtered by `!skipIdeDetectors || !rule.requiresIdeContext`.
  - Each detector: `rule = resolveInheritance(rawRule)`; `pipeline = parsePipeline(rule)`; run executes pipeline and returns:
    - `RuleFailure` if `executePipeline` throws (`emitOrFail` catches, logs once per rule/message).
    - `null` if `checkPipelineTrigger` is false.
    - `AntiPattern` (via `emissionToAntiPattern`) if triggered.
  - Returns `{ patterns, failures }`; `runDetectors` returns `patterns` only; `runEmitters` executes pipelines without trigger check and returns `Map<ruleId, DetectorEmission>` (skips failed rules and skipped-IDE rules); `runDetector(rule, reqs, sessions)` runs one rule with skipIde false, throws on failure, returns AntiPattern|null.
  - `skipIdeDetectors` computation in analyzer-patterns and panel-rpc: `!!(filter?.harness && !filter.harness.startsWith('Local Agent') && filter.harness !== 'Xcode')` — when a harness filter is selected that is not `Local Agent*` and not `Xcode`, rules with `requiresIdeContext: true` are skipped. (So Xcode keeps IDE-context rules.)
  - `DETECTOR_REGISTRY` is a lazy Proxy built by `buildRegistry()` from `getAllRules()`; `invalidateDetectorRegistry()` clears the cache and logged-failure set.
- `toRuleRequestRows(reqs, sessionsOrMap)`: resolves each request's session by identity (map built by `AnalyzerBase.buildRequestSessionMap`); copies request `{...req, harness: session?.harness ?? carriedHarness(req), humanTurn: humanTurn(req)}`; `humanTurn`: if `!isHumanTurn(req)` (nonHumanKind present) → false, else carried boolean if present else true. Handles requests whose session was filtered out by date filter (keeps carried harness or `''`; tests cover harness persistence across filters).
- `emissionToAntiPattern(emission, rule)`:
  - `pct` string `(count/total*100).toFixed(0) + '%'` (0% if total 0).
  - Template vars as in §2.4; `severity = emission.dynamicSeverity ?? rule.severity`.
  - `description = rule.descriptionTemplate ? fillTemplate(descriptionTemplate, vars) : \`${rule.name}: ${emission.count} occurrences\`` (note `evaluateRule` uses fallback `${emission.count} occurrences` instead).
  - `suggestion = rule.suggestionTemplate ? fillTemplate(...) : ''`.
  - Details (max `MAX_DETAILS = 200`, sorted timestamp desc):
    - If `emission.extra.workspaces` is a non-empty array: push one workspace-kind detail per row `{timestamp:0, workspace: row.name || row.workspace, sessionId:'', message:'', model:'', kind:'workspace', stats: numeric fields excluding name/workspace/isLow}`; no matched-row details in that case, weekly histogram empty.
    - Otherwise matched rows → details: session rows use `timestamp = creationDate ?? lastMessageDate ?? startTime`, workspace = `workspaceName || workspaceId`, message = first request's `messageText` truncated 120, model ''; request rows use `timestamp`, workspace = `workspaceName || sessionId`, message truncated 120, model = `modelId`. Details also build `weekCounts` by ISO week of timestamps.
    - `weeklyHist`: continuous ISO-week labels from first to last week of collected timestamps, zeros filled, limited to last 12 weeks; empty if no timestamps.
  - Returns `{id,name,severity,group,occurrences: emission.count,description,suggestion,examples: emission.examples,details,weeklyHist}`.
- `evaluateRule(rule, emission|null)`: if null or count 0 → triggered false with zero fields; else fills description/suggestion templates and returns `RuleEvalResult` with vars/severity/examples.
- Engine facade `RuleEngine` (`src/core/rule-engine-facade.ts`): `init()` (built-ins+metrics+personal), `loadProject(workspaceRoot)`, `getRules()`, `getRule(id)`, `runAll(reqs,sessions,skipIde)`, `runEmittersOnly(...)`, `testMarkdown(markdown, reqs, sessions)` (createRuleFromMarkdown then runEmitters and evaluateRule; note it registers the markdown in memory as a side effect), `previewRule(...)`, `updateThresholds(id, thresholds)`, `getLayerInfo(workspaceRoot?)`, `paths.personal/project`.
- `rule-engine.ts` exports: `registerBuiltinRuleSource`, `registerPersonalRuleSource`, `registerProjectRuleSource`, `clearLayerRules`, `loadBuiltinRules`, `getAllRules`, `getRule`, `setUserRule`, `removeUserRule`, `updateRuleThresholds`, `createRuleFromMarkdown`, `getRuleSource`, `evaluateRule`, `getRulePreviewStats`, `getRulesGrouped`, plus re-exports `serializeRule`, `parseRule`, `fillTemplate`.
- `getRulePreviewStats(reqs, sessions, skipIdeDetectors, detectorResults, emissions?, failures?)`: filters out skipIde rules; for each rule: `emission = emissions?.get(id)`, `result = detectorResult` by id, `failure` by id; `total = emission?.total ?? (scope==='sessions' ? sessions.length : reqs.length)`; `occurrences = emission?.count ?? result?.occurrences ?? 0`; `pct = total>0 ? round((occ/total*100)*10)/10 : 0`; `triggered = !!result`; previewDescription = failure ? `Not evaluated: ${failure.error}` : result?.description ?? `'Not triggered with current data.'`; previewExamples = result?.examples ?? []; adds `evaluationError` on failure. This is how broken personal/project rules are isolated.

### 8.2 Inheritance (`resolveInheritance`)

- `extends: parent-id` in frontmatter; parent looked up in `getAllRules()`; chains resolved recursively; circular inheritance detected via `visited` set → warns and returns child unresolved; missing parent warns and returns rule.
- Child overrides: `id`, `name`, `severity`, `group`, `scope`, `description`, `descriptionTemplate`, `suggestionTemplate`, `exampleTemplate` when truthy; `thresholds`, `patterns`, `fileTypes` shallow-merged child wins per key; keeps child rawSource, `conditions` (fallback parent if child empty), `tags` (fallback parent if empty), `version` (child || parent), `tests` (child if non-empty else parent's), `source`/`sourceFilePath` from child. Note: because child parsed fields have defaults (e.g. scope defaults `'requests'`, description default), defaults are truthy and can override parent rather than inheriting when the child omits nothing? Child always has parsed defaults; e.g. child `scope` parsed default requests → overrides parent's sessions; child `description` default → overrides parent description; `descriptionTemplate` default `'{{count}} occurrences detected.'` overrides parent if omitted. In practice test coverage may not exercise; note this nuance.

### 8.3 Severity Weights, Group Scores (0–100), and Sample Size

`src/core/detectors/scoring.ts`, `src/core/analyzer-patterns.ts`:

- `SEVERITY_PENALTIES = { high: 12, medium: 7, low: 3 }`.
- Scored practice groups (hardcoded in `buildAntiPatternResult` and `computeWeeklyScores`): `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`. `context-management` exists in `PracticeGroup`/`PRACTICE_GROUPS`/parser/NL prompt but has no built-in rules and is **not** included in `groupScores` or `weeklyScores` (contradicts docs' "five practice categories scored 0–100").
- Group score formula:
  - `groupDetectorCount[group] = getDetectorGroupCounts(skipIdeDetectors)[group] - failedRulesInGroup` (count of active rules that actually ran; skipIde excludes requiresIdeContext rules; failed rules subtracted).
  - `maxDetectors = groupDetectorCount[group] || 8`.
  - `penalty = Σ SEVERITY_PENALTIES[p.severity]` over triggered patterns in the group (using dynamic severity if set).
  - `maxPenalty = maxDetectors * 12`.
  - `score = Math.max(0, Math.round(100 * (1 - penalty / maxPenalty)))`.
  - `status`: `score >= 70` good; `>= 40` needs-improvement; else critical.
  - Note: denominator shrinks with fewer active/evaluated rules; a failing rule lowers `maxPenalty` and is marked separately; a group with zero active detectors uses fallback 8.
  - No sample-size factor at score level — each rule enforces its own `minSample`/`minReqs` thresholds (and inline tests repeat rows 100×); an empty week scores 100.
- Trends: week-over-week `wowPct` from last two weekly scores (if ≥2 weeks, `round((last-prev)/prev*100)`, 0 if prev ≤0); month-over-month `momPct` from average last 4 weeks vs previous 4 when ≥5 weeks; improvements array includes "Score improved X% this week." / "Score up X% compared to last month."; if no patterns and no failures → "All checks passing -- no anti-patterns detected."; otherwise failed rules produce group incomplete UI.
- Weekly scores (`computeWeeklyScores(reqs, observations, detectorCounts)`):
  - Weeks from request timestamps via `isoWeek`; observations add penalty per group/week = sum of severity penalties for that group's weekly observed patterns (from contributions/native checks).
  - Base weekly score per group ignores rule failures: `weekScore(weekRequests, group) = weekRequests.length === 0 ? 100 : max(0, round(100 - rate*100))`.
    - `prompt-quality`: per-request penalty 1 if `0 < messageLength < 30`, plus 0.5 if `referencedFiles.length === 0 && !(variableKinds['file'] > 0) && editedFiles.length === 0`; rate = average penalty.
    - `code-review`: 0.5 if `aiCode.length > 0 && totalElapsed != null && totalElapsed < 5000`; rate = average.
    - `tool-mastery`: 0.3 if `toolsUsed.length === 0 && slashCommand === ''`; rate = average.
    - `session-hygiene`: `cancellationPenalty` (1 if `isCanceled`) over **all** requests + `workHoursPenalty` (0.3 if local hour < 5; +0.2 if Sunday/Saturday) over **human turns only** (`isHumanTurn`). If all requests are human, single combined rate; otherwise sum of cancellation rate over all + work-hours rate over typed turns. Timestamp null → workHours 0.
  - Weekly score = `max(0, round(weekScore - observedPenalty * 100 / budget))` where `budget = (detectorCounts[group] || 8) * 12`, same formula as group scores.
- `computeWeeklyTrend(reqs, observations)`: per request timestamp week increments count for each event (canceled, short message, no-file-context, and for human turns late-night hour<5 / weekend) + observation occurrences; sorted week labels/counts.
- `PatternsAnalyzer.getAntiPatterns` merges detector patterns + native curiosity contribution patterns (`curiosityAntiPatterns`) before building result; failures come from detectors (native checks not in failedRules). `groupScores` incomplete state is surfaced in UI via `failedRules` per group/data.
- `getDetectorGroupCounts(skipIdeDetectors)`: counts active detectors per group (context-management included in record but 0 rules).

### 8.4 Registry Import and Catalog RPCs

- `importRegistryRules()` (`panel-rpc.ts`): comment says registry is the extension's own git repo and built-ins are already loaded; returns `{ imported: builtInRules.length, rules: builtInRules.map({id,name,group,severity}) }`; **no file/network import performed** despite params `{ruleIds?}` in type map.
- `getRegistryCatalog()`: returns `{ rules: allRules summaries {id,name,group,severity,scope,source,tags,version}, metrics: allMetrics summaries {id,name,scope,source,tags} }`.
- `getRuleEditor` / `getRulePreview` / `getRuleSource` / `saveRule` / `updateRuleThreshold` / `reviewLocalRules` / `generateRule` / `testRuleLive` / `explainOccurrence` / `getRuleCoverage` RPCs support the Rule Editor/Anti-Patterns UI; `testRuleLive` parses markdown, sets source personal, resolves inheritance, executes pipeline with `skipIdeDetectors:false` over filtered request rows, check trigger, `evaluateRule`; returns `{ok,triggered,occurrences,total,pct(0-decimal%),severity,description,suggestion,examples(first 5),error?}`. It uses the detect block only (`# Filter`/`# Trigger` ignored).

### 8.5 Natural-Language Rule Compilation Behavior

Two independent NL paths:

**A. `compileNaturalLanguageRule(prompt, {group?, severity?, scope?})` (`src/core/rule-compiler.ts`) — used by Playground `compileNlRule` RPC**

- Tries `compileLlm`:
  - Requires `require('vscode')` to succeed and `vscode.lm` present; `lm.selectChatModels({vendor:'copilot', id:'auto'})`; first model; returns `null` if unavailable.
  - Sends two user messages: `buildSystemPrompt()` and `buildUserPrompt()`. System prompt includes generated field list (`FIELD_SCHEMA` name/type/description) and function list (`FUNCTION_CATALOG` signature/description), syntax, trigger variables, and output format instructing **only** complete markdown with frontmatter and sections `# Description`, `# Filter` (DSL filter using `{{thresholds.keyName}}`), `# Trigger` (DSL over count/total/ratio), `# When Triggered`, `# How to Improve`, `# Examples`, `# Test Cases` (`- input: { "field": value }` / `expect: flagged|clean`). No `# Detection Logic`/detect block is requested. `sendRequest(messages, {justification: COPILOT_LM_JUSTIFICATION})`; streams text; if response contains fenced block ```` ```(?:markdown)? ... ``` ```` returns trimmed content; else if contains `---` returns trimmed whole response; else null. No timeout/retry/redaction/guard in this path.
  - `compileNaturalLanguageRule` parses returned markdown with `parseRule`; if valid returns `{markdown, rule, usedLlm:true, notes:[]}`. If parse fails pushes note `'LLM produced invalid rule markdown; falling back to heuristic.'`.
  - Any exception pushes note `` `LLM unavailable: ${message}` `` (or `unknown error`).
- Falls back to `compileHeuristic(prompt, options)`:
  - id = lowercased prompt, non-alphanumeric runs → `-`, trim leading/trailing `-`, first 40 chars, fallback `custom-rule`.
  - name = prompt truncated to 57 chars + `...` if >60; group = options.group || `guessGroup` (session/long/mega/cancel/night/weekend/abandon → session-hygiene; code/review/accept/copy/paste/language/markdown → code-review; model/tool/skill/instruction/command/premium → tool-mastery; else prompt-quality); severity = options.severity || `medium`; scope = options.scope || `guessScope` (session/workspace/project → sessions; else requests).
  - thresholds/expressions via `guessExpressions`:
    - short/lazy/brief/terse: filter `messageLength < {{thresholds.maxLength}} AND messageLength > 0`, trigger `ratio > {{thresholds.maxRatio}} AND count > {{thresholds.minSample}}`, thresholds `{maxLength:30, maxRatio:0.3, minSample:5}`.
    - cancel: `isCanceled == true`, `ratio > {{thresholds.maxRate}}`, `{maxRate:0.2}`.
    - night/late: `hour(timestamp) >= {{thresholds.startHour}} OR hour(timestamp) < {{thresholds.endHour}}`, `count > {{thresholds.minCount}}`, `{startHour:22, endHour:6, minCount:5}`.
    - weekend: `dayOfWeek(timestamp) == 0 OR dayOfWeek(timestamp) == 6`, `ratio > {{thresholds.maxRate}} AND count > {{thresholds.minCount}}`, `{maxRate:0.1, minCount:3}`.
    - no file/context/reference: `referencedFiles.length == 0 AND editedFiles.length == 0`, ratio+count, `{maxRate:0.5, minSample:5}`.
    - long/mega and scope sessions: `requestCount > {{thresholds.maxRequests}}`, `count > 0`, `{maxRequests:40}`.
    - tool/agent: `agentMode == "agent" AND toolsUsed.length == 0`, `count > {{thresholds.minCount}}`, `{minCount:3}`.
    - generic: `messageLength > 0`, `ratio > {{thresholds.maxRatio}} AND count > {{thresholds.minSample}}`, `{maxRatio:0.3, minSample:5}`.
  - Emits frontmatter (`version:1`, `tags: [custom]`, thresholds), `# Description` = prompt, `# Filter`, `# Trigger`, `# When Triggered` = `{{count}} of {{total}} items ({{pct}}) match this pattern.`, `# How to Improve` = "Review the flagged items and adjust your workflow accordingly.", `# Examples` = `"{{messageText | truncate:80}}"`, `# Test Cases` with two fixed cases: `{ "messageLength": 10 }` expect flagged, `{ "messageLength": 200 }` expect clean (unrelated to generated filter!). No detect block, so runtime pipeline never triggers it.
- Returns `{markdown, rule: parseRule(markdown), usedLlm:false, notes}`. RPC `compileNlRule` returns `{markdown, valid: !!result.rule, usedLlm, notes}` (empty prompt → `{error:'Empty prompt'}`).

**B. `generateRule` (`panel-rpc.ts`) — used by Rule Editor / Anti-Patterns AI Builder**

- Derives id from prompt lowercased, non-alphanum → `-`, trim, first 40 chars, fallback `custom-rule`.
- System prompt `GENERATE_RULE_SYSTEM_PROMPT`: includes `DSL_CHEATSHEET` (rule structure, row fields requests/sessions, functions, patterns, reduce expressions), 10 worked reference examples across categories (lazy-prompting, context-engineering-gaps, abandon-sessions, late-night-coding, vibe-coding, yolo-mode, model-overreliance, no-plan-mode, no-file-context, mega-sessions), key patterns, and instruction to output only raw markdown (no outer fences) using `# Detection Logic` + ```` ```detect ```` with `scan:`/`match:`/`aggregate:`/`check:`/reduce keys/`emitCount`/`emitTotal`/`severity`/`examples`.
- `generateRuleMarkdown(ask)`:
  - Loop `RULE_GENERATION_ATTEMPTS = 2`: call LLM (with `callLlm` and shared `llmDeadline` 120,000 ms budget across attempts); `cleanRuleMarkdown`: normalize CRLF→LF, trim; strip outer fence only when an odd number of fences precedes rule start (first `---` or first heading); strip leading prose before first `---`. Validate via `validateRuleMarkdown`: must start with `---\n`, have closing `\n---\n`, `id:`, `name:`, `group:` one of 5, `severity:` low|medium|high, `scope:` requests|sessions|both (quoted allowed, whole line), `# Description`, `# When Triggered`, `# How to Improve`, ```` ```detect ```` block containing `scan:`, `match:`, `check:` lines at line start (multiline `^...:\s` flags? regex `^scan:\s/m`, `^match:\s/m`, `^check:\s/m`). If no issues → return markdown.
  - If issues: remember draft + feedback (original reply + issues); next attempt pushes assistant reply and user message: "The generated rule has issues:\n- ...\n\nPlease fix and output the complete corrected rule markdown. No code fences around the output."
  - After 2 attempts without clean result, calls `ask(feedback)` a third time and returns its cleaned markdown as-is.
  - If a follow-up request throws (e.g. shared deadline exhausted) and a draft exists, returns `{markdown: draft, retryError}`; if first attempt throws, rethrows; `generateRule` catches any error → logs warning `'LLM call failed, using template fallback'` and returns `ruleTemplate(id, prompt)`:
    - frontmatter `id`, `name: prompt first 60 chars`, `group: prompt-quality`, `severity: medium`, `scope: requests`, `version: 1`, `tags: [custom]`, `thresholds: { minReqs: 5 }`; Description = prompt; When Triggered `{{count}} occurrences detected out of {{total}} ({{pct}}).`; How to Improve "Review flagged items and adjust your workflow to avoid this pattern."; Examples `"{{message}}..."`; Detection Logic ```` ```detect scan: requests / match: messageLength > 0 / aggregate: count / check: count >= thresholds.minReqs / examples: "{{messageText | truncate:60}}" ``` ````.
- `explainOccurrence` (adjacent LLM feature): uses `panel-llm.callLlm` (Copilot Auto, secret redaction, timeout/retry, `UNTRUSTED_DATA_GUARD`) with rule markdown + session summary (first message 500 + spotlight, first files/mode/slash, total AI LoC, models, 5 message previews 120) to explain in 2–4 sentences under ~80 words; returns `{ok,explanation,error?}`.
- `DSL_CHEATSHEET` (`src/webview/dsl-cheatsheet.ts`) is shared only by Rule Editor AI prompts; note it lists `cancelled` (wrong field name; actual `isCanceled`), session fields `startTime`/`endTime` (not in FIELD_SCHEMA), and omits some functions; prompt also instructs `{{thresholds.key}}` and `{{extra.key}}`.

---

## 9. Built-In Rules Catalog (45 Rules)

All built-in rules live in `src/core/rules/`; parsed frontmatter values below are exact (from files). `requiresIdeContext: true` appears on 10 rules: `agentic-no-tools`, `agent-mode-for-asks`, `auto-approve-terminal`, `instruction-bloat`, `no-custom-instructions`, `no-devcontainer`, `no-file-context`, `no-skills`, `no-slash-commands`, `yolo-mode`.

### 9.1 Summary Table

| ID | Name | Group | Severity | Scope | IDE-only | Thresholds / Patterns (frontmatter) | Detects / Triggers (summary) |
|---|---|---|---|---|---|---|---|
| `abandon-sessions` | Abandoned Sessions | session-hygiene | low | sessions | no | thresholds: `maxAbandonRate: 0.4`, `minSample: 10` | Sessions with exactly 1 message (ratio > 0.4 and count > 10). |
| `agent-mode-for-asks` | Agent Mode for Simple Questions | prompt-quality | medium | requests | yes | thresholds: `maxMessageLength: 80`, `minSample: 10`, `maxRatio: 0.15` | Agent-mode requests <80 chars with no tools/aiCode/referencedFiles/editedFiles and not canceled (ratio > 0.15, count > 10). |
| `agentic-no-tools` | Agentic Without Tools | tool-mastery | low | requests | yes | thresholds: `minSample: 10` | Agentic requests (`agentMode == "agent"` or non-empty `agentName`) with empty `toolsUsed` (count > 10). |
| `auto-approve-terminal` | Auto-Approved Terminal Commands | code-review | medium | requests | yes | thresholds: `minAutoApprove: 20`, `minTerminalAutoApprove: 10` | Tool confirmations: `autoApproveStats(matched).terminalAutoApproved > 10` and `autoApprovedTotal > 20`. |
| `auto-avoidance` | Auto Model Avoidance | tool-mastery | medium | requests | no | thresholds: `minTopShare: 0.6`, `minSample: 30` | One premium model (`modelTier >= 1`) used >60% of requests, no model containing "auto", total > 30. |
| `broken-flow-state` | Broken Flow State | session-hygiene | medium | sessions | no | thresholds: `rapidFollowupSec: 30`, `sessionMinReqs: 3`, `shallowScore: 25`, `lowScoreRate: 0.6`, `minDays: 5` | Sessions >= 3 requests; `flowScoreStats(allSessions, 3, 30000)` low-score day rate >0.6 and totalDays >= 5; severity upgrades to high if lowScoreRate > 0.8. |
| `cache-hit-starvation` | Prompt Cache Starvation | tool-mastery | medium | requests | no | thresholds: `minPromptTokens: 5000`, `minSample: 20`, `minCacheRate: 0.1` | Requests with promptTokens > 5000 where cache fields reported (>=0); count > 20 and summed cacheRead/summed promptTokens < 0.1. |
| `caps-lock` | Caps Lock Rage | prompt-quality | medium | requests | no | thresholds: `minLength: 10`, `capsRate: 0.9`, `minReqs: 1` | messageLength >= 10 and capsLetterRatio >= 0.9 (count >= 1). |
| `context-engineering-gaps` | Context Engineering Gaps | prompt-quality | medium | both | no | thresholds: `minReqs: 30`, `fileRefMinRate: 0.1`, `instructionMinRate: 0.05` | Scans requests with `match: true`; computes 5 missing signals (sub-agents, skills, MCP, file refs <10%, VS Code custom instructions <5% with signal omitted if no VS Code requests); emitCount=gapCount, emitTotal=4+(instrReportedReqs>0); triggers gapCount>0 and reqCount>=30; severity high if gaps>=4. |
| `copy-paste-blindness` | Copy-Paste Blindness | code-review | high | sessions | no | thresholds: `minAiLoc: 50`, `minSessions: 3` | Sessions >=2 requests, AI LoC >= 50, and no follow-up (after first) mentioning review keywords or editing files; count >= 3. |
| `excessive-file-context` | Excessive File Context | prompt-quality | medium | requests | no | thresholds: `minFiles: 30`, `minOutliers: 10`, `maxRatio: 0.005` | `excessFileContextStats(allReqs, 30)`: outlierCount >= 10 and ratio >= 0.005 (emitCount=outlierCount, emitTotal=totalReqs). |
| `frustration-signals` | Frustration Signals | prompt-quality | medium | requests | no | thresholds: `capsRate: 0.4`, `minWords: 3`, `minReqs: 2`; patterns: `frustration: ["!{3,}", "\\?{3,}", "wtf\|come on\|why won't", "this is broken\|doesn't work"]` | messageLength >= 10 and (`matchesAny(messageText, patterns.frustration)` or `capsWordRatio(messageText, 3) >= 0.4`); count >= 2. |
| `high-cancellation` | Excessive Cancellations | session-hygiene | medium | requests | no | thresholds: `maxCancelRate: 0.15`, `highSeverityRate: 0.3` | Ratio of canceled requests > 0.15 (no min sample check; `highSeverityRate` unused in detect logic). |
| `instruction-bloat` | Instruction Bloat | prompt-quality | medium | sessions | yes | thresholds: `maxBytes: 4000`, `minBloated: 1` | `instructionBloatStats(allSessions, 4000)`: bloatedSessions >= 1 (workspace max customInstructionsBytes > 4000; emitCount bloated sessions, emitTotal workspaces). |
| `late-night-coding` | Late-Night Coding | session-hygiene | low | requests | no | thresholds: `lateNightHour: 5`, `minSample: 10` | `humanTurn == true`, timestamp > 0, local hour in [0, 5); count > 10. |
| `lazy-prompting` | Lazy Prompting | prompt-quality | medium | requests | no | thresholds: `minChars: 30`, `maxRatio: 0.3`, `minSample: 10` | `0 < messageLength < 30`; ratio > 0.3 and count > 10. |
| `low-constraint-usage` | Low Constraint Usage | prompt-quality | medium | requests | no | thresholds: `minReqs: 30`, `minMessageLength: 40`, `constraintRate: 0.08`; patterns: `constraintKeywords: ["\\b(do not\|don't\|must not\|never\|without\|avoid\|only\|strictly\|limit to\|at most\|at least\|no more than\|require\|restrict\|exclude\|ensure\|must\|shall)\\b"]` | Substantial prompts (messageLength >= 40) lacking constraint keywords; substantialTotal >= 30 and count/substantialTotal > 0.92 (1 - 0.08); `patterns.constraintKeywords` is declared but detect match uses an inline regex (missing `should not` vs helper). |
| `low-markdown-ratio` | Low Markdown Output Ratio | prompt-quality | medium | sessions | no | thresholds: `markdownRatio: 0.05`, `minTotalLoc: 100`, `minWorkspaces: 1`; fileTypes: `documentation: [markdown, md, mdx, txt, rst, adoc]`; patterns: `docFileExtensions: [md, mdx, txt, rst, adoc]` | `mdRatioByWorkspace(allSessions, 100, ["markdown","md"])` lowCount >= 1; severity high if overallRatio < 0.02. |
| `mcp-tool-bloat` | Tool / MCP Bloat | tool-mastery | medium | sessions | no | thresholds: `maxToolsPerSession: 40`, `minSessions: 3` | Sessions where `flatUnique(reqs, "toolsUsed") > 40`; count >= 3. |
| `mega-sessions` | Mega Sessions | session-hygiene | high | sessions | no | thresholds: `maxMessages: 50` | Sessions with `requestCount >= 50` (count > 0). |
| `model-overreliance` | Model Overreliance | tool-mastery | medium | requests | no | thresholds: `maxTopModelRate: 0.8`, `minSample: 10`, `minModels: 3` | `modelStats(allReqs)`: top model share > 0.8, modelCount < 3, total > 10; emitCount topCount, emitTotal total. |
| `no-custom-instructions` | No Custom Instructions | tool-mastery | medium | requests | yes | thresholds: `minRate: 0.05`, `minReqs: 20` | VS Code requests (`startsWith(harness,"Local Agent")`) with empty `customInstructions`; usage rate over VS Code requests < 0.05 and instrReportedReqs > 20; emitTotal instrReportedReqs. |
| `no-devcontainer` | Unsandboxed Terminal Execution | code-review | medium | both | yes | thresholds: `minTerminalReqs: 20`, `terminalRate: 0.2` | `devcontainerStats`: hosted terminal requests >= 20 and hosted/vscodeReqs >= 0.2; emitCount hosted terminal reqs, emitTotal VS Code reqs. |
| `no-file-context` | Missing File Context | prompt-quality | medium | requests | yes | thresholds: `maxNoContextRate: 0.7`, `minSample: 10` | `referencedFiles.length == 0 && editedFiles.length == 0`; ratio > 0.7 and count > 10. |
| `no-language-exploration` | No Language Exploration | code-review | low | requests | no | thresholds: `minSample: 10`, `minWeeks: 4`, `recentWeeks: 8` | `langExplorationWeeks(allReqs)`: `recentNew == 0` and totalWeeks >= 4; emitCount weeksSinceNew, emitTotal totalWeeks; severity high if weeksSinceNew > 12 (static low). |
| `no-plan-mode` | Never Uses Plan Mode | tool-mastery | medium | requests | no | thresholds: `minReqs: 30`, `agentRate: 0.3` | Only harnesses Local Agent / GitHub Copilot CLI / Copilot App / OpenCode; agentic requests (agentMode not ask/edit/chat/plan/empty); triggers no plan usage (`slashCommand == plan` or agentMode plan), planLoggedReqs >= 30, agentRatio >= 0.3; emitTotal planLoggedReqs. |
| `no-skills` | No Skills Usage | tool-mastery | low | requests | yes | thresholds: `minReqs: 50` | Requests with `skillsUsed.length == 0`; triggers when count == total and total > 50 (no request uses skills). |
| `no-slash-commands` | No Slash Commands | tool-mastery | low | requests | yes | thresholds: `minRate: 0.02`, `minReqs: 20` | Empty slashCommand; usageRate = (total-count)/total < 0.02 and total > 20. |
| `no-spec-driven-development` | No Spec-Driven Development | prompt-quality | medium | sessions | no | thresholds: `minAgentSessions: 5`, `specRate: 0.2`, `planRate: 0.15`; patterns: `specFileExts`, `specKeywords`, `bulletList`, `numberedList`, `headings` (regex, some quoted scalars) | Sessions >=3 requests; first request not spec-driven (no spec extension/keywords/bullet-list >=3 lines/numbered list >=3 lines/headings/plan mode//plan); specSessionTotal >= 5 and specRate < 0.2 (specPct = round(rate*100)). `planRate` unused in match (only specs counted; no planning category despite How-to-Improve text). |
| `no-spec-structure` | Unstructured Task Starts | prompt-quality | medium | sessions | no | thresholds: `minAgentSessions: 5`, `structuredRate: 0.15` | Sessions >=3 requests with some agent-mode request, and first message not structured (no bullets/numbered/headings/keywords/>=4 lines); agentSessionTotal >= 5 and count/agentSessionTotal > 0.85 (1 - 0.15). |
| `premium-for-lookup-questions` | Premium Model for Lookup Questions | tool-mastery | medium | requests | no | thresholds: `minSample: 10`, `maxRatio: 0.1`, `maxMessageLength: 120` | Premium model (`modelTier >= 1`), message length 0<len<120, no aiCode, no tools, regex lookup question start (`what/what's/what are/where/how do I/explain/why does/...`); ratio > 0.1 and count > 10. |
| `premium-waste` | Premium Model Waste | tool-mastery | medium | requests | no | thresholds: `minSample: 10`, `maxMessageLength: 50` | Premium model, message length <50 and >0, `aiCode.length == 0`; count > 10. |
| `profanity` | Hostile Language | prompt-quality | medium | requests | no | thresholds: `minReqs: 1` | `messageLength > 0 AND hasProfanity(messageText)`; count >= 1. |
| `reasoning-effort-overuse` | Reasoning Effort Overuse | tool-mastery | medium | requests | no | thresholds: `minSample: 20`, `maxRatio: 0.5` | Match high/max effort; `reasoningEffortStats(allReqs,"high")`: totalKnown > 20 and ratio > 0.5; emitCount premiumCount, emitTotal totalKnown. |
| `repeated-prompts` | Repeated Prompts | prompt-quality | medium | requests | no | thresholds: `minDuplicates: 3`, `highThreshold: 20` | `duplicateGroups(matched, 10, thresholds.minDuplicates)` over messageLength>0 requests; totalDupes >= minDuplicates; severity high if totalDupes > 20. |
| `runaway-agent-loops` | Runaway Agent Loops | session-hygiene | high | requests | no | thresholds: `minToolsPerReq: 15`, `minReqs: 3` | Requests with toolsUsed >=15 and agentic (`agentMode=="agent"` or non-empty agentName); count >= 3. |
| `session-drift` | Session Drift | session-hygiene | medium | sessions | no | thresholds: `maxWorkTypes: 4`, `minReqsPerSession: 5`, `minSessions: 3` | Sessions with requestCount >=5 and `workTypeCount(requests) >= 4`; count > 3. |
| `slow-responses` | Slow Responses | session-hygiene | low | requests | no | thresholds: `slowMs: 30000`, `minCount: 5` | `totalElapsed > 30000 AND totalElapsed > 0`; count > 5. |
| `speed-accept` | Speed Accept (No Review) | code-review | high | sessions | no | thresholds: `minAiLoc: 20`, `maxGapMs: 15000`, `minOccurrences: 5` | Sessions >=2 requests; `adjacentPairCount(allSessions, 20, 15000)` count >= 5; emitCount pairs.count, emitTotal session count (matched sessions). |
| `tunnel-vision` | Single-Workspace Tunnel Vision | code-review | low | sessions | no | thresholds: `maxTopRate: 0.95`, `minReqs: 50`, `minWorkspaces: 3` | `groupTopBySum(allSessions,"workspaceName","requestCount")`: top share > 0.95, top.sum >= 50, top.count >= 3; emitCount top.sum, emitTotal sum requestCount. |
| `verbose-output` | Verbose Model Output | prompt-quality | medium | requests | no | thresholds: `minCompletionTokens: 5000`, `maxMessageLength: 200`, `minSample: 10`, `maxRatio: 0.1` | completionTokens > 5000, 0 < messageLength < 200; ratio > 0.1 and count > 10. |
| `verbose-prompt-no-compression` | Verbose Prompts Without Compression | prompt-quality | low | requests | no | thresholds: `minMessageLength: 800`, `minSample: 15`, `maxRatio: 0.2` | messageLength >= 800 with >=2 filler words (please/kindly/thanks/basically/essentially/definitely/absolutely/simply/very/quite/somewhat/certainly/actually/literally) and no skill matching cavecrew/caveman/compress in allReqs; ratio > 0.2 and count > 15. |
| `vibe-coding` | Vibe Coding | code-review | high | sessions | no | thresholds: `minAiLoc: 100`, `maxUserPrompts: 5`, `minSessions: 3` | Sessions with AI LoC >=100, requestCount <=5, first message unstructured; count >= 3. |
| `weekend-overwork` | Weekend Overwork | session-hygiene | low | requests | no | thresholds: `maxWeekendRate: 0.25`, `minWeekendReqs: 20` | Human turns on Saturday/Sunday (timestamp>0); ratio > 0.25 over typedReqs denominator (emitTotal typedReqs), count > 20. |
| `yolo-mode` | YOLO Mode | code-review | high | requests | yes | thresholds: `autoApproveRate: 0.9`, `minConfirmations: 15` | Requests with confirmations; `yoloStats(matched)`: autoApproved/totalConfirmations > 0.9 and totalConfirmations >= 15; emitCount autoApproved, emitTotal totalConfirmations. |

### 9.2 Per-Rule Detection Logic and Recommendations (All 45)

- **abandon-sessions — Abandoned Sessions** (session-hygiene, low, sessions): `requestCount == 1`, ratio > `maxAbandonRate` (0.4), count > `minSample` (10). Improve: use follow-up messages to refine responses; iteration beats one-shot prompts.
- **agent-mode-for-asks — Agent Mode for Simple Questions** (prompt-quality, medium, requests, IDE): agent mode, short prompt (<80), no tools, no AI code, no referenced/edited files, not canceled; ratio > 0.15 and count > 10. Improve: use Ask/Chat mode for quick questions; reserve agent mode for multi-step tool work.
- **agentic-no-tools — Agentic Without Tools** (tool-mastery, low, requests, IDE): `(agentMode=="agent" OR agentName!="") AND toolsUsed.length==0`; count > 10. Improve: enable tools in agent mode (file search, terminal, web search).
- **auto-approve-terminal — Auto-Approved Terminal Commands** (code-review, medium, requests, IDE): requests with tool confirmations; `autoApproveStats(matched)` counts requests with any session/always auto-approved terminal confirmation and any auto-approved confirmation; trigger terminalAutoApproved > 10 and autoApprovedTotal > 20; emitCount=terminalAutoApproved, emitTotal=withConfirmations. Improve: review terminal commands, especially destructive ones; use session-scoped approvals cautiously.
- **auto-avoidance — Auto Model Avoidance** (tool-mastery, medium, requests): requests with non-empty modelId; `modelStats(matched)` top model share > 0.6, `modelTier(topModel) >= 1`, no matched modelId matching `(?i)auto`, total > 30; emitCount=topCount, emitTotal=total. Improve: default to auto or lighter models for routine work; reserve top-tier for hard reasoning/large context.
- **broken-flow-state — Broken Flow State** (session-hygiene, medium, sessions): scan sessions with `requestCount >= 3`; `flowScoreStats(allSessions, 3, 30000)`; trigger lowScoreRate > 0.6 and totalDays >= 5; emitCount=fragmentedDays, emitTotal=totalDays, extra totalDays/avgScore; dynamic severity high when lowScoreRate > 0.8. Improve: block 2+ hour uninterrupted slots, silence notifications, pre-plan prompts, batch meetings, use Flow State page.
- **cache-hit-starvation — Prompt Cache Starvation** (tool-mastery, medium, requests): match requests with promptTokens > 5000 and either cacheReadTokens >= 0 or cacheWriteTokens >= 0 (i.e., harness reported cache; VS Code null excluded); reduce totalPrompt=sumField(matched,promptTokens), totalCache=sumField(matched,cacheReadTokens), cacheRate=totalCache/totalPrompt, cachePctLabel=cacheRate|pct:1, emitCount=count, emitTotal=count; trigger count > 20 and cacheRate < 0.1. Improve: stabilize prompt prefixes (short stable instructions, avoid frequent compaction/clearing chat, prefer file refs over pasted code); Prompt Cache tab shows breaks.
- **caps-lock — Caps Lock Rage** (prompt-quality, medium, requests): messageLength >= 10 and capsLetterRatio(messageText) >= 0.9; count >= 1. Improve: step away, breathe, return with calm structured prompt.
- **context-engineering-gaps — Context Engineering Gaps** (prompt-quality, medium, both): scan requests, match true; reduce keys compute reqCount=count; hasSubAgents (someWhere agentName != "" and != "copilot" and agentMode=="agent"), hasSkills (flatCount skillsUsed > 0), hasMcp (flatSomeWhere toolsUsed "." "mcp_" startsWith), fileRefRate (countWhere referencedFiles.length > 0 / reqCount), instrReportedReqs (countWhere harness matches "^Local Agent"), instrRate (countWhere customInstructions.length > 0 / instrReportedReqs), gap1..gap5 (missing subagent/skills/MCP, fileRefRate < 0.1, instrReportedReqs > 0 AND instrRate < 0.05), gapCount = sum, signalCount = 4 + (instrReportedReqs > 0), emitCount=gapCount, emitTotal=signalCount; trigger gapCount > 0 and reqCount >= 30; severity high if gapCount >= 4. Improve: add AGENTS.md custom agents, SKILL.md domain knowledge, MCP tools, #file references, .instructions.md conventions.
- **copy-paste-blindness — Copy-Paste Blindness** (code-review, high, sessions): scan sessions; requestCount >= 2, total AI LoC (`flatSumField(requests,"aiCode","loc")`) >= 50, and NOT (any request after first has messageText matching review keywords `change|fix|modify|update|refactor|wrong|instead|actually|revert|redo|try again` OR editedFiles.length > 0); count >= 3. Improve: review AI code; ask follow-ups to refine, test, understand.
- **excessive-file-context — Excessive File Context** (prompt-quality, medium, requests): match referencedFiles.length >= 30; `excessFileContextStats(allReqs, 30)` reduce stats; emitCount=outlierCount, emitTotal=totalReqs; maxFiles/p95Files; trigger outlierCount >= 10 and ratio >= 0.005. Improve: attach 3–5 most relevant files, use #codebase/#file glob search-on-demand, ask agent to grep first.
- **frustration-signals — Frustration Signals** (prompt-quality, medium, requests): match messageLength >= 10 and (matchesAny(messageText, patterns.frustration) or capsWordRatio(messageText, 3) >= 0.4); count >= 2. Patterns: excessive `!`/`?`, phrases `wtf|come on|why won't`, `this is broken|doesn't work`. Improve: step back/change strategy, new session, rephrase or split problem.
- **high-cancellation — Excessive Cancellations** (session-hygiene, medium, requests): match isCanceled == true; ratio > 0.15 (no sample threshold despite `highSeverityRate`). Improve: write clearer prompts, wait instead of canceling; note threshold `highSeverityRate` declared but unused.
- **instruction-bloat — Instruction Bloat** (prompt-quality, medium, sessions, IDE): scan sessions match true; `instructionBloatStats(allSessions, 4000)`; emitCount=bloatedSessions, emitTotal=totalSessions; extra bloatedSessions/maxBytes/totalSessions/withInstructionsCount; trigger bloatedSessions >= 1. Improves: trim `.github/copilot-instructions.md` to essentials; move long examples/rationale to referenced files; keep under ~4 KB.
- **late-night-coding — Late-Night Coding** (session-hygiene, low, requests): match humanTurn == true AND timestamp > 0 AND hour(timestamp) in [0, 5); count > 10. Improve: healthier work hours; fatigue lowers quality.
- **lazy-prompting — Lazy Prompting** (prompt-quality, medium, requests): match 0 < messageLength < 30; ratio > 0.3 and count > 10. Improve: include intent, constraints, expected output format.
- **low-constraint-usage — Low Constraint Usage** (prompt-quality, medium, requests): match messageLength >= 40 and NOT matches a long constraint-keyword regex; count becomes count of unconstrained substantial requests; substantialTotal=countWhere(all,messageLength>=40), withConstraints=substantialTotal-count, constraintPct=round(withConstraints/substantialTotal*100); trigger substantialTotal >= 30 and count/substantialTotal > 0.92 (1 - 0.08). Improve: add explicit constraints ("do not use…", "only async/await", "limit to 50 lines", "avoid dependencies"). Note `patterns.constraintKeywords` exists but match regex omits "should not" and includes "at least"; helper hasConstraint adds `dont`/`mustn't`/`shouldn't`.
- **low-markdown-ratio — Low Markdown Output Ratio** (prompt-quality, medium, sessions): scan sessions match true; `mdRatioByWorkspace(allSessions, 100, ["markdown","md"])` reduce `md`; emitCount=lowCount, emitTotal=totalWorkspaces, overallPct=round(overallRatio*100), totalCodeLoc, totalMdLoc, workspaces=md.workspaces; trigger lowCount >= 1; dynamic severity high when overallRatio < 0.02. Improve: adopt spec-driven development; start with "Write a brief spec for..." / "Draft an implementation plan for...". Patterns/fileTypes declared (`documentation`, `docFileExtensions`) but not read by detect expression (hardcoded docLangs).
- **mcp-tool-bloat — Tool / MCP Bloat** (tool-mastery, medium, sessions): match `flatUnique(reqs, "toolsUsed") > 40`; count >= 3. Improve: trim active toolset, disable rarely used MCP servers, scope per workspace, aim under 40 tools/session.
- **mega-sessions — Mega Sessions** (session-hygiene, high, sessions): match requestCount >= 50; count > 0. Improve: start new sessions periodically; break large tasks into focused 15–25 message conversations.
- **model-overreliance — Model Overreliance** (tool-mastery, medium, requests): match true; models=modelStats(allReqs); emitCount=models.topCount, emitTotal=models.total, topModel=models.topModel; trigger topShare > 0.8 and modelCount < 3 and total > 10. Improve: use lighter models (gpt-4.1-mini, gemini-flash) for simple tasks.
- **no-custom-instructions — No Custom Instructions** (tool-mastery, medium, requests, IDE): match startsWith(harness,"Local Agent") and customInstructions.length == 0; instrReportedReqs=countWhere(all,harness matches "^Local Agent"), withInstructions=instrReportedReqs-count, usageRate=withInstructions/instrReportedReqs, usagePct=round(rate*100), emitTotal=instrReportedReqs; trigger usageRate < 0.05 and instrReportedReqs > 20. Improve: create `.github/copilot-instructions.md` or `.instructions.md` with project conventions/stack/style.
- **no-devcontainer — Unsandboxed Terminal Execution** (code-review, medium, both, IDE): scan sessions match true; dc=devcontainerStats(allSessions, allReqs); emitCount=dc.terminalReqs, emitTotal=dc.vscodeReqs; trigger terminalReqs >= 20 and terminalRate >= 0.2. Improve: add `.devcontainer/devcontainer.json` or use Codespace to sandbox agent-driven terminal commands.
- **no-file-context — Missing File Context** (prompt-quality, medium, requests, IDE): match referencedFiles.length == 0 AND editedFiles.length == 0; ratio > 0.7 and count > 10. Improve: use #file or open editors for context.
- **no-language-exploration — No Language Exploration** (code-review, low, requests): match timestamp > 0; lang=langExplorationWeeks(allReqs); emitCount=lang.weeksSinceNew, emitTotal=lang.totalWeeks, totalLanguages=lang.totalLangs; trigger lang.recentNew == 0 and totalWeeks >= 4; dynamic severity high when weeksSinceNew > 12 (upgrades static low to high). Improve: ask AI to build something small in a new language (e.g., Go/Rust/Elixir HTTP server).
- **low-markdown-ratio** covered above.
- **no-plan-mode — Never Uses Plan Mode** (tool-mastery, medium, requests): match harness in `^(Local Agent|GitHub Copilot (CLI|App)$|OpenCode$)` and agentMode not ask/edit/chat/plan/empty; reduce planLoggedReqs=countWhere(all,harness matches same), agentRatio=count/planLoggedReqs, planUsage=someWhere(all,slashCommand=="plan") OR someWhere(all,agentMode matches "(?i)^plan$"), agenticReqs=count, emitTotal=planLoggedReqs; trigger planUsage == 0 and planLoggedReqs >= 30 and agentRatio >= 0.3. Improve: use plan mode or /plan before complex tasks to scope work and reduce iterations.
- **no-skills — No Skills Usage** (tool-mastery, low, requests, IDE): match skillsUsed.length == 0; trigger count == total AND total > 50 (never fires with any skill-used request in scope). Improve: explore available skills for frameworks/cloud/workflows.
- **no-slash-commands — No Slash Commands** (tool-mastery, low, requests, IDE): match slashCommand == ""; usageRate=(total-count)/total, withSlash=total-count; trigger usageRate < 0.02 AND total > 20. Improve: try /fix, /explain, /tests, /doc.
- **no-spec-driven-development — No Spec-Driven Development** (prompt-quality, medium, sessions): match requestCount >= 3 and NOT (first(requests).referencedFiles anyMatch patterns.specFileExts OR first message matches specKeywords OR bulletList with lineCount >=3 OR numberedList with lineCount >=3 OR headings OR slashCommand == "plan" OR contains(str(first(requests).agentMode),"plan")); reduce specSessionTotal=countWhere(all,requestCount>=3), specRate=(specSessionTotal-count)/specSessionTotal, specDrivenCount=specSessionTotal-count, totalSessions=specSessionTotal, specPct=round(specRate*100); trigger specSessionTotal >= 5 and specRate < 0.2. Improve: start sessions with brief spec incl. what building, acceptance criteria, constraints. Note `planRate` unused; How-to text mentions planning classification but detect only counts spec-driven.
- **no-spec-structure — Unstructured Task Starts** (prompt-quality, medium, sessions): match requestCount >= 3 AND someWhere(requests,"agentMode","agent") AND NOT (first message bullets/numbered/headings/spec keywords/lineCount>=4); reduce agentSessionTotal=countWhere(all,requestCount>=3), agentSessions=agentSessionTotal; trigger agentSessionTotal >= 5 and count/agentSessionTotal > 0.85 (1 - 0.15). Improve: start agentic sessions with structured specs (bullets, numbered requirements, acceptance criteria).
- **premium-for-lookup-questions — Premium Model for Lookup Questions** (tool-mastery, medium, requests): match modelTier(modelId) >= 1, 0 < messageLength < 120, aiCode empty, toolsUsed empty, message matches lookup-question start regex; ratio > 0.1 and count > 10. Improve: default to auto; reserve premium for planning/debugging/multi-step refactors; add "use cheapest model that can answer" instruction for short prompts.
- **premium-waste — Premium Model Waste** (tool-mastery, medium, requests): match modelTier(modelId) >= 1 AND messageLength < 50 AND messageLength > 0 AND aiCode.length == 0; count > 10. Improve: use lighter models for quick questions/simple tasks; reserve premium for complex code generation.
- **profanity — Hostile Language** (prompt-quality, medium, requests): match messageLength > 0 AND hasProfanity(messageText); count >= 1. Improve: take a break, start fresh session, rephrase from scratch or change approach.
- **reasoning-effort-overuse — Reasoning Effort Overuse** (tool-mastery, medium, requests): match reasoningEffort == "high" OR "max"; stats=reasoningEffortStats(allReqs,"high"); emitCount=stats.premiumCount, emitTotal=stats.totalKnown, premiumCount/totalKnown; trigger totalKnown > 20 and ratio > 0.5. Improve: default medium effort, escalate only for complex algorithms/ambiguous specs/multi-step planning.
- **repeated-prompts — Repeated Prompts** (prompt-quality, medium, requests): match messageLength > 0; dupes=duplicateGroups(matched, 10, thresholds.minDuplicates=3); emitCount=totalDupes, emitTotal=total, distinctCount; trigger totalDupes >= 3; dynamic severity high if totalDupes > 20. Improve: rephrase or add context instead of retrying identical prompt.
- **runaway-agent-loops — Runaway Agent Loops** (session-hygiene, high, requests): match toolsUsed.length >= 15 AND (agentMode=="agent" OR agentName!=""); reduce totalTools=flatCount(matched,"toolsUsed"), avgTools=round(totalTools/count); count >= 3. Improve: break tasks into smaller focused requests; cancel and rephrase with clearer constraints if looping.
- **session-drift — Session Drift** (session-hygiene, medium, sessions): match requestCount >= 5 AND workTypeCount(requests) >= 4; count > 3. Improve: start new session when switching task types (bug fix→feature, docs→testing).
- **slow-responses — Slow Responses** (session-hygiene, low, requests): match totalElapsed > 30000 AND totalElapsed > 0; reduce avgSec=round(avgField(matched,"totalElapsed")/1000); count > 5. Improve: break complex tasks into smaller requests; use lighter models for simple questions.
- **speed-accept — Speed Accept (No Review)** (code-review, high, sessions): match requestCount >= 2; pairs=adjacentPairCount(allSessions, 20, 15000); emitCount=pairs.count, emitTotal=count (matched sessions), avgLoc/avgGap/maxGapSec/minAiLoc; trigger pairs.count >= 5. Improve: take time to read AI code for correctness, security, edge cases; quick glance is not review.
- **tunnel-vision — Single-Workspace Tunnel Vision** (code-review, low, sessions): match true; top=groupTopBySum(allSessions,"workspaceName","requestCount"); reqTotal=sumField(allSessions,"requestCount"); emitCount=top.sum, emitTotal=reqTotal, topWorkspace=top.key; trigger top.share > 0.95 and top.sum >= 50 and top.count >= 3. Improve: use Copilot across other workspaces (docs, testing, DevOps, exploratory coding).
- **verbose-output — Verbose Model Output** (prompt-quality, medium, requests): match completionTokens > 5000 AND 0 < messageLength < 200; ratio > 0.1 and count > 10. Improve: specify concise answer/one-line summary/no commentary/max bullets; add output constraints to custom instructions.
- **verbose-prompt-no-compression — Verbose Prompts Without Compression** (prompt-quality, low, requests): match messageLength >= 800 AND message matches at least two filler words (regex `\b(filler)\b.*\b(filler)\b`) AND hasSkillByPattern(allReqs, "(?i)cavecrew|caveman|compress") == 0; ratio > 0.2 and count > 15. Improve: be terse/structured, drop pleasantries and filler, use bullets; consider compression skill (caveman/cavecrew).
- **vibe-coding — Vibe Coding** (code-review, high, sessions): match `flatSumField(requests,"aiCode","loc") >= 100 AND requestCount <= 5`, and NOT first message structured (bullet/numbered/heading/keywords/lineCount >=4); count >= 3. Improve: slow down, write specs before coding, review generated code line by line, understand before moving on.
- **weekend-overwork — Weekend Overwork** (session-hygiene, low, requests): match humanTurn == true AND timestamp > 0 AND dayOfWeek in {0,6}; reduce typedReqs=countWhere(all,humanTurn=="==",true), weekendReqs=count, weekdayReqs=typedReqs-count, emitTotal=typedReqs; trigger ratio > 0.25 and count > 20. Improve: maintain boundaries between work/personal time; sustained overwork leads to burnout and lower productivity.
- **yolo-mode — YOLO Mode** (code-review, high, requests, IDE): match toolConfirmations.length > 0; yolo=yoloStats(matched); emitCount=yolo.autoApproved, emitTotal=yolo.totalConfirmations; trigger yolo.ratio > 0.9 and yolo.totalConfirmations >= 15. Improve: disable blanket auto-approve; review file edits, terminal commands, web searches individually; session-scoped approval only for trusted low-risk tools.

Built-in rule `# Tests` blocks: 11 rules ship blocks (agent-mode-for-asks, cache-hit-starvation, context-engineering-gaps, frustration-signals, late-night-coding, lazy-prompting, no-custom-instructions, no-plan-mode, no-spec-driven-development, verbose-output, weekend-overwork — `rule-inline-tests.test.ts` asserts 9 of them via `arrayContaining` and dynamically runs every block; remaining 34 rules lack `# Tests` and `runRuleTests` for them returns `"No test cases found in rule"` unless a `# Test Cases` section is present).

---

## 10. Built-In Metrics Catalog (10 `.metric.md` Files)

Source: `src/core/metrics/*.metric.md`. All have `version: 1`; frontmatter `scope` values are `requests` except `mega-sessions` (`sessions`). These are loaded by `loadMetricsFromDir` and surfaced in Playground `getMetricList` and `getRegistryCatalog`.

| ID | Name | Scope | Frontmatter tags | # Filter | # Metric (aggregation) | # Examples template |
|---|---|---|---|---|---|---|
| `agentic-no-tools` | Agentic Without Tools | requests | `[tool, agent]` | `agentMode == "agent" AND toolsUsed.length == 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{agentMode}}, {{modelId}})` |
| `canceled-requests` | Canceled Requests | requests | `[session, cancel]` | `isCanceled == true` | `ratio` | `"{{messageText \| truncate:80}}" ({{modelId}})` |
| `capslock-messages` | All-Caps Messages | requests | `[prompt, frustration]` | `matches(messageText, "/^[A-Z\\s!?.,]{20,}/")` | `count` | `"{{messageText \| truncate:80}}"` |
| `late-night-requests` | Late Night Requests | requests | `[wellbeing, time]` | `hour(timestamp) >= 22 OR hour(timestamp) < 6` | `ratio` | `{{messageText \| truncate:60}} at {{hour(timestamp)}}:00` |
| `mega-sessions` | Mega Sessions | sessions | `[session, size]` | `requestCount > 40` | `count` | `{{workspaceName}} ({{requestCount}} requests)` |
| `no-custom-instructions` | No Custom Instructions | requests | `[tool, instructions]` | `customInstructions.length == 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{agentMode}})` |
| `no-file-refs` | No File References | requests | `[context, files]` | `referencedFiles.length == 0 AND editedFiles.length == 0` | `ratio` | `"{{messageText \| truncate:80}}"` |
| `short-messages` | Short Messages | requests | `[prompt, quality, length]` | `messageLength < 30 AND messageLength > 0` | `ratio` | `"{{messageText \| truncate:80}}" ({{messageLength}} chars)` |
| `slow-responses` | Slow Responses | requests | `[performance, latency]` | `totalElapsed > 30000` | `count` | `"{{messageText \| truncate:60}}" took {{totalElapsed}}ms ({{modelId}})` |
| `weekend-requests` | Weekend Requests | requests | `[wellbeing, time]` | `dayOfWeek(timestamp) == 0 OR dayOfWeek(timestamp) == 6` | `ratio` | `{{messageText \| truncate:60}} ({{dayOfWeek(timestamp)}})` |

Notes:
- The 10 `.metric.md` files are distinct from `METRIC_PRIMITIVES` (also 10 entries, different IDs/semantics; see §5.3). E.g., `short-messages` vs `avg_message_length`; `slow-responses` uses count vs primitive `avg_response_time` uses avg.
- Docs (`AUTHORING_RULES.md`) state "Once defined, a metric is automatically available in the Rule Playground metric list and can be referenced from any rule's detection logic" and "reference as metrics.weekendRequests". **Code does not implement a `metrics.*` namespace or metric evaluation inside the rule pipeline**: `parseRuleExtensions` reads a frontmatter `metric` into `metricRef`, but `parsePipeline`/`executePipeline` never read `metricRef`, `getAllMetrics` is not consulted by detectors, and `calibrateRule` only checks `metricRef` truthiness while passing `ext.filterExpr || ''`. Metrics are currently browsable/insertable in Playground via their filter expression and evaluable through metric-engine functions/tests only.
- Built-in rule files do not use a `metric:` frontmatter key (grep found none).

---

## 11. Versioning, Compatibility Notes, and Constants

### 11.1 Versions and Compatibility

- Rule `version` defaults to `1` (`fm.version || 1`); loaded but not enforced/validated. Metric `version` defaults to `1` (`numericValue(fm.version) || 1`). Current built-ins use version 1 or 2; no migration mechanism exists.
- Rule id is the frontmatter `id`, not the filename; loader registers by filename but parseRule uses frontmatter id. Docs state "Stable identifier, must match the filename" — not enforced by code. Duplicate ids across files within a layer: later registration overwrites earlier in source map; across layers higher precedence wins.
- Frontmatter is a **subset** of YAML: no anchors/aliases, no multi-line scalars other than `|`-style blocks treated as nested key-value maps (not literal text), whole-line `#` comments only, numbers only when `String(parseFloat(v)) === v` (e.g. `0.40` becomes string and is dropped from thresholds), quoted escapes limited as in §2.1. Inline lists split on commas outside quotes. Single quote escaping is doubled `''`. Backslashes in double quotes only escape `\` and `"`.
- Regex behavior depends on safe-regex guard: patterns >1000 chars, nested quantifiers, nullable repeated bodies, overlapping alternation, invalid regex/flags are rejected (return false, no match) with a logged warning. Rejected regex never throws during matching. Input text truncated to 100,000 chars; `.length` etc. unaffected.
- DSL errors: parse errors in `match:` make a rule "not evaluated" (`RuleFailure`), while parse errors in `reduce` return null silently and parse errors in `check:` fall back to `count > 0`; expression eval errors inside row filters return false; unknown functions/pipes in unreached branches may not throw; unknown function in top-level expression throws InterpreterError (caught by wrappers where applicable).
- CRLF: parsers/editors normalize behavior to match LF; `patchThresholds` preserves CRLF; `serializeRule` emits LF; `cleanRuleMarkdown` normalizes CRLF→LF; inline tests convert string timestamps with local `Date`.
- Rule/metric load caps: `MAX_FILES_PER_DIR = 200` per directory. Rejected/pending files are not parsed.
- Trust storage version key: `aiEngineerCoach.ruleTrust.v1`; legacy raw-path approval keys are still read; Windows canonical keys lowercase path. Changing approval hash invalidates approval on any edit.
- Existing tests assert cross-cutting behavior: parser roundtrip for all 45 built-ins, inline test blocks pass and fail under mutated check, harness gating (`no-plan-mode`, `no-custom-instructions`, `context-engineering-gaps`), cache-hit-starvation null-vs-zero cache semantics, rule threshold patch preservation, rule isolation with broken personal rules, and Data Explorer/Playground harness/humanTurn RPC behavior.

### 11.2 Constants and Limits

| Constant | Value | Where / meaning |
|---|---|---|
| Rule count | 45 built-in rule files | `src/core/rules/` (expr: 16 prompt-quality, 9 session-hygiene, 8 code-review, 12 tool-mastery, 0 context-management) |
| Metric count | 10 built-in `.metric.md` files | `src/core/metrics/` |
| IDE-context rules | 10 (`requiresIdeContext: true`) | listed in §9 |
| `MAX_FILES_PER_DIR` | 200 | loader cap per layer directory (rules and metrics) |
| `RULES_DIR_NAME` | `.ai-engineer-coach/rules` | personal/project |
| Metrics dirs | `~/.ai-engineer-coach/metrics`, `<workspace>/.ai-engineer-coach/metrics`, `dist/metrics` / `src/core/metrics` | loader |
| Trust storage key | `aiEngineerCoach.ruleTrust.v1` | globalState |
| `SEVERITY_PENALTIES` | high 12, medium 7, low 3 | scoring |
| Group score status thresholds | ≥70 good, ≥40 needs-improvement, else critical | `scoreToStatus` |
| Group score fallback detector count | 8 when `groupDetectorCount[group]` is 0 | `maxDetectors = count \|\| 8`; `maxPenalty = maxDetectors * 12` |
| `MAX_PARSE_DEPTH` | 64 | parser recursion guard |
| `MAX_EVAL_STEPS` | 5,000,000 | interpreter eval budget per top-level evaluate |
| `MAX_EVAL_DEPTH` | 500 | interpreter recursion depth |
| `MAX_PATTERN_LEN` | 1000 | safe-regex max pattern length |
| `MAX_TEST_INPUT_LEN` | 100,000 | safe-regex input truncation |
| Regex cache | 256 entries FIFO | safe-regex cache |
| `RULE_TEST_ROWS` | 100 | inline test repetitions (each own session) |
| Inline test defaults | harness `Local Agent`; timestamp `new Date(2026, 0, 14, 12)` (local noon Wed); workspaceId/workspaceName `test`; sessionId/requestId `test-<copy>` | `rule-inline-tests.ts` |
| `MAX_DETAILS` | 200 | occurrence details cap per AntiPattern |
| Weekly hist limit | 12 weeks | `buildWeeklyHist` |
| `RULE_GENERATION_ATTEMPTS` | 2 | generateRule retry count (plus final accepting call after retries) |
| LLM budget | `COPILOT_REQUEST_BUDGET_MS = 120_000` ms | panel-llm/`generateRule` shared deadline; Playground `compileNlRule` not wrapped in this budget |
| Webview RPC timeouts | 120,000 ms default; 300,000 ms for LLM methods (`generateRule`, `explainOccurrence`, `generateSkillContent`) | `shared.ts`; `compileNlRule` is not in LLM_METHODS so uses 120s |
| Copilot model selector | `{ vendor: 'copilot', id: 'auto' }` | `copilot-model.ts` |
| `FF_TOKEN_REPORTING_ENABLED` | `false` | hides Burndown nav/item and token RPCs return disabled error |
| `FIELD_SCHEMA` count | 40 (29 request, 10 session, 1 both) | schema |
| `FUNCTION_CATALOG` count | 39 | schema; `CALL_DISPATCH` has 89 |
| `METRIC_PRIMITIVES` count | 10 | schema |
| `PARSER_FIELDS` count | 28 (4 core, 19 enrichment, 5 auto-computed) | coverage |
| Expression string `messageLength` thresholds examples | minChars 30, maxRatio 0.3, minSample 10 (lazy-prompting) | reference built-in |
| `MODEL_MULTIPLIERS` vs interpreter `MODEL_TIERS` | Differ intentionally/duplicated: e.g. gpt-4.1 0 vs 1; o1 1 vs 2; auto 1 (constants only) | `constants.ts` vs `interpreter.ts`; `modelTier()` uses interpreter table |

### 11.3 Known Docs/Code Discrepancies to Resolve in a Reimplementation

1. **Five vs four scored groups:** docs describe five practice categories scored 0–100 (including Context Management); code scores only four groups and has zero built-in `context-management` rules (Context Management items mentioned in docs are native analysis checks elsewhere).
2. **Metric references:** docs/AUTHORING_RULES claim `metrics.<camelCase>` references in rules; code has no metric namespace or metric resolution in the pipeline; `metric:` frontmatter is only parsed as a string in `parseRuleExtensions` and not used by evaluation.
3. **DSL cheatsheet inaccuracies:** `cancelled` field (actual `isCanceled`); session fields `startTime`/`endTime` not in `FIELD_SCHEMA`; function descriptions omit many interpreter functions.
4. **Rule Playground docs vs page:** "Evaluate" vs **Run**; "results stream" vs single response; "metric primitives" vs loaded metrics; DSL Reference modal claimed accessible from Playground but is only in Anti-Patterns; Playground page is not linked in shipped sidebar.
5. **Data Explorer docs vs page:** docs describe two side-by-side field columns with distribution summaries on each row; actual page is a single field sidebar + detail pane with distributions on click; no ad-hoc expression filter despite source comment/feature index; not linked in shipped sidebar.
6. **NL compiler vs runtime:** `compileNlRule` (Playground) prompts for `# Filter`/`# Trigger` and emits markdown without a detect block, which never triggers in the pipeline; `generateRule` (Editor) prompts for `# Detection Logic`/detect and validates/retries. If recreating a single coherent flow, align the Playground generator with the detect-block format.
7. **`match:` ambiguity:** legacy parser treats `match:` in detect as regex-match condition; pipeline treats it as full DSL expression. Runtime uses the latter.
8. **`aggregate:` directive:** parsed (`ratio` or `count`) but `executePipeline` does not change computation based on it; count/total/ratio always computed from matched rows unless emit fields override.
9. **`reduce:` directive:** explicitly ignored (`key !== 'reduce'` guard); arbitrary non-reserved keys are reduce expressions.
10. **Low Constraint Usage / Low Markdown Ratio / No Spec-Driven Development** declare thresholds/patterns/fileTypes that are unused or partially duplicated inline in detect expressions (`highSeverityRate`, `planRate`, `patterns.constraintKeywords`, `fileTypes.documentation`, `docFileExtensions`).
11. **Inline test `humanTurn` precedence:** a line setting `nonHumanKind` makes `humanTurn` false even if the line also sets `humanTurn: true` (test confirms).
12. **`context-engineering-gaps` group:** parser accepts `context-management` and prompt lists it, but all built-ins use `prompt-quality`/`session-hygiene`/`code-review`/`tool-mastery`.
13. **Harness naming:** docs call external harnesses "Claude", "Codex", "OpenCode" in supported tools but progress names constant uses "Claude Code"/"Codex CLI"; session harness values are `Claude`, `Codex`, `OpenCode`, `Xcode`, `GitHub Copilot CLI`, `GitHub Copilot App`, and four `Local Agent*` variants.
14. **`instruction-bloat` requiresIdeContext:** `instruction-bloat` is marked `requiresIdeContext: true` and its rule match has no explicit harness filter, relying on session customInstructionsBytes availability; skipped under non-IDE harness filters.
15. **`cache-hit-starvation` example line** in frontmatter is unused (detect block supplies its own examples line with comma variant); not a functional issue but note conflicting example templates in file.
