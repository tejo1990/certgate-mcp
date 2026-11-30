import Resolver from '@forge/resolver';
import {
  auditMilestoneBudgets,
  buildPlatformSummaryCards,
  evaluatePlatformCertChecklist,
  validateLocalizationSafety,
  verifyWaiverChain,
  type LocaleEntryInput,
  type TicketBudgetEntry
} from '../engine';
import {
  appendProjectWaiver,
  getProjectState,
  seedDemoProjectState,
  upsertTicketBudget
} from '../storage/certStore';
import { assertJiraProjectAccess, syncProjectStateWithJira } from '../jira/liveSync';

const resolver = new Resolver();

function parseBooleanFlag(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    return raw.trim().toLowerCase() === 'true';
  }
  return false;
}

async function buildDashboardPayload(projectKey: string, requestedFixVersion?: string) {
  await assertJiraProjectAccess(projectKey, 'BROWSE');
  const kvsState = await getProjectState(projectKey);
  const activeFixVersion =
    typeof requestedFixVersion === 'string' && requestedFixVersion.trim().length > 0
      ? requestedFixVersion.trim()
      : kvsState.fixVersion;

  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: activeFixVersion,
    kvsState
  });

  const scopedBaseline =
    state.baseline.fixVersion === activeFixVersion
      ? state.baseline
      : {
          projectKey: state.projectKey,
          fixVersion: activeFixVersion,
          baseVramMb: 0,
          baseRamMb: 0,
          basePackageSizeMb: 0,
          baseShaderVariants: 0
        };

  const budgetAudit = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: activeFixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: scopedBaseline,
    tickets: state.tickets
  });

  const certAudit = evaluatePlatformCertChecklist({
    projectKey: state.projectKey,
    fixVersion: activeFixVersion,
    platforms: state.targetPlatforms,
    evidence: state.evidence,
    waivers: state.waivers
  });

  const platformSummaryCards = buildPlatformSummaryCards(budgetAudit, certAudit);

  const localeSummaries = Object.entries(state.localeSamplesByIssue).map(
    ([issueKey, entries]) =>
      validateLocalizationSafety({
        issueKey,
        entries
      })
  );

  return {
    state,
    jiraSync: syncMeta,
    platformSummaryCards,
    budgetAudit,
    certAudit,
    localeSummaries,
    waiverChain: verifyWaiverChain(state.waivers)
  };
}

function extractProjectKey(context: Record<string, unknown>, payloadProjectKey?: string): string {
  if (payloadProjectKey && payloadProjectKey.trim().length > 0) {
    return payloadProjectKey.trim().toUpperCase();
  }
  const extension = context.extension as Record<string, unknown> | undefined;
  const project = extension?.project as Record<string, unknown> | undefined;
  if (typeof project?.key === 'string' && project.key.length > 0) {
    return project.key.toUpperCase();
  }
  const issue = extension?.issue as Record<string, unknown> | undefined;
  if (typeof issue?.key === 'string' && issue.key.includes('-')) {
    return issue.key.split('-')[0]!.toUpperCase();
  }
  return 'GAME';
}

function extractIssueKey(context: Record<string, unknown>, payloadIssueKey?: string): string {
  if (payloadIssueKey && payloadIssueKey.trim().length > 0) {
    return payloadIssueKey.trim().toUpperCase();
  }
  const extension = context.extension as Record<string, unknown> | undefined;
  const issue = extension?.issue as Record<string, unknown> | undefined;
  if (typeof issue?.key === 'string' && issue.key.length > 0) {
    return issue.key.toUpperCase();
  }
  return 'GAME-101';
}

function extractAuthenticatedAccountId(context: Record<string, unknown>): string {
  const direct = context.accountId;
  if (typeof direct === 'string' && direct.trim().length > 0) {
    return direct.trim();
  }
  const principal = context.principal as { accountId?: unknown } | undefined;
  if (typeof principal?.accountId === 'string' && principal.accountId.trim().length > 0) {
    return principal.accountId.trim();
  }
  return '';
}

resolver.define('getProjectDashboard', async ({ payload, context }) => {
  const p = (payload ?? {}) as { projectKey?: string; fixVersion?: string };
  const projectKey = extractProjectKey(context as Record<string, unknown>, p.projectKey);
  return buildDashboardPayload(projectKey, p.fixVersion);
});

resolver.define('seedPatch14Demo', async ({ payload, context }) => {
  const p = (payload ?? {}) as { projectKey?: string; confirmOverwrite?: boolean | string };
  const ctx = (context ?? {}) as Record<string, unknown>;
  const projectKey = extractProjectKey(ctx, p.projectKey);
  if (!extractAuthenticatedAccountId(ctx)) {
    throw new Error(
      'Authenticated Atlassian accountId in Forge invocation context is required to seed CertGate demo state.'
    );
  }
  await assertJiraProjectAccess(projectKey, 'WRITE');
  await seedDemoProjectState(projectKey, { confirmOverwrite: parseBooleanFlag(p.confirmOverwrite) });
  return buildDashboardPayload(projectKey);
});

resolver.define('getIssueCertSummary', async ({ payload, context }) => {
  const p = (payload ?? {}) as { projectKey?: string; issueKey?: string };
  const ctx = (context ?? {}) as Record<string, unknown>;
  const projectKey = extractProjectKey(ctx, p.projectKey);
  const issueKey = extractIssueKey(ctx, p.issueKey);
  await assertJiraProjectAccess(projectKey, 'BROWSE');
  const kvsState = await getProjectState(projectKey);
  const existingKvsTicket = kvsState.tickets.find((t) => t.issueKey === issueKey);
  const targetFixVersion = existingKvsTicket?.fixVersion || kvsState.fixVersion;

  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: targetFixVersion,
    kvsState
  });

  const ticket = state.tickets.find((t) => t.issueKey === issueKey) ?? existingKvsTicket ?? null;
  const effectiveFixVersion = ticket?.fixVersion || state.fixVersion;
  const linkedRules = state.evidence.filter(
    (e) =>
      (!e.fixVersion || e.fixVersion === effectiveFixVersion) &&
      e.jiraIssueKeys.includes(issueKey)
  );
  const localeEntries: LocaleEntryInput[] = state.localeSamplesByIssue[issueKey] ?? [];
  const localeAudit =
    localeEntries.length > 0
      ? validateLocalizationSafety({ issueKey, entries: localeEntries })
      : null;

  const scopedBaseline =
    state.baseline.fixVersion === effectiveFixVersion
      ? state.baseline
      : {
          projectKey: state.projectKey,
          fixVersion: effectiveFixVersion,
          baseVramMb: 0,
          baseRamMb: 0,
          basePackageSizeMb: 0,
          baseShaderVariants: 0
        };

  const budgetAudit = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: effectiveFixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: scopedBaseline,
    tickets: state.tickets
  });

  return {
    projectKey,
    issueKey,
    fixVersion: effectiveFixVersion,
    jiraSync: syncMeta,
    ticket,
    linkedRules,
    localeAudit,
    milestoneBudgetVerdict: budgetAudit.overallVerdict,
    breachedPlatforms: budgetAudit.platforms
      .filter((plat) => plat.verdict === 'CERT_REJECT_RISK')
      .map((plat) => ({
        platform: plat.platform,
        breachedMetrics: plat.breachedMetrics
      }))
  };
});

resolver.define('saveIssueBudget', async ({ payload, context }) => {
  const ctx = (context ?? {}) as Record<string, unknown>;
  const accountId = extractAuthenticatedAccountId(ctx);
  if (!accountId) {
    throw new Error(
      'Authenticated Atlassian accountId in Forge invocation context is required to save ticket budget deltas.'
    );
  }

  const p = (payload ?? {}) as {
    projectKey?: string;
    issueKey?: string;
    summary?: string;
    fixVersion?: string;
    vramDeltaMb: number;
    ramDeltaMb: number;
    packageSizeDeltaMb: number;
    shaderVariantDelta: number;
  };
  const projectKey = extractProjectKey(ctx, p.projectKey);
  const issueKey = extractIssueKey(ctx, p.issueKey);
  await assertJiraProjectAccess(projectKey, 'WRITE');
  const current = await getProjectState(projectKey);
  const existingTicket = current.tickets.find((t) => t.issueKey === issueKey);

  const parseFiniteDelta = (val: unknown, label: string): number => {
    const num = Number(val);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid numeric value for ${label}: ${String(val)}`);
    }
    return num;
  };

  const entry: TicketBudgetEntry = {
    issueKey,
    summary: p.summary?.trim() || existingTicket?.summary || `${issueKey} declared asset budget`,
    fixVersion: p.fixVersion?.trim() || existingTicket?.fixVersion || current.fixVersion,
    vramDeltaMb: parseFiniteDelta(p.vramDeltaMb, 'vramDeltaMb'),
    ramDeltaMb: parseFiniteDelta(p.ramDeltaMb, 'ramDeltaMb'),
    packageSizeDeltaMb: parseFiniteDelta(p.packageSizeDeltaMb, 'packageSizeDeltaMb'),
    shaderVariantDelta: parseFiniteDelta(p.shaderVariantDelta, 'shaderVariantDelta'),
    targetPlatforms: existingTicket?.targetPlatforms,
    certRuleEvidence: existingTicket?.certRuleEvidence,
    confluenceSignoffUrls: existingTicket?.confluenceSignoffUrls,
    updatedAt: new Date().toISOString()
  };

  await upsertTicketBudget(projectKey, entry);
  return { status: 'SAVED', entry };
});

resolver.define('logWaiverFromUi', async ({ payload, context }) => {
  const p = payload as {
    projectKey?: string;
    fixVersion: string;
    ruleId: string;
    rationale: string;
    expiresAt?: string;
  };
  const ctx = context as Record<string, unknown>;
  const projectKey = extractProjectKey(ctx, p.projectKey);
  // Security invariant (fail-closed): NEVER fall back to a hardcoded/spoofed approver ID.
  const accountId = extractAuthenticatedAccountId(ctx);
  if (!accountId) {
    return {
      status: 'ERROR',
      error:
        'Authenticated Atlassian accountId in Forge invocation context is required to sign a certification waiver.'
    };
  }

  try {
    await assertJiraProjectAccess(projectKey, 'WRITE');
    const { waiver } = await appendProjectWaiver({
      projectKey,
      fixVersion: p.fixVersion,
      ruleId: p.ruleId,
      approverAccountId: accountId,
      rationale: p.rationale,
      expiresAt: typeof p.expiresAt === 'string' ? p.expiresAt.trim() || undefined : undefined
    });
    const dashboard = await buildDashboardPayload(projectKey, p.fixVersion);
    return { status: 'WAIVER_RECORDED', waiver, dashboard };
  } catch (err) {
    return {
      status: 'ERROR',
      error: err instanceof Error ? err.message : String(err)
    };
  }
});

export const resolverHandler = resolver.getDefinitions();
