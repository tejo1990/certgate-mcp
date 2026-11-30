import { CERT_RULE_BY_ID } from './certRules';
import { sha256Canonical } from './digest';
import type { CertWaiverRecord } from './types';

export const GENESIS_WAIVER_HASH = '0'.repeat(64);
export const MIN_WAIVER_RATIONALE_LENGTH = 12;

export interface CreateWaiverInput {
  projectKey: string;
  fixVersion: string;
  ruleId: string;
  approverAccountId: string;
  rationale: string;
  expiresAt?: string;
  createdAt?: string;
}

export function createCertWaiverRecord(
  input: CreateWaiverInput,
  previousHash: string = GENESIS_WAIVER_HASH
): CertWaiverRecord {
  if (!input || typeof input !== 'object') {
    throw new Error('Waiver input payload is required.');
  }
  const projectKey = typeof input.projectKey === 'string' ? input.projectKey.trim() : '';
  const fixVersion = typeof input.fixVersion === 'string' ? input.fixVersion.trim() : '';
  const ruleId = typeof input.ruleId === 'string' ? input.ruleId.trim().toUpperCase() : '';
  const approverAccountId =
    typeof input.approverAccountId === 'string' ? input.approverAccountId.trim() : '';
  const rationale = typeof input.rationale === 'string' ? input.rationale.trim() : '';

  if (!projectKey) throw new Error('projectKey is required for a certification waiver.');
  if (!fixVersion) throw new Error('fixVersion is required for a certification waiver.');
  if (!CERT_RULE_BY_ID.has(ruleId)) {
    throw new Error(`Unknown certification ruleId "${ruleId}".`);
  }
  if (!approverAccountId) {
    throw new Error('approverAccountId is required for an auditable waiver.');
  }
  if (rationale.length < MIN_WAIVER_RATIONALE_LENGTH) {
    throw new Error(
      `Waiver rationale must be at least ${MIN_WAIVER_RATIONALE_LENGTH} characters (got ${rationale.length}).`
    );
  }
  if (input.expiresAt !== undefined) {
    if (typeof input.expiresAt !== 'string' || Number.isNaN(Date.parse(input.expiresAt))) {
      throw new Error(`Invalid expiresAt ISO timestamp: "${String(input.expiresAt)}".`);
    }
  }

  const createdAt = input.createdAt ?? new Date().toISOString();
  const corePayload = {
    projectKey,
    fixVersion,
    ruleId,
    approverAccountId,
    rationale,
    createdAt,
    expiresAt: input.expiresAt,
    previousHash
  };

  const recordHash = sha256Canonical(corePayload);
  const waiverId = `WVR-${ruleId}-${recordHash.slice(0, 8).toUpperCase()}`;

  return {
    waiverId,
    ...corePayload,
    recordHash
  };
}

export interface WaiverChainVerification {
  valid: boolean;
  checkedCount: number;
  brokenAtIndex: number | null;
  reason?: string;
}

export function verifyWaiverChain(records: readonly CertWaiverRecord[]): WaiverChainVerification {
  let expectedPrevious = GENESIS_WAIVER_HASH;

  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i]!;
    if (rec.previousHash !== expectedPrevious) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtIndex: i,
        reason: `Broken chain link at index ${i} (${rec.waiverId}): previousHash mismatch.`
      };
    }

    const recomputed = sha256Canonical({
      projectKey: rec.projectKey,
      fixVersion: rec.fixVersion,
      ruleId: rec.ruleId,
      approverAccountId: rec.approverAccountId,
      rationale: rec.rationale,
      createdAt: rec.createdAt,
      expiresAt: rec.expiresAt,
      previousHash: rec.previousHash
    });

    if (recomputed !== rec.recordHash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtIndex: i,
        reason: `Tampered payload detected at index ${i} (${rec.waiverId}): recordHash mismatch.`
      };
    }

    expectedPrevious = rec.recordHash;
  }

  return {
    valid: true,
    checkedCount: records.length,
    brokenAtIndex: null
  };
}
