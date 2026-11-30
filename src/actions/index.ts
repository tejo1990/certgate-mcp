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
import { assertJiraProjectAccess, syncProjectStateWithJira } from '../jira/liveSync';

interface ForgeActionContext {
  accountId?: string;
  cloudId?: string;
  principal?: {
    accountId?: string;
  };
}

function extractCallerAccountId(context: ForgeActionContext | undefined): string {
  // Security invariant (Atlassian Forge Rovo security guideline):
  // Trust ONLY the platform-signed 2nd handler parameter (`context.accountId` or
  // `context.principal.accountId`). NEVER read caller identity from untrusted `payload` /
  // `payload.context`, which can be influenced by LLM tool inputs or prompt injection.
  const candidates = [context?.accountId, context?.principal?.accountId];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return '';
}

function hasExplicitPlatformSelection(raw: unknown): boolean {
  if (Array.isArray(raw)) {
    return raw.length > 0;
  }
  return typeof raw === 'string' && raw.trim().length > 0;
}

function parsePlatformsParam(raw: unknown): PlatformId[] {
  if (Array.isArray(raw)) {
    return normalizePlatforms(raw.map(String));
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new Error(
          `Invalid JSON array for targetPlatforms: "${trimmed}". Provide comma-separated IDs (e.g. PS5,SWITCH,IOS) or a valid JSON string array.`
        );
      }
      if (!Array.isArray(parsed)) {
        throw new Error('targetPlatforms JSON value must be an array of platform IDs.');
      }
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

function parseBooleanFlag(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    return raw.trim().toLowerCase() === 'true';
  }
  return false;
}

function validateLocaleEntryArray(parsed: unknown): LocaleEntryInput[] {
  if (!Array.isArray(parsed)) {
    throw new Error(
      'localeEntriesJson must be a JSON array of { key, maxChars?, translations: { en, ko, ja, de } } objects.'
    );
  }
  if (parsed.length === 0) {
    throw new Error(
      'localeEntriesJson must contain at least one localization entry object (empty array is not allowed).'
    );
  }
  return parsed.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`localeEntriesJson[${idx}] must be an object with "key" and "translations".`);
    }
    const obj = item as Record<string, unknown>;
    if (typeof obj.key !== 'string' || obj.key.trim().length === 0) {
      throw new Error(`localeEntriesJson[${idx}].key must be a non-empty string.`);
    }
    if (
      !obj.translations ||
      typeof obj.translations !== 'object' ||
      Array.isArray(obj.translations)
    ) {
      throw new Error(
        `localeEntriesJson[${idx}].translations must be a key-value object mapping locale codes to strings.`
      );
    }
    const translations: Record<string, string> = {};
    for (const [loc, val] of Object.entries(obj.translations as Record<string, unknown>)) {
      if (typeof val !== 'string') {
        throw new Error(
          `localeEntriesJson[${idx}].translations["${loc}"] must be a string (got ${typeof val}).`
        );
      }
      translations[loc] = val;
    }
    let maxChars: number | undefined;
    if (obj.maxChars !== undefined) {
      if (typeof obj.maxChars !== 'number' || !Number.isFinite(obj.maxChars) || obj.maxChars <= 0) {
        throw new Error(`localeEntriesJson[${idx}].maxChars must be a positive finite number.`);
      }
      maxChars = obj.maxChars;
    }
    return {
      key: obj.key.trim(),
      maxChars,
      translations
    };
  });
}

function parseLocaleEntriesParam(raw: unknown): LocaleEntryInput[] {
  if (Array.isArray(raw)) {
    return validateLocaleEntryArray(raw);
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        'localeEntriesJson contains invalid JSON. Provide a valid JSON array of { key, maxChars?, translations } objects.'
      );
    }
    return validateLocaleEntryArray(parsed);
  }
  throw new Error(
    'localeEntriesJson must be a JSON array of { key, maxChars?, translations: { en, ko, ja, de } } objects.'
  );
}

function parseLocalesList(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
    return cleaned.length > 0 ? cleaned : undefined;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        throw new Error(
          `Invalid JSON array for requiredLocales: "${trimmed}". Provide comma-separated codes (e.g. en,ko,ja,de) or a valid JSON string array.`
        );
      }
      if (!Array.isArray(parsed)) {
        throw new Error('requiredLocales JSON value must be an array of locale codes.');
      }
      const cleaned = parsed.map((item) => String(item).trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned : undefined;
    }
    return trimmed
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return undefined;
}

export async function auditMilestoneBudgetsAction(payload?: {
  projectKey?: string;
  fixVersion?: string;
  targetPlatforms?: string | string[];
}) {
  const p = payload ?? {};
  const projectKey =
    typeof p.projectKey === 'string' && p.projectKey.trim().length > 0
      ? p.projectKey.trim().toUpperCase()
      : 'GAME';
  await assertJiraProjectAccess(projectKey, 'BROWSE');
  const kvsState = await getProjectState(projectKey);
  const fixVersion =
    typeof p.fixVersion === 'string' && p.fixVersion.trim().length > 0
      ? p.fixVersion.trim()
      : kvsState.fixVersion;
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey,
    fixVersion,
    kvsState
  });
  const targetPlatforms = hasExplicitPlatformSelection(p.targetPlatforms)
    ? parsePlatformsParam(p.targetPlatforms)
    : state.targetPlatforms;

  const scopedBaseline =
    state.baseline.fixVersion === fixVersion
      ? state.baseline
      : {
          projectKey,
          fixVersion,
          baseVramMb: 0,
          baseRamMb: 0,
          basePackageSizeMb: 0,
          baseShaderVariants: 0
        };

  const result = auditMilestoneBudgets({
    projectKey,
    fixVersion,
    targetPlatforms,
    baseline: scopedBaseline,
    tickets: state.tickets
  });

  return {
    ...result,
    jiraSync: syncMeta,
    note:
      result.evaluatedTicketCount === 0
        ? `No budget entries found for Fix Version "${fixVersion}" in Jira or Forge KVS yet. Invoke seed-demo-milestone or add budget labels (e.g. vram:+160mb, ota:+92mb) to Jira issues.`
        : state.baseline.fixVersion !== fixVersion
          ? `Baseline for "${fixVersion}" was not configured in Forge KVS; evaluated ticket deltas from 0 baseline to avoid cross-milestone leakage from "${state.baseline.fixVersion}".`
          : undefined
  };
}

export async function evaluatePlatformCertChecklistAction(payload?: {
  projectKey?: string;
  fixVersion?: string;
  platforms?: string | string[];
}) {
  const p = payload ?? {};
  const projectKey =
    typeof p.projectKey === 'string' && p.projectKey.trim().length > 0
      ? p.projectKey.trim().toUpperCase()
      : 'GAME';
  await assertJiraProjectAccess(projectKey, 'BROWSE');
  const kvsState = await getProjectState(projectKey);
  const fixVersion =
    typeof p.fixVersion === 'string' && p.fixVersion.trim().length > 0
      ? p.fixVersion.trim()
      : kvsState.fixVersion;
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey,
    fixVersion,
    kvsState
  });
  const platforms = hasExplicitPlatformSelection(p.platforms)
    ? parsePlatformsParam(p.platforms)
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

export async function validateLocalizationSafetyAction(payload?: {
  issueKey?: string;
  projectKey?: string;
  localeEntriesJson?: string | LocaleEntryInput[] | null;
  requiredLocales?: string | string[];
  sourceLocale?: string;
}) {
  const p = payload ?? {};
  const issueKey = typeof p.issueKey === 'string' ? p.issueKey.trim().toUpperCase() : '';
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  let entries: LocaleEntryInput[];
  const isOmittedEntries =
    p.localeEntriesJson === undefined ||
    p.localeEntriesJson === null ||
    (typeof p.localeEntriesJson === 'string' && p.localeEntriesJson.trim().length === 0);

  if (!isOmittedEntries) {
    entries = parseLocaleEntriesParam(p.localeEntriesJson);
  } else {
    const inferredProject =
      (typeof p.projectKey === 'string' && p.projectKey.trim().toUpperCase()) ||
      issueKey.split('-')[0] ||
      'GAME';
    // Enforce Jira browse permission before reading tenant KVS localization samples
    await assertJiraProjectAccess(inferredProject, 'BROWSE');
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
    sourceLocale: typeof p.sourceLocale === 'string' && p.sourceLocale.trim() ? p.sourceLocale : 'en',
    requiredLocales: parseLocalesList(p.requiredLocales),
    entries
  });
}

export async function logCertWaiverAction(
  payload?: {
    projectKey?: string;
    fixVersion?: string;
    ruleId?: string;
    rationale?: string;
    expiresAt?: string;
  },
  context?: ForgeActionContext
) {
  const p = payload ?? {};
  const projectKey = typeof p.projectKey === 'string' ? p.projectKey.trim().toUpperCase() : '';
  if (!projectKey) {
    throw new Error('projectKey is required for a certification waiver.');
  }
  // Security invariant: derive approver identity strictly from platform-signed Forge `context`
  // AND enforce caller Jira WRITE permissions for the target project before mutating KVS.
  const approverAccountId = extractCallerAccountId(context);
  if (!approverAccountId) {
    throw new Error(
      'Authenticated Atlassian accountId in Forge invocation context is required to sign a certification waiver.'
    );
  }
  await assertJiraProjectAccess(projectKey, 'WRITE');

  const fixVersion = typeof p.fixVersion === 'string' ? p.fixVersion : '';
  const ruleId = typeof p.ruleId === 'string' ? p.ruleId : '';
  const rationale = typeof p.rationale === 'string' ? p.rationale : '';
  const expiresAt = typeof p.expiresAt === 'string' ? p.expiresAt.trim() || undefined : undefined;

  const { waiver, state } = await appendProjectWaiver({
    projectKey,
    fixVersion,
    ruleId,
    approverAccountId,
    rationale,
    expiresAt
  });

  return {
    status: 'WAIVER_RECORDED',
    waiver,
    totalWaiversInChain: state.waivers.length,
    chainIntegrity: verifyWaiverChain(state.waivers)
  };
}

export async function seedDemoMilestoneAction(
  payload?: {
    projectKey?: string;
    confirmOverwrite?: boolean;
  },
  context?: ForgeActionContext
) {
  const p = payload ?? {};
  const projectKey =
    typeof p.projectKey === 'string' && p.projectKey.trim().length > 0
      ? p.projectKey.trim().toUpperCase()
      : 'GAME';
  const callerAccountId = extractCallerAccountId(context);
  if (!callerAccountId) {
    throw new Error(
      'Authenticated Atlassian accountId in Forge invocation context is required to seed CertGate demo state.'
    );
  }
  await assertJiraProjectAccess(projectKey, 'WRITE');

  const state = await seedDemoProjectState(projectKey, {
    confirmOverwrite: parseBooleanFlag(p.confirmOverwrite)
  });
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
