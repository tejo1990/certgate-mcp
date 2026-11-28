import Resolver from '@forge/resolver';
import {
  auditMilestoneBudgets,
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
import { syncProjectStateWithJira } from '../jira/liveSync';

const resolver = new Resolver();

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

resolver.define('getProjectDashboard', async ({ payload, context }) => {
  const projectKey = extractProjectKey(
    context as Record<string, unknown>,
    (payload as { projectKey?: string } | undefined)?.projectKey
  );
  const kvsState = await getProjectState(projectKey);
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: kvsState.fixVersion,
    kvsState
  });

  const budgetAudit = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: state.baseline,
    tickets: state.tickets
  });

  const certAudit = evaluatePlatformCertChecklist({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    platforms: state.targetPlatforms,
    evidence: state.evidence,
    waivers: state.waivers
  });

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
    budgetAudit,
    certAudit,
    localeSummaries,
    waiverChain: verifyWaiverChain(state.waivers)
  };
});

resolver.define('seedPatch14Demo', async ({ payload, context }) => {
  const projectKey = extractProjectKey(
    context as Record<string, unknown>,
    (payload as { projectKey?: string } | undefined)?.projectKey
  );
  await seedDemoProjectState(projectKey);
  const kvsState = await getProjectState(projectKey);
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: kvsState.fixVersion,
    kvsState
  });

  const budgetAudit = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: state.baseline,
    tickets: state.tickets
  });

  const certAudit = evaluatePlatformCertChecklist({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    platforms: state.targetPlatforms,
    evidence: state.evidence,
    waivers: state.waivers
  });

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
    budgetAudit,
    certAudit,
    localeSummaries,
    waiverChain: verifyWaiverChain(state.waivers)
  };
});

resolver.define('getIssueCertSummary', async ({ payload, context }) => {
  const p = (payload ?? {}) as { projectKey?: string; issueKey?: string };
  const projectKey = extractProjectKey(context as Record<string, unknown>, p.projectKey);
  const issueKey = extractIssueKey(context as Record<string, unknown>, p.issueKey);
  const kvsState = await getProjectState(projectKey);
  const { state, syncMeta } = await syncProjectStateWithJira({
    projectKey: kvsState.projectKey,
    fixVersion: kvsState.fixVersion,
    kvsState
  });

  const ticket = state.tickets.find((t) => t.issueKey === issueKey) ?? null;
  const linkedRules = state.evidence.filter((e) => e.jiraIssueKeys.includes(issueKey));
  const localeEntries: LocaleEntryInput[] = state.localeSamplesByIssue[issueKey] ?? [];
  const localeAudit =
    localeEntries.length > 0
      ? validateLocalizationSafety({ issueKey, entries: localeEntries })
      : null;

  const budgetAudit = auditMilestoneBudgets({
    projectKey: state.projectKey,
    fixVersion: state.fixVersion,
    targetPlatforms: state.targetPlatforms,
    baseline: state.baseline,
    tickets: state.tickets
  });

  return {
    projectKey,
    issueKey,
    fixVersion: state.fixVersion,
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
  const p = payload as {
    projectKey?: string;
    issueKey?: string;
    summary?: string;
    fixVersion?: string;
    vramDeltaMb: number;
    ramDeltaMb: number;
    packageSizeDeltaMb: number;
    shaderVariantDelta: number;
  };
  const projectKey = extractProjectKey(context as Record<string, unknown>, p.projectKey);
  const issueKey = extractIssueKey(context as Record<string, unknown>, p.issueKey);
  const current = await getProjectState(projectKey);

  const entry: TicketBudgetEntry = {
    issueKey,
    summary: p.summary?.trim() || `${issueKey} declared asset budget`,
    fixVersion: p.fixVersion?.trim() || current.fixVersion,
    vramDeltaMb: Number(p.vramDeltaMb) || 0,
    ramDeltaMb: Number(p.ramDeltaMb) || 0,
    packageSizeDeltaMb: Number(p.packageSizeDeltaMb) || 0,
    shaderVariantDelta: Number(p.shaderVariantDelta) || 0,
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
  const projectKey = extractProjectKey(context as Record<string, unknown>, p.projectKey);
  const accountId =
    typeof (context as Record<string, unknown>).accountId === 'string'
      ? String((context as Record<string, unknown>).accountId)
      : 'jira-release-producer';

  const { waiver } = await appendProjectWaiver({
    projectKey,
    fixVersion: p.fixVersion,
    ruleId: p.ruleId,
    approverAccountId: accountId,
    rationale: p.rationale,
    expiresAt: p.expiresAt
  });

  return { status: 'WAIVER_RECORDED', waiver };
});

export const resolverHandler = resolver.getDefinitions();
