export type PlatformId =
  | 'PS5'
  | 'XBOX_SERIES'
  | 'SWITCH'
  | 'IOS'
  | 'STEAM_DECK';

export const ALL_PLATFORMS: readonly PlatformId[] = [
  'PS5',
  'XBOX_SERIES',
  'SWITCH',
  'IOS',
  'STEAM_DECK'
] as const;

export type GateVerdict = 'CERT_PASS' | 'CERT_WARN' | 'CERT_REJECT_RISK';
export type MetricStatus = 'PASS' | 'WARN' | 'FAIL';
export type CertEvidenceStatus = 'VERIFIED' | 'IN_PROGRESS' | 'MISSING' | 'FAILED';

export interface PlatformBudgetCap {
  platform: PlatformId;
  displayName: string;
  vramCapMb: number;
  ramCapMb: number;
  unifiedMemoryCapMb?: number;
  otaPackageCapMb: number;
  shaderVariantCap: number;
  warnThresholdRatio: number;
  notes: string;
}

export interface MilestoneBaselineBudget {
  projectKey: string;
  fixVersion: string;
  baseVramMb: number;
  baseRamMb: number;
  basePackageSizeMb: number;
  baseShaderVariants: number;
}

export interface TicketBudgetEntry {
  issueKey: string;
  summary: string;
  fixVersion: string;
  vramDeltaMb: number;
  ramDeltaMb: number;
  packageSizeDeltaMb: number;
  shaderVariantDelta: number;
  targetPlatforms?: PlatformId[];
  certRuleEvidence?: Record<string, CertEvidenceStatus>;
  confluenceSignoffUrls?: Record<string, string>;
  updatedAt: string;
}

export interface BudgetMetricReport {
  metric: 'vramMb' | 'ramMb' | 'unifiedMemoryMb' | 'packageSizeMb' | 'shaderVariants';
  label: string;
  unit: 'MB' | 'variants';
  baseline: number;
  deltaTotal: number;
  projectedTotal: number;
  hardCap: number;
  headroom: number;
  utilizationRatio: number;
  status: MetricStatus;
  topOffenders: Array<{
    issueKey: string;
    summary: string;
    delta: number;
  }>;
}

export interface PlatformBudgetAudit {
  platform: PlatformId;
  displayName: string;
  verdict: GateVerdict;
  metrics: BudgetMetricReport[];
  breachedMetrics: string[];
  warnedMetrics: string[];
}

export interface MilestoneBudgetAuditInput {
  projectKey: string;
  fixVersion: string;
  targetPlatforms: PlatformId[];
  baseline: MilestoneBaselineBudget;
  tickets: TicketBudgetEntry[];
}

export interface MilestoneBudgetAuditResult {
  projectKey: string;
  fixVersion: string;
  evaluatedTicketCount: number;
  overallVerdict: GateVerdict;
  platforms: PlatformBudgetAudit[];
  topOffenderSummary: Array<{
    issueKey: string;
    summary: string;
    vramDeltaMb: number;
    ramDeltaMb: number;
    packageSizeDeltaMb: number;
    shaderVariantDelta: number;
  }>;
  auditDigest: string;
}

export interface CertRuleDefinition {
  ruleId: string;
  platform: PlatformId;
  authority: 'SONY_TRC' | 'XBOX_XR' | 'NINTENDO_LOTCHECK' | 'APPLE_IOS' | 'VALVE_STEAM_DECK';
  title: string;
  requirement: string;
  requiresConfluenceSignoff: boolean;
  severity: 'MANDATORY' | 'STUDIO_RELEASE_GATE';
}

export interface CertEvidenceLink {
  ruleId: string;
  fixVersion?: string;
  status: CertEvidenceStatus;
  jiraIssueKeys: string[];
  confluenceSignoffUrl?: string;
  notes?: string;
}

export interface CertWaiverRecord {
  waiverId: string;
  projectKey: string;
  fixVersion: string;
  ruleId: string;
  approverAccountId: string;
  rationale: string;
  createdAt: string;
  expiresAt?: string;
  previousHash: string;
  recordHash: string;
}

export type RuleEvaluationState =
  | 'PASS'
  | 'WAIVED'
  | 'BLOCKED_MISSING'
  | 'BLOCKED_IN_PROGRESS'
  | 'BLOCKED_FAILED'
  | 'BLOCKED_MISSING_SIGNOFF';

export interface CertRuleEvaluation {
  ruleId: string;
  platform: PlatformId;
  authority: CertRuleDefinition['authority'];
  severity: CertRuleDefinition['severity'];
  title: string;
  state: RuleEvaluationState;
  linkedIssueKeys: string[];
  confluenceSignoffUrl?: string;
  waiverId?: string;
  remediation: string;
}

export interface PlatformCertAudit {
  platform: PlatformId;
  verdict: 'CERT_PASS' | 'CERT_REJECT_RISK';
  totalRules: number;
  passedRules: number;
  waivedRules: number;
  blockedRules: number;
  readinessRatio: number;
  evaluations: CertRuleEvaluation[];
}

export interface CertChecklistInput {
  projectKey: string;
  fixVersion: string;
  platforms: PlatformId[];
  evidence: CertEvidenceLink[];
  waivers?: CertWaiverRecord[];
  evaluatedAt?: string;
}

export interface CertChecklistResult {
  projectKey: string;
  fixVersion: string;
  overallVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK';
  waiverChainValid: boolean;
  platforms: PlatformCertAudit[];
  blockingRules: CertRuleEvaluation[];
  auditDigest: string;
}

export interface LocaleEntryInput {
  key: string;
  maxChars?: number;
  translations: Record<string, string>;
}

export interface LocalizationViolation {
  key: string;
  locale: string;
  code:
    | 'MISSING_KEY'
    | 'EMPTY_VALUE'
    | 'PLACEHOLDER_MISMATCH'
    | 'NEWLINE_PARITY_MISMATCH'
    | 'UNBALANCED_MARKUP'
    | 'UI_OVERFLOW_HARD_CAP'
    | 'UI_EXPANSION_CEILING_EXCEEDED';
  severity: 'CRITICAL' | 'WARNING';
  message: string;
  expected?: string;
  actual?: string;
}

export interface LocalizationAuditInput {
  issueKey: string;
  sourceLocale?: string;
  requiredLocales?: string[];
  defaultExpansionCeiling?: number;
  entries: LocaleEntryInput[];
}

export interface LocalizationAuditResult {
  issueKey: string;
  sourceLocale: string;
  requiredLocales: string[];
  checkedKeys: number;
  overallVerdict: GateVerdict;
  criticalCount: number;
  warningCount: number;
  violations: LocalizationViolation[];
  auditDigest: string;
}

export interface CertGateProjectState {
  projectKey: string;
  fixVersion: string;
  targetPlatforms: PlatformId[];
  baseline: MilestoneBaselineBudget;
  tickets: TicketBudgetEntry[];
  evidence: CertEvidenceLink[];
  localeSamplesByIssue: Record<string, LocaleEntryInput[]>;
  waivers: CertWaiverRecord[];
  seededDemo: boolean;
  updatedAt: string;
}
