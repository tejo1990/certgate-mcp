import { kvs } from '@forge/kvs';
import {
  ALL_PLATFORMS,
  DEMO_FIX_VERSION,
  GENESIS_WAIVER_HASH,
  buildPatch14DemoSeed,
  createCertWaiverRecord,
  type CertGateProjectState,
  type CertWaiverRecord,
  type LocaleEntryInput,
  type TicketBudgetEntry
} from '../engine';

const STATE_KEY_PREFIX = 'certgate:project:';

function stateKey(projectKey: string): string {
  return `${STATE_KEY_PREFIX}${projectKey.trim().toUpperCase()}`;
}

export function createEmptyProjectState(
  projectKey: string,
  fixVersion: string = DEMO_FIX_VERSION
): CertGateProjectState {
  const key = projectKey.trim().toUpperCase() || 'GAME';
  return {
    projectKey: key,
    fixVersion,
    targetPlatforms: [...ALL_PLATFORMS],
    baseline: {
      projectKey: key,
      fixVersion,
      baseVramMb: 1200,
      baseRamMb: 1000,
      basePackageSizeMb: 120,
      baseShaderVariants: 7500
    },
    tickets: [],
    evidence: [],
    localeSamplesByIssue: {},
    waivers: [],
    seededDemo: false,
    updatedAt: new Date().toISOString()
  };
}

export async function getProjectState(projectKey: string): Promise<CertGateProjectState> {
  const key = stateKey(projectKey);
  const stored = (await kvs.get(key)) as CertGateProjectState | undefined;
  if (stored) {
    return stored;
  }
  return createEmptyProjectState(projectKey);
}

export async function saveProjectState(state: CertGateProjectState): Promise<CertGateProjectState> {
  const updated: CertGateProjectState = {
    ...state,
    projectKey: state.projectKey.trim().toUpperCase(),
    updatedAt: new Date().toISOString()
  };
  await kvs.set(stateKey(updated.projectKey), updated);
  return updated;
}

export function hasProtectedProjectData(state: CertGateProjectState): boolean {
  if (state.waivers.length > 0) {
    return true;
  }
  if (!state.seededDemo) {
    return (
      state.tickets.length > 0 ||
      state.evidence.length > 0 ||
      Object.keys(state.localeSamplesByIssue).length > 0
    );
  }
  return false;
}

export async function seedDemoProjectState(
  projectKey: string,
  options?: { confirmOverwrite?: boolean }
): Promise<CertGateProjectState> {
  const existing = await getProjectState(projectKey);
  if (hasProtectedProjectData(existing) && !options?.confirmOverwrite) {
    throw new Error(
      `Refusing to overwrite existing CertGate state (${existing.tickets.length} ticket(s), ${existing.waivers.length} immutable SHA-256 waiver(s)) for ${existing.projectKey}. Pass confirmOverwrite=true explicitly to reset to the Patch 1.4.0 demo seed.`
    );
  }
  const seeded = buildPatch14DemoSeed(projectKey, new Date().toISOString());
  return saveProjectState(seeded);
}

export async function upsertTicketBudget(
  projectKey: string,
  entry: TicketBudgetEntry
): Promise<CertGateProjectState> {
  const state = await getProjectState(projectKey);
  const existingIdx = state.tickets.findIndex((t) => t.issueKey === entry.issueKey);
  const nextTickets = [...state.tickets];
  if (existingIdx >= 0) {
    const existing = nextTickets[existingIdx]!;
    nextTickets[existingIdx] = {
      ...existing,
      ...entry,
      targetPlatforms: entry.targetPlatforms ?? existing.targetPlatforms,
      certRuleEvidence: entry.certRuleEvidence ?? existing.certRuleEvidence,
      confluenceSignoffUrls: entry.confluenceSignoffUrls ?? existing.confluenceSignoffUrls
    };
  } else {
    nextTickets.push(entry);
  }
  return saveProjectState({
    ...state,
    tickets: nextTickets
  });
}

export async function upsertIssueLocaleEntries(
  projectKey: string,
  issueKey: string,
  entries: LocaleEntryInput[]
): Promise<CertGateProjectState> {
  const state = await getProjectState(projectKey);
  return saveProjectState({
    ...state,
    localeSamplesByIssue: {
      ...state.localeSamplesByIssue,
      [issueKey]: entries
    }
  });
}

export async function appendProjectWaiver(params: {
  projectKey: string;
  fixVersion: string;
  ruleId: string;
  approverAccountId: string;
  rationale: string;
  expiresAt?: string;
}): Promise<{ state: CertGateProjectState; waiver: CertWaiverRecord }> {
  const state = await getProjectState(params.projectKey);
  const previousHash =
    state.waivers.length > 0
      ? state.waivers[state.waivers.length - 1]!.recordHash
      : GENESIS_WAIVER_HASH;

  const waiver = createCertWaiverRecord(
    {
      projectKey: state.projectKey,
      fixVersion: params.fixVersion,
      ruleId: params.ruleId,
      approverAccountId: params.approverAccountId,
      rationale: params.rationale,
      expiresAt: params.expiresAt
    },
    previousHash
  );

  const saved = await saveProjectState({
    ...state,
    waivers: [...state.waivers, waiver]
  });

  return { state: saved, waiver };
}
