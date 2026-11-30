import { describe, expect, it } from 'vitest';
import {
  CERT_RULE_MATRIX,
  buildPatch14DemoSeed,
  createCertWaiverRecord,
  evaluatePlatformCertChecklist
} from '../src/engine';

describe('evaluatePlatformCertChecklist', () => {
  it('identifies blocking rules across PS5, Nintendo Switch, iOS, and Steam Deck on demo seed', () => {
    const seed = buildPatch14DemoSeed('GAME');
    const result = evaluatePlatformCertChecklist({
      projectKey: seed.projectKey,
      fixVersion: seed.fixVersion,
      platforms: seed.targetPlatforms,
      evidence: seed.evidence,
      waivers: seed.waivers,
      evaluatedAt: '2026-12-05T00:00:00Z'
    });

    expect(result.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(result.waiverChainValid).toBe(true);
    expect(result.auditDigest).toMatch(/^[a-f0-9]{64}$/);

    const blockingIds = result.blockingRules.map((b) => `${b.ruleId}:${b.state}`);
    expect(blockingIds).toContain('PS5-SAVE-01:BLOCKED_FAILED');
    expect(blockingIds).toContain('NSW-SAVE-02:BLOCKED_MISSING');
    expect(blockingIds).toContain('IOS-OTA-200:BLOCKED_FAILED');
    expect(blockingIds).toContain('SDV-001:BLOCKED_IN_PROGRESS');

    const xbox = result.platforms.find((p) => p.platform === 'XBOX_SERIES')!;
    expect(xbox.verdict).toBe('CERT_PASS');
    expect(xbox.readinessRatio).toBe(1);
    expect(xbox.evaluations.map((e) => e.ruleId)).toEqual([
      'XR-045',
      'XR-046',
      'XR-055',
      'XR-074'
    ]);
  });

  it('requires Confluence wiki sign-off URL for mandatory signoff rules unless waived', () => {
    const result = evaluatePlatformCertChecklist({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      platforms: ['PS5'],
      evidence: [
        { ruleId: 'PS5-SAVE-01', status: 'VERIFIED', jiraIssueKeys: ['GAME-10'] }, // missing Confluence wiki URL
        { ruleId: 'PS5-CTRL-02', status: 'VERIFIED', jiraIssueKeys: ['GAME-11'] },
        { ruleId: 'PS5-SUSP-03', status: 'VERIFIED', jiraIssueKeys: ['GAME-12'] },
        { ruleId: 'PS5-NET-04', status: 'VERIFIED', jiraIssueKeys: ['GAME-13'] }
      ],
      evaluatedAt: '2026-12-05T00:00:00Z'
    });

    expect(result.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(result.blockingRules).toHaveLength(1);
    expect(result.blockingRules[0]?.state).toBe('BLOCKED_MISSING_SIGNOFF');
  });

  it('accepts active non-expired waiver, rejects expired waiver, and fails closed on tampered waiver chain', () => {
    const activeWaiver = createCertWaiverRecord({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      ruleId: 'SDV-001',
      approverAccountId: 'acc-producer-01',
      rationale: 'Steam Deck glyph pass scheduled for Patch 1.4.1 day-one hotfix.',
      createdAt: '2026-12-01T00:00:00Z',
      expiresAt: '2026-12-20T00:00:00Z'
    });

    const steamEvidence = CERT_RULE_MATRIX.filter(
      (r) => r.platform === 'STEAM_DECK' && r.ruleId !== 'SDV-001'
    ).map((r) => ({
      ruleId: r.ruleId,
      status: 'VERIFIED' as const,
      jiraIssueKeys: ['GAME-50']
    }));

    const beforeExpiry = evaluatePlatformCertChecklist({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      platforms: ['STEAM_DECK'],
      evidence: [...steamEvidence, { ruleId: 'SDV-001', status: 'IN_PROGRESS', jiraIssueKeys: ['GAME-51'] }],
      waivers: [activeWaiver],
      evaluatedAt: '2026-12-10T00:00:00Z'
    });
    expect(beforeExpiry.overallVerdict).toBe('CERT_PASS');
    expect(beforeExpiry.waiverChainValid).toBe(true);
    expect(beforeExpiry.platforms[0]?.waivedRules).toBe(1);

    const afterExpiry = evaluatePlatformCertChecklist({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      platforms: ['STEAM_DECK'],
      evidence: [...steamEvidence, { ruleId: 'SDV-001', status: 'IN_PROGRESS', jiraIssueKeys: ['GAME-51'] }],
      waivers: [activeWaiver],
      evaluatedAt: '2026-12-25T00:00:00Z'
    });
    expect(afterExpiry.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(afterExpiry.blockingRules[0]?.ruleId).toBe('SDV-001');

    // Fail-closed: tampering approverAccountId invalidates the chain and blocks CERT_PASS
    const tamperedWaiver = { ...activeWaiver, approverAccountId: 'acc-forged' };
    const tamperedResult = evaluatePlatformCertChecklist({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      platforms: ['STEAM_DECK'],
      evidence: [...steamEvidence, { ruleId: 'SDV-001', status: 'IN_PROGRESS', jiraIssueKeys: ['GAME-51'] }],
      waivers: [tamperedWaiver],
      evaluatedAt: '2026-12-10T00:00:00Z'
    });
    expect(tamperedResult.waiverChainValid).toBe(false);
    expect(tamperedResult.overallVerdict).toBe('CERT_REJECT_RISK');
    expect(tamperedResult.platforms[0]?.waivedRules).toBe(0);
    expect(tamperedResult.blockingRules[0]?.ruleId).toBe('SDV-001');
  });

  it('isolates evidence by fixVersion, rejects non-Atlassian wiki hosts, matches projectKey case-insensitively, and tags IOS-OTA-200 / SDV-002 / XR-046 / NDA-safe NSW templates accurately', () => {
    const iosOtaRule = CERT_RULE_MATRIX.find((r) => r.ruleId === 'IOS-OTA-200')!;
    expect(iosOtaRule.severity).toBe('STUDIO_RELEASE_GATE');
    const sdvFontRule = CERT_RULE_MATRIX.find((r) => r.ruleId === 'SDV-002')!;
    expect(sdvFontRule.requirement).toContain('9px');
    const xr046Rule = CERT_RULE_MATRIX.find((r) => r.ruleId === 'XR-046')!;
    expect(xr046Rule.requirement).toContain('16-character Modern Gamertag');
    // NDA safety invariant: no proprietary Nintendo SDK symbols in public MIT templates
    const allRuleText = CERT_RULE_MATRIX.map((r) => `${r.title} ${r.requirement}`).join(' ');
    expect(allRuleText).not.toMatch(/fs::Commit|nn::fs|Controller Support Applet/i);

    // Non-Atlassian spoofed /wiki/ host must NOT satisfy Confluence Cloud sign-off
    const spoofedSignoff = evaluatePlatformCertChecklist({
      projectKey: 'GAME',
      fixVersion: '1.4.0',
      platforms: ['PS5'],
      evidence: [
        {
          ruleId: 'PS5-SAVE-01',
          fixVersion: '1.4.0',
          status: 'VERIFIED',
          jiraIssueKeys: ['GAME-10'],
          confluenceSignoffUrl: 'https://evil.example/wiki/spaces/CERT/pages/1'
        }
      ]
    });
    expect(spoofedSignoff.blockingRules.find((r) => r.ruleId === 'PS5-SAVE-01')?.state).toBe(
      'BLOCKED_MISSING_SIGNOFF'
    );

    // Evidence scoped to Patch 1.4.0 must NOT bleed into Patch 1.5.0
    const seed = buildPatch14DemoSeed('GAME');
    const nextPatch = evaluatePlatformCertChecklist({
      projectKey: 'game', // lowercase must normalize cleanly against uppercase waivers
      fixVersion: 'Patch 1.5.0',
      platforms: ['XBOX_SERIES'],
      evidence: seed.evidence,
      waivers: [
        createCertWaiverRecord({
          projectKey: 'GAME',
          fixVersion: 'Patch 1.5.0',
          ruleId: 'XR-045',
          approverAccountId: 'acc-prod',
          rationale: 'Case-insensitive projectKey waiver check for Patch 1.5.0.'
        })
      ]
    });
    const xbox = nextPatch.platforms[0]!;
    expect(xbox.passedRules).toBe(0);
    expect(xbox.waivedRules).toBe(1);
    expect(xbox.blockedRules).toBe(3);
  });
});
