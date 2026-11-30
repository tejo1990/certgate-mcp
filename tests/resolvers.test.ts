import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  auditMilestoneBudgets,
  buildPatch14DemoSeed,
  buildPlatformSummaryCards,
  evaluatePlatformCertChecklist
} from '../src/engine';

const { memoryKvs, resolverHandlers, mockPerms, mockLiveIssues } = vi.hoisted(() => ({
  memoryKvs: new Map<string, unknown>(),
  resolverHandlers: new Map<
    string,
    (req: { payload?: unknown; context: unknown }) => Promise<unknown>
  >(),
  mockPerms: { browse: true, edit: true, admin: true },
  mockLiveIssues: new Map<string, { summary: string; fixVersions: Array<{ name: string }> }>()
}));

vi.mock('@forge/resolver', () => ({
  default: class MockResolver {
    define(name: string, fn: (req: { payload?: unknown; context: unknown }) => Promise<unknown>) {
      resolverHandlers.set(name, fn);
    }
    getDefinitions() {
      return resolverHandlers;
    }
  }
}));

vi.mock('@forge/api', () => {
  const mockJira = vi.fn(
    async (
      url: string
    ): Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }> => {
    if (url.startsWith('/rest/api/3/mypermissions')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          permissions: {
            BROWSE_PROJECTS: { havePermission: mockPerms.browse },
            EDIT_ISSUES: { havePermission: mockPerms.edit },
            ADMINISTER_PROJECTS: { havePermission: mockPerms.admin }
          }
        }),
        text: async () => ''
      };
    }
    if (url.startsWith('/rest/api/3/issue/')) {
      const key = url.slice('/rest/api/3/issue/'.length).split('?')[0]!.toUpperCase();
      const found = mockLiveIssues.get(key);
      if (found) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ fields: found }),
          text: async () => ''
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({}),
        text: async () => 'Not found'
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ issues: [], isLast: true }),
      text: async () => ''
    };
  });
  return {
    default: {
      asUser: () => ({ requestJira: mockJira }),
      asApp: () => ({ requestJira: mockJira })
    },
    route: (strings: TemplateStringsArray, ...values: unknown[]) =>
      strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '')
  };
});

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: vi.fn(async (key: string) => memoryKvs.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      memoryKvs.set(key, value);
    })
  }
}));

import '../src/resolvers';

describe('5-platform summary matrix cards & logWaiverFromUi resolver', () => {
  beforeEach(() => {
    memoryKvs.clear();
    mockLiveIssues.clear();
    mockPerms.browse = true;
    mockPerms.edit = true;
    mockPerms.admin = true;
  });

  it('builds 5-platform summary cards combining budget and cert verdicts accurately', () => {
    const seed = buildPatch14DemoSeed('GAME');
    const budgetAudit = auditMilestoneBudgets({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      targetPlatforms: seed.targetPlatforms,
      baseline: seed.baseline,
      tickets: seed.tickets
    });
    const certAudit = evaluatePlatformCertChecklist({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      platforms: seed.targetPlatforms,
      evidence: seed.evidence,
      waivers: seed.waivers,
      evaluatedAt: '2026-12-05T00:00:00Z'
    });

    const cards = buildPlatformSummaryCards(budgetAudit, certAudit);
    expect(cards).toHaveLength(5);

    const xbox = cards.find((c) => c.platform === 'XBOX_SERIES')!;
    expect(xbox.combinedVerdict).toBe('CERT_PASS');
    expect(xbox.blockedRules).toBe(0);

    const ios = cards.find((c) => c.platform === 'IOS')!;
    expect(ios.combinedVerdict).toBe('CERT_REJECT_RISK');
    expect(ios.breachedMetricCount).toBeGreaterThanOrEqual(1);
    expect(ios.peakUtilizationPercent).toBeGreaterThan(100);

    const steamDeck = cards.find((c) => c.platform === 'STEAM_DECK')!;
    expect(steamDeck.budgetVerdict).toBe('CERT_PASS');
    expect(steamDeck.certVerdict).toBe('CERT_REJECT_RISK');
    expect(steamDeck.combinedVerdict).toBe('CERT_REJECT_RISK');
    expect(steamDeck.blockedRules).toBe(1);
  });

  it('records SHA-256 waiver via logWaiverFromUi and immediately flips Steam Deck card from RISK to PASS', async () => {
    const seedFn = resolverHandlers.get('seedPatch14Demo')!;
    const waiverFn = resolverHandlers.get('logWaiverFromUi')!;
    const context = { accountId: 'acc-producer-ui', extension: { project: { key: 'GAME' } } };

    const seeded = (await seedFn({ payload: {}, context })) as {
      platformSummaryCards: Array<{ platform: string; combinedVerdict: string; waivedRules: number }>;
    };
    expect(
      seeded.platformSummaryCards.find((c) => c.platform === 'STEAM_DECK')?.combinedVerdict
    ).toBe('CERT_REJECT_RISK');

    // Reject trivially short rationale gracefully with ERROR payload instead of throwing unhandled
    const badRes = (await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'too short'
      },
      context
    })) as { status: string; error?: string };
    expect(badRes.status).toBe('ERROR');
    expect(badRes.error).toContain('at least 12 characters');

    // Valid waiver succeeds and returns refreshed dashboard with flipped Steam Deck verdict
    const okRes = (await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Executive Producer approved Steam Deck glyph hotfix for Patch 1.4.1.'
      },
      context
    })) as {
      status: string;
      waiver: { waiverId: string; recordHash: string; approverAccountId: string };
      dashboard: {
        platformSummaryCards: Array<{
          platform: string;
          combinedVerdict: string;
          waivedRules: number;
          blockedRules: number;
        }>;
        waiverChain: { valid: boolean; checkedCount: number };
      };
    };

    expect(okRes.status).toBe('WAIVER_RECORDED');
    expect(okRes.waiver.waiverId).toMatch(/^WVR-SDV-001-[A-F0-9]{8}$/);
    expect(okRes.waiver.recordHash).toMatch(/^[a-f0-9]{64}$/);
    expect(okRes.waiver.approverAccountId).toBe('acc-producer-ui');
    expect(okRes.dashboard.waiverChain).toEqual({
      valid: true,
      checkedCount: 1,
      brokenAtIndex: null
    });

    const steamAfter = okRes.dashboard.platformSummaryCards.find(
      (c) => c.platform === 'STEAM_DECK'
    )!;
    expect(steamAfter.combinedVerdict).toBe('CERT_PASS');
    expect(steamAfter.waivedRules).toBe(1);
    expect(steamAfter.blockedRules).toBe(0);
  });

  it('fails closed on missing context.accountId in logWaiverFromUi, protects waivers from seedPatch14Demo, and preserves ticket metadata on saveIssueBudget', async () => {
    const seedFn = resolverHandlers.get('seedPatch14Demo')!;
    const waiverFn = resolverHandlers.get('logWaiverFromUi')!;
    const saveBudgetFn = resolverHandlers.get('saveIssueBudget')!;
    const summaryFn = resolverHandlers.get('getIssueCertSummary')!;

    const authedCtx = {
      accountId: 'acc-producer-99',
      extension: { project: { key: 'GAME' }, issue: { key: 'GAME-103' } }
    };
    await seedFn({ payload: {}, context: authedCtx });

    // Missing accountId in UI resolver must NEVER fall back to a hardcoded ID
    const unauthWaiver = (await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Attempting unauthenticated waiver signing from UI.'
      },
      context: { extension: { project: { key: 'GAME' } } }
    })) as { status: string; error?: string };
    expect(unauthWaiver.status).toBe('ERROR');
    expect(unauthWaiver.error).toContain('Authenticated Atlassian accountId');

    // Editing GAME-103 budget via Issue Panel must preserve its existing certRuleEvidence & summary
    const saveRes = (await saveBudgetFn({
      payload: {
        vramDeltaMb: 12,
        ramDeltaMb: 28,
        packageSizeDeltaMb: 2,
        shaderVariantDelta: 0
      },
      context: authedCtx
    })) as { status: string; entry: { summary: string; certRuleEvidence?: Record<string, string> } };
    expect(saveRes.status).toBe('SAVED');
    expect(saveRes.entry.summary).toBe('Cloud Save Auto-Sync & Slot Migration Refactor');
    expect(saveRes.entry.certRuleEvidence?.['PS5-SAVE-01']).toBe('FAILED');

    const issueSummary = (await summaryFn({ payload: {}, context: authedCtx })) as {
      linkedRules: Array<{ ruleId: string }>;
    };
    expect(issueSummary.linkedRules.some((r) => r.ruleId === 'PS5-SAVE-01')).toBe(true);

    // Record a waiver, then verify seedPatch14Demo refuses overwrite unless confirmOverwrite=true
    await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Producer signed Steam Deck deferral waiver before testing seed guard.'
      },
      context: authedCtx
    });
    await expect(seedFn({ payload: {}, context: authedCtx })).rejects.toThrow(
      /Refusing to overwrite existing CertGate state/
    );
    await expect(
      seedFn({ payload: { confirmOverwrite: true }, context: authedCtx })
    ).resolves.toBeDefined();

    // Cross-project authorization check: read-only user cannot mutate budgets or sign waivers;
    // user without BROWSE_PROJECTS cannot read dashboard KVS state
    mockPerms.edit = false;
    mockPerms.admin = false;
    const deniedWaiver = (await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Read-only user attempting to sign waiver via UI resolver.'
      },
      context: authedCtx
    })) as { status: string; error?: string };
    expect(deniedWaiver.status).toBe('ERROR');
    expect(deniedWaiver.error).toContain('EDIT_ISSUES');

    await expect(
      saveBudgetFn({
        payload: { vramDeltaMb: 10, ramDeltaMb: 0, packageSizeDeltaMb: 0, shaderVariantDelta: 0 },
        context: authedCtx
      })
    ).rejects.toThrow(/EDIT_ISSUES/);

    const dashFn = resolverHandlers.get('getProjectDashboard')!;
    // Empty brand-new project starts at clean 0/0/0/0 baseline (no phantom memory/OTA usage)
    mockPerms.browse = true;
    const freshDash = (await dashFn({
      payload: { projectKey: 'NEWGAME', fixVersion: 'Release 1.0' },
      context: authedCtx
    })) as {
      state: { fixVersion: string };
      budgetAudit: {
        fixVersion: string;
        platforms: Array<{ platform: string; metrics: Array<{ metric: string; projectedTotal: number }> }>;
      };
    };
    expect(freshDash.state.fixVersion).toBe('Release 1.0');
    expect(freshDash.budgetAudit.fixVersion).toBe('Release 1.0');
    const freshIosOta = freshDash.budgetAudit.platforms
      .find((p) => p.platform === 'IOS')!
      .metrics.find((m) => m.metric === 'packageSizeMb')!;
    expect(freshIosOta.projectedTotal).toBe(0);

    // Switching Fix Version on a demo-seeded project isolates baseline to 0 (no Patch 1.4.0 leakage)
    const switchedDash = (await dashFn({
      payload: { projectKey: 'GAME', fixVersion: 'Release 2.0' },
      context: authedCtx
    })) as {
      budgetAudit: {
        fixVersion: string;
        evaluatedTicketCount: number;
        platforms: Array<{ platform: string; metrics: Array<{ metric: string; projectedTotal: number }> }>;
      };
    };
    expect(switchedDash.budgetAudit.fixVersion).toBe('Release 2.0');
    expect(switchedDash.budgetAudit.evaluatedTicketCount).toBe(0);
    const switchedSwitchUnified = switchedDash.budgetAudit.platforms
      .find((p) => p.platform === 'SWITCH')!
      .metrics.find((m) => m.metric === 'unifiedMemoryMb')!;
    expect(switchedSwitchUnified.projectedTotal).toBe(0);

    mockPerms.browse = false;
    await expect(dashFn({ payload: { projectKey: 'SECRET' }, context: authedCtx })).rejects.toThrow(
      /BROWSE_PROJECTS/
    );
  });

  it('resolves live Jira fixVersion/summary in Issue Panel to prevent cross-milestone save pollution, reflects WAIVED status, reports hasProtectedKvsData accurately, and guards null logWaiverFromUi payload', async () => {
    const seedFn = resolverHandlers.get('seedPatch14Demo')!;
    const dashFn = resolverHandlers.get('getProjectDashboard')!;
    const summaryFn = resolverHandlers.get('getIssueCertSummary')!;
    const saveBudgetFn = resolverHandlers.get('saveIssueBudget')!;
    const waiverFn = resolverHandlers.get('logWaiverFromUi')!;

    const baseCtx = {
      accountId: 'acc-producer-100',
      extension: { project: { key: 'GAME' }, issue: { key: 'GAME-500' } }
    };

    // Empty KVS project reports hasProtectedKvsData=false so 1-click demo seed never pops false overwrite warnings
    const emptyDash = (await dashFn({ payload: {}, context: baseCtx })) as {
      hasProtectedKvsData: boolean;
    };
    expect(emptyDash.hasProtectedKvsData).toBe(false);

    // Seed Patch 1.4.0 demo, then open & save a live Jira issue belonging to Patch 1.5.0
    await seedFn({ payload: {}, context: baseCtx });
    mockLiveIssues.set('GAME-500', {
      summary: 'Next-Gen Water Shader Pass',
      fixVersions: [{ name: 'Patch 1.5.0' }]
    });

    const issueSummary15 = (await summaryFn({ payload: {}, context: baseCtx })) as {
      fixVersion: string;
    };
    expect(issueSummary15.fixVersion).toBe('Patch 1.5.0');

    const saved15 = (await saveBudgetFn({
      payload: { vramDeltaMb: 500, ramDeltaMb: 100, packageSizeDeltaMb: 10, shaderVariantDelta: 400 },
      context: baseCtx
    })) as { entry: { fixVersion: string; summary: string } };
    expect(saved15.entry.fixVersion).toBe('Patch 1.5.0');
    expect(saved15.entry.summary).toBe('Next-Gen Water Shader Pass');

    // Manual Issue Panel edit sets seededDemo=false so hasProtectedKvsData protects it even with 0 waivers
    const afterManualEditDash = (await dashFn({ payload: {}, context: baseCtx })) as {
      hasProtectedKvsData: boolean;
    };
    expect(afterManualEditDash.hasProtectedKvsData).toBe(true);
    await expect(seedFn({ payload: {}, context: baseCtx })).rejects.toThrow(
      /Refusing to overwrite existing CertGate state/
    );

    // Ticket verified as Done without mandatory Confluence sign-off MUST report MISSING_SIGNOFF (never green VERIFIED)
    const stateRaw = memoryKvs.get('certgate:project:GAME') as {
      evidence: Array<{ ruleId: string; fixVersion?: string; status: string; jiraIssueKeys: string[]; confluenceSignoffUrl?: string }>;
    };
    stateRaw.evidence.push({
      ruleId: 'PS5-SAVE-01',
      fixVersion: 'Patch 1.5.0',
      status: 'VERIFIED',
      jiraIssueKeys: ['GAME-500']
    });
    const missingSignoffSummary = (await summaryFn({ payload: {}, context: baseCtx })) as {
      linkedRules: Array<{ ruleId: string; status: string }>;
    };
    expect(missingSignoffSummary.linkedRules.find((r) => r.ruleId === 'PS5-SAVE-01')?.status).toBe(
      'MISSING_SIGNOFF'
    );

    // Patch 1.4.0 budget MUST remain untouched by the Patch 1.5.0 save (still 5 demo tickets, not 6)
    const patch14Dash = (await dashFn({
      payload: { fixVersion: 'Patch 1.4.0' },
      context: baseCtx
    })) as { budgetAudit: { evaluatedTicketCount: number } };
    expect(patch14Dash.budgetAudit.evaluatedTicketCount).toBe(5);

    // Waiving SDV-001 flips GAME-103 Issue Panel linkedRules entry to WAIVED and sets hasProtectedKvsData=true
    await waiverFn({
      payload: {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Executive Producer waived SDV-001 for Patch 1.4.0 hotfix window.'
      },
      context: baseCtx
    });

    const afterWaiverDash = (await dashFn({ payload: {}, context: baseCtx })) as {
      hasProtectedKvsData: boolean;
    };
    expect(afterWaiverDash.hasProtectedKvsData).toBe(true);

    const g103Summary = (await summaryFn({
      payload: { issueKey: 'GAME-103' },
      context: { accountId: 'acc-producer-100', extension: { project: { key: 'GAME' }, issue: { key: 'GAME-103' } } }
    })) as { linkedRules: Array<{ ruleId: string; status: string }> };
    expect(g103Summary.linkedRules.find((r) => r.ruleId === 'SDV-001')?.status).toBe('WAIVED');

    // Undefined payload in logWaiverFromUi returns clean ERROR payload instead of raw TypeError
    const nullPayloadRes = (await waiverFn({
      payload: undefined,
      context: baseCtx
    })) as { status: string; error?: string };
    expect(nullPayloadRes.status).toBe('ERROR');
    expect(nullPayloadRes.error).toContain('fixVersion is required');
  });
});
