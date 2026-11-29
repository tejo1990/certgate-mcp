import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  auditMilestoneBudgets,
  buildPatch14DemoSeed,
  buildPlatformSummaryCards,
  evaluatePlatformCertChecklist
} from '../src/engine';

const { memoryKvs, resolverHandlers } = vi.hoisted(() => ({
  memoryKvs: new Map<string, unknown>(),
  resolverHandlers: new Map<
    string,
    (req: { payload?: unknown; context: unknown }) => Promise<unknown>
  >()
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
  const emptyJira = vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ issues: [], isLast: true }),
    text: async () => ''
  }));
  return {
    default: {
      asUser: () => ({ requestJira: emptyJira }),
      asApp: () => ({ requestJira: emptyJira })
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
});
