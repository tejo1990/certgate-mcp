import { normalizePlatforms } from './budgets';
import { CERT_RULE_BY_ID, CERT_RULE_MATRIX, getRulesForPlatform } from './certRules';
import { sha256Canonical } from './digest';
import type {
  CertChecklistInput,
  CertChecklistResult,
  CertEvidenceLink,
  CertRuleEvaluation,
  CertWaiverRecord,
  PlatformCertAudit
} from './types';
import { verifyWaiverChain } from './waivers';

export { CERT_RULE_BY_ID, CERT_RULE_MATRIX, getRulesForPlatform };

function isWaiverActive(waiver: CertWaiverRecord, evaluatedAtMs: number): boolean {
  if (!waiver.expiresAt) return true;
  const expiryMs = Date.parse(waiver.expiresAt);
  if (Number.isNaN(expiryMs)) return false;
  return expiryMs >= evaluatedAtMs;
}

function hasValidConfluenceUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  // Match jiraMerge.ts strictly so spoofed third-party /wiki/ URLs cannot satisfy Atlassian sign-off.
  return /^https:\/\/[^/\s]+\.atlassian\.net\/wiki\/[^\s]+$/i.test(trimmed);
}

export function evaluatePlatformCertChecklist(
  input: CertChecklistInput
): CertChecklistResult {
  const platforms = normalizePlatforms(input.platforms);
  const normalizedProjectKey = input.projectKey.trim().toUpperCase();
  const evaluatedAtMs = input.evaluatedAt ? Date.parse(input.evaluatedAt) : Date.now();
  const safeEvaluatedAtMs = Number.isNaN(evaluatedAtMs) ? Date.now() : evaluatedAtMs;

  const evidenceByRule = new Map<string, CertEvidenceLink>();
  for (const item of input.evidence) {
    // Enforce milestone isolation: skip evidence explicitly bound to another Fix Version.
    if (item.fixVersion && item.fixVersion.trim() !== input.fixVersion) {
      continue;
    }
    evidenceByRule.set(item.ruleId.trim().toUpperCase(), item);
  }

  // Fail-closed security invariant: if the SHA-256 waiver chain is tampered, reject ALL waivers.
  const waivers = input.waivers ?? [];
  const chainVerification = verifyWaiverChain(waivers);
  const activeWaiverByRule = new Map<string, CertWaiverRecord>();
  if (chainVerification.valid) {
    for (const waiver of waivers) {
      if (
        waiver.projectKey.trim().toUpperCase() === normalizedProjectKey &&
        waiver.fixVersion === input.fixVersion &&
        isWaiverActive(waiver, safeEvaluatedAtMs)
      ) {
        activeWaiverByRule.set(waiver.ruleId.trim().toUpperCase(), waiver);
      }
    }
  }

  const platformAudits: PlatformCertAudit[] = [];
  const blockingRules: CertRuleEvaluation[] = [];

  for (const platform of platforms) {
    const rules = getRulesForPlatform(platform);
    const evaluations: CertRuleEvaluation[] = [];

    for (const rule of rules) {
      const evidence = evidenceByRule.get(rule.ruleId);
      const waiver = activeWaiverByRule.get(rule.ruleId);
      const linkedIssueKeys = [...(evidence?.jiraIssueKeys ?? [])].sort();
      const signoffUrl = evidence?.confluenceSignoffUrl;

      let evaluation: CertRuleEvaluation;

      if (evidence && evidence.status === 'VERIFIED' && linkedIssueKeys.length > 0) {
        if (rule.requiresConfluenceSignoff && !hasValidConfluenceUrl(signoffUrl)) {
          if (waiver) {
            evaluation = {
              ruleId: rule.ruleId,
              platform: rule.platform,
              authority: rule.authority,
              severity: rule.severity,
              title: rule.title,
              state: 'WAIVED',
              linkedIssueKeys,
              waiverId: waiver.waiverId,
              remediation: `Active waiver ${waiver.waiverId} by ${waiver.approverAccountId} covers missing Confluence sign-off.`
            };
          } else {
            evaluation = {
              ruleId: rule.ruleId,
              platform: rule.platform,
              authority: rule.authority,
              severity: rule.severity,
              title: rule.title,
              state: 'BLOCKED_MISSING_SIGNOFF',
              linkedIssueKeys,
              remediation: `Attach a signed Confluence Cloud wiki URL (https://<site>.atlassian.net/wiki/...) for ${rule.ruleId} (${rule.title}) or log an executive waiver.`
            };
          }
        } else {
          evaluation = {
            ruleId: rule.ruleId,
            platform: rule.platform,
            authority: rule.authority,
            severity: rule.severity,
            title: rule.title,
            state: 'PASS',
            linkedIssueKeys,
            confluenceSignoffUrl: signoffUrl,
            remediation: 'Verified and ready for submission.'
          };
        }
      } else if (waiver) {
        evaluation = {
          ruleId: rule.ruleId,
          platform: rule.platform,
          authority: rule.authority,
          severity: rule.severity,
          title: rule.title,
          state: 'WAIVED',
          linkedIssueKeys,
          confluenceSignoffUrl: signoffUrl,
          waiverId: waiver.waiverId,
          remediation: `Waived under ${waiver.waiverId} (${waiver.approverAccountId}): ${waiver.rationale}`
        };
      } else if (evidence?.status === 'FAILED') {
        evaluation = {
          ruleId: rule.ruleId,
          platform: rule.platform,
          authority: rule.authority,
          severity: rule.severity,
          title: rule.title,
          state: 'BLOCKED_FAILED',
          linkedIssueKeys,
          confluenceSignoffUrl: signoffUrl,
          remediation: `QA FAILED on ${linkedIssueKeys.join(', ') || 'unlinked ticket'}. Fix ${rule.title} before submission.`
        };
      } else if (evidence?.status === 'IN_PROGRESS') {
        evaluation = {
          ruleId: rule.ruleId,
          platform: rule.platform,
          authority: rule.authority,
          severity: rule.severity,
          title: rule.title,
          state: 'BLOCKED_IN_PROGRESS',
          linkedIssueKeys,
          confluenceSignoffUrl: signoffUrl,
          remediation: `Complete QA verification on ${linkedIssueKeys.join(', ') || 'assigned ticket'} for ${rule.ruleId}.`
        };
      } else {
        evaluation = {
          ruleId: rule.ruleId,
          platform: rule.platform,
          authority: rule.authority,
          severity: rule.severity,
          title: rule.title,
          state: 'BLOCKED_MISSING',
          linkedIssueKeys,
          remediation: `Link a verified Jira QA test ticket for ${rule.ruleId} (${rule.title}).`
        };
      }

      evaluations.push(evaluation);
      if (evaluation.state !== 'PASS' && evaluation.state !== 'WAIVED') {
        blockingRules.push(evaluation);
      }
    }

    const passedRules = evaluations.filter((e) => e.state === 'PASS').length;
    const waivedRules = evaluations.filter((e) => e.state === 'WAIVED').length;
    const blockedRules = evaluations.length - passedRules - waivedRules;
    const readinessRatio =
      evaluations.length > 0
        ? Math.round(((passedRules + waivedRules) / evaluations.length) * 1000) / 1000
        : 1;

    platformAudits.push({
      platform,
      verdict: blockedRules === 0 && chainVerification.valid ? 'CERT_PASS' : 'CERT_REJECT_RISK',
      totalRules: evaluations.length,
      passedRules,
      waivedRules,
      blockedRules,
      readinessRatio,
      evaluations
    });
  }

  const overallVerdict: 'CERT_PASS' | 'CERT_REJECT_RISK' =
    blockingRules.length === 0 && chainVerification.valid ? 'CERT_PASS' : 'CERT_REJECT_RISK';

  const payloadWithoutDigest = {
    projectKey: input.projectKey,
    fixVersion: input.fixVersion,
    overallVerdict,
    waiverChainValid: chainVerification.valid,
    platforms: platformAudits,
    blockingRules
  };

  return {
    ...payloadWithoutDigest,
    auditDigest: sha256Canonical(payloadWithoutDigest)
  };
}
