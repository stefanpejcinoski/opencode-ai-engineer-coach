// Local, minimal, defensive mirrors of the server RPC payloads used by the GUI.
// Kept inside gui/ so the GUI compilation unit never imports from src/.

export interface WorkspaceInfo {
  id: string;
  name: string;
  recent?: boolean;
}

export interface StatsResult {
  totalSessions: number;
  totalWorkspaces: number;
  totalRequests: number;
}

export interface HostCapabilities {
  host: string;
  llm: boolean;
}

export interface DailyActivity {
  labels?: string[];
  values?: number[];
  loc?: number[];
  sessions?: number[];
  workspaces?: number[];
}

export interface WorkspaceBreakdown {
  labels?: string[];
  values?: number[];
}

export interface RuleFailure {
  ruleId?: string;
  ruleName?: string;
  group?: string;
  error?: string;
}

export interface RecommendationResult {
  checkId?: string;
  name?: string;
  category?: string;
  score?: number;
  status?: string;
  finding?: string;
  recommendation?: string;
}

export interface GroupScore {
  group: string;
  score: number;
  wowPct?: number;
  momPct?: number;
  topIssue?: string | null;
  improvements?: string[];
  patternCount?: number;
  failedRules?: RuleFailure[];
}

export interface AntiPattern {
  id: string;
  name: string;
  severity: string;
  group: string;
  occurrences: number;
  description?: string;
  suggestion?: string;
  examples?: string[];
  aggregate?: boolean;
}

export interface AntiPatternData {
  patterns?: AntiPattern[];
  totalOccurrences?: number;
  weeklyTrend?: { labels: string[]; counts: number[] };
  groupScores?: GroupScore[];
  failedRules?: RuleFailure[];
  curiosityTier?: string;
}

export interface WorkLifeBalanceResult {
  score?: number;
  totalRequests?: number;
  weekdayReqs?: number;
  weekendReqs?: number;
  weekendRatio?: number;
  timeDistribution?: { lateNight?: number; earlyMorning?: number; workHours?: number; evening?: number };
  hours?: number[];
  weekdayHours?: number[];
  weekendHours?: number[];
  avgStartHour?: number;
  avgEndHour?: number;
  avgSpanHours?: number;
  maxStreak?: number;
  maxBreak?: number;
  activeDays?: number;
  weeklyTrend?: { labels: string[]; weekday: number[]; weekend: number[] };
}

export interface WorkflowCluster {
  id?: string;
  label?: string;
  canonicalPrompt?: string;
  occurrences?: number;
  sessions?: number;
  workspaces?: string[];
  avgCorrectionTurns?: number;
  totalTurns?: number;
  cancelRate?: number;
  firstSeen?: string | null;
  lastSeen?: string | null;
  examples?: string[];
  skillDraft?: string;
}

export interface WorkflowOptimizationData {
  clusters?: WorkflowCluster[];
  totalRepetitions?: number;
  estimatedTimeSavedMins?: number;
  topWorkspaces?: { name: string; clusters: number }[];
}

export interface DashboardData {
  stats?: StatsResult;
  antiPatterns?: AntiPatternData;
  recommendations?: RecommendationResult[];
  dailyActivity?: DailyActivity;
  workspaceBreakdown?: WorkspaceBreakdown;
  workLifeBalance?: WorkLifeBalanceResult | null;
  workflows?: WorkflowOptimizationData | WorkflowCluster[] | null;
}

export interface CodeProductionSummary {
  totalAiLoc?: number;
  totalUserLoc?: number;
  totalLoc?: number;
  totalRemovedAiLoc?: number;
  totalNetAiLoc?: number;
  aiBlocks?: number;
  userBlocks?: number;
  aiRatio?: number;
}

export interface CodeProductionData {
  summary?: CodeProductionSummary;
  byLanguage?: { labels?: string[]; aiLoc?: number[]; userLoc?: number[] };
  dailyTimeline?: { labels?: string[]; aiLoc?: number[]; removedLoc?: number[]; userLoc?: number[] };
  byWorkspace?: { labels?: string[]; aiLoc?: number[]; userLoc?: number[] };
  dailyByWorkspace?: Record<string, number[]>;
  dailyRemovedByWorkspace?: Record<string, number[]>;
  dailyByModel?: Record<string, number[]>;
  dailyRemovedByModel?: Record<string, number[]>;
}

export interface TokenModelBreakdown {
  requests?: number;
  countedRequests?: number;
  partialRequests?: number;
  pendingRequests?: number;
  noDataRequests?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  credits?: number;
  missingPct?: number;
  finalizableRequests?: number;
}

export interface TokenTopRequest {
  timestamp?: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  credits?: number;
  status?: string;
  aggregationKind?: string;
  preview?: string;
  workspace?: string;
}

export interface TokenUsageData {
  totalCredits?: number;
  totalInputTokens?: number;
  totalOutputTokens?: number;
  totalCacheReadTokens?: number;
  totalCacheWriteTokens?: number;
  totalRequests?: number;
  countedRequests?: number;
  partialRequests?: number;
  pendingRequests?: number;
  noDataRequests?: number;
  finalizableRequests?: number;
  missingPct?: number;
  avgCreditsPerRequest?: number;
  avgCreditsPerDay?: number;
  costByModel?: Record<string, TokenModelBreakdown>;
  daily?: { labels?: string[]; credits?: number[]; cumulative?: number[]; byModel?: Record<string, number[]> };
  dailyTokensByWorkspace?: { labels?: string[]; byWorkspace?: Record<string, number[]> };
  dailyTokensByHarness?: { labels?: string[]; byHarness?: Record<string, number[]> };
  topRequests?: TokenTopRequest[];
}

export interface TokenBurndownData {
  currentMonth?: string;
  daysInMonth?: number;
  dayOfMonth?: number;
  budget?: number;
  consumed?: number;
  projected?: number;
  dailyConsumption?: { labels?: string[]; values?: number[]; cumulative?: number[] };
  projectedLine?: number[];
  budgetLine?: number[];
  status?: string;
  recommendation?: string;
  daysUntilExhaustion?: number | null;
  safeDailyBudget?: number;
  projectedOverage?: number;
  missingPct?: number;
  totalRequests?: number;
  countedRequests?: number;
  partialRequests?: number;
  pendingRequests?: number;
  noDataRequests?: number;
  finalizableRequests?: number;
  coverageByDay?: {
    complete?: number[];
    partial?: number[];
    pending?: number[];
    noData?: number[];
    missing?: number[];
  };
  byModel?: Record<string, { cumulative?: number[]; budget?: number }>;
}

export interface OutputData {
  codeProduction?: CodeProductionData;
  consumption?: unknown;
  tokenUsage?: TokenUsageData;
  burndown?: TokenBurndownData;
}

export interface HourlyDistribution {
  hours?: number[];
  byType?: Record<string, number[]>;
}

export interface HeatmapData {
  heatmap?: number[][];
  byType?: Record<string, number[][]>;
  focusHeatmap?: number[][];
}

export interface CalendarDay {
  date: string;
  requests: number;
  focusScore: number;
  dow?: number;
}

export interface CalendarActivityData {
  days?: CalendarDay[];
  maxRequests?: number;
}

export interface ProjectOverviewItem {
  workspaceName?: string;
  workspaceId?: string;
  totalRequests?: number;
  estimatedHours?: number;
  languages?: string[];
  timePattern?: string;
  topFiles?: string[];
  estimatedLoc?: number;
  gitPath?: string | null;
}

export interface ProjectOverviewData {
  projects?: ProjectOverviewItem[];
}

export interface PatternsData {
  hourlyDistribution?: HourlyDistribution;
  heatmap?: HeatmapData;
  calendarActivity?: CalendarActivityData;
  projectOverview?: ProjectOverviewData;
  workLifeBalance?: WorkLifeBalanceResult | null;
}

export interface CuriositySession {
  sessionId?: string;
  workspace?: string;
  name?: string;
  promptPreview?: string;
  date?: string;
  text?: string;
}

export interface CuriosityCounts {
  direct?: number;
  web?: number;
  repository?: number;
  action?: number;
}

export interface CuriosityData {
  counts?: CuriosityCounts;
  coverage?: Record<string, number>;
  sessions?: number;
  sessionCounts?: { human?: number; inquiry?: number; action?: number; mixed?: number };
  research?: Partial<Record<"web" | "repository" | "delegated", { turns?: number; sessions?: number; withinAction?: number; sessionSamples?: CuriositySession[] }>>;
  questionLedActions?: number;
  languages?: { language?: string; sessions?: number; inquirySessions?: number; files?: number; counts?: CuriosityCounts }[];
  balance?: {
    status?: string;
    tier?: string;
    workStatus?: string;
    investigationStatus?: string;
    activeDays?: number;
    warnings?: { id?: string; title?: string; recommendation?: string; activity?: string }[];
  };
  chains?: {
    total?: number;
    sustained?: number;
    exchanges?: number;
    examples?: { exchanges?: number; session?: CuriositySession; elapsedMs?: number }[];
  };
  repeated?: { text?: string; count?: number; sessions?: number; example?: CuriositySession }[];
}

export interface TimelineTurnWait {
  s: number;
  e: number;
  k?: string;
  a?: boolean;
  at?: number;
}

export interface TimelineTurn {
  t: number;
  d?: number;
  k?: string;
  sub?: number;
  comp?: boolean;
  cr?: number;
  tok?: number;
  id?: string;
  noDuration?: boolean;
  w?: TimelineTurnWait[];
}

export interface TimelineSessionRecord {
  id: string;
  name?: string;
  branch?: string;
  repo?: string;
  model?: string;
  parent?: number;
  via?: string | null;
  created?: number;
  turns?: TimelineTurn[];
  context?: TimelineTurn[];
  stops?: TimelineTurnWait[];
  ctx?: boolean;
}

export interface TimelineDataset {
  sessions?: TimelineSessionRecord[];
  forkedSessions?: number;
  from?: number;
  to?: number;
}

export interface ImageMoment {
  id?: string;
  timestamp?: number;
  date?: string;
  promptExcerpt?: string;
  responseExcerpt?: string;
  imageCount?: number;
  model?: string;
  workspace?: string;
  agent?: string;
  editedFiles?: string[];
  aiLoc?: number;
  turnNumber?: number;
  sessionTurns?: number;
  src?: string;
  imagePath?: string;
  url?: string;
}

export interface ImageStory {
  sessionId?: string;
  workspace?: string;
  date?: string;
  model?: string;
  totalImages?: number;
  totalAiLoc?: number;
  moments?: ImageMoment[];
}

export interface ImageGalleryData {
  moments?: ImageMoment[];
  stories?: ImageStory[];
  journeys?: { workspace?: string; totalAiLoc?: number; moments?: ImageMoment[] }[];
  qualityFlags?: { kind?: string; label?: string; description?: string; severity?: string; moments?: ImageMoment[] }[];
  summary?: {
    totalImages?: number;
    totalMoments?: number;
    totalSessions?: number;
    avgImagesPerMoment?: number;
    topWorkspace?: string;
    topModel?: string;
    dateRange?: string;
    dailyImages?: { date: string; count: number }[];
  };
}

export interface RuleSummary {
  id?: string;
  ruleId?: string;
  name?: string;
  group?: string;
  severity?: string;
  scope?: string;
  source?: string;
  description?: string;
  tags?: string[];
  triggered?: boolean;
  sourceFilePath?: string;
  thresholds?: Record<string, number>;
  evaluationError?: string;
}

export interface RuleTestResult {
  ok?: boolean;
  triggered?: boolean;
  occurrences?: number;
  total?: number;
  pct?: string;
  severity?: string;
  description?: string;
  suggestion?: string;
  examples?: string[];
  error?: string;
}

export interface CompiledRule {
  markdown?: string;
  valid?: boolean;
  usedLlm?: boolean;
  notes?: string[] | string;
  error?: string;
}

export interface FieldInfo {
  name: string;
  type?: string;
  description?: string;
  scope?: string;
  example?: string;
}

export interface FunctionInfo {
  name: string;
  signature?: string;
  description?: string;
  category?: string;
}

export interface MetricDefinition {
  id?: string;
  name?: string;
  scope?: string;
  tags?: string[];
  filterExpr?: string;
  aggregationExpr?: string;
  source?: string;
}

export interface PlaygroundReference {
  fields: FieldInfo[];
  functions: FunctionInfo[];
  metrics: MetricDefinition[];
}

export interface EvaluateResult {
  ok?: boolean;
  value?: unknown;
  matched?: number;
  total?: number;
  ratio?: number;
  pct?: string;
  examples?: string[];
  error?: string;
}

export interface ExplorerField extends FieldInfo {
  nonEmpty?: number;
  total?: number;
  fillRate?: number;
}

export interface ExplorerFieldsData {
  fields: ExplorerField[];
  requestCount?: number;
  sessionCount?: number;
}

export interface ExplorerDetail {
  error?: string;
  field?: FieldInfo;
  count?: number;
  stats?: { min?: number; max?: number; avg?: number; p25?: number; p50?: number; p75?: number } | null;
  histogram?: { label?: string; count?: number }[];
  trueCount?: number;
  falseCount?: number;
  trueRate?: number;
  uniqueCount?: number;
  topValues?: { value?: string; count?: number; pct?: number }[];
  avgLength?: number;
  emptyCount?: number;
  emptyRate?: number;
}

/* ---- Context Health ---- */

export interface ConfigFileInfo {
  relativePath?: string;
  kind?: string;
  lines?: number;
  chars?: number;
  sizeVerdict?: string;
  markdownIssues?: string[];
  lastModified?: number | null;
}

export interface WorkspaceConfigHealth {
  workspaceId?: string;
  workspaceName?: string;
  configFiles?: ConfigFileInfo[];
  hasInstructions?: boolean;
  hasPrompts?: boolean;
  hasAgents?: boolean;
  hasSkills?: boolean;
  hasHooks?: boolean;
  progressiveDisclosureScore?: number;
  instructionQualityScore?: number;
  suggestions?: string[];
  sessionCount?: number;
  requestCount?: number;
  lastActivity?: number | null;
  staleContext?: boolean;
  staleDays?: number | null;
}

export interface AgenticSignal {
  id?: string;
  label?: string;
  present?: boolean;
  weight?: number;
  detail?: string;
}

export interface ConfigHealthData {
  workspaces?: WorkspaceConfigHealth[];
  overallScore?: number;
  agenticReadiness?: { score?: number; signals?: AgenticSignal[] };
  suggestions?: string[];
  contextAntiPatterns?: AntiPattern[];
}

export interface CompositionSlice {
  category?: string;
  pct?: number;
  tokens?: number | null;
}

export interface BreakdownLike {
  slices?: CompositionSlice[];
  weighting?: string;
  samples?: number;
  avgPromptTokens?: number | null;
}

export interface ContextCompositionData {
  sources?: { source?: string; label?: string; breakdown?: BreakdownLike; toolHeavyPct?: number | null; avgToolDefinitionTokens?: number | null }[];
  workspaces?: { workspaceName?: string; label?: string; breakdown?: BreakdownLike }[];
  coverage?: { requestsWithData?: number; totalRequests?: number; sessionsWithData?: number; totalSessions?: number };
  toolHeavyThreshold?: number;
}

export interface WorkspaceContextScore {
  workspaceId?: string;
  workspaceName?: string;
  sessionCount?: number;
  requestsWithTokens?: number;
  avgPromptTokens?: number;
  maxPromptTokens?: number;
  avgUtilization?: number;
  peakUtilization?: number;
  saturation?: number;
  compactionCount?: number;
  score?: number;
  verdict?: string;
  windowSource?: string;
}

export interface ContextManagementData {
  overallScore?: number;
  estimatedContextWindow?: number;
  thresholds?: { optimalUtilization?: number; limitedUtilization?: number };
  workspaces?: WorkspaceContextScore[];
  trend?: { label?: string; avgUtilization?: number; compactions?: number }[];
  totalCompactions?: number;
  fullCompactions?: number;
  simpleCompactions?: number;
  sessionsWithTokenData?: number;
  totalSessions?: number;
  antiPatterns?: AntiPattern[];
  tips?: string[];
  composition?: ContextCompositionData;
}

export interface CacheTotals {
  calls?: number;
  input?: number;
  cacheRead?: number;
  cacheWrite?: number;
  uncached?: number;
  hitPct?: number | null;
  writePct?: number | null;
  uncachedPct?: number | null;
}

export interface PromptCacheData {
  attribution?: {
    label?: string;
    mainCalls?: number;
    breaks?: number;
    breaksPer100?: number;
    rebuiltTokens?: number;
    causes?: { key?: string; control?: string; breaks?: number; rebuiltTokens?: number; pctOfRebuilt?: number; costPct?: number | null }[];
    origins?: { origin?: string; tokens?: number; pct?: number }[];
    misses?: number;
  } | null;
  returnsWithoutCacheData?: { returns?: number; expiredReturns?: number } | null;
  models?: { model?: string; calls?: number; hitPct?: number | null; writePct?: number | null; breaksPer100?: number | null; ttlSeconds?: number | null }[];
  workspaces?: { workspaceName?: string; sessions?: number; calls?: number; hitPct?: number | null; breaks?: number | null; rebuiltTokens?: number | null; misses?: number; topCause?: string | null }[];
  topSessions?: { sessionId?: string; date?: string; workspaceName?: string; reporting?: string; calls?: number; hitPct?: number | null; breaks?: number | null; rebuiltTokens?: number | null; misses?: number; topCause?: string | null }[];
  tips?: string[];
  coverage?: { requestsWithData?: number; totalRequests?: number; sessionsWithData?: number; totalSessions?: number };
}

export interface TokenTypesSource {
  source?: string;
  label?: string;
  requests?: number;
  reasoning?: {
    basis?: string;
    main?: { outputTokens?: number; reasoningTokens?: number; sharePct?: number | null } | null;
    subagent?: { sharePct?: number | null } | null;
    byEffort?: { effort?: string; stream?: string; calls?: number; sharePct?: number | null }[];
  } | null;
  compaction?: {
    count?: number;
    automatic?: number;
    manual?: number;
    failed?: number;
    avgTokensBefore?: number | null;
    avgTokensAfter?: number | null;
    yieldPct?: number | null;
    withUsage?: number;
    inputTokens?: number;
    outputTokens?: number;
    shareOfMainInputPct?: number | null;
  } | null;
  subagents?: {
    runs?: number;
    totalTokens?: number;
    shareOfAllTokensPct?: number | null;
    byType?: { agentType?: string; runs?: number; totalTokens?: number; toolCalls?: number; durationMs?: number; cancelled?: number; background?: number }[];
  } | null;
  truncation?: { calls?: number | null; truncatedCalls?: number | null; filteredCalls?: number | null } | null;
  latency?: { model?: string; calls?: number; ttftP50Ms?: number | null; ttftP90Ms?: number | null; durationP50Ms?: number | null; durationP90Ms?: number | null }[] | null;
}

export interface TokenTypesData {
  sources?: TokenTypesSource[];
  tips?: string[];
  coverage?: { requests?: number; requestsWithData?: number };
}

export interface ContextHealthData {
  configHealth?: ConfigHealthData;
  contextManagement?: ContextManagementData;
  promptCache?: PromptCacheData;
  tokenTypes?: TokenTypesData;
  rangeAvailability?: unknown;
}

/* ---- Level Up ---- */

export interface FlowStateData {
  overallFlowScore?: number;
  avgFollowUpSec?: number;
  avgBlockMin?: number;
  deepFlowDays?: number;
  totalDays?: number;
  suggestions?: string[];
  weeklyTrend?: { labels?: string[]; scores?: number[] };
  hourlyFlow?: number[];
}

export interface InsightsData {
  learningVelocity?: { totalLanguagesEncountered?: number; totalNewLanguagesLearned?: number; topLanguages?: { language?: string; weekCount?: number }[] };
  intentClassification?: { distribution?: Record<string, number> };
  specDriven?: { specDrivenRate?: number; specDrivenCount?: number; totalSessions?: number };
  productionReview?: { reviewRatio?: number; totalAiLoc?: number; estimatedReviewedLoc?: number };
  sustainablePace?: { burnoutRisk?: string; alerts?: string[]; currentStreak?: number };
  promptMaturity?: { overallGrade?: string; score?: number; dimensions?: Record<string, number> };
  migrationReadiness?: { readinessScore?: number; missingFeatures?: { feature?: string }[] };
}

export interface WorkTypeEntry {
  type?: string;
  workType?: string;
  count?: number;
  occurrences?: number;
  pct?: number;
}

export interface LevelUpData {
  stats?: StatsResult;
  flowState?: FlowStateData;
  insights?: InsightsData;
  codeProduction?: CodeProductionData;
  workLifeBalance?: WorkLifeBalanceResult | null;
  dailyActivity?: DailyActivity;
  workflowOptimization?: WorkflowOptimizationData;
  antiPatterns?: AntiPatternData;
  workTypes?: Record<string, number> | WorkTypeEntry[];
  mcpServers?: SdlcMcpServer[];
  repos?: SdlcRepo[];
}

/* ---- Generation, catalog, trust, coverage & SDLC ---- */

export interface QuizQuestion {
  question?: string;
  choices?: string[];
  correctIndex?: number;
  explanation?: string;
  difficulty?: string;
  topic?: string;
}

export interface LearningResource {
  title?: string;
  url?: string;
  type?: string;
  reason?: string;
}

export interface CatalogItem {
  kind?: string;
  id?: string;
  title?: string;
  description?: string;
  category?: string;
  path?: string;
  url?: string;
  relevanceScore?: number;
  matchReasons?: string[];
}

export interface PendingRuleFile {
  filePath?: string;
  layer?: string;
  kind?: string;
  hash?: string;
  preview?: string;
}

export interface RuleLayerInfo {
  layer?: string;
  directory?: string;
  exists?: boolean;
  ruleCount?: number;
}

export interface ApprovedRuleFile {
  filePath?: string;
  approvedAt?: number;
}

export interface RuleTrustData {
  pending?: PendingRuleFile[];
  approved?: ApprovedRuleFile[];
  layers?: RuleLayerInfo[];
}

export interface RuleCoverageData {
  rules?: { id?: string; name?: string; group?: string }[];
  workspaces?: string[];
  matrix?: Record<string, Record<string, number>>;
  error?: string;
}

export interface ContextReviewFinding {
  category?: string;
  severity?: string;
  file?: string;
  finding?: string;
  suggestion?: string;
}

export interface ContextReviewResult {
  workspaceId?: string;
  workspaceName?: string;
  overallGrade?: string;
  overallScore?: number;
  categoryScores?: Record<string, number>;
  findings?: ContextReviewFinding[];
  summary?: string;
}

export interface ContextSessionDetail {
  sessionId?: string;
  date?: string;
  requestCount?: number;
  requestsWithTokens?: number;
  avgUtilization?: number;
  peakUtilization?: number;
  compactionCount?: number;
  score?: number;
  verdict?: string;
}

export interface WorkspaceContextSessions {
  workspaceName?: string;
  sessions?: ContextSessionDetail[];
}

export interface SdlcMcpServer {
  id?: string;
  label?: string;
  category?: string;
  toolCalls?: number;
  isSdlcRelevant?: boolean;
}

export interface SdlcRepo {
  workspaceId?: string;
  workspaceName?: string;
  rootPath?: string;
  isGitRepo?: boolean;
  branch?: string;
  hasAgentsMd?: boolean;
  hasPackageJson?: boolean;
  languages?: string[];
}
