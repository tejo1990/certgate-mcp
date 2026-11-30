import { beforeEach, describe, expect, it, vi } from 'vitest';

const memoryKvs = new Map<string, unknown>();

const mockPermissions = {
  browse: true,
  edit: true,
  admin: true
};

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
          BROWSE_PROJECTS: { havePermission: mockPermissions.browse },
          EDIT_ISSUES: { havePermission: mockPermissions.edit },
          ADMINISTER_PROJECTS: { havePermission: mockPermissions.admin }
        }
      }),
      text: async () => ''
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ issues: [], isLast: true }),
    text: async () => ''
  };
});

vi.mock('@forge/api', () => ({
  default: {
    asUser: () => ({ requestJira: mockJira }),
    asApp: () => ({ requestJira: mockJira })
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
    mockPermissions.browse = true;
    mockPermissions.edit = true;
    mockPermissions.admin = true;
  });

  it('seeds demo milestone, audits budgets/checklist/locale, and appends a verified waiver chain', async () => {
    const seeded = await seedDemoMilestoneAction(
      { projectKey: 'GAME' },
      { accountId: 'acc-seed-01' }
    );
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

  it('rejects untrusted payload.context spoofing, accepts platform-signed context.principal.accountId, handles null/whitespace localeEntriesJson & JSON requiredLocales, and protects signed waivers', async () => {
    await seedDemoMilestoneAction({ projectKey: 'GAME' }, { accountId: 'acc-seed-01' });

    // Security invariant: untrusted payload.context must NEVER be trusted for approver attribution
    await expect(
      logCertWaiverAction({
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Attempting spoofed approver attribution via payload.context.',
        context: { principal: { accountId: 'acc-spoofed-ep' } }
      } as unknown as Parameters<typeof logCertWaiverAction>[0])
    ).rejects.toThrow(/Authenticated Atlassian accountId/);

    // Platform-signed 2nd parameter context.principal.accountId succeeds cleanly
    const rovoWaiver = await logCertWaiverAction(
      {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        rationale: 'Approved via platform-signed Forge context.principal.accountId.'
      },
      { principal: { accountId: 'acc-rovo-42' } }
    );
    expect(rovoWaiver.waiver.approverAccountId).toBe('acc-rovo-42');

    // Optional localeEntriesJson sent as JSON null or whitespace falls back cleanly to stored KVS entries
    const locNull = await validateLocalizationSafetyAction({
      issueKey: 'GAME-104',
      localeEntriesJson: null,
      requiredLocales: '["en","ko"]'
    });
    expect(locNull.checkedKeys).toBe(2);
    expect(locNull.requiredLocales).toEqual(['en', 'ko']);

    const locWhitespace = await validateLocalizationSafetyAction({
      issueKey: 'GAME-104',
      localeEntriesJson: '   '
    });
    expect(locWhitespace.checkedKeys).toBe(2);

    // Whitespace targetPlatforms preserves project targetPlatforms cleanly
    const whitespacePlatforms = await auditMilestoneBudgetsAction({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      targetPlatforms: '   '
    });
    expect(whitespacePlatforms.platforms).toHaveLength(5);

    // Re-seeding over signed waivers fails closed unless confirmOverwrite is strictly true (string "false" must NOT overwrite)
    await expect(
      seedDemoMilestoneAction({ projectKey: 'GAME' }, { accountId: 'acc-seed-01' })
    ).rejects.toThrow(/Refusing to overwrite existing CertGate state/);
    await expect(
      seedDemoMilestoneAction(
        { projectKey: 'GAME', confirmOverwrite: 'false' as unknown as boolean },
        { accountId: 'acc-seed-01' }
      )
    ).rejects.toThrow(/Refusing to overwrite existing CertGate state/);
    const resetRes = await seedDemoMilestoneAction(
      {
        projectKey: 'GAME',
        confirmOverwrite: true
      },
      { accountId: 'acc-seed-01' }
    );
    expect(resetRes.status).toBe('DEMO_SEEDED');

    // Empty localeEntriesJson ("[]") must fail validation instead of returning hollow CERT_PASS
    await expect(
      validateLocalizationSafetyAction({
        issueKey: 'GAME-104',
        localeEntriesJson: '[]'
      })
    ).rejects.toThrow(/at least one localization entry/);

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

  it('enforces cross-project Jira permissions on KVS reads/writes and guards non-string/undefined payloads', async () => {
    await seedDemoMilestoneAction({ projectKey: 'SECRET' }, { accountId: 'acc-admin' });

    // Unauthorized caller cannot read KVS localization samples or audit SECRET project
    mockPermissions.browse = false;
    mockPermissions.edit = false;
    mockPermissions.admin = false;
    await expect(
      validateLocalizationSafetyAction({ issueKey: 'SECRET-104', projectKey: 'SECRET' })
    ).rejects.toThrow(/Access denied.*BROWSE_PROJECTS/);
    await expect(auditMilestoneBudgetsAction({ projectKey: 'SECRET' })).rejects.toThrow(
      /Access denied.*BROWSE_PROJECTS/
    );

    // Read-only viewer cannot seed demo data or sign waivers
    mockPermissions.browse = true;
    await expect(
      seedDemoMilestoneAction({ projectKey: 'SECRET' }, { accountId: 'acc-viewer' })
    ).rejects.toThrow(/Access denied.*EDIT_ISSUES/);
    await expect(
      logCertWaiverAction(
        {
          projectKey: 'SECRET',
          fixVersion: 'Patch 1.4.0',
          ruleId: 'SDV-001',
          rationale: 'Read-only viewer attempting unauthorized waiver sign-off.'
        },
        { accountId: 'acc-viewer' }
      )
    ).rejects.toThrow(/Access denied.*EDIT_ISSUES/);

    // Missing accountId on seedDemoMilestoneAction fails closed
    mockPermissions.edit = true;
    await expect(seedDemoMilestoneAction({ projectKey: 'SECRET' })).rejects.toThrow(
      /Authenticated Atlassian accountId/
    );

    // Non-string/missing fields return clean validation errors instead of raw TypeError
    await expect(
      logCertWaiverAction(
        { fixVersion: 'Patch 1.4.0', ruleId: 'SDV-001', rationale: 'Missing projectKey validation test.' },
        { accountId: 'acc-admin' }
      )
    ).rejects.toThrow(/projectKey is required/);
    await expect(
      logCertWaiverAction(
        { projectKey: 'SECRET' } as unknown as Parameters<typeof logCertWaiverAction>[0],
        { accountId: 'acc-admin' }
      )
    ).rejects.toThrow(/fixVersion is required/);
    await expect(validateLocalizationSafetyAction(undefined)).rejects.toThrow(
      /issueKey is required/
    );
  });
});
