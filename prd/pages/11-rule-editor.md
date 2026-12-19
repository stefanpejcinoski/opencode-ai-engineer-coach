# 11. Rule Editor

> **Section:** Improve — rendered as the **Rules** tab of the Anti-Patterns page (no standalone sidebar entry)
> **Route key:** No dedicated route. Reached by clicking the `Rules` tab on route `anti-patterns`. The router keys `rule-editor` (and the page's own `anti-patterns` key) also render the same page (`src/webview/app.ts` cases `anti-patterns` and `rule-editor` both call `renderAntiPatterns`); the legacy standalone file `page-rule-editor.ts` is unreferenced.
> **Source files:** `src/webview/page-antipatterns.ts` (markup/wiring), `src/webview/page-antipatterns-editor.ts` (editor modal logic), `src/webview/rule-form-markdown.ts` (form ↔ markdown sync; note: the task-referenced `page-antipatterns-editor-form.ts` does **not** exist in the repo — its tests `page-antipatterns-editor-form.test.ts` exercise `rule-form-markdown.ts`), `src/webview/page-antipatterns-heatmap.ts`, `src/webview/page-dsl-reference.ts`, `src/webview/page-rule-editor.ts` (legacy, unused), `src/webview/occurrence-explain.ts`, `src/webview/panel-rpc.ts`, `src/webview/panel-llm.ts`, `src/webview/shared.ts`, `src/webview/capabilities.ts`, `src/core/rule-engine.ts`, `src/core/rule-engine-facade.ts`, `src/core/rule-loader.ts`, `src/core/rule-trust.ts`, `src/core/rule-parser.ts`, `src/core/rule-pipeline.ts`, `src/core/rule-thresholds.ts`, `src/core/rule-summary.ts`, `src/core/rule-rows.ts`, `src/core/rule-inline-tests.ts`, `src/core/rule-compiler.ts`, `src/core/metric-engine.ts`, `src/core/detector-registry.ts`, `src/core/detectors/scoring.ts`, `src/core/types/rule-types.ts`, `src/extension.ts`, `src/core/rules/*.md`, `docs/content/improve/rule-editor.md`, `docs/AUTHORING_RULES.md`, `README.md`, `AGENTS.md`
> **Host availability:** Rules browsing, detail preview, threshold inputs, editor form/source, live testing, coverage heatmap, Help, and DSL Reference work without a language model in VS Code and (per README) in the canvas host. **AI Generate** is not marked `llm-only`: in VS Code without Copilot (or in canvas) the host falls back to a starter template and still reports success. **Why?** explanation buttons are the only `.llm-only` controls on this surface (hidden when LLM unavailable). Persisting rules writes to local disk through the VS Code extension host; canvas-host rule saving behavior is [TBC] (no canvas-specific guard exists in this page's code).

## Overview

The Rule Editor is a merged Rules tab inside the Anti-Patterns page that turns anti-pattern detection into an editable system. Every rule is a markdown file with YAML frontmatter and a `Detection Logic` block in a small pipeline DSL, stored in one of three layers (built-in, personal, project). The tab lists all rules grouped by practice category with a live preview of current trigger status, opens a rule detail view with preview stats and threshold tuning, and provides a full modal editor (Form + Source tabs, AI generation, live Test Rule with threshold sliders). It also exposes a Rule Coverage heatmap (rules × workspaces), a DSL Reference modal, a Rule Layers help modal, and the local-rule trust/pending approval UI.

This document covers: Rules tab list, rule detail view, edit modal, live testing, AI Generate, coverage heatmap, trust flow, DSL Reference modal (summarized; full DSL catalog belongs to the Rule Playground page), and error/empty states. The Anti-Patterns tab, scoring, and findings are documented in [10. Anti-Patterns](./10-anti-patterns.md).

## Layout and Regions

```
ANTI-PATTERNS PAGE
[Anti-Patterns (N)] [Rules (M)] ← switch to Rules tab (#tab-rules)

┌─ TAB: Rules ───────────────────────────────────────────────────────────────┐
│ ┌── header (#ap-rules-header) ─────────────────────────────────────────┐   │
│ │ [Total 45] [Triggered 6]                                             │   │
│ │                    [DSL Reference] [Coverage] [? Help] [+ New Rule]  │   │
│ └──────────────────────────────────────────────────────────────────────┘   │
│ ┌── search bar (#rule-search-bar) ─────────────────────────────────────┐   │
│ │ [Search rules by name, group, or tag...          ] [ ] Local only   │   │
│ └──────────────────────────────────────────────────────────────────────┘   │
│ ┌── pending banner (#rule-pending-banner, only if pending>0) ──────────┐   │
│ │ 2 local rule files blocked pending approval. ...  [Review & Approve] │   │
│ │ • [personal/rule] /path/a.md   • [project/metric] /path/b.metric.md │   │
│ └──────────────────────────────────────────────────────────────────────┘   │
│ #rule-list:                                                                 │
│  ● Prompt Quality   16 rules   3 triggered                                  │
│  ┌ rule card ───────────┐ ┌ rule card ───────────┐ ...                      │
│  │ Name [~ Medium][Built-in] │ │ ...              │                         │
│  │ Description (2 lines)    │ │                  │                         │
│  │ 4 flagged  40 total 10%  [mini histogram]     │                         │
│  └──────────────────────────┘ └──────────────────┘                         │
│  ● Session Hygiene ...  ● Code Review ...  ● Tool Mastery ...              │
│  ● Context Management (only if rules exist)                                 │
│                                                                             │
│ #rule-detail-panel (shown instead of header/search/list):                   │
│ ┌──────────────────────────────────────────────────────────────────────┐   │
│ │ [← Back]                                        [Edit Source]        │   │
│ │ Rule Name  [~ Medium] [Personal]                                     │   │
│ │ Description sentence                                                 │   │
│ │ ID: code   Scope: code   Version: 1   File: /path/rule.md            │   │
│ │ ┌ Current Data Preview ───────────────────────────────────────────┐  │   │
│ │ │ [Flagged 4][Total 40][Rate 10%][Status TRIGGERED]               │  │   │
│ │ │ preview description / Not evaluated: <error>                    │  │   │
│ │ │ ▸ 3 example(s)                                                  │  │   │
│ │ └──────────────────────────────────────────────────────────────────┘  │   │
│ │ ┌ Thresholds ─────────────────────────────────────────────────────┐  │   │
│ │ │ Adjust these values ...   key [ 30 ]  key2 [ 0.3 ]              │  │   │
│ │ └──────────────────────────────────────────────────────────────────┘  │   │
│ │ ┌ When Triggered ─────────────────────────────────────────────────┐  │   │
│ │ │ <descriptionTemplate text>                                      │  │   │
│ │ └──────────────────────────────────────────────────────────────────┘  │   │
│ │ ┌ How to Improve ─────────────────────────────────────────────────┐  │   │
│ │ │ <suggestionTemplate text>                                       │  │   │
│ │ └──────────────────────────────────────────────────────────────────┘  │   │
│ │ ┌ Tags ───────────────────────────────────────────────────────────┐  │   │
│ │ │ [tag1] [tag2]                                                   │  │   │
│ │ └──────────────────────────────────────────────────────────────────┘  │   │
│ └──────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘

MODALS (overlay, display:flex when open; .rule-source-modal z-index 100)

#rule-editor-modal (Unified Rule Editor):
┌───────────────────────────────────────────────────────────────────────┐
│ Edit Rule / New Rule      [Form][Source]                            × │
├───────────────────────────────────────────────────────────────────────┤
│ AI Assist bar: [Describe the anti-pattern ... AI will fill the form] [Generate] [?] │
│ #rule-ai-status (loading / ok / error)                                │
├───────────────────────────────────────────────────────────────────────┤
│ Form tab (#rule-editor-form) or Source tab (#rule-editor-source)      │
│ (scrollable form fields / full-height raw markdown textarea)          │
├───────────────────────────────────────────────────────────────────────┤
│ #rule-test-results (hidden until Test Rule; sliders + result body)    │
├───────────────────────────────────────────────────────────────────────┤
│                                  [Cancel] [Test Rule] [Save Rule]     │
└───────────────────────────────────────────────────────────────────────┘

#rule-ai-prompt-modal: "AI System Prompt" + <pre> + ×
#rule-dsl-ref-modal:    "DSL Reference" + tabs Fields/Functions/Metrics/Parser Coverage + ×
#rule-coverage-modal:   "Rule Coverage Heatmap" + scrollable heatmap + ×
#rule-help-modal:        "Rule Layers" + 3 layer cards + creating-a-rule howto + ×
```

Region list:

| Region | ID / selector | Visibility |
|---|---|---|
| Rules header | `#ap-rules-header` | Hidden while rule detail is open |
| Rules stats | `.ap-rules-stats` | `Total` pill + `Triggered` pill (Triggered colored yellow when >0, green at 0) |
| Rules actions | `.ap-rules-actions` | DSL Reference, Coverage, ? Help, + New Rule |
| Search bar | `#rule-search-bar` | Hidden while rule detail is open |
| Search input | `#rule-search` | Placeholder "Search rules by name, group, or tag..." |
| Local-only chip | `#rule-filter-local` (checkbox label "Local only") | Title "Show only personal + project rules" |
| Pending banner | `#rule-pending-banner` | Only rendered when `pending.length > 0` |
| Rule list | `#rule-list` | Hidden while rule detail is open |
| Group section | `.rule-group-section[data-group]` | One per non-empty group, fixed order |
| Rule card | `.rule-card[data-rule-id]` | Grid of cards |
| Rule detail | `#rule-detail-panel` | Hidden by default; `style.display = ''` when open |
| Detail header | `.rule-detail-header` | `← Back`, `Edit Source` |
| Detail content | `#rule-detail-content` | Rebuilt per selected rule |
| Editor modal | `#rule-editor-modal` | Hidden; opened by `+ New Rule` or `Edit Source` |
| AI prompt modal | `#rule-ai-prompt-modal` | Hidden; opened by editor `?` |
| DSL Reference modal | `#rule-dsl-ref-modal` | Hidden; content lazy-loaded on first open |
| Coverage modal | `#rule-coverage-modal` | Hidden; content reloaded every open |
| Help modal | `#rule-help-modal` | Hidden; opened by `? Help` |

## Controls and Fields

### Rules toolbar

| Control | ID | Type | Default | Behavior |
|---|---|---|---|---|
| Total pill | — | Stat pill | `rules.length` | Label "Total" |
| Triggered pill | — | Stat pill | count of previews with `triggered === true` | Label "Triggered"; value colored `var(--yellow)` if >0 else `var(--green)` |
| DSL Reference | `#rule-dsl-ref-btn` | Button (secondary) | — | Title "DSL field, function & parser reference"; opens DSL Reference modal |
| Coverage | `#rule-coverage-btn` | Button (secondary) | — | Title "Rule x workspace coverage heatmap"; opens Coverage modal |
| ? Help | `#rule-help-btn` | Button (secondary) | — | Title "How rule layers work"; opens Rule Layers modal |
| + New Rule | `#rule-new-btn` | Button (primary) | — | Title "Create a new custom rule"; opens editor in create mode (`openRuleEditor(container, null)`) |
| Search | `#rule-search` | Text input | `""` | Filters cards live on `input` |
| Local only | `#rule-filter-local` | Checkbox | Unchecked | Filters to `source === 'personal' || source === 'project'` on `change` |
| Review & Approve | `#rule-review-pending-btn` | Button (primary, inside pending banner) | — | Calls RPC `reviewLocalRules`; no local re-render (command reloads dashboard) |

### Pending banner

- Shown only when `ruleData.pending` is non-empty.
- Text: `**N** local rule file(s) blocked pending approval. These files are present on disk but haven't been approved to run.`
- List: first 5 entries formatted `<code>[layer/kind]</code> filePath`; if more than 5, a muted line `+N more`.
- `layer` ∈ `personal | project`; `kind` ∈ `rule | metric`.

### Rule list grouping and cards

- Group order: `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`, `context-management`. Empty groups are omitted.
- Group header: colored dot, group display name, `N rules`, and if any card preview is triggered, `N triggered` in yellow.
- Card markup: `data-rule-id`, `data-tags` (comma-joined tags), `data-name` (lowercased name), `data-source`.
- Status class / left border: `rule-card-triggered` (yellow border) when preview triggered; `rule-card-failed` (red border) when preview has `evaluationError`; otherwise `rule-card-clean` (green border).
- Card content: name, severity badge, source badge, description (2-line clamp), then either:
  - Error state: `Not evaluated: <evaluationError>` (red, title = error, 2-line clamp), no stats/histogram; or
  - Stats: `flagged` (`occurrences`, yellow if triggered else green), `total`, `rate` (`pct%`), plus weekly trend mini-histogram when `dateHistograms[rule.id]` exists and there is no error (title "Weekly trend"; bars colored yellow if triggered else group color; bar tooltip `label: count`; zero bars dimmed).
- Per-rule histogram data (host): last 8 ISO weeks that contain requests, only if ≥2 weeks exist; each week's bucket count for the rule via `runEmitters` (emission count, not trigger state).
- Descriptions come from `ruleSummary(rule)`: the rule's `# Description`; if empty or containing a `{{...}}` placeholder, shows `Detects <lowercased name> patterns.` so template placeholders never appear in lists/details.

### Rule detail view

| Element | Format | Notes |
|---|---|---|
| Back | `#rule-back-btn`, text `← Back` | Restores list, search bar, header; hides detail |
| Edit Source | `#rule-edit-source-btn` | Opens editor modal for the shown rule |
| Title row | `h2` rule name + severity badge + source badge | Group is not displayed in the merged detail view (legacy had group pill) |
| Description | `rule.description` (summary text) | — |
| Meta | `ID: <code>id</code>`, `Scope: <code>scope</code>`, `Version: <n>`, optional `File: <code>sourceFilePath</code>` | File shown only when `sourceFilePath` non-empty |
| Current Data Preview stats | If preview has `evaluationError`: pills `Total` and `Status` = "NOT EVALUATED" (red). Otherwise: `Flagged` (occurrences, yellow/green), `Total`, `Rate` (`pct%`), `Status` = "TRIGGERED" (yellow) or "CLEAN" (green) | Missing preview defaults to Flagged 0 / Total 0 / Rate 0% / Status CLEAN |
| Preview description | `preview.previewDescription` (`Not evaluated: <error>` on failure, trigger description when triggered, else `Not triggered with current data.`) | — |
| Preview examples | `<details>` summary "N example(s)" with list | Only when `previewExamples.length > 0` |
| Thresholds section | Heading "Thresholds", hint "Adjust these values to tune when this rule triggers.", rows of label + number input (`step="any"`, `data-rule`, `data-key`) | Shown only when `rule.thresholds` has entries |
| When Triggered section | Monospace block with `descriptionTemplate` | Raw template text, not filled |
| How to Improve section | Monospace block with `suggestionTemplate` | Raw template text |
| Tags section | Tag chips (`.rule-tag`) | Only when tags non-empty |

Threshold input behavior: on `change`, parses `parseFloat(value)`; ignores empty key or NaN; calls `updateRuleThreshold({ruleId, key, value})`, then `getRulePreview({ruleId, ...currentFilter})`; if the detail's abort signal fired meanwhile (another rule shown) it ignores the preview; otherwise re-renders both `.rule-preview-stats` and `.rule-preview-details` (description + examples) so a rule that breaks shows its error and a fixed one clears it. All errors are silently ignored.

**Persistence caveat:** `updateRuleThreshold` in the host calls `updateRuleThresholds(ruleId, {[key]: value})`, which patches the rule's raw markdown **in memory only** via `setUserRule` (an in-memory override that takes highest precedence). It does not write the file to disk; a reload loses the change unless the rule is saved through the editor. `patchThresholds` modifies only the last `thresholds:` block, only values written as numbers, and leaves formatting/CRLF/tests intact; editing a built-in threshold creates an in-memory override whose source becomes `personal` (`setUserRule` flips `built-in` → `personal`).

### Editor modal — header, tabs, AI bar, footer

| Control | ID | Type | Default / Values | Behavior |
|---|---|---|---|---|
| Title | `#rule-editor-modal-title` | `h3` | "Edit Rule" when editing, "New Rule" when creating | Set by `openRuleEditor` |
| Form tab | `.rule-editor-tab[data-editor-tab="form"]` | Button | Active on open | Switching to Form syncs from raw source if non-empty, shows form panel |
| Source tab | `.rule-editor-tab[data-editor-tab="source"]` | Button | Inactive | Switching to Source syncs form → markdown into raw textarea, shows source panel |
| Close | `#rule-editor-close` | Button `×` | — | Closes modal (same as Cancel); no unsaved-changes warning |
| AI description input | `#rule-ai-input` | Text input | Cleared on open | Placeholder "Describe the anti-pattern to detect... AI will fill the form"; Enter triggers Generate (prevents default) |
| Generate | `#rule-ai-generate` | Button (purple `.rule-btn-ai`) | "Generate" | Disabled during request with label "Generating..." |
| AI prompt viewer `?` | `#rule-ai-prompt-info` | Button (secondary) | — | Title "View the prompt sent to AI"; opens `#rule-ai-prompt-modal` |
| AI status | `#rule-ai-status` | Div | Hidden | Classes: `rule-ai-status-loading` / `-ok` / `-error` |
| Cancel | `#rule-editor-cancel` | Button (secondary) | — | Closes modal, discards draft |
| Test Rule | `#rule-editor-test` | Button `.rule-btn-test` | "Test Rule" | Disabled until existing rule's source loads; disabled with "Testing..." while running |
| Save Rule | `#rule-editor-save` | Button (primary) | "Save Rule" | Disabled until existing rule's source loads |
| Raw markdown | `#rule-editor-raw` | Textarea `.rule-source-editor.rule-source-full` | Empty | `spellcheck=false`; min-height 500px |

`openRuleEditor(container, existingRuleId, markdown?)` resets all fields (`rf-id`, `rf-name`, `rf-tags`, `rf-description`, `rf-when-triggered`, `rf-how-to-improve`, `rf-examples`, `rf-thresholds`, `rf-detect`, `rule-editor-raw`), sets selects to `prompt-quality`, `medium`, `requests`, sets Version to `1`, clears AI input, hides AI status and test results, resets Test button text, re-enables Generate, clears read-only locks, sets `modal.dataset.ruleId = existingRuleId || ''`, and always opens on the Form tab.

### Editor modal — Form tab fields

Field IDs and labels (`FIELD_INPUTS`, `page-antipatterns.ts`):

| Field | ID | Type | Options / Placeholder | Default on open | Validation / Notes |
|---|---|---|---|---|---|
| Rule ID | `#rf-id` | Text | Placeholder `my-custom-rule`, `spellcheck=false` | `""` | Trimmed; if left empty on save, default `my-custom-rule` (existing format) or AI slug |
| Name | `#rf-name` | Text | Placeholder `My Custom Rule` | `""` | Empty → default `My Custom Rule` |
| Group | `#rf-group` | Select | `prompt-quality` (Prompt Quality), `session-hygiene` (Session Hygiene), `code-review` (Code Review), `tool-mastery` (Tool Mastery), `context-management` (Context Management) | `prompt-quality` | Required by rule parser |
| Severity | `#rf-severity` | Select | `low` (Low), `medium` (Medium, selected in markup), `high` (High) | `medium` | Required by parser |
| Scope | `#rf-scope` | Select | `requests` (Requests), `sessions` (Sessions), `both` (Both) | `requests` | Quoted `scope: "both"` reads as `both` and keeps quotes if unedited |
| Version | `#rf-version` | Number `min=1` | — | `1` (set imperatively; markup has no value prop) | Empty → default `1` |
| Tags | `#rf-tags` | Text | Placeholder `custom, prompt, quality`; label "Tags (comma-separated)" | `""` | Split on commas, trimmed, empty removed; written `tags: [a, b]` (`[]` when empty) |
| Description | `#rf-description` | Textarea rows=2 | Placeholder `What this rule detects.` | `""` | Empty → default `Describe what this rule detects.` |
| When Triggered | `#rf-when-triggered` | Textarea rows=2 | Label hint `(use {{count}}, {{total}}, {{pct}}, {{extra.key}})`; placeholder `{{count}} occurrences detected out of {{total}} ({{pct}}).` | `""` | Empty → default `{{count}} occurrences detected ({{pct}} of requests).` |
| How to Improve | `#rf-how-to-improve` | Textarea rows=2 | Placeholder `Actionable advice for the user.` | `""` | Empty → default `Explain how to fix this anti-pattern.` |
| Examples Template | `#rf-examples` | Textarea rows=2 | Placeholder `"{{message}}..."` | `""` | Empty → default `"{{message}}..."` |
| Thresholds | `#rf-thresholds` | Textarea rows=2 `.rule-mono` | Placeholder `myThreshold: 0.5`; label hint "(key: value, one per line)" | `""` | Non-empty lines containing `:` or starting with `#` kept, each indented two spaces under `thresholds:`; no lines → `thresholds: {}` |
| Detection Logic | `#rf-detect` | Textarea rows=8 `.rule-mono`, `spellcheck=false` | Placeholder: `scan: requests` / `match: messageLength > 0` / `aggregate: count` / `check: count >= thresholds.myThreshold` / `examples: "{{messageText | truncate:60}}"` | `""` | New rule with empty detect gets template detect on save (`scan: requests`, `match: messageLength > 0`, `aggregate: count`, `check: count >= 1`); loaded existing rule with cleared detect stays cleared (and is refused by Save/Test); see merge rules |

Defaults applied only when writing markdown for empty fields (`EMPTY_FIELD_DEFAULTS` in `rule-form-markdown.ts`): id `my-custom-rule`, name `My Custom Rule`, version `1`, description `Describe what this rule detects.`, whenTriggered `{{count}} occurrences detected ({{pct}} of requests).`, howToImprove `Explain how to fix this anti-pattern.`, examples `"{{message}}..."`, detect template above. Group/severity/scope come from selects; tags empty → `[]`.

**Read-only fields:** `lockSourceOnlyFields` marks any of the four text-section textareas (`rf-description`, `rf-when-triggered`, `rf-how-to-improve`, `rf-examples`) whose section heading lies inside the first `detect` block (as located by the rule parser's fence rules) as `readOnly = true` with title "This section starts inside the detect block, so edit it in the Source tab." Rewriting them would alter detection logic; the form displays their parsed text but does not write them. Lock is recalculated per loaded markdown and cleared for the next rule.

### Form ↔ Source ↔ markdown synchronization

Source of truth: `rule-form-markdown.ts` and `page-antipatterns-editor.ts`.

- **Loading markdown into the form (`markdownToForm`):**
  - Line endings normalized: CRLF and lone CR → LF (`normalizeLineEndings`). Rules from Windows checkouts or local files on Windows load identically.
  - Frontmatter parsed like the rule parser (comments skipped; last duplicate key wins; values stripped of one pair of quotes for simple fields; `tags` list strips `[]` then splits on commas; `thresholds` block from the last `thresholds:` key).
  - Body sections found by headings outside code fences; for section text, content after a line ending in ```detect is kept separately and not shown in the form (only text before the detect block is edited).
  - `version` falls back to `'1'`.
  - Only fields defined by the markdown are assigned (`value !== undefined`), so a rule without frontmatter keeps current form values for frontmatter fields.
  - Stores an internal snapshot `{markdown, fields}` in `loadedRules` and the raw markdown into `#rule-editor-raw`; removes the element from `newRuleForms`.
- **Tab switch to Source:** runs `markdownToForm(container, formToMarkdown(container))` first, so edits made in Form appear in the raw textarea; then shows Source panel.
- **Tab switch to Form:** if raw textarea has non-whitespace content, `markdownToForm(container, raw)` loads it (both form fields and source-only locks); if raw is blank, form fields are left as-is; shows Form panel.
- **Building markdown from the form (`formToMarkdown` → `mergeRuleMarkdown`):**
  - Base = raw textarea value if present, else the loaded markdown snapshot; trimmed; if empty, base `''` and **all** form fields count as changed.
  - `changed` = fields whose trimmed form value differs from the snapshot taken at load time (or all fields when base is empty). `readForm` trims every field.
  - Everything not changed in an existing rule is preserved byte-for-byte (after CRLF→LF normalization): unknown frontmatter keys (`patterns`, `extends`, `fileTypes`, `requiresIdeContext`, `requires`, `metric`), `# Tests` / `# Test Cases` / `# Filter` sections, text around the detect block, ordering, blank/comment lines inside blocks.
  - Frontmatter handling: if the markdown has no frontmatter, **all** frontmatter fields are written from the form (so a generated body without frontmatter becomes a valid rule; from empty base this builds a new rule). With frontmatter, only changed keys are rewritten in place (last duplicate key replaced; missing keys appended). Tags → `tags: [a, b]`; thresholds → `thresholds:` + two-space-indented lines (or `thresholds: {}`); other fields use value or empty-default; if a field has no value and no default, its line is removed (frontmatter key omitted). Frontmatter reformatted as `---\n...\n---\n`.
  - Section handling: Description / When Triggered / How to Improve / Examples sections rewritten from changed fields; content after a detect opener inside a section is preserved; section headings inside the detect block are never written; missing sections inserted before the `Detection Logic` section (or appended to body with a blank line).
  - Detect handling: writes into the first ```` ```detect ```` block; if absent and logic non-empty, adds a fence inside the Detection Logic section (or creates `# Detection Logic` at end). Empty detect leaves the block empty for loaded rules; for a brand-new rule (`newRuleForms`) an empty detect gets the template logic on save.
  - Output line endings are LF (normalizing CRLF sources once any form round-trip happens). Saving directly from the Source tab sends the textarea text exactly as typed (may still contain CRLF).
  - Swapping editor targets/answers for stale sessions: an answer (`getRuleSource`, `testRuleLive`, `generateRule`, save completion) is ignored if the editor was closed or reopened since the request started. Save/Test also refuse to act unless `formRuleId` matches the modal's current `ruleId` (`formHoldsSavedRule`).

### Live Test Rule panel

| Element | Format | Notes |
|---|---|---|
| Test button | `#rule-editor-test` | Disabled while source loads or test runs; text "Testing..." while running |
| Sliders block | `.rule-test-sliders`, title "Tune thresholds (live)" | One row per numeric threshold in active thresholds block: label (title=key), `<input type="range" class="rule-threshold-slider" data-key>`, value span `[data-threshold-value="<key>"]` |
| Slider range rules | `sliderRange(value)` | `0 ≤ value ≤ 1` → min 0, max 1, step 0.01; `value ≤ 24 && integer` → 0..48, step 1; other integer → 0..max(100, value×3), step 1; non-integer → 0..max(10, value×3), step `value/100` |
| Result area | `#rule-test-results` | Classes: `rule-test-results` + `rule-test-loading` / `rule-test-triggered` / `rule-test-clean` / `rule-test-error` |
| Triggered body | `**TRIGGERED** — {pct} ({occurrences} / {total})`, description, collapsible examples (`N example(s)`) | `suggestion` and `severity` from host are not displayed |
| Clean body | `**CLEAN** — Rule did not trigger ({occurrences} / {total})` | No description/examples shown |
| Error body | `**Error:** {error or "Unknown error"}` or thrown message | Also used for missing detection logic and source-load failures |

Slider interaction: `oninput` updates the value span immediately; `onchange` reruns the test with merged overrides `{...previousOverrides, [key]: parseFloat(value)}`. Overrides are applied to the markdown copy sent to `testRuleLive` by rewriting only the active (last) `thresholds:` block lines (`applyThresholdOverrides`), rounding non-integer overrides to 3 decimals and keeping integers as integers. Overrides are draft-only; the form fields, source textarea, and saved rule are not modified. During a rerun the existing slider markup is kept (loading text is only shown on the first run without sliders); result body is replaced after the response.

### AI Generate (editor AI Assist bar)

- Prompt trimmed; empty prompt silently does nothing.
- UI states: button disabled "Generating..."; status area shown with loading class and text "AI is generating your rule...".
- Success: generated markdown loaded into form/source via `markdownToForm`. If Rule ID field is still empty, it is filled with the prompt slug: lowercased, every run of non-`[a-z0-9]` replaced with `-`, leading/trailing `-` stripped, max 40 chars. Status ok: "Rule generated. Review and edit the fields below, then save." Switches to Form tab.
- Failure (RPC rejected): status error "Failed: {message}"; button restored to "Generate".
- Host generation (`generateRule` → `generateRuleMarkdown`):
  - Rule ID slug computed the same way, fallback `custom-rule`.
  - System prompt `GENERATE_RULE_SYSTEM_PROMPT`: intro, `DSL_CHEATSHEET`, seven reference rule examples across categories (lazy-prompting, context-engineering-gaps, vibe-coding, yolo-mode, model-overreliance, no-plan-mode, mega-sessions), "Key Patterns to Follow", and "Output ONLY the raw markdown rule. No code fences around the whole output. No explanation." User prompt: `Generate a complete detection rule for: {prompt}\n\nUse id: {id}`.
  - `cleanRuleMarkdown`: normalizes line endings, trims, strips an outer markdown fence if one is open before the rule start (frontmatter `---` or first heading), strips leading prose before the first `---`.
  - `validateRuleMarkdown` issues checked: missing opening/closing frontmatter, missing `id`, missing `name`, invalid/missing `group` (one of five), invalid/missing `severity` (low|medium|high), invalid/missing `scope` (requests|sessions|both, quoted allowed), missing `# Description`, `# When Triggered`, `# How to Improve`, missing ```` ```detect ```` block, or block missing `scan:`, `match:`, or `check:` directive.
  - Up to 2 attempts (`RULE_GENERATION_ATTEMPTS = 2`) sharing one request time budget (`llmDeadline()` based on `COPILOT_REQUEST_BUDGET_MS`). On validation issues, the next call includes the assistant reply and a user correction listing the issues. After both attempts still have issues, a third call is made with the last feedback and its cleaned reply is accepted as-is. If a follow-up call throws after a draft exists, the draft is returned and `retryError` is logged (`generateRule: LLM retry failed, keeping the latest draft`).
  - If the whole generation throws (e.g. GitHub Copilot unavailable, request budget exhausted with no draft), the host logs `generateRule: LLM call failed, using template fallback` and returns `ruleTemplate(id, prompt)`: frontmatter `id: <id>`, `name: <first 60 chars of prompt>`, `group: prompt-quality`, `severity: medium`, `scope: requests`, `version: 1`, `tags: [custom]`, `thresholds: minReqs: 5`; `# Description` = prompt; standard templates; `# Detection Logic` detect block `scan: requests`, `match: messageLength > 0`, `aggregate: count`, `check: count >= thresholds.minReqs`, `examples: "{{messageText | truncate:60}}"`.
  - Consequence: with no LLM the editor still shows the success status and a usable starter rule — there is no explicit "AI unavailable" UI message on this surface.
- AI prompt viewer (`?`): modal `#rule-ai-prompt-modal` titled "AI System Prompt", fills `#rule-ai-prompt-view` with `RULE_EDITOR_SYSTEM_PROMPT` from the webview (intro + `DSL_CHEATSHEET` + "Output ONLY the raw markdown rule..."). Note: the host's actual system prompt (`GENERATE_RULE_SYSTEM_PROMPT`) additionally contains the reference examples and Key Patterns; the viewer shows the shorter webview copy. Recreate either the actual host prompt here or both; note the discrepancy.
- AI generation is not decorated with `llm-only`; capabilities changes do not rebuild the editor and preserve drafts and modal state.

### Save Rule

- Preconditions: Save button enabled (`formHoldsSavedRule`); active tab's markdown is non-empty after trim (blank silently returns with no feedback); markdown passes `hasDetectionLogic(markdown)`:
  - Implemented as: find first ```` ```detect ```` block (line-continuation `\` merged), look for a non-empty `match:` or `check:` directive (case-insensitive key). A `# Filter` section or `metric:` alone does **not** count.
  - Missing logic on Save: `alert('Failed to save: This rule has no detection logic, so it would match everything. Add a detect block with a match: or check: line under Detection Logic first.')`; no RPC.
- Request: RPC `saveRule {markdown, ruleId}` with `ruleId = modal.dataset.ruleId || undefined`.
- Host handler:
  - Rejects blank markdown `{ok:false}`; parses with `parseRule` (requires frontmatter, `id`, `name`, valid `group`, valid `severity`, valid `scope` defaulting to `requests`); parse failure returns `{ok:false}` with no error text.
  - Path resolution: if `ruleId` matches an existing rule whose `source` is `personal` or `project` and has `sourceFilePath`, overwrite that file (overrides of built-in rules write to the personal directory as a new file). Otherwise write to `~/.ai-engineer-coach/rules/<safeId>.md` where `safeId` = rule `id` with `[^a-zA-Z0-9_-]+` → `-`, leading/trailing `-` stripped, fallback `custom-rule`; directory created recursively.
  - Path safety: resolved file path must be inside the personal rules dir or the workspace-root project rules dir (`<workspace>/.ai-engineer-coach/rules`); otherwise `{ok:false, error:'Refusing to write outside rules directories'}`.
  - Writes UTF-8 (`fs.writeFileSync`); write error returns `{ok:false, error:'Failed to write <path>: <err>'}`.
  - Registers the rule in memory for the current session via `createRuleFromMarkdown` → `setUserRule` (source `personal`, `sourceFilePath = filePath`); returns `{ok: !!rule, filePath}`. Deliberately **does not auto-approve** for future loads; trust is left to explicit first-use review.
- Client response: awaits RPC; on promise resolution closes the editor (if same session) and calls `onSaved()` → full `renderAntiPatterns(container, currentFilter)` re-render (re-fetches `getAntiPatterns` and `getRuleEditor`; open rule detail reopens if still present in the new list; otherwise list shows). On promise rejection alerts `Failed to save: <message>`. Note: the webview does not inspect `result.ok`; host responses `{ok:false}` (e.g. parse failure or refused path) resolve the RPC and the modal closes with no visible error (observed in code).

### Rule Coverage heatmap modal

- Opened by `#rule-coverage-btn`: modal shown and `renderCoverageHeatmap(container, currentFilter)` called every open; close `×` hidden modal.
- Loading: initial HTML "Loading..." replaced with "Computing coverage..."; RPC `getRuleCoverage({filter: currentFilter})`.
- Error/empty states: `data.error` or thrown error → `Error: <message>`; zero rules → "No rules triggered in the current filter range."; zero workspaces → "No workspace data available.".
- Matrix content:
  - Legend: "Showing **N** triggered rule(s) × **M** workspace(s). Darker = more occurrences." plus scale `0` — gradient bar — `maxVal`.
  - Grid columns: `220px` (rule), `56px` (total), `64px` per workspace; scroll container max-height 75vh.
  - Header row: "Rule", "Total" (title "Total across all workspaces"), per workspace truncated to 22 chars (title full name) with workspace column total.
  - Rows: group-colored dot (prompt-quality `#3b82f6`, session-hygiene `#f59e0b`, code-review `#ef4444`, tool-mastery `#10b981`, context-management `#8b5cf6`, fallback `#64748b`), rule name truncated to 32 chars (title `id — group`), total occurrences across shown workspaces; per-workspace cell shows count (blank when 0), background `rgba(234,179,8, alpha)` with `alpha = 0.18 + (v/maxVal)*0.72` for v>0 (transparent for 0), dark text when `v/maxVal > 0.55`; title `rule name × workspace: count`; hover outline.
  - Pinned: header row sticky top (`z-index 20`), Rule and Total columns sticky left (`220px` offset for Total), opaque backgrounds; striped even/odd rows.
- Host calculation (`getRuleCoverage`): validates filter; filters requests/sessions; `skipIde = harness set && !startsWith('Local Agent') && !== 'Xcode'`; enriches requests with sessionId/workspaceName; runs `runDetectors` (only patterns; failed rules are silently absent); workspaces = top 20 by session count (names or `(unknown)`); counts each pattern's `details` rows per workspace when workspace is in top 20 (details are capped at 200 per pattern); rules sorted by group order (prompt-quality, session-hygiene, code-review, tool-mastery, context-management) then name; catch returns `{rules:[], workspaces:[], matrix:{}, error}`.

### Rule Layers Help modal

- Title "Rule Layers"; copy: "Rules are loaded from three layers. Higher layers override lower ones when rule IDs match."
- Layer cards (in order Project, Personal, Built-in):
  - Project — badge "Project" green, "Highest priority"; "Workspace-specific rules. Shared with your team via version control."; path `<workspace>/.ai-engineer-coach/rules/*.md`; status from `layers`.
  - Personal — badge "Personal" blue, "Medium priority"; "Your personal rules. Applied across all workspaces on this machine."; path `~/.ai-engineer-coach/rules/*.md`; status.
  - Built-in — badge "Built-in" muted, "Lowest priority"; "Default rules shipped with the extension. Always available."; no path shown; status.
- Layer status (`renderLayerStatus` from `getRuleLayerInfo`): layer entry missing → "Not applicable" (project layer omitted when no workspace folder); directory doesn't exist → "Directory not found"; otherwise `N rule(s) loaded`, where N is the count of `.md` files on disk in that directory (includes pending/unapproved files and is not the number actually loaded; label says "loaded"; discrepancy noted).
- How-to: "Creating a custom rule" — create a `.md` file in any rule directory; filename (without extension) becomes the rule ID; override a built-in by creating a file with the same name (e.g. `lazy-prompting.md`) in the personal or project directory.

### DSL Reference modal (entry + summary)

Opened from Rules toolbar `DSL Reference` and also used by the Rule Playground page. Full field/function/metric catalog is documented in the Rule Playground PRD; this section covers structure and behavior.

- Modal title "DSL Reference", close `×`, wide layout (95vw, max-height 92vh, scrollable body). Body initially shows a loading spinner; lazy-loaded once per page render (`dslRefLoaded` flag). Load failure shows "Failed to load DSL reference. Please close and try again." and resets the flag so reopening retries.
- Fetches in parallel (`Promise.allSettled`): `getFieldSchema`, `getFunctionCatalog`, `getMetricList`; each failed call degrades to an empty list.
- Intro text: "This reference lists every field, function, and metric available in the rule DSL. Use it while writing or editing rules to look up field names, check function signatures, browse built-in metrics, and verify which fields each log parser supports."
- Tabs (`.dsl-tab[data-tab]`): `fields` (Fields), `functions` (Functions), `metrics` (Metrics), `parser-coverage` (Parser Coverage).
- **Fields** (default): search input `#dsl-field-search` placeholder "Search fields..." (filters rows by lowercase row text); table columns `Name`, `Type`, `Scope`, `Description`; field name in `<code>`, type badge, scope badge.
- **Functions**: grouped by `category` (falls back to `utility`), each group heading + table `Signature`, `Description`.
- **Metrics**: table `ID`, `Name`, `Scope`, `Filter Expression` (id and expression in monospace).
- **Parser Coverage** (lazy-loaded on first tab activation): spinner then `getParserCoverage`. Error → "Failed to load parser coverage data."; no harnesses → "No harness data found.".
  - View toggle buttons: `Matrix` (active) and `Preview`.
  - Matrix view: legend ✓ Full, ◑ Partial, ◑ Low, ✗ Never, — No data; category rows Core / Enrichment / Auto-computed (auto-computed label dimmed/italic); table columns Field + one per harness; cell classification: no cell or `total === 0` → — (No data, title "No data"); `populated === 0` → ✗ Never; ratio < 0.5 → ◑ Low; ratio < 1 → ◑ Partial; ratio === 1 → ✓ Full; title `populated/total (pct%)`, displays glyph + integer percent.
  - Preview view: first open or toggle fetches `getParserPreview` (spinner), then "Best-populated sample per harness — click a field name to find best sample for that field." with optional "focused: <label>" badge; table columns Field + one per sample with header harness name and "N% populated" (title workspaceName); populated cells show value (title full value), missing show —; clicking a populated/missing field label fetches `getParserPreview({focusField})` and re-renders; empty samples → "No sample data available."; error → "Failed to load preview data.".
  - Parser coverage column headers are sticky (`position: sticky; top: 0`) inside horizontal scroll.

### Legacy / unreferenced Rule Editor page

`src/webview/page-rule-editor.ts` exports `renderRuleEditor` but is imported by nothing (only a comment in `app.ts`). It was a standalone "Analyzer Rules" page with a raw source modal, a `Save Changes` button without an evident handler, an "AI Builder" modal (textarea prompt, "Generate Rule", editable output, "Add This Rule"), and no Form tab, Shift/threshold preview updates, or trust banner. Do not recreate it; the merged Rules tab supersedes it.

## Data Displayed

### Badges and enums

| Concept | Values | Display |
|---|---|---|
| Severity | `high`, `medium`, `low` | Badge icon `!` / `~` / `-` + label "High" (red), "Medium" (yellow), "Low" (muted); unknown falls back to Low; title "<Label> severity" |
| Rule source / layer | `built-in`, `personal`, `project` | Badge label "Built-in" (muted), "Personal" (blue), "Project" (green); title "<Label> rule"; unknown falls back to Built-in |
| Scope | `requests`, `sessions`, `both` | Select labels Requests, Sessions, Both; detail shows raw code value |
| Practice group | `prompt-quality`, `session-hygiene`, `code-review`, `tool-mastery`, `context-management` | Select labels and group headers use `PRACTICE_GROUPS` display names; list/detail colors as above |
| Rule preview status | triggered / clean / not evaluated | List border yellow/green/red; detail pills TRIGGERED / CLEAN / NOT EVALUATED (red) |
| Layer precedence | project > personal > built-in > (in-memory threshold override highest) | Matching rule IDs override lower layers |
| Pending layer/kind | layer `personal \| project`; kind `rule \| metric` | Banner entries `[layer/kind] path` |
| LLM availability | `llm: true/false` from `getCapabilities` / pushed `capabilities` message | Root class `llm-unavailable`; `.llm-only` controls hidden (Why? buttons, Skill Finder, Level Up) |

### Rule list stats and fields

- `rules[]` returned by `getRuleEditor`: `id`, `name`, `group`, `severity`, `scope`, `requiresIdeContext`, `description` (summary), `descriptionTemplate`, `suggestionTemplate`, `exampleTemplate`, `thresholds`, `tags`, `source`, `sourceFilePath`, `version`, `rawSource` (empty string in list to avoid sending full source). Note `requiresIdeContext` is returned but not shown in the merged detail (legacy displayed "Requires IDE context").
- `previews[]`: `ruleId`, `ruleName`, `triggered`, `occurrences`, `total`, `pct` (one decimal, number), `severity`, `group`, `previewDescription`, `previewExamples`, optional `evaluationError`.
  - Preview stats are computed for all rules (skipping IDE-context rules when harness filter triggers `skipIde`): `total` = emission total or scope row count; `occurrences` = emission count or result occurrences or 0; `pct` rounded to 1 decimal; `triggered` = whether detector produced a pattern; `previewDescription` = `Not evaluated: <error>` on failure, else trigger description or `Not triggered with current data.`; `evaluationError` set on failure.
- Detail view receives `RuleDetail` from the already-fetched rules array (no extra fetch except `getRuleSource` when editing); the host `getRuleEditor` list maps each rule with `ruleSummary`.

### Editor modal data

- Rule source fetched on demand with `getRuleSource {ruleId}`; host returns `{source: ruleEngine.getRuleSource(ruleId) || ''}` (the rule's raw markdown, or serialized form for code-built rules; empty string if not found).
- Test Rule response fields: `ok`, `triggered`, `occurrences`, `total`, `pct` (string like "80%"), `severity`, `description`, `suggestion`, `examples` (max 5); error field on failure. UI displays triggered state, pct, occurrences/total, description, examples.
- Live test host specifics: marks parsed rule `source='personal'`; applies resolver inheritance (`extends:`), pipeline DSL (`scan`, `match`, `aggregate`, `check`, `examples`, `severity`, reduce expressions, `emitCount/emitTotal/emitRatio`); request rows include `harness` and `humanTurn`; runs with `skipIdeDetectors: false` (IDE-context rules always evaluated against live test data regardless of harness filter); trigger evaluation only (not stored).
- `generateRule` response `{markdown}` (success or fallback template); timeouts: `rpc()` uses 300 s for `generateRule` and `explainOccurrence`, 120 s for all other methods (`shared.ts`).

### Trust state

- `pending[]` in `getRuleEditor`: `{filePath, layer, kind}` projected from host in-memory pending map; shown in banner count/list.
- Approval map persisted in VS Code `globalState` under key `aiEngineerCoach.ruleTrust.v1`: `{ [canonicalAbsolutePath]: { hash: sha256(content), approvedAt: epochMs } }`. Canonical key resolves path and lowercases on Windows. Legacy raw-path entry read as fallback.

## Interactions

### Page load

- **Trigger:** Opening Anti-Patterns (route `anti-patterns` or `rule-editor`), switching back after filter change, or page re-render after a save.
- **Behavior:** `Promise.all([getAntiPatterns(filter), getRuleEditor(filter)])`; Rules tab initially hidden (`#tab-rules` display:none); Anti-Patterns tab active. Rules list rendered from `rules` grouped in fixed order; pending banner rendered if `pending.length > 0`.
- **Note:** Rules tab does not render a loading state of its own; the page-level spinner covers both RPCs. Empty rule list yields no sections (no explicit empty-state message). Search and Local-only filters are not persisted across re-renders.

### Search and Local-only filter

- **Trigger:** Typing in `#rule-search` (`input`) or toggling `#rule-filter-local` (`change`).
- **Behavior:** Lowercases query; shows a card when (`!query` or `data-name.includes(query)` or `data-tags.includes(query)` or `data-rule-id.includes(query)`) AND (`!localOnly` or `data-source` is `personal`/`project`). Hides group sections with zero visible cards. Uses inline `style.display`.
- **Validation / edge notes:** Query is not trimmed; `data-tags` is not lowercased while query is, so uppercase tags may not match; group display name is not actually searched despite the placeholder saying "name, group, or tag"; `data-name` is lowercased so name match is case-insensitive.
- **Failure:** None; client-side only.

### Pending banner "Review & Approve"

- **Trigger:** Click `#rule-review-pending-btn`.
- **Behavior:** Calls RPC `reviewLocalRules` (returns `{ok:true}` or `{ok:false, error}`); host executes command `aiEngineerCoach.reviewLocalRules`. The command itself performs the VS Code modal prompt / QuickPick, and on approval reloads the dashboard; the webview does not re-render or show errors from this call.
- **Success/Failure details:** See "Local rule trust flow" below.

### Open rule detail

- **Trigger:** Click any `.rule-card` inside `#rule-list`.
- **Behavior:** Finds rule by id in current page data (no RPC unless editing); if not found calls `hideRuleDetail` (nothing shown); hides header (`#ap-rules-header`), search bar, list; shows `#rule-detail-panel`, sets `dataset.ruleId`; renders content from rule + preview + current filter; wires threshold inputs and `Edit Source` (replacing previous detail's listeners via AbortController); wires any `.occ-explain-btn` buttons inside detail (none are rendered by current detail template) with `explainOccurrence(button, currentFilter)`.
- **Back (`#rule-back-btn`):** Hides panel, removes `dataset.ruleId`, restores header/search/list.

### Threshold edit in rule detail

- **Trigger:** Change a `.rule-threshold-input` (blur/Enter/change event).
- **Behavior:** Parse float; ignore NaN; RPC `updateRuleThreshold {ruleId, key, value}`; then `getRulePreview {ruleId, ...filter}`; if detail still for same rule (signal not aborted), re-render stats and description/examples. If RPC fails, silently ignored.
- **Edge case:** Empty input → NaN → ignored. Values that aren't finite/known keys are rejected host-side (`{ok:false}`) and the subsequent preview returns unchanged data (no visible error). Threshold edit is in-memory only (see Business Rules).

### Open editor (create / edit)

- **Trigger:** `+ New Rule` (create) or `Edit Source` (edit).
- **Behavior (create):** Resets modal as described; Save and Test are enabled immediately (new rule needs no source fetch); opening Form tab.
- **Behavior (edit):** Resets modal; disables Save and Test; calls `getRuleSource {ruleId}`. On response: if editor closed/reopened, drop; if source trimmed empty throw `No rule "<ruleId>" was found.`; else `markdownToForm`, set session `formRuleId`, enable Save and Test.
- **Failure (edit):** Source fetch rejects or empty source → results area shown with class `rule-test-error` and text `Error: This rule's source didn't load, so it can't be tested or saved: <message>`; Save/Test remain disabled and refuse even if force-enabled.
- **Closing:** `×` or Cancel hides modal and deletes the editor session; late responses ignored.

### Form / Source tab switching

- **Trigger:** Click Form or Source tab.
- **Behavior:** As described in synchronization section: Source tab renders current form edits into raw markdown; Form tab reloads form from raw source when non-empty. No validation is performed on switching.

### Test Rule

- **Trigger:** Click `#rule-editor-test`.
- **Preconditions:** Editor session open and form holds saved rule; markdown non-blank; `hasDetectionLogic`.
- **Loading:** Button disabled, "Testing..."; results area shown; loading text only when no sliders block exists yet.
- **Request:** `testRuleLive {markdown, filter: currentFilter}` (with slider overrides applied to markdown copy if any). Active tab decides source: Form → `formToMarkdown`; Source → raw textarea.
- **Success (triggered):** class `rule-test-triggered`; header `TRIGGERED — {pct} ({occurrences} / {total})`; description; examples disclosure if >0; sliders block shown above result body when rule has thresholds; slider handlers wired for next rerun.
- **Success (clean):** class `rule-test-clean`; header `CLEAN — Rule did not trigger ({occurrences} / {total})`; sliders block still shown for threshold rules.
- **Failure:** Missing detection logic → inline error "Error: This rule has no detection logic, so it would match everything. Add a detect block with a match: or check: line under Detection Logic first." (no RPC). Host `{ok:false, error}` → `Error: <error>`; thrown RPC → `Error: <message>`. Blank markdown silently ignored. Stale response after closing/reopening another editor dropped.
- **Reset:** finally restores button "Test Rule" and enabled if same session still open.

### Threshold sliders in Test Rule

- **Trigger:** Drag/change `.rule-threshold-slider`.
- **Behavior:** `input` updates displayed numeric value; `change` reruns Test Rule with overrides merged (previous overrides + new key value). Sent markdown has active thresholds block patched; UI form/source not modified. Slider list is built from thresholds parsed out of the sent markdown (last thresholds block); slider positions reflect overrides for keys changed.
- **Edge cases:** Rules without thresholds show no sliders; rules with multiple `thresholds:` blocks use the last; non-integer values rounded to 3 decimals in the sent markdown; slider `min/max/step` derived from the original threshold value, so out-of-range values from form edits can be clamped by the slider's range attribute behavior.

### AI Generate

- **Trigger:** Click Generate or press Enter in `#rule-ai-input` with non-empty trimmed prompt.
- **Behavior / Success / Failure / fallback:** See AI Generate section above. Stale response after editor closed or reopened for another rule is dropped (including button/status reset). Status/button restored in finally when session still open.
- **Empty prompt:** No-op.

### AI Prompt viewer

- **Trigger:** Click `?` in AI bar.
- **Behavior:** Fills `#rule-ai-prompt-view` with webview `RULE_EDITOR_SYSTEM_PROMPT` and shows modal `display:flex`; close `×` hides it. Read-only `<pre>`.

### Save Rule

- **Trigger:** Click `#rule-editor-save`.
- **Flow:** Guard session → pick active tab markdown → trim check (silent return if empty) → `hasDetectionLogic` check (alert as above) → RPC `saveRule {markdown, ruleId?}` → on resolve close editor and re-render page (`renderAntiPatterns`) → on reject alert `Failed to save: <message>`.
- **Post-save behavior:** Full page re-render re-fetches both RPCs; if detail was open for a rule that still exists, detail reopens with fresh data; if it disappeared or detail was closed before save, rule list is shown. Editor closes only if it is still the same session; a save answering late after another page/editor has been opened does not close or alert.
- **In-band host failures:** `saveRule` can resolve `{ok:false, error?}`; the client ignores `ok` and still closes/re-renders (see caveats).

### Reset/close editor

- Save/Cancel/× do not prompt for unsaved changes; draft is lost on close. Switching tabs/capabilities does not close modal or lose draft (e2e verified).

### Coverage heatmap

- **Trigger:** Click `Coverage`.
- **Behavior:** Show modal; render loading; fetch `getRuleCoverage`; render error/empty/matrix per states above. Reopening re-fetches; close `×` hides.
- **Empty filter:** If no rule triggered in range → "No rules triggered in the current filter range."

### DSL Reference

- **Trigger:** Click `DSL Reference`.
- **Behavior:** Show modal; first open renders spinner then fetches schema/function/metric catalogs; failure message with retry on reopen (flag reset); tab switching toggles panes; Parser Coverage tab lazy-loads coverage on first activation; Preview view lazy-loads preview and refreshes on field click; field search filters rows live.
- **Error states:** As listed in DSL Reference section.

### Help

- **Trigger:** `? Help`; close via `×`.
- **Behavior:** Static modal filled from layer info at render time. No fetch on open.

### Local rule trust flow (pending → review → approve → reload; edits revoke trust)

- **Pending creation:** On extension activation (`activate`), a trust gate is created over `context.globalState`; pending list cleared; `loadAllRuleLayersAsync` and `loadAllMetricLayersAsync` scan built-in, personal (`~/.ai-engineer-coach/rules/`, `~/.ai-engineer-coach/metrics/`), and project (`<workspace>/.ai-engineer-coach/rules|metrics/`) directories. Up to 200 files per directory are considered; a warning is logged if truncated. Every personal/project rule `.md` and metric `.metric.md` file whose path+content SHA-256 is not an approved entry is skipped and recorded in the in-memory pending map (`{filePath, layer, kind, hash, content}`); approval entries are checked against exact content hash, so any edit (including one saved from the editor or made outside) invalidates prior approval.
- **Workspace trust:** If the VS Code workspace is untrusted, project-layer rules and metrics are skipped entirely (log "Workspace is not trusted; skipping project rules/metrics") and do not appear as pending. On `onDidGrantWorkspaceTrust`, the extension reloads rule/metric layers (project files now surface as pending until approved), invalidates the detector registry, and reloads the dashboard.
- **Entry points:** (a) Opening the dashboard (`aiEngineerCoach.open`), reloading (`aiEngineerCoach.reload`), or exporting (`aiEngineerCoach.exportSummary`) when pending files exist triggers the approval prompt before the panel opens; (b) the Rules tab pending banner button calls `reviewLocalRules`, which runs the same command.
- **Approval prompt (when pending > 0):** Modal warning: `N local rule/metric file(s) was/were found on disk but have not been approved to run. These files execute custom DSL expressions and could be malicious. Review before loading?` with bullet detail `- [layer/kind] filePath`; buttons `Review & Approve`, `Skip`. Choosing Skip leaves files blocked (persisting until next load attempt; no further prompt until re-open/reload). Choosing Review & Approve opens a multi-select QuickPick titled "Approve local rule/metric files" (placeholder "Select files to approve. Unselected files will remain blocked.", `ignoreFocusOut`), items: label `$(file-code) <basename>`, description `<layer> <kind> · <never approved | modified since approval on <locale date>> · sha256 <first 12 hex>`, detail full path, none pre-selected. Selected entries are written to `globalState` via `approve` (hash of stored content, `approvedAt = Date.now()`); info toast `Approved N file(s). Reloading rules...`; then pending cleared, all rule and metric layers reloaded, detector registry invalidated, and dashboard reloaded fresh (`DashboardPanel.current?.reload(true)`); pending list repopulates with any still-blocked/unselected files on that reload.
- **Revoke (when pending is empty):** Command lists approved entries in a multi-select QuickPick titled "Revoke approval for local rule/metric files" (placeholder `N file(s) approved. Selected files will be revoked and re-prompt on next load.`), items with basename, `approved <date> · sha256 <first12>`, full path. Selected entries revoked; toast `Revoked N approval(s). Reload the dashboard to re-scan.` If no approved files: info message `No pending or approved local rule files.`
- **Auto-trust on save?** Code does **not** auto-approve local rules on save, for either personal or project files. `panel-rpc.ts` comment: "We deliberately do NOT auto-approve it for future loads: persisting trust is left to the explicit first-use review, so editor- or LLM-generated DSL is never silently trusted across reloads". `classifyRuleWritePath` computes an `isPersonal` flag with a comment "gates auto-trust", but the value is unused. On reload after saving, the newly written/edited file will be blocked pending until the user approves it again (same for both layers).
- **Diagnostics:** Rule loading results and trust events are logged to the runtime debug log (Output channel), e.g. `rules-loaded builtin=… personal=… project=… pending=…`, `rule-skipped` failures.

### Rule Playground linkage (adjacent)

- The Rule Playground (`rule-playground` route, separate page) can compile natural-language rules (`compileNlRule`) and save (`saveRule`) with a success message "Rule saved. Switch to Rule Editor to view it." The saved rule appears in this Rules tab after a page load/re-render (and goes through the same trust review on reload). DSL Reference modal is shared; full DSL catalog belongs to the Rule Playground PRD.

## API and Data Dependencies

| Host RPC / analyzer method | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getRuleEditor` → analyzer filter + `detectAntiPatterns` + `runEmitters` + `getRulePreviewStats` + `getAllRules` + `getRuleLayerInfo` | Page load / tab render; filter change | `DateFilter` (`fromDate`, `toDate`, `workspaceId`/`workspace`, `harness`) | `{rules[], previews[], layers[], dateHistograms?, pending[]}` | `rules` includes all layers (merged precedence) with `rawSource:''`; previews skip IDE-context rules when `skipIde`; `dateHistograms` only when ≥2 weeks; `pending` from in-memory trust pending map |
| `getRulePreview` | Threshold change in detail view | `{ruleId, ...DateFilter}` | `RulePreview` (same shape as previews entry) | Recomputes detections for filter; returns "Rule not found." preview if rule missing; "No data." fallback if preview absent |
| `getRuleSource` | Edit Source on existing rule | `{ruleId}` | `{source}` | Raw markdown from rule engine (serialized fallback); empty string if missing |
| `saveRule` | Save Rule in editor; Rule Playground save | `{markdown, ruleId?}` | `{ok, filePath?, error?}` | Validates parse + allowed paths; writes UTF-8; registers in-memory personal rule; does not persist trust |
| `updateRuleThreshold` | Threshold input change in detail view | `{ruleId, key, value}` | `{ok}` | Patches in-memory override only via `updateRuleThresholds`; rejects missing rule/key or unsettable threshold (`ok:false`, logged) |
| `reviewLocalRules` | Review & Approve button | none | `{ok, error?}` | Executes VS Code command `aiEngineerCoach.reviewLocalRules`; command handles prompt/QuickPick/reload |
| `testRuleLive` | Test Rule / slider change | `{markdown, filter?}` | `{ok, triggered, occurrences, total, pct, severity, description, suggestion, examples[], error?}` | Parses and runs draft rule immediately with `source='personal'`; max 5 examples; never throws (returns error object) |
| `generateRule` | AI Generate | `{prompt}` | `{markdown}` | Calls GitHub Copilot with validation retries; template fallback on failure; 300 s client timeout |
| `getRuleCoverage` | Coverage button | `{filter}` | `{rules[], workspaces[], matrix, error?}` | Top 20 workspaces; detector patterns only; counts from `details`; catch returns `error` string |
| `explainOccurrence` | "Why?" button (wired in detail content if present; occurrence rows on Anti-Patterns tab) | `{ruleId, sessionId, filter?}` | `{ok, explanation, error?}` | LLM method (300 s timeout); see [10. Anti-Patterns](./10-anti-patterns.md) |
| `getFieldSchema` / `getFunctionCatalog` / `getMetricList` / `getParserCoverage` / `getParserPreview` | DSL Reference modal | none; preview optional `{focusField}` | fields / functions / metrics / parser coverage / parser preview datasets | Static schema/catalog/metrics from core; parser coverage/preview computed from analyzer |
| `runRuleTests` | Registered host RPC, **no UI control wired** in Rules tab | `{ruleId}` | inline `# Tests` results or `# Test Cases` results; or `{error}` | Uses `runInlineTests` for built-in `# Tests` blocks or metric-engine test cases; exists for CLI/tests/other callers |
| `calibrateRule` | Registered host RPC, **no UI control wired** | `{ruleId, filter?}` | `{calibration, comment}` or `{error}` | Requires DSL filter/metric extension; not reachable from this UI |
| `importRegistryRules` / `getRegistryCatalog` | Registered host RPCs, **no UI control wired** | none | built-in/all rules+metrics listings | "Import" simply returns the list of built-in rules; no import flow exists in UI |
| `getCapabilities` + pushed `capabilities` message | App data ready; host pushes when Copilot availability changes | none | `{host:'vscode'|'canvas', llm:boolean}` | Toggles root `llm-unavailable` class; no page rebuild |

## Page Relationships

- **Inbound:**
  - Sidebar "Improve → Anti-Patterns" then the `Rules` tab.
  - Router keys `rule-editor` and `anti-patterns` both render this page (no sidebar link uses `rule-editor`).
  - Rule Playground save message directs users here ("Switch to Rule Editor to view it").
  - From [10. Anti-Patterns](./10-anti-patterns.md) same page (tab switch).
- **Outbound:**
  - [10. Anti-Patterns](./10-anti-patterns.md) tab (scores/findings).
  - Rule Playground page for full DSL exploration/catalog (referenced by docs and DSL Reference content; no direct button in this tab).
  - Timeline via occurrence "View example" (only from Anti-Patterns findings, not Rules tab).
  - VS Code modal warning/QuickPick UI for local rule trust review; Output channel log via `showOutput` is not linked from this tab.
- **Data coupling:**
  - Saving a rule re-renders the whole Anti-Patterns page, refreshing findings, scores, rule list, previews, and detail.
  - Editing thresholds in detail is an in-memory override that affects both previews and findings until reload; saving the rule in the editor persists to disk.
  - Trust approval triggers full layer reload, detector registry invalidation, and dashboard reload; next page open reflects newly loaded rules and findings.
  - Harness/workspace filter changes from the sidebar re-render this tab and re-run previews/coverage.

## Business Rules and Edge Cases

### Rule file model and precedence

- Rule file format: YAML frontmatter (`id`, `name`, `group`, `severity`, `scope`, `version`, `tags`, `thresholds`, optional `patterns`, `fileTypes`, `extends`, `requiresIdeContext`, `metric`, `requires`) + body sections `# Description`, `# When Triggered`, `# How to Improve`, `# Examples`, `# Detection Logic` (```` ```detect ```` fenced DSL), optional `# Tests` (```` ```test ```` lines `{...} -> triggered|clean`) / `# Test Cases` / `# Filter`. Parser (`parseRule`) requires frontmatter with `id`, `name`, valid `group` (five), valid `severity` (low/medium/high), valid `scope` (default `requests`; `requests|sessions|both`) or returns null. Missing `# Description` falls back to `Detects <lowercased name> patterns.`; missing templates fall back to `{{count}} occurrences detected.` / `Review your practices.`; default `maxExamples = 3`, `version = 1`.
- Layer precedence: built-in (`dist/rules/` or `src/core/rules/` fallback) < personal (`~/.ai-engineer-coach/rules/`) < project (`<workspace>/.ai-engineer-coach/rules/`) < in-memory overrides. Rule ID is the filename without `.md` for file layers; matching IDs override lower layers.
- Built-in rules: 45 markdown files (16 prompt-quality, 9 session-hygiene, 8 code-review, 12 tool-mastery, 0 context-management). Docs claim 45+ across all categories including context-management rules; actual files have none in context-management (theories/recreation note: context-management native checks are not markdown rules).
- File loading failures (unreadable/unparseable) are logged; unparseable personal/project files are skipped (`Failed to parse personal rule`). Up to 200 `.md` files (rules) or `.metric.md` files (metrics) per directory; excess ignored with warning.
- `rule-form-markdown.ts` preserves unknown frontmatter keys and extra sections (`# Tests`, `# Filter`, `# Test Cases`) on form save; only changed fields written; last duplicate key/section wins; missing sections added before Detection Logic; read-only sections inside detect block.

### Saving and security

- Write path restricted to personal or current-workspace project rules directories; path traversal/refusal returns `{ok:false, error:'Refusing to write outside rules directories'}`.
- New rules always save to the personal directory; existing personal/project rules are overwritten at their source path; editing a built-in rule creates a personal file with the same rule ID (overriding built-in for subsequent loads, but subject to trust approval).
- Saved markdown is written as-is from Source tab or LF-normalized merge from Form tab. File name sanitized from rule `id` (non-alphanumeric/underscore/hyphen collapsed to `-`, trimmed, max not limited beyond id length, fallback `custom-rule`).
- Host parse errors and write errors return `{ok:false}` in-band; client ignores `ok` and closes/re-renders silently — candidates for improvement in recreation (e.g. surface `error`/`ok:false`).
- Saved rules are registered for the current session only as in-memory overrides (`source: personal`); no auto-trust; reload blocks them pending approval until explicitly approved via the trust prompt. Both personal and project layers are equally untrusted by default (SHA-256 TOFU).
- `updateRuleThreshold` does not persist; only editor Save persists. Threshold patches only apply when key exists in last `thresholds:` block and value is written as a number; non-finite values rejected.

### Trust / workspace security

- Trust gate protects DSL execution: unapproved local files do not load and are never evaluated; pending content kept in memory for preview/approval. Approval keyed to absolute canonical path + exact SHA-256 content; any edit revokes; revoke available via command when no pending files.
- Untrusted VS Code workspace: project-layer rules/metrics are not loaded and not queued as pending; granting workspace trust triggers reload.
- `globalState` key `aiEngineerCoach.ruleTrust.v1`; legacy raw-path approvals read as fallback; Windows paths case-folded for canonical key.
- Pending warning copy explicitly warns DSL expressions could be malicious. Approval QuickPick shows sha256 prefix and whether file was modified since prior approval.

### Detection state and errors

- "Not evaluated" is distinct from clean: card shows red border + `Not evaluated: <error>`, detail shows `Status: NOT EVALUATED` + `Total`, description `Not evaluated: <error>`, and group score/findings in Anti-Patterns tab are marked Incomplete (see [10. Anti-Patterns](./10-anti-patterns.md)).
- Rules with `requiresIdeContext: true` are omitted from previews when harness filter is active and not `Local Agent*`/`Xcode`; they still appear in the rule list (preview undefined → card shows 0 flagged/0 total/0% clean border; detail defaults to CLEAN/0). Covered by `rule-harness-gating` tests.
- Test Rule always runs with `skipIdeDetectors: false`, independent of harness filter, and marks rule as personal in the parsed copy; only the detect pipeline runs (a `# Filter` section or `metric:` doesn't count as detection logic; a rule without match/check matches empty emission in pipeline for real detection but Test/Save pre-check refuses it so it can never be saved/triggered accidentally).
- Host may declare invalid DSL in a rule that passes frontmatter parse; execution error becomes `evaluationError` in previews and `error` in Test Rule rather than breaking the page.
- AI generation validation requires `scan:`, `match:`, `check:` blocks; `hasDetectionLogic` only requires `match:` or `check:` — a generated rule lacking `scan:` triggers a retry but would still be usable if retries fail (default scan derived from scope).

### LLM gating, timeouts, privacy

- `generateRule` and `explainOccurrence` are LLM methods with 300 s RPC timeout; other rule RPCs use 120 s.
- Host `callLlm` selects the Copilot model, retries transient failures within `COPILOT_REQUEST_BUDGET_MS`, and redacts credential-shaped substrings from all messages; Explain includes `UNTRUSTED_DATA_GUARD`.
- Availability: `getCapabilities` sets root `llm-unavailable`; `.llm-only` elements hidden. Editor Test/Save/DSL Reference/Coverage/Help work without LLM. AI Generate remains visible and silently produces a template fallback if Copilot is unavailable (README documents fallback); AI prompt viewer always available.
- The webview AI prompt viewer content differs from the host's actual `GENERATE_RULE_SYSTEM_PROMPT` (viewer lacks the reference examples/Key Patterns). Note discrepancy.

### Known discrepancies between code and docs (trust code)

| Topic | Docs (`docs/content/improve/rule-editor.md`, README, AUTHORING_RULES) | Code observation |
|---|---|---|
| Rule generation when LLM unavailable | "Rule generation falls back to a starter template" | Confirmed; UI shows normal success status, no unavailable hint |
| Personal rule auto-trust on save | Task expectation / comment in `classifyRuleWritePath` mentions auto-trust for personal rules | Not implemented: neither personal nor project save auto-approves; both require explicit trust review on reload. `isPersonal` unused |
| Rule count / rule groups | 45 rules across all five practice groups; context-management rules described | 45 files total with 0 in context-management; context-management has no score card/findings section in UI (native checks only) |
| Coverage heatmap location | "Back on the Anti-Patterns page, the coverage heatmap shows..." | Heatmap is a modal opened from the Rules tab `Coverage` button on the same page |
| AI Builder button naming | Legacy docs/AI Builder | Merged UI uses inline AI Assist bar (`Generate`, `?`) inside the editor modal; no standalone AI Builder button |
| Rule Layers help "N rules loaded" | Implies loaded count | Counts `.md` files on disk in the directory, including pending/unapproved files |
| Search placeholder "name, group, or tag" | Says search by tag/group | Matches name, id, tags only (group display name not searched; tags not lowercased) |
| Rule detail group/IDE context | Legacy detail showed group pill and "Requires IDE context" | Merged detail omits both |
| `page-antipatterns-editor-form.ts` | Referenced by task brief | File absent; form logic lives in `rule-form-markdown.ts` |
| AI prompt modal | "View the prompt sent to AI" | Shows shorter webview prompt than host's actual generation prompt |
| `saveRule` failures | Editor alerts "Failed to save: ..." | Only RPC rejections alert; in-band `{ok:false, error}` responses are ignored by the client |

### Accessibility / keyboard notes

- Native buttons, inputs, selects, textareas, range sliders, `<details>`; tooltips via `title`.
- Rule cards are clickable `<div>`s (not focusable buttons; no keyboard activation handler observed); modals are `<div class="rule-source-modal">` without `role="dialog"`, `aria-modal`, focus trap, or Escape-to-close handler; close only via ×/Cancel buttons.
- Tabs (`ap-tab`, `rule-editor-tab`, `dsl-tab`) are `<button>`s without ARIA tab roles.
- AI input supports Enter to generate.
- Sparklines/histograms are SVG with `<title>` tooltips on bars/points but no text alternatives beyond adjacent labels; value spans update live for sliders.

### Empty / loading / error states summary

| State | Where | Displayed |
|---|---|---|
| Rules list empty | Rules tab | No group sections, no empty message; stats Total 0 / Triggered 0 |
| Search matches nothing | Rules tab | All cards and group sections hidden via `display:none`; no "no results" message |
| Pending files exist | Rules tab | Yellow banner with count, up to 5 entries + "+N more", Review & Approve |
| Rule preview failed | Card / detail | "Not evaluated: <error>" red; detail Status NOT EVALUATED |
| Source not found/empty/rejected | Editor results area | `Error: This rule's source didn't load, so it can't be tested or saved: <message>` or `No rule "<id>" was found.`; Save/Test disabled |
| Draft without detection logic | Test / Save | Inline error or alert with exact NO_DETECTION_LOGIC copy; no RPC |
| Blank markdown on Save/Test | Editor | Silent return |
| Test in progress | Editor | Button disabled "Testing..."; loading message on first run |
| Test API error | Editor results | `Error: <message>` red block |
| Generate in progress | Editor | Button disabled "Generating..."; status "AI is generating your rule..." |
| Generate failed (RPC reject) | Editor | Status "Failed: <message>" error style; button restored |
| Generate LLM unavailable in host | Editor | Fallback template returned; displayed as generated rule with success status |
| Coverage loading/error/empty | Coverage modal | "Loading..." → "Computing coverage..."; "Error: <message>"; "No rules triggered in the current filter range."; "No workspace data available." |
| DSL reference loading/failure | DSL Reference | Spinner; "Failed to load DSL reference. Please close and try again." (retries on next open) |
| Parser coverage/preview failure | DSL Reference → Parser Coverage | "Failed to load parser coverage data." / "Failed to load preview data."; "No harness data found." / "No sample data available." |
| Layer directory missing | Help modal | "Directory not found" / "Not applicable" / "N rule(s) loaded" |
| Editor closed/reopened while RPC pending | All async editor flows | Stale answers dropped silently (no UI change) |
| Save RPC pending then page/editor changes | Save | Late success does not close new editor or alert; late rejection does not alert if page changed |

## Recreation Checklist

- [ ] Add Rules tab to Anti-Patterns page with count badges, toolbar (DSL Reference, Coverage, ? Help, + New Rule), stats pills Total/Triggered, search + Local only filter, pending banner, grouped cards in fixed group order with triggered counts.
- [ ] Fetch `getRuleEditor(filter)` alongside `getAntiPatterns(filter)` on page load/filter change; render cards with name, severity badge, source badge, summary description, stats (flagged/total/rate) or "Not evaluated: error", weekly mini-histogram, status border colors.
- [ ] Implement rule detail view (Back, Edit Source, meta ID/Scope/Version/File, preview pills incl. NOT EVALUATED, preview description/examples, editable threshold inputs calling updateRuleThreshold + getRulePreview with stale guard, When Triggered, How to Improve, Tags) and re-open detail after page save when rule still exists.
- [ ] Implement editor modal with Form and Source tabs, exact field ids/labels/options/defaults/placeholders, read-only lock for sections inside detect block, two-way sync, and merge semantics that write only changed fields and preserve unknown frontmatter/sections/tests, normalize CRLF→LF, enforce `match:`/`check:` detection-logic pre-check with exact alert/error copy, and keep new-rule template defaults.
- [ ] Implement Save Rule path: host parse/path validation, write to personal dir or existing local rule file, safeId sanitization, in-memory registration, no auto-trust; client alert on rejection, close + page re-render on success; decide whether to surface `{ok:false}` errors (code currently ignores).
- [ ] Implement Test Rule: live `testRuleLive` against filtered data, loading/triggered/clean/error states, threshold sliders with range rules, draft-only override patching of last thresholds block, stale-response dropping.
- [ ] Implement AI Generate: prompt bar, Generate button states, status messages, prompt slug fallback for Rule ID, host validation retry loop (2 attempts + final), code-fence cleanup, template fallback on failure, AI System Prompt viewer; account for host vs viewer prompt discrepancy.
- [ ] Implement Coverage modal with `getRuleCoverage`: legend/scale, rule × workspace grid with pinned headers/rule/total columns, color intensity by max, totals, error/empty states.
- [ ] Implement Rule Layers Help modal with per-layer status and copy; note disk-count vs loaded-count nuance.
- [ ] Implement DSL Reference modal (lazy load, four tabs, field search, function groups, metrics, parser coverage matrix/preview with lazy loads and error/empty states); link to Rule Playground doc for full schema catalog.
- [ ] Implement pending banner and trust flow integration: reviewLocalRules RPC → VS Code command prompt/QuickPick; SHA-256 content approvals in globalState, edits revoke, workspace trust gates project layer, no auto-approve on save.
- [ ] Gate LLM-only controls via `llm-unavailable` class without rebuilding page; keep Why? hidden and AI Generate fallback behavior; preserve drafts across capability changes.
- [ ] Preserve keyboard/accessibility behavior of native controls and `<details>`; note gaps (non-focusable cards, no dialog semantics/Escape handling) if parity is desired.
