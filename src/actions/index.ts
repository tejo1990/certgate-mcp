import {
  ALL_PLATFORMS,
  auditMilestoneBudgets,
  evaluatePlatformCertChecklist,
  normalizePlatforms,
  validateLocalizationSafety,
  verifyWaiverChain,
  type LocaleEntryInput,
  type PlatformId
} from '../engine';
import {
  appendProjectWaiver,
  getProjectState,
  seedDemoProjectState
} from '../storage/certStore';
import { syncProjectStateWithJira } from '../jira/liveSync';

interface ForgeActionContext {
  accountId?: string;
  cloudId?: string;
  principal?: {
    accountId?: string;
  };
}

function parsePlatformsParam(raw: unknown): PlatformId[] {
  if (Array.isArray(raw)) {
    return normalizePlatforms(raw.map(String));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed) as unknown[];
      return normalizePlatforms(parsed.map(String));
    }
    return normalizePlatforms(
      trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
  }
  return [...ALL_PLATFORMS];
}

function parseLocaleEntriesParam(raw: unknown): LocaleEntryInput[] {
  if (Array.isArray(raw)) {
    return raw as LocaleEntryInput[];
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed as LocaleEntryInput[];
    }
  }
  throw new Error(
    'localeEntriesJson must be a JSON array of { key, maxChars?, translations: { en, ko, ja, de } } objects.'
  );
}

function parseLocalesList(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    return raw.map(String).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

export async function auditMilestoneBudgetsAction(payload: {
  projectKey: string;
  fixVersion?: string;
  targetPlatforms?: string | string[];
}) {
  const projectKey = payload.projectKey?.trim().toUpperCase() || 'GAME';
  const kvsState = await getProjectState(projectKey);
  const fixVersion = payload.fixVersion?.trim() || kvsState.fixVersion;
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey,
    fixVersion,
    kvsState
  });
  const targetPlatforms = payload.targetPlatforms
    ? parsePlatformsParam(payload.targetPlatforms)
    : state.targetPlatforms;

  const result = auditMilestoneBudgets({
    projectKey,
    fixVersion,
    targetPlatforms,
    baseline: { ...state.baseline, fixVersion },
    tickets: state.tickets
  });

  return {
    ...result,
    jiraSync: syncMeta,
    note:
      state.tickets.length === 0
        ? 'No budget entries found in Jira or Forge KVS yet. Invoke seed-demo-milestone or add budget labels (e.g. vram:+160mb, ota:+92mb) to Jira issues.'
        : undefined
  };
}

export async function evaluatePlatformCertChecklistAction(payload: {
  projectKey: string;
  fixVersion?: string;
  platforms?: string | string[];
}) {
  const projectKey = payload.projectKey?.trim().toUpperCase() || 'GAME';
  const kvsState = await getProjectState(projectKey);
  const fixVersion = payload.fixVersion?.trim() || kvsState.fixVersion;
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey,
    fixVersion,
    kvsState
  });
  const platforms = payload.platforms
    ? parsePlatformsParam(payload.platforms)
    : state.targetPlatforms;

  const checklist = evaluatePlatformCertChecklist({
    projectKey,
    fixVersion,
    platforms,
    evidence: state.evidence,
    waivers: state.waivers
  });

  const chainCheck = verifyWaiverChain(state.waivers);
  return {
    ...checklist,
    jiraSync: syncMeta,
    waiverChainIntegrity: chainCheck
  };
}

export async function validateLocalizationSafetyAction(payload: {
  issueKey: string;
  projectKey?: string;
  localeEntriesJson?: string | LocaleEntryInput[];
  requiredLocales?: string | string[];
  sourceLocale?: string;
}) {
  const issueKey = payload.issueKey?.trim().toUpperCase();
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  let entries: LocaleEntryInput[];
  if (payload.localeEntriesJson !== undefined && payload.localeEntriesJson !== '') {
    entries = parseLocaleEntriesParam(payload.localeEntriesJson);
  } else {
    const inferredProject =
      payload.projectKey?.trim().toUpperCase() || issueKey.split('-')[0] || 'GAME';
    const state = await getProjectState(inferredProject);
    entries = state.localeSamplesByIssue[issueKey] ?? [];
    if (entries.length === 0) {
      throw new Error(
        `No stored localization entries for ${issueKey}. Supply localeEntriesJson or seed demo data first.`
      );
    }
  }

  return validateLocalizationSafety({
    issueKey,
    sourceLocale: payload.sourceLocale || 'en',
    requiredLocales: parseLocalesList(payload.requiredLocales),
    entries
  });
}

export async function logCertWaiverAction(
  payload: {
    projectKey: string;
    fixVersion: string;
    ruleId: string;
    rationale: string;
    expiresAt?: string;
  },
  context?: ForgeActionContext
) {
  const projectKey = payload.projectKey?.trim().toUpperCase() || 'GAME';
  // Security invariant: derive approver identity strictly from authenticated Forge invocation context
  // (never trust caller-supplied approverAccountId payloads to prevent audit-ledger spoofing).
  const approverAccountId =
    context?.accountId?.trim() || context?.principal?.accountId?.trim() || '';
  if (!approverAccountId) {
    throw new Error(
      'Authenticated Atlassian accountId in Forge invocation context is required to sign a certification waiver.'
    );
  }

  const { waiver, state } = await appendProjectWaiver({
    projectKey,
    fixVersion: payload.fixVersion,
    ruleId: payload.ruleId,
    approverAccountId,
    rationale: payload.rationale,
    expiresAt: payload.expiresAt?.trim() || undefined
  });

  return {
    status: 'WAIVER_RECORDED',
    waiver,
    totalWaiversInChain: state.waivers.length,
    chainIntegrity: verifyWaiverChain(state.waivers)
  };
}

export async function seedDemoMilestoneAction(payload: { projectKey?: string }) {
  const projectKey = payload.projectKey?.trim().toUpperCase() || 'GAME';
  const state = await seedDemoProjectState(projectKey);
  const budgets = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: state.baseline,
    tickets: state.tickets
  });
  const cert = evaluatePlatformCertChecklist({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    platforms: state.targetPlatforms,
    evidence: state.evidence,
    waivers: state.waivers
  });

  return {
    status: 'DEMO_SEEDED',
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    ticketCount: state.tickets.length,
    budgetVerdict: budgets.overallVerdict,
    certVerdict: cert.overallVerdict,
    budgetDigest: budgets.auditDigest,
    certDigest: cert.auditDigest
  };
}
