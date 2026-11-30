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
  hasProtectedProjectData,
  seedDemoProjectState,
  upsertTicketBudget
} from '../storage/certStore';
import {
  assertJiraProjectAccess,
  fetchJiraIssueMetadata,
  syncProjectStateWithJira
} from '../jira/liveSync';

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
    hasProtectedKvsData: hasProtectedProjectData(kvsState),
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

function resolveTicketFixVersion(params: {
  explicitFixVersion?: string;
  liveFixVersions?: readonly string[];
  existingKvsFixVersion?: string;
  projectFixVersion: string;
}): string {
  const explicit = params.explicitFixVersion?.trim();
  if (explicit) return explicit;
  const live = params.liveFixVersions ?? [];
  if (live.length > 0) {
    if (params.existingKvsFixVersion && live.includes(params.existingKvsFixVersion)) {
      return params.existingKvsFixVersion;
    }
    if (live.includes(params.projectFixVersion)) {
      return params.projectFixVersion;
    }
    return live[0]!;
  }
  return params.existingKvsFixVersion || params.projectFixVersion;
}

resolver.define('getIssueCertSummary', async ({ payload, context }) => {
  const p = (payload ?? {}) as { projectKey?: string; issueKey?: string };
  const ctx = (context ?? {}) as Record<string, unknown>;
  const projectKey = extractProjectKey(ctx, p.projectKey);
  const issueKey = extractIssueKey(ctx, p.issueKey);
  await assertJiraProjectAccess(projectKey, 'BROWSE');
  const kvsState = await getProjectState(projectKey);
  const existingKvsTicket = kvsState.tickets.find((t) => t.issueKey === issueKey);
  const liveIssueMeta = await fetchJiraIssueMetadata(issueKey);
  const targetFixVersion = resolveTicketFixVersion({
    liveFixVersions: liveIssueMeta?.fixVersions,
    existingKvsFixVersion: existingKvsTicket?.fixVersion,
    projectFixVersion: kvsState.fixVersion
  });

  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: targetFixVersion,
    kvsState
  });

  const ticket = state.tickets.find((t) => t.issueKey === issueKey) ?? existingKvsTicket ?? null;
  const effectiveFixVersion =
    liveIssueMeta && liveIssueMeta.fixVersions.length > 0
      ? targetFixVersion
      : ticket?.fixVersion || state.fixVersion;

  const certAudit = evaluatePlatformCertChecklist({
    projectKey: state.projectKey,
    fixVersion: effectiveFixVersion,
    platforms: state.targetPlatforms,
    evidence: state.evidence,
    waivers: state.waivers
  });
  const evalStateByRule = new Map(
    certAudit.platforms.flatMap((plat) => plat.evaluations).map((ev) => [ev.ruleId, ev.state])
  );

  const mapEvalStateToUiStatus = (
    evalState: string | undefined,
    fallback: string
  ): string => {
    switch (evalState) {
      case 'PASS':
        return 'VERIFIED';
      case 'WAIVED':
        return 'WAIVED';
      case 'BLOCKED_MISSING_SIGNOFF':
        return 'MISSING_SIGNOFF';
      case 'BLOCKED_FAILED':
        return 'FAILED';
      case 'BLOCKED_IN_PROGRESS':
        return 'IN_PROGRESS';
      case 'BLOCKED_MISSING':
        return 'MISSING';
      default:
        return fallback;
    }
  };

  const linkedRules = state.evidence
    .filter(
      (e) =>
        (!e.fixVersion || e.fixVersion === effectiveFixVersion) &&
        e.jiraIssueKeys.includes(issueKey)
    )
    .map((e) => ({
      ...e,
      status: mapEvalStateToUiStatus(evalStateByRule.get(e.ruleId), e.status)
    }));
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
  const liveIssueMeta = await fetchJiraIssueMetadata(issueKey);

  const parseFiniteDelta = (val: unknown, label: string): number => {
    const num = Number(val);
    if (!Number.isFinite(num)) {
      throw new Error(`Invalid numeric value for ${label}: ${String(val)}`);
    }
    return num;
  };

  const resolvedFixVersion = resolveTicketFixVersion({
    explicitFixVersion: p.fixVersion,
    liveFixVersions: liveIssueMeta?.fixVersions,
    existingKvsFixVersion: existingTicket?.fixVersion,
    projectFixVersion: current.fixVersion
  });

  const entry: TicketBudgetEntry = {
    issueKey,
    summary:
      p.summary?.trim() ||
      liveIssueMeta?.summary ||
      existingTicket?.summary ||
      `${issueKey} declared asset budget`,
    fixVersion: resolvedFixVersion,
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
  const p = (payload ?? {}) as {
    projectKey?: string;
    fixVersion?: string;
    ruleId?: string;
    rationale?: string;
    expiresAt?: string;
  };
  const ctx = (context ?? {}) as Record<string, unknown>;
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
    const fixVersion = typeof p.fixVersion === 'string' ? p.fixVersion : '';
    const ruleId = typeof p.ruleId === 'string' ? p.ruleId : '';
    const rationale = typeof p.rationale === 'string' ? p.rationale : '';
    const { waiver } = await appendProjectWaiver({
      projectKey,
      fixVersion,
      ruleId,
      approverAccountId: accountId,
      rationale,
      expiresAt: typeof p.expiresAt === 'string' ? p.expiresAt.trim() || undefined : undefined
    });
    const dashboard = await buildDashboardPayload(projectKey, fixVersion);
    return { status: 'WAIVER_RECORDED', waiver, dashboard };
  } catch (err) {
    return {
      status: 'ERROR',
      error: err instanceof Error ? err.message : String(err)
    };
  }
});

export const resolverHandler = resolver.getDefinitions();
