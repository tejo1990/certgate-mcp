import { describe, expect, it } from 'vitest';
import {
  GENESIS_WAIVER_HASH,
  createCertWaiverRecord,
  verifyWaiverChain
} from '../src/engine';

describe('cert waivers SHA-256 hash chain', () => {
  it('chains multiple waivers deterministically and verifies intact chain', () => {
    const w1 = createCertWaiverRecord(
      {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        approverAccountId: 'acc-lead-1',
        rationale: 'Deferred Steam Deck glyph audit to Patch 1.4.1 release.',
        createdAt: '2026-12-01T10:00:00Z'
      },
      GENESIS_WAIVER_HASH
    );

    const w2 = createCertWaiverRecord(
      {
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'NSW-SAVE-02',
        approverAccountId: 'acc-lead-2',
        rationale: 'Switch atomic save commit sign-off pending legal doc upload.',
        createdAt: '2026-12-01T11:00:00Z'
      },
      w1.recordHash
    );

    expect(w1.waiverId).toMatch(/^WVR-SDV-001-[A-F0-9]{8}$/);
    expect(w2.previousHash).toBe(w1.recordHash);
    expect(verifyWaiverChain([w1, w2])).toEqual({
      valid: true,
      checkedCount: 2,
      brokenAtIndex: null
    });
  });

  it('detects payload tampering or broken hash links immediately', () => {
    const w1 = createCertWaiverRecord({
      projectKey: 'GAME',
      fixVersion: 'Patch 1.4.0',
      ruleId: 'PS5-SAVE-01',
      approverAccountId: 'acc-lead-1',
      rationale: 'Emergency hotfix exemption signed by Executive Producer.',
      createdAt: '2026-12-01T10:00:00Z'
    });

    const tampered = { ...w1, approverAccountId: 'acc-spoofed' };
    const check = verifyWaiverChain([tampered]);
    expect(check.valid).toBe(false);
    expect(check.brokenAtIndex).toBe(0);
    expect(check.reason).toContain('Tampered payload');
  });

  it('rejects unknown ruleId or trivially short rationale', () => {
    expect(() =>
      createCertWaiverRecord({
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'FAKE-999',
        approverAccountId: 'acc-1',
        rationale: 'Valid length rationale text here.'
      })
    ).toThrow(/Unknown certification ruleId/);

    expect(() =>
      createCertWaiverRecord({
        projectKey: 'GAME',
        fixVersion: 'Patch 1.4.0',
        ruleId: 'SDV-001',
        approverAccountId: 'acc-1',
        rationale: 'ok'
      })
    ).toThrow(/at least 12 characters/);
  });
});
