# 16. Learning Center

> **Section:** Level Up → Learning tab
> **Route key:** `level-up` (Level Up shell tab id `learning`)
> **Source files:** `src/webview/page-experiments.ts`, `src/webview/app.ts`, `src/webview/dashboard-shell.ts`, `src/webview/capabilities.ts`, `src/webview/page-learning.ts`, `src/webview/page-learning-state.ts`, `src/webview/page-learning-templates.ts`, `src/webview/page-learning-snake.ts`, `src/webview/panel-request-service.ts`, `src/webview/panel-llm.ts`, `src/webview/panel.ts`, `src/webview/panel-rpc.ts`, `src/core/analyzer-flow.ts`, `src/core/analyzer-dashboard.ts`, `src/core/analyzer-production.ts`, `src/core/analyzer-workflows.ts`, `src/core/helpers.ts`, `src/webview/styles-learning.css`, `docs/content/level-up/learning.md`
> **Host availability:** VS Code webview only. Requires host capability `llm: true` (GitHub Copilot Auto model available). Canvas host renders the shell without Level Up (`includeLevelUp: false`) and reports `getCapabilities → { host: 'canvas', llm: false }`. In VS Code the nav item is hidden while `llm` is false and navigation to `level-up` is redirected to `dashboard`.

## Overview

The Learning Center is a personalized upskilling program built from the developer's actual Copilot usage. It offers three LLM-generated learning activities (coding quiz, "Slop or Not" code-comparison game, and "Did You Know?" facts), a sidebar with recommended web resources, focus tips derived from flow analytics, knowledge gaps derived from quiz topic performance, a learning path queue, and a Snake mini-game reward unlocked by a 5-answer streak.

It sits inside the tabbed **Level Up** page (tab order: **Learning**, **Achievements**, **SDLC**, **Share**). Everything the user has done (stats, cached LLM results, selections, snake high score) is persisted in the VS Code webview state (`acquireVsCodeApi().getState()/setState()`), not in browser `localStorage`.

### Level Up tab shell (shared by pages 16–19)

- Route key `level-up`; sidebar link `<a data-page="level-up">Level Up</a>` under the **Improve** group, wrapped in `<li class="llm-only">`. `app.ts` `renderPage` dispatches `case 'level-up'` to `renderLevelUp(content, currentFilter)` inside `withErrorBoundary('Level Up', …)`.
- Feature flags live in webview state key `experiments`, one boolean per key in `EXPERIMENT_KEYS = ['achievements','learning','sdlc','shareCard']`. **Every flag defaults to `true`** (`saved[key] !== false`). No UI exists to turn a feature off; a disabled tab shows an enable prompt.
- Active tab is persisted in webview state key `activeLabTab` (default `'learning'`; unknown values fall back to `'learning'`). `setLabTab(tabId)` is exported to preselect a tab before navigation (no caller in the current code).
- Tab definitions (order = display order):
  | Tab id | Label | Icon | Experiment key | Badge id |
  |---|---|---|---|---|
  | `learning` | Learning | `SVG.brain` | `learning` | `lu-badge-learning` |
  | `achievements` | Achievements | `SVG.trophy` | `achievements` | `lu-badge-achievements` |
  | `sdlc` | SDLC | `SVG.refresh` | `sdlc` | `lu-badge-sdlc` |
  | `share` | Share | `SVG.share` | `shareCard` | — |
- Each tab button has `data-lab-tab`; active tab receives `lab-tab-active`; disabled tab receives `lab-tab-disabled` plus an `OFF` badge instead of its count badge.
- Disabled-tab enable prompt renders the experiment card (`data-experiment=<key>`): icon, tag, title, description, and a checkbox toggle labelled **Disabled**. Checking it calls `setExperiment(key, true)`, updates local state, removes `OFF`, dispatches `CustomEvent('experiments-changed')`, and renders the tab.
- Experiment metadata (`EXPERIMENTS`):
  | Key | Title | Tag | Description |
  |---|---|---|---|
  | `achievements` | Achievement System | Fun | Unlock fun milestones on your path to becoming a true AI Engineer. Track how many times you've "rewritten the Linux kernel" in LoC, earn dinosaur badges for using legacy tech, and more. |
  | `learning` | Learning System / Focus Helper | Learn | While the AI agent works, sharpen your skills with coding riddles, quizzes, and a personalized skill tree. Earn a Snake game reward after a 5-answer streak. Recommendations from the web included. |
  | `sdlc` | Agentic SDLC Tracker | Process | Measure how well you leverage the Agentic Software Development Lifecycle: agent-powered reviews, cloud agents for issue delegation, AI triage workflows, and more. |
  | `shareCard` | Share Card | Social | Generate a personalized stats card with your streaks, achievements, and AI coding stats. Download as an image to share with your team. |
- Tab badge counts (populated once per `renderLevelUp`, fire-and-forget; hidden when value falsy/0):
  - Learning: `learningState.solved` (number solved quizzes).
  - Achievements: number of keys in `achievementState.unlockDates`.
  - SDLC: count of `mcpServers` with `isSdlcRelevant: true` from `rpc('getSdlcToolAnalysis', filter)` (note: the handler reads `params.filter`, so this badge call effectively ignores date filters).
  - Share: no numeric badge.

## Layout and Regions

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  [🧠 Learning] [🏆 Achievements (n)] [↻ SDLC (n)] [↗ Share]   (lab-tab-bar)  │
├──────────────────────────────────────────────────────────────────────────────┤
│  🎓 Learning Center                                                          │
│  Your AI-personalized upskilling program, built from your actual Copilot...  │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Correct] [Incorrect] [Accuracy] [Streak / Best] [Difficulty] [Learning Path]│
├──────────────────────────────────────────────────────────────────────────────┤
│ (optional) 🔥/🐍 streak banner + [Play]   (shown when streak >= 3 / >= 5)    │
├───────────────────────────────────────────────┬──────────────────────────────┤
│ Language: [TypeScript] [Python] ...           │ Learning Path (if any)       │
│ Projects: [projA] [projB] ...                 │   lang → concept list ×      │
│                                               │   [Clear All]                │
│ ▣ Coding Challenge / "{Lang} Challenge"  [m]  │ Knowledge Gaps (if any)      │
│   placeholder / quiz card / shimmer / error   │   concept p/t in lang        │
│                                               │ Recommended Resources        │
│ ▣ Slop or Not                     [c/t]       │   [Load Resources] / links   │
│   placeholder / comparison round / done       │ Did You Know?                │
│                                               │   [Generate Tips] / facts    │
│                                               │ Focus Tips (if suggestions)  │
│                                               │ Rewards → Snake Game card    │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

Region list:
1. **Hero** – graduation-cap icon, title "Learning Center", subtitle "Your AI-personalized upskilling program, built from your actual Copilot usage. The skill tree adapts to your languages, dependencies, and projects -- so everything you learn is directly applicable to your work. Explore freely, but pass quizzes to level up."
2. **Stats strip** – six tiles (see Data Displayed).
3. **Streak / reward banner** – conditional on `streak`.
4. **Context bar** – Language pills (single-select) and Projects pills (multi-select).
5. **Main column** – Quiz section (`#quiz-section`) and "Slop or Not" section (`#cr-section`).
6. **Sidebar** – Learning Path, Knowledge Gaps, Recommended Resources, Did You Know?, Focus Tips, Rewards.
7. **Snake game view** – replaces the entire tab content when Play is clicked.

## Controls and Fields

### Context bar
| Field/Control | Type | Default | Options/Validation | Behavior/Notes |
|---|---|---|---|---|
| Language pills | Button group (single select), `.learn-lang-pill[data-lang]` | First language auto-selected on first load (if any); stored `selectedLanguage` | Derived from `getCodeProduction().byLanguage` labels: excludes `unknown`, `other`, `text`, `plaintext`, `binary`; aliases merged; top 12 by AI LoC | Clicking sets `selectedLanguage`, marks pill active, removes other active language pills, ensures `langProgress[lang]`, saves state, re-renders sidebar/gaps/stats, resets Quiz and Slop or Not to placeholders, updates quiz title to `{Lang} Challenge`. If a saved language disappears from data it is reset to `null` then auto-selection picks the first. No deselect-to-null control. |
| Project pills | Button group (multi-select), `.learn-project-pill[data-project]` | `selectedProjects: []` (all projects used in prompts) | Top 20 workspaces from `getWorkspaceBreakdown()` labels (sorted by request count desc); section hidden when none | Clicking toggles membership in `selectedProjects`, active class, saves state. Used as `workspaces` in Code Comparison, Did You Know, Resources, and quiz `customGoals`. |

Language label normalization: `py/python→Python`, `js/javascript→JavaScript`, `ts/typescript→TypeScript`, `rb/ruby→Ruby`, `cs/csharp→C#`, `cpp→C++`, `rs/rust→Rust`, `go/golang→Go`, `kt/kotlin→Kotlin`, `sh/bash/zsh→Shell`, `yml/yaml→YAML`; LOC summed per canonical label. Source order is preserved from `getCodeProduction` (already sorted by AI LoC desc).

### Quiz section
| Control | Type | Default | Validation | Behavior |
|---|---|---|---|---|
| Generate Quiz (`#quiz-generate-btn`) | Button (primary, brain icon) | Disabled unless `selectedLanguage` is set | Requires language | Clears `cachedQuizKey`, saves state, calls `loadQuizAsync`. Placeholder text: with language "Generate {Lang} coding challenges."; without "Pick a language above, then generate." |
| Choice buttons (`.learn-quiz-choice[data-choice]`) | Buttons | Enabled until answered | 4 choices (enforced by host validation) | Click selects choice; all buttons disabled; correct choice gets `learn-quiz-choice-correct`; wrong picked choice gets `learn-quiz-choice-wrong`; updates stats/state/concept progress; shows feedback |
| Skip (`.learn-quiz-skip`) | Button (secondary, arrow icon) | — | — | Advances to next question without changing stats/streak/difficulty |
| Next (`.learn-quiz-next`) | Button in feedback | — | — | Advances to next question |
| More Challenges (`#quiz-more-btn`) | Button on completion card | Shown after last question | — | Clears `cachedQuizKey`, saves, generates a new quiz |
| Retry / Generate (`.learn-quiz-error`/empty state) | Button | Shown on error/empty | — | Error Retry retries same call (without clearing cache); empty "No quizzes generated." + **Generate** clears cache and retries |

### Slop or Not section
| Control | Type | Default | Validation | Behavior |
|---|---|---|---|---|
| Play Slop or Not (`#cr-generate-btn`) | Button (primary, code icon) | Disabled unless `selectedLanguage` set | Requires language | Clears `cachedCodeReviewKey`, saves, loads rounds. Placeholder: with language "Spot the slop in {Lang} code."; without "Pick a language above, then spot the slop." |
| Snippet cards A / B (`.learn-cr-snippet[data-pick]`) | Clickable `<div>` | Active until one picked | — | Records answer (see Interactions); disables both, marks `learn-cr-winner` on correct snippet and `learn-cr-loser` on wrong pick; updates score badge; shows feedback |
| Next (`.learn-cr-next`) | Button in feedback | — | — | Advances to next round or completion card |
| New Round (`#cr-more-btn`) | Button on completion card | — | — | Clears cache, saves, generates new rounds |
| Retry (`#cr-retry-btn`) | Button | Shown on error/empty | — | Error Retry retries without clearing cache; empty "No comparisons generated." + **Retry** clears cache |

### Sidebar controls
| Control | Type | Behavior |
|---|---|---|
| Remove concept (`×`, `.learn-queue-remove[data-concept][data-lang]`) | Icon button, title "Remove" | Removes `{lang, conceptId}` from `learningPath`, recomputes `focusedConcepts` from remaining entries, saves, re-renders sidebar/gaps/stats |
| Clear All (`#clear-focus-btn`) | Button (secondary, small) | Clears `learningPath` and `focusedConcepts`, saves, re-renders sidebar/gaps/stats |
| Load Resources (`#resources-generate-btn`) | Button (secondary, refresh icon) | Clears `cachedResourceKey`, saves, calls `generateLearningResources` |
| Generate Tips (`#dyk-generate-btn`) | Button (secondary, lightbulb icon) | Clears `cachedDidYouKnowKey`, saves, calls `generateDidYouKnow` |

Note: `addToLearningPath()` exists in state module but is never called by any UI in the current build; there is no skill-tree/concept-picker UI. Therefore the Learning Path and Focus Tips sections stay empty in normal use (unless state was pre-populated), and quiz/resource prompts receive empty focus arrays.

### Snake Reward controls
| Control | Type | Behavior |
|---|---|---|
| Play (`#play-snake-btn`) | Button in reward bar (only when `streak >= 5` at render) | Sets `state.snakeUnlocked = true`, saves, replaces tab content with Snake game |
| Canvas (`#snake-canvas`) | `<canvas width=320 height=320 tabindex="0">` | Auto-focused; Arrow keys change direction (cannot reverse directly: Up only if `dir.y===0`, etc.); Space restarts only when game over; `preventDefault()` on keydown |
| Back (`#snake-back`) | Button (secondary, arrow-left) | Clears game interval and calls `renderLearning(container, {})` (reloads Learning with an empty filter, discarding the global date filter) |

## Data Displayed

### Stats strip (state-derived, persisted)
| Tile label | Value | Formula / format | Color |
|---|---|---|---|
| Correct | `solved` | Integer | green |
| Incorrect | `failed` | Integer | red |
| Accuracy | `Math.round(solved / (solved + failed) * 100)%` | 0% when no attempts | blue |
| Streak / Best | `${streak}/${bestStreak}` | Integers | yellow |
| Difficulty | `currentDifficulty` | `easy` \| `medium` \| `hard`; default `medium` | green / yellow / red respectively |
| Learning Path | `learningPath.length` | Integer (max 15 enforced only by unused `addToLearningPath`) | default |

All stats start at zero (`DEFAULT_LEARNING_STATE`).

### Streak banners
- `streak >= 5`: reward bar with snake icon, text **"5-answer streak! You earned a Snake game break."**, and **Play** button.
- `3 <= streak < 5`: fire bar text **"{streak}-answer streak! {5 - streak} more for a reward."**
- These banners are built during page render; answering a question only updates stat tiles via `updateStats` and does not re-render the banner, so the banner appears on the next render (tab switch/reload/return from snake).

### Quiz question card
Fields displayed: difficulty badge (`question.difficulty`, styled `learn-quiz-diff-{easy|medium|hard}`), topic text, position `index+1/questions.length`, question text, 4 choice buttons, Skip button, feedback panel (`Correct!` / `Wrong`, explanation, Next). Completion card: check icon, **"Round complete!"**, **More Challenges** button.

Host-normalized question shape (`QuizQuestion`): `question: string`, `choices: string[4]`, `correctIndex: 0..3`, `explanation: string`, `difficulty: 'easy'|'medium'|'hard'`, `topic: string` (defaults `'general'`; difficulty defaults to requested difficulty).

### Slop or Not round card
| Field | Display |
|---|---|
| Category badge | `performance` (yellow), `safety` (red), `readability` (blue), `correctness` (green), `security` (red), fallback blue; rendered lowercase as returned |
| Difficulty | `round.difficulty` (easy/medium/hard style) |
| Progress | `${index+1}/${rounds.length}` |
| Title | `round.title` |
| Snippets | Two side-by-side `<pre><code>` panels labelled A and B, "VS" between |
| Prompt | "Which one isn't slop?" |
| Feedback | Correct: "Correct! Snippet {betterSnippet} is better." + explanation; Wrong: "Not quite Snippet {betterSnippet} is better." + explanation; Next button |
| Header score badge (`#cr-score`) | `${codeReviewCorrect}/${codeReviewTotal}` |
| Completion card | "Round complete! You picked the better code {codeReviewCorrect} out of {codeReviewTotal} times ({pct}%)." where `pct = Math.round(correct/total*100)` (0 if total 0), and **New Round** |

Host-normalized round shape (`CodeComparisonRound`): `snippetA`, `snippetB`, `betterSnippet: 'A'|'B'`, `title`, `category` (one of 5, default `readability`), `explanation`, `difficulty` (default requested), `language` (default first requested language or `'code'`).

### Recommended Resources
- Links rendered as `<a href=url target="_blank" title=reason class="learn-resource-link">` with external-link icon and `title` text. `type` field returned by host is not shown.
- Empty array renders "No resources generated."; error renders "Could not generate resources.".

### Did You Know?
- Each fact card shows category icon, `fact.fact`, and `fact.project`.
- Category icon map: `performance→zap`, `api→code`, `pitfall→warning`, `config→gear`, `debug→microscope`, anything else→lightbulb.
- Empty array renders "No facts generated."; error renders "Could not generate tips.".

### Knowledge Gaps
Derived from `langProgress`: for each language and matched concept where `failed > passed` and `passed + failed > 0`, shows `conceptName` and `{passed}/{total} in {lang}` (red), limited to first 6 entries. Only populated for concepts matched from quiz topics (see Business Rules).

### Focus Tips
`flowState.suggestions.slice(0, 4)` rendered with lightbulb icon; section hidden when empty. Suggestions come from `FlowAnalyzer.getFlowState()` (human-typed prompts only; sessions need ≥3 timed typed requests):
- Peak hour: "Your deepest flow tends to happen around {H}:00 (score {S}). Block this time for uninterrupted work." (if max hourly score > 0).
- Short blocks: if days whose longest block <30 min and >2 blocks exceed 30% of flow days: "{n} days had no work block longer than 30 minutes. Meeting-heavy days fragment flow. Try batching meetings."
- Fragmented: if fragmented sessions >30%: "{n} sessions were fragmented (long pauses between prompts). Close distractions — Slack, email, tabs — during coding sessions."
- Slow follow-up: if sessions with median follow-up >120 s >20%: "{n} sessions had >2 minute median follow-up time. Pre-plan your next prompt while the agent works."
- Overall score: `<45` low-score tip; `>=70` "Strong flow patterns detected…".
- Deep days: if deep-flow day percentage <30%: "Only {pct}% of your days reach deep flow. Aim for at least 3 deep-flow days per week."
- Analyzer returns at most 5 suggestions; UI shows 4.

### Rewards card
Sidebar card "Snake Game": if `snakeUnlocked` true shows `High score: {snakeHighScore}`, else "Get 5 correct in a row". `snakeUnlocked` is set only when the user clicks Play (not when the streak reaches 5).

## Interactions

### Page load
- **Trigger:** Select Level Up → Learning (or first render of `renderLevelUp`).
- **Behavior:** `renderLearning(container, filter)` clears any prior snake interval. If the tab has no `.learn-page`, renders `LoadingScreen` with message **"Loading learning system..."**. Then in parallel calls:
  1. `getCodeProduction(filter)` → language pills,
  2. `getFlowState(filter)` → Focus Tips,
  3. `getWorkspaceDeps({})` → unique package dependency names (first 30; from dependencies + devDependencies of up to 10 most recently active resolvable workspaces),
  4. `getWorkspaceBreakdown(filter)` → top 20 workspace names for Projects pills.
- Computes languages (excluded/merged/sliced 12), resets invalid selection, auto-selects first language, saves state. Renders main markup plus restores cached sections:
  - Quiz shown at question 0 only if `cachedQuizKey === q:${selectedLanguage ?? langs.join(',')}|${focusNames.join(',')}|${difficulty}` and `cachedQuizzes.length > 0`; else placeholder.
  - Slop or Not restored at round 0 only if key `cr:${langs.join(',')}|${difficulty}` matches and cache non-empty; else placeholder.
  - Resources restored if key `r:${langs.join(',')}|${gap strings}|${focusNames}` matches and cache non-empty; else button.
  - Did You Know restored if key `dyk:${langs.join(',')}|${workspaces.join(',')}` matches and cache non-empty; else button.
- **Failure:** If any of the four initial RPCs rejects, the async render rejects and `withErrorBoundary('Level Up', …)` displays "⚠️ Failed to render Level Up / {message} / Try reloading the dashboard (Ctrl+Shift+P → "AI Engineer Coach: Reload Data")".

### Generate quiz
- **Trigger:** Click **Generate Quiz**.
- **Behavior:** Requires selected language (button disabled otherwise). Clears quiz cache key, saves, shows shimmer placeholder with text "Generating personalized {difficulty} challenges…" (brain icon). Calls webview cache helper: if matching cache exists returns it, else RPC `generateLearningQuiz` with params:
  - `languages: [selectedLanguage]` (or all language labels if none),
  - `topics: focusNames`, `focusSkills: focusNames`,
  - `difficulty`, `solved`, `failed`,
  - `solvedSamples: solvedSamples.slice(-5)`, `failedSamples: failedSamples.slice(-5)`,
  - `packageDeps: uniqueDeps` (≤30),
  - `customGoals: ["Deep dive into {selectedLanguage}: {focusNames.join(', ') || 'advanced topics'}" + (selectedProjects.length ? " (projects: ...)" : "")]`.
- **Host validation:** `getQuizRequestContext` caps `languages` 10, `topics` 10, `difficulty` valid else `'easy'`, `solved`/`failed` number else 0, `solvedSamples` 5, `failedSamples` 5, `focusSkills` 10, `packageDeps` 30, `customGoals` 5, `leitnerBox` number else 0, `reviewTopics` 10 (UI never sends leitnerBox/reviewTopics).
- **LLM prompt:** System prompt (see `buildQuizSystemPrompt`): senior developer creating realistic coding challenges; **exactly 3** multiple-choice questions, **exactly 4 choices** each with one correct answer; realistic coding scenarios with short 2–6 line snippets; not package trivia; good types debug/predict/fix/choose/identify; difficulty guidance easy/medium/hard; 1–2 sentence practical explanation; `topic` should match a focus skill. Optional sections: spaced repetition (only if leitnerBox>0; never from UI), ecosystem context (packageDeps), custom learning goals, skill points invested (focusSkills), solved/failed sample questions (last 5, passed through `spotlight()` whitespace replacement), followed by `UNTRUSTED_DATA_GUARD`. JSON response contract `{"items":[{question,choices,correctIndex,explanation,difficulty,topic}]}`. User prompt: developer profile (languages, topics, solved/failed, difficulty, key dependencies first 15, focus areas) and "Generate 3 {difficulty} interview-style questions tailored to this developer's actual stack."
- **Schema (`SCHEMA_QUIZ` name `quiz_questions`):** strict structured output requiring all six fields, enum difficulty, additionalProperties false.
- **Host normalization:** accepts array or `{items}`; filters to entries with string `question`, array `choices` of exactly 4, numeric `correctIndex` 0–3, string `explanation`; slices to 3; coerces choices via text; difficulty invalid → requested; topic empty → `'general'`.
- **Success:** caches questions and key, shows question 1, wires handlers.
- **Edge:** Host can return zero valid questions (e.g. all filtered); UI shows "No quizzes generated." + **Generate** button.
- **Failure:** RPC error (LLM failure, invalid JSON after 3 attempts, 120 s RPC timeout) renders warning icon + error message + **Retry** button.

### Answer a quiz question
- **Trigger:** Click one of the 4 choices.
- **Behavior:** Marks choice correct/wrong visually. If correct: `solved++`, `streak++`, `bestStreak = max(bestStreak, streak)`, pushes question text to `solvedSamples` (cap 20, FIFO); if `streak >= 5 && currentDifficulty === 'easy'` → `medium`; if `streak >= 10 && currentDifficulty === 'medium'` → `hard`. If wrong: `failed++`, `streak = 0`, pushes to `failedSamples` (cap 20), if `currentDifficulty === 'hard'` → `medium`.
- **Concept progress:** Only when `selectedLanguage` set: match `q.topic.toLowerCase()` against concepts for that language (custom cached skill tree or `DEFAULT_CONCEPTS`) where `name` lower equals topic, `id === topic`, `name` includes topic, or topic includes `name`; first match increments `passed` or `failed` in `langProgress[selectedLanguage][conceptId]`.
- **Persistence:** `saveState(state)` after every answer. Stat tiles refresh via `updateStats`. Feedback shows Correct!/Wrong + explanation + Next.
- **Sidebar note:** Knowledge Gaps and Learning Path are not refreshed by answering; they recompute on next sidebar-triggering action (language change/remove/clear) or page render.

### Skip a question
- **Trigger:** Click **Skip**.
- **Behavior:** Advances index; no stats change; on last question renders completion card and wires **More Challenges** with a new quiz request after cache invalidation.

### Slop or Not round
- **Trigger:** Click **Play Slop or Not** (requires language) or **New Round**.
- **Behavior:** Shows shimmer skeleton and text "Generating slop or not rounds…". RPC `generateCodeComparison` params: `languages` (`[selectedLanguage]` or all), `packageDeps: uniqueDeps`, `difficulty: currentDifficulty`, `seenTopics: codeReviewSeenTopics` (max 20 titles, oldest dropped), `workspaces: selectedProjects or top 20 workspaces` (host ignores `workspaces`).
- **Host validation/LLM:** caps languages 10, packageDeps 30, seenTopics 10; difficulty string else `'medium'`. Prompt asks for **exactly 3** rounds, two 4–12 line snippets accomplishing same task, one subtly better, plausible working code, subtle differences, lives from given languages and dependencies; kinds list (time complexity, memory, race conditions, error handling, mutability, API misuse, security, readability, off-by-one, type safety); difficulty guidance; avoid seen topics; JSON contract with fields; `UNTRUSTED_DATA_GUARD` on system prompt. Schema `SCHEMA_CODE_REVIEW` name `code_comparison_rounds` strict. Filters rounds requiring non-empty string snippetA/snippetB, betterSnippet A|B, string title/explanation; slices 3; category invalid → `readability`; difficulty invalid → requested; language → String(round.language || first language || 'code').
- **Pick behavior:** Clicking snippet: `codeReviewTotal++`; if pick equals `betterSnippet`, `codeReviewCorrect++`; adds `round.title` to `codeReviewSeenTopics` if unseen (cap 20); saves state; updates header `correct/total`; disables both snippets; shows winner/loser classes; feedback with explanation and Next.
- **Completion:** After last round's Next, shows completion summary and **New Round**.
- **Cache:** `cachedCodeReview` + `cachedCodeReviewKey` saved; reuse when languages+difficulty match and cache non-empty.
- **Failure/empty:** RPC failure → warning icon + error message + **Retry** (does not clear cache key but cache was not populated); zero rounds → "No comparisons generated." + **Retry** (clears cache key).

### Load Resources
- **Trigger:** Click **Load Resources**.
- **Behavior:** Clears `cachedResourceKey`, saves. Language list = filtered to `selectedLanguage` (fallback to all if empty); effective workspaces = selected projects else top 20; gaps strings = `${concept} (${lang})` from `computeGaps`; focusNames from focused concepts. Cache key `r:${effectiveLangs.join(',')}|${gaps.join(',')}|${focusNames.join(',')}`. Shows three shimmer bars if cache miss. RPC `generateLearningResources` params `{ languages: effectiveLangs.map(label), gaps, focusConcepts: focusNames, packageDeps: uniqueDeps, workspaces: effectiveWorkspaces }`.
- **Host validation/LLM:** caps languages 10, gaps 10, focusConcepts 10, packageDeps 20, workspaces 10. Prompt: senior engineering mentor; **exactly 6** real verified internet resources (official docs, well-known courses, GitHub repos 1k+ stars, reputable tutorials); personalized to stack/deps; prioritize official docs/repos/tutorials; no invented URLs; mix docs/interactive tutorials/repos/video/practice; prioritize gaps and focus concepts; tailor to active projects; 1-sentence reason; profile block; JSON `{"items":[{title,url,type,reason}]}`; `UNTRUSTED_DATA_GUARD`; schema `SCHEMA_RESOURCES` name `learning_resources`. Validation: title and url strings with `url.startsWith('https://')` only; slices 6; type default `'Resource'`, reason default `''`.
- **Success:** saves cache, renders links. **Failure:** UI catch renders "Could not generate resources." (host posts `{error, resources: []}`; RPC rejects on `error`).

### Generate Did You Know tips
- **Trigger:** Click **Generate Tips**.
- **Behavior:** Clears `cachedDidYouKnowKey`, saves. Languages selected or all; effective workspaces selected projects else top 20; cache key `dyk:${langs.join(',')}|${effectiveWorkspaces.join(',')}`. Renders three shimmers on cache miss. RPC `generateDidYouKnow` params `{languages, packageDeps: uniqueDeps, workspaces: effectiveWorkspaces, seenFacts: didYouKnowSeenFacts}`.
- **Host validation/LLM:** caps languages 10, packageDeps 30, workspaces 10, seenFacts 20. Prompt: **exactly 5** short surprising/lesser-known actionable facts tied to stack/projects; each references dependency/language feature/project; include project/dependency name; mix categories performance/api/pitfall/config/debug; not generic; 1–2 sentences; project field names related workspace/dependency; avoid seen facts; context lines; JSON `{"items":[{fact,project,category}]}`; `UNTRUSTED_DATA_GUARD`; schema `SCHEMA_DID_YOU_KNOW` name `did_you_know_facts`. Validation: non-empty string fact and string project; slices 5; category invalid → `'api'`.
- **Success:** saves facts+key, appends new fact texts to `didYouKnowSeenFacts` (dedup by exact text, cap 30 FIFO), saves, renders. Adding to seen list occurs on generation even if served later from cache.
- **Failure:** "Could not generate tips.".

### Play Snake reward
- **Trigger:** Click **Play** in 5-answer streak bar.
- **Behavior:** Saves `snakeUnlocked: true`; renders Snake view: heading "Snake Reward" with snake icon, text "Earned by getting 5 correct answers in a row. Arrow keys to play.", `High Score: {state.snakeHighScore}`, `Score: 0`, canvas 320×320, **Back** button.
- **Game mechanics:** 20×20 grid, 16 px cells, tick every 120 ms; snake starts at `{10,10}` length 1 moving right; food random non-snake cell; eating increments score and grows snake, otherwise pops tail; wall or self collision ends game; overlay "Game Over!" + "Score: N  |  Press Space to restart"; high score updates and saves only at game end if score exceeds stored high score; Space resets state while game over; arrow keys ignore direct reversal; colors background `#0d1117`, grid `#21262d`, food `#f85149`, snake green gradient.
- **Exit:** Back clears interval, invokes `renderLearning(container, {})` (note: reloads with empty date filter, not the original filter). Also clears interval on `window` `unload`; `renderLearning` clears stored `__snakeInterval`.

## API and Data Dependencies

| Host RPC / analyzer method / external endpoint | Trigger | Params | Returns | Notes |
|---|---|---|---|---|
| `getCapabilities` → `probeLlm` (`vscode.lm.selectChatModels` Auto selector, 3 s timeout) | Dashboard load | none | `{host:'vscode', llm:boolean}` | Gates Level Up nav and navigation; pushed later via `capabilities` message on flips. Probe errors return `true` (inconclusive treated available). |
| `getCodeProduction` → `ProductionAnalyzer.getCodeProduction(filter)` | Learning load | `DateFilter` | `{summary, byLanguage:{labels, aiLoc, userLoc}, …}` | Uses labels + aiLoc; analyzer returns top 15 languages sorted by AI LoC desc. Counts code blocks and edit-telemetry LoC across all turns. |
| `getFlowState` → `FlowAnalyzer.getFlowState(filter)` | Learning load | `DateFilter` | `{overallFlowScore, avgFollowUpSec, avgBlockMin, deepFlowDays, totalDays, suggestions, …}` | Human-typed turns only; suggestions list for Focus Tips. |
| `getWorkspaceDeps` → `PanelRequestService.handleGetWorkspaceDeps` | Learning load | `{}` (limit optional, default 10, max 20) | `{deps:[{workspace, dependencies[], devDependencies[]}]}` | Reads `package.json` of workspaces resolved via `workspace.json`/`workspace.yaml`/`package.json`; sorted by latest session activity; returns `{deps:[]}` when parse result missing. Canvas stub returns empty. |
| `getWorkspaceBreakdown` → `DashboardAnalyzer.getWorkspaceBreakdown(filter)` | Learning load | `DateFilter` | `{labels, values}` | Top 20 workspace names by request count. |
| `generateLearningQuiz` → `handleGenerateLearningQuiz` (`callLlmJson` + `SCHEMA_QUIZ`) | Generate Quiz / More Challenges | See interaction; caps above | `{questions: QuizQuestion[]}` (max 3) | LLM via VS Code Language Model API (GitHub Copilot Auto); RPC timeout 120 s (method is not in `LLM_METHODS`); host LLM deadline 120 s (`COPILOT_REQUEST_BUDGET_MS`); errors posted as RPC error. |
| `generateCodeComparison` → `handleGenerateCodeComparison` (`SCHEMA_CODE_REVIEW`) | Play Slop or Not / New Round | `languages, packageDeps, difficulty, seenTopics, workspaces` (workspaces ignored) | `{rounds: CodeComparisonRound[]}` (max 3) | 120 s RPC timeout; callLlmJson retries up to 3 attempts, drops structured output on retry, repairs JSON. |
| `generateLearningResources` → `handleGenerateLearningResources` (`SCHEMA_RESOURCES`) | Load Resources | `languages, gaps, focusConcepts, packageDeps, workspaces` | `{resources: CachedResource[]}` (max 6) | URLs restricted to `https://`; error includes `{resources: []}`. |
| `generateDidYouKnow` → `handleGenerateDidYouKnow` (`SCHEMA_DID_YOU_KNOW`) | Generate Tips | `languages, packageDeps, workspaces, seenFacts` | `{facts: DidYouKnowFact[]}` (max 5) | Categories validated; seen facts passed back to avoid repeats. |
| `getCapabilities`/`openExternal`/`exportSummary` | Not used by this tab directly | — | — | See [17-achievements.md](./17-achievements.md), [18-agentic-sdlc.md](./18-agentic-sdlc.md), [19-share.md](./19-share.md), [25-summary-export.md](./25-summary-export.md) |
| LLM infrastructure `callLlmJson` (`panel-llm.ts`) | All 4 learning generators | messages + schema | parsed JSON | Redacts credential-shaped substrings via `redactSecrets`; selects Auto model; strict JSON schema response_format; on failure retries up to 2 times (3 attempts total), strips markdown fences/comments, repairs quote/control-char/trailing-comma issues, balances truncated JSON, appends a "respond ONLY with valid JSON" nudge on parse/empty failure; empty reply error "GitHub Copilot returned an empty response. Try again."; final invalid JSON message "LLM returned invalid JSON after 3 attempts. Please try again."; cancellation propagates. |

### Persisted learning state (webview state key `learningState`)
All fields from `DEFAULT_LEARNING_STATE` / `getState()`: `solved:0`, `failed:0`, `streak:0`, `bestStreak:0`, `solvedSamples:[]`, `failedSamples:[]`, `currentDifficulty:'medium'`, `snakeUnlocked:false`, `snakeHighScore:0`, `totalQuizTimeMs:0` (unused in UI), `quizCount:0` (unused in UI), `selectedLanguage:null`, `focusedConcepts:[]`, `learningPath:[]`, `langProgress:{}`, `cachedQuizzes:[]`, `cachedQuizKey:''`, `cachedResources:[]`, `cachedResourceKey:''`, `cachedSkillTrees:{}`, `cachedCodeReview:[]`, `cachedCodeReviewKey:''`, `codeReviewCorrect:0`, `codeReviewTotal:0`, `codeReviewSeenTopics:[]`, `cachedDidYouKnow:[]`, `cachedDidYouKnowKey:''`, `didYouKnowSeenFacts:[]`, `selectedProjects:[]`.

`DEFAULT_CONCEPTS` (14 concepts used when no cached skill tree): `syntax` Syntax & Idioms (tier 0), `data-structs` Data Structures (0), `control-flow` Control Flow (0), `error-handling` Error Handling (1, prereq control-flow), `type-system` Type System (1, syntax), `modules` Modules & Packages (1, syntax), `async` Async & Concurrency (2, error-handling), `generics` Generics & Metaprogramming (2, type-system), `testing` Testing & QA (2, modules), `performance` Performance (3, async+data-structs), `patterns` Design Patterns (3, type-system+modules), `security` Security (3, error-handling+modules), `architecture` System Architecture (4, patterns+async), `internals` Language Internals (4, performance+generics).

## Page Relationships

- **From:** Sidebar **Level Up** → Learning tab; persisted `activeLabTab` returns to Learning; `setLabTab('learning')` helper (unused).
- **To:** Level Up tabs [17-achievements.md](./17-achievements.md), [18-agentic-sdlc.md](./18-agentic-sdlc.md), [19-share.md](./19-share.md). External web resource links open via `target="_blank"` anchors (webview/CSP allows https).
- **Data coupling:** Shares global date/workspace/harness filter from sidebar `currentFilter` on initial load; Share tab exports current filter. `getCodeProduction` also feeds Achievements summary stats and the Share card; `getFlowState` also feeds the Share card flow score; `getWorkflowOptimization` shares WorkflowAnalyzer with orphan page-workflows (not routed in `app.ts`, exposed via chat tool `aiEngineerCoach_workflows`). `page-insights.ts` and `page-workflows.ts` exist but are not reachable from the webview router; `getInsights` is exposed only through RPC/chat tool `aiEngineerCoach_insights`.

## Business Rules and Edge Cases

- **LLM gating:** Level Up (including this tab) requires capability `llm`. Default capability before probe is `{host:'vscode', llm:true}`; `getCapabilities` failure keeps default. When `llm` false, sidebar nav hidden via `.llm-unavailable .llm-only {display:none}`, and `navigateTo('level-up')` redirects to `dashboard`.
- **Filter changes:** Changing workspace/harness/date in the sidebar re-renders the current page (`renderPageLater(currentPage)`); for an active tab this re-runs `renderLearning` with new filter. The snake Back handler explicitly passes `{}` so it loses the current filter.
- **Difficulty adaptation:** medium by default; easy→medium at 5-streak (correct answers); medium→hard at 10-streak; hard→medium on any wrong answer; streak resets to 0 on wrong. Difficulty used for next generation; current quiz continues with its existing questions.
- **Streak/reward rules:** reward bar at ≥5 only appears on render; `snakeUnlocked` set only via Play; high score saved only when game ends with a new high score; `streak` does not reset after playing snake, so reward bar stays while streak ≥5.
- **Quiz skip:** Skip does not reset streak or count as failure.
- **Concept matching:** substring matching in both directions with lowercase; unmatched topic is ignored for gap tracking. `langProgress` keyed by selected language label (canonical alias label).
- **Caching:** caches persist across sessions in webview state; keys ignore selected projects for quiz and docs (`customGoals`/workspaces not part of quiz cache key; didYouKnow key includes workspaces; resources key includes gaps/focus/languages but not selected projects; code review key only languages+difficulty). Restored cached quiz/code-review always starts at index 0.
- **Host request caps:** arrays truncated as listed; handler `difficulty` for quiz defaults invalid to `'easy'`; code comparison invalid difficulty defaults `'medium'`; `getWorkspaceDeps` default limit 10, max 20; `generateLearningResources` packageDeps cap 20 (UI sends up to 30, host slices 20); `generateDidYouKnow` seenFacts cap 20 (state stores up to 30).
- **Prompt-injection defense:** Every learning prompt ends with `UNTRUSTED_DATA_GUARD` (developer content—prompt examples, dependency/workspace names—treated as untrusted data; whitespace in `spotlight()` snippets replaced with `^`). All messages redacted for credential-shaped substrings before leaving to Copilot.
- **Privacy:** Learning content generation sends selected language names, project/workspace names, first 30 dependency names, quiz sample questions (last 5 solved/failed), seen fact texts, and focus concepts to GitHub Copilot Auto model via VS Code LM API only when user clicks Generate/Load/Play buttons. Nothing is sent automatically on page load (page load RPCs are local analyzers). Webview state stays local.
- **Loading/error/empty states:** Initial loading screen; shimmer loaders for quiz/CR/resources/facts; empty messages and retry buttons as listed; page-level fatal errors via error boundary with Reload Data hint; RPC timeout 120 s for all four LLM learning calls (not in `LLM_METHODS`, whose 300 s timeout applies only to `generateRule`, `explainOccurrence`, `generateSkillContent`).
- **Network calls:** Only the local VS Code host makes outbound calls, to the GitHub Copilot language model API; resources are displayed as links (not fetched by the webview).
- **Accessibility/keyboard:** Tab bar uses native `<button>` elements; pills/choices/skip/next are native buttons (focusable). Snake canvas has `tabindex="0"` and is auto-focused, arrow keys and Space handled; no ARIA labels/roles on canvas or quiz sections; no keyboard shortcuts other than snake; external resource links rely on native link behavior; feedback is inserted into DOM without live-region announcement (not evidenced).
- **Dead/unwired code notes:** `addToLearningPath`, `cachedSkillTrees` population, `totalQuizTimeMs`, `quizCount`, `saveState` fields for skill trees have no UI wiring in this build; the "skill tree" mentioned in hero/docs is not rendered. `setLabTab` unused. `Snake` `snakeUnlocked` is not cleared.
- **Docs discrepancies:** `docs/content/level-up/learning.md` says the skill tree adapts and "pass quizzes to level up"; code has no tree/add UI. Docs mention filtering by "CSS, JSON" etc.; code shows whatever languages come from `getCodeProduction` top 12 (excluding unknown/other/text/plaintext/binary), without a fixed list. Docs say "Completing streaks and quizzes unlocks mini-games"; code only unlocks via Play button after 5-answer streak (no other minigame).

## Recreation Checklist

1. Build Level Up shell with route key `level-up`, 4 tabs, persisted `activeLabTab`, `experiments` flags default true, enable prompt, badges, LLM gating (nav `llm-only`, redirect when `!llmAvailable()`), canvas exclusion.
2. Load Learning data from 4 local RPCs; derive languages (exclusions + alias merge + top 12) and auto-select; show 6 stat tiles from persisted state.
3. Implement Learning state persistence in webview state (`learningState`) with defaults listed; render sidebar sections conditionally.
4. Implement quiz generate flow with exact params, caching key, shimmer, error/empty/retry, question card with Skip/choices/feedback/Next, scoring, difficulty/streak rules, concept matching.
5. Implement Slop or Not flow with exact params, caching, round card, pick scoring/winner/loser, seen topics, completion + New Round.
6. Implement Resources and Did You Know loaders with caching keys, links/facts rendering, icons, error/empty states, seen-facts tracking.
7. Implement Focus Tips from `getFlowState().suggestions` (render first 4).
8. Implement Snake reward view after 5-answer streak Play click (grid, keys, scoring, high score persistence, Back with `{}` filter behavior).
9. Wire host handlers `generateLearningQuiz`, `generateCodeComparison`, `generateLearningResources`, `generateDidYouKnow`, `getWorkspaceDeps` with validation/caps, schemas, prompts, retries, error handling.
10. Verify with `src/webview/page-learning-templates.test.ts` (escaped resource link, completion state 3/4=75%, choices/Skip rendering, keyed quiz card) and e2e harness flows manually.
