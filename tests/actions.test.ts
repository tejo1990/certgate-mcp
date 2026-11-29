import { beforeEach, describe, expect, it, vi } from 'vitest';

const memoryKvs = new Map<string, unknown>();

const mockEmptyJira = vi.fn(async () => ({
  ok: true,
  status: 200,
  json: async () => ({ issues: [], isLast: true }),
  text: async () => ''
}));

vi.mock('@forge/api', () => ({
  default: {
    asUser: () => ({ requestJira: mockEmptyJira }),
    asApp: () => ({ requestJira: mockEmptyJira })
  },
  route: (strings: TemplateStringsArray, ...values: unknown[]) =>
    strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '')
}));

vi.mock('@forge/kvs', () => ({
  kvs: {
    get: vi.fn(async (key: string) => memoryKvs.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      memoryKvs.set(key, value);
    })
  }
}));

import {
  auditMilestoneBudgetsAction,
  evaluatePlatformCertChecklistAction,
  logCertWaiverAction,
  seedDemoMilestoneAction,
  validateLocalizationSafetyAction
} from '../src/actions';

describe('Forge Rovo/MCP action handlers (with mocked Forge KVS)', () => {
  beforeEach(() => {
    memoryKvs.clear();
  });

  it('seeds demo milestone, audits budgets/checklist/locale, and appends a verified waiver chain', async () => {
    const seeded = await seedDemoMilestoneAction({ projectKey: 'GAME' });
    expect(seeded.status).toBe('DEMO_SEEDED');
    expect(seeded.budgetVerdict).toBe('CERT_REJECT_RISK');
    expect(seeded.certVerdict).toBe('CERT_REJECT_RISK');

    const budgets = await auditMilestoneBudgetsAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      targetPlatforms: 'IOS, SWITCH'
    });
    expect(budgets.platforms).toHaveLength(2);
    expect(budgets.overallVerdict).toBe('CERT_REJECT_RISK');

    const locale = await validateLocalizationSafetyAction({
      issueKey: 'GAME-104'
    });
    expect(locale.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(locale.criticalCount).toBeGreaterThanOrEqual(3);

    // Empty expiresAt ("") normalizes cleanly to undefined and approver comes strictly from context
    const waiverRes = await logCertWaiverAction(
      {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Executive Producer approved Steam Deck glyph hotfix window.',
        expiresAt: ''
      },
      { accountId: 'acc-ep-007' }
    );
    expect(waiverRes.status).toBe('WAIVER_RECORDED');
    expect(waiverRes.waiver.approverAccountId).toBe('acc-ep-007');
    expect(waiverRes.waiver.expiresAt).toBeUndefined();
    expect(waiverRes.chainIntegrity.valid).toBe(true);

    const certAfterWaiver = await evaluatePlatformCertChecklistAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      platforms: 'STEAM_DECK'
    });
    expect(certAfterWaiver.overallVerdict).toBe('CERT_PASS');
    expect(certAfterWaiver.waiverChainIntegrity.valid).toBe(true);
  });

  it('rejects waiver signing when authenticated Forge context.accountId is absent (anti-spoofing)', async () => {
    await expect(
      logCertWaiverAction({
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Attempting to sign without authenticated invocation context.'
      })
    ).rejects.toThrow(/Authenticated Atlassian accountId/);
  });

  it('supports Rovo payload.context.principal.accountId, protects signed waivers from accidental demo seed wipe, validates malformed JSON, and isolates cross-milestone baselines', async () => {
    await seedDemoMilestoneAction({ projectKey: 'GAME' });

    // Rovo runtime can inject caller context under payload.context
    const rovoWaiver = await logCertWaiverAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      ruleId: 'SDV-001',
      rationale: 'Approved via Rovo action payload.context attribution.',
      context: { principal: { accountId: 'acc-rovo-42' } }
    });
    expect(rovoWaiver.waiver.approverAccountId).toBe('acc-rovo-42');

    // Re-seeding over signed waivers fails closed unless confirmOverwrite=true
    await expect(seedDemoMilestoneAction({ projectKey: 'GAME' })).rejects.toThrow(
      /Refusing to overwrite existing CertGate state/
    );
    const resetRes = await seedDemoMilestoneAction({
      projectKey: 'GAME',
      confirmOverwrite: true
    });
    expect(resetRes.status).toBe('DEMO_SEEDED');

    // Cross-milestone budget audit must NOT inherit Patch 1.4.0 demo baseline (1700/1200 MB)
    const nextPatchBudget = await auditMilestoneBudgetsAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.5.0',
      targetPlatforms: 'SWITCH'
    });
    expect(nextPatchBudget.evaluatedTicketCount).toBe(0);
    expect(nextPatchBudget.overallVerdict).toBe('CERT_PASS');
    expect(nextPatchBudget.note).toContain('Patch 1.5.0');

    // Malformed JSON / missing translations schema returns clean descriptive errors (not raw TypeError/SyntaxError)
    await expect(
      auditMilestoneBudgetsAction({ projectKey: 'GAME', targetPlatforms: '[bad-json' })
    ).rejects.toThrow(/Invalid JSON array for targetPlatforms/);
    await expect(
      validateLocalizationSafetyAction({
        issueKey: 'GAME-104',
        localeEntriesJson: '[{"key":"only_key_no_translations"}]'
      })
    ).rejects.toThrow(/translations must be a key-value object/);
  });
});
